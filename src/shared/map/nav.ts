import { BOT_BOXES, intersectRayBox } from './collision';
import { WAYPOINTS } from './layout';

/** Bots walk in straight lines, so a link exists only where a body-wide corridor is clear. */
export const BOT_MARGIN = 0.58;
const MAX_LINK = 24;

export interface NavPoint {
  x: number;
  z: number;
}

const corridorBoxes = BOT_BOXES.map((b) => ({ x: b.x, y: 1, z: b.z, w: b.w + BOT_MARGIN * 2, h: 2, d: b.d + BOT_MARGIN * 2 }));

export function corridorClear(a: NavPoint, b: NavPoint): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const length = Math.hypot(dx, dz);
  if (length < 0.01) return true;
  const origin = { x: a.x, y: 1, z: a.z };
  const dir = { x: dx / length, y: 0, z: dz / length };
  return corridorBoxes.every((box) => intersectRayBox(origin, dir, box, length) === null);
}

export const NAV_POINTS: NavPoint[] = WAYPOINTS.map(([x, z]) => ({ x, z }));

export const NAV_LINKS: number[][] = NAV_POINTS.map(() => []);
for (let i = 0; i < NAV_POINTS.length; i++) {
  for (let j = i + 1; j < NAV_POINTS.length; j++) {
    const a = NAV_POINTS[i];
    const b = NAV_POINTS[j];
    if (Math.hypot(a.x - b.x, a.z - b.z) <= MAX_LINK && corridorClear(a, b)) {
      NAV_LINKS[i].push(j);
      NAV_LINKS[j].push(i);
    }
  }
}

/** Nearest point a bot can walk to in a straight line; falls back to the plain nearest. */
export function nearestNavPoint(from: NavPoint): number {
  const byDistance = NAV_POINTS.map((p, i) => ({ i, d: Math.hypot(p.x - from.x, p.z - from.z) })).sort((a, b) => a.d - b.d);
  for (const { i } of byDistance.slice(0, 14)) if (corridorClear(from, NAV_POINTS[i])) return i;
  return byDistance[0].i;
}

/** Shortest route from start to goal as waypoint indices, start included. */
export function findRoute(start: number, goal: number): number[] {
  const cost = new Array<number>(NAV_POINTS.length).fill(Infinity);
  const prev = new Array<number>(NAV_POINTS.length).fill(-1);
  const open = new Set([start]);
  cost[start] = 0;
  while (open.size > 0) {
    let current = -1;
    for (const i of open) if (current < 0 || cost[i] < cost[current]) current = i;
    if (current === goal) break;
    open.delete(current);
    for (const next of NAV_LINKS[current]) {
      const a = NAV_POINTS[current];
      const b = NAV_POINTS[next];
      const c = cost[current] + Math.hypot(a.x - b.x, a.z - b.z);
      if (c < cost[next]) {
        cost[next] = c;
        prev[next] = current;
        open.add(next);
      }
    }
  }
  const route: number[] = [];
  for (let i = goal; i !== -1; i = prev[i]) route.unshift(i);
  return route[0] === start ? route : [start];
}
