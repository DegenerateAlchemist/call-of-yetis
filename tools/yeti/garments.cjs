// Ski-resort clothing for the yetis, built as skinned lofts in the rig's rest pose (metres, arms down, +z forward).
const { THREE, X } = require('./looks.cjs');
const { hand } = require('./sculpt.cjs');
const { undercoat, comb } = require('./fur.cjs');
const BONE = Object.fromEntries(X.BONES.map((b, i) => [b, i]));
const FUR = 0, FABRIC = 2, GLOSSY = 3, METAL = 4;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const P = {
  orange: 0xe8542a, ink: 0x1b1e26, cream: 0xf1e6cf, lamp: 0xffc02e, spruce: 0x12473d, navy: 0x1d2c49, red: 0xc4162e,
  sky: 0x59a9d6, plum: 0x47305f, slate: 0x55637a, tan: 0xb98a55, brown: 0x5a3a26, white: 0xf5f2ea, teal: 0x17917f, steel: 0x9aa4b2,
};

const torsoW = (y) => {
  if (y < 0.98) { const t = smooth(0.86, 0.98, y); return [[BONE.hips, 1 - t], [BONE.spine, t]]; }
  const t = clamp01((y / 0.97 - 1.08) / 0.22);
  return [[BONE.spine, 1 - t], [BONE.chest, t]];
};
const armW = (s) => (y) => { const t = smooth(1.13, 1.02, y); return [[BONE['shoulder' + s], 1 - t], [BONE['elbow' + s], t]]; };
const legW = (s) => (y) => { const t = smooth(0.53, 0.41, y); return [[BONE['hip' + s], 1 - t], [BONE['knee' + s], t]]; };
const only = (b) => () => [[BONE[b], 1]];
const neckW = (y) => (y < 1.43 ? [[BONE.chest, 1 - smooth(1.36, 1.43, y)], [BONE.neck, smooth(1.36, 1.43, y)]] : [[BONE.neck, 1 - smooth(1.43, 1.52, y)], [BONE.head, smooth(1.43, 1.52, y)]]);

class Tailor {
  constructor(step) { this.tris = []; this.step = step; }

  tri(pts, normals, cols, weights, mat) { this.tris.push({ pts, normals, cols, weights, mat }); }

  /** rings: [{y,x,z,rx,rz}] bottom to top; col(angle, v, ring) -> hex; bulge(v, angle) -> multiplier */
  loft(rings, { col, weight, mat = FABRIC, seg = 28, bulge = null, capTop = false, capBottom = false, power = 2 }) {
    const grid = rings.map((r, j) => Array.from({ length: seg }, (_, i) => {
      const a = (i / seg) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
      const b = bulge ? bulge(r.y, a) : 1;
      const k = power === 2 ? 1 : Math.pow(Math.pow(Math.abs(s), power) + Math.pow(Math.abs(c), power), -1 / power);
      return V((r.x || 0) + s * k * r.rx * b, r.y, (r.z || 0) + c * k * r.rz * b);
    }));
    const nrm = grid.map((row, j) => row.map((_, i) => {
      const du = grid[j][(i + 1) % seg].clone().sub(grid[j][(i - 1 + seg) % seg]);
      const dv = grid[Math.min(rings.length - 1, j + 1)][i].clone().sub(grid[Math.max(0, j - 1)][i]);
      const n = new THREE.Vector3().crossVectors(du, dv);
      return n.lengthSq() > 1e-12 ? n.normalize() : V(0, 1, 0);
    }));
    const wt = (p) => weight(p.y, p);
    const quad = (j, i) => {
      const i2 = (i + 1) % seg, a = ((i + 0.5) / seg) * Math.PI * 2, y = (rings[j].y + rings[j + 1].y) / 2;
      const c = lin(typeof col === 'function' ? col(a, y, j) : col);
      const A = [grid[j][i], nrm[j][i]], B = [grid[j][i2], nrm[j][i2]], C = [grid[j + 1][i2], nrm[j + 1][i2]], D = [grid[j + 1][i], nrm[j + 1][i]];
      for (const t of [[A, B, C], [A, C, D]]) this.tri(t.map((q) => q[0]), t.map((q) => q[1]), [c, c, c], t.map((q) => wt(q[0])), mat);
    };
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < seg; i++) quad(j, i);
    for (const [on, j, up] of [[capTop, rings.length - 1, 1], [capBottom, 0, -1]]) {
      if (!on) continue;
      const m = V(rings[j].x || 0, rings[j].y, rings[j].z || 0), n = V(0, up, 0);
      for (let i = 0; i < seg; i++) {
        const i2 = (i + 1) % seg, a = ((i + 0.5) / seg) * Math.PI * 2, c = lin(typeof col === 'function' ? col(a, rings[j].y, j) : col);
        const t = up > 0 ? [grid[j][i], grid[j][i2], m] : [grid[j][i2], grid[j][i], m];
        this.tri(t, [n, n, n], [c, c, c], t.map(wt), mat);
      }
    }
  }

  /** Ellipsoid with an optional Euler rotation, rigid to one bone unless a weight function is given. */
  blob(c, r, hex, bone, { rot = [0, 0, 0], mat = FABRIC, seg = 14, power = 1 } = {}) {
    const g = new THREE.SphereGeometry(1, seg, Math.max(6, seg - 4)).toNonIndexed(), p = g.attributes.position;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), col = lin(hex), weight = [[BONE[bone], 1]];
    for (let i = 0; i < p.count; i += 3) {
      const u = [0, 1, 2].map((k) => { const v = V(p.getX(i + k), p.getY(i + k), p.getZ(i + k)); if (power !== 1) { const f = (t) => Math.sign(t) * Math.pow(Math.abs(t), power); v.set(f(v.x), f(v.y), f(v.z)); } return v; });
      const pts = u.map((v) => v.clone().multiply(V(...r)).applyQuaternion(q).add(V(...c)));
      if (new THREE.Vector3().crossVectors(pts[1].clone().sub(pts[0]), pts[2].clone().sub(pts[0])).lengthSq() < 1e-14) continue;
      this.tri(pts, u.map((v) => v.clone().divide(V(...r)).normalize().applyQuaternion(q)), [col, col, col], [weight, weight, weight], mat);
    }
  }

  torus(c, R, r, hex, bone, { rot = [Math.PI / 2, 0, 0], sx = 1, sz = 1, mat = FABRIC, tufts = 0, half = false } = {}) {
    const g = new THREE.TorusGeometry(R, r, 8, 28).toNonIndexed(), p = g.attributes.position, n = g.attributes.normal, e = new THREE.Euler(...rot);
    const weight = [[BONE[bone], 1]];
    for (let i = 0; i < p.count; i += 3) {
      const cl = lin(hex);
      if (tufts) cl.multiplyScalar(0.82 + 0.3 * Math.abs(Math.sin(i * 12.9898)));
      const f = (at, k) => V(at.getX(i + k), at.getY(i + k), at.getZ(i + k)).applyEuler(e);
      if (half && f(p, 0).y < -0.02) continue;
      // displaced by position, so shared corners move together and the surface stays closed
      this.tri([0, 1, 2].map((k) => { const v = f(p, k); if (tufts) v.addScaledVector(f(n, k), r * 0.32 * Math.sin(v.x * 170) * Math.sin(v.z * 190 + v.y * 120)); return v.set(v.x * sx, v.y, v.z * sz).add(V(...c)); }), [0, 1, 2].map((k) => f(n, k)), [cl, cl, cl], [weight, weight, weight], mat);
      if (tufts && r > 0.05) this.tris[this.tris.length - 1].furry = true;
    }
  }
}

const TORSO = [[0.88, 0.205, 0.165], [0.95, 0.212, 0.175], [1.05, 0.215, 0.18], [1.15, 0.222, 0.185], [1.25, 0.232, 0.185], [1.32, 0.228, 0.172], [1.375, 0.185, 0.15], [1.42, 0.135, 0.13]];
const profile = (table, y) => {
  for (let i = 1; i < table.length; i++) if (y <= table[i][0]) { const [a, b] = [table[i - 1], table[i]], t = clamp01((y - a[0]) / (b[0] - a[0])); return a.map((v, k) => mix(v, b[k], t)); }
  return table[table.length - 1];
};
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n));
const quilt = (from, step, depth) => (y) => 1 - depth + depth * Math.pow(Math.abs(Math.sin(((y - from) / step) * Math.PI)), 0.5);

function torso(t, y0, y1, grow, col, extra = {}) {
  t.loft(range(y0, y1, extra.rows || 30).map((y) => { const [, rx, rz] = profile(TORSO, y); return { y, rx: rx * grow, rz: rz * grow }; }), { col, weight: torsoW, power: 2.3, ...extra });
}
function sleeves(t, col, { r = 0.074, y0 = 0.835, step = 0.075, depth = 0.1, cuff = null } = {}) {
  for (const s of ['L', 'R']) {
    const sg = s === 'L' ? 1 : -1;
    const x = (y) => sg * (y > 1.077 ? mix(0.2508, 0.200, (y - 1.077) / 0.28) : mix(0.2748, 0.2508, (y - 0.805) / 0.272));
    const rad = (y) => (y > 1.30 ? mix(r * 1.14, r * 0.62, smooth(1.33, 1.425, y)) : mix(r * 0.82, r * 1.14, smooth(0.83, 1.25, y)));
    t.loft(range(y0, 1.425, 30).map((y) => ({ y, x: x(y), z: 0, rx: rad(y), rz: rad(y) * 1.05 })), { col, weight: armW(s), seg: 18, bulge: quilt(y0, step, depth), capTop: true, capBottom: true });
    if (cuff) t.loft([0.815, 0.822, 0.85, 0.862].map((y, i) => ({ y, x: x(y), rx: [0.05, 0.063, 0.063, 0.055][i], rz: [0.05, 0.063, 0.063, 0.055][i] })), { col: cuff, weight: only('elbow' + s), seg: 16, capBottom: true });
  }
}
function trousers(t, col, { top = 0.985, belt = null } = {}) {
  t.loft(range(0.76, top, 8).map((y) => { const k = smooth(0.76, 0.86, y); return { y, rx: mix(0.165, 0.2, k), rz: mix(0.115, 0.158, k) }; }), { col, weight: (y) => [[BONE.hips, 1]], power: 2.4, capBottom: true });
  if (belt) t.loft([top - 0.05, top - 0.045, top - 0.01, top - 0.005].map((y, i) => ({ y, rx: i % 3 ? 0.212 : 0.2, rz: i % 3 ? 0.17 : 0.158 })), { col: belt, weight: only('hips') });
  // below the boot trim the leg is slimmer than the boot and turns with the foot, so none of it can come through
  const tuck = (y) => smooth(0.2, 0.25, y);
  for (const s of ['L', 'R']) {
    const sg = s === 'L' ? 1 : -1;
    t.loft([0.17, 0.2, 0.212, 0.225, 0.25, ...range(0.285, 0.86, 15)].map((y) => ({ y, x: sg * mix(0.1, mix(0.098, 0.09, (y - 0.1) / 0.72), tuck(y)), z: 0.004 * tuck(y), rx: mix(0.05, mix(0.077, 0.098, smooth(0.2, 0.8, y)), tuck(y)), rz: mix(0.053, mix(0.082, 0.112, smooth(0.2, 0.8, y)), tuck(y)) })), {
      col, seg: 18, bulge: (y, a) => 1 + 0.03 * Math.sin(y * 60 + Math.sin(a) * 2) * (y < 0.27 ? 0 : y < 0.55 ? 1 : 0.3), capTop: true,
      weight: (y) => (y < 0.36 ? [[BONE['knee' + s], smooth(0.23, 0.34, y)], [BONE['ankle' + s], 1 - smooth(0.23, 0.34, y)]] : legW(s)(y)) });
  }
}
function boots(t, col, sole, trim) {
  for (const s of ['L', 'R']) {
    const x = (s === 'L' ? 1 : -1) * 0.1;
    const row = (y, rx, rz, z) => ({ y, x, z, rx, rz });
    t.loft([row(0, 0.064, 0.142, 0.036), row(0.012, 0.068, 0.148, 0.036), row(0.038, 0.068, 0.148, 0.036)], { col: sole, weight: only('ankle' + s), seg: 20, capBottom: true, power: 2.5 });
    t.loft([row(0.036, 0.062, 0.14, 0.036), row(0.075, 0.061, 0.125, 0.028), row(0.105, 0.06, 0.09, 0.008), row(0.14, 0.064, 0.074, 0), row(0.21, 0.072, 0.077, 0), row(0.215, 0.05, 0.055, 0)], { col, weight: only('ankle' + s), seg: 20, power: 2.4 });
    t.torus([x, 0.212, 0], 0.072, 0.019, trim, 'ankle' + s, { tufts: 0.05, mat: FUR });
    for (const y of [0.1, 0.13]) t.blob([x, y, 0.082 - (y - 0.1) * 0.6], [0.04, 0.008, 0.012], sole, 'ankle' + s, { seg: 10 });
  }
}
/** Sculpted ski glove (or bare paw) for each hand; see sculpt.cjs. `step` is the sculpting resolution in metres. */
function gloves(t, col, cuff, { pad = P.ink, palm = P.ink, bare = false } = {}) {
  const paint = { glove: col, cuff, pad, grip: palm, skin: col, nail: 0x24405f };
  for (const s of ['L', 'R']) {
    const m = hand(s === 'R' ? 'grip' : 'fore', bare, t.step), flip = s === 'R' ? 1 : -1;
    const w = [0.2748 * -flip, 0.8051, 0.0097], weight = [[BONE['wrist' + s], 1]];
    m.tris.forEach((f) => {
      const order = flip > 0 ? f : [f[0], f[2], f[1]];
      t.tri(order.map((k) => V(w[0] + flip * m.verts[k][0], w[1] + m.verts[k][1], w[2] + m.verts[k][2])), order.map((k) => V(flip * m.normals[k][0], m.normals[k][1], m.normals[k][2])), order.map((k) => lin(paint[m.zones[k]])), [weight, weight, weight], bare ? 1 : FABRIC);
    });
    if (bare) t.blob([w[0], w[1] + 0.018, w[2]], [0.043, 0.03, 0.044], cuff, 'wrist' + s, { seg: 18, mat: FUR });
  }
}

/** Soft fur: thousands of small locks that borrow the arm's own normals, so light rolls over them instead of catching every spike. */
function furArms(t, root, tip) {
  for (const s of ['L', 'R']) {
    const sg = s === 'L' ? 1 : -1, weigh = armW(s);
    const x = (y) => sg * (y > 1.077 ? mix(0.2508, 0.2068, (y - 1.077) / 0.28) : mix(0.2748, 0.2508, (y - 0.805) / 0.272));
    const rad = (y) => mix(0.039, 0.064, smooth(0.82, 1.1, y));
    t.loft(range(0.822, 1.36, 20).map((y) => ({ y, x: x(y), rx: rad(y), rz: rad(y) * 1.04 })), { col: root, weight: weigh, seg: 22, mat: FUR, capTop: true, capBottom: true });
    const rows = 36, cols = 30, a0 = lin(root), a1 = lin(tip);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const j = (n) => { const v = Math.sin((r * 131 + c * 17 + n * 7.7) * 12.9898) * 43758.5453; return v - Math.floor(v); };
      const y = 0.838 + (r / rows) * 0.45 + (j(1) - 0.5) * 0.02, a = ((c + (r % 2) * 0.5 + (j(2) - 0.5) * 0.7) / cols) * Math.PI * 2, R = rad(y);
      const out = V(Math.sin(a), 0, Math.cos(a)), side = V(Math.cos(a), 0, -Math.sin(a)), len = 0.036 + j(3) * 0.036, w = 0.0052 + j(4) * 0.0036;
      const at = V(x(y), y, 0).addScaledVector(out, R - 0.004);
      const mid = at.clone().addScaledVector(out, 0.008 + j(5) * 0.007).add(V(0, -len * 0.5, 0)), end = at.clone().addScaledVector(out, 0.002 + j(6) * 0.014).addScaledVector(side, (j(7) - 0.5) * 0.026).add(V(0, -len, 0));
      const l = at.clone().addScaledVector(side, -w), q = at.clone().addScaledVector(side, w), ml = mid.clone().addScaledVector(side, -w * 0.72), mr = mid.clone().addScaledVector(side, w * 0.72);
      const nl = out.clone().addScaledVector(side, -0.35).normalize(), nr = out.clone().addScaledVector(side, 0.35).normalize(), cm = a0.clone().lerp(a1, 0.65 + j(8) * 0.35), wt = (p) => weigh(p.y);
      for (const [p, n, k] of [[[l, ml, mr], [nl, nl, nr], [a0, cm, cm]], [[l, mr, q], [nl, nr, nr], [a0, cm, a0]], [[ml, end, mr], [nl, out, nr], [cm, a1, cm]]]) t.tri(p, n, k, p.map(wt), FUR);
    }
  }
}

/** Fur between collar and chin, so a head thrown back never shows what is behind it. */
function throat(t, fur) {
  const from = t.tris.length;
  t.loft(range(1.33, 1.55, 11).map((y) => ({ y, z: mix(0.0, 0.022, smooth(1.36, 1.5, y)), rx: 0.112, rz: 0.108 })), { col: fur, weight: neckW, seg: 24, mat: FUR, capTop: true });
  for (let i = from; i < t.tris.length; i++) t.tris[i].furry = true;
}
function scarf(t, a, b) {
  t.torus([0, 1.405, 0.0], 0.125, 0.042, a, 'chest', { sx: 1.1, tufts: 0.02 });
  t.torus([0, 1.372, 0.004], 0.142, 0.034, b, 'chest', { sx: 1.1, tufts: 0.02 });
  t.loft(range(1.10, 1.36, 10).map((y) => ({ y, x: 0.075, z: mix(0.196, 0.165, smooth(1.2, 1.36, y)), rx: 0.042, rz: 0.014 })), { col: (_a, y) => (Math.floor(y / 0.035) % 2 ? a : b), weight: only('chest'), seg: 12, power: 3, capBottom: true });
}
const HEAD = { y: 1.60, rx: 0.172, rz: 0.168 };
function goggles(t, { y, strap, frame, lens, tilt = 0, out = 0 }) {
  const fit = 0.172 - Math.max(0, y - 1.66) * 0.34;
  t.loft([y - 0.02, y - 0.016, y + 0.016, y + 0.02].map((v, i) => ({ y: v, z: -0.004, rx: fit + (i % 3 ? 0.012 : 0), rz: fit + (i % 3 ? 0.012 : 0) })), { col: strap, weight: only('head') });
  const visor = (r, h, d, hex, mat) => {
    const N = 16, g = [];
    for (let j = 0; j <= 6; j++) for (let i = 0; i <= N; i++) {
      const u = (i / N) * 2 - 1, v = (j / 6) * 2 - 1, a = u * 0.72, edge = Math.max(Math.abs(u), Math.abs(v)) > 0.99 ? 0 : 1;
      const notch = v < 0 ? 1 - 0.34 * Math.exp(-u * u * 40) : 1;
      g.push(V(Math.sin(a) * r, y + v * h * notch * (1 - 0.16 * u * u * u * u) , Math.cos(a) * r - 0.012 + d * edge - v * tilt));
    }
    const c = lin(hex), w = [[BONE.head, 1]];
    for (let j = 0; j < 6; j++) for (let i = 0; i < N; i++) {
      const q = [j * (N + 1) + i, j * (N + 1) + i + 1, (j + 1) * (N + 1) + i + 1, (j + 1) * (N + 1) + i];
      for (const f of [[0, 1, 2], [0, 2, 3]]) { const pts = f.map((k) => g[q[k]]); t.tri(pts, pts.map((v) => V(v.x, (v.y - y) * 1.5, v.z).normalize()), [c, c, c], [w, w, w], mat); }
    }
  };
  visor(fit + 0.024 + out, 0.062, 0.012, frame, FABRIC);
  visor(fit + 0.033 + out, 0.046, 0.012, lens, GLOSSY);
}
function dome(t, col, { y0 = 1.665, top = 1.845, grow = 1, brim = null, brimR = 0.026 } = {}) {
  t.loft(range(0, 1, 9).map((k) => { const a = (k * Math.PI) / 2.08; return { y: y0 + (top - y0) * Math.sin(a), z: -0.006, rx: 0.18 * grow * Math.cos(a * 0.97), rz: 0.178 * grow * Math.cos(a * 0.97) }; }), { col, weight: only('head'), capTop: true });
  if (brim !== null) t.torus([0, y0 + 0.008, -0.006], 0.176 * grow, brimR, brim, 'head', { tufts: 0.012 });
}

const stripes = (step, ...cols) => (_a, y) => cols[Math.floor(y / step) % cols.length];
const front = (a, half) => Math.cos(a) > 0 && Math.abs(Math.sin(a)) < half;
const PADS = { backpack(t, body, roll) {
  t.loft(range(1.0, 1.33, 10).map((y) => { const e = 1 - 0.12 * Math.pow(Math.abs((y - 1.165) / 0.165), 4); return { y, z: -0.235, rx: 0.135 * e, rz: 0.075 * e }; }), { col: body, weight: only('chest'), power: 4, capTop: true, capBottom: true });
  t.blob([0, 1.365, -0.225], [0.17, 0.045, 0.045], roll, 'chest', { power: 0.8 });
} };

const WARDROBE = {
  // Lofi: fur, bare feet and paws that can actually hold something
  none(t) {
    gloves(t, 0x5c8dc4, 0xf1f5fa, { bare: true });
    if (t.closeUp) furArms(t, 0xd3dce8, 0xf8fbff);
  },
  // Flurry: quilted signal-orange vest over his own white fur, amber goggles pushed up, striped scarf
  vest(t) {
    trousers(t, P.navy, { belt: P.ink });
    boots(t, P.cream, P.ink, P.white);
    torso(t, 0.915, 1.405, 1.1, (a, y) => (front(a, 0.08) ? P.ink : y > 1.26 ? P.lamp : P.orange), { bulge: quilt(0.915, 0.07, 0.075), capTop: true });
    scarf(t, P.teal, P.cream);
    goggles(t, { y: 1.757, strap: P.ink, frame: P.ink, lens: 0xff9a1f, tilt: 0.055, out: 0.02 });
    gloves(t, P.orange, P.cream, { pad: P.lamp });
    if (t.closeUp) furArms(t, 0xd3dce8, 0xf8fbff);
  },
  // Biscuit: lift mechanic, mustard dungarees over a checked shirt, bobble hat, tool roll
  mechanic(t) {
    trousers(t, 0xd99a1c, {});
    boots(t, P.brown, P.ink, P.tan);
    torso(t, 0.92, 1.4, 1.04, (a, y) => { const bib = Math.abs(Math.sin(a)) < 0.62 && y < 1.27; const strap = Math.abs(Math.abs(Math.sin(a)) - 0.45) < 0.12; if (bib || (strap && y >= 1.27) || y < 1.02) return 0xd99a1c; return (Math.floor(y / 0.045) + Math.floor((a * 14) / Math.PI)) % 2 ? P.red : P.ink; }, { capTop: true, seg: 40 });
    sleeves(t, (a, y) => ((Math.floor(y / 0.045) + Math.floor((a * 5) / Math.PI)) % 2 ? P.red : P.ink), { r: 0.066, depth: 0.02, cuff: P.ink });
    dome(t, stripes(0.045, P.cream, P.red), { brim: P.cream });
    t.blob([0, 1.875, -0.01], [0.05, 0.05, 0.05], P.cream, 'head', { mat: FUR });
    PADS.backpack(t, P.brown, P.steel);
    gloves(t, P.brown, P.tan, { pad: P.tan, palm: P.tan });
  },
  // Mogul: long cream expedition parka, big fur hood, mirrored goggles down
  parka(t) {
    trousers(t, P.ink, {});
    boots(t, P.red, P.white, P.cream);
    torso(t, 0.79, 1.405, 1.14, (a, y) => (front(a, 0.07) ? P.red : y < 0.83 ? P.red : P.cream), { bulge: (y) => (y < 0.95 ? 1.05 - (0.95 - y) * 0.1 : quilt(0.95, 0.11, 0.03)(y)), weight: (y) => (y < 0.9 ? [[BONE.hips, 1]] : torsoW(y)), capTop: true });
    sleeves(t, (_a, y) => (y > 1.2 && y < 1.235 ? P.red : P.cream), { r: 0.08, step: 0.12, depth: 0.05, cuff: P.red });
    t.torus([0, 1.432, -0.092], 0.19, 0.056, P.brown, 'chest', { rot: [Math.PI / 2 - 0.56, 0, 0], tufts: 0.05, mat: FUR });
    goggles(t, { y: 1.655, strap: P.red, frame: P.white, lens: 0x2fb7ff, tilt: 0 });
    gloves(t, P.red, P.cream, { pad: P.cream });
  },
  // Gondola: chunky striped jumper and a trapper hat with ear flaps
  trapper(t) {
    trousers(t, P.spruce, { belt: P.brown });
    boots(t, P.tan, P.ink, P.brown);
    torso(t, 0.9, 1.41, 1.05, stripes(0.062, P.cream, P.spruce), { bulge: (y, a) => 1 + 0.012 * Math.sin(a * 26), seg: 52, capTop: true });
    sleeves(t, stripes(0.062, P.cream, P.spruce), { r: 0.071, depth: 0.03, cuff: P.spruce });
    t.torus([0, 1.41, 0], 0.13, 0.036, P.spruce, 'chest', { sx: 1.08 });
    dome(t, P.brown, { grow: 1.06, top: 1.85, brim: null });
    t.blob([0, 1.735, 0.166], [0.13, 0.062, 0.035], P.cream, 'head', { mat: FUR, power: 0.8 });
    for (const s of [1, -1]) { t.blob([s * 0.196, 1.585, 0.0], [0.034, 0.12, 0.07], P.brown, 'head', { power: 0.8 }); t.blob([s * 0.212, 1.575, 0.004], [0.03, 0.1, 0.055], P.cream, 'head', { mat: FUR, power: 0.8 }); }
    gloves(t, P.spruce, P.cream, { pad: P.cream, palm: P.brown });
  },
  // Slush: slate storm poncho with a wide hem, balaclava collar, bedroll
  poncho(t) {
    trousers(t, P.ink, {});
    boots(t, P.slate, P.ink, P.steel);
    torso(t, 0.9, 1.3, 1.0, P.ink);
    sleeves(t, P.ink, { r: 0.066, depth: 0.05, cuff: P.slate });
    const hem = [[1.03, 0.33, 0.25], [1.1, 0.325, 0.24], [1.22, 0.305, 0.215], [1.33, 0.255, 0.185], [1.4, 0.17, 0.15], [1.44, 0.135, 0.135]];
    t.loft(range(1.03, 1.44, 18).map((y) => { const [, rx, rz] = profile(hem, y); return { y, rx, rz }; }), {
      col: (_a, y) => (y < 1.055 ? P.lamp : y > 1.17 && y < 1.2 ? P.lamp : P.slate), seg: 36, power: 2.2, bulge: (y, a) => 1 + 0.035 * Math.sin(a * 9) * (1 - smooth(1.03, 1.38, y)),
      weight: (y, p) => { const side = smooth(0.17, 0.33, Math.abs(p.x)) * 0.35; return [[BONE.chest, 1 - side], [BONE[p.x > 0 ? 'shoulderL' : 'shoulderR'], side]]; } });
    t.torus([0, 1.45, -0.02], 0.15, 0.05, P.slate, 'chest', { rot: [Math.PI / 2 - 0.25, 0, 0] });
    t.blob([0, 1.2, -0.27], [0.21, 0.06, 0.06], P.tan, 'chest', { power: 0.8 });
    dome(t, P.lamp, { y0: 1.68, top: 1.85, brim: P.slate, brimR: 0.03 });
    gloves(t, P.lamp, P.slate, { pad: P.slate });
  },
  // Puck: padded goalie, huge shoulders, painted helmet
  hockey(t) {
    trousers(t, P.ink, {});
    boots(t, P.white, P.steel, P.lamp);
    torso(t, 0.87, 1.4, 1.13, (_a, y) => (y < 0.93 ? P.lamp : y > 1.07 && y < 1.13 ? P.white : y > 1.13 && y < 1.17 ? P.lamp : P.ink), { rows: 40, capTop: true });
    sleeves(t, (_a, y) => (y > 1.0 && y < 1.05 ? P.white : y >= 1.05 && y < 1.08 ? P.lamp : P.ink), { r: 0.085, depth: 0.0, cuff: P.lamp });
    for (const s of [1, -1]) t.blob([s * 0.215, 1.375, 0], [0.105, 0.07, 0.1], P.ink, s > 0 ? 'shoulderL' : 'shoulderR', { power: 0.8 });
    dome(t, (a) => (Math.abs(Math.sin(a)) < 0.2 ? P.white : P.lamp), { y0: 1.655, top: 1.855, grow: 1.08 });
    t.torus([0, 1.66, -0.006], 0.19, 0.013, P.ink, 'head');
    for (const s of [1, -1]) t.blob([s * 0.188, 1.61, -0.01], [0.022, 0.06, 0.05], P.ink, 'head', { power: 0.7 });
    gloves(t, P.white, P.lamp, { pad: P.lamp });
  },
  // Drift: snowboarder, two-tone anorak, big headphones, visor goggles
  boarder(t) {
    trousers(t, P.slate, { belt: P.ink });
    boots(t, P.ink, P.lamp, P.slate);
    torso(t, 0.86, 1.405, 1.1, (a, y) => { const d = y + Math.sin(a) * 0.12; return d > 1.2 ? P.red : d > 1.165 ? P.white : P.sky; }, { rows: 36, seg: 40, bulge: (y) => 1 + 0.015 * Math.sin(y * 40), capTop: true, weight: (y) => (y < 0.9 ? [[BONE.hips, 1]] : torsoW(y)) });
    sleeves(t, (_a, y) => (y > 1.17 ? P.red : y > 1.14 ? P.white : P.sky), { r: 0.077, depth: 0.03, cuff: P.ink });
    t.torus([0, 1.42, -0.01], 0.145, 0.045, P.red, 'chest', { sx: 1.05 });
    t.torus([0, 1.64, -0.01], 0.205, 0.017, P.ink, 'head', { rot: [0, 0, 0], half: true });
    for (const s of [1, -1]) { t.blob([s * 0.205, 1.6, 0], [0.034, 0.062, 0.062], P.ink, 'head', { power: 0.75 }); t.blob([s * 0.236, 1.6, 0], [0.008, 0.036, 0.036], P.lamp, 'head'); }
    goggles(t, { y: 1.655, strap: P.ink, frame: P.ink, lens: 0xff4fa0, tilt: 0 });
    gloves(t, P.ink, P.red, { pad: P.red, palm: P.slate });
  },
};

/** Body parts hidden by clothing are removed, so fur never pokes through and nothing is drawn twice. */
const COVERED = {
  always: (b, y) => b.startsWith('wrist') || b.startsWith('ankle') || b.startsWith('knee') || (b.startsWith('hip') && y < 0.93),
  torso: (b, y) => (b === 'spine' || b === 'chest') && y < 1.36,
  arms: (b, y) => b.startsWith('shoulder') || b.startsWith('elbow'),
};

function dress(rig, wear, { step = 0.0105, closeUp = false, fur = 0xffffff } = {}) {
  const g = rig.mesh.geometry, at = g.attributes, bare = wear === 'vest';
  const matOf = new Uint8Array(at.position.count);
  for (const gr of g.groups) matOf.fill(gr.materialIndex, gr.start, gr.start + gr.count);
  const out = { p: [], n: [], c: [], si: [], sw: [], mats: [] };
  const furOnly = []; // source triangles that are fur, by index
  for (let i = 0; i < at.position.count; i += 3) if (matOf[i] === FUR) furOnly.push(i / 3);
  const keep = new Set(undercoat(at.position.array, at.skinIndex.array, furOnly)), under = [];
  const hatless = ['vest', 'parka', 'boarder', 'none'].includes(wear);
  for (let i = 0; i < at.position.count; i += 3) {
    const b = X.BONES[at.skinIndex.getX(i)], y = (at.position.getY(i) + at.position.getY(i + 1) + at.position.getY(i + 2)) / 3;
    const naked = wear === 'none';
    if (matOf[i] === FUR && !keep.has(i / 3)) continue;
    // close up, bare arms are replaced by furArms
    if (closeUp && COVERED.arms(b, y)) continue;
    if (naked ? b.startsWith('wrist') : COVERED.always(b, y) || COVERED.torso(b, y) || (!bare && COVERED.arms(b, y))) continue;
    // hats replace the tuft of hair on top, horns stay
    if (b === 'head' && !hatless && y > 1.72 && Math.abs(at.position.getX(i)) < 0.085) continue;
    for (let k = i; k < i + 3; k++) {
      out.p.push(at.position.getX(k), at.position.getY(k), at.position.getZ(k)); out.n.push(at.normal.getX(k), at.normal.getY(k), at.normal.getZ(k));
      out.c.push(at.color.getX(k), at.color.getY(k), at.color.getZ(k));
      out.si.push(at.skinIndex.getX(k), at.skinIndex.getY(k), 0, 0); out.sw.push(at.skinWeight.getX(k), at.skinWeight.getY(k), 0, 0);
    }
    if (matOf[i] === FUR) {
      under.push(out.mats.length);
      const lum = out.c.slice(-9).reduce((a, v) => a + v, 0) / 9;
      if (lum > 0.73) for (let k = 1; k < 10; k++) out.c[out.c.length - k] *= 0.8;
    }
    out.mats.push(matOf[i]);
  }
  const t = new Tailor(step);
  t.closeUp = closeUp;
  WARDROBE[wear](t);
  if (!closeUp) throat(t, fur);
  for (const tr of t.tris) {
    if (tr.furry) under.push(out.mats.length);
    for (let k = 0; k < 3; k++) {
      const w = tr.weights[k].filter((e) => e[1] > 0.001), sum = w.reduce((a, e) => a + e[1], 0);
      out.p.push(...tr.pts[k].toArray()); out.n.push(...tr.normals[k].toArray()); out.c.push(tr.cols[k].r, tr.cols[k].g, tr.cols[k].b);
      out.si.push(w[0][0], w[1] ? w[1][0] : 0, 0, 0); out.sw.push(w[0][1] / sum, w[1] ? w[1][1] / sum : 0, 0, 0);
    }
    out.mats.push(tr.mat);
  }
  const locksFrom = out.mats.length;
  if (!closeUp) comb(out, under, { naked: wear === 'none' });
  const ng = new THREE.BufferGeometry(), attr = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n);
  ng.setAttribute('position', attr(out.p, 3)); ng.setAttribute('normal', attr(out.n, 3)); ng.setAttribute('color', attr(out.c, 3));
  ng.setAttribute('skinIndex', attr(out.si, 4)); ng.setAttribute('skinWeight', attr(out.sw, 4));
  for (let i = 0; i < out.mats.length; ) { let j = i; while (j < out.mats.length && out.mats[j] === out.mats[i]) j++; ng.addGroup(i * 3, (j - i) * 3, out.mats[i]); i = j; }
  ng.userData.locksFrom = locksFrom;
  rig.mesh.geometry = ng;
  return rig;
}
module.exports = { dress };
