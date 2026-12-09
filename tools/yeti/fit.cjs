// Finds, for every clip, the smallest shift of the gun and right elbow that keeps both guns out of the body and arms
// of the thinnest and the bulkiest yetis. Writes hold.json, which bake.mjs applies.   node fit.cjs [clip ...]
const fs = require('fs');
const B = require('./rig.cjs');
const { L } = B, { X } = L;
const CLIPS = ['Ready_Idle', 'Rifle_Aiming_Idle', 'Idle_Crouching_Aiming', 'Crouch_Walking', 'Run_Forward', 'Backwards_Rifle_Run', 'Strafe_Left', 'Strafe_Right', 'Rifle_Jump', 'Reloading', 'Hit_Reaction'];
const LOOKS = ['lofi', 'mogul', 'puck'], CELL = 0.02;

/** Depth of a point inside a closed surface along one axis; 0 outside. */
function field(tris, axis) {
  const [u, v] = axis === 0 ? [1, 2] : [0, 1], cells = new Map();
  for (const t of tris) {
    const a = t.map((p) => p.toArray()), U = a.map((p) => p[u]), W = a.map((p) => p[v]);
    for (let x = Math.floor(Math.min(...U) / CELL); x <= Math.floor(Math.max(...U) / CELL); x++) for (let y = Math.floor(Math.min(...W) / CELL); y <= Math.floor(Math.max(...W) / CELL); y++) { const k = x * 10007 + y; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(a); }
  }
  return (p) => {
    const px = p[u] + 1.3e-5, py = p[v] + 2.1e-5, list = cells.get(Math.floor(px / CELL) * 10007 + Math.floor(py / CELL));
    if (!list) return 0;
    let wind = 0, ahead = 9, behind = 9;
    for (const a of list) {
      const d = (a[1][u] - a[0][u]) * (a[2][v] - a[0][v]) - (a[1][v] - a[0][v]) * (a[2][u] - a[0][u]);
      if (!d) continue;
      const w1 = ((px - a[0][u]) * (a[2][v] - a[0][v]) - (py - a[0][v]) * (a[2][u] - a[0][u])) / d, w2 = ((a[1][u] - a[0][u]) * (py - a[0][v]) - (a[1][v] - a[0][v]) * (px - a[0][u])) / d;
      if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue;
      const h = a[0][axis] + w1 * (a[1][axis] - a[0][axis]) + w2 * (a[2][axis] - a[0][axis]) - p[axis];
      if (h > 0) { wind += d > 0 ? 1 : -1; ahead = Math.min(ahead, h); } else behind = Math.min(behind, -h);
    }
    return wind ? Math.min(ahead, behind) : 0;
  };
}

const rigs = LOOKS.map((look) => {
  const rig = B.makeYeti(look), at = rig.mesh.geometry.attributes, n = rig.mesh.geometry.userData.locksFrom * 3;
  const pick = (test) => { const list = []; for (let i = 0; i < n; i += 3) if (test(X.BONES[at.skinIndex.getX(i)])) list.push(i); return list; };
  return { rig, at, yr: L.yetiRest(rig), core: pick((b) => !/wrist|shoulder|elbow/.test(b)), arms: pick((b) => /shoulder|elbow/.test(b)) };
});
const { Matrix4, Vector3 } = L.THREE;
function pose(r, list, fr) {
  const M = X.BONES.map((b) => new Matrix4().compose(fr.P[b], fr.g[b], new Vector3(1, 1, 1)).multiply(new Matrix4().makeTranslation(-r.yr[b].x, -r.yr[b].y, -r.yr[b].z)));
  const { position: p, skinIndex: s, skinWeight: w } = r.at, v = new Vector3(), q = new Vector3();
  return list.map((i) => [0, 1, 2].map((k) => { const o = new Vector3(); v.fromBufferAttribute(p, i + k); for (const e of [0, 1]) { const x = w.array[(i + k) * 4 + e]; if (x) o.addScaledVector(q.copy(v).applyMatrix4(M[s.array[(i + k) * 4 + e]]), x); } return o; }));
}
const gunPoints = Object.fromEntries(['ar', 'sniper'].map((g) => [g, Object.values(require('./guns.cjs').build[g]().parts).flat().filter((_, i) => i % 7 === 0).map((t) => t.p[0].toArray())]));

function makeCost(name, frames) {
  const ready = name === 'Ready_Idle', clip = L.loadClip(ready ? 'Happy_Idle' : name), cache = new Map();
  const ik = !/Reload|Hit/.test(name);
  const setup = rigs.map((r) => ({ r, Aq: L.align(clip, r.yr), K: B.makeK(r.yr) }));
  return (x, report = false) => {
    let inside = 0, deep = 0, over = -9;
    const opt = { ready, ik, push: x.slice(0, 3), turn: x.slice(3, 6), pole: x.slice(6, 9) };
    setup.forEach(({ r, Aq, K }, ri) => {
      for (let i = 0; i < frames; i++) for (const gun of ['ar', 'sniper']) {
        const f = Math.floor((i * (clip.n - 1)) / frames), fr = B.bakeFrame(clip, f, r.yr, Aq, K, { gun, ...opt }), key = ri * 100 + i;
        if (!cache.has(key)) { const T = pose(r, r.core, fr); cache.set(key, [field(T, 0), field(T, 2)]); }
        // the gun may touch the hands that hold it
        const T = pose(r, r.arms, fr).filter((t) => Math.min(...t.map((p) => Math.min(p.distanceTo(fr.P.wristL), p.distanceTo(fr.P.wristR)))) > 0.1), arms = [field(T, 0), field(T, 2)];
        if (ik) over = Math.max(over, fr.over);
        for (const local of gunPoints[gun]) { const p = fr.toW(local).toArray(); for (const [fx, fz] of [cache.get(key), arms]) { const a = fx(p), b = a && fz(p); if (a && b) { inside++; deep = Math.max(deep, Math.min(a, b)); } } }
      }
    });
    if (report) return { inside, deep, over };
    const home = ready ? [-0.8, -1, -0.5] : [-0.6, -1, -0.35], effort = Math.hypot(x[0], x[1], x[2]) * 40 + Math.hypot(x[3], x[4], x[5]) * (ready ? 10 : 60) + Math.hypot(...home.map((h, k) => h - x[6 + k])) * 4;
    return inside / frames + deep * 600 + Math.max(0, over + 0.004) * 6000 + effort;
  };
}

const file = require('path').join(__dirname, 'hold.json'), hold = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
for (const name of process.argv.length > 2 ? process.argv.slice(2) : CLIPS) {
  const cost = makeCost(name, 4), full = makeCost(name, 9), ready = name === 'Ready_Idle';
  const start = [0, 0, 0, 0, 0, 0, ...(ready ? [-0.8, -1, -0.5] : [-0.6, -1, -0.35])], before = full(start, true);
  let best = hold[name] ? [...hold[name].push, ...hold[name].turn, ...hold[name].pole] : start, value = cost(best), seed = 11;
  const g = () => { let s = 0; for (let i = 0; i < 6; i++) { seed = (seed * 16807) % 2147483647; s += seed / 2147483647; } return (s - 3) / 0.7; };
  const scale = [0.05, 0.05, 0.06, 0.12, 0.12, 0.12, 0.4, 0.4, 0.4];
  for (let i = 0; i < 260; i++) {
    const k = Math.pow(0.12, i / 260), next = best.map((v, j) => (g() > 0.3 ? v : v + g() * scale[j] * k)), c = cost(next);
    if (c < value) { value = c; best = next; }
  }
  const after = full(best, true), r = (a) => a.map((v) => +v.toFixed(4));
  hold[name] = { push: r(best.slice(0, 3)), turn: r(best.slice(3, 6)), pole: r(best.slice(6)) };
  const show = (o) => `${o.inside} points, ${(o.deep * 100).toFixed(1)} cm deep, reach ${(o.over * 100).toFixed(1)} cm`;
  console.log(`${name}: ${show(before)}  ->  ${show(after)}`, JSON.stringify(hold[name]));
  // several fits may run side by side
  const now = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  now[name] = hold[name];
  fs.writeFileSync(file, JSON.stringify(now, null, 1) + '\n');
}
