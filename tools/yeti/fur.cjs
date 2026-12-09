// Turns the generator's fur (balls and cones) into a coat: the smooth parts stay as an undercoat, the loose
// spikes go and overlapping locks are combed over everything that can be seen.
const { THREE, X } = require('./looks.cjs');
const HEAD = X.BONES.indexOf('head');
const TORSO = ['hips', 'spine', 'chest'].map((b) => X.BONES.indexOf(b));
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const FACE = V(0, 1.6, 0.17), SKULL = V(0, 1.6, -0.01);

/** Splits triangle soup into pieces that share corners. Returns a piece id per triangle and the size of each piece. */
function pieces(p, tris) {
  const parent = [], ids = new Map();
  const find = (a) => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
  const corner = (k) => { const key = `${Math.round(p[k * 3] * 5000)},${Math.round(p[k * 3 + 1] * 5000)},${Math.round(p[k * 3 + 2] * 5000)}`; if (!ids.has(key)) { ids.set(key, parent.length); parent.push(parent.length); } return ids.get(key); };
  const first = tris.map((t) => { const a = corner(t * 3), b = corner(t * 3 + 1), c = corner(t * 3 + 2); parent[find(b)] = find(a); parent[find(c)] = find(a); return a; });
  const root = first.map(find), size = new Map();
  root.forEach((r) => size.set(r, (size.get(r) || 0) + 1));
  return { root, size };
}

/** Undercoat: which source fur triangles to keep. Cones and the muscle balls on the torso go. */
function undercoat(p, si, furTris) {
  const { root, size } = pieces(p, furTris), span = new Map();
  furTris.forEach((t, i) => { for (let k = 0; k < 3; k++) { const x = p[t * 9 + k * 3], s = span.get(root[i]) || [9, -9]; span.set(root[i], [Math.min(s[0], x), Math.max(s[1], x)]); } });
  // the trunk is wide and centred; a muscle ball is neither
  const lofts = new Set([...span].filter(([, [a, b]]) => b - a > 0.3).map(([r]) => r));
  return furTris.filter((t, i) => size.get(root[i]) > 24 && (!TORSO.includes(si[t * 12]) || lofts.has(root[i])));
}

/** Normal the coat is lit with: follows the body part, not the individual ball. */
function coatNormal(q, bone, n) {
  const out = bone === HEAD ? q.clone().sub(SKULL).multiply(V(1, 0.8, 1)).normalize() : n.clone();
  return out.lerp(n, bone === HEAD ? 0.3 : 1).normalize();
}

/**
 * soup: {p,n,c,si,sw,mats} with everything the yeti is made of; `under` lists the undercoat triangles.
 * Appends lock triangles to the soup.
 */
function comb(soup, under, { gap = 0.021, naked = false } = {}) {
  const { p, n, c, si, sw, mats } = soup, solid = p.length / 9;
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const at = (a, k) => V(a[k * 3], a[k * 3 + 1], a[k * 3 + 2]);
  // coarse grid of all solid triangles, for asking whether something lies on top of a spot
  const cell = 0.05, grid = new Map(), key = (x, y, z) => x * 73856093 ^ y * 19349663 ^ z * 83492791;
  for (let t = 0; t < solid; t++) {
    const v = [0, 1, 2].map((k) => at(p, t * 3 + k)), lo = v[0].clone().min(v[1]).min(v[2]).divideScalar(cell).floor(), hi = v[0].clone().max(v[1]).max(v[2]).divideScalar(cell).floor();
    for (let x = lo.x; x <= hi.x; x++) for (let y = lo.y; y <= hi.y; y++) for (let z = lo.z; z <= hi.z; z++) { const k = key(x, y, z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(t); }
  }
  const ray = new THREE.Ray(), hit = V(0, 0, 0);
  const covered = (from, dir) => {
    ray.set(from, dir);
    const seen = new Set();
    for (let s = 0; s <= 0.035; s += 0.0175) {
      const q = from.clone().addScaledVector(dir, s).divideScalar(cell).floor();
      for (const t of grid.get(key(q.x, q.y, q.z)) || []) {
        if (seen.has(t)) continue;
        seen.add(t);
        for (const back of [0, 1]) if (ray.intersectTriangle(at(p, t * 3), at(p, t * 3 + 1 + back), at(p, t * 3 + 2 - back), true, hit) && hit.distanceTo(from) < 0.035) return true;
      }
    }
    return false;
  };
  const area = [], total = under.reduce((s, t) => { const a = at(p, t * 3), k = at(p, t * 3 + 1).sub(a).cross(at(p, t * 3 + 2).sub(a)).length() / 2; area.push(s + k); return s + k; }, 0);
  const placed = new Map(), spots = [];
  for (let i = 0; i < (total / (gap * gap)) * 9; i++) {
    const want = rnd() * total;
    let lo = 0, hi = area.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (area[m] < want) lo = m + 1; else hi = m; }
    const t = under[lo];
    let u = rnd(), v = rnd();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const mix = [1 - u - v, u, v], q = V(0, 0, 0), nn = V(0, 0, 0), cc = V(0, 0, 0), w = new Map();
    mix.forEach((m, k) => {
      q.addScaledVector(at(p, t * 3 + k), m); nn.addScaledVector(at(n, t * 3 + k), m); cc.addScaledVector(at(c, t * 3 + k), m);
      for (const e of [0, 1]) { const b = si[(t * 3 + k) * 4 + e], x = sw[(t * 3 + k) * 4 + e] * m; if (x) w.set(b, (w.get(b) || 0) + x); }
    });
    const g = q.clone().divideScalar(gap).floor();
    let near = false;
    for (let x = -1; x < 2 && !near; x++) for (let y = -1; y < 2 && !near; y++) for (let z = -1; z < 2 && !near; z++) near = (placed.get(key(g.x + x, g.y + y, g.z + z)) || []).some((o) => o.distanceTo(q) < gap);
    if (near) continue;
    nn.normalize();
    // trunk and hips overlap at the waist and the balls of the nape in each other: always comb over those seams
    const seam = (naked && q.y > 0.84 && q.y < 1.04 && Math.abs(q.x) < 0.2) || (q.z < -0.09 && q.y > 1.35);
    if (!seam && covered(q.clone().addScaledVector(nn, 0.003), nn)) continue;
    const k = key(g.x, g.y, g.z);
    if (!placed.has(k)) placed.set(k, []);
    placed.get(k).push(q);
    spots.push({ q, nn, cc, w: [...w].sort((a, b) => b[1] - a[1]).slice(0, 2) });
  }
  for (const { q, nn, cc, w } of spots) {
    // nothing grows through trousers and jackets
    if (!naked && q.y < 1.3 && !/shoulder|elbow/.test(X.BONES[w[0][0]])) continue;
    const bone = w[0][0], head = bone === HEAD, light = coatNormal(q, bone, nn);
    // locks follow the real surface but are lit as one coat
    const skin = head ? nn.clone().lerp(light, 0.35).normalize() : light;
    const crown = head && q.y > 1.735 && Math.abs(q.x) < 0.1;
    // hair grows away from the face and falls; on the body it just falls
    const flow = head ? q.clone().sub(FACE).normalize().multiplyScalar(1).add(V(0, crown ? 0.5 : -0.75, crown ? -0.2 : 0)) : V((rnd() - 0.5) * 0.3, -1, (rnd() - 0.5) * 0.3);
    flow.addScaledVector(skin, -flow.dot(skin)).normalize();
    const side = new THREE.Vector3().crossVectors(flow, skin).normalize();
    const len = (head ? 0.062 : 0.056) * (0.75 + rnd() * 0.6) * (crown ? 1.25 : 1), wide = (head ? 0.0125 : 0.0135) * (0.8 + rnd() * 0.5), lift = crown ? 0.03 : head ? 0.012 : 0.009, sway = (rnd() - 0.5) * 0.024;
    const a = q.clone().addScaledVector(skin, -0.004), m = a.clone().addScaledVector(flow, len * 0.5).addScaledVector(skin, 0.007 + rnd() * lift).addScaledVector(side, sway * 0.3), e = a.clone().addScaledVector(flow, len).addScaledVector(skin, rnd() * lift + (crown ? 0.012 : 0)).addScaledVector(side, sway);
    const l = a.clone().addScaledVector(side, -wide), r = a.clone().addScaledVector(side, wide), ml = m.clone().addScaledVector(side, -wide * 0.8), mr = m.clone().addScaledVector(side, wide * 0.8);
    const nl = light.clone().addScaledVector(side, -0.3).normalize(), nr = light.clone().addScaledVector(side, 0.3).normalize();
    const calm = cc.x + cc.y + cc.z > 2.2 ? 0.84 : 1; // white fur needs headroom, or the sun washes every lock out
    const shade = (f) => cc.clone().multiplyScalar(f * calm).min(V(1, 1, 1)), v = rnd() * 0.12, dark = shade(0.74 + v), mid = shade(0.93 + v), tip = shade(1.08 + v);
    const sum = w.reduce((s, x) => s + x[1], 0);
    for (const [pts, ns, cs] of [[[l, mr, ml], [nl, nr, nl], [dark, mid, mid]], [[l, r, mr], [nl, nr, nr], [dark, dark, mid]], [[ml, mr, e], [nl, nr, light], [mid, mid, tip]]]) {
      // wind towards the light, whichever way the lock hangs
      const face = pts[1].clone().sub(pts[0]).cross(pts[2].clone().sub(pts[0])), order = face.dot(skin) > 0 ? [0, 1, 2] : [0, 2, 1];
      for (const k of order) {
        p.push(...pts[k].toArray()); n.push(...ns[k].toArray()); c.push(...cs[k].toArray());
        si.push(w[0][0], w[1] ? w[1][0] : 0, 0, 0); sw.push(w[0][1] / sum, w[1] ? w[1][1] / sum : 0, 0, 0);
      }
      mats.push(0);
    }
  }
  return spots.length;
}
module.exports = { undercoat, comb, coatNormal };
