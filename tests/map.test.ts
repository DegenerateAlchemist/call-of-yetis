import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BODY_BOXES, BOT_BOXES, BOXES, NAV_LINKS, NAV_POINTS, BASES, RAMPS, SPAWN_POINTS as LOOSE_SPAWNS, hasLineOfSight, WALK_LIMIT, bodyCollides, findRoute, getFloorElevation, nearestNavPoint, corridorClear } from '../src/shared/map';

const SPAWN_POINTS = [...LOOSE_SPAWNS, ...BASES.flatMap((b) => b.starts.map(([x, z]) => ({ x, z })))];
const inside = (x: number, z: number, margin: number) =>
  BOT_BOXES.filter((b) => Math.abs(x - b.x) < b.w / 2 + margin && Math.abs(z - b.z) < b.d / 2 + margin).map((b) => b.id);

test('box ids are unique', () => {
  assert.equal(new Set(BOXES.map((b) => b.id)).size, BOXES.length);
});

test('spawns and waypoints are on open ground', () => {
  for (const s of SPAWN_POINTS) assert.deepEqual(inside(s.x, s.z, 0.75), [], `spawn ${s.x},${s.z}`);
  for (const p of NAV_POINTS) assert.deepEqual(inside(p.x, p.z, 0.58), [], `waypoint ${p.x},${p.z}`);
});

test('every waypoint is reachable from every other', () => {
  for (let goal = 1; goal < NAV_POINTS.length; goal++) assert.equal(findRoute(0, goal).at(-1), goal, `waypoint ${goal}`);
  assert.ok(NAV_LINKS.every((l) => l.length >= 2));
});

test('every spawn can walk straight to a waypoint', () => {
  for (const s of SPAWN_POINTS) assert.ok(corridorClear(s, NAV_POINTS[nearestNavPoint(s)]), `spawn ${s.x},${s.z}`);
});

test('a player can walk up every ramp and stand at the top', () => {
  for (const r of RAMPS) {
    const dir = Math.sign(r.to - r.from);
    const x = (r.x0 + r.x1) / 2;
    let y = 0;
    for (let s = -0.6; s <= Math.abs(r.to - r.from) + r.flat; s += 0.05) {
      const z = r.from + dir * s;
      y = getFloorElevation(x, z, y);
      assert.ok(!bodyCollides(x, z, y), `${r.id} blocked at z=${z.toFixed(2)} y=${y.toFixed(2)}`);
    }
    assert.ok(Math.abs(y - r.y1) < 0.05, `${r.id} tops out at ${y}`);
  }
});

test('the two bases cannot see each other', () => {
  for (const [x, z] of BASES[0].starts) for (const [u, w] of BASES[1].starts) assert.ok(!hasLineOfSight({ x, y: 1.6, z }, { x: u, y: 1.6, z: w }), `${x},${z} sees ${u},${w}`);
});

test('nobody can leave the arena', () => {
  assert.ok(bodyCollides(WALK_LIMIT + 0.1, 0, 5));
  assert.ok(BODY_BOXES.length < BOXES.length);
});
