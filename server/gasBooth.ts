import express, { type Express, type Request } from 'express';
import { decodeSuiPrivateKey, type Keypair } from '@mysten/sui/cryptography';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { Secp256k1Keypair } from '@mysten/sui/keypairs/secp256k1';
import { Secp256r1Keypair } from '@mysten/sui/keypairs/secp256r1';
import { TransactionDataBuilder } from '@mysten/sui/transactions';
import { fromBase64, isValidSuiAddress, normalizeSuiAddress } from '@mysten/sui/utils';

const MAX_GAS_BUDGET = 40_000_000n;
const MAX_GAS_PRICE = 10_000n;
const MAX_COMMANDS = 4;
const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 25;

const SPONSORED_FUNCTIONS = new Set(['mint_pass', 'record_match', 'cancel_stake']);

export type BoothOrderCheck = { ok: true } | { ok: false; reason: string };

export function verifyBoothOrder(
  bytes: Uint8Array,
  boothAddr: string,
  pkgId: string,
): BoothOrderCheck {
  if (!bytes || bytes.length === 0) {
    return { ok: false, reason: 'Empty transaction payload.' };
  }

  let tx: TransactionDataBuilder;
  try {
    tx = TransactionDataBuilder.fromBytes(bytes);
  } catch {
    return { ok: false, reason: 'Malformed transaction bytes.' };
  }

  if (!tx.sender || !isValidSuiAddress(tx.sender)) {
    return { ok: false, reason: 'Missing or invalid transaction sender.' };
  }

  const expectedOwner = normalizeSuiAddress(boothAddr);
  if (!tx.gasData.owner || normalizeSuiAddress(tx.gasData.owner) !== expectedOwner) {
    return { ok: false, reason: 'Gas owner must match the resort gas booth.' };
  }

  if (!Array.isArray(tx.gasData.payment) || tx.gasData.payment.length !== 0) {
    return { ok: false, reason: 'Gas payment must be empty for address-balance sponsorship.' };
  }

  let budget: bigint;
  let price: bigint;
  try {
    if (tx.gasData.budget == null || tx.gasData.price == null) {
      return { ok: false, reason: 'Gas budget and price are required.' };
    }
    budget = BigInt(tx.gasData.budget);
    price = BigInt(tx.gasData.price);
  } catch {
    return { ok: false, reason: 'Invalid gas budget or price.' };
  }

  if (budget <= 0n || budget > MAX_GAS_BUDGET) {
    return { ok: false, reason: 'Gas budget exceeds booth allowance.' };
  }

  if (price <= 0n || price > MAX_GAS_PRICE) {
    return { ok: false, reason: 'Gas price exceeds booth allowance.' };
  }

  if (tx.commands.length < 1 || tx.commands.length > MAX_COMMANDS) {
    return { ok: false, reason: 'Transaction must contain 1 to 4 commands.' };
  }

  const expectedPkg = normalizeSuiAddress(pkgId);
  for (const cmd of tx.commands) {
    if (cmd.$kind !== 'MoveCall' || !cmd.MoveCall) {
      return { ok: false, reason: 'Only arena MoveCall commands are eligible for booth sponsorship.' };
    }
    const call = cmd.MoveCall;
    if (normalizeSuiAddress(call.package) !== expectedPkg) {
      return { ok: false, reason: 'MoveCall targets an unrecognized package.' };
    }
    if (call.module !== 'arena') {
      return { ok: false, reason: 'MoveCall must target the arena module.' };
    }
    if (!SPONSORED_FUNCTIONS.has(call.function)) {
      return { ok: false, reason: `Function "${call.function}" is not sponsored by the gas booth.` };
    }
  }

  return { ok: true };
}

function loadBoothSigner(secretKey: string): Keypair | null {
  const trimmed = secretKey.trim();
  if (!trimmed) return null;
  try {
    const { scheme, secretKey: raw } = decodeSuiPrivateKey(trimmed);
    switch (scheme) {
      case 'ED25519':
        return Ed25519Keypair.fromSecretKey(raw);
      case 'Secp256k1':
        return Secp256k1Keypair.fromSecretKey(raw);
      case 'Secp256r1':
        return Secp256r1Keypair.fromSecretKey(raw);
      default:
        return null;
    }
  } catch {
    return null;
  }
}

function readPackageId(env: NodeJS.ProcessEnv): string | null {
  const raw = (env.VITE_ARENA_PACKAGE_ID ?? env.ARENA_PACKAGE_ID ?? '').trim();
  if (!raw || /^0x0+$/.test(raw) || !/^0x[0-9a-fA-F]{1,64}$/.test(raw)) return null;
  return normalizeSuiAddress(raw);
}

function clientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export class GasBooth {
  readonly payer: string | null;
  readonly packageId: string | null;
  private readonly signer: Keypair | null;
  private readonly hits = new Map<string, number[]>();

  constructor(signer: Keypair | null, packageId: string | null) {
    this.signer = signer && packageId ? signer : null;
    this.packageId = this.signer ? packageId : null;
    this.payer = this.signer ? this.signer.toSuiAddress() : null;
  }

  static fromEnv(env: NodeJS.ProcessEnv = process.env): GasBooth {
    const rawKey = env.BOOTH_SIGNER_KEY?.trim() ?? '';
    const pkgId = readPackageId(env);
    if (!rawKey || !pkgId) return new GasBooth(null, null);
    const signer = loadBoothSigner(rawKey);
    if (!signer) {
      console.warn('BOOTH_SIGNER_KEY could not be decoded; gas booth stays offline.');
      return new GasBooth(null, null);
    }
    return new GasBooth(signer, pkgId);
  }

  get active(): boolean {
    return this.signer !== null && this.payer !== null && this.packageId !== null;
  }

  allowRequest(ip: string, now = Date.now()): boolean {
    const cutoff = now - WINDOW_MS;
    const recent = (this.hits.get(ip) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= MAX_REQUESTS_PER_WINDOW) {
      this.hits.set(ip, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(ip, recent);
    if (this.hits.size > 1000) {
      for (const [key, list] of this.hits) {
        const kept = list.filter((ts) => ts > cutoff);
        if (kept.length === 0) this.hits.delete(key);
        else this.hits.set(key, kept);
      }
    }
    return true;
  }

  async coSign(txBytesBase64: string): Promise<{ ok: true; signature: string; payer: string } | { ok: false; status: number; error: string }> {
    if (!this.signer || !this.payer || !this.packageId) {
      return { ok: false, status: 503, error: 'Gas booth is offline.' };
    }

    let bytes: Uint8Array;
    try {
      bytes = fromBase64(txBytesBase64);
    } catch {
      return { ok: false, status: 400, error: 'Invalid base64 transaction bytes.' };
    }

    const check = verifyBoothOrder(bytes, this.payer, this.packageId);
    if (!check.ok) {
      return { ok: false, status: 400, error: check.reason };
    }

    const { signature } = await this.signer.signTransaction(bytes);
    return { ok: true, signature, payer: this.payer };
  }
}

export function mountGasBooth(app: Express, booth = GasBooth.fromEnv()): GasBooth {
  app.get('/api/booth/payer', (_req, res) => {
    res.json({ active: booth.active, payer: booth.payer });
  });

  app.post('/api/booth/sign', express.json({ limit: '64kb' }), async (req, res) => {
    if (!booth.active) {
      res.status(503).json({ error: 'Gas booth is offline.' });
      return;
    }

    if (!booth.allowRequest(clientIp(req))) {
      res.status(429).json({ error: 'Too many gas booth requests. Try again shortly.' });
      return;
    }

    const txBytes = typeof req.body?.txBytes === 'string' ? req.body.txBytes.trim() : '';
    if (!txBytes) {
      res.status(400).json({ error: 'Missing txBytes.' });
      return;
    }

    try {
      const result = await booth.coSign(txBytes);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ signature: result.signature, payer: result.payer });
    } catch {
      res.status(500).json({ error: 'Gas booth failed to sign transaction.' });
    }
  });

  return booth;
}
