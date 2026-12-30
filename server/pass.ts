/**
 * What the browser needs to offer a lift pass (the wallet). Read from the server's own settings when it starts,
 * so one build runs anywhere. All of it is public.
 */
export interface PassSettings {
  network: 'mainnet' | 'testnet';
}

export function passSettings(env: NodeJS.ProcessEnv = process.env): PassSettings {
  return { network: network(env) };
}

const network = (env: NodeJS.ProcessEnv) => (env.PASS_NETWORK === 'testnet' ? 'testnet' : 'mainnet');
