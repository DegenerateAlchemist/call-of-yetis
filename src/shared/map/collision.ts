import type { Vec3 } from '../types';
import { ARENA_HALF_SIZE, RAMPS, SOLIDS, SPAWNS, type SolidKind, type Zone } from './layout';

export interface ArenaBox {
  id: string;
  kind: SolidKind;
  zone: Zone;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

export const PLAYER_RADIUS = 0.45;
export const PLAYER_EYE_HEIGHT = 1.65;
export const PLAYER_CROUCH_EYE_HEIGHT = 1.08;
export const PLAYER_HEIGHT = 1.8;
/** Players and bots stay inside this, whatever they climb. */
export const WALK_LIMIT = ARENA_HALF_SIZE - 0.6;
const STEP_UP = 0.65;
const RAMP_STEPS = 6;

export const BOXES: ArenaBox[] = SOLIDS.map(([id, kind, zone, x, y, z, w, h, d]) => ({ id, kind, zone, x, y, z, w, h, d }));

/** Lintels stop bullets, not bodies, so nobody bumps their head jumping through a door. */
export const BODY_BOXES = BOXES.filter((b) => b.kind !== 'lintel');

const RAMP_STEP_BOXES: ArenaBox[] = RAMPS.flatMap((r) =>
  Array.from({ length: RAMP_STEPS }, (_, i) => {
    const a = r.from + ((r.to - r.from) * i) / RAMP_STEPS;
    const b = r.from + ((r.to - r.from) * (i + 1)) / RAMP_STEPS;
    const top = r.y0 + ((r.y1 - r.y0) * i) / RAMP_STEPS;
    return {
      id: `${r.id}#${i}`,
      kind: 'slab' as SolidKind,
      zone: r.zone,
      x: (r.x0 + r.x1) / 2,
      y: top / 2,
      z: (a + b) / 2,
      w: r.x1 - r.x0,
      h: top,
      d: Math.abs(b - a),
    };
  }).filter((b) => b.h > 0.15),
);

/** Everything a bullet or a line of sight can hit. */
export const SHOT_BOXES: ArenaBox[] = [...BOXES, ...RAMP_STEP_BOXES];

/** What blocks a bot walking on the ground floor. Bots do not take ramps, so ramp footprints are solid. */
export const BOT_BOXES: ArenaBox[] = [
  ...BODY_BOXES,
  ...RAMPS.map((r) => ({
    id: r.id,
    kind: 'slab' as SolidKind,
    zone: r.zone,
    x: (r.x0 + r.x1) / 2,
    y: r.y1 / 2,
    z: (r.from + r.to) / 2,
    w: r.x1 - r.x0,
    h: r.y1,
    d: Math.abs(r.to - r.from),
  })),
].filter((b) => b.y - b.h / 2 < PLAYER_HEIGHT && b.y + b.h / 2 > 0.15);

export const SPAWN_POINTS = SPAWNS.map(([x, z, yaw]) => ({ x, y: 0, z, yaw }));

function rampHeight(x: number, z: number, margin: number): number | null {
  for (const r of RAMPS) {
    if (x < r.x0 - margin || x > r.x1 + margin) continue;
    const dir = Math.sign(r.to - r.from);
    const along = (z - r.from) * dir;
    const length = Math.abs(r.to - r.from);
    if (along < 0 || along > length + r.flat) continue;
    return r.y0 + (r.y1 - r.y0) * Math.min(1, along / length);
  }
  return null;
}

/** Height of the surface under a body standing at x,z with its feet near currentY. */
export function getFloorElevation(x: number, z: number, currentY: number): number {
  let floor = 0;
  const ramp = rampHeight(x, z, 0);
  if (ramp !== null && ramp <= currentY + STEP_UP) floor = Math.max(floor, ramp);
  for (const b of BODY_BOXES) {
    const top = b.y + b.h / 2;
    if (top <= floor || currentY < top - 0.25) continue;
    if (Math.abs(x - b.x) < b.w / 2 + 0.25 && Math.abs(z - b.z) < b.d / 2 + 0.25) floor = top;
  }
  return floor;
}

/** True when a standing body at x,z with feet at y overlaps the map. */
export function bodyCollides(x: number, z: number, y: number): boolean {
  if (Math.abs(x) > WALK_LIMIT || Math.abs(z) > WALK_LIMIT) return true;
  for (const b of BODY_BOXES) {
    if (y + PLAYER_HEIGHT <= b.y - b.h / 2 + 0.08 || y >= b.y + b.h / 2 - 0.08) continue;
    if (Math.abs(x - b.x) < b.w / 2 + PLAYER_RADIUS && Math.abs(z - b.z) < b.d / 2 + PLAYER_RADIUS) return true;
  }
  // the underside and flanks of a ramp are solid for someone beside or below it
  const ramp = rampHeight(x, z, PLAYER_RADIUS * 0.6);
  return ramp !== null && ramp > y + 0.7 && ramp < y + PLAYER_HEIGHT + 0.2;
}

export interface RayBox {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

/** Slab test. Returns the distance along the ray, or null. */
export function intersectRayBox(origin: Vec3, dir: Vec3, box: RayBox, maxDist: number): number | null {
  let tmin = 0;
  let tmax = maxDist;
  for (let axis = 0; axis < 3; axis++) {
    const o = axis === 0 ? origin.x : axis === 1 ? origin.y : origin.z;
    const d = axis === 0 ? dir.x : axis === 1 ? dir.y : dir.z;
    const c = axis === 0 ? box.x : axis === 1 ? box.y : box.z;
    const half = (axis === 0 ? box.w : axis === 1 ? box.h : box.d) / 2;
    if (Math.abs(d) < 1e-8) {
      if (o < c - half || o > c + half) return null;
      continue;
    }
    let t1 = (c - half - o) / d;
    let t2 = (c + half - o) / d;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmin;
}

export interface MapHit {
  dist: number;
  /** null when the ray hit the snow */
  box: ArenaBox | null;
}

/** First thing a ray hits: a box, the ground, or nothing within maxDist. */
export function raycastMap(origin: Vec3, dir: Vec3, maxDist: number): MapHit | null {
  let best: MapHit | null = null;
  let limit = maxDist;
  if (dir.y < -1e-6) {
    const t = -origin.y / dir.y;
    if (t >= 0 && t < limit) {
      limit = t;
      best = { dist: t, box: null };
    }
  }
  for (const box of SHOT_BOXES) {
    const t = intersectRayBox(origin, dir, box, limit);
    if (t !== null && t < limit) {
      limit = t;
      best = { dist: t, box };
    }
  }
  return best;
}

export function hasLineOfSight(a: Vec3, b: Vec3): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.2) return true;
  const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
  for (const box of SHOT_BOXES) {
    const t = intersectRayBox(a, dir, box, dist);
    if (t !== null && t < dist - 0.05) return false;
  }
  return true;
}
