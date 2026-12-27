import type { Mode, PlayerState, TeamScore } from '../src/shared/types';

export interface MatchReceiptPlayer {
  id: string;
  name: string;
  isBot: boolean;
  team: number | null;
  points: number;
  kills: number;
  deaths: number;
  weapon: PlayerState['weapon'];
}

export interface MatchReceipt {
  matchId: string;
  timestamp: string;
  mode: Mode;
  winner: string;
  scores: {
    teams: [number, number] | null;
    topScore: number;
  };
  players: MatchReceiptPlayer[];
}

export interface WalrusReceiptResult {
  receiptBlobId: string;
  receiptUrl: string;
}

/** Builds a compact, deterministic JSON receipt for a finished match. */
export function buildMatchReceipt(params: {
  matchId: string;
  mode: Mode;
  leaderboard: PlayerState[];
  teams: TeamScore | null;
  timestamp?: string;
}): MatchReceipt {
  const { matchId, mode, leaderboard, teams } = params;
  const timestamp = params.timestamp ?? new Date().toISOString();
  const winner = teams
    ? teams.score[0] === teams.score[1]
      ? 'Draw'
      : teams.score[0] > teams.score[1]
        ? 'Blue Team'
        : 'Red Team'
    : (leaderboard[0]?.name ?? 'Unknown');

  const topScore = teams ? Math.max(teams.score[0], teams.score[1]) : (leaderboard[0]?.points ?? 0);

  return {
    matchId,
    timestamp,
    mode,
    winner,
    scores: {
      teams: teams ? [teams.score[0], teams.score[1]] : null,
      topScore,
    },
    players: leaderboard.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      team: p.team,
      points: p.points,
      kills: p.kills,
      deaths: p.deaths,
      weapon: p.weapon,
    })),
  };
}

export const DEFAULT_WALRUS_PUBLISHERS = [
  'https://publisher.walrus-testnet.walrus.space/v1/blobs?epochs=1',
  'https://walrus-testnet-publisher.nodes.guru/v1/blobs?epochs=1',
  'https://walrus-testnet-publisher.stakely.io/v1/blobs?epochs=1',
] as const;

export interface ArchiveOptions {
  publisherUrl?: string;
  publisherUrls?: string[];
  aggregatorUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** Shape of the publisher reply; either branch can carry the id. */
interface PublisherReply {
  newlyCreated?: { blobObject?: { blobId?: string } };
  alreadyCertified?: { blobId?: string };
}

function isReply(value: unknown): value is PublisherReply {
  return typeof value === 'object' && value !== null;
}

function hasId(id: unknown): id is string {
  return typeof id === 'string' && id.length > 0;
}

function isDisabledValue(value: string): boolean {
  const lower = value.trim().toLowerCase();
  return lower === 'off' || lower === 'disabled';
}

function normalizePublisherUrl(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.includes('/v1/blobs')) return trimmed;
  let base = trimmed;
  while (base.endsWith('/')) base = base.slice(0, -1);
  return `${base}/v1/blobs?epochs=1`;
}

function parsePublisherList(raw: string): string[] {
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
    .map(normalizePublisherUrl);
}

/** Archives finished-match receipts on Walrus testnet; store() resolves to null instead of failing. */
export class WalrusArchive {
  #publishers: string[];
  #aggregator: string;
  #timeout: number;
  #fetch: typeof fetch;

  constructor(options: ArchiveOptions = {}) {
    if (options.publisherUrls && options.publisherUrls.length > 0) {
      this.#publishers = options.publisherUrls.map(normalizePublisherUrl);
    } else if (options.publisherUrl) {
      this.#publishers = [normalizePublisherUrl(options.publisherUrl)];
    } else {
      this.#publishers = [...DEFAULT_WALRUS_PUBLISHERS];
    }
    this.#aggregator = options.aggregatorUrl ?? 'https://aggregator.walrus-testnet.walrus.space/v1/blobs';
    this.#timeout = options.timeoutMs ?? 4000;
    this.#fetch = options.fetchImpl ?? fetch;
  }

  /** Reads WALRUS_PUBLISHER_URLS, WALRUS_PUBLISHER_URL, and WALRUS_AGGREGATOR_URL; "off" or "disabled" returns null. */
  static fromEnv(overrides: ArchiveOptions = {}, env: NodeJS.ProcessEnv = process.env): WalrusArchive | null {
    const aggregator = overrides.aggregatorUrl ?? env.WALRUS_AGGREGATOR_URL?.trim();

    if (overrides.publisherUrls && overrides.publisherUrls.length > 0) {
      if (overrides.publisherUrls.some(isDisabledValue)) return null;
      return new WalrusArchive({
        ...overrides,
        aggregatorUrl: aggregator || undefined,
      });
    }

    if (overrides.publisherUrl !== undefined) {
      if (isDisabledValue(overrides.publisherUrl)) return null;
      return new WalrusArchive({
        ...overrides,
        publisherUrl: overrides.publisherUrl || undefined,
        aggregatorUrl: aggregator || undefined,
      });
    }

    const envMulti = env.WALRUS_PUBLISHER_URLS?.trim();
    if (envMulti) {
      if (isDisabledValue(envMulti)) return null;
      const parsed = parsePublisherList(envMulti);
      if (parsed.length > 0) {
        return new WalrusArchive({
          ...overrides,
          publisherUrls: parsed,
          aggregatorUrl: aggregator || undefined,
        });
      }
    }

    const envSingle = env.WALRUS_PUBLISHER_URL?.trim();
    if (envSingle) {
      if (isDisabledValue(envSingle)) return null;
      return new WalrusArchive({
        ...overrides,
        publisherUrl: envSingle,
        aggregatorUrl: aggregator || undefined,
      });
    }

    return new WalrusArchive({
      ...overrides,
      aggregatorUrl: aggregator || undefined,
    });
  }

  /** Public address of a stored blob. */
  linkFor(id: string): string {
    let base = this.#aggregator;
    while (base.endsWith('/')) base = base.slice(0, -1);
    return `${base}/${encodeURIComponent(id)}`;
  }

  async store(receipt: MatchReceipt, signal?: AbortSignal): Promise<WalrusReceiptResult | null> {
    const payload = JSON.stringify(receipt);
    for (const publisher of this.#publishers) {
      if (signal?.aborted) return null;
      const result = await this.#putBlob(publisher, payload, signal);
      if (result) return result;
    }
    return null;
  }

  async #putBlob(publisher: string, payload: string, signal?: AbortSignal): Promise<WalrusReceiptResult | null> {
    const stopper = new AbortController();
    const cancel = () => stopper.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(cancel, this.#timeout);
    timer.unref?.();
    try {
      const res = await this.#fetch(publisher, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        signal: stopper.signal,
      });
      if (!res.ok) return null;
      const reply: unknown = await res.json();
      if (!isReply(reply)) return null;
      const id = [reply.newlyCreated?.blobObject?.blobId, reply.alreadyCertified?.blobId].find(hasId);
      return id ? { receiptBlobId: id, receiptUrl: this.linkFor(id) } : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
  }
}
