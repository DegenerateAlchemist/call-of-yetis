export class BoothOfflineError extends Error {
  constructor(message = 'Gas booth is offline.') {
    super(message);
    this.name = 'BoothOfflineError';
  }
}

interface BoothPayerReply {
  active?: boolean;
  payer?: string | null;
}

interface BoothSignReply {
  signature?: string;
  payer?: string;
  error?: string;
}

function boothBase(): string {
  const raw = typeof import.meta !== 'undefined' && import.meta.env ? (import.meta.env.VITE_API_URL as string | undefined) : undefined;
  return (raw || '').trim().replace(/\/+$/, '');
}

export async function fetchBoothPayer(fetchImpl: typeof fetch = fetch): Promise<string | null> {
  try {
    const res = await fetchImpl(`${boothBase()}/api/booth/payer`);
    if (!res.ok) return null;
    const data = (await res.json()) as BoothPayerReply;
    return data.active && typeof data.payer === 'string' && data.payer.length > 0 ? data.payer : null;
  } catch {
    return null;
  }
}

export async function coSignAtBooth(
  txBytes: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ signature: string; payer: string }> {
  let res: Response;
  try {
    res = await fetchImpl(`${boothBase()}/api/booth/sign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ txBytes }),
    });
  } catch {
    throw new BoothOfflineError('Could not reach gas booth.');
  }

  let data: BoothSignReply = {};
  try {
    data = (await res.json()) as BoothSignReply;
  } catch {
    // Non-JSON response handled by status check below.
  }

  if (res.status === 503) {
    throw new BoothOfflineError(data.error || 'Gas booth is offline.');
  }

  if (!res.ok || !data.signature || !data.payer) {
    throw new Error(data.error || 'Gas booth rejected transaction.');
  }

  return { signature: data.signature, payer: data.payer };
}
