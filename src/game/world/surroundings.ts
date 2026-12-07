import type { Material } from '@babylonjs/core/Materials/material';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { ARENA_HALF_SIZE as H, BOXES, NAV_LINKS, NAV_POINTS } from '../../shared/map';
import { GeoBuilder, seeded, type P3 } from './GeoBuilder';
import { pine, type Layers } from './kit';
import { fbm, noise, ridged } from './noise';
import { PAINT, linear } from './palette';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Rolling snow outside the arena. Flat inside, where feet and collision agree on y = 0. */
function terrain(x: number, z: number): number {
  const out = Math.max(Math.abs(x) - H, Math.abs(z) - H, 0);
  if (out <= 0) return 0;
  const east = smooth(H - 2, H + 3, x);
  const wild = fbm(x * 0.035, 3, z * 0.035, 4) * 6.5;
  const land = smooth(0, 14, out) * (3.4 + wild) + smooth(20, 120, out) * 16;
  return lerp(land, -0.35, east * (1 - smooth(120, 170, x)));
}

/** Snow colour inside the arena: greyer where everybody walks, darker in the lee of walls. */
const snowColour = (() => {
  const links: Array<[number, number, number, number]> = [];
  NAV_LINKS.forEach((to, i) => {
    for (const j of to) {
      const a = NAV_POINTS[i], b = NAV_POINTS[j];
      if (j > i && Math.hypot(a.x - b.x, a.z - b.z) < 13) links.push([a.x, a.z, b.x, b.z]);
    }
  });
  const trodden = (x: number, z: number) => {
    let best = 9;
    for (const [ax, az, bx, bz] of links) {
      const dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
    return 1 - smooth(0.5, 1.9, best);
  };
  const nearWall = (x: number, z: number) => {
    let best = 9;
    for (const b of BOXES) {
      if (b.y - b.h / 2 > 0.6 || b.zone === 'E') continue;
      best = Math.min(best, Math.hypot(Math.max(Math.abs(x - b.x) - b.w / 2, 0), Math.max(Math.abs(z - b.z) - b.d / 2, 0)));
    }
    return 1 - smooth(0, 1.1, best);
  };
  return (x: number, z: number) => {
    const c = Color3.Lerp(linear(PAINT.snow), linear(PAINT.snowPath), trodden(x, z) * 0.8);
    return c.scale(1 - nearWall(x, z) * 0.2 + fbm(x * 0.12, 1, z * 0.12, 3) * 0.1);
  };
})();

export function buildGround(scene: Scene, material: Material): Mesh {
  const shadeAt = (x: number, z: number, inside: boolean) => (inside ? snowColour(x, z) : linear(PAINT.snow));
  const pos: number[] = [], nrm: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
  const grid = (x0: number, z0: number, nx: number, nz: number, s: number, inside: boolean) => {
    const base = pos.length / 3;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = x0 + i * s, z = z0 + j * s, y = inside ? 0 : terrain(x, z) - (Math.max(Math.abs(x), Math.abs(z)) <= H ? 0.3 : 0);
      const e = 1.5, n = inside ? Vector3.Up() : new Vector3(terrain(x - e, z) - terrain(x + e, z), e * 2, terrain(x, z - e) - terrain(x, z + e)).normalize();
      const c = shadeAt(x, z, inside);
      pos.push(x, y, z);
      nrm.push(n.x, n.y, n.z);
      col.push(c.r, c.g, c.b, 1);
      uv.push(x / 4.2, z / 4.2);
      if (i < nx && j < nz) {
        const a = base + j * (nx + 1) + i, b = a + 1, d = a + nx + 1, f = d + 1;
        const cx = x + s / 2, cz = z + s / 2;
        // the coarse outer sheet leaves a hole for the arena
        if (!inside && Math.abs(cx) < H - s && Math.abs(cz) < H - s) continue;
        idx.push(a, b, d, b, f, d);
      }
    }
  };
  grid(-H, -H, H * 2, H * 2, 1, true);
  grid(-204, -204, 66, 102, 4, false);
  const mesh = new Mesh('ground', scene);
  const data = new VertexData();
  Object.assign(data, { positions: pos, normals: nrm, colors: col, uvs: uv, indices: idx });
  data.applyToMesh(mesh);
  mesh.hasVertexAlpha = false;
  mesh.material = material;
  mesh.isPickable = false;
  return mesh;
}

/** Height of the range around the valley. The east stays low, so the frozen lake opens up the view. */
export function range(x: number, z: number): number {
  const r = Math.hypot(x, z), east = smooth(0.5, 0.92, x / r);
  const wx = fbm(x * 0.008, 4, z * 0.008, 3) * 46, wz = fbm(x * 0.008, 9, z * 0.008, 3) * 46;
  const crest = ridged((x + wx) * 0.0105, 2.5, (z + wz) * 0.0105, 6), mass = 0.5 + fbm(x * 0.006, 7, z * 0.006, 2) * 0.9;
  const rise = smooth(lerp(130, 216, east), lerp(268, 300, east), r) * (1 - smooth(318, 352, r) * 0.5);
  return terrain(x, z) - 1.5 * (1 - rise) + rise * (10 + Math.pow(crest, 1.35) * 190 * Math.max(0.22, mass)) * (1 - east * 0.55);
}

/** Snowbound mountains as one eroded sheet: rock shows wherever it is too steep for snow to stay. */
export function buildMountains(g: GeoBuilder, low: boolean) {
  const around = low ? 220 : 420, rings = low ? 26 : 46, r0 = 140, r1 = 352;
  const verts: P3[] = [], tris: P3[] = [];
  for (let j = 0; j <= rings; j++) for (let i = 0; i < around; i++) {
    const a = ((i + (j % 2) * 0.5) / around) * Math.PI * 2, r = r0 + (r1 - r0) * Math.pow(j / rings, 0.9), x = Math.sin(a) * r, z = Math.cos(a) * r;
    verts.push([x, range(x, z) - (j === 0 ? 4 : 0), z]);
    if (j === rings) continue;
    const n = (i + 1) % around, b = j * around, t = b + around;
    if (j % 2) tris.push([b + i, t + i, t + n], [b + i, t + n, b + n]); else tris.push([b + i, t + i, b + n], [b + n, t + i, t + n]);
  }
  g.sheet(verts, tris, (p, n) => {
    // snow also runs down the gullies, which cut across the slope
    const gully = noise(Math.atan2(p[0], p[2]) * 26, p[1] * 0.02, 3) * 0.16;
    const hold = n[1] + fbm(p[0] * 0.05, p[1] * 0.06, p[2] * 0.05, 4) * 0.4 + gully + 0.05;
    return hold > 0.6 ? { hex: PAINT.snow, shade: 0.98 } : { hex: hold < 0.44 ? '#3F4763' : '#565E7C', shade: 0.92 + noise(p[0] * 0.05, p[1] * 0.16, p[2] * 0.05) * 0.3 };
  }, 'stone');
}

/** Wind-packed snow along the foot of everything that stands on the ground, so nothing meets the snow in a hard line. */
export function buildDrifts(g: GeoBuilder) {
  const roofs = BOXES.filter((b) => (b.kind === 'roof' || b.kind === 'slab') && b.y > 1.5);
  const indoors = (x: number, z: number) => roofs.some((b) => Math.abs(x - b.x) < b.w / 2 - 0.35 && Math.abs(z - b.z) < b.d / 2 - 0.35);
  const still = new Set(['cliff', 'bank', 'iceridge', 'roof', 'slab', 'boombox', 'crystal', 'sled', 'lintel', 'rail']);
  for (const b of BOXES) {
    if (b.y - b.h / 2 > 0.06 || b.h < 0.3 || still.has(b.kind) || b.id.startsWith('hs-rim') || b.id === 'bath-tub') continue;
    const hw = b.w / 2 - 0.04, hd = b.d / 2 - 0.04, path: Array<[number, number, number, number]> = [];
    const edge = (x0: number, z0: number, x1: number, z1: number, nx: number, nz: number) => { const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.5)); for (let i = 0; i <= n; i++) path.push([lerp(x0, x1, i / n), lerp(z0, z1, i / n), nx, nz]); };
    // clockwise from above, with a mitre normal in between at each corner
    const k = Math.SQRT1_2;
    edge(-hw, -hd, hw, -hd, 0, -1); path.push([hw, -hd, k, -k]);
    edge(hw, -hd, hw, hd, 1, 0); path.push([hw, hd, k, k]);
    edge(hw, hd, -hw, hd, 0, 1); path.push([-hw, hd, -k, k]);
    edge(-hw, hd, -hw, -hd, -1, 0); path.push([-hw, -hd, -k, -k]);
    const rows = [[-0.12, 1], [0.1, 0.86], [0.3, 0.48], [0.56, 0.17], [0.86, 0.035], [1.15, -0.02]], verts: P3[] = [], tris: P3[] = [], open: boolean[] = [];
    for (const [x, z, nx, nz] of path) {
      const wx = b.x + x, wz = b.z + z, n = fbm(wx * 0.55, 6, wz * 0.55, 3), high = Math.min(b.h * 0.5, 0.17 + n * 0.3), wide = 0.42 + n * 0.45;
      open.push(!indoors(wx + nx * 0.3, wz + nz * 0.3));
      for (const [o, y] of rows) verts.push([wx + nx * o * wide, Math.max(0.05, high) * y, wz + nz * o * wide]);
    }
    const R = rows.length;
    for (let i = 0; i < path.length; i++) {
      const m = (i + 1) % path.length;
      if (!open[i] || !open[m]) continue;
      for (let j = 0; j < R - 1; j++) { const a = i * R + j, c = m * R + j; tris.push([a, a + 1, c + 1], [a, c + 1, c]); }
    }
    if (tris.length) g.sheet(verts, tris, (p) => ({ hex: PAINT.snow, shade: 1, tint: snowColour(p[0], p[2]) }));
  }
}

/** Frozen lake to the east. Its own mesh, because the ice texture is stretched over it. */
export function buildLake(g: GeoBuilder) {
  g.quad([H - 1, -0.02, 210], [250, -0.02, 210], [250, -0.02, -210], [H - 1, -0.02, -210], '#79B9D6');
}

/** `far` collects the trees too distant to throw a shadow anyone could see. */
export function buildEdges(g: Layers, far: GeoBuilder, low: boolean) {
  const rnd = seeded(77), fine = low ? 2 : 1;
  // north and west: weathered rock face in broken ledges, rolling back into the snowfield
  const cliff = (along: 'x' | 'z') => {
    const n = Math.ceil((H * 2 + 18) / (0.9 * fine)), levels = low ? 9 : 16, back = 5, verts: P3[] = [], tris: P3[] = [], rows = levels + back + 1;
    for (let i = 0; i <= n; i++) {
      const t = -H - 9 + ((H * 2 + 18) * i) / n, tall = 6.6 + fbm(t * 0.07, 2, along === 'x' ? 1 : 30, 3) * 6.5;
      for (let k = 0; k < rows; k++) {
        const v = Math.min(1, k / levels), y = -0.3 + v * tall, seat = along === 'x' ? 0 : 50;
        // ledges: the face steps back at uneven heights
        const step = y * 0.42 + fbm(t * 0.12, y * 0.2, seat, 2) * 0.9, ledge = Math.floor(step) + smooth(0.55, 1, step - Math.floor(step));
        const crag = ridged(t * 0.22, y * 0.3, seat + 4, 4) * 2.3 + fbm(t * 0.8, y * 0.8, seat, 3) * 0.7;
        let depth = -0.95 + ledge * 0.75 + (1.35 - crag) * smooth(0, 1.6, y), yy = y;
        if (k > levels) { const o = (k - levels) / back; depth += o * o * 17; yy = lerp(y, terrain(along === 'x' ? t : -H - depth, along === 'x' ? -H - depth : t) - 0.4, smooth(0, 1, o)); }
        depth = Math.max(-1, depth);
        verts.push(along === 'x' ? [t, yy, -H - depth] : [-H - depth, yy, t]);
        if (i < n && k < rows - 1) { const a = i * rows + k, b = a + rows; tris.push(...((i + k) % 2 ? [[a, b, b + 1], [a, b + 1, a + 1]] : [[a, b, a + 1], [b, b + 1, a + 1]]) as P3[]); }
      }
    }
    g.solid.sheet(verts, tris, (p, m) => {
      const hold = m[1] + fbm(p[0] * 0.5, p[1] * 0.7, p[2] * 0.5, 3) * 0.5;
      return hold > 0.52 || p[1] < 0.12 ? { hex: PAINT.snow, shade: 0.97 } : { hex: fbm(p[0] * 0.1, p[1] * 0.55, p[2] * 0.1, 3) > 0.06 ? PAINT.rock : PAINT.rockDark, shade: 0.86 + fbm(p[0] * 0.3, p[1] * 1.3, p[2] * 0.3, 3) * 0.5 };
    }, undefined, along === 'x' ? [0, 0.4, 1] : [1, 0.4, 0]);
  };
  cliff('x');
  cliff('z');

  // south: ploughed snow bank
  {
    const n = Math.round((H * 2 + 12) / (0.7 * fine)), across = low ? 7 : 11, verts: P3[] = [], tris: P3[] = [];
    for (let i = 0; i <= n; i++) for (let j = 0; j <= across; j++) {
      const x = -H - 6 + ((H * 2 + 12) * i) / n, a = (j / across) * 2 - 1, high = 2.35 + fbm(x * 0.22, 5, 0, 3) * 1.1;
      const y = high * Math.pow(Math.max(0, 1 - a * a), 0.72), z = H + 0.95 + a * 1.9, lump = fbm(x * 0.9, y * 0.9, z * 0.9, 4) * 0.62 * smooth(0, 0.8, y);
      verts.push([x, y + lump - 0.05, z - lump * 0.5]);
      if (i < n && j < across) { const q = i * (across + 1) + j, w = q + across + 1; tris.push([q, q + 1, w + 1], [q, w + 1, w]); }
    }
    g.solid.sheet(verts, tris, () => ({ hex: PAINT.snow, shade: 0.97 }));
  }
  // east: pressure ridge of broken lake ice, low enough to see over
  for (let i = 0; i < 40; i++) {
    const z = -H + i * 2.25 + (rnd() - 0.5) * 0.5, w = 1.5 + rnd() * 1.1, h = 1.0 + rnd() * 0.75;
    g.ice.rock(H + 0.35 + rnd() * 0.6, h / 2 - 0.05, z, w, h, 2.3 + rnd() * 0.9, rnd() > 0.5 ? PAINT.ice : PAINT.iceDeep, 300 + i, PAINT.snow, { wear: 12, cuts: 9, rough: 0.14, cell: 0.34 });
  }
  g.solid.pillow(H + 0.5, 0.05, 0, 3.4, 0.9, H * 2 + 4, PAINT.snow, { round: 1.5, lump: 0.35, freq: 0.5, cell: 0.8 });
  // cracks in the lake
  for (let i = 0; i < 60; i++) {
    let x = H + 6 + rnd() * 120, z = (rnd() - 0.5) * 220, a = rnd() * 6;
    for (let k = 0; k < 14; k++) {
      const l = 1.2 + rnd() * 2.6, nx = x + Math.cos(a) * l, nz = z + Math.sin(a) * l, w = (0.05 + x * 0.0009) * (1 - k / 15);
      const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
      if (nx > H + 3) g.ice.leaf([[x - px, 0.01, z - pz], [x + px, 0.01, z + pz], [nx, 0.01, nz]], [[0, 1, 0], [0, 1, 0], [0, 1, 0]], [{ hex: '#DDF1F7', shade: 1 }, { hex: '#DDF1F7', shade: 1 }, { hex: '#DDF1F7', shade: 1 }]);
      x = nx; z = nz; a += (rnd() - 0.5) * 1.1;
    }
  }
  for (let i = 0; i < 22; i++) g.solid.pillow(H + 12 + rnd() * 110, 0, (rnd() - 0.5) * 190, 7 + rnd() * 14, 0.5, 4 + rnd() * 9, PAINT.snow, { round: 3, lump: 0.5, freq: 0.24, cell: 1.6, seed: i });

  // forest
  const trees = low ? 90 : 230;
  for (let i = 0; i < trees; i++) {
    const side = rnd();
    const d = H + 5 + Math.pow(rnd(), 1.4) * 62, t = (rnd() - 0.5) * 2 * (H + 40);
    const [x, z] = side < 0.42 ? [t, d] : side < 0.72 ? [-d - 5, t] : [t, -d - 5];
    if (x > H - 4) continue;
    pine(d > H + 16 ? far : g.solid, x, z, 6 + Math.pow(rnd(), 1.3) * 9, rnd, 0, d > H + 18 || low ? 5 : 8, terrain(x, z) - 0.3);
  }
}
