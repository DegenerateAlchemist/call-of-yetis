import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WebSocket } from 'ws';
import { BASES } from '../src/shared/map';
import type { MatchSnapshot, ServerMessage } from '../src/shared/types';

process.env.MATCH_SEC = '14';
process.env.INTERMISSION_SEC = '1';
const { Room } = await import('../server/room');

test('bots fight a whole match, a player can join, move, resume and gets a clean second match', async () => {
  const room = new Room();
  const log: ServerMessage[] = [];
  const ws = { OPEN: 1, readyState: 1, send: (s: string) => log.push(JSON.parse(s)) } as unknown as WebSocket;
  const id = room.join(ws, { type: 'join', mode: 'free', name: '  Tester  ', look: 99, weapon: 'ar' });
  const latest = () => (log.filter((m) => m.type === 'snapshot').at(-1) as { snapshot: MatchSnapshot }).snapshot;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  await wait(200);
  const me = latest().players.find((p) => p.id === id)!;
  assert.equal(me.name, 'Tester');
  assert.equal(me.look, 0);
  assert.equal(latest().players.length, 8);

  assert.equal(latest().phase, 'waiting', 'the match waits for the player');

  const start = me.position;
  room.handle(id, { type: 'state', position: start, yaw: 0, pitch: 0, weapon: 'ar', stance: 'crouch' });
  room.handle(id, { type: 'state', position: { x: -start.x, y: 0, z: -start.z }, yaw: 0, pitch: 0, weapon: 'ar', stance: 'crouch' });
  await wait(100);
  assert.deepEqual(latest().players.find((p) => p.id === id)!.position, start, 'teleport is ignored');

  const before = new Map(latest().players.map((p) => [p.id, p.position]));
  const welcome = log.find((m) => m.type === 'welcome') as Extract<ServerMessage, { type: 'welcome' }>;
  room.disconnect(id, ws);
  assert.equal(room.join(ws, { type: 'join', mode: 'free', name: 'x', look: 0, weapon: 'ar', resume: welcome.resume }), id, 'resumes the same seat');

  await wait(7000);
  const moved = latest().players.filter((p) => p.isBot && Math.hypot(p.position.x - before.get(p.id)!.x, p.position.z - before.get(p.id)!.z) > 2);
  assert.ok(moved.length >= 4, `bots move (${moved.length})`);

  await wait(11_500);
  assert.ok(log.some((m) => m.type === 'match_end'), 'match ends');
  await wait(1200);
  assert.equal(latest().phase, 'waiting', 'a new match is set up');
  assert.ok(log.some((m) => m.type === 'kill_feed'), 'someone got hit');
  room.dispose();
});

test('frontline: four a side from their own bases, no friendly fire, halftime swap at 20, over at 40', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 1_000_000 });
  const room = new Room('frontline');
  const log: ServerMessage[] = [];
  const ws = { OPEN: 1, readyState: 1, send: (s: string) => log.push(JSON.parse(s)) } as unknown as WebSocket;
  const id = room.join(ws, { type: 'join', mode: 'frontline', name: 'A', look: 0, weapon: 'ar' });
  const latest = () => (log.filter((m) => m.type === 'snapshot').at(-1) as { snapshot: MatchSnapshot }).snapshot;
  const until = (done: () => boolean, limitMs: number, each?: () => void) => { for (let ms = 0; !done(); ms += 50) { assert.ok(ms < limitMs, `took too long in ${latest()?.phase}`); each?.(); t.mock.timers.tick(50); } };
  const atBases = () => { const s = latest(); for (const p of s.players) { const b = BASES[s.teams!.side[p.team!]]; assert.ok(Math.hypot(p.position.x - b.x, p.position.z - b.z) < 9, `${p.name} starts at base`); } };
  const enter = () => { const me = latest().players.find((p) => p.id === id)!; if (me.alive) room.handle(id, { type: 'state', position: me.position, yaw: me.yaw, pitch: 0, weapon: 'ar', stance: 'stand' }); };

  t.mock.timers.tick(50);
  assert.deepEqual([0, 1].map((n) => latest().players.filter((p) => p.team === n).length), [4, 4]);
  atBases();
  enter();
  until(() => latest().phase === 'live', 5000);

  // a second person takes a bot's place on the other team and the bot comes back when they go
  const ws2 = { OPEN: 1, readyState: 1, send() {} } as unknown as WebSocket;
  const id2 = room.join(ws2, { type: 'join', mode: 'frontline', name: 'B', look: 1, weapon: 'ar' });
  t.mock.timers.tick(50);
  assert.equal(latest().players.length, 8);
  assert.equal(latest().players.find((p) => p.id === id2)!.team, 1);
  room.handle(id2, { type: 'leave' });
  t.mock.timers.tick(50);
  assert.deepEqual([0, 1].map((n) => latest().players.filter((p) => p.team === n).length), [4, 4]);

  until(() => latest().phase === 'halftime', 900_000, enter);
  const half = latest().teams!.score;
  assert.equal(Math.max(...half), 20);
  until(() => latest().teams!.round === 2, 9000);
  assert.deepEqual(latest().teams!.side, [1, 0]);
  atBases();
  until(() => latest().phase === 'live', 9000, enter);
  assert.deepEqual(latest().teams!.score, half, 'the score carries over');
  until(() => latest().phase === 'intermission', 1_800_000, enter);
  assert.equal(Math.max(...latest().teams!.score), 40);

  const team = new Map(latest().players.map((p) => [p.id, p.team]));
  for (const m of log) if (m.type === 'kill_feed' && team.has(m.event.killerId) && team.has(m.event.victimId)) assert.notEqual(team.get(m.event.killerId), team.get(m.event.victimId), 'no friendly fire');
  room.dispose();
});
