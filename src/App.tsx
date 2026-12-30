import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Game, type AmmoState, type Stage } from './game/Game';
import { soundFX } from './game/sound';
import type { Caption } from './game/story/ScenePlayer';
import { MatchClient, type LinkState } from './net/MatchClient';
import { getArenaStats, recordLocalMatchProgress, subscribeArenaStats } from './pass/arena';
import { clampLook } from './shared/looks';
import { POINTS_PER_KILL, type KillFeedEvent, type MatchSnapshot, type Mode, type PlayerState, type ServerMessage, type TeamScore, type WeaponId } from './shared/types';
import { WEAPONS } from './shared/weapons';
import { Briefing } from './ui/Briefing';
import { Film } from './ui/Film';
import { Hud, rank, type HitMark, type Hurt } from './ui/Hud';
import { Loading, RotateGate } from './ui/Loading';
import { Lobby, MODE_NAMES } from './ui/Lobby';
import { Pause, Results, Scoreboard } from './ui/Overlays';
import type { Ping } from './ui/PisteMap';
import { TouchControls } from './ui/TouchControls';

const isTouch = window.matchMedia('(pointer: coarse)').matches;
const FEED_MS = 5000;
/** silent restarts when 3D fails to start, before showing an error */
const QUIET_RETRIES = 3;

interface Profile {
  mode: Mode;
  name: string;
  look: number;
  weapon: WeaponId;
}

function loadProfile(): Profile {
  try {
    const p = JSON.parse(localStorage.getItem('yeti_profile') ?? '{}') as Partial<Profile>;
    return { mode: p.mode === 'frontline' ? 'frontline' : 'free', name: typeof p.name === 'string' && p.name ? p.name.slice(0, 16) : 'Lofi', look: clampLook(p.look), weapon: p.weapon && p.weapon in WEAPONS ? p.weapon : 'ar' };
  } catch {
    return { mode: 'free', name: 'Lofi', look: 0, weapon: 'ar' };
  }
}

const FILM_OFF_KEY = 'yeti_film_off';
/** "Don't show again" was ticked. Adding ?film to the address plays the film anyway. */
function filmOff() {
  try {
    return localStorage.getItem(FILM_OFF_KEY) === '1' && !new URLSearchParams(location.search).has('film');
  } catch {
    return false;
  }
}
function setFilmOff(off: boolean) {
  try {
    if (off) localStorage.setItem(FILM_OFF_KEY, '1');
    else localStorage.removeItem(FILM_OFF_KEY);
  } catch {
    // private browsing: the film plays again next time
  }
}

/** Phones: fill the screen and stay sideways where the browser allows it. Needs a tap. */
function goFullscreen() {
  const root = document.documentElement;
  if (!isTouch || document.fullscreenElement || !root.requestFullscreen) return;
  root.requestFullscreen({ navigationUI: 'hide' })
    .then(() => (screen.orientation as { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
    .catch(() => {});
}

export default function App() {
  const mount = useRef<HTMLDivElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [progress, setProgress] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const [profile, setProfile] = useState(loadProfile);
  const [stage, setStage] = useState<Stage>('lobby');
  const [caption, setCaption] = useState<Caption | null>(null);
  const [locked, setLocked] = useState(false);
  const [played, setPlayed] = useState(false);
  const [link, setLink] = useState<LinkState>('connecting');
  const [localId, setLocalId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<MatchSnapshot | null>(null);
  const [ammo, setAmmo] = useState<AmmoState>({ weapon: profile.weapon, ammo: WEAPONS[profile.weapon].maxAmmo, reloading: false });
  const [aiming, setAiming] = useState(false);
  const [feed, setFeed] = useState<KillFeedEvent[]>([]);
  const [hit, setHit] = useState<HitMark | null>(null);
  const [hurt, setHurt] = useState<Hurt | null>(null);
  const [banner, setBanner] = useState<{ key: number; text: string } | null>(null);
  const [killedBy, setKilledBy] = useState<KillFeedEvent | null>(null);
  const [board, setBoard] = useState<{ matchId?: string; players: PlayerState[]; teams: TeamScore | null; receiptBlobId?: string | null; receiptUrl?: string | null } | null>(null);
  const [showScores, setShowScores] = useState(false);
  const arenaStats = useSyncExternalStore(subscribeArenaStats, getArenaStats);

  const client = useRef<MatchClient | null>(null);
  const id = useRef<string | null>(null);
  const players = useRef<PlayerState[]>([]);
  const pings = useRef<Ping[]>([]);
  const key = useRef(0);

  useEffect(() => {
    if (!mount.current) return;
    let cancelled = false;
    setLoaded(false);
    setError(null);
    setProgress(0);
    let g: Game | null = null;
    // after a frame, so the loading screen is on screen before 3D starts
    const timer = window.setTimeout(() => {
      try {
        g = new Game(mount.current!, {
          onState: (position, yaw, pitch, weapon, stance) => client.current?.send({ type: 'state', position, yaw, pitch, weapon, stance }),
          onShoot: (origin, direction) => client.current?.send({ type: 'shoot', origin, direction }),
          onAmmo: setAmmo,
          onLock: (on) => { setLocked(on); if (on) setPlayed(true); },
          onAim: setAiming,
        });
      } catch (e) {
        console.error(e);
        // the graphics process is often just restarting: try again quietly before bothering anyone
        if (attempt % (QUIET_RETRIES + 1) < QUIET_RETRIES) setAttempt((n) => n + 1);
        else setError('Your browser would not start 3D graphics. Close a few tabs and try again, or turn on hardware acceleration in its settings.');
        return;
      }
      const game = g;
      game.setLoadout(profile.look, profile.weapon);
      game.load((p) => !cancelled && setProgress(p)).then(
        () => { if (!cancelled) { setGame(game); setLoaded(true); } },
        (e: unknown) => { if (!cancelled) { console.error(e); setError('Check your connection.'); } },
      );
    }, attempt % (QUIET_RETRIES + 1) === 0 ? 30 : 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      g?.dispose();
      setGame(null);
    };
    // the profile is pushed to the running game by the effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  useEffect(() => {
    game?.setLoadout(profile.look, profile.weapon);
    try {
      localStorage.setItem('yeti_profile', JSON.stringify(profile));
    } catch {
      // private browsing: the choice just isn't remembered
    }
  }, [game, profile]);

  useEffect(() => {
    game?.setGlacierSkin(arenaStats.glacierSkin);
  }, [game, arenaStats.glacierSkin]);

  useEffect(() => game?.setStage(stage), [game, stage]);
  const filmOver = useCallback(() => setStage('briefing'), []);
  useEffect(() => (stage === 'film' && game ? game.playFilm(MODE_NAMES[profile.mode], setCaption, filmOver) : undefined), [stage, game, filmOver, profile.mode]);

  // nobody touches the screen during the film, so ask the phone not to lock itself
  const awake = stage !== 'lobby';
  useEffect(() => {
    if (!awake || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null, over = false;
    const hold = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').then((l) => { if (over) void l.release(); else lock = l; }).catch(() => {});
    };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', hold);
      void lock?.release().catch(() => {});
    };
  }, [awake]);

  const receive = useCallback((msg: ServerMessage) => {
    if (!game) return;
    if (msg.type === 'welcome') {
      id.current = msg.playerId;
      setLocalId(msg.playerId);
    } else if (msg.type === 'snapshot') {
      players.current = msg.snapshot.players;
      game.applySnapshot(msg.snapshot, id.current);
      game.setTargets(msg.snapshot.players);
      setSnapshot(msg.snapshot);
    } else if (msg.type === 'shot_fx') {
      game.shotFx(msg);
      pings.current = [...pings.current.filter((p) => p.id !== msg.shooterId), { id: msg.shooterId, until: performance.now() + 2000 }];
    } else if (msg.type === 'hit') {
      const target = players.current.find((p) => p.id === msg.targetId);
      if (target && msg.targetId !== id.current) game.hitFx(target, msg.killed);
      if (msg.killerId === id.current) {
        setHit({ key: ++key.current, kind: msg.killed ? 'kill' : msg.headshot ? 'head' : 'hit' });
        soundFX.playHitmarker(msg.killed, msg.headshot);
        if (msg.killed && target) setBanner({ key: ++key.current, text: `${msg.headshot ? 'Headshot. ' : ''}You got ${target.name}` });
      } else if (msg.targetId === id.current) {
        soundFX.playDamage();
        setHurt({ key: ++key.current, fromId: msg.killerId });
      }
    } else if (msg.type === 'kill_feed') {
      const e = msg.event;
      setFeed((f) => [e, ...f].slice(0, 4));
      window.setTimeout(() => setFeed((f) => f.filter((x) => x.id !== e.id)), FEED_MS);
      if (e.victimId === id.current) setKilledBy(e);
    } else if (msg.type === 'match_receipt') {
      setBoard((prev) => (prev && (!prev.matchId || prev.matchId === msg.matchId) ? { ...prev, receiptBlobId: msg.receiptBlobId, receiptUrl: msg.receiptUrl } : prev));
    } else if (msg.type === 'match_end') {
      const me = msg.leaderboard.find((p) => p.id === id.current);
      if (me) {
        const place = msg.leaderboard.indexOf(me) + 1;
        const won = msg.teams && me.team !== null ? msg.teams.score[me.team] > msg.teams.score[1 - me.team] : place === 1;
        const boomboxAdded = Math.max(0, (me.points - me.kills * POINTS_PER_KILL) * 2);
        recordLocalMatchProgress({ callsign: me.name, killsAdded: me.kills, won, boomboxAdded });
      }
      setBoard({ matchId: msg.matchId, players: msg.leaderboard, teams: msg.teams, receiptBlobId: msg.receiptBlobId ?? null, receiptUrl: msg.receiptUrl ?? null });
      setFeed([]);
      game.release();
    }
  }, [game]);

  const inMatch = stage === 'briefing' || stage === 'match';
  useEffect(() => {
    if (!inMatch || !game) return;
    const c = new MatchClient({ ...profile, name: profile.name.trim() || 'Yeti' }, receive, setLink);
    client.current = c;
    return () => {
      client.current = null;
      c.close();
      id.current = null;
      players.current = [];
      setLocalId(null);
      setSnapshot(null);
      setFeed([]);
      setBoard(null);
      setBanner(null);
      setKilledBy(null);
      setHurt(null);
      setPlayed(false);
    };
    // one connection per visit to a match; the profile cannot change while in one
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inMatch, game, receive]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Tab' || stage !== 'match' || !locked) return;
      e.preventDefault();
      setShowScores(e.type === 'keydown');
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
    };
  }, [stage, locked]);
  useEffect(() => { if (!locked) setShowScores(false); }, [locked]);

  const play = useCallback(() => {
    soundFX.unlock();
    goFullscreen();
    setStage(profile.mode === 'frontline' && !filmOff() ? 'film' : 'briefing');
  }, [profile.mode]);
  const deploy = useCallback(() => setStage('match'), []);
  const leave = useCallback(() => setStage('lobby'), []);
  const resume = useCallback(() => (isTouch ? game?.enableTouch() : game?.capture()), [game]);
  const again = useCallback(() => { setBoard(null); resume(); }, [resume]);

  const me = snapshot?.players.find((p) => p.id === localId) ?? null;
  const connecting = inMatch && (link === 'connecting' || (link === 'open' && !me));
  useEffect(() => {
    if (stage === 'match' && locked && (link !== 'open' || !me)) game?.release();
  }, [stage, locked, link, me, game]);
  const resting = snapshot?.phase === 'intermission';
  return (
    <div className="app">
      <div ref={mount} className={`view ${stage === 'match' && me && !me.alive ? 'is-out' : ''}`} />
      {!loaded && <Loading progress={progress} error={error} onRetry={() => setAttempt((n) => n + 1)} />}
      {loaded && stage === 'lobby' && (
        <Lobby {...profile} glacierSkin={arenaStats.glacierSkin} onMode={(mode) => setProfile((p) => ({ ...p, mode }))} onName={(name) => setProfile((p) => ({ ...p, name }))} onLook={(look) => setProfile((p) => ({ ...p, look }))} onWeapon={(weapon) => setProfile((p) => ({ ...p, weapon }))} onPlay={play} />
      )}
      {stage === 'film' && <Film caption={caption} off={filmOff()} onOff={setFilmOff} onSkip={filmOver} />}
      {stage === 'briefing' && <Briefing mode={profile.mode} players={snapshot?.players ?? []} localId={localId} onDone={deploy} />}
      {stage === 'match' && game && (
        <>
          {snapshot && me && !board && (
            <Hud snapshot={snapshot} me={me} view={game.view} ammo={ammo} aiming={aiming} feed={feed} hit={hit} hurt={hurt} banner={banner} killedBy={killedBy} players={players} pings={pings} playing={locked} tagAt={(who) => game.tagAt(who)} />
          )}
          {isTouch && locked && !board && !showScores && snapshot?.phase !== 'halftime' && <TouchControls touch={game.touch} aiming={aiming} onScores={() => setShowScores(true)} onPause={() => game.release()} />}
          {isTouch && showScores && !board && <button type="button" className="close-scores" aria-label="Close scores" onClick={() => setShowScores(false)} />}
          {showScores && snapshot && !board && <Scoreboard players={rank(snapshot.players)} localId={localId} seconds={snapshot.timeRemainingSec} teams={snapshot.teams} />}
          {!board && (!locked || link !== 'open' || !me) && <Pause key={String(played)} first={!played} waiting={snapshot?.phase === 'waiting'} touch={isTouch} lost={link === 'lost'} connecting={connecting} onResume={resume} onLeave={leave} />}
          {board && <Results board={board.players} teams={board.teams} localId={localId} nextIn={resting ? snapshot!.timeRemainingSec : null} receiptBlobId={board.receiptBlobId} receiptUrl={board.receiptUrl} onAgain={again} onLeave={leave} />}
        </>
      )}
      {isTouch && <RotateGate />}
    </div>
  );
}
