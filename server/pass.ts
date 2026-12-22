/**
 * What the browser needs to offer a lift pass (the wallet). Read from the server's own settings when it starts,
 * so one build runs anywhere. All of it is public.
 */
export interface PassSettings {
  network: 'mainnet' | 'testnet';
  google: { clientId: string; enokiKey: string } | null;
}

export function passSettings(env: NodeJS.ProcessEnv = process.env): PassSettings {
  const clientId = env.PASS_GOOGLE_CLIENT_ID?.trim() ?? '', enokiKey = env.PASS_ENOKI_KEY?.trim() ?? '';
  if (enokiKey && !enokiKey.startsWith('enoki_public_')) {
    console.warn('PASS_ENOKI_KEY is not a public key (enoki_public_…), so it is not sent to anybody and Google sign-in stays off.');
    return { network: network(env), google: null };
  }
  return { network: network(env), google: clientId && enokiKey ? { clientId, enokiKey } : null };
}

const network = (env: NodeJS.ProcessEnv) => (env.PASS_NETWORK === 'testnet' ? 'testnet' : 'mainnet');
