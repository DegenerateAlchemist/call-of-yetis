// Thins out fur and cloth. Faces, eyes and gear in skin, gloss or metal are left exactly as they were.
const { THREE, X } = require('./looks.cjs');
const { coatNormal } = require('./fur.cjs');
const HEAD = X.BONES.indexOf('head');

function thin(geometry, simplifier, ratio) {
  const at = geometry.attributes, keep = [], out = { p: [], n: [], c: [], si: [], sw: [], mats: [] };
  const matOf = new Uint8Array(at.position.count);
  for (const g of geometry.groups) matOf.fill(g.materialIndex, g.start, g.start + g.count);
  // body fur bends at the joints, where merged corners would tear: only head fur is thinned
  const thins = new Uint8Array(at.position.count).map((_, i) => (i < geometry.userData.locksFrom * 3 && (matOf[i] === 2 || (matOf[i] === 0 && at.skinIndex.getX(i) === HEAD)) ? 1 : 0));
  const emit = (i) => {
    out.p.push(at.position.getX(i), at.position.getY(i), at.position.getZ(i));
    out.c.push(at.color.getX(i), at.color.getY(i), at.color.getZ(i));
    for (let k = 0; k < 4; k++) { out.si.push(at.skinIndex.array[i * 4 + k]); out.sw.push(at.skinWeight.array[i * 4 + k]); }
  };
  for (const mat of [0, 2]) {
    const verts = new Map(), index = [], source = [];
    for (let i = 0; i < at.position.count; i++) {
      if (matOf[i] !== mat || !thins[i]) continue;
      const key = [at.position.getX(i), at.position.getY(i), at.position.getZ(i), at.color.getX(i), at.color.getY(i), at.color.getZ(i)].map((v) => Math.round(v * 2000)).join();
      if (!verts.has(key)) { verts.set(key, source.length); source.push(i); }
      index.push(verts.get(key));
    }
    const pos = new Float32Array(source.length * 3);
    source.forEach((i, k) => pos.set([at.position.getX(i), at.position.getY(i), at.position.getZ(i)], k * 3));
    const clean = [];
    for (let i = 0; i < index.length; i += 3) { const [a, b, c] = [index[i], index[i + 1], index[i + 2]]; if (a !== b && b !== c && a !== c) clean.push(a, b, c); }
    const [idx] = simplifier.simplify(new Uint32Array(clean), pos, 3, Math.floor((clean.length * ratio) / 3) * 3, mat === 0 ? 0.0018 : 0.006);
    for (let i = 0; i < idx.length; i += 3) {
      const [a, b, c] = [source[idx[i]], source[idx[i + 1]], source[idx[i + 2]]];
      const v = [a, b, c].map((k) => new THREE.Vector3(at.position.getX(k), at.position.getY(k), at.position.getZ(k)));
      const n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize();
      for (const k of [a, b, c]) {
        emit(k);
        // cloth keeps a hint of its folds, hair is lit as one mass
        const s = new THREE.Vector3(at.normal.getX(k), at.normal.getY(k), at.normal.getZ(k));
        const m = mat === 0 ? coatNormal(new THREE.Vector3(at.position.getX(k), at.position.getY(k), at.position.getZ(k)), HEAD, s) : n.clone().add(s.multiplyScalar(2.6)).normalize();
        out.n.push(m.x, m.y, m.z);
      }
      out.mats.push(mat);
    }
  }
  for (let i = 0; i < at.position.count; i += 3) {
    if (thins[i]) continue;
    for (let k = i; k < i + 3; k++) { emit(k); out.n.push(at.normal.getX(k), at.normal.getY(k), at.normal.getZ(k)); }
    out.mats.push(matOf[i]);
  }
  const g = new THREE.BufferGeometry(), attr = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n);
  g.setAttribute('position', attr(out.p, 3)); g.setAttribute('normal', attr(out.n, 3)); g.setAttribute('color', attr(out.c, 3));
  g.setAttribute('skinIndex', attr(out.si, 4)); g.setAttribute('skinWeight', attr(out.sw, 4));
  for (let i = 0; i < out.mats.length; ) { let j = i; while (j < out.mats.length && out.mats[j] === out.mats[i]) j++; g.addGroup(i * 3, (j - i) * 3, out.mats[i]); i = j; }
  return g;
}
module.exports = { thin };
