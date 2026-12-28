import assert from 'node:assert/strict';
import test from 'node:test';
import { Transaction } from '@mysten/sui/transactions';
import { verifyBoothOrder } from '../server/gasBooth';
import {
  buildMatchReceipt,
  WalrusArchive,
} from '../server/walrus';
import {
  computeRankTier,
  getArenaPackageId,
  hasGlacierSkinUnlock,
} from '../src/pass/arena';
import type { PlayerState } from '../src/shared/types';

function makePlayer(overrides: Partial<PlayerState>): PlayerState {
  return {
    id: 'p_1',
    name: 'Lofi',
    isBot: false,
    team: null,
    look: 0,
    position: { x: 0, y: 0, z: 0 },
    yaw: 0,
    pitch: 0,
    hp: 100,
    maxHp: 100,
    kills: 0,
    deaths: 0,
    points: 0,
    weapon: 'ar',
    alive: true,
    stance: 'stand',
    shielded: false,
    ...overrides,
  };
}

test('computeRankTier progresses from Rookie -> Powder -> Alpine -> Apex', () => {
  assert.equal(computeRankTier(0, 0), 'Rookie');
  assert.equal(computeRankTier(9, 0), 'Rookie');
  assert.equal(computeRankTier(10, 0), 'Powder');
  assert.equal(computeRankTier(0, 1), 'Powder');
  assert.equal(computeRankTier(40, 0), 'Alpine');
  assert.equal(computeRankTier(3, 5), 'Alpine');
  assert.equal(computeRankTier(100, 0), 'Apex');
  assert.equal(computeRankTier(12, 10), 'Apex');
});

test('hasGlacierSkinUnlock unlocks via win, 5 kills, mainnet $LOFI, or on-chain flag', () => {
  assert.equal(hasGlacierSkinUnlock({ kills: 0, wins: 0 }), false);
  assert.equal(hasGlacierSkinUnlock({ kills: 4, wins: 0 }), false);
  assert.equal(hasGlacierSkinUnlock({ kills: 5, wins: 0 }), true);
  assert.equal(hasGlacierSkinUnlock({ kills: 0, wins: 1 }), true);
  assert.equal(hasGlacierSkinUnlock({ kills: 0, wins: 0, lofiHolder: true }), true);
  assert.equal(hasGlacierSkinUnlock({ kills: 0, wins: 0, onChainGlacier: true }), true);
});

test('getArenaPackageId ignores unset or zero addresses and accepts published hex IDs', () => {
  assert.equal(getArenaPackageId({ VITE_ARENA_PACKAGE_ID: '' }), null);
  assert.equal(getArenaPackageId({ VITE_ARENA_PACKAGE_ID: '0x0' }), null);
  assert.equal(getArenaPackageId({ VITE_ARENA_PACKAGE_ID: 'not-a-hex' }), null);
  assert.equal(
    getArenaPackageId({ VITE_ARENA_PACKAGE_ID: '0xabc123def456' }),
    '0xabc123def456',
  );
});

test('buildMatchReceipt formats compact free-for-all and frontline match receipts', () => {
  const ffa = buildMatchReceipt({
    matchId: 'm-free-1',
    mode: 'free',
    timestamp: '2026-12-27T14:00:00.000Z',
    teams: null,
    leaderboard: [
      makePlayer({ id: 'p_1', name: 'AlpineAce', points: 24, kills: 7, deaths: 2 }),
      makePlayer({ id: 'bot_1', name: 'Powder', isBot: true, points: 12, kills: 4, deaths: 5 }),
    ],
  });
  assert.equal(ffa.matchId, 'm-free-1');
  assert.equal(ffa.mode, 'free');
  assert.equal(ffa.winner, 'AlpineAce');
  assert.deepEqual(ffa.scores, { teams: null, topScore: 24 });
  assert.equal(ffa.players.length, 2);
  assert.equal(ffa.players[0].name, 'AlpineAce');

  const frontline = buildMatchReceipt({
    matchId: 'm-fl-1',
    mode: 'frontline',
    timestamp: '2026-12-27T14:05:00.000Z',
    teams: { round: 2, score: [40, 31], side: [1, 0] },
    leaderboard: [
      makePlayer({ id: 'p_1', name: 'Lofi', team: 0, kills: 15, deaths: 6, points: 45 }),
    ],
  });
  assert.equal(frontline.winner, 'Blue Team');
  assert.deepEqual(frontline.scores, { teams: [40, 31], topScore: 40 });
});

test('Walrus blob parsing, URL formatting, and offline upload fallback', async () => {
  assert.equal(
    new WalrusArchive().linkFor('blob_new_123'),
    'https://aggregator.walrus-testnet.walrus.space/v1/blobs/blob_new_123',
  );
  assert.equal(
    new WalrusArchive({ aggregatorUrl: 'https://agg.example/blobs//' }).linkFor('a b'),
    'https://agg.example/blobs/a%20b',
  );

  const sample = buildMatchReceipt({
    matchId: 'm-test',
    mode: 'free',
    teams: null,
    leaderboard: [makePlayer({ name: 'Lofi', points: 9, kills: 3 })],
  });

  // Successful upload mock
  const uploaded = await new WalrusArchive({
    publisherUrl: 'https://publisher.example/v1/blobs?epochs=1',
    fetchImpl: (async () =>
      new Response(JSON.stringify({ newlyCreated: { blobObject: { blobId: 'walrus_ok_77' } } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch,
  }).store(sample);
  assert.deepEqual(uploaded, {
    receiptBlobId: 'walrus_ok_77',
    receiptUrl: 'https://aggregator.walrus-testnet.walrus.space/v1/blobs/walrus_ok_77',
  });

  // Offline / network error graceful fallback
  const offline = await new WalrusArchive({
    publisherUrl: 'https://publisher.example/v1/blobs?epochs=1',
    fetchImpl: (async () => {
      throw new Error('ECONNREFUSED');
    }) as typeof fetch,
  }).store(sample);
  assert.equal(offline, null);

  // Certified-already reply and bad replies
  const certified = await new WalrusArchive({
    fetchImpl: (async () => new Response(JSON.stringify({ alreadyCertified: { blobId: 'blob_cert_456' } }))) as typeof fetch,
  }).store(sample);
  assert.equal(certified?.receiptBlobId, 'blob_cert_456');
  const empty = await new WalrusArchive({ fetchImpl: (async () => new Response('{}')) as typeof fetch }).store(sample);
  assert.equal(empty, null);
  assert.equal(WalrusArchive.fromEnv({ publisherUrl: 'off' }), null);
});

test('WalrusArchive falls back to secondary publisher when first publisher fails', async () => {
  const sample = buildMatchReceipt({
    matchId: 'm-fallback',
    mode: 'free',
    teams: null,
    leaderboard: [makePlayer({ name: 'Lofi', points: 15, kills: 5 })],
  });

  const attempted: string[] = [];
  const archive = new WalrusArchive({
    publisherUrls: [
      'https://primary.walrus.example/v1/blobs?epochs=1',
      'https://backup.walrus.example/v1/blobs?epochs=1',
    ],
    aggregatorUrl: 'https://agg.walrus.example/v1/blobs',
    fetchImpl: (async (url: string | URL | Request) => {
      const target = String(url);
      attempted.push(target);
      if (target.includes('primary.walrus.example')) {
        return new Response('service unavailable', { status: 503 });
      }
      return new Response(JSON.stringify({ newlyCreated: { blobObject: { blobId: 'blob_backup_99' } } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch,
  });

  const result = await archive.store(sample);
  assert.deepEqual(attempted, [
    'https://primary.walrus.example/v1/blobs?epochs=1',
    'https://backup.walrus.example/v1/blobs?epochs=1',
  ]);
  assert.deepEqual(result, {
    receiptBlobId: 'blob_backup_99',
    receiptUrl: 'https://agg.walrus.example/v1/blobs/blob_backup_99',
  });
});

test('verifyBoothOrder validates address-balance arena transactions and rejects unsafe orders', async () => {
  const sender = '0x' + '11'.repeat(32);
  const boothAddr = '0x' + '22'.repeat(32);
  const pkgId = '0x' + 'aa'.repeat(32);
  const otherPkg = '0x' + 'bb'.repeat(32);

  async function buildOrder(opts: {
    pkg?: string;
    fn?: string;
    owner?: string;
    payment?: Array<{ objectId: string; version: string; digest: string }>;
    budget?: bigint;
    price?: bigint;
  }): Promise<Uint8Array> {
    const tx = new Transaction();
    tx.setSender(sender);
    tx.setGasOwner(opts.owner ?? boothAddr);
    tx.setGasPayment(opts.payment ?? []);
    tx.setGasBudget(opts.budget ?? 15_000_000n);
    tx.setGasPrice(opts.price ?? 1_000n);
    tx.setExpiration({ Epoch: 250 });
    tx.moveCall({
      target: `${opts.pkg ?? pkgId}::arena::${opts.fn ?? 'mint_pass'}`,
      arguments: [tx.pure.string('AlpineYeti')],
    });
    return tx.build();
  }

  const validMint = await buildOrder({ fn: 'mint_pass' });
  assert.deepEqual(verifyBoothOrder(validMint, boothAddr, pkgId), { ok: true });

  const validRecord = await buildOrder({ fn: 'record_match' });
  assert.deepEqual(verifyBoothOrder(validRecord, boothAddr, pkgId), { ok: true });

  const nonEmptyPayment = await buildOrder({
    payment: [{
      objectId: '0x' + '33'.repeat(32),
      version: '1',
      digest: '11111111111111111111111111111111',
    }],
  });
  const paymentCheck = verifyBoothOrder(nonEmptyPayment, boothAddr, pkgId);
  assert.equal(paymentCheck.ok, false);

  const wrongPkg = await buildOrder({ pkg: otherPkg });
  const pkgCheck = verifyBoothOrder(wrongPkg, boothAddr, pkgId);
  assert.equal(pkgCheck.ok, false);

  const disallowedFn = await buildOrder({ fn: 'create_stake' });
  const fnCheck = verifyBoothOrder(disallowedFn, boothAddr, pkgId);
  assert.equal(fnCheck.ok, false);

  const overBudget = await buildOrder({ budget: 40_000_001n });
  const budgetCheck = verifyBoothOrder(overBudget, boothAddr, pkgId);
  assert.equal(budgetCheck.ok, false);
});
