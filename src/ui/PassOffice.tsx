import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { encode } from 'uqr';
import { toSui } from '../pass/amount';
import {
  createMatchStake,
  getArenaPackageId,
  getArenaStats,
  hydratePassFromChain,
  mintPassNFT,
  subscribeArenaStats,
  syncMatchStats,
  verifyMainnetLofi,
} from '../pass/arena';
import { getLiftPass, peekLiftPass, type LiftPass, type PassView } from '../pass/LiftPass';
import { Button } from './parts';

const EMPTY_WATCH = () => () => {};
const EMPTY_VIEW = () => null;

/** Shared React hook for live Lift Pass state across Lobby, PassOffice and Results. */
export function useLiftPass(): { pass: LiftPass | null; view: PassView | null; error: string | null } {
  const [pass, setPass] = useState<LiftPass | null>(peekLiftPass);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (pass) return;
    let active = true;
    getLiftPass().then(
      (p) => { if (active) setPass(p); },
      (e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Pass terminal offline.'); },
    );
    return () => { active = false; };
  }, [pass]);
  const view = useSyncExternalStore(
    pass ? pass.watch : EMPTY_WATCH,
    pass ? pass.view : EMPTY_VIEW,
  );
  return { pass, view, error };
}

export function shortAddress(address: string): string {
  return address.length > 12 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address;
}

type Desk = 'card' | 'fill' | 'send' | 'water' | 'stake' | 'lofi';

interface DoneNotice {
  text: string;
  explorerUrl?: string;
}

/** Lobby badge trigger that opens the Lift Pass modal. */
export function PassClip({ name, onOpen }: { name: string; onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="pass-clip"
        onClick={() => (onOpen ? onOpen() : setOpen(true))}
        aria-label="Open Lift Pass wallet"
      >
        <i />Pass
      </button>
      {!onOpen && open && createPortal(<PassOffice name={name} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

export function PassOffice({
  name,
  gate = false,
  onDropIn,
  onClose,
}: {
  name: string;
  gate?: boolean;
  onDropIn?: () => void;
  onClose: () => void;
}) {
  const { pass, view, error } = useLiftPass();
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    box.current?.showModal();
  }, []);

  const dropIn = () => {
    box.current?.close();
    onDropIn?.();
  };

  return (
    <dialog
      ref={box}
      className="pass-office"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && box.current?.close()}
      aria-label="Lift Pass"
    >
      {pass ? (
        <Pass pass={pass} name={name} gate={gate} onDropIn={onDropIn ? dropIn : undefined} />
      ) : (
        <Card name={name} title={gate ? 'Set up your Sui Lift Pass before dropping in' : 'Lift Pass'}>
          <p>{error ?? 'Loading Lift Pass…'}</p>
        </Card>
      )}
      <div className="pass-footer-actions">
        <Button className="pass-close" onClick={() => box.current?.close()}>Return to Lobby</Button>
        {gate && !view?.key && onDropIn && (
          <button type="button" className="pass-skip" onClick={dropIn}>Continue without Pass</button>
        )}
      </div>
    </dialog>
  );
}

function Card({ name, title, water, glacier, children }: { name: string; title: string; water?: boolean; glacier?: boolean; children: ReactNode }) {
  return (
    <section className={`pass ${water ? 'has-water' : ''} ${glacier ? 'has-glacier' : ''}`}>
      <header><i className="pass-hole" /><span>{title}</span><b>{name || 'Yeti'}</b></header>
      <div className="pass-body">{children}</div>
    </section>
  );
}

function Pass({ pass, name, gate, onDropIn }: { pass: LiftPass; name: string; gate?: boolean; onDropIn?: () => void }) {
  const v = useSyncExternalStore(pass.watch, pass.view);
  const arena = useSyncExternalStore(subscribeArenaStats, getArenaStats);
  const [desk, setDesk] = useState<Desk>('card');
  const [done, setDone] = useState<DoneNotice | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = window.setInterval(() => { if (!document.hidden) void pass.refresh(); }, 15_000);
    return () => window.clearInterval(t);
  }, [pass]);

  useEffect(() => {
    if (v.key?.address) void hydratePassFromChain(v.key.address, v.network);
  }, [v.key?.address, v.network]);

  const go = (d: Desk) => { setDone(null); setDesk(d); };
  const real = v.network === 'mainnet';
  const pkgReady = getArenaPackageId() !== null;

  const onMintPass = async () => {
    setBusy(true);
    setDone(null);
    const res = await mintPassNFT(pass, name || 'Yeti');
    setBusy(false);
    setDone({ text: res.message, explorerUrl: res.explorerUrl });
  };

  const onSyncStats = async () => {
    setBusy(true);
    setDone(null);
    const res = await syncMatchStats(pass);
    setBusy(false);
    setDone({ text: res.message, explorerUrl: res.explorerUrl });
  };

  const title = gate && !v.key
    ? 'Set up your Sui Lift Pass before dropping in'
    : real
      ? 'Lift Pass'
      : 'Practice Pass · Testnet';

  return (
    <Card name={name} title={title} water={v.water > 0n} glacier={arena.glacierSkin}>
      {!v.key ? <Counter pass={pass} v={v} gate={gate} />
        : desk === 'fill' ? <Fill address={v.key.address} real={real} />
        : desk === 'send' || desk === 'water' ? <Pay key={desk} pass={pass} v={v} water={desk === 'water'} onDone={(text) => { setDesk('card'); setDone({ text }); }} />
        : desk === 'stake' ? <StakeDesk pass={pass} v={v} pkgReady={pkgReady} onDone={(text, explorerUrl) => { setDesk('card'); setDone({ text, explorerUrl }); }} />
        : desk === 'lofi' ? <LofiDesk defaultAddress={v.key.address} onDone={(text) => { setDesk('card'); setDone({ text }); }} />
        : (
          <>
            {gate && onDropIn && (
              <Button kind="main" className="pass-dropin" onClick={onDropIn}>Drop into Match</Button>
            )}
            <div className="pass-wallet-line">
              <p className="pass-sum"><b>{v.balance === null ? '…' : toSui(v.balance)}</b> SUI</p>
              <code className="pass-addr" title={v.key.address}>{shortAddress(v.key.address)}</code>
            </div>
            <div className="pass-row"><Button onClick={() => go('fill')}>Deposit</Button><Button onClick={() => go('send')}>Transfer</Button><Button className="is-water" onClick={() => go('water')}>Sponsor Clean Water</Button></div>

            <div className="pass-arena">
              <div className="pass-arena-head">
                <span className="pass-rank">Tier: <b>{arena.rankTier}</b></span>
                {arena.glacierSkin
                  ? <span className="glacier-badge">Glacier Skin Active</span>
                  : <span className="pass-small">Glacier: 1 win, 5 KOs or $LOFI</span>}
              </div>
              <dl className="pass-stats">
                <div><dt>Knockouts</dt><dd>{arena.kills}</dd></div>
                <div><dt>Wins</dt><dd>{arena.wins}</dd></div>
                <div><dt>Boombox</dt><dd>{arena.boomboxSecs}s</dd></div>
              </dl>
              <p className="pass-nft-status">
                {arena.passObjectId
                  ? <>Pass NFT Live <code>{shortAddress(arena.passObjectId)}</code></>
                  : 'No LiftPassNFT minted yet (0 SUI gas)'}
              </p>
              <div className="pass-arena-actions">
                <Button disabled={busy || v.working !== null} onClick={() => void onMintPass()}>
                  {pkgReady ? (arena.passObjectId ? 'Mint New Pass NFT' : 'Mint Lift Pass NFT') : 'Mint Pass (Preview)'}
                </Button>
                <Button disabled={busy || v.working !== null} onClick={() => void onSyncStats()}>
                  {pkgReady ? 'Sync Stats' : 'Sync (Preview)'}
                </Button>
                <Button disabled={busy || v.working !== null} onClick={() => go('stake')}>Match Stake</Button>
                <Button disabled={busy || v.working !== null} onClick={() => go('lofi')}>Verify $LOFI</Button>
              </div>
            </div>

            {v.water > 0n && <p className="pass-water">Supporter Stripe unlocked - {toSui(v.water)} SUI contributed to clean water.</p>}
            <button type="button" className="pass-text" onClick={() => { pass.handIn(); setDone(null); }}>Disconnect Pass</button>
          </>
        )}
      {v.key && desk !== 'card' && <button type="button" className="pass-text" onClick={() => go('card')}>Back to Pass</button>}
      {done && (
        <p className="pass-done" role="status">
          {done.text}
          {done.explorerUrl && (
            <>
              {' '}
              <a className="pass-explorer" href={done.explorerUrl} target="_blank" rel="noopener noreferrer">
                SuiScan ↗
              </a>
            </>
          )}
        </p>
      )}
      {v.problem && <p className="pass-problem" role="alert">{v.problem}</p>}
    </Card>
  );
}

/** Unauthenticated state: passkey creation and recovery entrypoints. */
function Counter({ pass, v, gate }: { pass: LiftPass; v: PassView; gate?: boolean }) {
  const off = v.working !== null;
  const arena = useSyncExternalStore(subscribeArenaStats, getArenaStats);
  return (
    <>
      <p>
        {gate
          ? 'Create or unlock your hardware-backed Sui Passkey to mint your free LiftPassNFT, track on-chain rank and sync match stats with 0 SUI gas.'
          : 'Sui Lift Pass for evolving arena NFTs, match stakes and clean-water sponsorship. Mint and sync with 0 SUI gas.'}
      </p>
      {arena.glacierSkin && <p className="glacier-badge">Glacier Skin Active</p>}
      <div className="pass-doors">
        {v.passkeys && <Button kind="main" disabled={off} onClick={() => void pass.create()}>{v.returning ? 'Unlock Passkey' : 'Create Passkey'}</Button>}
      </div>
      {!v.passkeys && <p>Requires an HTTPS browser with WebAuthn support.</p>}
      {v.passkeys && !v.returning && <button type="button" className="pass-text" disabled={off} onClick={() => void pass.recover()}>Link existing Passkey</button>}
      <p className="pass-small">{v.working ?? 'Hardware-backed passkey - keep a backup in your password manager; lost keys cannot be reissued.'}</p>
    </>
  );
}

function Fill({ address, real }: { address: string; real: boolean }) {
  const [copied, setCopied] = useState(false);
  const { size, data } = encode(address, { border: 0 });
  const path = data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('');
  return (
    <div className="pass-fill">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Sui deposit QR code" shapeRendering="crispEdges"><path d={path} fill="currentColor" /></svg>
      <div><p>Deposit SUI on Sui {real ? 'Mainnet' : 'Testnet'}.</p><code>{address}</code><Button onClick={() => void navigator.clipboard.writeText(address).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy Address'}</Button></div>
    </div>
  );
}

function Pay({ pass, v, water, onDone }: { pass: LiftPass; v: PassView; water: boolean; onDone: (text: string) => void }) {
  const [amount, setAmount] = useState(''), [to, setTo] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await (water ? pass.giveWater(amount) : pass.send(amount, to))) onDone(water ? `Supporter Stripe unlocked - ${amount} SUI routed to clean water.` : `Transferred ${amount} SUI.`);
  };
  return (
    <form className="pass-pay" onSubmit={(e) => void submit(e)}>
      {!water && <label>Recipient Address<input value={to} onChange={(e) => setTo(e.target.value)} placeholder="0x…" autoComplete="off" spellCheck={false} /></label>}
      <label>Amount (SUI)<input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder={v.balance === null ? '' : `Available: ${toSui(v.balance)}`} autoComplete="off" /></label>
      <p className="pass-small">{water ? 'Routes directly to the official Lofi clean-water initiative treasury. Sui transfers are final and cannot be reversed.' : 'Sui transfers are final and cannot be reversed.'}</p>
      <Button kind="main" type="submit" disabled={v.working !== null}>{v.working ?? (water ? 'Sponsor Clean Water' : 'Confirm Transfer')}</Button>
    </form>
  );
}

function StakeDesk({
  pass,
  v,
  pkgReady,
  onDone,
}: {
  pass: LiftPass;
  v: PassView;
  pkgReady: boolean;
  onDone: (text: string, explorerUrl?: string) => void;
}) {
  const [matchId, setMatchId] = useState('');
  const [amount, setAmount] = useState('0.5');
  const [referee, setReferee] = useState(v.key?.address ?? '');
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await createMatchStake(pass, matchId, amount, referee);
    if (res.ok) onDone(res.message, res.explorerUrl);
    else setError(res.message);
  };
  return (
    <form className="pass-pay" onSubmit={(e) => void submit(e)}>
      <label>Match ID<input value={matchId} onChange={(e) => setMatchId(e.target.value)} placeholder="alpine-01" autoComplete="off" spellCheck={false} /></label>
      <label>Stake (Testnet SUI)<input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0.5" autoComplete="off" /></label>
      <label>Referee Address<input value={referee} onChange={(e) => setReferee(e.target.value)} placeholder="0x…" autoComplete="off" spellCheck={false} /></label>
      <p className="pass-small">
        {pkgReady
          ? 'Locks SUI into a shared MatchStake escrow until an opponent matches and the match referee settles the pot.'
          : 'Preview mode - set VITE_ARENA_PACKAGE_ID to lock Testnet SUI on-chain.'}
      </p>
      {error && <p className="pass-problem" role="alert">{error}</p>}
      <Button kind="main" type="submit" disabled={v.working !== null}>{v.working ?? (pkgReady ? 'Create Match Stake' : 'Preview Match Stake')}</Button>
    </form>
  );
}

function LofiDesk({ defaultAddress, onDone }: { defaultAddress: string; onDone: (text: string) => void }) {
  const [address, setAddress] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setChecking(true);
    setError(null);
    const target = address.trim() || defaultAddress;
    const res = await verifyMainnetLofi(target);
    setChecking(false);
    if (res.ok) onDone(res.message);
    else setError(res.message);
  };

  return (
    <form className="pass-pay pass-lofi" onSubmit={(e) => void submit(e)}>
      <label>
        Sui Mainnet Address holding $LOFI
        <input
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="0x… (leave blank for Lift Pass address)"
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <p className="pass-small">
        Read-only Sui Mainnet check to unlock the Glacier Weapon Skin. No wallet connection or signature required.
      </p>
      {error && <p className="pass-problem" role="alert">{error}</p>}
      <Button kind="main" type="submit" disabled={checking}>
        {checking ? 'Checking Sui Mainnet…' : 'Verify $LOFI on Mainnet'}
      </Button>
    </form>
  );
}
