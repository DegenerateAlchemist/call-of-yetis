import { PLAYER_EYE_HEIGHT, intersectRayBox, raycastMap } from '../src/shared/map';
import type { Vec3 } from '../src/shared/types';
import { WEAPONS } from '../src/shared/weapons';
import { areEnemies, isTargetable, type ServerPlayer } from './player';

const CROUCH_DROP = 0.5;
const MAX_ORIGIN_DRIFT = 1.6;

export const isVec3 = (v: unknown): v is Vec3 => {
  const p = v as Vec3 | null;
  return !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
};

export function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export const eyeOf = (p: ServerPlayer): Vec3 => ({
  x: p.position.x,
  y: p.position.y + PLAYER_EYE_HEIGHT - (p.stance === 'crouch' ? CROUCH_DROP : 0),
  z: p.position.z,
});

function hitBody(origin: Vec3, dir: Vec3, target: ServerPlayer, maxDist: number) {
  const { x, y, z } = target.position;
  const drop = target.stance === 'crouch' ? CROUCH_DROP : 0;
  const head = intersectRayBox(origin, dir, { x, y: y + 1.6 - drop, z, w: 0.45, h: 0.42, d: 0.45 }, maxDist);
  const bodyHeight = 1.38 - drop;
  const body = intersectRayBox(origin, dir, { x, y: y + 0.06 + bodyHeight / 2, z, w: 0.82, h: bodyHeight, d: 0.82 }, maxDist);
  if (head !== null && (body === null || head <= body)) return { dist: head, headshot: true };
  return body === null ? null : { dist: body, headshot: false };
}

export interface ShotResult {
  origin: Vec3;
  end: Vec3;
  victim: ServerPlayer | null;
  headshot: boolean;
  damage: number;
}

/** Resolves one shot against the map and every player. The caller applies the damage. */
export function resolveShot(shooter: ServerPlayer, claimedOrigin: Vec3, direction: Vec3, players: Iterable<ServerPlayer>): ShotResult {
  const spec = WEAPONS[shooter.weapon];
  const eye = eyeOf(shooter);
  const drift = Math.hypot(claimedOrigin.x - eye.x, claimedOrigin.y - eye.y, claimedOrigin.z - eye.z);
  const origin = drift > MAX_ORIGIN_DRIFT ? eye : claimedOrigin;
  const dir = normalize(direction);

  let dist = raycastMap(origin, dir, spec.range)?.dist ?? spec.range;
  let victim: ServerPlayer | null = null;
  let headshot = false;
  for (const target of players) {
    // shots pass through teammates
    if (target === shooter || !isTargetable(target) || !areEnemies(shooter, target)) continue;
    const hit = hitBody(origin, dir, target, dist);
    if (hit && hit.dist < dist) {
      dist = hit.dist;
      victim = target;
      headshot = hit.headshot;
    }
  }
  return {
    origin,
    end: { x: origin.x + dir.x * dist, y: origin.y + dir.y * dist, z: origin.z + dir.z * dist },
    victim,
    headshot,
    damage: Math.round(spec.damage * (headshot ? spec.headshotMultiplier : 1)),
  };
}
