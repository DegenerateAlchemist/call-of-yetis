// Gloves are sculpted as a signed distance field (smoothly blended capsules) and polygonised with surface nets,
// so fingers flow into the palm instead of looking like stacked blobs.
// Wrist frame of the RIGHT hand: fingers -y, palm +x, thumb +z. The left hand is the mirror image in x.
const V3 = (x, y, z) => [x, y, z];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

const capsule = (p, a, b, r0, r1) => {
  const pa = sub(p, a), ba = sub(b, a), h = clamp01(dot(pa, ba) / dot(ba, ba));
  return Math.hypot(pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h) - (r0 + (r1 - r0) * h);
};
const ellipsoid = (p, c, r) => { const q = [(p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]]; const k = Math.hypot(...q); return (k - 1) * Math.min(...r); };

/** kind: 'grip' closes round a pistol grip with the index finger on the trigger, 'fore' cradles a fore-end */
function handField(kind, bare) {
  const grip = kind === 'grip', fat = bare ? 0.92 : 1;
  const open = grip ? 1 : 1.16;
  const fingers = [0.0315, 0.0105, -0.0105, -0.0305].map((z, i) => {
    const long = [0.96, 1.05, 1, 0.86][i], splay = z * 1.08;
    if (grip && i === 0) return [V3(-0.003, -0.074, z), V3(0.004, -0.108, z + 0.003), V3(0.019, -0.133, z + 0.002), V3(0.036, -0.142, z)];
    return [V3(-0.004, -0.074, z), V3(0.012 * open, -0.074 - 0.036 * long * open, splay), V3(0.044 * open, -0.074 - 0.034 * long * open, splay), V3(0.058 * open, -0.07 - 0.004 * open, splay * 0.98)];
  });
  const thumb = grip ? [V3(0.004, -0.022, 0.024), V3(0.026, -0.044, 0.045), V3(0.048, -0.07, 0.047), V3(0.056, -0.09, 0.043)]
    : [V3(0.004, -0.022, 0.024), V3(0.03, -0.034, 0.047), V3(0.056, -0.05, 0.05), V3(0.074, -0.062, 0.044)];
  const chain = (p, pts, r) => { let d = 9; for (let i = 0; i < pts.length - 1; i++) d = smin(d, capsule(p, pts[i], pts[i + 1], r[i] * fat, r[i + 1] * fat), 0.004); return d; };
  const digits = (p) => {
    let d = 9;
    fingers.forEach((f, i) => { d = smin(d, chain(p, f, i === 3 ? [0.0125, 0.0118, 0.011, 0.0098] : [0.0138, 0.013, 0.012, 0.0108]), 0.0035); });
    return smin(d, chain(p, thumb, [0.0165, 0.0152, 0.0138, 0.0118]), 0.007);
  };
  const palm = (p) => {
    let d = capsule(p, V3(0, 0.004, 0), V3(-0.001, -0.03, 0), 0.027, 0.028);
    for (const z of [0.028, 0.01, -0.01, -0.027]) d = smin(d, capsule(p, V3(0, -0.02, z * 0.6), V3(-0.002, -0.072, z), 0.0185, 0.0165), 0.014);
    return smin(d, ellipsoid(p, V3(0.012, -0.03, 0.02), [0.02, 0.026, 0.02]), 0.014);
  };
  const cuff = (p) => {
    // ribbed knit, a soft tube around the wrist
    const rib = 0.0009 * Math.cos(Math.atan2(p[2], p[0]) * 26);
    return smin(ellipsoid(p, V3(0, 0.014, 0), [0.037, 0.02, 0.038]), ellipsoid(p, V3(0, 0.03, 0), [0.034, 0.03, 0.035]), 0.01) - rib;
  };
  return {
    digits, palm, cuff, fingers,
    all: (p) => {
      let d = smin(digits(p), palm(p), 0.011);
      if (!bare) {
        // padded knuckles and a raised panel across the back
        for (const f of fingers) d = smin(d, ellipsoid(p, [f[0][0] - 0.0125, f[0][1] + 0.002, f[0][2]], [0.0075, 0.012, 0.0088]), 0.004);
        d = smin(d, ellipsoid(p, V3(-0.0225, -0.036, 0), [0.0075, 0.021, 0.022]), 0.005);
        d = smin(d, cuff(p), 0.004);
      }
      return d;
    },
  };
}

function surfaceNets(field, min, max, step) {
  const n = min.map((lo, i) => Math.ceil((max[i] - lo) / step) + 1), at = (i, j, k) => i + n[0] * (j + n[1] * k);
  const val = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) val[at(i, j, k)] = field([min[0] + i * step, min[1] + j * step, min[2] + k * step]);
  const cell = new Int32Array(val.length).fill(-1), verts = [], tris = [];
  const corner = Array.from({ length: 8 }, (_, c) => [c & 1, (c >> 1) & 1, (c >> 2) & 1]);
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const v = corner.map(([a, b, c]) => val[at(i + a, j + b, k + c)]);
    if (v.every((x) => x > 0) || v.every((x) => x <= 0)) continue;
    let s = [0, 0, 0], m = 0;
    for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) {
      const b = a | bit;
      if (b === a || (v[a] > 0) === (v[b] > 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      for (let x = 0; x < 3; x++) s[x] += corner[a][x] + (corner[b][x] - corner[a][x]) * t;
      m++;
    }
    cell[at(i, j, k)] = verts.length;
    verts.push([min[0] + (i + s[0] / m) * step, min[1] + (j + s[1] / m) * step, min[2] + (k + s[2] / m) * step]);
  }
  const quad = (a, b, c, d, flip) => { if ([a, b, c, d].some((x) => x < 0)) return; if (flip) tris.push([a, c, b], [a, d, c]); else tris.push([a, b, c], [a, c, d]); };
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const s = val[at(i, j, k)] <= 0;
    if (s !== val[at(i + 1, j, k)] <= 0) quad(cell[at(i, j - 1, k - 1)], cell[at(i, j, k - 1)], cell[at(i, j, k)], cell[at(i, j - 1, k)], !s);
    if (s !== val[at(i, j + 1, k)] <= 0) quad(cell[at(i - 1, j, k - 1)], cell[at(i - 1, j, k)], cell[at(i, j, k)], cell[at(i, j, k - 1)], !s);
    if (s !== val[at(i, j, k + 1)] <= 0) quad(cell[at(i - 1, j - 1, k)], cell[at(i, j - 1, k)], cell[at(i, j, k)], cell[at(i - 1, j, k)], !s);
  }
  const normals = verts.map((p) => {
    const e = step * 0.35, g = [0, 1, 2].map((a) => { const q = [...p], r = [...p]; q[a] += e; r[a] -= e; return field(q) - field(r); }), l = Math.hypot(...g) || 1;
    return g.map((x) => x / l);
  });
  return { verts, normals, tris };
}

const cache = new Map();
/** Triangles in the right-hand wrist frame. step: grid size in metres. zone: 'glove' | 'pad' | 'grip' | 'cuff' | 'skin' | 'nail' */
function hand(kind, bare, step) {
  const key = `${kind}${bare}${step}`;
  if (!cache.has(key)) {
    const f = handField(kind, bare), m = surfaceNets(f.all, [-0.05, -0.17, -0.062], [0.1, bare ? 0.04 : 0.07, 0.08], step);
    const zone = (p, n) => {
      if (bare) return f.fingers.some((c) => Math.hypot(...sub(p, c[3])) < 0.0115 && n[0] < 0.2) ? 'nail' : 'skin';
      if (p[1] > 0.002 && f.cuff(p) < 0.004) return 'cuff';
      if (f.fingers.some((c) => ellipsoid(p, [c[0][0] - 0.0125, c[0][1] + 0.002, c[0][2]], [0.0085, 0.0135, 0.0098]) < 0.0006)) return 'pad';
      if (ellipsoid(p, V3(-0.0225, -0.036, 0), [0.009, 0.0225, 0.0235]) < 0.0006) return 'pad';
      // leather on the palm side and the fingertips
      const cx = kind === 'grip' ? 0.033 : 0.042, reach = kind === 'grip' ? 0.0235 : 0.031;
      return Math.hypot(p[0] - cx, p[1] + 0.068) < reach && p[1] < -0.02 ? 'grip' : 'glove';
    };
    // one zone per corner, so colours blend over one tiny triangle instead of stepping
    cache.set(key, { ...m, zones: m.verts.map((p, i) => zone(p, m.normals[i])) });
  }
  return cache.get(key);
}
module.exports = { hand };
