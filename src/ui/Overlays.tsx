import { useEffect, useState } from 'react';
import { LOOKS } from '../shared/looks';
import type { PlayerState, TeamScore } from '../shared/types';
import { Bib, Button, clock, ordinal } from './parts';

/** Two tables, yours on top, with the team totals as headings. */
export function TeamTables({ players, localId, teams }: { players: PlayerState[]; localId: string | null; teams: TeamScore }) {
  const mine = players.find((p) => p.id === localId)?.team ?? 0;
  return (
    <div className="team-tables">
      {[mine, mine === 0 ? 1 : 0].map((t) => (
        <table key={t} className={`scores ${t === mine ? 'is-ally' : 'is-enemy'}`}>
          <thead><tr><th scope="col">{t === mine ? 'Your team' : 'Other team'} <b>{teams.score[t]}</b></th><th scope="col">Knockouts</th><th scope="col">Knocked out</th></tr></thead>
          <tbody>
            {players.filter((p) => p.team === t).map((p) => (
              <tr key={p.id} className={p.id === localId ? 'is-me' : ''}><th scope="row"><i style={{ background: LOOKS[p.look].color }} />{p.name}</th><td>{p.kills}</td><td>{p.deaths}</td></tr>
            ))}
          </tbody>
        </table>
      ))}
    </div>
  );
}

export function ScoreTable({ players, localId }: { players: PlayerState[]; localId: string | null }) {
  return (
    <table className="scores">
      <thead><tr><th scope="col">Yeti</th><th scope="col">Points</th><th scope="col">Knockouts</th><th scope="col">Knocked out</th></tr></thead>
      <tbody>
        {players.map((p) => (
          <tr key={p.id} className={p.id === localId ? 'is-me' : ''}>
            <th scope="row"><i style={{ background: LOOKS[p.look].color }} />{p.name}</th>
            <td>{p.points}</td><td>{p.kills}</td><td>{p.deaths}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Scoreboard({ players, localId, seconds, teams }: { players: PlayerState[]; localId: string | null; seconds: number; teams: TeamScore | null }) {
  return (
    <div className={`scoreboard sign ${teams ? 'is-teams' : ''}`}>
      <h2>Scores <span>{teams ? `Round ${teams.round} of 2` : `${clock(seconds)} left`}</span></h2>
      {teams ? <TeamTables players={players} localId={localId} teams={teams} /> : <ScoreTable players={players} localId={localId} />}
    </div>
  );
}

export function Results({ board, teams, localId, nextIn, receiptBlobId, receiptUrl, onAgain, onLeave }: { board: PlayerState[]; teams: TeamScore | null; localId: string | null; nextIn: number | null; receiptBlobId?: string | null; receiptUrl?: string | null; onAgain: () => void; onLeave: () => void }) {
  const place = board.findIndex((p) => p.id === localId) + 1;
  const me = board[place - 1];
  const team = me?.team ?? null, won = teams && team !== null ? teams.score[team] > teams.score[1 - team] : place === 1;
  return (
    <div className={`results ${teams ? 'is-teams' : ''}`}>
      <div className="results-head">
        <Bib className="place" color={me ? LOOKS[me.look].color : undefined}><b>{teams ? (won ? 'Won' : 'Lost') : place ? ordinal(place) : '-'}</b></Bib>
        <div>
          <h2>{teams && team !== null ? `${teams.score[team]} - ${teams.score[1 - team]}` : won ? 'You own the mountain' : `${board[0]?.name} wins`}</h2>
          {me && <p>{teams ? (won ? 'Your team owns the mountain. You got ' : 'The other team held on. You got ') : `${me.points} points, `}{me.kills} {me.kills === 1 ? 'knockout' : 'knockouts'}</p>}
        </div>
      </div>
      <div className="sign">{teams ? <TeamTables players={board} localId={localId} teams={teams} /> : <ScoreTable players={board} localId={localId} />}</div>
      {receiptUrl && (
        <div className="walrus-row">
          <a className="walrus-receipt" href={receiptUrl} target="_blank" rel="noopener noreferrer">
            <b>Walrus Match Receipt</b>
            {receiptBlobId && <code>{receiptBlobId.slice(0, 12)}…</code>}
          </a>
        </div>
      )}
      <div className="row">
        <Button kind="main" disabled={nextIn !== null} onClick={onAgain}>{nextIn !== null ? `Next match in ${nextIn}` : 'Play again'}</Button>
        <Button onClick={onLeave}>Leave</Button>
      </div>
    </div>
  );
}

const KEYS: Array<[string, string]> = [['W A S D or arrows', 'Move'], ['Mouse', 'Look'], ['Click', 'Fire'], ['Right click or Q', 'Aim'], ['Shift', 'Sprint'], ['Space', 'Jump and climb'], ['C', 'Crouch, or slide while sprinting'], ['R', 'Reload'], ['1, 2 or wheel', 'Switch weapon'], ['Tab', 'Scores']];

export function Pause({ first, waiting, touch, lost, connecting, onResume, onLeave }: { first: boolean; waiting: boolean; touch: boolean; lost: boolean; connecting?: boolean; onResume: () => void; onLeave: () => void }) {
  // browsers refuse to recapture the mouse for a second after Escape
  const [wait, setWait] = useState(!first && !touch);
  useEffect(() => {
    if (!wait) return;
    const t = window.setTimeout(() => setWait(false), 1100);
    return () => window.clearTimeout(t);
  }, [wait]);
  const blocked = wait || lost || !!connecting;
  return (
    <div className="pause" onClick={(e) => first && !blocked && e.target === e.currentTarget && onResume()}>
      <div className="sign">
        <h2>{lost ? 'Lost the connection' : connecting ? 'Joining match…' : first ? 'Ready?' : 'Paused'}</h2>
        <p>{lost ? 'Trying to get you back in. Your score is safe for 20 seconds.' : connecting ? 'Connecting to the mountain server. Hang tight a second.' : first ? (waiting ? 'The match starts when you do.' : 'The match is on. You are safe for two seconds after you start.') : 'The match is still going.'}</p>
        <div className="row">
          <Button kind="main" disabled={blocked} onClick={onResume}>{connecting ? 'Connecting…' : first ? (touch ? 'Tap to play' : 'Click to play') : 'Resume'}</Button>
          <Button onClick={onLeave}>Leave match</Button>
        </div>
        {!touch && <dl>{KEYS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      </div>
    </div>
  );
}
