import assert from 'node:assert/strict';
import test from 'node:test';
import { passSettings } from '../server/pass';
import { toMist, toSui } from '../src/pass/amount';

test('amounts go to MIST and back without losing a digit', () => {
  assert.equal(toMist('2.5'), 2_500_000_000n);
  assert.equal(toMist(' 0,000000001 '), 1n);
  assert.equal(toMist('10'), 10_000_000_000n);
  for (const bad of ['', '0', '-1', '1e3', '1.', '.5', '1.0000000001', 'abc']) assert.throws(() => toMist(bad), bad);
  assert.equal(toSui(2_500_000_000n), '2.5');
  assert.equal(toSui(10_000_000_000n), '10');
  assert.equal(toSui(1n), '0');
  assert.equal(toSui(0n), '0');
});

test('only a public Enoki key ever reaches the browser', () => {
  assert.deepEqual(passSettings({}), { network: 'mainnet', google: null });
  assert.equal(passSettings({ PASS_GOOGLE_CLIENT_ID: 'a', PASS_ENOKI_KEY: 'enoki_private_x' }).google, null);
  assert.deepEqual(passSettings({ PASS_NETWORK: 'testnet', PASS_GOOGLE_CLIENT_ID: 'a', PASS_ENOKI_KEY: 'enoki_public_x' }), { network: 'testnet', google: { clientId: 'a', enokiKey: 'enoki_public_x' } });
});
