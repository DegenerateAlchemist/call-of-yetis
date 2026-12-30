import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import { FRIENDS, LOOKS, clampLook } from '../src/shared/looks';
import { BASES, BOOMBOX, SPAWN_POINTS, WALK_LIMIT, hasLineOfSight } from '../src/shared/map';
import {
  POINTS_PER_BOOMBOX_TICK,
  POINTS_PER_KILL,
  ROUND_LIMITS,
  TEAM_SIZE,
  type ClientMessage,
  type MatchSnapshot,
  type Mode,
  type PlayerState,
  type ServerMessage,
  type Stance,
  type Team,
  type TeamScore,
  type Vec3,
  type WeaponId,
} from '../src/shared/types';
import { WEAPONS } from '../src/shared/weapons';
import { BOT_ROSTER, createBrain, thinkBot, type BotSpec } from './bots';
import { isVec3, resolveShot } from './combat';
import { areEnemies, isTargetable, type ServerPlayer } from './player';
import { buildMatchReceipt, WalrusArchive } from './walrus';

const TICK_MS = 50;
const MATCH_SEC = Number(process.env.MATCH_SEC || 180);
const INTERMISSION_SEC = Number(process.env.INTERMISSION_SEC || 12);
const COUNTDOWN_MS = 3000;
/** once someone is ready, the match starts without anyone who takes longer than this */
const WAIT_MS = 20_000;
const HALFTIME_MS = 8000;
/** how long before the second round the teams are moved to their new bases */
const SWAP_MS = 4000;
const RESPAWN_MS = 3000;
const SHIELD_MS = 2000;
const RECONNECT_GRACE_MS = 20_000;
/** generous: a slide jump down a ramp peaks near 12 m/s */
const MAX_SPEED = 15;
const MAX_FEET_Y = 7;
const STANCES: Stance[] = ['stand', 'crouch', 'reload'];

export class Room {
  private readonly players = new Map<string, ServerPlayer>();
  private matchId = crypto.randomUUID().slice(0, 8);
  private phase: MatchSnapshot['phase'] = 'waiting';
  private phaseEndsAt = Infinity;
  private teams: TeamScore | null = null;
  private swapped = false;
  private boombox: MatchSnapshot['boombox'] = { holderId: null, contested: false };
  private nextBoomboxTickAt = 0;
  private readonly timer: NodeJS.Timeout;
  private receiptAbort: AbortController | null = null;

  constructor(readonly mode: Mode = 'free') {
    if (mode === 'free') for (const spec of BOT_ROSTER) this.addBot(spec, null);
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  /** People, not bots. Someone who lost the connection keeps the seat for a while. */
  get humans() {
    return [...this.players.values()].filter((p) => !p.isBot).length;
  }

  get full() {
    return this.mode === 'frontline' && this.humans >= TEAM_SIZE * 2;
  }

  has(resume: string) {
    return [...this.players.values()].some((p) => p.resume === resume && p.disconnectedAt);
  }

  private addBot(spec: BotSpec, team: Team | null) {
    const bot = this.createPlayer(`bot_${LOOKS[spec.look].file}`, LOOKS[spec.look].name, spec.look, spec.weapon, team);
    bot.isBot = true;
    bot.ready = true;
    bot.brain = createBrain(spec);
  }

  private onTeam(team: Team) {
    return [...this.players.values()].filter((p) => p.team === team);
  }

  /** Bots make up the numbers: one leaves when a person joins its team, one comes in when a person goes. */
  private fillTeams() {
    if (this.mode !== 'frontline') return;
    for (const team of [0, 1] as const) {
      const bots = this.onTeam(team).filter((p) => p.isBot);
      let spare = this.onTeam(team).length - TEAM_SIZE;
      for (; spare > 0 && bots.length > 0; spare--) this.players.delete(bots.pop()!.id);
      for (; spare < 0; spare++) {
        const free = BOT_ROSTER.filter((s) => !this.players.has(`bot_${LOOKS[s.look].file}`));
        // the sides from the film: Lofi's friends in blue, Mogul's crew in red
        const own = free.filter((s) => FRIENDS.includes(s.look) === (team === 0));
        this.addBot(own[0] ?? free[0], team);
      }
    }
  }

  dispose() {
    clearInterval(this.timer);
    this.receiptAbort?.abort();
    this.receiptAbort = null;
  }

  join(ws: WebSocket, msg: Extract<ClientMessage, { type: 'join' }>): string {
    const waiting = msg.resume && [...this.players.values()].find((p) => p.resume === msg.resume && p.disconnectedAt);
    if (waiting) {
      waiting.ws = ws;
      waiting.disconnectedAt = undefined;
      this.send(ws, { type: 'welcome', playerId: waiting.id, resume: waiting.resume! });
      return waiting.id;
    }
    const name = (typeof msg.name === 'string' ? msg.name.trim().slice(0, 16) : '') || 'Yeti';
    const weapon: WeaponId = msg.weapon in WEAPONS ? msg.weapon : 'ar';
    const people = (t: Team) => this.onTeam(t).filter((p) => !p.isBot).length;
    const team: Team | null = this.mode === 'free' ? null : people(1) < people(0) ? 1 : 0;
    // an empty room has been standing still: the first one in gets a match from the start
    const first = this.humans === 0;
    if (first && this.mode === 'frontline') this.players.clear();
    const player = this.createPlayer(`p_${crypto.randomUUID().slice(0, 8)}`, name, clampLook(msg.look), weapon, team);
    player.ws = ws;
    player.resume = crypto.randomUUID();
    this.fillTeams();
    if (first) this.newMatch();
    this.send(ws, { type: 'welcome', playerId: player.id, resume: player.resume });
    return player.id;
  }

  handle(playerId: string, msg: ClientMessage) {
    const player = this.players.get(playerId);
    if (!player) return;
    if (msg.type === 'state') this.applyState(player, msg);
    else if (msg.type === 'shoot') {
      if (isVec3(msg.origin) && isVec3(msg.direction)) this.shoot(player, msg.origin, msg.direction);
    } else if (msg.type === 'leave') this.remove(playerId);
  }

  private remove(id: string) {
    this.players.delete(id);
    if (this.humans > 0) this.fillTeams();
  }

  disconnect(playerId: string, ws: WebSocket) {
    const player = this.players.get(playerId);
    if (!player || player.ws !== ws) return;
    player.ws = undefined;
    player.disconnectedAt = Date.now();
  }

  private createPlayer(id: string, name: string, look: number, weapon: WeaponId, team: Team | null): ServerPlayer {
    const player: ServerPlayer = {
      id,
      name,
      isBot: false,
      team,
      look,
      position: { x: 0, y: 0, z: 0 },
      yaw: 0,
      pitch: 0,
      hp: 100,
      maxHp: 100,
      kills: 0,
      deaths: 0,
      points: 0,
      weapon,
      alive: false,
      stance: 'stand',
      shielded: true,
      lastShotAt: 0,
      respawnAt: 0,
      lastDamageAt: 0,
      lastRegenAt: 0,
      shieldUntil: 0,
      ready: false,
      lastStateAt: 0,
    };
    this.spawn(player);
    this.players.set(id, player);
    return player;
  }

  /** Farthest-from-danger spawn, avoiding any that an enemy can see. */
  private spawn(player: ServerPlayer) {
    const others = [...this.players.values()].filter((p) => areEnemies(player, p) && isTargetable(p));
    // a team always starts from its own base, on whichever spot is free
    const base = player.team !== null && this.teams ? BASES[this.teams.side[player.team]] : null;
    const mates = base ? this.onTeam(player.team!).filter((p) => p !== player && p.alive) : [];
    const taken = (x: number, z: number) => mates.some((m) => Math.hypot(m.position.x - x, m.position.z - z) < 1.6);
    const own = base?.starts.filter(([x, z]) => !taken(x, z)) ?? [];
    const spots = base ? (own.length ? own : base.starts).map(([x, z]) => ({ x, z, yaw: Math.atan2(x, z - 8) })) : SPAWN_POINTS;
    let best = spots[0];
    let bestScore = -Infinity;
    for (const s of spots) {
      const eye = { x: s.x, y: 1.6, z: s.z };
      let nearest = 40;
      let seen = 0;
      for (const o of others) {
        const d = Math.hypot(s.x - o.position.x, s.z - o.position.z);
        nearest = Math.min(nearest, d);
        if (d < 45 && hasLineOfSight(eye, { x: o.position.x, y: o.position.y + 1.6, z: o.position.z })) seen += 1;
      }
      const score = Math.min(nearest, 30) - seen * 18 + Math.random() * (base ? 3 : 14);
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    player.position = { x: best.x, y: 0, z: best.z };
    player.yaw = best.yaw;
    player.pitch = 0;
    player.hp = player.maxHp;
    player.alive = true;
    player.stance = 'stand';
    player.shieldUntil = Date.now() + SHIELD_MS;
    player.shielded = true;
    player.history = [];
    if (player.brain) {
      player.brain.route = [];
      player.brain.targetId = undefined;
      player.brain.ammo = WEAPONS[player.weapon].maxAmmo;
      player.brain.reloadUntil = 0;
    } else {
      player.ready = false;
    }
  }

  private applyState(player: ServerPlayer, msg: Extract<ClientMessage, { type: 'state' }>) {
    if (!player.alive || !isVec3(msg.position)) return;
    const now = Date.now();
    const jump = Math.hypot(msg.position.x - player.position.x, msg.position.z - player.position.z);
    if (!player.ready) {
      // ignore stale packets from before the respawn
      if (jump > 6) return;
      player.ready = true;
      player.shieldUntil = now + SHIELD_MS;
    } else {
      const elapsed = Math.max(200, Math.min(2000, now - player.lastStateAt));
      const allowed = (MAX_SPEED * elapsed) / 1000 + 3.5;
      if (jump > Math.max(allowed, 24)) return;
    }
    player.lastStateAt = now;
    const clamp = (v: number) => Math.max(-WALK_LIMIT, Math.min(WALK_LIMIT, v));
    player.position = { x: clamp(msg.position.x), y: Math.max(0, Math.min(MAX_FEET_Y, msg.position.y)), z: clamp(msg.position.z) };
    if (Number.isFinite(msg.yaw)) player.yaw = msg.yaw;
    if (Number.isFinite(msg.pitch)) player.pitch = msg.pitch;
    if (msg.weapon in WEAPONS) player.weapon = msg.weapon;
    if (STANCES.includes(msg.stance)) player.stance = msg.stance;
  }

  private shoot(shooter: ServerPlayer, origin: Vec3, direction: Vec3) {
    const now = Date.now();
    if (this.phase !== 'live' || !isTargetable(shooter)) return;
    if (now - shooter.lastShotAt < WEAPONS[shooter.weapon].fireRateMs * 0.85) return;
    shooter.lastShotAt = now;
    // firing gives up spawn protection
    shooter.shieldUntil = 0;

    const shot = resolveShot(shooter, origin, direction, this.players.values());
    this.broadcast({ type: 'shot_fx', shooterId: shooter.id, origin: shot.origin, end: shot.end, weapon: shooter.weapon });
    const victim = shot.victim;
    if (!victim || now < victim.shieldUntil) return;

    victim.hp = Math.max(0, victim.hp - shot.damage);
    victim.lastDamageAt = now;
    if (victim.brain) victim.brain.hurtAt = now;
    const killed = victim.hp === 0;
    if (killed) {
      victim.alive = false;
      victim.deaths += 1;
      victim.respawnAt = now + RESPAWN_MS;
      shooter.kills += 1;
      if (this.teams && shooter.team !== null) this.teams.score[shooter.team] += 1;
      shooter.points += POINTS_PER_KILL;
      this.broadcast({
        type: 'kill_feed',
        event: {
          id: crypto.randomUUID().slice(0, 8),
          killerId: shooter.id,
          killerName: shooter.name,
          victimId: victim.id,
          victimName: victim.name,
          weapon: shooter.weapon,
          headshot: shot.headshot,
        },
      });
    }
    this.broadcast({ type: 'hit', targetId: victim.id, killerId: shooter.id, damage: shot.damage, headshot: shot.headshot, killed });
    if (this.teams && Math.max(...this.teams.score) >= ROUND_LIMITS[this.teams.round - 1]) this.nextPhase(now);
  }

  private tick() {
    const now = Date.now();
    for (const p of [...this.players.values()]) if (p.disconnectedAt && now - p.disconnectedAt > RECONNECT_GRACE_MS) this.remove(p.id);
    if (this.humans === 0) return;
    if (this.phase === 'waiting' && this.phaseEndsAt === Infinity && [...this.players.values()].some((p) => !p.isBot && p.ready)) this.phaseEndsAt = now + WAIT_MS;
    if (this.phase === 'waiting' && [...this.players.values()].every((p) => p.isBot || p.ready || p.disconnectedAt)) this.phaseEndsAt = now;
    if (this.phase === 'halftime' && !this.swapped && now >= this.phaseEndsAt - SWAP_MS) {
      this.swapped = true;
      this.teams!.side.reverse();
      this.teams!.round = 2;
      this.respawnAll();
    }
    if (now >= this.phaseEndsAt) this.nextPhase(now);
    const orders = (p: ServerPlayer) => ({ ring: this.mode === 'free', avoid: this.teams && p.team !== null ? BASES[this.teams.side[1 - p.team]] : null });

    const all = [...this.players.values()];
    for (const p of all) {
      p.shielded = this.phase !== 'live' || now < p.shieldUntil;
      if (p.alive) {
        if (!p.history) p.history = [];
        p.history.push({ at: now, x: p.position.x, y: p.position.y, z: p.position.z, stance: p.stance });
        if (p.history.length > 8) p.history.shift();
      }
      if (!p.alive) {
        if (this.phase === 'live' && now >= p.respawnAt) this.spawn(p);
        continue;
      }
      if (p.hp < p.maxHp && now - p.lastDamageAt >= 4000 && now - p.lastRegenAt >= 60) {
        p.hp += 1;
        p.lastRegenAt = now;
      }
      if (p.brain && this.phase === 'live') thinkBot(p, all, now, orders(p), (origin, dir) => this.shoot(p, origin, dir));
    }
    if (this.phase === 'live' && this.mode === 'free') this.scoreBoombox(all, now);
    this.broadcast({ type: 'snapshot', snapshot: this.snapshot(now) });
  }

  private scoreBoombox(all: ServerPlayer[], now: number) {
    const inside = all.filter(
      (p) => isTargetable(p) && p.position.y < BOOMBOX.maxY && Math.hypot(p.position.x - BOOMBOX.x, p.position.z - BOOMBOX.z) < BOOMBOX.radius,
    );
    const holderId = inside.length === 1 ? inside[0].id : null;
    if (holderId !== this.boombox.holderId) this.nextBoomboxTickAt = now + 2000;
    this.boombox = { holderId, contested: inside.length > 1 };
    if (holderId && now >= this.nextBoomboxTickAt) {
      inside[0].points += POINTS_PER_BOOMBOX_TICK;
      this.nextBoomboxTickAt = now + 2000;
    }
  }

  private nextPhase(now: number) {
    if (this.phase === 'waiting') {
      this.phase = 'countdown';
      this.phaseEndsAt = now + COUNTDOWN_MS;
    } else if (this.phase === 'countdown' || this.phase === 'halftime') {
      this.phase = 'live';
      this.phaseEndsAt = this.mode === 'free' ? now + MATCH_SEC * 1000 : Infinity;
      for (const p of this.players.values()) p.shieldUntil = now + SHIELD_MS;
    } else if (this.phase === 'live' && this.teams?.round === 1) {
      this.phase = 'halftime';
      this.phaseEndsAt = now + HALFTIME_MS;
      this.swapped = false;
    } else if (this.phase === 'live') {
      this.phase = 'intermission';
      this.phaseEndsAt = now + INTERMISSION_SEC * 1000;
      this.boombox = { holderId: null, contested: false };
      const matchId = this.matchId;
      const leaderboard = this.publicPlayers().sort((a, b) => b.points - a.points || b.kills - a.kills || a.deaths - b.deaths);
      const teams = this.teams ? { ...this.teams, score: [...this.teams.score] as [number, number], side: [...this.teams.side] as [number, number] } : null;
      this.broadcast({ type: 'match_end', matchId, mode: this.mode, leaderboard, teams, receiptBlobId: null, receiptUrl: null });
      const receipt = buildMatchReceipt({ matchId, mode: this.mode, leaderboard, teams });
      this.receiptAbort?.abort();
      const abort = new AbortController();
      this.receiptAbort = abort;
      void (WalrusArchive.fromEnv()?.store(receipt, abort.signal) ?? Promise.resolve(null)).then((uploaded) => {
        if (!uploaded || abort.signal.aborted) return;
        this.broadcast({ type: 'match_receipt', matchId, receiptBlobId: uploaded.receiptBlobId, receiptUrl: uploaded.receiptUrl });
      });
    } else this.newMatch();
  }

  private newMatch() {
    this.phase = 'waiting';
    this.phaseEndsAt = Infinity;
    this.matchId = crypto.randomUUID().slice(0, 8);
    this.boombox = { holderId: null, contested: false };
    this.teams = this.mode === 'frontline' ? { round: 1, score: [0, 0], side: [0, 1] } : null;
    for (const p of this.players.values()) p.kills = p.deaths = p.points = 0;
    this.respawnAll();
  }

  private respawnAll() {
    for (const p of this.players.values()) p.alive = false;
    for (const p of this.players.values()) this.spawn(p);
  }

  private publicPlayers(): PlayerState[] {
    return [...this.players.values()]
      .filter((p) => !p.disconnectedAt)
      .map(({ id, name, isBot, team, look, position, yaw, pitch, hp, maxHp, kills, deaths, points, weapon, alive, stance, shielded }) => ({
        id, name, isBot, team, look, position, yaw, pitch, hp, maxHp, kills, deaths, points, weapon, alive, stance, shielded,
      }));
  }

  private snapshot(now: number): MatchSnapshot {
    return {
      matchId: this.matchId,
      mode: this.mode,
      teams: this.teams,
      phase: this.phase,
      timeRemainingSec: Number.isFinite(this.phaseEndsAt) ? Math.max(0, Math.ceil((this.phaseEndsAt - now) / 1000)) : 0,
      boombox: this.boombox,
      players: this.publicPlayers(),
    };
  }

  private send(ws: WebSocket, msg: ServerMessage) {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  }

  private broadcast(msg: ServerMessage) {
    const payload = JSON.stringify(msg);
    for (const p of this.players.values()) if (p.ws && p.ws.readyState === p.ws.OPEN) p.ws.send(payload);
  }
}
