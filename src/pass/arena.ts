import { SuiGrpcClient } from '@mysten/sui/grpc';
import { Transaction } from '@mysten/sui/transactions';
import { isValidSuiAddress } from '@mysten/sui/utils';
import { toMist } from './amount';
import type { LiftPass } from './LiftPass';

export type RankTier = 'Rookie' | 'Powder' | 'Alpine' | 'Apex';

/** Official mainnet $LOFI coin type on Sui. */
export const LOFI_MAINNET_COIN_TYPE =
  '0xf22da9a24ad027cccb5f2d496cbe91de953d363513db08a3a734d361c7c17503::LOFI::LOFI';

const STORAGE_KEY = 'coy_arena_stats_v1';

export interface ArenaStats {
  callsign: string;
  kills: number;
  wins: number;
  boomboxSecs: number;
  unsyncedKills: number;
  unsyncedWins: number;
  unsyncedBoomboxSecs: number;
  rankTier: RankTier;
  glacierSkin: boolean;
  lofiHolder: boolean;
  passObjectId: string | null;
}

export interface ArenaActionResult {
  mode: 'onchain' | 'preview';
  ok: boolean;
  message: string;
  digest?: string | null;
  explorerUrl?: string;
}

export function txExplorerUrl(digest: string, network: 'testnet' | 'mainnet' = 'testnet'): string {
  return `https://suiscan.xyz/${network}/tx/${digest}`;
}

/** Computes tactical Alpine Resort rank tier (matches Move `call_of_yetis::arena::compute_rank_tier`). */
export function computeRankTier(kills: number, wins: number): RankTier {
  if (wins >= 10 || kills >= 100) return 'Apex';
  if (wins >= 5 || kills >= 40) return 'Alpine';
  if (wins >= 1 || kills >= 10) return 'Powder';
  return 'Rookie';
}

/**
 * Glacier Weapon Skin unlocks once the player has:
 * - at least 1 win, OR
 * - at least 5 knockouts, OR
 * - verified a mainnet $LOFI balance, OR
 * - an on-chain LiftPassNFT with `glacier_skin = true`.
 */
export function hasGlacierSkinUnlock(params: {
  kills: number;
  wins: number;
  lofiHolder?: boolean;
  onChainGlacier?: boolean;
}): boolean {
  return (
    params.wins >= 1 ||
    params.kills >= 5 ||
    Boolean(params.lofiHolder) ||
    Boolean(params.onChainGlacier)
  );
}

/** Returns configured `VITE_ARENA_PACKAGE_ID` when published, or `null` for preview mode. */
export function getArenaPackageId(envOverride?: Record<string, string | undefined>): string | null {
  const vitePkg =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_ARENA_PACKAGE_ID as string | undefined)
      : undefined;
  const raw = envOverride ? envOverride.VITE_ARENA_PACKAGE_ID : vitePkg;
  const trimmed = raw?.trim() ?? '';
  if (!trimmed || /^0x0+$/.test(trimmed)) return null;
  if (!/^0x[0-9a-fA-F]{1,64}$/.test(trimmed)) return null;
  return trimmed;
}

// ---- Local reactive store (synced across Lobby, PassOffice and Viewmodel)

const listeners = new Set<() => void>();

function defaultStats(): ArenaStats {
  return {
    callsign: 'Yeti',
    kills: 0,
    wins: 0,
    boomboxSecs: 0,
    unsyncedKills: 0,
    unsyncedWins: 0,
    unsyncedBoomboxSecs: 0,
    rankTier: 'Rookie',
    glacierSkin: false,
    lofiHolder: false,
    passObjectId: null,
  };
}

function readStored(): ArenaStats {
  try {
    if (typeof localStorage === 'undefined') return defaultStats();
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultStats();
    const parsed = JSON.parse(raw) as Partial<ArenaStats>;
    const kills = Math.max(0, Number(parsed.kills) || 0);
    const wins = Math.max(0, Number(parsed.wins) || 0);
    const boomboxSecs = Math.max(0, Number(parsed.boomboxSecs) || 0);
    const lofiHolder = Boolean(parsed.lofiHolder);
    const glacierSkin = hasGlacierSkinUnlock({
      kills,
      wins,
      lofiHolder,
      onChainGlacier: Boolean(parsed.glacierSkin),
    });
    return {
      callsign: typeof parsed.callsign === 'string' && parsed.callsign ? parsed.callsign : 'Yeti',
      kills,
      wins,
      boomboxSecs,
      unsyncedKills: Math.max(0, Number(parsed.unsyncedKills) || 0),
      unsyncedWins: Math.max(0, Number(parsed.unsyncedWins) || 0),
      unsyncedBoomboxSecs: Math.max(0, Number(parsed.unsyncedBoomboxSecs) || 0),
      rankTier: computeRankTier(kills, wins),
      glacierSkin,
      lofiHolder,
      passObjectId: typeof parsed.passObjectId === 'string' && parsed.passObjectId ? parsed.passObjectId : null,
    };
  } catch {
    return defaultStats();
  }
}

let currentStats: ArenaStats = readStored();

function persist(next: ArenaStats) {
  currentStats = next;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage errors in private browsing.
  }
  for (const fn of listeners) fn();
}

export function getArenaStats(): ArenaStats {
  return currentStats;
}

export function subscribeArenaStats(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Updates local career stats after a finished match and unlocks Glacier Weapon Skin when eligible. */
export function recordLocalMatchProgress(params: {
  callsign?: string;
  killsAdded: number;
  won: boolean;
  boomboxAdded: number;
}): ArenaStats {
  const kills = currentStats.kills + Math.max(0, Math.floor(params.killsAdded));
  const wins = currentStats.wins + (params.won ? 1 : 0);
  const boomboxSecs = currentStats.boomboxSecs + Math.max(0, Math.floor(params.boomboxAdded));
  const next: ArenaStats = {
    ...currentStats,
    callsign: params.callsign?.trim() || currentStats.callsign,
    kills,
    wins,
    boomboxSecs,
    unsyncedKills: currentStats.unsyncedKills + Math.max(0, Math.floor(params.killsAdded)),
    unsyncedWins: currentStats.unsyncedWins + (params.won ? 1 : 0),
    unsyncedBoomboxSecs: currentStats.unsyncedBoomboxSecs + Math.max(0, Math.floor(params.boomboxAdded)),
    rankTier: computeRankTier(kills, wins),
    glacierSkin: hasGlacierSkinUnlock({
      kills,
      wins,
      lofiHolder: currentStats.lofiHolder,
      onChainGlacier: currentStats.glacierSkin,
    }),
  };
  persist(next);
  return next;
}

export function setLofiHolderStatus(verified: boolean): ArenaStats {
  const next: ArenaStats = {
    ...currentStats,
    lofiHolder: verified,
    glacierSkin: hasGlacierSkinUnlock({
      kills: currentStats.kills,
      wins: currentStats.wins,
      lofiHolder: verified,
      onChainGlacier: currentStats.glacierSkin,
    }),
  };
  persist(next);
  return next;
}

export function setPassObjectId(passObjectId: string | null): ArenaStats {
  const next: ArenaStats = { ...currentStats, passObjectId };
  persist(next);
  return next;
}

function parseUint(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

/** Discovers the player's owned LiftPassNFT on-chain and merges stats while preserving higher local unsynced counts. */
export async function hydratePassFromChain(
  address: string,
  network: 'testnet' | 'mainnet' = 'testnet',
): Promise<ArenaStats> {
  const pkg = getArenaPackageId();
  if (!pkg || !address || !isValidSuiAddress(address)) return currentStats;
  try {
    const client = new SuiGrpcClient({ network, baseUrl: `https://fullnode.${network}.sui.io:443` });
    const { objects } = await client.listOwnedObjects({
      owner: address,
      type: `${pkg}::arena::LiftPassNFT`,
      include: { json: true },
      limit: 1,
    });
    const first = objects[0];
    if (!first) return currentStats;

    const fields = (first.json ?? {}) as Record<string, unknown>;
    const chainKills = parseUint(fields.kills);
    const chainWins = parseUint(fields.wins);
    const chainBoombox = parseUint(fields.boombox_secs ?? fields.boomboxSecs);
    const chainGlacier = Boolean(fields.glacier_skin ?? fields.glacierSkin);
    const chainCallsign =
      typeof fields.callsign === 'string' && fields.callsign.trim()
        ? fields.callsign.trim()
        : currentStats.callsign;

    const kills = Math.max(currentStats.kills, chainKills + currentStats.unsyncedKills);
    const wins = Math.max(currentStats.wins, chainWins + currentStats.unsyncedWins);
    const boomboxSecs = Math.max(currentStats.boomboxSecs, chainBoombox + currentStats.unsyncedBoomboxSecs);
    const next: ArenaStats = {
      ...currentStats,
      callsign: chainCallsign,
      kills,
      wins,
      boomboxSecs,
      rankTier: computeRankTier(kills, wins),
      glacierSkin: hasGlacierSkinUnlock({
        kills,
        wins,
        lofiHolder: currentStats.lofiHolder,
        onChainGlacier: currentStats.glacierSkin || chainGlacier,
      }),
      passObjectId: first.objectId,
    };
    persist(next);
    return next;
  } catch {
    return currentStats;
  }
}

// ---- Move Transaction Builders

export function buildMintPassTx(packageId: string, callsign: string, sender: string): Transaction {
  const tx = new Transaction();
  tx.setSender(sender);
  tx.moveCall({
    target: `${packageId}::arena::mint_pass`,
    arguments: [tx.pure.string(callsign.trim() || 'Yeti')],
  });
  return tx;
}

export function buildRecordMatchTx(
  packageId: string,
  passObjectId: string,
  killsAdded: number,
  won: boolean,
  boomboxAdded: number,
  sender: string,
): Transaction {
  const tx = new Transaction();
  tx.setSender(sender);
  tx.moveCall({
    target: `${packageId}::arena::record_match`,
    arguments: [
      tx.object(passObjectId),
      tx.pure.u64(BigInt(Math.max(0, Math.floor(killsAdded)))),
      tx.pure.bool(won),
      tx.pure.u64(BigInt(Math.max(0, Math.floor(boomboxAdded)))),
    ],
  });
  return tx;
}

export function buildCreateStakeTx(
  packageId: string,
  matchId: string,
  mist: bigint,
  referee: string,
  sender: string,
): Transaction {
  const tx = new Transaction();
  tx.setSender(sender);
  const [deposit] = tx.splitCoins(tx.gas, [mist]);
  tx.moveCall({
    target: `${packageId}::arena::create_stake`,
    arguments: [tx.pure.string(matchId.trim()), deposit, tx.pure.address(referee.trim())],
  });
  return tx;
}

// ---- High-level Arena Actions

export async function mintPassNFT(pass: LiftPass, callsign: string): Promise<ArenaActionResult> {
  const cleanName = callsign.trim() || 'Yeti';
  const pkg = getArenaPackageId();
  if (!pkg) {
    persist({ ...currentStats, callsign: cleanName });
    return {
      mode: 'preview',
      ok: true,
      message: `Preview: LiftPassNFT ("${cleanName}") ready; set VITE_ARENA_PACKAGE_ID to mint on Sui Testnet.`,
    };
  }
  const owner = pass.view().key?.address;
  if (owner) {
    const existing = await hydratePassFromChain(owner, pass.view().network);
    if (existing.passObjectId) {
      return {
        mode: 'onchain',
        ok: true,
        message: 'This wallet already has a linked LiftPassNFT.',
      };
    }
  }
  const { ok, digest } = await pass.executeMove((sender) => buildMintPassTx(pkg, cleanName, sender), { gasFree: true });
  if (!ok) {
    return { mode: 'onchain', ok: false, message: pass.view().problem ?? 'Mint failed.' };
  }
  persist({ ...currentStats, callsign: cleanName });
  const view = pass.view();
  if (view.key?.address) {
    await hydratePassFromChain(view.key.address, view.network);
  }
  return {
    mode: 'onchain',
    ok: true,
    digest,
    explorerUrl: digest ? txExplorerUrl(digest, view.network) : undefined,
    message: `LiftPassNFT minted on-chain${digest ? ` (${digest.slice(0, 10)}…)` : ''}.`,
  };
}

export async function syncMatchStats(pass: LiftPass, passObjectId?: string): Promise<ArenaActionResult> {
  const pkg = getArenaPackageId();
  const view = pass.view();
  let targetPass = passObjectId?.trim() || currentStats.passObjectId;
  if (pkg && !targetPass && view.key?.address) {
    const hydrated = await hydratePassFromChain(view.key.address, view.network);
    targetPass = hydrated.passObjectId;
  }
  const killsAdded = currentStats.unsyncedKills;
  const won = currentStats.unsyncedWins > 0;
  const boomboxAdded = currentStats.unsyncedBoomboxSecs;

  if (!pkg || !targetPass) {
    const nextGlacier = hasGlacierSkinUnlock({
      kills: currentStats.kills,
      wins: currentStats.wins,
      lofiHolder: currentStats.lofiHolder,
      onChainGlacier: currentStats.glacierSkin,
    });
    persist({ ...currentStats, glacierSkin: nextGlacier });
    return {
      mode: 'preview',
      ok: true,
      message: !pkg
        ? `Preview: ${currentStats.rankTier} (${currentStats.kills} KOs, ${currentStats.wins} wins) ready; set VITE_ARENA_PACKAGE_ID to sync on-chain.`
        : 'Mint a free LiftPassNFT first to sync stats on-chain.',
    };
  }

  const { ok, digest } = await pass.executeMove(
    (sender) => buildRecordMatchTx(pkg, targetPass, killsAdded, won, boomboxAdded, sender),
    { gasFree: true },
  );
  if (!ok) {
    return { mode: 'onchain', ok: false, message: pass.view().problem ?? 'Stats sync failed.' };
  }
  persist({
    ...currentStats,
    passObjectId: targetPass,
    unsyncedKills: 0,
    unsyncedWins: 0,
    unsyncedBoomboxSecs: 0,
  });
  return {
    mode: 'onchain',
    ok: true,
    digest,
    explorerUrl: digest ? txExplorerUrl(digest, view.network) : undefined,
    message: `Stats synced to LiftPassNFT${digest ? ` (${digest.slice(0, 10)}…)` : ''}.`,
  };
}

export async function createMatchStake(
  pass: LiftPass,
  matchId: string,
  amountSui: string,
  referee: string,
): Promise<ArenaActionResult> {
  const cleanMatch = matchId.trim();
  const cleanRef = referee.trim();
  if (!cleanMatch) return { mode: 'preview', ok: false, message: 'Enter a Match ID.' };
  if (!/^0x[0-9a-f]{64}$/i.test(cleanRef) || !isValidSuiAddress(cleanRef)) {
    return { mode: 'preview', ok: false, message: 'Enter a valid 64-hex Sui referee address.' };
  }
  let mist: bigint;
  try {
    mist = toMist(amountSui);
  } catch (e) {
    return { mode: 'preview', ok: false, message: e instanceof Error ? e.message : 'Invalid stake amount.' };
  }

  const pkg = getArenaPackageId();
  if (!pkg) {
    return {
      mode: 'preview',
      ok: true,
      message: `Preview: ${amountSui} SUI escrow for match "${cleanMatch}" ready; set VITE_ARENA_PACKAGE_ID to lock on Sui Testnet.`,
    };
  }

  const { ok, digest } = await pass.executeMove(
    (sender) => buildCreateStakeTx(pkg, cleanMatch, mist, cleanRef, sender),
    { reserveMist: mist },
  );
  if (!ok) {
    return { mode: 'onchain', ok: false, message: pass.view().problem ?? 'Stake creation failed.' };
  }
  return {
    mode: 'onchain',
    ok: true,
    digest,
    explorerUrl: digest ? txExplorerUrl(digest, pass.view().network) : undefined,
    message: `Locked ${amountSui} SUI in MatchStake escrow${digest ? ` (${digest.slice(0, 10)}…)` : ''}.`,
  };
}

/** Official Lofi Foundation clean-water wallet on Sui Mainnet (donate.lofifoundation.com). */
export const WATER_MAINNET_WALLET =
  '0xb1a99b2135e594ed62506352a79362a146dda11398cacb187cb42533b66ce69c';

export function extractSuiDigest(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  const fromUrl = s.match(/\/(?:tx|txblock)\/([1-9A-HJ-NP-Za-km-z]{32,64})/);
  if (fromUrl) return fromUrl[1];
  if (/^[1-9A-HJ-NP-Za-km-z]{32,64}$/.test(s)) return s;
  return null;
}

/** Verifies a Sui Mainnet clean-water transfer to the Lofi Foundation address (read-only, never debits the Passkey). */
export async function verifyMainnetWaterTx(input: string): Promise<{ ok: boolean; message: string; digest?: string }> {
  const digest = extractSuiDigest(input);
  if (!digest) return { ok: false, message: 'Paste a valid Sui Mainnet transaction link or digest.' };
  try {
    const mainnet = new SuiGrpcClient({ network: 'mainnet', baseUrl: 'https://fullnode.mainnet.sui.io:443' });
    const res = await mainnet.getTransaction({ digest, include: { balanceChanges: true, effects: true } });
    const tx = res.Transaction;
    if (!tx || !tx.status?.success) {
      return { ok: false, message: 'That transaction was not found or did not succeed on Sui Mainnet.' };
    }
    const target = WATER_MAINNET_WALLET.toLowerCase();
    const received = (tx.balanceChanges ?? []).some(
      (c) => c.address?.toLowerCase() === target && BigInt(c.amount || '0') > 0n,
    );
    if (!received) {
      return { ok: false, message: 'No transfer to the Lofi Foundation clean-water address found in that transaction.' };
    }
    try {
      localStorage.setItem('coy_water_supporter_v1', digest);
    } catch {
      // Ignore storage errors in private browsing.
    }
    return { ok: true, digest, message: 'Verified on Sui Mainnet! Clean Water Supporter Stripe unlocked on your Lift Pass.' };
  } catch {
    return { ok: false, message: 'Could not verify that transaction on Sui Mainnet right now.' };
  }
}

export function hasWaterSupporter(): boolean {
  try {
    return typeof localStorage !== 'undefined' && !!localStorage.getItem('coy_water_supporter_v1');
  } catch {
    return false;
  }
}

/** Checks Sui Mainnet for any positive $LOFI balance on the given address and unlocks Glacier Weapon Skin. */
export async function verifyMainnetLofi(address: string): Promise<{ ok: boolean; balance: bigint; message: string }> {
  const clean = address.trim();
  if (!clean || !isValidSuiAddress(clean)) {
    return { ok: false, balance: 0n, message: 'Enter a valid Sui Mainnet address.' };
  }
  try {
    const mainnet = new SuiGrpcClient({ network: 'mainnet', baseUrl: 'https://fullnode.mainnet.sui.io:443' });
    const { balance } = await mainnet.getBalance({ owner: clean, coinType: LOFI_MAINNET_COIN_TYPE });
    const amount = BigInt(balance.balance);
    if (amount > 0n) {
      setLofiHolderStatus(true);
      return { ok: true, balance: amount, message: 'Mainnet $LOFI verified: Glacier Weapon Skin unlocked!' };
    }
    return { ok: false, balance: 0n, message: 'No mainnet $LOFI found on this address yet. Win 1 match or get 5 knockouts to unlock Glacier Skin.' };
  } catch {
    return { ok: false, balance: 0n, message: 'Could not reach Sui Mainnet RPC to verify $LOFI right now.' };
  }
}
