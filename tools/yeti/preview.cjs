// node preview.cjs out.png [clip] [frame]  -> all looks, front and back
const B = require('./rig.cjs');
const { L } = B;
const { LOOKS, V } = L;
const [out, name = 'Rifle_Aiming_Idle', frame = '0'] = process.argv.slice(2);
const keys = Object.keys(LOOKS), CW = 270, W = CW * keys.length, H = 900, R = B.raster(W, H, [0.62, 0.7, 0.8]);
const ready = name === 'Ready_Idle', clip = L.loadClip(ready ? 'Happy_Idle' : name);
const { thin } = require('./simplify.cjs');
require('meshoptimizer').MeshoptSimplifier.ready.then(() => {
keys.forEach((k, i) => {
  const rig = B.makeYeti(k), yr = L.yetiRest(rig);
  rig.mesh.geometry = thin(rig.mesh.geometry, require('meshoptimizer').MeshoptSimplifier, 0.36);
  const fr = B.bakeFrame(clip, +frame, yr, L.align(clip, yr), B.makeK(yr), { gun: k === 'slush' ? 'sniper' : 'ar', ...require('./hold.json')[name], ready, ik: ready || !/Happy|Death|Reload|Defeat/.test(name) });
  const T = [...B.skin(rig, fr, yr), ...(/Happy|Defeat/.test(name) ? [] : B.gunTris(fr))];
  [[V && new V(-1.3, 1.45, 2.9), 0], [new V(1.6, 1.5, -2.7), 450]].forEach(([eye, y0]) => { const cam = B.persp(eye, new V(0, 0.93, 0.1), 36, CW, 450, i * CW); R.draw(T, (p) => { const q = cam(p); return [q[0], q[1] + y0, q[2]]; }); });
});
R.ppm('/tmp/preview.ppm');
require('sharp')('/tmp/preview.ppm').png().toFile(out).catch(() => require('child_process').execSync(`python3 -c "from PIL import Image;Image.open('/tmp/preview.ppm').save('${out}')"`));

});
