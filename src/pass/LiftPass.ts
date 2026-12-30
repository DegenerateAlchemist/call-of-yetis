import { SuiGrpcClient } from '@mysten/sui/grpc';
import { Transaction, TransactionDataBuilder } from '@mysten/sui/transactions';
import { fromBase64, isValidSuiAddress } from '@mysten/sui/utils';
import type { PassSettings } from '../../server/pass';
import { DeviceKey, type PassKey } from './keys';
import { toMist, toSui } from './amount';
import { hydratePassFromChain } from './arena';
import { BoothOfflineError, coSignAtBooth, fetchBoothPayer } from './booth';

/** Official Lofi clean-water initiative treasury address (mainnet). */
const WATER = '0xb1a99b2135e594ed62506352a79362a146dda11398cacb187cb42533b66ce69c';
const FEE = 20_000_000n;
const STALE = 'RPC unreachable: displayed balance may be outdated.';
const LAST = 'coy_pass_last', GIVEN = 'coy_pass_water';

export interface PassView {
  readonly network: PassSettings['network'];
  readonly passkeys: boolean;
  readonly returning: boolean;
  readonly key: { kind: PassKey['kind']; address: string } | null;
  readonly balance: bigint | null;
  /** Cumulative clean-water sponsorship recorded in this browser (MIST). */
  readonly water: bigint;
  readonly working: string | null;
  readonly problem: string | null;
}

/** Observable Sui Lift Pass controller decoupled from React presentation. */
export class LiftPass {
  private readonly client: SuiGrpcClient;
  private readonly watchers = new Set<() => void>();
  private key: PassKey | null = null;
  private state: PassView;

  static async issue() {
    const apiBase = ((import.meta.env.VITE_API_URL as string | undefined) || '').trim().replace(/\/+$/, '');
    const settings = (await fetch(`${apiBase}/api/pass`).then((r) => (r.ok ? r.json() : Promise.reject(new Error('Pass terminal offline. Retry shortly.'))))) as PassSettings;
    const pass = new LiftPass(settings);
    try {
      const last = localStorage.getItem(LAST);
      pass.key = last === 'passkey' ? DeviceKey.saved(pass.client) : null;
    } catch (e) {
      console.warn('Skipped session restore:', e);
    }
    pass.set({});
    void pass.refresh();
    if (pass.key) void hydratePassFromChain(pass.key.address, pass.state.network);
    return pass;
  }

  private constructor({ network }: PassSettings) {
    this.client = new SuiGrpcClient({ network, baseUrl: `https://fullnode.${network}.sui.io:443` });
    this.state = { network, passkeys: DeviceKey.supported, returning: !!DeviceKey.saved(this.client), key: null, balance: null, water: given(), working: null, problem: null };
  }

  readonly watch = (f: () => void) => {
    this.watchers.add(f);
    return () => void this.watchers.delete(f);
  };
  readonly view = () => this.state;

  private set(change: Partial<PassView>) {
    this.state = { ...this.state, ...change, key: this.key && { kind: this.key.kind, address: this.key.address }, returning: !!DeviceKey.saved(this.client) };
    for (const f of this.watchers) f();
  }

  /** Serializes async wallet operations, surfacing active status and normalized error text. */
  private async during(working: string, work: () => Promise<void>) {
    if (this.state.working) return false;
    this.set({ working, problem: null });
    try {
      await work();
      this.set({ working: null });
      return true;
    } catch (e) {
      console.error(e);
      this.set({ working: null, problem: sentence(e) });
      return false;
    }
  }

  // ---- Authentication

  readonly create = () => this.enter('Waiting for passkey confirmation…', async () => DeviceKey.saved(this.client) ?? DeviceKey.create(this.client));
  readonly recover = () => this.enter('Waiting for passkey confirmation…', () => DeviceKey.recover(this.client));

  private async enter(working: string, open: () => Promise<PassKey | null>) {
    const ok = await this.during(working, async () => {
      const key = await open();
      if (!key) throw new Error('No account selected.');
      this.key = key;
      remember(LAST, key.kind);
    });
    if (ok) {
      void this.refresh();
      if (this.key) void hydratePassFromChain(this.key.address, this.state.network);
    }
    return ok;
  }

  readonly handIn = () => {
    this.key = null;
    remember(LAST, null);
    this.set({ balance: null, problem: null });
  };

  // ---- Balance & Transfers

  readonly refresh = async () => {
    if (!this.key) return;
    try {
      const { balance } = await this.client.getBalance({ owner: this.key.address });
      this.set({ balance: BigInt(balance.balance), problem: this.state.problem === STALE ? null : this.state.problem });
    } catch (e) {
      console.error(e);
      this.set({ problem: this.state.problem ?? STALE }); // Preserve active operation errors over transient RPC staleness.
    }
  };

  readonly send = (amount: string, to: string) => this.during(this.signingPrompt(), async () => {
    if (!/^0x[0-9a-f]{64}$/i.test(to.trim()) || !isValidSuiAddress(to.trim())) throw new Error('Invalid 64-hex Sui address.');
    await this.transfer(toMist(amount), to.trim());
  });

  readonly giveWater = (amount: string) => this.during(this.signingPrompt(), async () => {
    const mist = toMist(amount);
    await this.transfer(mist, WATER);
    if (this.state.network !== 'mainnet') return;
    remember(GIVEN, String(this.state.water + mist));
    this.set({ water: this.state.water + mist });
  });

  private signingPrompt() {
    return 'Waiting for passkey confirmation…';
  }

  private async transfer(mist: bigint, to: string) {
    await this.runSignedTx((sender) => {
      const tx = new Transaction();
      tx.setSender(sender);
      const [coin] = tx.splitCoins(tx.gas, [mist]);
      tx.transferObjects([coin], to);
      return tx;
    }, mist);
  }

  /** Executes an arbitrary Sui Move transaction signed by the connected Lift Pass. */
  readonly executeMove = async (
    build: (sender: string) => Transaction,
    opts?: { reserveMist?: bigint; prompt?: string; gasFree?: boolean },
  ): Promise<{ ok: boolean; digest: string | null }> => {
    let digest: string | null = null;
    const ok = await this.during(opts?.prompt ?? this.signingPrompt(), async () => {
      digest = await this.runSignedTx(build, opts?.reserveMist ?? 0n, Boolean(opts?.gasFree));
    });
    return { ok, digest };
  };

  private async runSignedTx(build: (sender: string) => Transaction, reserveMist: bigint, gasFree = false): Promise<string> {
    const key = this.key;
    if (!key) throw new Error('Connect a Lift Pass first.');

    if (gasFree) {
      const boothPayer = await fetchBoothPayer();
      if (boothPayer) {
        const tx = build(key.address);
        tx.setSender(key.address);
        tx.setGasOwner(boothPayer);
        tx.setGasPayment([]);
        const signed = await key.sign(tx);
        try {
          const booth = await coSignAtBooth(signed.bytes);
          return await this.submitAndWait(fromBase64(signed.bytes), [signed.signature, booth.signature]);
        } catch (err) {
          if (!(err instanceof BoothOfflineError)) throw err;
        }
      }
    }

    const { balance } = await this.client.getBalance({ owner: key.address });
    if (BigInt(balance.balance) < reserveMist + FEE) {
      throw new Error(`Insufficient balance (${toSui(BigInt(balance.balance))} SUI). Reserve 0.02 SUI for gas.`);
    }
    const tx = build(key.address);
    const signed = await key.sign(tx);
    return this.submitAndWait(fromBase64(signed.bytes), [signed.signature]);
  }

  private async submitAndWait(transaction: Uint8Array, signatures: string[]): Promise<string> {
    const digest = TransactionDataBuilder.getDigestFromBytes(transaction);
    // Broadcast errors can still land on-chain; confirm finality by transaction digest.
    const sent = await this.client.executeTransaction({ transaction, signatures }).then(() => true, () => false);
    const answer = await this.client.waitForTransaction({ digest, timeout: sent ? 60_000 : 15_000, include: { effects: true } }).catch(() => {
      throw new Error('Network confirmation timed out. Check your balance before retrying.');
    });
    if (answer.$kind === 'FailedTransaction') throw new Error('Transaction rejected on-chain. Gas fee consumed.');
    void this.refresh();
    return digest;
  }
}

let sharedPassPromise: Promise<LiftPass> | null = null;
let sharedPassInstance: LiftPass | null = null;

/** Returns the shared LiftPass singleton, initializing it once on first request. */
export function getLiftPass(): Promise<LiftPass> {
  return (sharedPassPromise ??= LiftPass.issue()
    .then((pass) => {
      sharedPassInstance = pass;
      return pass;
    })
    .catch((e: unknown) => {
      sharedPassPromise = null;
      throw e;
    }));
}

/** Synchronously returns the initialized LiftPass singleton, or null if not yet ready. */
export function peekLiftPass(): LiftPass | null {
  return sharedPassInstance;
}

function sentence(e: unknown) {
  const { name = '', message = '' } = e instanceof Error ? e : {};
  if (/NotAllowed|Abort/.test(name) || /closed|cancell?ed|reject/i.test(message)) return 'Action cancelled.';
  return message || 'Request failed. Try again.';
}

function given() {
  try {
    return BigInt(localStorage.getItem(GIVEN) ?? '0');
  } catch {
    return 0n;
  }
}

function remember(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}
