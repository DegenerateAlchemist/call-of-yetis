import { BrowserPasskeyProvider, PasskeyKeypair, findCommonPublicKey } from '@mysten/sui/keypairs/passkey';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import type { Transaction } from '@mysten/sui/transactions';
import { fromBase64, toBase64 } from '@mysten/sui/utils';
import type { PassSettings } from '../../server/pass';

/** Unified transaction signer backed by either a WebAuthn passkey or an Enoki zkLogin session. */
export interface PassKey {
  readonly kind: 'passkey' | 'google';
  readonly address: string;
  sign(tx: Transaction): Promise<{ bytes: string; signature: string }>;
  release?(): void;
}

const SAVED = 'coy_pass_key';

/** WebAuthn-backed Sui signer. Private key material stays hardware-bound; only the public key and credential ID are cached locally. */
export class DeviceKey implements PassKey {
  readonly kind = 'passkey';
  readonly address: string;

  private constructor(private readonly pair: PasskeyKeypair, private readonly client: SuiGrpcClient) {
    this.address = pair.getPublicKey().toSuiAddress();
  }

  static get supported() {
    return window.isSecureContext && 'PublicKeyCredential' in window;
  }

  static saved(client: SuiGrpcClient): DeviceKey | null {
    try {
      const [publicKey, credential] = (localStorage.getItem(SAVED) ?? '').split('.');
      return publicKey ? new DeviceKey(new PasskeyKeypair(fromBase64(publicKey), DeviceKey.reader(), credential ? fromBase64(credential) : undefined), client) : null;
    } catch {
      return null;
    }
  }

  static async create(client: SuiGrpcClient) {
    return new DeviceKey(await PasskeyKeypair.getPasskeyInstance(DeviceKey.reader()), client).save();
  }

  /** Recovers the P-256 public key by intersecting candidate keys derived from two WebAuthn assertions. */
  static async recover(client: SuiGrpcClient) {
    const reader = DeviceKey.reader();
    const candidates = [];
    for (const run of ['first', 'second']) candidates.push(await PasskeyKeypair.signAndRecover(reader, new TextEncoder().encode(`Call of Yetis Lift Pass verification (${run})`)));
    return new DeviceKey(new PasskeyKeypair(findCommonPublicKey(candidates[0], candidates[1]).toRawBytes(), reader), client).save();
  }

  async sign(tx: Transaction) {
    return this.pair.signTransaction(await tx.build({ client: this.client }));
  }

  private save() {
    const credential = this.pair.getCredentialId();
    try {
      localStorage.setItem(SAVED, `${toBase64(this.pair.getPublicKey().toRawBytes())}.${credential ? toBase64(credential) : ''}`);
    } catch {
      // Storage unavailable (e.g., private browsing); player can re-link via passkey recovery.
    }
    return this;
  }

  private static reader() {
    return new BrowserPasskeyProvider('Call of Yetis', {
      rp: { id: location.hostname },
      user: { name: 'Lift Pass', displayName: 'Call of Yetis Lift Pass' },
      authenticatorSelection: { authenticatorAttachment: undefined, residentKey: 'required', userVerification: 'required' },
    });
  }
}

/** Initializes an Enoki zkLogin wallet connector for Google OAuth on the configured Sui network. */
export async function googleDesk({ google, network }: PassSettings, client: SuiGrpcClient) {
  if (!google) return null;
  const [{ registerEnokiWallets }, { signTransaction }] = await Promise.all([import('@mysten/enoki'), import('@mysten/wallet-standard')]);
  const wallet = registerEnokiWallets({
    apiKey: google.enokiKey,
    providers: { google: { clientId: google.clientId, redirectUrl: `${location.origin}/pass-ok.html` } },
    clients: [client],
    getCurrentNetwork: () => network,
  }).wallets.google;
  if (!wallet) return null;

  return async (silent = false): Promise<PassKey | null> => {
    const [account] = (await wallet.features['standard:connect'].connect(silent ? { silent } : undefined)).accounts;
    if (!account) return null;
    return {
      kind: 'google',
      address: account.address,
      sign: (tx) => signTransaction(wallet, { account, chain: `sui:${network}`, transaction: { toJSON: () => tx.toJSON({ client }) } }),
      release: () => void wallet.features['standard:disconnect'].disconnect(),
    };
  };
}
