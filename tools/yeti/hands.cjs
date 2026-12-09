// node hands.cjs out.png -> close views of how each hand holds each gun
const B = require('./rig.cjs'); const { L } = B; const { V } = L;
const W = 1200, H = 800, R = B.raster(W, H, [0.62, 0.7, 0.8]);
[['flurry', 'ar'], ['slush', 'sniper']].forEach(([k, gun], row) => {
  const rig = B.makeYeti(k), yr = L.yetiRest(rig), clip = L.loadClip('Rifle_Aiming_Idle'), fr = B.bakeFrame(clip, 0, yr, L.align(clip, yr), B.makeK(yr), { gun });
  const T = [...B.skin(rig, fr, yr), ...B.gunTris(fr)], c = fr.palm.clone().add(new V(0.03, 0, 0.12));
  [[-1, 0.25, 0.55], [0.9, 0.2, 0.8], [0.25, -0.55, 0.9]].forEach((d, i) => { const cam = B.persp(c.clone().add(new V(...d)), c, 40, 400, 400, i * 400); R.draw(T, (p) => { const q = cam(p); return [q[0], q[1] + row * 400, q[2]]; }); });
});
R.ppm('/tmp/h.ppm'); require('child_process').execSync(`python3 -c "from PIL import Image;Image.open('/tmp/h.ppm').save('${process.argv[2]}')"`);
