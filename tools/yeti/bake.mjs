import {createRequire} from 'module';const require=createRequire(import.meta.url);
const OUT=new URL('../../public/assets/models/yeti/',import.meta.url).pathname.replace(/\/$/,'');
import {Document,NodeIO} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';import {weld,resample,quantize,meshopt,dedup,prune} from '@gltf-transform/functions';import {MeshoptEncoder,MeshoptSimplifier} from 'meshoptimizer';import fs from 'fs';
const B=require('./rig.cjs');const Guns=require('./guns.cjs');const {L}=B;const {X,LOOKS,V,Q}=L;await MeshoptEncoder.ready;await MeshoptSimplifier.ready;const {thin}=require('./simplify.cjs');
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder});
const sharp=require('sharp');
// 5x1 ORM palette: G=roughness B=metal
const R=[.92,.58,.82,.16,.20],M=[.01,.04,.03,.12,.35];const px=Buffer.alloc(5*3);R.forEach((r,i)=>{px[i*3]=255;px[i*3+1]=Math.round(r*255);px[i*3+2]=Math.round(M[i]*255)});
const png=await sharp(px,{raw:{width:5,height:1,channels:3}}).png().toBuffer();
function skel(doc,buf,yr){const nodes=X.BONES.map((b,i)=>{const n=doc.createNode(b);const p=X.BONE_PARENT[i];n.setTranslation(p<0?[0,0,0]:yr[b].clone().sub(yr[X.BONES[p]]).toArray());return n;});X.BONE_PARENT.forEach((p,i)=>{if(p>=0)nodes[p].addChild(nodes[i])});return nodes;}
fs.mkdirSync(OUT,{recursive:true});
// `node bake.mjs` bakes everything; name parts (bodies clips arms guns) to bake only those
// how far each pose holds the gun off the body, found by fit.cjs
const HOLD=require('./hold.json');
const want=(part)=>process.argv.length<3||process.argv.includes(part);
if(want('bodies'))for(const k in LOOKS){const rig=B.makeYeti(k);const yr=L.yetiRest(rig);rig.mesh.geometry=thin(rig.mesh.geometry,MeshoptSimplifier,0.36);const g=rig.mesh.geometry;
 const doc=new Document();const buf=doc.createBuffer();const nodes=skel(doc,buf,yr);const n=g.attributes.position.count;
 const uv=new Float32Array(n*2);for(const gr of g.groups)for(let i=gr.start;i<gr.start+gr.count;i++){uv[i*2]=(gr.materialIndex+.5)/5;uv[i*2+1]=.5}
 const col=new Uint16Array(n*3);for(let i=0;i<n*3;i++)col[i]=Math.round(Math.min(1,g.attributes.color.array[i])*65535);
 const acc=(t,a)=>doc.createAccessor().setType(t).setArray(a).setBuffer(buf);
 const tex=doc.createTexture('orm').setImage(png).setMimeType('image/png');
 const mat=doc.createMaterial('yeti').setMetallicRoughnessTexture(tex).setMetallicFactor(1).setRoughnessFactor(1);mat.getMetallicRoughnessTextureInfo().setMagFilter(9728).setMinFilter(9728).setWrapS(33071).setWrapT(33071);
 const colA=acc('VEC3',col).setNormalized(true);
 const prim=doc.createPrimitive().setMaterial(mat).setAttribute('POSITION',acc('VEC3',g.attributes.position.array)).setAttribute('NORMAL',acc('VEC3',g.attributes.normal.array)).setAttribute('COLOR_0',colA).setAttribute('TEXCOORD_0',acc('VEC2',uv)).setAttribute('JOINTS_0',acc('VEC4',Uint8Array.from(g.attributes.skinIndex.array))).setAttribute('WEIGHTS_0',acc('VEC4',g.attributes.skinWeight.array));
 const ibm=new Float32Array(18*16);X.BONES.forEach((b,i)=>{const m=new L.THREE.Matrix4().makeTranslation(-yr[b].x,-yr[b].y,-yr[b].z);ibm.set(m.elements,i*16)});
 const sk=doc.createSkin('yeti').setSkeleton(nodes[0]).setInverseBindMatrices(acc('MAT4',ibm));nodes.forEach(x=>sk.addJoint(x));
 const mesh=doc.createNode('yeti_mesh').setMesh(doc.createMesh('yeti').addPrimitive(prim)).setSkin(sk);doc.createScene('s').addChild(nodes[0]).addChild(mesh);
 await doc.transform(weld(),dedup(),prune());await doc.transform(meshopt({encoder:MeshoptEncoder,level:'medium',quantizeColor:16}));await io.write(`${OUT}/${k}.glb`,doc);
 console.log(k,'tris',n/3|0,'verts',prim.getAttribute('POSITION').getCount(),...[''].map(s=>(fs.statSync(`${OUT}/${k}${s}.glb`).size/1024|0)+'K'));}
// anims
if(want('clips')){
const CL=['Rifle_Aiming_Idle','Idle_Crouching_Aiming','Crouch_Walking','Run_Forward','Backwards_Rifle_Run','Strafe_Left','Strafe_Right','Rifle_Jump','Reloading','Hit_Reaction','Death','Death_From_Front_Headshot','Crouch_Death','Happy_Idle','Defeated','Ready_Idle'];
const rig=B.makeYeti('lofi');const yr=L.yetiRest(rig);const K=B.makeK(yr);
const doc=new Document();const buf=doc.createBuffer();const nodes=skel(doc,buf,yr);doc.createScene('s').addChild(nodes[0]);
for(const nm of CL){const ready=nm==='Ready_Idle';const c=L.loadClip(ready?'Happy_Idle':nm);const Aq=L.align(c,yr);const ik=!/Reload|Death|Hit|Reaction|Happy|Defeated|Throw/.test(nm),root=/Death|Defeated/.test(nm);const rot={},hip=[];let lo=9,mo=-9,ph=yr.hips.y;
 for(let f=0;f<c.n;f++){const fr=B.bakeFrame(c,f,yr,Aq,K,{ik,root,ready,...HOLD[nm]});mo=Math.max(mo,fr.over);if(f%4==0){let m=9;for(const t of B.skin(rig,fr,yr))for(const p of t.T)m=Math.min(m,p.y);lo=Math.min(lo,m);}
  hip.push(fr.P.hips.x,fr.P.hips.y,fr.P.hips.z);X.BONES.slice(1).forEach((b,i)=>{const p=X.BONES[X.BONE_PARENT[i+1]];const q=fr.g[p].clone().invert().multiply(fr.g[b]).normalize();const a=rot[b]=rot[b]||[];if(a.length){const l=a.length;if(a[l-4]*q.x+a[l-3]*q.y+a[l-2]*q.z+a[l-1]*q.w<0)q.set(-q.x,-q.y,-q.z,-q.w);}a.push(q.x,q.y,q.z,q.w);});}
 const speed=(c.fk(c.n-1).T[c.id.Hips].clone().sub(c.fk(0).T[c.id.Hips]).multiplyScalar(0.855));console.log(nm,'dur',c.times[c.n-1].toFixed(2),'minY',lo.toFixed(3),'over',mo.toFixed(3),'speed m/s',(Math.hypot(speed.x,speed.z)/c.times[c.n-1]).toFixed(2));
 const lift=Math.max(0,-lo);for(let i=1;i<hip.length;i+=3)hip[i]+=lift;
 const an=doc.createAnimation(nm);const ti=doc.createAccessor().setType('SCALAR').setArray(Float32Array.from(c.times)).setBuffer(buf);
 const add=(node,path,arr,t)=>{const s=doc.createAnimationSampler().setInput(ti).setOutput(doc.createAccessor().setType(t).setArray(new Float32Array(arr)).setBuffer(buf));an.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(s));};
 add(nodes[1],'translation',hip,'VEC3');for(const b in rot)add(nodes[X.BONES.indexOf(b)],'rotation',rot[b],'VEC4');}
await doc.transform(resample({tolerance:1e-4}),dedup(),prune({keepLeaves:true}));await doc.transform(meshopt({encoder:MeshoptEncoder,level:'medium',quantizeColor:16}));await io.write(OUT+'/anims.glb',doc);for(const s of [''])console.log('anims'+s,fs.statSync(`${OUT}/anims${s}.glb`).size/1024|0,'K');
}

// First-person arms: one rigid piece per bone, origin at the joint, posed at runtime (src/game/player/Viewmodel.ts).
const PART_BONES = ['shoulderL', 'elbowL', 'wristL', 'shoulderR', 'elbowR', 'wristR'];
const accessor = (d, bf) => (t, a) => d.createAccessor().setType(t).setArray(a).setBuffer(bf);
const u16 = (c) => Uint16Array.from(c, (v) => Math.round(Math.min(1, v) * 65535));
const pack = async (d, file) => {
  await d.transform(weld(), dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizeColor: 16, quantizePosition: 16, quantizeNormal: 10 }));
  await io.write(`${OUT}/${file}.glb`, d);
  console.log(file, (fs.statSync(`${OUT}/${file}.glb`).size / 1024) | 0, 'K');
};
if (want('arms')) for (const look of Object.keys(LOOKS)) {
  const r = B.makeYeti(look, { step: 0.004, closeUp: true }), rest = L.yetiRest(r), at = r.mesh.geometry.attributes;
  const d = new Document(), bf = d.createBuffer(), sc = d.createScene('s'), ac = accessor(d, bf);
  const mt = d.createMaterial('yeti_arm').setMetallicFactor(0).setRoughnessFactor(0.85);
  const parts = Object.fromEntries(PART_BONES.map((b) => [b, { p: [], n: [], c: [] }]));
  for (let i = 0; i < at.position.count; i += 3) {
    const vote = {};
    for (let k = 0; k < 3; k++) for (const [s, w] of [[at.skinIndex.getX(i + k), at.skinWeight.getX(i + k)], [at.skinIndex.getY(i + k), at.skinWeight.getY(i + k)]]) vote[s] = (vote[s] || 0) + w;
    const bone = X.BONES[+Object.entries(vote).sort((a, b) => b[1] - a[1])[0][0]], part = parts[bone];
    if (!part) continue;
    for (let k = i; k < i + 3; k++) {
      part.p.push(at.position.getX(k) - rest[bone].x, at.position.getY(k) - rest[bone].y, at.position.getZ(k) - rest[bone].z);
      part.n.push(at.normal.getX(k), at.normal.getY(k), at.normal.getZ(k));
      part.c.push(at.color.getX(k), at.color.getY(k), at.color.getZ(k));
    }
  }
  for (const [name, part] of Object.entries(parts)) {
    if (!part.p.length) continue;
    const pr = d.createPrimitive().setMaterial(mt).setAttribute('POSITION', ac('VEC3', new Float32Array(part.p))).setAttribute('NORMAL', ac('VEC3', new Float32Array(part.n))).setAttribute('COLOR_0', ac('VEC3', u16(part.c)).setNormalized(true));
    sc.addChild(d.createNode('arm_' + name).setMesh(d.createMesh('arm_' + name).addPrimitive(pr)));
  }
  await pack(d, `arms_${look}`);
  if (look !== 'lofi') continue;
  // constants the game needs to hang guns on hands and to solve the first-person arms
  const quat = (q) => q.toArray().map((v) => +v.toFixed(5));
  fs.writeFileSync(new URL('../../src/game/actors/yetiRig.json', import.meta.url), JSON.stringify({
    rest: Object.fromEntries(PART_BONES.map((b) => [b, rest[b].toArray().map((v) => +v.toFixed(4))])),
    palmR: B.PALM.R, palmL: B.PALM.L, gunInHandR: quat(B.HR.clone().invert()), handLInGun: quat(B.HL), handRInGun: quat(B.HR),
    guns: Guns.FRAME, sightHeight: Guns.SIGHT_Y,
  }, null, 2) + '\n');
}

// Guns. The versions other yetis carry are thinned; the one in your own hands is not.
if (want('guns')) for (const [name, build] of Object.entries(Guns.build)) for (const far of [false, true]) {
  if (far ? name === 'ar_fp' : name === 'ar') continue;
  const s = build(), d = new Document(), bf = d.createBuffer(), sc = d.createScene('s'), ac = accessor(d, bf);
  let count = 0;
  for (const [layer, tris] of Object.entries(s.parts)) {
    if (!tris.length) continue;
    let list = tris;
    if (far) {
      const ids = new Map(), pos = [], src = [], idx = [];
      tris.forEach((t, i) => t.p.forEach((p, k) => { const key = [p.x, p.y, p.z].map((v) => Math.round(v * 4000)).join() + t.c.getHex(); if (!ids.has(key)) { ids.set(key, src.length); src.push([i, k]); pos.push(p.x, p.y, p.z); } idx.push(ids.get(key)); }));
      const clean = []; for (let i = 0; i < idx.length; i += 3) if (idx[i] !== idx[i + 1] && idx[i + 1] !== idx[i + 2] && idx[i] !== idx[i + 2]) clean.push(idx[i], idx[i + 1], idx[i + 2]);
      const [thinned] = MeshoptSimplifier.simplify(new Uint32Array(clean), new Float32Array(pos), 3, Math.floor(clean.length * 0.13 / 3) * 3, 0.02);
      list = [];
      for (let i = 0; i < thinned.length; i += 3) { const q = [0, 1, 2].map((k) => src[thinned[i + k]]); list.push({ p: q.map(([t, k]) => tris[t].p[k]), n: q.map(([t, k]) => tris[t].n[k]), c: tris[q[0][0]].c }); }
    }
    count += list.length;
    const mt = d.createMaterial(layer).setMetallicFactor(layer === 'metal' ? 0.35 : 0).setRoughnessFactor(layer === 'metal' ? 0.36 : layer === 'glass' ? 0.06 : 0.58);
    const flat = (k) => new Float32Array(list.flatMap((t) => t[k].flatMap((v) => v.toArray())));
    const pr = d.createPrimitive().setMaterial(mt).setAttribute('POSITION', ac('VEC3', flat('p'))).setAttribute('NORMAL', ac('VEC3', flat('n'))).setAttribute('COLOR_0', ac('VEC3', u16(list.flatMap((t) => [t.c, t.c, t.c].flatMap((c) => [c.r, c.g, c.b])))).setNormalized(true));
    sc.addChild(d.createNode(layer).setMesh(d.createMesh(layer).addPrimitive(pr)));
  }
  console.log(name, far ? 'far' : 'near', count, 'tris');
  await pack(d, `../weapons/${name.replace('_fp', '')}${far ? '' : '_near'}`);
}
