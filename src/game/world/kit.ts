import { type ArenaBox, type SolidKind, type Zone } from '../../shared/map';
import { GeoBuilder, hashString, seeded, type P3 } from './GeoBuilder';
import { PAINT } from './palette';

/** Where a piece of geometry goes: matt paint, glossy ice, or unlit glow. */
export interface Layers {
  solid: GeoBuilder;
  ice: GeoBuilder;
  glow: GeoBuilder;
}

type Builder = (g: Layers, b: ArenaBox, rnd: () => number) => void;

const TRIM: Record<Zone, string> = { B: PAINT.teal, T: PAINT.red, I: PAINT.navy, D: PAINT.mustard, H: PAINT.plumDark, E: PAINT.stoneDark };
const top = (b: ArenaBox) => b.y + b.h / 2;
const bottom = (b: ArenaBox) => b.y - b.h / 2;
const alongX = (b: ArenaBox) => b.w >= b.d;
const pick = <T>(list: readonly T[], r: number) => list[Math.floor(r * list.length)];

/** Snow that settled on a flat top: thick in the middle, slumping over the edges. */
export function snowCap(g: GeoBuilder, x: number, y: number, z: number, w: number, d: number, h = 0.12) {
  const t = h * 1.5;
  g.pillow(x, y + t * 0.36, z, w + 0.1, t, d + 0.1, PAINT.snow, { round: Math.min(0.24, t * 1.5), lump: Math.min(0.05, h * 0.3), freq: 1.7 });
}

/** Lit lantern: a warm barrel of glass in a dark frame. */
export function lantern(g: Layers, x: number, y: number, z: number, size: number) {
  const r = size * 0.42, h = size;
  g.glow.tube([x, y - h * 0.42, z], [x, y - h * 0.1, z], r * 0.7, r, '#FFB03A', 10, { caps: false });
  g.glow.tube([x, y - h * 0.1, z], [x, y + h * 0.12, z], r, r, '#FFD98A', 10, { caps: false });
  g.glow.tube([x, y + h * 0.12, z], [x, y + h * 0.42, z], r, r * 0.66, '#FFB03A', 10, { caps: false });
  g.solid.tube([x, y - h * 0.52, z], [x, y - h * 0.4, z], r * 0.62, r * 0.84, PAINT.ink, 10);
  g.solid.tube([x, y + h * 0.4, z], [x, y + h * 0.62, z], r * 0.95, r * 0.3, PAINT.ink, 10);
  if (size > 0.24) for (let i = 0; i < 4; i++) { const a = (i + 0.5) * Math.PI / 2, c = Math.cos(a) * r * 1.03, s = Math.sin(a) * r * 1.03; g.solid.tube([x + c, y - h * 0.42, z + s], [x + c, y + h * 0.42, z + s], 0.016, 0.016, PAINT.ink, 4, { caps: false }); }
}

/** Spruce built from drooping boughs. Snow lies on the outer half of each one. */
export function pine(g: GeoBuilder, x: number, z: number, height: number, rnd: () => number, trunkTop = 0, detail = 8, base = 0) {
  const lean: P3 = [(rnd() - 0.5) * 0.05 * height, 0, (rnd() - 0.5) * 0.05 * height];
  const start = trunkTop > 0 ? trunkTop * 0.62 : height * 0.1, girth = trunkTop > 0 ? 0.38 : height * 0.026;
  const axis = (y: number): P3 => { const t = Math.pow(y / height, 2); return [x + lean[0] * t, base + y, z + lean[2] * t]; };
  g.tube(axis(-0.4), axis(height * 0.86), girth, girth * 0.2, PAINT.cedarDark, detail > 6 ? 9 : 5, { caps: false });
  const near = detail > 6, tiers = near ? Math.round(9 + height * 0.35) : 8, load = 0.35 + rnd() * 0.4;
  let spin = rnd() * 6;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), y = start + (height - start) * (1 - Math.pow(1 - t, 1.12)) * 0.93;
    const reach = (height - start) * 0.245 * Math.pow(1 - t, 0.82) + height * 0.018, n = Math.max(5, Math.round((near ? 11 : 7) * (1 - t * 0.45)));
    spin += 1.1 + rnd();
    for (let k = 0; k < n; k++) {
      const a = spin + ((k + (rnd() - 0.5) * 0.7) / n) * Math.PI * 2, len = reach * (0.76 + rnd() * 0.42), wide = Math.min(len * 0.5, (len * 3.4) / n) * (0.9 + rnd() * 0.3);
      const dx = Math.sin(a), dz = Math.cos(a), droop = len * (0.36 + rnd() * 0.22) * (1 - t * 0.55), o = axis(y + (rnd() - 0.5) * 0.05 * height * (1 - t));
      const at = (out: number, side: number, drop: number): P3 => [o[0] + dx * len * out + dz * wide * side, o[1] - droop * drop, o[2] + dz * len * out - dx * wide * side];
      // ridge line with two drooping sides, ragged at the rim
      const root = at(0.04, 0, -0.42), mid = at(0.52, 0, 0.12), tip = at(1, (rnd() - 0.5) * 0.3, 1.12);
      const l1 = at(0.4, -0.62, 0.62), l2 = at(0.74, -0.5, 1.0), r1 = at(0.4, 0.62, 0.62), r2 = at(0.74, 0.5, 1.0), notchL = at(0.66, -0.24, 0.62), notchR = at(0.66, 0.24, 0.62), belly = at(0.2, 0, 0.95);
      const up: P3 = [dx * 0.55, 0.83, dz * 0.55], out: P3 = [dx * 0.86, 0.5, dz * 0.86], left: P3 = [dx * 0.6 - dz * 0.5, 0.6, dz * 0.6 + dx * 0.5], right: P3 = [dx * 0.6 + dz * 0.5, 0.6, dz * 0.6 - dx * 0.5], under: P3 = [dx * 0.4, -0.9, dz * 0.4];
      const snowy = rnd() < load + 0.25, tone = 0.8 + rnd() * 0.4, dark = { hex: PAINT.pineDark, shade: tone * 0.75 }, green = { hex: PAINT.pine, shade: tone }, white = { hex: snowy ? PAINT.snow : '#7FA39B', shade: snowy ? 0.97 : tone };
      g.leaf([root, l1, mid], [up, left, up], [dark, green, white]);
      g.leaf([root, mid, r1], [up, up, right], [dark, white, green]);
      if (near) {
        g.leaf([l1, l2, notchL], [left, left, up], [green, green, white]); g.leaf([l1, notchL, mid], [left, up, up], [green, white, white]);
        g.leaf([r1, mid, notchR], [right, up, up], [green, white, white]); g.leaf([r1, notchR, r2], [right, up, right], [green, white, green]);
        g.leaf([notchL, tip, mid], [up, out, up], [white, green, white]); g.leaf([mid, tip, notchR], [up, out, up], [white, green, white]);
        g.leaf([belly, tip, l1], [under, under, under], [dark, dark, dark]); g.leaf([belly, r1, tip], [under, under, under], [dark, dark, dark]);
      } else {
        g.leaf([l1, tip, mid], [left, out, up], [green, green, white]); g.leaf([mid, tip, r1], [up, out, right], [white, green, green]);
      }
    }
  }
  // leader shoot
  g.tube(axis(height * 0.86), axis(height), height * 0.022, 0.004, PAINT.pine, 5, { caps: false });
}

const logWall: Builder = (g, b, rnd) => {
  const x = alongX(b), n = Math.round(b.h / 0.36), r = b.h / n / 2;
  const half = (x ? b.w : b.d) / 2 + 0.08;
  // solid core so no light leaks between round logs
  g.solid.box(b.x, b.y, b.z, x ? b.w : 0.22, b.h, x ? 0.22 : b.d, PAINT.cedarDark, { shade: 0.7 });
  for (let i = 0; i < n; i++) {
    const y = bottom(b) + r + i * r * 2;
    const from: [number, number, number] = x ? [b.x - half, y, b.z] : [b.x, y, b.z - half];
    const to: [number, number, number] = x ? [b.x + half, y, b.z] : [b.x, y, b.z + half];
    const a = r * (1.06 + rnd() * 0.16), c = r * (1.06 + rnd() * 0.16);
    g.solid.tube(from, to, a, c, PAINT.cedar, 14, { capHex: PAINT.larch, shade: 0.8 + rnd() * 0.34 });
  }
};

const plankWall: Builder = (g, b, rnd) => {
  const x = alongX(b), len = x ? b.w : b.d, n = Math.max(1, Math.round(len / 0.34));
  const base = b.zone === 'H' ? PAINT.plum : '#5B8296';
  for (let i = 0; i < n; i++) {
    const t = -len / 2 + (len * (i + 0.5)) / n, bump = i % 2 ? 0.05 : 0;
    g.solid.box(b.x + (x ? t : 0), b.y, b.z + (x ? 0 : t), x ? len / n : b.w - 0.06 + bump, b.h, x ? b.d - 0.06 + bump : len / n, base, { shade: 0.82 + rnd() * 0.3 });
  }
};

const metalWall: Builder = (g, b, rnd) => {
  const x = alongX(b), len = x ? b.w : b.d, n = Math.max(1, Math.round(len / 0.3));
  g.solid.box(b.x, b.y, b.z, x ? b.w : b.w - 0.1, b.h, x ? b.d - 0.1 : b.d, PAINT.steelDark);
  for (let i = 0; i < n; i++) {
    const t = -len / 2 + (len * (i + 0.5)) / n;
    g.solid.box(b.x + (x ? t : 0), b.y, b.z + (x ? 0 : t), x ? (len / n) * 0.62 : b.w, b.h, x ? b.d : (len / n) * 0.62, PAINT.steel, { shade: 0.9 + rnd() * 0.18 });
  }
  g.solid.box(b.x, bottom(b) + 1.1, b.z, x ? b.w : b.w + 0.03, 0.34, x ? b.d + 0.03 : b.d, PAINT.mustard);
};

const beam: Builder = (g, b) => {
  const x = alongX(b);
  g.solid.box(b.x, b.y, b.z, b.w + (x ? 0.1 : 0.08), b.h, b.d + (x ? 0.08 : 0.1), TRIM[b.zone]);
  // lit lamp over every doorway
  if (bottom(b) < 3.2) {
    for (const s of [-1, 1]) {
      const lx = b.x + (x ? 0 : s * (b.w / 2 + 0.14)), lz = b.z + (x ? s * (b.d / 2 + 0.14) : 0);
      lantern(g, lx, b.y, lz, 0.3);
    }
  }
};

const sill: Builder = (g, b) => {
  g.solid.box(b.x, b.y, b.z, b.w, b.h, b.d, b.zone === 'T' ? PAINT.cedarDark : TRIM[b.zone], { shade: 0.95 });
  g.solid.box(b.x, top(b) - 0.025, b.z, b.w + (alongX(b) ? 0.1 : 0.14), 0.08, b.d + (alongX(b) ? 0.14 : 0.1), PAINT.cream);
};

const slab: Builder = (g, b, rnd) => {
  const x = b.w < b.d, len = x ? b.d : b.w, n = Math.round(len / 0.42);
  for (let i = 0; i < n; i++) {
    const t = -len / 2 + (len * (i + 0.5)) / n;
    g.solid.box(b.x + (x ? 0 : t), b.y, b.z + (x ? t : 0), x ? b.w : (len / n) * 0.97, b.h, x ? (len / n) * 0.97 : b.d, PAINT.larch, { shade: 0.78 + rnd() * 0.26 });
  }
  g.solid.box(b.x, b.y - 0.02, b.z, b.w - 0.02, b.h - 0.06, b.d - 0.02, PAINT.larchDark, { shade: 0.6 });
};

/** Pitched roof with thick snow. The flat collision slab hides inside it; nobody can get up there. */
const roof: Builder = (g, b, rnd) => {
  if (b.id.endsWith('cap')) return;
  const ridgeX = b.w < b.d === false, half = (ridgeX ? b.d : b.w) / 2, len = (ridgeX ? b.w : b.d) / 2, rise = half * 0.62;
  const y0 = bottom(b);
  const p = (along: number, across: number, y: number): [number, number, number] => (ridgeX ? [b.x + along, y, b.z + across] : [b.x + across, y, b.z - along]);
  const under = b.zone === 'D' ? PAINT.steelDark : PAINT.cedarDark;
  const sheet = (thick: number, over: number, lift: number, hex: string, edge: string) => {
    const L = len + over, H = half + over, e = y0 + lift - over * 0.62, r = y0 + rise + lift;
    for (const s of [1, -1]) {
      const a = p(-L * s, H * s, e), c = p(L * s, H * s, e), d = p(L * s, 0, r), f = p(-L * s, 0, r);
      const lifted = (q: [number, number, number]): [number, number, number] => [q[0], q[1] + thick, q[2]];
      g.solid.quad(lifted(a), lifted(c), lifted(d), lifted(f), hex);
      g.solid.quad(c, a, f, d, under, 0.8);
      g.solid.quad(a, c, lifted(c), lifted(a), edge);
      g.solid.quad(c, d, lifted(d), lifted(c), edge);
      g.solid.quad(f, a, lifted(a), lifted(f), edge);
    }
  };
  sheet(0.16, 0, 0, TRIM[b.zone], TRIM[b.zone]);
  // one blanket over both slopes, sagging at the ridge and curling over the eaves
  const cover = (q: P3): P3 => { const across = Math.sqrt(q[2] * q[2] + 0.12), fall = across / half; return p(q[0], q[2], y0 + rise * (1 - fall) + 0.34 + q[1] + Math.min(0, 1.02 - fall) * 0.8); };
  g.solid.pillow(0, 0, 0, len * 2 + 0.2, 0.44, half * 2 + 0.24, PAINT.snow, { round: 0.3, lump: 0.16, freq: 0.75, cell: 0.5, map: cover, seed: b.x * 3 + b.z });
  // icicles where the eaves drip
  for (const s of [1, -1]) for (let t = -len + 0.3; t < len - 0.2; t += 0.16 + rnd() * 0.5) {
    const l = 0.12 + Math.pow(rnd(), 2) * 0.6, e = p(t, s * (half + 0.04), y0 + 0.1);
    g.ice.tube([e[0], e[1] - l, e[2]], e, 0.004, 0.022 + l * 0.045, PAINT.ice, 6, { caps: false });
  }
  // gable ends
  const wall = b.zone === 'T' ? PAINT.cedar : b.zone === 'H' ? PAINT.plum : b.zone === 'D' ? PAINT.steel : '#5B8296';
  for (const s of [1, -1]) {
    const inset = len - 0.75;
    g.solid.tri(p(inset * s, half * 0.88 * s, y0), p(inset * s, -half * 0.88 * s, y0), p(inset * s, 0, y0 + rise * 0.9), wall, 0.92);
    const w = p((inset + 0.03) * s, 0, y0 + rise * 0.3);
    g.glow.box(w[0], w[1], w[2], ridgeX ? 0.05 : 0.8, 0.6, ridgeX ? 0.8 : 0.05, PAINT.lamp, { shade: 0.85 });
    // window frame with a cross bar
    const bar = (across: number, up: number, wide: number, high: number) => { const o = p((inset + 0.04) * s, across, y0 + rise * 0.3 + up); g.solid.box(o[0], o[1], o[2], ridgeX ? 0.12 : wide, high, ridgeX ? wide : 0.12, PAINT.cream); };
    bar(0, 0, 0.06, 0.62); bar(0, 0, 0.84, 0.06); bar(0, 0.34, 1.0, 0.1); bar(0, -0.34, 1.06, 0.12); bar(0.44, 0, 0.1, 0.66); bar(-0.44, 0, 0.1, 0.66);
  }
  g.solid.quad(p(-len, half, y0), p(-len, -half, y0), p(len, -half, y0), p(len, half, y0), under, 0.75);
};

const rail: Builder = (g, b) => {
  const x = alongX(b), len = x ? b.w : b.d, n = Math.max(1, Math.round(len / 0.24));
  for (let i = 0; i < n; i++) {
    const t = -len / 2 + (len * (i + 0.5)) / n;
    g.solid.box(b.x + (x ? t : 0), b.y - 0.04, b.z + (x ? 0 : t), x ? (len / n) * 0.93 : 0.07, b.h - 0.08, x ? 0.07 : (len / n) * 0.93, TRIM[b.zone], { shade: i % 2 ? 0.92 : 1.08 });
  }
  g.solid.box(b.x, top(b) - 0.04, b.z, x ? b.w + 0.04 : 0.17, 0.09, x ? 0.17 : b.d + 0.04, PAINT.cream);
};

const stoneBlock: Builder = (g, b) => {
  if (b.id.startsWith('hs-rim')) return void g.solid.masonry(b.x, b.y, b.z, b.w, b.h, b.d, PAINT.stoneDark, hashString(b.id), [0.8, 0.35], { top: PAINT.snowShade });
  g.solid.masonry(b.x, b.y, b.z, b.w, b.h, b.d, b.zone === 'H' ? '#8A7C99' : PAINT.stone, hashString(b.id), [0.75, 0.4], { vary: 0.24 });
  if (b.h < 2.6 && !b.id.startsWith('mk-totem') && b.id !== 'lodge-hearth' && b.id !== 'bath-tub') snowCap(g.solid, b.x, top(b), b.z, b.w, b.d, 0.16);
  if (b.id === 'lodge-hearth') g.glow.box(b.x + b.w / 2, 0.55, b.z, 0.06, 0.6, 0.8, '#FF7A2E');
  if (b.id.startsWith('mk-totem') || b.id === 'hs-shrine') lantern(g, b.x, top(b) + 0.52, b.z, 0.62);
};

const crate: Builder = (g, b, rnd) => {
  if (b.id === 'lodge-table' || b.id === 'boat-bench' || b.id === 'cabin-bunk') {
    g.solid.box(b.x, b.y, b.z, b.w - 0.12, b.h, b.d - 0.12, PAINT.larchDark);
    g.solid.box(b.x, top(b) - 0.05, b.z, b.w, 0.1, b.d, b.id === 'cabin-bunk' ? PAINT.red : PAINT.larch);
    return;
  }
  const paint = b.zone === 'D' ? PAINT.mustard : b.zone === 'I' ? '#4D86A8' : pick([PAINT.larch, PAINT.red, PAINT.spruce], rnd());
  g.solid.box(b.x, b.y, b.z, b.w - 0.1, b.h - 0.06, b.d - 0.1, paint, { shade: 0.85 });
  const e = 0.13;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) g.solid.box(b.x + sx * (b.w / 2 - e / 2), b.y, b.z + sz * (b.d / 2 - e / 2), e, b.h, e, PAINT.larch);
  for (const y of [bottom(b) + e / 2, top(b) - e / 2]) {
    for (const s of [-1, 1]) {
      g.solid.box(b.x, y, b.z + s * (b.d / 2 - e / 2), b.w, e, e, PAINT.larch, { shade: 0.94 });
      g.solid.box(b.x + s * (b.w / 2 - e / 2), y, b.z, e, e, b.d, PAINT.larch, { shade: 0.94 });
    }
  }
  if (bottom(b) < 0.1) snowCap(g.solid, b.x, top(b), b.z, b.w - 0.1, b.d - 0.1, 0.13);
};

const logpile: Builder = (g, b, rnd) => {
  const x = alongX(b), r = Math.min(b.h, x ? b.d : b.w) / (b.id === 'hs-bench' ? 2 : 4.4), across = x ? b.d : b.w, len = (x ? b.w : b.d) / 2;
  const rows = Math.max(1, Math.floor(b.h / (r * 1.78)));
  for (let j = 0; j < rows; j++) {
    const n = Math.max(1, Math.round(across / (r * 2)) - j);
    for (let i = 0; i < n; i++) {
      const o = (i - (n - 1) / 2) * r * 2, y = r + j * r * 1.78, e = len - rnd() * 0.12;
      g.solid.tube(x ? [b.x - e, y, b.z + o] : [b.x + o, y, b.z - e], x ? [b.x + e, y, b.z + o] : [b.x + o, y, b.z + e], r * (0.94 + rnd() * 0.1), r * (0.9 + rnd() * 0.1), PAINT.cedarDark, 14, {
        capHex: PAINT.larch, shade: 0.85 + rnd() * 0.35 });
    }
  }
  if (b.id !== 'hs-bench') snowCap(g.solid, b.x, rows * r * 1.78 + r * 0.16, b.z, x ? b.w - 0.1 : Math.max(0.5, b.w * 0.55), x ? Math.max(0.5, b.d * 0.55) : b.d - 0.1, 0.16);
};

const container: Builder = (g, b, rnd) => {
  const paint = pick([PAINT.red, '#2D7F93', PAINT.mustard], rnd()), x = alongX(b), len = x ? b.w : b.d;
  g.solid.box(b.x, b.y, b.z, b.w - 0.12, b.h, b.d - 0.12, paint, { shade: 0.75 });
  const n = Math.round(len / 0.32);
  for (let i = 0; i < n; i++) {
    const t = -len / 2 + (len * (i + 0.5)) / n;
    g.solid.box(b.x + (x ? t : 0), b.y, b.z + (x ? 0 : t), x ? 0.17 : b.w, b.h - 0.24, x ? b.d : 0.17, paint);
  }
  for (const y of [bottom(b) + 0.09, top(b) - 0.09]) g.solid.box(b.x, y, b.z, b.w + 0.02, 0.18, b.d + 0.02, paint, { shade: 0.62 });
  for (const s of [-0.22, 0.22]) g.solid.box(b.x + (x ? len / 2 + 0.03 : s * b.w), b.y, b.z + (x ? s * b.d : len / 2 + 0.03), 0.06, b.h - 0.4, 0.06, PAINT.cream);
  snowCap(g.solid, b.x, top(b), b.z, b.w - 0.1, b.d - 0.1, 0.22);
};

const snowcat: Builder = (g, b) => {
  const x = alongX(b), L = x ? b.w : b.d, W = x ? b.d : b.w;
  const put = (along: number, y: number, across: number, l: number, h: number, w: number, hex: string, opt = {}) =>
    g.solid.box(b.x + (x ? along : across), y, b.z + (x ? across : along), x ? l : w, h, x ? w : l, hex, opt);
  for (const s of [-1, 1]) {
    put(0, 0.42, s * (W / 2 - 0.35), L, 0.84, 0.7, PAINT.rubber);
    for (let i = 0; i < 9; i++) put(-L / 2 + (L * (i + 0.5)) / 9, 0.86, s * (W / 2 - 0.35), 0.16, 0.06, 0.72, PAINT.steelDark);
    for (let i = 0; i < 4; i++) {
      const a = -L / 2 + (L * (i + 0.5)) / 4, o = s * (W / 2 + 0.01);
      g.solid.tube([b.x + (x ? a : o - s * 0.1), 0.4, b.z + (x ? o - s * 0.1 : a)], [b.x + (x ? a : o), 0.4, b.z + (x ? o : a)], 0.27, 0.27, PAINT.steel, 18);
    }
  }
  put(0, 0.98, 0, L * 0.94, 0.5, W * 0.66, PAINT.red);
  put(L * 0.12, 1.72, 0, L * 0.42, 1.0, W * 0.62, PAINT.red, { taper: 0.88 });
  put(L * 0.12, 1.78, 0, L * 0.435, 0.52, W * 0.55, '#2B4A5E');
  put(L * 0.12, 1.78, 0, L * 0.34, 0.52, W * 0.635, '#2B4A5E');
  put(-L * 0.3, 1.42, 0, L * 0.26, 0.44, W * 0.5, PAINT.larch);
  put(L / 2 - 0.1, 0.62, 0, 0.16, 0.9, W, PAINT.mustard);
  for (const s of [-1, 1]) g.glow.box(b.x + (x ? L * 0.34 : s * 0.55), 2.18, b.z + (x ? s * 0.55 : L * 0.34), 0.2, 0.16, 0.2, PAINT.cream);
  snowCap(g.solid, b.x + (x ? L * 0.12 : 0), 2.21, b.z + (x ? 0 : L * 0.12), x ? L * 0.38 : W * 0.56, x ? W * 0.56 : L * 0.38, 0.13);
};

const boulder: Builder = (g, b) => g.solid.rock(b.x, b.y, b.z, b.w, b.h, b.d, PAINT.rock, hashString(b.id), PAINT.snow, { rough: 0.16 });

const iceblock: Builder = (g, b) => {
  g.ice.rock(b.x, b.y, b.z, b.w * 1.02, b.h, b.d * 1.02, PAINT.ice, hashString(b.id), PAINT.snow, { wear: 11, cuts: 9, rough: 0.12 });
};

const grotto: Builder = (g, b, rnd) => {
  g.ice.pillow(b.x, b.y - (bottom(b) < 0.05 ? 0.2 : 0), b.z, b.w + 0.14, b.h + (bottom(b) < 0.05 ? 0.4 : 0), b.d + 0.14, PAINT.iceDeep, { round: 0.3, lump: 0.2, freq: 0.8, cell: 0.42 });
  if (b.id === 'grot-roof') {
    g.solid.pillow(b.x, top(b) + 0.15, b.z, b.w + 0.6, 1.1, b.d + 0.6, PAINT.snow, { round: 0.95, lump: 0.3, freq: 0.6, cell: 0.5 });
    for (let i = 0; i < 46; i++) {
      const s = i % 2 ? 1 : -1, l = 0.25 + rnd() * 0.75;
      const x = b.x + (rnd() - 0.5) * (b.w - 3.4), z = b.z + (i < 24 ? s * (b.d / 2 - 0.05) : (rnd() - 0.5) * b.d * 0.9);
      g.ice.tube([x, bottom(b) - l, z], [x, bottom(b) + 0.02, z], 0.005, 0.05 + l * 0.05, PAINT.ice, 7, { caps: false });
    }
  }
};

const stall: Builder = (g, b, rnd) => {
  const x = alongX(b), L = x ? b.w : b.d, W = x ? b.d : b.w, main = pick([PAINT.teal, PAINT.red, PAINT.mustard], rnd());
  const at = (along: number, across: number): [number, number] => [b.x + (x ? along : across), b.z + (x ? across : along)];
  const n = Math.round(L / 0.3);
  for (let i = 0; i < n; i++) {
    const [px, pz] = at(-L / 2 + (L * (i + 0.5)) / n, 0);
    g.solid.box(px, b.y - 0.04, pz, x ? (L / n) * 0.95 : W, b.h - 0.08, x ? W : (L / n) * 0.95, PAINT.larch, { shade: 0.8 + rnd() * 0.25 });
  }
  g.solid.box(b.x, top(b) - 0.05, b.z, b.w + 0.1, 0.1, b.d + 0.1, PAINT.cream);
  for (const a of [-1, 1]) for (const c of [-1, 1]) { const [px, pz] = at(a * (L / 2 - 0.08), c * (W / 2 - 0.08)); g.solid.box(px, 1.85, pz, 0.11, 1.5, 0.11, PAINT.larchDark); }
  // striped canopy, pitched towards both sides
  const strips = 8, eave = 2.5, ridge = 3.15, out = W / 2 + 0.55;
  for (let i = 0; i < strips; i++) {
    const a0 = -L / 2 - 0.25 + ((L + 0.5) * i) / strips, a1 = -L / 2 - 0.25 + ((L + 0.5) * (i + 1)) / strips, hex = i % 2 ? PAINT.cream : main;
    const q = (along: number, across: number, y: number): [number, number, number] => { const [px, pz] = at(along, across); return [px, y, pz]; };
    for (const s of [1, -1]) {
      const c = [q(a0, s * out, eave), q(a1, s * out, eave), q(a1, 0, ridge), q(a0, 0, ridge)] as const;
      const flip = (s > 0) === x;
      const face = (o: number, k: number) => { const m = c.map((v) => [v[0], v[1] + o, v[2]] as [number, number, number]); if ((o > 0) === flip) g.solid.quad(m[0], m[1], m[2], m[3], hex, k); else g.solid.quad(m[1], m[0], m[3], m[2], hex, k); };
      face(0.03, 1);
      face(-0.03, 0.7);
      const v0 = q(a0, s * out, eave), v1 = q(a1, s * out, eave), vm: [number, number, number] = [(v0[0] + v1[0]) / 2, eave - 0.3, (v0[2] + v1[2]) / 2];
      g.solid.tri(v0, vm, v1, hex); g.solid.tri(v1, vm, v0, hex);
    }
  }
  const [cx, cz] = at(0, 0);
  g.solid.pillow(cx, ridge + 0.02, cz, x ? L + 0.5 : 1.25, 0.2, x ? 1.25 : L + 0.5, PAINT.snow, { round: 0.3, lump: 0.07, freq: 1.3, map: (p) => [p[0], p[1] - Math.abs(x ? p[2] - cz : p[0] - cx) * 0.6, p[2]] });
  for (const a of [-0.3, 0.3]) { const [px, pz] = at(a * L, 0); lantern(g, px, 2.45, pz, 0.26); }
  // goods on the counter
  for (let i = 0; i < 5; i++) { const [px, pz] = at((i - 2) * 0.62, (rnd() - 0.5) * 0.4); g.solid.box(px, top(b) + 0.11, pz, 0.26, 0.22, 0.24, pick([PAINT.red, PAINT.cream, PAINT.spruce, PAINT.lamp], rnd()), { yaw: rnd() }); }
};

const boombox: Builder = (g, b) => {
  // plinth, then the box itself with its speakers facing both lanes
  g.solid.masonry(b.x, 0.16, b.z, 2, 0.32, 2, PAINT.stone, 5, [0.5, 0.32], { top: PAINT.snow });
  const y = 0.72, w = 1.96, h = 0.78, d = 0.7;
  g.solid.box(b.x, y, b.z, w, h, d, PAINT.red);
  g.solid.box(b.x, y + h / 2 + 0.02, b.z, w * 0.96, 0.05, d * 0.8, PAINT.ink);
  for (const s of [-1, 1]) {
    const f = b.z + (s * d) / 2;
    g.solid.box(b.x, y + 0.02, f, w - 0.1, h - 0.1, 0.05, PAINT.cream);
    for (const c of [-1, 1]) {
      g.solid.tube([b.x + c * 0.64, y - 0.04, f], [b.x + c * 0.64, y - 0.04, f + s * 0.07], 0.27, 0.27, PAINT.ink, 18);
      g.solid.tube([b.x + c * 0.64, y - 0.04, f + s * 0.05], [b.x + c * 0.64, y - 0.04, f + s * 0.1], 0.2, 0.1, PAINT.steel, 18);
      g.glow.tube([b.x + c * 0.64, y - 0.04, f + s * 0.09], [b.x + c * 0.64, y - 0.04, f + s * 0.12], 0.07, 0.05, PAINT.lamp, 12);
    }
    g.solid.box(b.x, y - 0.12, f + s * 0.035, 0.56, 0.3, 0.04, PAINT.ink);
    g.glow.box(b.x, y + 0.19, f + s * 0.04, 0.6, 0.12, 0.03, '#35E0C4');
  }
  g.solid.tube([b.x - 0.8, y + h / 2, b.z], [b.x - 0.8, y + h / 2 + 0.24, b.z], 0.04, 0.04, PAINT.ink, 6);
  g.solid.tube([b.x + 0.8, y + h / 2, b.z], [b.x + 0.8, y + h / 2 + 0.24, b.z], 0.04, 0.04, PAINT.ink, 6);
  g.solid.tube([b.x - 0.84, y + h / 2 + 0.24, b.z], [b.x + 0.84, y + h / 2 + 0.24, b.z], 0.05, 0.05, PAINT.ink, 8);
};

const BUILDERS: Record<SolidKind, Builder> = {
  log: logWall,
  plank: plankWall,
  metal: metalWall,
  lintel: beam,
  sill,
  slab,
  roof,
  rail,
  stone: stoneBlock,
  crate,
  logpile,
  container,
  snowcat,
  boulder,
  iceblock,
  ice: grotto,
  stall,
  boombox,
  // the map edge is drawn by surroundings.ts, which also shapes what lies beyond it
  cliff: () => {},
  bank: () => {},
  iceridge: () => {},
  spire: (g, b) => {
    const y0 = bottom(b);
    for (let i = 0; i < 9; i++) {
      const t = i / 9, w = 1.9 - t * 0.75;
      g.solid.masonry(b.x, y0 + (b.h * (i + 0.5)) / 9, b.z, w, b.h / 9, w, i === 4 || i === 8 ? PAINT.teal : PAINT.stone, 90 + i, [0.6, 0.45], { top: PAINT.snow });
    }
    for (const s of [-1, 1]) {
      g.solid.box(b.x + s * 1.1, y0 + b.h * 0.93, b.z, 0.22, 2.6, 0.22, PAINT.teal, { yaw: 0.4 });
      g.solid.box(b.x, y0 + b.h * 0.93, b.z + s * 1.1, 0.22, 2.6, 0.22, PAINT.teal, { yaw: 0.4 });
    }
  },
  crystal: (g, b) => {
    const r = b.w / 2;
    const mid = b.y - b.h * 0.12;
    g.glow.tube([b.x, bottom(b), b.z], [b.x, mid, b.z], 0.25, r, '#2BD3BC', 6, { caps: false, shade: 0.75 });
    g.glow.tube([b.x, mid, b.z], [b.x, top(b), b.z], r, 0.01, '#6FF5DF', 6, { caps: false });
  },
  sled: (g, b) => {
    for (const s of [-1, 1]) g.solid.box(b.x, 0.08, b.z + s * (b.d / 2 - 0.1), b.w, 0.12, 0.1, PAINT.red);
    g.solid.box(b.x, 0.34, b.z, b.w - 0.2, 0.36, b.d - 0.2, PAINT.larch);
    g.solid.box(b.x - 0.4, 0.8, b.z, b.w * 0.55, 0.58, b.d - 0.35, PAINT.spruce, { taper: 0.92 });
    g.solid.box(b.x + 1.0, 0.72, b.z, 0.8, 0.42, b.d - 0.5, PAINT.cream, { taper: 0.9 });
  },
  fence: (g, b) => {
    const n = Math.round(b.w / 0.22);
    for (let i = 0; i < n; i++) g.solid.box(b.x - b.w / 2 + (b.w * (i + 0.5)) / n, b.y, b.z, 0.15, b.h - (i % 3) * 0.05, 0.08, PAINT.red, { shade: 0.9 + (i % 2) * 0.2 });
    for (const y of [0.35, 0.85]) g.solid.box(b.x, y, b.z, b.w, 0.09, 0.2, PAINT.larchDark);
  },
  trunk: (g, b, rnd) => pine(g.solid, b.x, b.z, 10.5 + rnd() * 2, rnd, b.h),
  planter: (g, b, rnd) => {
    g.solid.box(b.x, 0.3, b.z, b.w, 0.6, b.d, PAINT.stoneDark, { top: PAINT.snow });
    snowCap(g.solid, b.x, 0.58, b.z, b.w - 0.12, b.d - 0.12, 0.1);
    for (const [ox, oz] of [[-0.45, -0.4], [0.5, -0.3], [0, 0.45]]) pine(g.solid, b.x + ox, b.z + oz, 1.35 + rnd() * 0.4, rnd, 0, 8, 0.5);
  },
  drums: (g, b) => {
    for (const [ox, oz, hex] of [[-0.62, -0.2, PAINT.red], [0.05, 0.22, PAINT.mustard], [0.68, -0.15, '#2D7F93']] as const) {
      g.solid.tube([b.x + ox, 0, b.z + oz], [b.x + ox, b.h, b.z + oz], 0.33, 0.33, hex, 20, { capHex: PAINT.snow });
      for (const y of [0.35, 0.72]) g.solid.tube([b.x + ox, y, b.z + oz], [b.x + ox, y + 0.05, b.z + oz], 0.35, 0.35, hex, 20, { shade: 0.8 });
    }
  },
  hull: (g, b) => {
    // small fishing boat, frozen in
    const L = b.d / 2, W = b.w / 2;
    const rib = (t: number, y: number): [number, number, number][] => { const k = 1 - Math.pow(Math.abs(t), 3) * 0.72, f = 0.62 + 0.38 * (y / 1.5); return [[b.x - W * k * f, y, b.z + L * t], [b.x + W * k * f, y, b.z + L * t]]; };
    for (let i = 0; i < 10; i++) {
      const t0 = -1 + i / 5, t1 = -1 + (i + 1) / 5;
      for (const [y0, y1, hex] of [[0, 0.55, PAINT.red], [0.55, 1.15, PAINT.cream], [1.15, 1.45, PAINT.navy]] as const) {
        const [a, c] = rib(t0, y0), [d, e] = rib(t1, y0), [f, h] = rib(t0, y1), [m, n] = rib(t1, y1);
        g.solid.quad(a, d, m, f, hex);
        g.solid.quad(e, c, h, n, hex);
      }
      const [f, h] = rib(t0, 1.35), [m, n] = rib(t1, 1.35);
      g.solid.quad(f, m, n, h, PAINT.larch);
    }
    const [s0, s1] = rib(-1, 0), [s2, s3] = rib(-1, 1.45);
    g.solid.quad(s1, s0, s2, s3, PAINT.navy);
    const [e0, e1] = rib(1, 0), [e2, e3] = rib(1, 1.45);
    g.solid.quad(e0, e1, e3, e2, PAINT.navy);
    g.solid.box(b.x, 1.75, b.z - 0.8, b.w * 0.55, 0.85, 2.4, PAINT.cream);
    g.solid.box(b.x, 1.85, b.z - 0.8, b.w * 0.57, 0.36, 2.0, '#2B4A5E');
    snowCap(g.solid, b.x, 2.17, b.z - 0.8, b.w * 0.6, 2.5, 0.2);
    g.solid.tube([b.x, 1.4, b.z + 1.2], [b.x, 5.2, b.z + 1.2], 0.08, 0.05, PAINT.larchDark, 6);
  },
  hut: (g, b, rnd) => {
    const n = 9;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const t = -b.w / 2 + (b.w * (i + 0.5)) / n, k = 0.85 + rnd() * 0.25;
      g.solid.box(b.x + t, 1.2, b.z + s * (b.d / 2 - 0.06), b.w / n, 2.4, 0.12, PAINT.red, { shade: k });
      g.solid.box(b.x + s * (b.w / 2 - 0.06), 1.2, b.z + t, 0.12, 2.4, b.w / n, PAINT.red, { shade: k });
    }
    g.solid.box(b.x, 2.45, b.z, b.w + 0.3, 0.12, b.d + 0.3, PAINT.cream);
    snowCap(g.solid, b.x, 2.5, b.z, b.w + 0.3, b.d + 0.3, 0.3);
    g.glow.box(b.x - b.w / 2, 1.5, b.z, 0.05, 0.6, 0.7, PAINT.lamp);
    g.solid.tube([b.x + 0.8, 2.6, b.z + 0.8], [b.x + 0.8, 3.6, b.z + 0.8], 0.1, 0.1, PAINT.ink, 8);
  },
};

/** painted steel and plastic: no wood grain */
const SMOOTH: ReadonlySet<SolidKind> = new Set(['metal', 'container', 'snowcat', 'drums', 'boombox']);

export function buildSolid(g: Layers, box: ArenaBox) {
  g.solid.surface = SMOOTH.has(box.kind) ? 'plain' : null;
  BUILDERS[box.kind](g, box, seeded(hashString(box.id)));
  g.solid.surface = null;
}
