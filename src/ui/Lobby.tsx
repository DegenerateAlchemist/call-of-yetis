import { useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { getArenaStats, subscribeArenaStats } from '../pass/arena';
import { LOOKS } from '../shared/looks';
import type { Mode } from '../shared/types';
import { WEAPONS, type WeaponId } from '../shared/weapons';
import { Bib, Button } from './parts';
import { PassClip, PassOffice, shortAddress, useLiftPass } from './PassOffice';

const MODES: Array<{ id: Mode; name: string; rules: string }> = [
  { id: 'free', name: 'Free for all', rules: "Three minutes against seven yetis. Knock one out for 3 points, or hold Lofi's boombox alone and score while it plays." },
  { id: 'frontline', name: 'Frontline 4v4', rules: 'Two teams, two bases. Round one ends at 20 knockouts, then you swap sides and play on. First team to 40 wins.' },
];

export const MODE_NAMES = Object.fromEntries(MODES.map((m) => [m.id, m.name])) as Record<Mode, string>;

interface Props {
  mode: Mode;
  name: string;
  look: number;
  weapon: WeaponId;
  glacierSkin?: boolean;
  onMode: (mode: Mode) => void;
  onName: (name: string) => void;
  onLook: (look: number) => void;
  onWeapon: (weapon: WeaponId) => void;
  onPlay: () => void;
}

export function Lobby({ mode, name, look, weapon, glacierSkin, onMode, onName, onLook, onWeapon, onPlay }: Props) {
  const { view: passView } = useLiftPass();
  const arena = useSyncExternalStore(subscribeArenaStats, getArenaStats);
  const [passModal, setPassModal] = useState<'closed' | 'manage' | 'gate'>('closed');

  const handlePlay = () => {
    if (passView && passView.passkeys && !passView.key) {
      setPassModal('gate');
      return;
    }
    onPlay();
  };

  return (
    <main className="lobby">
      <h1 className="title">Call of Yetis</h1>

      <Bib className="name-bib" color={LOOKS[look].color}>
        <label htmlFor="name">Your name</label>
        <input id="name" value={name} maxLength={16} spellCheck={false} autoComplete="off" onChange={(e) => onName(e.target.value)} enterKeyHint="done" onKeyDown={(e) => { if (e.key !== 'Enter') return; if (matchMedia('(pointer: coarse)').matches) e.currentTarget.blur(); else handlePlay(); }} />
        <PassClip name={name} onOpen={() => setPassModal('manage')} />
      </Bib>

      <div className="lobby-play">
        <div className={`lobby-pass ${passView?.key ? 'is-connected' : ''}`}>
          {passView?.key ? (
            <>
              <div className="lobby-pass-meta">
                <code className="lobby-pass-addr" title={passView.key.address}>{shortAddress(passView.key.address)}</code>
                <span className="lobby-pass-tier">{arena.rankTier}</span>
                <span className={`lobby-pass-nft ${arena.passObjectId ? 'is-live' : ''}`}>
                  {arena.passObjectId ? 'Pass NFT Live' : 'Mint Free NFT'}
                </span>
              </div>
              <button type="button" className="lobby-pass-btn" onClick={() => setPassModal('manage')}>Open Pass</button>
            </>
          ) : (
            <>
              <span className="lobby-pass-label">Sui Lift Pass · 0 SUI gas</span>
              <button type="button" className="lobby-pass-btn is-cta" onClick={() => setPassModal('manage')}>Connect Passkey</button>
            </>
          )}
        </div>

        <div className="modes" role="group" aria-label="Mode">
          {MODES.map((m) => <button key={m.id} type="button" className="mode" aria-pressed={m.id === mode} onClick={() => onMode(m.id)}>{m.name}</button>)}
        </div>
        <Button kind="main" className="play" onClick={handlePlay}>Play</Button>
        <p>{MODES.find((m) => m.id === mode)!.rules}</p>
      </div>

      <section className="lobby-pick sign">
        <fieldset>
          <legend>Yeti</legend>
          <div className="looks">
            {LOOKS.map((l, i) => (
              <button key={l.file} type="button" className="look" aria-pressed={i === look} onClick={() => onLook(i)}>
                <i style={{ background: l.color }} />
                {l.name}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Weapon</legend>
          {glacierSkin && <p className="glacier-badge" role="status">Glacier Skin Active</p>}
          <div className="weapons">
            {(Object.keys(WEAPONS) as WeaponId[]).map((id) => (
              <button key={id} type="button" className="weapon" aria-pressed={id === weapon} onClick={() => onWeapon(id)}>
                <b>{WEAPONS[id].name}</b>
                <span>{WEAPONS[id].blurb}</span>
              </button>
            ))}
          </div>
        </fieldset>
      </section>

      {passModal !== 'closed' && createPortal(
        <PassOffice
          name={name}
          gate={passModal === 'gate'}
          onDropIn={passModal === 'gate' ? onPlay : undefined}
          onClose={() => setPassModal('closed')}
        />,
        document.body,
      )}
    </main>
  );
}
