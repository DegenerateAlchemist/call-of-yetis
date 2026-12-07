import type { Material } from '@babylonjs/core/Materials/material';
import type { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Scene } from '@babylonjs/core/scene';
import { fbm } from './noise';
import { PAINT, linear } from './palette';

const cache = new Map<string, Color3>();
const toLinear = (hex: string) => {
  let c = cache.get(hex);
  if (!c) cache.set(hex, (c = linear(hex)));
  return c;
};

/** Small deterministic generator, so every client builds exactly the same map. */
export function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = Math.imul(s ^ (s >>> 15), 1 | s);
    s ^= s + Math.imul(s ^ (s >>> 7), 61 | s);
    return ((s ^ (s >>> 14)) >>> 0) / 4294967296;
  };
}

export const hashString = (text: string) => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};

export type P3 = [number, number, number];

/** What a triangle is made of decides which texture it gets. */
export type Surface = 'plain' | 'wood' | 'stone' | 'snow' | 'ice';
/** metres covered by one texture tile, along and across the grain */
const TILE: Record<Surface, [number, number]> = { plain: [1, 1], wood: [2.4, 1.1], stone: [2.6, 2.6], snow: [4.2, 4.2], ice: [3.4, 3.4] };
const SURFACE_OF = new Map<string, Surface>([
  ...(['cedar', 'cedarDark', 'larch', 'larchDark', 'red', 'spruce', 'teal', 'cream', 'plum', 'plumDark', 'mustard', 'navy'] as const).map((k) => [PAINT[k], 'wood'] as [string, Surface]),
  ...(['stone', 'stoneDark', 'rock', 'rockDark'] as const).map((k) => [PAINT[k], 'stone'] as [string, Surface]),
  ...(['snow', 'snowPath', 'snowShade'] as const).map((k) => [PAINT[k], 'snow'] as [string, Surface]),
  ...[PAINT.ice, PAINT.iceDeep, '#79B9D6', '#DDF1F7'].map((k) => [k, 'ice'] as [string, Surface]),
  ['#5B8296', 'wood'], ['#8A7C99', 'stone'],
]);

interface Buffers { pos: number[]; nrm: number[]; col: number[]; uv: number[] }
/** `tint` is a ready linear colour that replaces `hex`; `hex` still names the surface */
interface Paint { hex: string; shade: number; tint?: Color3 }
const minus = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: P3): P3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Corners and triangles of a box surface, split at the given stops (-1..1) on each axis. Corners are shared. */
function boxGrid(stops: [number[], number[], number[]]) {
  const verts: P3[] = [], tris: P3[] = [], ids = new Map<string, number>();
  const id = (p: P3) => {
    const k = p.map((v) => v.toFixed(4)).join();
    let i = ids.get(k);
    if (i === undefined) { ids.set(k, (i = verts.length)); verts.push(p); }
    return i;
  };
  for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    const at = (i: number, j: number) => { const p: P3 = [0, 0, 0]; p[axis] = side; p[u] = stops[u][i]; p[v] = stops[v][j]; return id(p); };
    for (let i = 0; i < stops[u].length - 1; i++) for (let j = 0; j < stops[v].length - 1; j++) {
      const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      if (side < 0) q.reverse();
      // alternating diagonals, so no direction shows through the surface
      if ((i + j) % 2) tris.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]); else tris.push([q[1], q[2], q[3]], [q[1], q[3], q[0]]);
    }
  }
  return { verts, tris };
}

/** Collects vertex-coloured triangles, sorted by surface, so a whole zone becomes a handful of draw calls. */
export class GeoBuilder {
  /** 1 on desktop, less on phones: scales how finely natural shapes are cut and whether edges are rounded */
  static detail = 1;
  private readonly buffers = new Map<Surface, Buffers>();
  /** set to override the surface that the colour suggests, e.g. painted steel */
  surface: Surface | null = null;

  constructor(private readonly only: Surface | null = null) {}

  private surfaceOf(hex: string): Surface {
    const s = SURFACE_OF.get(hex) ?? 'plain';
    if (this.only) return this.only;
    return this.surface && s === 'wood' && hex !== PAINT.larch && hex !== PAINT.larchDark && hex !== PAINT.cedarDark ? this.surface : s;
  }

  /** One triangle, counter-clockwise from outside. `normals` and `paints` default to flat and one colour. */
  private emit(p: [P3, P3, P3], n: [P3, P3, P3], paint: [Paint, Paint, Paint], surface: Surface, grain: P3 | null, shift: number) {
    let b = this.buffers.get(surface);
    if (!b) this.buffers.set(surface, (b = { pos: [], nrm: [], col: [], uv: [] }));
    const flat = unit(cross(minus(p[1], p[0]), minus(p[2], p[0])));
    const [tu, tv] = TILE[surface];
    let gu: P3, gv: P3;
    if (grain) { gu = grain; gv = cross(flat, grain); }
    else {
      const ax = Math.abs(flat[0]), ay = Math.abs(flat[1]), az = Math.abs(flat[2]);
      [gu, gv] = ay >= ax && ay >= az ? [[1, 0, 0], [0, 0, 1]] : ax >= az ? [[0, 0, 1], [0, 1, 0]] : [[1, 0, 0], [0, 1, 0]];
    }
    for (let i = 0; i < 3; i++) {
      const c = paint[i].tint ?? toLinear(paint[i].hex);
      // walls and props darken slightly where they meet the snow
      const ground = p[i][1] < 0.6 && n[i][1] < 0.7 && surface !== 'snow' ? 0.72 + 0.28 * Math.max(0, p[i][1] / 0.6) : 1;
      const k = paint[i].shade * ground;
      b.pos.push(p[i][0], p[i][1], p[i][2]);
      b.nrm.push(n[i][0], n[i][1], n[i][2]);
      b.col.push(c.r * k, c.g * k, c.b * k, 1);
      b.uv.push(dot(p[i], gu) / tu + shift * 7.13, dot(p[i], gv) / tv + shift * 3.77);
    }
  }

  /** Flat triangle, counter-clockwise when seen from outside. */
  tri(a: P3, b: P3, c: P3, hex: string, shade = 1, grain: P3 | null = null) {
    const n = cross(minus(b, a), minus(c, a));
    if (Math.hypot(...n) < 1e-9) return;
    const u = unit(n), q = { hex, shade };
    this.emit([a, b, c], [u, u, u], [q, q, q], this.surfaceOf(hex), grain, 0);
  }

  quad(a: P3, b: P3, c: P3, d: P3, hex: string, shade = 1) {
    const e = minus(b, a), f = minus(d, a), g = unit(Math.hypot(...e) >= Math.hypot(...f) ? e : f);
    this.tri(a, b, c, hex, shade, g);
    this.tri(a, c, d, hex, shade, g);
  }

  /** Single triangle with given normals and colours, turned to face them. */
  leaf(p: [P3, P3, P3], n: [P3, P3, P3], paint: [Paint, Paint, Paint]) {
    const c = cross(minus(p[1], p[0]), minus(p[2], p[0]));
    const swap = dot(c, n[0]) + dot(c, n[1]) + dot(c, n[2]) < 0;
    this.emit(swap ? [p[0], p[2], p[1]] : p, swap ? [n[0], n[2], n[1]] : n, swap ? [paint[0], paint[2], paint[1]] : paint, 'plain', null, 0);
  }

  /** Convex polygon with its own corner normals, turned to face them whichever way it was listed. */
  private poly(p: P3[], n: P3[], hex: string, shade: number, grain: P3, shift: number) {
    const q = { hex, shade }, s = this.surfaceOf(hex);
    for (let i = 1; i < p.length - 1; i++) {
      const c = cross(minus(p[i], p[0]), minus(p[i + 1], p[0]));
      if (Math.hypot(...c) < 1e-9) continue;
      const [j, k] = dot(c, n[0]) + dot(c, n[i]) + dot(c, n[i + 1]) >= 0 ? [i, i + 1] : [i + 1, i];
      this.emit([p[0], p[j], p[k]], [n[0], n[j], n[k]], [q, q, q], s, grain, shift);
    }
  }

  /** Box turned by `yaw` around its centre, with softened edges. `top` recolours the upper face. */
  box(cx: number, cy: number, cz: number, w: number, h: number, d: number, hex: string, opt: { yaw?: number; top?: string; shade?: number; taper?: number; bottom?: boolean; round?: number } = {}) {
    const c = Math.cos(opt.yaw ?? 0), s = Math.sin(opt.yaw ?? 0), t = opt.taper ?? 1, shade = opt.shade ?? 1;
    const H: P3 = [w / 2, h / 2, d / 2], thin = Math.min(w, h, d);
    const r = GeoBuilder.detail < 1 || thin < 0.06 ? 0 : opt.round ?? Math.min(0.045, thin * 0.2);
    const turn = (v: P3): P3 => [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
    const at = (v: P3): P3 => { const k = v[1] > 0 ? t : 1, q = turn([v[0] * k, v[1], v[2] * k]); return [cx + q[0], cy + q[1], cz + q[2]]; };
    const grain = turn(w >= h && w >= d ? [1, 0, 0] : h >= d ? [0, 1, 0] : [0, 0, 1]), shift = Math.abs(Math.sin(cx * 12.9 + cy * 4.1 + cz * 78.2 + shade * 40));
    /** corner of the inset face on `axis`; sx, sy, sz are the signs */
    const corner = (axis: number, sign: P3): P3 => at([0, 1, 2].map((i) => sign[i] * (i === axis ? H[i] : H[i] - r)) as P3);
    const facing = (axis: number, side: number): P3 => { const v: P3 = [0, 0, 0]; v[axis] = side; return turn(v); };
    const hexOf = (axis: number, side: number) => (axis === 1 && side > 0 ? opt.top ?? hex : hex);
    for (let a = 0; a < 3; a++) for (const side of [-1, 1]) {
      if (a === 1 && side < 0 && (opt.bottom === false || cy - h / 2 <= 0.02)) continue;
      const u = (a + 1) % 3, v = (a + 2) % 3;
      const list = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const q: P3 = [0, 0, 0]; q[a] = side; q[u] = i; q[v] = j; return corner(a, q); });
      const n = facing(a, side), g = Math.abs(dot(grain, n)) > 0.9 ? facing(u, 1) : grain;
      this.poly(list, [n, n, n, n], hexOf(a, side), a === 1 && side < 0 ? shade * 0.8 : shade, g, shift);
    }
    if (!r) return;
    for (let a = 0; a < 3; a++) {
      const u = (a + 1) % 3, v = (a + 2) % 3;
      // the edge along axis `a`, shared by the faces on u and v
      for (const i of [-1, 1]) for (const j of [-1, 1]) {
        const q = (end: number): P3 => { const k: P3 = [0, 0, 0]; k[a] = end; k[u] = i; k[v] = j; return k; };
        const nu = facing(u, i), nv = facing(v, j);
        this.poly([corner(u, q(-1)), corner(u, q(1)), corner(v, q(1)), corner(v, q(-1))], [nu, nu, nv, nv], opt.top && ((u === 1 && i > 0) || (v === 1 && j > 0)) ? opt.top : hex, shade * 1.04, facing(a, 1), shift);
      }
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) this.poly([0, 1, 2].map((a) => corner(a, [x, y, z])), [facing(0, x), facing(1, y), facing(2, z)], hexOf(1, y), shade, grain, shift);
  }

  /** Round pole or cone between two points. */
  tube(from: P3, to: P3, r0: number, r1: number, hex: string, seg = 8, opt: { caps?: boolean; capHex?: string; shade?: number; upperHex?: string } = {}) {
    const a = new Vector3(...from), b = new Vector3(...to);
    const dir = b.subtract(a), length = dir.length();
    dir.normalize();
    const side = Math.abs(dir.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
    const u = Vector3.Cross(side, dir).normalize();
    const v = Vector3.Cross(dir, u);
    const slope = (r0 - r1) / (length || 1);
    const spoke = (i: number): P3 => { const t = ((i % seg) / seg) * Math.PI * 2, x = Math.cos(t), y = Math.sin(t); return [u.x * x + v.x * y, u.y * x + v.y * y, u.z * x + v.z * y]; };
    const k = opt.shade ?? 1, grain: P3 = [dir.x, dir.y, dir.z], shift = Math.abs(Math.sin(a.x * 9.1 + a.y * 33.7 + a.z * 5.3 + k * 40));
    for (let i = 0; i < seg; i++) {
      const s0 = spoke(i), s1 = spoke(i + 1);
      const p: P3 = [a.x + s0[0] * r0, a.y + s0[1] * r0, a.z + s0[2] * r0], q: P3 = [a.x + s1[0] * r0, a.y + s1[1] * r0, a.z + s1[2] * r0];
      const m: P3 = [b.x + s0[0] * r1, b.y + s0[1] * r1, b.z + s0[2] * r1], n: P3 = [b.x + s1[0] * r1, b.y + s1[1] * r1, b.z + s1[2] * r1];
      const n0 = unit([s0[0] + dir.x * slope, s0[1] + dir.y * slope, s0[2] + dir.z * slope]), n1 = unit([s1[0] + dir.x * slope, s1[1] + dir.y * slope, s1[2] + dir.z * slope]);
      this.poly([p, q, n, m], [n0, n1, n1, n0], opt.upperHex && (s0[1] + s1[1]) / 2 > 0.55 ? opt.upperHex : hex, k, grain, shift);
      if (opt.caps !== false) {
        const back: P3 = [-dir.x, -dir.y, -dir.z];
        if (r0 > 0.001) this.poly([from, q, p], [back, back, back], opt.capHex ?? hex, k, spoke(0), shift);
        if (r1 > 0.001) this.poly([to, m, n], [grain, grain, grain], opt.capHex ?? hex, k, spoke(0), shift);
      }
    }
  }

  /** Smoothly shaded surface with shared corners. `paint` is asked once per corner. */
  smooth(verts: P3[], tris: P3[], paint: (p: P3, n: P3) => Paint, surface?: Surface, closed = true) {
    const nrm: P3[] = verts.map(() => [0, 0, 0]);
    let volume = 0;
    for (const [i, j, k] of tris) {
      const n = cross(minus(verts[j], verts[i]), minus(verts[k], verts[i]));
      volume += dot(n, minus(verts[i], verts[0]));
      for (const q of [i, j, k]) for (let a = 0; a < 3; a++) nrm[q][a] += n[a];
    }
    // shapes that were mirrored on the way here come out inside out
    const flip = closed && volume < 0;
    const n = nrm.map((v) => unit(flip ? [-v[0], -v[1], -v[2]] : v)), c = verts.map((p, i) => paint(p, n[i]));
    for (const [i, j, k] of tris) {
      const t = flip ? [i, k, j] : [i, j, k];
      if (Math.hypot(...cross(minus(verts[j], verts[i]), minus(verts[k], verts[i]))) < 1e-9) continue;
      const kinds = t.map((q) => surface ?? this.surfaceOf(c[q].hex));
      this.emit(t.map((q) => verts[q]) as [P3, P3, P3], t.map((q) => n[q]) as [P3, P3, P3], t.map((q) => c[q]) as [Paint, Paint, Paint], this.only ?? (kinds[0] === kinds[1] || kinds[0] === kinds[2] ? kinds[0] : kinds[1]), null, 0);
    }
  }

  /** Open surface such as a hillside. Faces `towards`, by default the sky. */
  sheet(verts: P3[], tris: P3[], paint: (p: P3, n: P3) => Paint, surface?: Surface, towards: P3 = [0, 1, 0]) {
    let agree = 0;
    for (const [i, j, k] of tris) agree += dot(cross(minus(verts[j], verts[i]), minus(verts[k], verts[i])), towards);
    this.smooth(verts, agree < 0 ? tris.map(([i, j, k]): P3 => [i, k, j]) : tris, paint, surface, false);
  }

  /** Boulder or ice block that fills a w x h x d box: broken off along random planes, worn at the edges, snow where it looks up. */
  rock(cx: number, cy: number, cz: number, w: number, h: number, d: number, hex: string, seed: number, snow: string | null, opt: { wear?: number; cuts?: number; rough?: number; cell?: number } = {}) {
    const rnd = seeded(seed), size = Math.min(w, h, d);
    const planes: Array<[P3, number]> = [];
    for (const a of [0, 1, 2]) for (const s of [-1, 1]) { const n: P3 = [(rnd() - 0.5) * 0.24, (rnd() - 0.5) * 0.2, (rnd() - 0.5) * 0.24]; n[a] = s; planes.push([unit(n), 1.02 + rnd() * 0.05]); }
    for (let i = 0; i < (opt.cuts ?? 13); i++) { const t = (i + rnd() * 0.8) * 2.4; planes.push([unit([Math.cos(t), 0.05 + rnd() * 0.95, Math.sin(t)]), 1.1 + rnd() * 0.17]); }
    const wear = opt.wear ?? 20, rough = (opt.rough ?? 0.07) * size, cell = (opt.cell ?? 0.24) / GeoBuilder.detail;
    const stops = [w, h, d].map((l) => { const n = Math.max(4, Math.min(16, Math.round(l / cell))); return Array.from({ length: n + 1 }, (_, i) => Math.tan(((i / n) * 2 - 1) * 0.82) / Math.tan(0.82)); }) as [number[], number[], number[]];
    const { verts, tris } = boxGrid(stops);
    const shaped = verts.map((v): P3 => {
      let sum = 0;
      for (const [n, far] of planes) { const k = dot(n, v); if (k > 0) sum += Math.pow(k / far, wear); }
      const r = Math.pow(sum, -1 / wear), q: P3 = [cx + (v[0] * r * w) / 2, cy + (v[1] * r * h) / 2, cz + (v[2] * r * d) / 2];
      const out = unit([v[0] / w, Math.max(0, v[1]) / h, v[2] / d]), e = fbm(q[0] * 1.5 + seed % 97, q[1] * 1.5, q[2] * 1.5, 4) * rough;
      return [q[0] + out[0] * e, v[1] <= -0.98 ? q[1] - 0.25 : q[1] + out[1] * e, q[2] + out[2] * e];
    });
    const lit = (n: P3, p: P3) => snow !== null && n[1] + fbm(p[0] * 2.2, p[1] * 2.2, p[2] * 2.2, 3) * 0.5 > 0.62;
    this.smooth(shaped, tris, (p, n) => (lit(n, p) ? { hex: snow!, shade: 1 } : { hex, shade: 0.94 + fbm(p[0] * 0.9, p[1] * 2.4 + 9, p[2] * 0.9, 3) * 0.5 }));
  }

  /** Rounded slab with an uneven surface: snow lying on things, glacier walls. `map` bends it into place. */
  pillow(cx: number, cy: number, cz: number, w: number, h: number, d: number, hex: string, opt: { round?: number; lump?: number; cell?: number; freq?: number; shade?: number; map?: (p: P3) => P3; seed?: number } = {}) {
    const H: P3 = [w / 2, h / 2, d / 2], r = Math.min(opt.round ?? h * 0.8, H[0] * 0.95, H[2] * 0.95), ry = Math.min(r, H[1] * 0.98), cell = (opt.cell ?? 0.4) / GeoBuilder.detail;
    const R: P3 = [r, ry, r];
    const stops = H.map((half, a) => {
      const e = R[a] / half, inner = 1 - e, n = Math.max(1, Math.round((2 * half * inner) / cell)), out = [-1, -1 + e * 0.12, -1 + e * 0.42];
      for (let i = 0; i <= n; i++) out.push(-inner + (2 * inner * i) / n);
      return [...out, 1 - e * 0.42, 1 - e * 0.12, 1];
    }) as [number[], number[], number[]];
    const { verts, tris } = boxGrid(stops), lump = opt.lump ?? 0.04, f = opt.freq ?? 1.1, s = opt.seed ?? 0;
    const shaped = verts.map((v): P3 => {
      const p: P3 = [v[0] * H[0], v[1] * H[1], v[2] * H[2]], core = p.map((x, a) => Math.max(-(H[a] - R[a]), Math.min(H[a] - R[a], x))) as P3;
      const n = unit([(p[0] - core[0]) / R[0], (p[1] - core[1]) / R[1], (p[2] - core[2]) / R[2]]);
      const q: P3 = [cx + core[0] + n[0] * R[0], cy + core[1] + n[1] * R[1], cz + core[2] + n[2] * R[2]];
      const e = fbm(q[0] * f + s, q[1] * f, q[2] * f + s, 3) * lump * 2;
      return [q[0] + n[0] * e, q[1] + n[1] * e, q[2] + n[2] * e];
    });
    const shade = opt.shade ?? 1;
    this.smooth(opt.map ? shaped.map(opt.map) : shaped, tris, (p) => ({ hex, shade: shade * (1 + fbm(p[0] * 0.7, p[1] * 0.7 + 3, p[2] * 0.7, 2) * 0.12) }));
  }

  /** Stone-built block: courses of rough-hewn stones standing slightly proud of their joints. */
  masonry(cx: number, cy: number, cz: number, w: number, h: number, d: number, hex: string, seed: number, block: [number, number], opt: { top?: string; vary?: number; stagger?: boolean } = {}) {
    const rnd = seeded(seed), vary = opt.vary ?? 0.14;
    const y0 = cy - h / 2;
    const rows = Math.max(1, Math.round(h / block[1]));
    // courses of uneven height
    const lines = Array.from({ length: rows + 1 }, (_, r) => y0 + (h * (r + (r > 0 && r < rows ? (rnd() - 0.5) * 0.34 : 0))) / rows);
    const side = (ax: number, az: number, bx: number, bz: number) => {
      const len = Math.hypot(bx - ax, bz - az), cols = Math.max(1, Math.round(len / block[0])), out: P3 = [(az - bz) / len, 0, (bx - ax) / len], along: P3 = [(bx - ax) / len, 0, (bz - az) / len];
      const at = (x: number, y: number, o: number): P3 => [ax + along[0] * x + out[0] * o, y, az + along[2] * x + out[2] * o];
      this.quad(at(0, y0, 0), at(len, y0, 0), at(len, y0 + h, 0), at(0, y0 + h, 0), hex, 0.5);
      for (let r = 0; r < rows; r++) {
        const cuts = [0], odd = opt.stagger !== false && r % 2 ? 0.5 : 0;
        for (let c = 1; c < cols + (odd ? 1 : 0); c++) cuts.push(((c - odd + (rnd() - 0.5) * 0.4) / cols) * len);
        cuts.push(len);
        for (let c = 0; c < cuts.length - 1; c++) {
          const lo = lines[r], hi = lines[r + 1], x0 = cuts[c], x1 = cuts[c + 1], e = Math.min(0.035, (x1 - x0) * 0.2, (hi - lo) * 0.2), proud = 0.012 + rnd() * 0.03, shade = 1 - vary / 2 + rnd() * vary, shift = rnd();
          const j = () => 0.012 + rnd() * 0.02, base = [at(x0 + 0.008, lo + 0.008, 0), at(x1 - 0.008, lo + 0.008, 0), at(x1 - 0.008, hi - 0.008, 0), at(x0 + 0.008, hi - 0.008, 0)];
          const face = [at(x0 + e + j(), lo + e + j(), proud), at(x1 - e - j(), lo + e + j(), proud), at(x1 - e - j(), hi - e - j(), proud), at(x0 + e + j(), hi - e - j(), proud)];
          this.poly(face, [out, out, out, out], hex, shade, along, shift);
          const tilt: P3[] = [[0, -1, 0], along, [0, 1, 0], [-along[0], 0, -along[2]]];
          for (let k = 0; k < 4; k++) { const n = unit([out[0] * 0.7 + tilt[k][0], tilt[k][1], out[2] * 0.7 + tilt[k][2]]), m = (k + 1) % 4; this.poly([base[k], base[m], face[m], face[k]], [n, n, out, out], hex, shade * 0.96, along, shift); }
        }
      }
    };
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    side(x0, z1, x1, z1);
    side(x1, z1, x1, z0);
    side(x1, z0, x0, z0);
    side(x0, z0, x0, z1);
    const y1 = cy + h / 2;
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], opt.top ?? hex);
    if (y0 > 0.02) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], hex, 0.8);
  }

  /** One mesh per surface used. */
  build(name: string, scene: Scene, materials: Record<Surface, Material>): Mesh[] {
    return [...this.buffers].map(([surface, b]) => {
      const mesh = new Mesh(`${name}_${surface}`, scene);
      const data = new VertexData();
      const count = b.pos.length / 3;
      const indices = new Uint32Array(count);
      // Babylon's front faces wind the other way round
      for (let i = 0; i < count; i += 3) {
        indices[i] = i;
        indices[i + 1] = i + 2;
        indices[i + 2] = i + 1;
      }
      data.positions = new Float32Array(b.pos);
      data.normals = new Float32Array(b.nrm);
      data.colors = new Float32Array(b.col);
      data.uvs = new Float32Array(b.uv);
      data.indices = indices;
      data.applyToMesh(mesh);
      mesh.hasVertexAlpha = false;
      mesh.material = materials[surface];
      mesh.isPickable = false;
      return mesh;
    });
  }
}
