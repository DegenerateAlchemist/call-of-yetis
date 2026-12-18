import { useEffect } from 'react';
import { LOOKS } from '../shared/looks';
import type { Mode, PlayerState } from '../shared/types';
import { Bib } from './parts';

export function Briefing({ mode, players, localId, onDone }: { mode: Mode; players: PlayerState[]; localId: string | null; onDone: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(onDone, 3200);
    window.addEventListener('keydown', onDone);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onDone);
    };
  }, [onDone]);
  const teams = mode === 'frontline', mine = players.find((p) => p.id === localId)?.team ?? null;
  const order = (p: PlayerState) => (p.id === localId ? 0 : teams && p.team === mine ? 1 : 2);
  const roster = [...players].sort((a, b) => order(a) - order(b));
  const role = (p: PlayerState) => (p.id === localId ? 'You' : teams ? (p.team === mine ? 'Your team' : 'Other team') : LOOKS[p.look].name === p.name ? 'Rival' : LOOKS[p.look].name);
  return (
    <div className="briefing" onClick={onDone}>
      <div className="sign briefing-goal">
        <h2>{teams ? 'Hold the line' : 'Hold the boombox'}</h2>
        <p>{teams ? 'You always come back at your own base. Blue is with you, red is not.' : "It's under the beacon, dead centre. Stand in the ring alone and you score."}</p>
      </div>
      <ul className="roster" aria-label="In this match">
        {roster.map((p, i) => (
          <li key={p.id} className={teams && p.team !== mine && roster[i - 1]?.team === mine ? 'is-gap' : ''} style={{ animationDelay: `${i * 70}ms` }}>
            <Bib color={teams ? (p.team === mine ? 'var(--ally)' : 'var(--enemy)') : LOOKS[p.look].color}>
              <span>{role(p)}</span>
              <b>{p.name}</b>
            </Bib>
          </li>
        ))}
      </ul>
    </div>
  );
}
