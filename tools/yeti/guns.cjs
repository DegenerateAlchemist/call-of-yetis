// The two weapons, built from rounded lofts. Gun frame: origin in the grip, +z barrel, +y up, metres.
const { THREE } = require('./looks.cjs');
const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const C = { shell: 0x3a4660, dark: 0x232a38, black: 0x171b24, steel: 0x8a96a8, orange: 0xe8542a, lamp: 0xffc02e, cream: 0xf1e6cf, wood: 0x9c5a30, glass: 0x2ec6dc };
const FRAME = { ar: { fore: [0, 0.082, 0.33], muzzle: [0, 0.12, 0.7] }, sniper: { fore: [0, 0.03, 0.3], muzzle: [0, 0.09, 0.9] } };

class Smith {
  constructor() { this.parts = { matte: [], metal: [], glass: [] }; }
  tri(layer, p, n, hex) { const c = lin(hex); this.parts[layer].push({ p, n, c }); }

  /** Loft through cross-sections. Each: {at:[x,y,z], w, h, p} where p is squareness (2 round, 6 boxy); axis is the loft direction. */
  loft(sections, hex, { layer = 'matte', seg = 28, axis = 'z', caps = true, crease = false } = {}) {
    const ring = (s) => Array.from({ length: seg }, (_, i) => {
      const a = (i / seg) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a), k = Math.pow(Math.pow(Math.abs(c), s.p || 2) + Math.pow(Math.abs(d), s.p || 2), -1 / (s.p || 2));
      const u = c * k * s.w / 2, v = d * k * s.h / 2;
      return axis === 'z' ? V(s.at[0] + u, s.at[1] + v, s.at[2]) : axis === 'y' ? V(s.at[0] + u, s.at[1], s.at[2] - v) : V(s.at[0], s.at[1] + v, s.at[2] - u);
    });
    const g = sections.map(ring), up = sections.length;
    const N = g.map((r, j) => r.map((_, i) => {
      const du = g[j][(i + 1) % seg].clone().sub(g[j][(i + seg - 1) % seg]), dv = g[Math.min(up - 1, j + 1)][i].clone().sub(g[Math.max(0, j - 1)][i]);
      const n = du.cross(dv); return n.lengthSq() > 1e-16 ? n.normalize() : V(0, 1, 0);
    }));
    const color = (j, i) => (typeof hex === 'function' ? hex(j, ((i + 0.5) / seg) * Math.PI * 2, sections[j]) : hex);
    for (let j = 0; j < up - 1; j++) for (let i = 0; i < seg; i++) {
      const k = (i + 1) % seg, q = [[j, i], [j, k], [j + 1, k], [j + 1, i]], h = color(j, i);
      for (const f of [[0, 1, 2], [0, 2, 3]]) this.tri(layer, f.map((x) => g[q[x][0]][q[x][1]]), f.map((x) => N[q[x][0]][q[x][1]]), h);
    }
    if (caps) for (const [j, s] of [[0, -1], [up - 1, 1]]) {
      const m = V(...sections[j].at), n = axis === 'z' ? V(0, 0, s) : axis === 'y' ? V(0, s, 0) : V(s, 0, 0);
      for (let i = 0; i < seg; i++) { const a = g[j][i], b = g[j][(i + 1) % seg]; this.tri(layer, s > 0 ? [a, b, m] : [b, a, m], [n, n, n], color(Math.min(j, up - 2), i)); }
    }
    return this;
  }
  /** rounded bar along z with softened ends */
  bar(x, y, z0, z1, w, h, hex, { p = 4, bevel = 0.006, ...o } = {}) {
    const b = Math.min(bevel, w * 0.4, h * 0.4);
    return this.loft([[z0, 2], [z0 + b * 0.3, 0.8], [z0 + b, 0], [z1 - b, 0], [z1 - b * 0.3, 0.8], [z1, 2]].map(([z, k]) => ({ at: [x, y, z], w: w - b * k, h: h - b * k, p })), hex, o);
  }
  rod(x, y, z0, z1, r, hex, o = {}) { return this.bar(x, y, z0, z1, r * 2, r * 2, hex, { p: 2, bevel: 0.003, layer: 'metal', ...o }); }
  /** tube along a smooth path */
  wire(points, r, hex, layer = 'metal', closed = false) {
    const path = new THREE.CatmullRomCurve3(points.map((p) => V(...p)), closed), g = new THREE.TubeGeometry(path, points.length * 7, r, 8, closed).toNonIndexed(), P = g.attributes.position, N = g.attributes.normal;
    for (let i = 0; i < P.count; i += 3) this.tri(layer, [0, 1, 2].map((k) => V().fromBufferAttribute ? new THREE.Vector3().fromBufferAttribute(P, i + k) : 0), [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(N, i + k)), hex);
    return this;
  }
  ball(c, r, hex, layer = 'metal') {
    const g = new THREE.SphereGeometry(1, 16, 12).toNonIndexed(), P = g.attributes.position;
    for (let i = 0; i < P.count; i += 3) { const n = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(P, i + k)); this.tri(layer, n.map((v) => v.clone().multiply(V(...r)).add(V(...c))), n, hex); }
    return this;
  }
}

function pistolGrip(s, hex, ridge) {
  const rows = 22;
  s.loft(Array.from({ length: rows + 1 }, (_, i) => {
    const t = i / rows, y = -0.068 + t * 0.15, end = i === 0 ? 0.55 : i === 1 ? 0.88 : 1, rib = t < 0.72 && i > 1 ? Math.sin(t * 46) * 0.0013 : 0;
    return { at: [0, y, -0.024 + t * 0.034 - Math.sin(t * Math.PI) * 0.003], w: (0.031 + rib) * end, h: (0.048 + 0.006 * Math.cos(t * 5) + rib) * end, p: 2.8 };
  }), (j) => (j > 2 && j < 16 ? ridge : hex), { axis: 'y', seg: 26 });
}

function ar() {
  const s = new Smith();
  // receiver, softly boxed and the upper that sits on it
  s.bar(0, 0.092, -0.075, 0.2, 0.04, 0.05, C.shell, { p: 5, bevel: 0.011 });
  s.bar(0, 0.121, -0.085, 0.215, 0.036, 0.036, C.dark, { p: 3.4, bevel: 0.011 });
  for (const x of [-1, 1]) { s.bar(x * 0.0195, 0.12, 0.05, 0.12, 0.004, 0.016, C.steel, { layer: 'metal', p: 3 }); s.bar(x * 0.0208, 0.09, -0.02, 0.055, 0.003, 0.022, C.orange, { p: 4 }); for (const z of [-0.05, 0.085, 0.17]) s.ball([x * 0.0205, 0.082, z], [0.002, 0.0038, 0.0038], C.steel); }
  // vented handguard
  s.loft([[0.2, 0.9], [0.207, 1], [0.44, 0.93], [0.456, 0.86], [0.462, 0.7]].map(([z, k]) => ({ at: [0, 0.114, z], w: 0.05 * k, h: 0.056 * k, p: 2.7 })), C.shell, { seg: 32 });
  for (const x of [-1, 1]) for (let i = 0; i < 4; i++) s.bar(x * 0.0235, 0.118, 0.232 + i * 0.05, 0.264 + i * 0.05, 0.004, 0.011, C.black, { p: 2.4, bevel: 0.004 });
  s.loft([[0.43, 0.052, 0.058], [0.434, 0.055, 0.061], [0.45, 0.054, 0.06], [0.454, 0.05, 0.056]].map(([z, w, h]) => ({ at: [0, 0.114, z], w: w * 0.97, h: h * 0.97, p: 2.7 })), C.lamp, { seg: 32 });
  // low rail
  for (let i = 0; i < 25; i++) s.bar(0, 0.1435, -0.06 + i * 0.0205, -0.048 + i * 0.0205, 0.019, 0.007, C.black, { p: 4, bevel: 0.002, seg: 12 });
  s.bar(0, 0.139, -0.062, 0.446, 0.016, 0.006, C.black, { p: 4 });
  // barrel, gas tube, brake
  s.rod(0, 0.12, 0.45, 0.64, 0.0085, C.steel);
  s.rod(0, 0.12, 0.625, 0.7, 0.0135, C.black);
  for (const z of [0.642, 0.66, 0.678]) s.loft([{ at: [0, 0.12, z], w: 0.0285, h: 0.0285 }, { at: [0, 0.12, z + 0.006], w: 0.0285, h: 0.0285 }], C.dark, { layer: 'metal', seg: 20 });
  s.bar(0, 0.143, 0.505, 0.52, 0.007, 0.036, C.black, { p: 3 });
  // curved magazine with ribs
  s.loft(Array.from({ length: 21 }, (_, i) => { const t = i / 20, y = 0.078 - t * 0.165; return { at: [0, y, 0.095 + t * t * 0.052], w: (0.0255 + (i % 4 === 1 && i > 3 ? 0.002 : 0)) * (i === 20 ? 0.8 : 1), h: 0.056 * (i === 20 ? 0.9 : 1), p: 3.6 }; }).reverse(), (j) => (j < 2 ? C.orange : C.dark), { axis: 'y', seg: 24 });
  pistolGrip(s, C.dark, C.black);
  s.wire([[0, 0.066, 0.012], [0, 0.036, 0.02], [0, 0.026, 0.042], [0, 0.034, 0.064], [0, 0.067, 0.07]], 0.003, C.black);
  s.wire([[0, 0.066, 0.042], [0, 0.052, 0.045], [0, 0.041, 0.041]], 0.0028, C.lamp);
  // stock: tube, shoulder piece, pad
  s.rod(0, 0.104, -0.2, -0.07, 0.0125, C.dark);
  s.loft([[-0.128, 0.03, 0.03, 0.1], [-0.134, 0.036, 0.044, 0.098], [-0.19, 0.038, 0.062, 0.091], [-0.25, 0.039, 0.112, 0.074], [-0.262, 0.036, 0.116, 0.072]].reverse().map(([z, w, h, y]) => ({ at: [0, y, z], w, h, p: 3.2 })), C.shell, { seg: 28 });
  s.bar(0, 0.072, -0.282, -0.258, 0.037, 0.118, C.black, { p: 3, bevel: 0.011 });
  return s;
}
/** round red-dot sight for the first-person view, centred on `y` */
function sight(s, y) {
  const z = 0.055;
  s.bar(0, 0.15, z - 0.028, z + 0.028, 0.026, 0.014, C.black, { p: 4 });
  s.bar(0, (0.155 + y - 0.02) / 2, z - 0.017, z + 0.017, 0.014, y - 0.02 - 0.15, C.black, { p: 3 });
  for (const [R, r, d, hex] of [[0.0225, 0.0032, 0.021, C.black], [0.0232, 0.0036, 0.004, C.orange]]) {
    const n = 40, ring = (a, rr, zz) => V(Math.cos(a) * rr, y + Math.sin(a) * rr, zz);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, dirA = V(Math.cos(a), Math.sin(a), 0), dirB = V(Math.cos(b), Math.sin(b), 0);
      const face = (p, q, t, u, na, nb) => { s.tri('matte', [p, q, t], [na, nb, nb], hex); s.tri('matte', [p, t, u], [na, nb, na], hex); };
      const [o, k] = [R + r / 2, R - r / 2], z0 = z - d / 2 - (d < 0.01 ? 0.0125 : 0), z1 = z0 + d, F = V(0, 0, 1), K = V(0, 0, -1);
      face(ring(a, o, z0), ring(b, o, z0), ring(b, o, z1), ring(a, o, z1), dirA, dirB);
      face(ring(b, k, z0), ring(a, k, z0), ring(a, k, z1), ring(b, k, z1), dirB.clone().negate(), dirA.clone().negate());
      face(ring(a, k, z1), ring(a, o, z1), ring(b, o, z1), ring(b, k, z1), F, F);
      face(ring(a, o, z0), ring(a, k, z0), ring(b, k, z0), ring(b, o, z0), K, K);
    }
  }
  s.rod(0.026, y - 0.003, z - 0.005, z + 0.005, 0.005, C.steel);
}

function sniper() {
  const s = new Smith(), paint = C.orange;
  // one-piece stock flowing from butt to fore-end
  s.loft([[-0.315, 0.034, 0.112, 0.033], [-0.306, 0.04, 0.122, 0.033], [-0.24, 0.041, 0.106, 0.04], [-0.17, 0.04, 0.066, 0.056], [-0.09, 0.037, 0.042, 0.066], [-0.03, 0.037, 0.04, 0.068], [0.02, 0.04, 0.046, 0.063], [0.09, 0.043, 0.05, 0.06], [0.22, 0.044, 0.046, 0.06], [0.36, 0.041, 0.04, 0.063], [0.425, 0.036, 0.033, 0.066], [0.437, 0.024, 0.02, 0.067]].map(([z, w, h, y]) => ({ at: [0, y, z], w, h, p: 2.6 })), (j) => (j < 1 ? C.black : paint), { seg: 32 });
  s.bar(0, 0.098, -0.235, -0.12, 0.034, 0.022, C.cream, { p: 2.6, bevel: 0.012 });
  s.loft([[0.385, 0.0425, 0.041], [0.388, 0.0445, 0.043], [0.402, 0.043, 0.0415], [0.405, 0.04, 0.038]].map(([z, w, h]) => ({ at: [0, 0.064, z], w, h, p: 2.6 })), C.cream, { seg: 32 });
  pistolGrip(s, paint, C.black);
  s.wire([[0, 0.044, 0.014], [0, 0.02, 0.022], [0, 0.012, 0.044], [0, 0.02, 0.066], [0, 0.044, 0.074]], 0.003, C.black);
  s.wire([[0, 0.046, 0.044], [0, 0.034, 0.047], [0, 0.026, 0.043]], 0.0028, C.lamp);
  s.bar(0, 0.03, 0.09, 0.15, 0.026, 0.04, C.black, { p: 3.4, bevel: 0.008 });
  // action, bolt, barrel
  s.rod(0, 0.09, -0.06, 0.27, 0.0165, C.dark, { bevel: 0.006 });
  s.rod(0, 0.09, -0.095, -0.05, 0.011, C.steel);
  s.wire([[-0.012, 0.09, 0.0], [-0.034, 0.083, -0.004], [-0.05, 0.066, -0.012]], 0.0042, C.steel);
  s.ball([-0.053, 0.061, -0.014], [0.0095, 0.0095, 0.0095], C.black);
  s.loft([[0.26, 0.031], [0.3, 0.025], [0.45, 0.0215], [0.83, 0.0175]].map(([z, d]) => ({ at: [0, 0.09, z], w: d, h: d })), C.dark, { layer: 'metal', seg: 22 });
  s.rod(0, 0.09, 0.82, 0.9, 0.0145, C.black);
  for (const z of [0.838, 0.856, 0.874]) s.loft([{ at: [0, 0.09, z], w: 0.031, h: 0.031 }, { at: [0, 0.09, z + 0.007], w: 0.031, h: 0.031 }], C.steel, { layer: 'metal', seg: 20 });
  // folded bipod
  for (const x of [-1, 1]) { s.wire([[x * 0.013, 0.043, 0.4], [x * 0.021, 0.037, 0.5], [x * 0.021, 0.036, 0.62]], 0.0045, C.dark); s.ball([x * 0.021, 0.036, 0.625], [0.007, 0.007, 0.009], C.black, 'matte'); }
  // scope
  const y = 0.147;
  s.loft([[-0.055, 0.041], [-0.05, 0.044], [0.0, 0.042], [0.024, 0.029], [0.18, 0.029], [0.215, 0.046], [0.268, 0.051], [0.275, 0.048]].map(([z, d]) => ({ at: [0, y, z], w: d, h: d })), C.black, { layer: 'metal', seg: 32 });
  for (const [z, d, dir] of [[-0.0562, 0.036, -1], [0.2762, 0.042, 1]]) s.loft([{ at: [0, y, z - 0.0008], w: d, h: d }, { at: [0, y, z + 0.0008], w: d, h: d }], C.glass, { layer: 'glass', seg: 28 });
  for (const [z, hex] of [[-0.036, C.lamp], [0.232, C.orange]]) s.loft([[z, 1], [z + 0.007, 1]].map(([zz]) => ({ at: [0, y, zz], w: z < 0 ? 0.0462 : 0.0515, h: z < 0 ? 0.0462 : 0.0515 })), hex, { seg: 32 });
  s.loft([{ at: [0, y + 0.01, 0.1], w: 0.022, h: 0.022 }, { at: [0, y + 0.03, 0.1], w: 0.022, h: 0.022 }, { at: [0, y + 0.032, 0.1], w: 0.018, h: 0.018 }], C.dark, { layer: 'metal', axis: 'y' });
  s.loft([{ at: [-0.03, y, 0.1], w: 0.02, h: 0.02 }, { at: [-0.01, y, 0.1], w: 0.02, h: 0.02 }], C.dark, { layer: 'metal', axis: 'x' });
  for (const z of [0.045, 0.155]) { s.bar(0, 0.117, z - 0.011, z + 0.011, 0.02, 0.034, C.dark, { p: 3 }); s.loft([{ at: [0, y, z - 0.009], w: 0.035, h: 0.035 }, { at: [0, y, z + 0.009], w: 0.035, h: 0.035 }], C.dark, { layer: 'metal', seg: 24 }); }
  return s;
}
const SIGHT_Y = 0.196;
module.exports = { FRAME, SIGHT_Y, build: { ar: () => ar(), ar_fp: () => { const s = ar(); sight(s, SIGHT_Y); return s; }, sniper: () => sniper() } };
