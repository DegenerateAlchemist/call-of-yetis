import { useEffect, useRef } from 'react';
import type { AmmoState, View } from '../game/Game';
import { LOOKS } from '../shared/looks';
import { ROUND_LIMITS, type KillFeedEvent, type MatchSnapshot, type PlayerState, type Team } from '../shared/types';
import { WEAPONS } from '../shared/weapons';
import { Bib, clock, ordinal } from './parts';
import { PisteMap, type Ping } from './PisteMap';

export const rank = (players: PlayerState[]) => [...players].sort((a, b) => b.points - a.points || b.kills - a.kills || a.deaths - b.deaths);

export interface HitMark {
  key: number;
  kind: 'hit' | 'head' | 'kill';
}
export interface Hurt {
  key: number;
  fromId: string;
}

interface Props {
  snapshot: MatchSnapshot;
  me: PlayerState;
  view: View;
  ammo: AmmoState;
  aiming: boolean;
  feed: KillFeedEvent[];
  hit: HitMark | null;
  hurt: Hurt | null;
  banner: { key: number; text: string } | null;
  killedBy: KillFeedEvent | null;
  players: { current: PlayerState[] };
  pings: { current: Ping[] };
  /** has the controls, rather than a menu in front */
  playing: boolean;
  tagAt: (id: string) => { x: number; y: number; distance: number } | null;
}

export function Hud({ snapshot, me, view, ammo, aiming, feed, hit, hurt, banner, killedBy, players, pings, tagAt, playing }: Props) {
  const spec = WEAPONS[ammo.weapon];
  const place = rank(snapshot.players).findIndex((p) => p.id === me.id) + 1;
  const low = me.hp / me.maxHp <= 0.35;
  const scoped = aiming && ammo.weapon === 'sniper';
  const { holderId, contested } = snapshot.boombox;
  const holder = snapshot.players.find((p) => p.id === holderId);
  const boombox = contested ? 'Boombox contested' : !holder ? 'Boombox free' : holder.id === me.id ? 'You have the boombox' : `${holder.name} has the boombox`;

  const { teams, phase } = snapshot;
  const side = (id: string) => (!teams ? '' : snapshot.players.find((p) => p.id === id)?.team === me.team ? 'is-ally' : 'is-enemy');

  return (
    <div className="hud">
      {teams && <NameTags allies={snapshot.players.filter((p) => p.team === me.team && p.id !== me.id && p.alive)} tagAt={tagAt} />}
      {me.alive && (scoped ? <Scope /> : <Crosshair view={view} aiming={aiming} />)}
      {hit && <Hitmarker key={hit.key} kind={hit.kind} />}
      {hurt && me.alive && <DamageArc key={hurt.key} view={view} from={snapshot.players.find((p) => p.id === hurt.fromId)} />}

      <PisteMap view={view} players={players} localId={me.id} pings={pings} team={me.team} side={teams?.side} />

      <div className="top sign">
        {teams && me.team !== null ? (
          <>
            <span className="versus"><b className="us">{teams.score[me.team]}</b><i>-</i><b className="them">{teams.score[1 - me.team]}</b></span>
            <span className="boom">Round {teams.round}, first to {ROUND_LIMITS[teams.round - 1]}</span>
          </>
        ) : (
          <>
            <span className="timer">{clock(phase === 'live' ? snapshot.timeRemainingSec : 180)}</span>
            <span className={`boom ${contested ? 'is-hot' : holder?.id === me.id ? 'is-mine' : ''}`}>{boombox}</span>
          </>
        )}
      </div>

      <ol className="feed" aria-live="polite">
        {feed.map((e) => (
          <li key={e.id} className={e.killerId === me.id ? 'is-mine' : e.victimId === me.id ? 'is-me' : ''}>
            <b className={side(e.killerId)}>{e.killerName}</b> {e.headshot ? 'headshot' : 'got'} <b className={side(e.victimId)}>{e.victimName}</b>
          </li>
        ))}
      </ol>

      {me.alive && (
        <>
          <Bib className={`health ${low ? 'is-low' : ''}`} color={LOOKS[me.look].color}>
            <b>{me.hp}</b>
            <div className="health-bar"><i style={{ width: `${(me.hp / me.maxHp) * 100}%` }} /></div>
          </Bib>
          <div className="score sign">{teams ? <><b>{me.kills}</b><span>{me.kills === 1 ? 'knockout' : 'knockouts'}</span></> : <><b>{me.points}</b><span>{ordinal(place)} of {snapshot.players.length}</span></>}</div>
          <div className="ammo sign">
            <span>{ammo.reloading ? 'Reloading' : spec.name}</span>
            <p className={ammo.ammo / spec.maxAmmo <= 0.25 ? 'is-low' : ''}><b>{ammo.ammo}</b>/{spec.maxAmmo}</p>
            {ammo.reloading && <i className="reload" style={{ animationDuration: `${spec.reloadMs}ms` }} />}
          </div>
        </>
      )}
      {banner && me.alive && <p key={banner.key} className="banner sign">{banner.text}</p>}
      {phase === 'waiting' && playing && <Notice title="Get ready" text="Waiting for everyone to come in" />}
      {phase === 'countdown' && <Notice title={String(Math.max(1, snapshot.timeRemainingSec))} text={teams ? 'Stay with your team' : 'Head for the beacon'} />}
      {phase === 'halftime' && teams && me.team !== null && <Halftime score={teams.score} team={me.team} seconds={snapshot.timeRemainingSec} />}
      {!me.alive && phase === 'live' && (
        <div className="death">
          <Bib className="death-card" color="var(--red)">
            <h2>{killedBy ? `${killedBy.killerName} got you` : 'You got got'}</h2>
            <p>{killedBy ? `${WEAPONS[killedBy.weapon].name}${killedBy.headshot ? ', to the head' : ''}.` : ''} Back in a moment.</p>
            <i className="respawn" />
          </Bib>
        </div>
      )}
    </div>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return <div className="notice sign" role="status"><h2>{title}</h2><p>{text}</p></div>;
}

function Halftime({ score, team, seconds }: { score: [number, number]; team: Team; seconds: number }) {
  const us = score[team], them = score[1 - team];
  return (
    <div className="notice halftime sign" role="status">
      <h2>{us > them ? 'Your team took round one' : 'They took round one'}</h2>
      <p className="versus"><b className="us">{us}</b><i>-</i><b className="them">{them}</b></p>
      <p>Swapping sides. Round two starts in {Math.max(1, seconds)}, and the first to {ROUND_LIMITS[1]} wins.</p>
    </div>
  );
}

/** Names over teammates, visible through walls so you can stay together. */
function NameTags({ allies, tagAt }: { allies: PlayerState[]; tagAt: Props['tagAt'] }) {
  const box = useRef<HTMLDivElement>(null), find = useRef(tagAt);
  find.current = tagAt;
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      for (const el of Array.from(box.current?.children ?? []) as HTMLElement[]) {
        const at = find.current(el.dataset.id!);
        el.style.visibility = at ? 'visible' : 'hidden';
        if (!at) continue;
        el.style.left = `${at.x * 100}%`;
        el.style.top = `${at.y * 100}%`;
        el.style.opacity = String(Math.max(0.55, Math.min(1, 1.2 - at.distance / 60)));
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <div ref={box} className="tags" aria-hidden="true">{allies.map((p) => <span key={p.id} data-id={p.id}>{p.name}</span>)}</div>;
}

function Crosshair({ view, aiming }: { view: View; aiming: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      ref.current?.style.setProperty('--gap', `${Math.min(70, 3 + view.spread).toFixed(1)}px`);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [view]);
  return <div ref={ref} className={`crosshair ${aiming ? 'is-aiming' : ''}`} aria-hidden="true"><i /><i /><i /><i /></div>;
}

function Hitmarker({ kind }: { kind: HitMark['kind'] }) {
  return (
    <svg className={`hitmarker is-${kind}`} viewBox="-20 -20 40 40" aria-hidden="true">
      <path d="M-14-14-6-6M14-14 6-6M-14 14-6 6M14 14 6 6" />
      <path d="M-14-14-6-6M14-14 6-6M-14 14-6 6M14 14 6 6" />
    </svg>
  );
}

function DamageArc({ view, from }: { view: View; from: PlayerState | undefined }) {
  // clockwise angle from straight ahead to the shooter
  const dx = (from?.position.x ?? 0) - view.x, dz = (from?.position.z ?? 0) - view.z;
  const right = dx * Math.cos(view.yaw) - dz * Math.sin(view.yaw), ahead = -dx * Math.sin(view.yaw) - dz * Math.cos(view.yaw);
  return (
    <>
      <div className="hurt-edge" aria-hidden="true" />
      {from && (
        <svg className="hurt-arc" viewBox="-120 -120 240 240" style={{ rotate: `${Math.atan2(right, ahead)}rad` }} aria-hidden="true">
          <path d="M-46-88A100 100 0 0 1 46-88" />
        </svg>
      )}
    </>
  );
}

function Scope() {
  return (
    <div className="scope" aria-hidden="true">
      <svg viewBox="-100 -100 200 200">
        <path d="M-100 0H-6M6 0H100M0-100V-6M0 6V100M-4 24H4M-3 40H3M-2 54H2" />
        <circle r="1.4" />
      </svg>
    </div>
  );
}
