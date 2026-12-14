import { BOOMBOX, BOT_BOXES, BOT_MARGIN, NAV_LINKS, NAV_POINTS, WALK_LIMIT, findRoute, hasLineOfSight, nearestNavPoint } from '../src/shared/map';
import type { Vec3, WeaponId } from '../src/shared/types';
import { WEAPONS } from '../src/shared/weapons';
import { eyeOf, normalize } from './combat';
import { areEnemies, isTargetable, type BotBrain, type ServerPlayer } from './player';

export interface BotSpec {
  look: number;
  weapon: WeaponId;
  range: number;
  aimError: number;
}

/** Everyone except Lofi, who is look 0. */
export const BOT_ROSTER: BotSpec[] = [
  { look: 1, weapon: 'ar', range: 10, aimError: 0.075 },
  { look: 2, weapon: 'ar', range: 8, aimError: 0.075 },
  { look: 3, weapon: 'ar', range: 14, aimError: 0.06 },
  { look: 4, weapon: 'ar', range: 11, aimError: 0.07 },
  { look: 5, weapon: 'sniper', range: 26, aimError: 0.045 },
  { look: 6, weapon: 'ar', range: 9, aimError: 0.08 },
  { look: 7, weapon: 'ar', range: 16, aimError: 0.06 },
];

/** One place to make bots harder or easier. 1 is sharp; higher is slower and wilder. */
export const EASE = { reaction: 1.3, aim: 1.25, rest: 1.35 };

/** What bots are after in the current mode. */
export interface BotOrders {
  /** hold the boombox ring */
  ring: boolean;
  /** enemy base, which bots stay out of so nobody is trapped where they start */
  avoid: { x: number; z: number } | null;
}
const BASE_RADIUS = 17;

const SIGHT = 48;
const FOV_HALF = 1.15;
/** metres per 50 ms tick */
const RUN = 0.205;
const STRAFE = 0.12;

const ringPoints = NAV_POINTS.flatMap((p, i) => (Math.hypot(p.x - BOOMBOX.x, p.z - BOOMBOX.z) < BOOMBOX.radius - 1 ? [i] : []));
const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

export function createBrain(spec: BotSpec): BotBrain {
  return {
    range: spec.range,
    aimError: spec.aimError,
    route: [],
    holdUntil: 0,
    strafe: 1,
    strafeUntil: 0,
    reactAt: 0,
    pauseUntil: 0,
    burst: 0,
    ammo: WEAPONS[spec.weapon].maxAmmo,
    reloadUntil: 0,
    hurtAt: 0,
    stuckFrom: { x: 0, z: 0 },
    stuckCheckAt: 0,
    squeezeUntil: 0,
  };
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const turn = (from: number, to: number, t: number) => from + wrap(to - from) * t;

function blocked(bot: ServerPlayer, x: number, z: number, players: Iterable<ServerPlayer>): boolean {
  if (Math.abs(x) > WALK_LIMIT || Math.abs(z) > WALK_LIMIT) return true;
  for (const b of BOT_BOXES) if (Math.abs(x - b.x) < b.w / 2 + BOT_MARGIN - 0.02 && Math.abs(z - b.z) < b.d / 2 + BOT_MARGIN - 0.02) return true;
  // someone stuck in a crowd may squeeze through it
  if (Date.now() < bot.brain!.squeezeUntil) return false;
  for (const o of players) {
    if (o === bot || !isTargetable(o) || Math.abs(o.position.y - bot.position.y) > 1.6) continue;
    const now = Math.hypot(bot.position.x - o.position.x, bot.position.z - o.position.z);
    const next = Math.hypot(x - o.position.x, z - o.position.z);
    // only block moves that bring the two closer, so overlapping bots can separate
    if (next < 0.95 && next < now) return true;
  }
  return false;
}

function step(bot: ServerPlayer, angle: number, speed: number, players: Iterable<ServerPlayer>) {
  const vx = -Math.sin(angle) * speed;
  const vz = -Math.cos(angle) * speed;
  const { position: p } = bot;
  if (!blocked(bot, p.x + vx, p.z + vz, players)) {
    p.x += vx;
    p.z += vz;
    return;
  }
  if (!blocked(bot, p.x + vx, p.z, players)) p.x += vx;
  if (!blocked(bot, p.x, p.z + vz, players)) p.z += vz;
}

function chooseGoal(bot: ServerPlayer, players: ServerPlayer[], orders: BotOrders): number {
  const roll = Math.random();
  const { avoid } = orders;
  if (avoid) {
    const open = NAV_POINTS.flatMap((p, i) => (Math.hypot(p.x - avoid.x, p.z - avoid.z) > BASE_RADIUS ? [i] : []));
    if (roll < 0.65) {
      const enemies = players.filter((p) => areEnemies(bot, p) && isTargetable(p) && Math.hypot(p.position.x - avoid.x, p.position.z - avoid.z) > BASE_RADIUS);
      if (enemies.length > 0) return nearestNavPoint(pick(enemies).position);
    }
    // otherwise push into the middle third
    return pick(open.filter((i) => Math.abs(NAV_POINTS[i].x) < 20));
  }
  if (roll < 0.4) return pick(ringPoints);
  if (roll < 0.7) {
    const enemies = players.filter((p) => p !== bot && isTargetable(p));
    if (enemies.length > 0) return nearestNavPoint(pick(enemies).position);
  }
  return Math.floor(Math.random() * NAV_POINTS.length);
}

/** `fighting` bots keep walking their route but look at the target instead of the path. */
function followRoute(bot: ServerPlayer, brain: BotBrain, players: ServerPlayer[], now: number, orders: BotOrders, fighting = false) {
  if (now >= brain.stuckCheckAt) {
    const moved = Math.hypot(bot.position.x - brain.stuckFrom.x, bot.position.z - brain.stuckFrom.z);
    if (moved < 0.6 && brain.route.length > 0) {
      const at = nearestNavPoint(bot.position);
      brain.route = [at, pick(NAV_LINKS[at])];
      brain.squeezeUntil = now + 1200;
    }
    brain.stuckFrom = { x: bot.position.x, z: bot.position.z };
    brain.stuckCheckAt = now + 700;
  }
  const inRing = orders.ring && Math.hypot(bot.position.x - BOOMBOX.x, bot.position.z - BOOMBOX.z) < BOOMBOX.radius - 0.8;
  if (brain.route.length === 0 && inRing) {
    // hold the ring for a while, pacing round the boombox
    if (brain.holdUntil === 0) brain.holdUntil = now + 9000 + Math.random() * 9000;
    if (now < brain.holdUntil) {
      const at = nearestNavPoint(bot.position);
      const around = NAV_LINKS[at].filter((i) => ringPoints.includes(i));
      if (around.length > 0) brain.route = [pick(around)];
    } else brain.holdUntil = 0;
  } else if (!inRing) brain.holdUntil = 0;
  if (brain.route.length === 0) brain.route = findRoute(nearestNavPoint(bot.position), chooseGoal(bot, players, orders));
  const next = NAV_POINTS[brain.route[0]];
  const dx = next.x - bot.position.x;
  const dz = next.z - bot.position.z;
  if (Math.hypot(dx, dz) < 0.6) {
    brain.route.shift();
    return;
  }
  const heading = Math.atan2(-dx, -dz);
  if (!fighting) bot.yaw = turn(bot.yaw, heading, 0.22);
  step(bot, heading, brain.holdUntil > now ? RUN * 0.45 : fighting ? RUN * 0.75 : RUN, players);
}

/** Advances one bot by one 50 ms tick. `fire` is called when it pulls the trigger. */
export function thinkBot(bot: ServerPlayer, players: ServerPlayer[], now: number, orders: BotOrders, fire: (origin: Vec3, dir: Vec3) => void) {
  const brain = bot.brain!;
  const spec = WEAPONS[bot.weapon];
  const alert = now - brain.hurtAt < 2500;
  const eye = eyeOf(bot);

  let target: ServerPlayer | null = null;
  let dist = SIGHT;
  for (const other of players) {
    if (!areEnemies(bot, other) || !isTargetable(other)) continue;
    const dx = other.position.x - bot.position.x;
    const dz = other.position.z - bot.position.z;
    const d = Math.hypot(dx, dz);
    if (d >= dist) continue;
    const inView = alert || d < 6 || Math.abs(wrap(Math.atan2(-dx, -dz) - bot.yaw)) < FOV_HALF;
    if (inView && hasLineOfSight(eye, eyeOf(other))) {
      target = other;
      dist = d;
    }
  }

  if (brain.reloadUntil && now >= brain.reloadUntil) {
    brain.reloadUntil = 0;
    brain.ammo = spec.maxAmmo;
  }
  bot.stance = brain.reloadUntil ? 'reload' : 'stand';

  if (!target) {
    brain.targetId = undefined;
    followRoute(bot, brain, players, now, orders);
    return;
  }

  if (brain.targetId !== target.id) {
    brain.targetId = target.id;
    brain.reactAt = now + (420 + Math.random() * 320 + dist * 6) * EASE.reaction;
  }
  const dx = target.position.x - bot.position.x;
  const dz = target.position.z - bot.position.z;
  const aimYaw = Math.atan2(-dx, -dz);
  bot.yaw = turn(bot.yaw, aimYaw, 0.2);

  if (now > brain.strafeUntil) {
    brain.strafe = Math.random() < 0.5 ? 1 : -1;
    brain.strafeUntil = now + 900 + Math.random() * 1300;
  }
  if (bot.weapon === 'sniper' && now < brain.reactAt + 5000) bot.stance = brain.reloadUntil ? 'reload' : 'crouch';
  else if (dist > brain.range) followRoute(bot, brain, players, now, orders, true);
  else {
    // close quarters: circle, then plan a new route from wherever this ends
    brain.route = [];
    step(bot, aimYaw + brain.strafe * (Math.PI / 2), STRAFE, players);
  }

  const canFire = now >= Math.max(brain.reactAt, brain.pauseUntil, brain.reloadUntil) && Math.abs(wrap(aimYaw - bot.yaw)) < 0.3;
  const cooldown = bot.weapon === 'sniper' ? 2700 : 210;
  if (!canFire || now - bot.lastShotAt < cooldown) return;

  const aimAt = eyeOf(target);
  aimAt.y -= 0.42;
  const error = () => (Math.random() + Math.random() - 1) * brain.aimError * EASE.aim * dist;
  fire(eye, normalize({ x: aimAt.x - eye.x + error(), y: aimAt.y - eye.y + error() * 0.6, z: aimAt.z - eye.z + error() }));
  brain.ammo -= 1;
  brain.burst += 1;
  if (brain.ammo <= 0) brain.reloadUntil = now + spec.reloadMs;
  else if (brain.burst >= 3 + Math.floor(Math.random() * 3)) {
    brain.burst = 0;
    brain.pauseUntil = now + (550 + Math.random() * 600) * EASE.rest;
  }
}
