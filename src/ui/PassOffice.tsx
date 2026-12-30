import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { encode } from 'uqr';
import {
  getArenaPackageId,
  getArenaStats,
  hasWaterSupporter,
  hydratePassFromChain,
  mintPassNFT,
  subscribeArenaStats,
  syncMatchStats,
  verifyMainnetLofi,
  verifyMainnetWaterTx,
  WATER_MAINNET_WALLET,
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

type Desk = 'card' | 'address' | 'water' | 'lofi';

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

  const [waterUnlocked, setWaterUnlocked] = useState(() => hasWaterSupporter());
  const title = gate && !v.key
    ? 'Set up your Sui Lift Pass before dropping in'
    : 'Sui Lift Pass · Sponsored Gas';

  return (
    <Card name={name} title={title} water={waterUnlocked || v.water > 0n} glacier={arena.glacierSkin}>
      {!v.key ? <Counter pass={pass} v={v} gate={gate} />
        : desk === 'address' ? <AddressDesk address={v.key.address} network={v.network} />
        : desk === 'water' ? <WaterDesk onDone={(text) => { setWaterUnlocked(true); setDesk('card'); setDone({ text }); }} />
        : desk === 'lofi' ? <LofiDesk defaultAddress={v.key.address} onDone={(text) => { setDesk('card'); setDone({ text }); }} />
        : (
          <>
            {gate && onDropIn && (
              <Button kind="main" className="pass-dropin" onClick={onDropIn}>Drop into Match</Button>
            )}
            <div className="pass-wallet-line">
              <p className="pass-sum"><b>{arena.rankTier}</b> Pass</p>
              <code className="pass-addr" title={v.key.address}>{shortAddress(v.key.address)}</code>
            </div>
            <div className="pass-row">
              <Button onClick={() => go('address')}>Pass Address</Button>
              <Button className="is-water" onClick={() => go('water')}>Clean Water Drive</Button>
            </div>

            <div className="pass-arena">
              <div className="pass-arena-head">
                <span className="pass-rank">Gas: <b>Sponsored (0 SUI)</b></span>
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
                {arena.passObjectId ? (
                  <>
                    <span>Pass NFT Linked <code>{shortAddress(arena.passObjectId)}</code></span>
                    <a
                      className="pass-explorer"
                      href={`https://suiscan.xyz/${v.network}/object/${arena.passObjectId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      SuiScan ↗
                    </a>
                  </>
                ) : (
                  'No LiftPassNFT minted yet (free gas)'
                )}
              </p>
              <div className="pass-arena-actions">
                {!arena.passObjectId && (
                  <Button kind="main" className="btn-full" disabled={busy || v.working !== null} onClick={() => void onMintPass()}>
                    {pkgReady ? 'Mint Lift Pass NFT' : 'Mint Pass (Preview)'}
                  </Button>
                )}
                <Button disabled={busy || v.working !== null || !arena.passObjectId} onClick={() => void onSyncStats()}>
                  {pkgReady ? 'Sync Stats' : 'Sync (Preview)'}
                </Button>
                <Button disabled={busy || v.working !== null} onClick={() => go('lofi')}>Verify $LOFI</Button>
              </div>
            </div>

            {(waterUnlocked || v.water > 0n) && <p className="pass-water">Clean Water Supporter Stripe unlocked on your Lift Pass.</p>}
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

function AddressDesk({ address, network }: { address: string; network: 'testnet' | 'mainnet' }) {
  const [copied, setCopied] = useState(false);
  const { size, data } = encode(address, { border: 0 });
  const path = data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('');
  return (
    <div className="pass-fill">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Sui Lift Pass QR code" shapeRendering="crispEdges"><path d={path} fill="currentColor" /></svg>
      <div>
        <p>Your Sui {network === 'mainnet' ? 'Mainnet' : 'Testnet'} Lift Pass address. Gas for minting and stat sync is sponsored (no SUI needed).</p>
        <code>{address}</code>
        <div className="pass-fill-actions">
          <Button onClick={() => void navigator.clipboard.writeText(address).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy Address'}</Button>
          <a className="pass-explorer" href={`https://suiscan.xyz/${network}/account/${address}`} target="_blank" rel="noopener noreferrer">SuiScan ↗</a>
        </div>
      </div>
    </div>
  );
}

function WaterDesk({ onDone }: { onDone: (text: string) => void }) {
  const [copied, setCopied] = useState(false);
  const [txInput, setTxInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setChecking(true);
    setError(null);
    const res = await verifyMainnetWaterTx(txInput);
    setChecking(false);
    if (res.ok) onDone(res.message);
    else setError(res.message);
  };

  return (
    <form className="pass-pay" onSubmit={(e) => void submit(e)}>
      <p className="pass-small">
        Send SUI, USDC or LOFI on Sui Mainnet from your own external wallet to the official Lofi Foundation drive (donate.lofifoundation.com):
      </p>
      <code className="pass-addr">{WATER_MAINNET_WALLET}</code>
      <Button onClick={() => void navigator.clipboard.writeText(WATER_MAINNET_WALLET).then(() => setCopied(true))}>
        {copied ? 'Copied Address' : 'Copy Mainnet Drive Address'}
      </Button>
      <label>
        Paste Mainnet Tx Link or Digest
        <input
          value={txInput}
          onChange={(e) => setTxInput(e.target.value)}
          placeholder="suiscan.xyz/mainnet/tx/…"
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <p className="pass-small">Read-only verification against Sui Mainnet. Never debits your Testnet Lift Pass.</p>
      {error && <p className="pass-problem" role="alert">{error}</p>}
      <Button kind="main" type="submit" disabled={checking}>
        {checking ? 'Verifying on Mainnet…' : 'Verify Mainnet Tx'}
      </Button>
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
