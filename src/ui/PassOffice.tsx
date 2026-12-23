import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { encode } from 'uqr';
import { toSui } from '../pass/amount';
import {
  createMatchStake,
  getArenaPackageId,
  getArenaStats,
  mintPassNFT,
  setPassObjectId,
  subscribeArenaStats,
  syncMatchStats,
  verifyMainnetLofi,
} from '../pass/arena';
import type { LiftPass, PassView } from '../pass/LiftPass';
import { Button } from './parts';

/** Lazily initializes and memoizes the LiftPass singleton on first modal open. */
let office: Promise<LiftPass> | null = null;
const issue = () => (office ??= import('../pass/LiftPass').then((m) => m.LiftPass.issue()).catch((e: unknown) => { office = null; throw e; }));

type Desk = 'card' | 'fill' | 'send' | 'water' | 'stake';

/** Lobby badge trigger that mounts the Lift Pass modal via a portal. */
export function PassClip({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="pass-clip" onClick={() => setOpen(true)} aria-label="Open Lift Pass wallet"><i />Pass</button>
      {open && createPortal(<PassOffice name={name} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function PassOffice({ name, onClose }: { name: string; onClose: () => void }) {
  const [pass, setPass] = useState<LiftPass | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    box.current?.showModal();
    issue().then(setPass, (e: unknown) => setClosed(e instanceof Error ? e.message : 'Pass terminal offline.'));
  }, []);
  return (
    <dialog ref={box} className="pass-office" onClose={onClose} onClick={(e) => e.target === e.currentTarget && box.current?.close()} aria-label="Lift Pass">
      {pass ? <Pass pass={pass} name={name} /> : <Card name={name} title="Lift Pass"><p>{closed ?? 'Loading Lift Pass…'}</p></Card>}
      <Button className="pass-close" onClick={() => box.current?.close()}>Return to Lobby</Button>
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

function Pass({ pass, name }: { pass: LiftPass; name: string }) {
  const v = useSyncExternalStore(pass.watch, pass.view);
  const arena = useSyncExternalStore(subscribeArenaStats, getArenaStats);
  const [desk, setDesk] = useState<Desk>('card');
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = window.setInterval(() => { if (!document.hidden) void pass.refresh(); }, 15_000);
    return () => window.clearInterval(t);
  }, [pass]);
  const go = (d: Desk) => { setDone(null); setDesk(d); };
  const real = v.network === 'mainnet';
  const pkgReady = getArenaPackageId() !== null;

  const onMintPass = async () => {
    setBusy(true);
    setDone(null);
    const res = await mintPassNFT(pass, name || 'Yeti');
    setBusy(false);
    setDone(res.message);
  };

  const onSyncStats = async () => {
    setBusy(true);
    setDone(null);
    const res = await syncMatchStats(pass);
    setBusy(false);
    setDone(res.message);
  };

  const onVerifyLofi = async () => {
    if (!v.key) return;
    setBusy(true);
    setDone(null);
    const res = await verifyMainnetLofi(v.key.address);
    setBusy(false);
    setDone(res.message);
  };

  return (
    <Card name={name} title={real ? 'Lift Pass' : 'Practice Pass · Testnet'} water={v.water > 0n} glacier={arena.glacierSkin}>
      {!v.key ? <Counter pass={pass} v={v} />
        : desk === 'fill' ? <Fill address={v.key.address} real={real} />
        : desk === 'send' || desk === 'water' ? <Pay key={desk} pass={pass} v={v} water={desk === 'water'} onDone={(t) => { setDesk('card'); setDone(t); }} />
        : desk === 'stake' ? <StakeDesk pass={pass} v={v} pkgReady={pkgReady} onDone={(t) => { setDesk('card'); setDone(t); }} />
        : (
          <>
            <p className="pass-sum"><b>{v.balance === null ? '…' : toSui(v.balance)}</b> SUI</p>
            <div className="pass-row"><Button onClick={() => go('fill')}>Deposit</Button><Button onClick={() => go('send')}>Transfer</Button><Button className="is-water" onClick={() => go('water')}>Sponsor Clean Water</Button></div>

            <div className="pass-arena">
              <div className="pass-arena-head">
                <span className="pass-rank">Tier: <b>{arena.rankTier}</b></span>
                {arena.glacierSkin
                  ? <span className="glacier-badge">Glacier Skin Active</span>
                  : <span className="pass-small">Glacier: 1 win, 5 KOs, or $LOFI</span>}
              </div>
              <dl className="pass-stats">
                <div><dt>Knockouts</dt><dd>{arena.kills}</dd></div>
                <div><dt>Wins</dt><dd>{arena.wins}</dd></div>
                <div><dt>Boombox</dt><dd>{arena.boomboxSecs}s</dd></div>
              </dl>
              {pkgReady && (
                <label className="pass-id-input">
                  LiftPassNFT Object ID (optional for sync)
                  <input
                    value={arena.passObjectId ?? ''}
                    onChange={(e) => setPassObjectId(e.target.value.trim() || null)}
                    placeholder="0x…"
                    spellCheck={false}
                    autoComplete="off"
                  />
                </label>
              )}
              <div className="pass-arena-actions">
                <Button disabled={busy || v.working !== null} onClick={() => void onMintPass()}>
                  {pkgReady ? 'Mint Lift Pass NFT' : 'Mint Pass (Preview)'}
                </Button>
                <Button disabled={busy || v.working !== null} onClick={() => void onSyncStats()}>
                  {pkgReady ? 'Sync Stats' : 'Sync (Preview)'}
                </Button>
                <Button disabled={busy || v.working !== null} onClick={() => go('stake')}>Match Stake</Button>
                <Button disabled={busy || v.working !== null} onClick={() => void onVerifyLofi()}>Verify $LOFI</Button>
              </div>
            </div>

            {v.water > 0n && <p className="pass-water">Supporter Stripe unlocked - {toSui(v.water)} SUI contributed to clean water.</p>}
            <button type="button" className="pass-text" onClick={() => { pass.handIn(); setDone(null); }}>Disconnect Pass</button>
          </>
        )}
      {v.key && desk !== 'card' && <button type="button" className="pass-text" onClick={() => go('card')}>Back to Pass</button>}
      {done && <p className="pass-done" role="status">{done}</p>}
      {v.problem && <p className="pass-problem" role="alert">{v.problem}</p>}
    </Card>
  );
}

/** Unauthenticated state: passkey creation/recovery and optional Google zkLogin entrypoints. */
function Counter({ pass, v }: { pass: LiftPass; v: PassView }) {
  const off = v.working !== null;
  const arena = useSyncExternalStore(subscribeArenaStats, getArenaStats);
  return (
    <>
      <p>Optional Sui Lift Pass for evolving arena NFTs, match stakes, and clean-water sponsorship. Play free without one.</p>
      {arena.glacierSkin && <p className="glacier-badge">Glacier Skin Active</p>}
      <div className="pass-doors">
        {v.passkeys && <Button kind="main" disabled={off} onClick={() => void pass.create()}>{v.returning ? 'Unlock Passkey' : 'Create Passkey'}</Button>}
        {v.google && <Button disabled={off} onClick={() => void pass.withGoogle()}>Sign in with Google</Button>}
      </div>
      {!v.passkeys && !v.google && <p>Requires an HTTPS browser with WebAuthn support.</p>}
      {v.passkeys && !v.returning && <button type="button" className="pass-text" disabled={off} onClick={() => void pass.recover()}>Link existing Passkey</button>}
      <p className="pass-small">{v.working ?? (v.google ? 'Passkeys and Google zkLogin resolve to separate Sui addresses.' : 'Hardware-backed passkey - keep a backup in your password manager; lost keys cannot be reissued.')}</p>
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

function StakeDesk({ pass, v, pkgReady, onDone }: { pass: LiftPass; v: PassView; pkgReady: boolean; onDone: (text: string) => void }) {
  const [matchId, setMatchId] = useState('');
  const [amount, setAmount] = useState('0.5');
  const [referee, setReferee] = useState(v.key?.address ?? '');
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await createMatchStake(pass, matchId, amount, referee);
    if (res.ok) onDone(res.message);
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
