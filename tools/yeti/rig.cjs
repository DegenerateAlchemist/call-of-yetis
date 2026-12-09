const L=require('./lib.cjs');const {THREE,X,LOOKS,V,Q,MAP,SEG}=L;
const M4=THREE.Matrix4;const {dress}=require('./garments.cjs');
const PALM={R:[0.033,-0.067,0],L:[-0.02,-0.056,0]};
/** A dressed yeti in rest pose. */
const makeYeti=(k,opt)=>{const rig=X.Humanoid.create(LOOKS[k].body);reweight(rig);return dress(rig,LOOKS[k].wear,{fur:LOOKS[k].body.fur,...opt});};
const Guns=require('./guns.cjs');
const GUN=Object.fromEntries(Object.entries(Guns.FRAME).map(([k,f])=>[k,{k:1,grip:[0,0,0],fore:f.fore,muz:f.muzzle,name:k}]));
// gun local +X -> barrel. frame F: x=right? build basis barrel=+Z, up=+Y  => rotate -90 about Y
const G0=new Q();
const basis=(fd,pn)=>{// hand rotation s.t. local -Y -> fd, local palm axis(sX) -> pn
 return (palmSign)=>{const y=fd.clone().normalize().negate();const x=pn.clone().multiplyScalar(palmSign);x.addScaledVector(y,-x.dot(y)).normalize();const z=new V().crossVectors(x,y);return new Q().setFromRotationMatrix(new M4().makeBasis(x,y,z));};};
const HR=basis(new V(0.0,-0.16,1),new V(1,0,0))(+1); // relative to gun frame barrel=+Z
const HL=basis(new V(-0.72,0.1,0.69),new V(0.12,1,0))(-1);
function reweight(rig,H=0.97){const g=rig.mesh.geometry,p=g.attributes.position,s=g.attributes.skinIndex,w=g.attributes.skinWeight;for(let i=0;i<p.count;i++){if((s.getX(i)===2||s.getX(i)===3)&&w.getX(i)===1){const t=Math.max(0,Math.min(1,(p.getY(i)/H-1.08)/0.22));s.setXY(i,2,3);w.setXY(i,1-t,t);}}}
function twoBone(S,l1,l2,T,pole){const d=T.clone().sub(S);let D=d.length();const mx=(l1+l2)*0.995;const over=D-mx;if(D>mx){d.multiplyScalar(mx/D);D=mx;}const u=d.clone().normalize();const a=(l1*l1-l2*l2+D*D)/(2*D),h=Math.sqrt(Math.max(0,l1*l1-a*a));const pv=pole.clone().addScaledVector(u,-pole.dot(u)).normalize();return{E:S.clone().addScaledVector(u,a).addScaledVector(pv,h),W:S.clone().add(d),over};}
function aim(q,localDir,worldDir){const cur=localDir.clone().applyQuaternion(q);return new Q().setFromUnitVectors(cur.normalize(),worldDir.clone().normalize()).multiply(q);}
function makeK(yr){const c=L.loadClip('Rifle_Aiming_Idle');const f=c.fk(0);const D=f.R[c.id.RightHand].clone().multiply(c.rest.R[c.id.RightHand].clone().invert());return D.invert();}
function bakeFrame(clip,fr,yr,Aq,K,opt={}){const F=clip.fk(fr);const g={},P={};const D=b=>F.R[clip.id[MAP[b]]].clone().multiply(clip.rest.R[clip.id[MAP[b]]].clone().invert());
 const s=0.855;const h=F.T[clip.id.Hips].clone().sub(clip.rest.T[clip.id.Hips]).multiplyScalar(s);if(!opt.root){h.x=0;h.z=0;}
 g.root=new Q();P.root=new V();for(let i=1;i<X.BONES.length;i++){const b=X.BONES[i];g[b]=D(b).multiply(Aq[b]);}
 const pos=(b)=>{const p=X.BONES[X.BONE_PARENT[X.BONES.indexOf(b)]];const o=yr[b].clone().sub(yr[p]);P[b]=b==='hips'?yr.hips.clone().add(h):o.applyQuaternion(g[p]).add(P[p]);};
 X.BONES.slice(1).forEach(pos);
 g.elbowR=aim(g.shoulderR,yr.wristR.clone().sub(yr.elbowR),P.wristR.clone().sub(P.elbowR));g.elbowL=aim(g.shoulderL,yr.wristL.clone().sub(yr.elbowL),P.wristL.clone().sub(P.elbowL));const gun=GUN[opt.gun||'ar'];const gR=D('wristR').multiply(K);if(opt.turn){const c=g.chest;gR.premultiply(c.clone().multiply(new Q().setFromEuler(new THREE.Euler(...opt.turn,'YXZ'))).multiply(c.clone().invert()));}g.wristR=gR.clone().multiply(HR);const pole=new V(...(opt.pole||[-0.6,-1,-0.35]));
 if(opt.push&&!opt.ready){const T=P.wristR.clone().add(new V(...opt.push).applyQuaternion(g.chest));const r=twoBone(P.shoulderR,0.2849,0.2733,T,pole.clone().applyQuaternion(g.chest));g.shoulderR=aim(g.shoulderR,yr.elbowR.clone().sub(yr.shoulderR),r.E.clone().sub(P.shoulderR));g.elbowR=aim(g.shoulderR,yr.wristR.clone().sub(yr.elbowR),r.W.clone().sub(r.E));P.elbowR=r.E;P.wristR=r.W;}
 let ready=null;if(opt.ready){const [tx,ty,tz]=opt.turn||[0,0,0],[px,py,pz]=opt.push||[0,0,0];ready=new Q().setFromEuler(new THREE.Euler(0.5+tx,0.62+ty,-0.12+tz,'YXZ'));const T=new V(-0.13+px,1.045+py,0.27+pz).add(P.chest.clone().sub(yr.chest));g.wristR=ready.clone().multiply(HR);const W=T.sub(new V(...PALM.R).applyQuaternion(g.wristR));const r=twoBone(P.shoulderR,0.2849,0.2733,W,opt.pole?pole:new V(-0.8,-1,-0.5));g.shoulderR=aim(new Q(),yr.elbowR.clone().sub(yr.shoulderR),r.E.clone().sub(P.shoulderR));g.elbowR=aim(g.shoulderR,yr.wristR.clone().sub(yr.elbowR),r.W.clone().sub(r.E));P.elbowR=r.E;P.wristR=r.W;gR.copy(ready);}
 // gun pos: grip at palm centre. palm centre local: 0.075 along -Y, 0.03 to palm(+X)
 const palm=new V(...PALM.R).applyQuaternion(g.wristR).add(P.wristR);
 const toW=(pt)=>new V(...pt).sub(new V(...gun.grip)).multiplyScalar(gun.k).applyQuaternion(G0).applyQuaternion(gR).add(palm);
 let over=0;if(opt.ik!==false){const lh=gR.clone().multiply(HL);const T=toW(gun.fore).sub(new V(...PALM.L).applyQuaternion(lh));const r=twoBone(P.shoulderL,0.2849,0.2733,T,new V(0.5,-1,0).applyQuaternion(g.chest));over=r.over;
  g.shoulderL=aim(g.shoulderL,yr.elbowL.clone().sub(yr.shoulderL),r.E.clone().sub(P.shoulderL));g.elbowL=aim(g.shoulderL,yr.wristL.clone().sub(yr.elbowL),r.W.clone().sub(r.E));g.wristL=lh;P.elbowL=r.E;P.wristL=r.W;}
 return{g,P,gR,palm,toW,over,gun,F};}
function skin(rig,fr,yr){const g=rig.mesh.geometry,p=g.attributes.position,n=g.attributes.normal,si=g.attributes.skinIndex,sw=g.attributes.skinWeight,c=g.attributes.color;const M=X.BONES.map(b=>new M4().compose(fr.P[b],fr.g[b],new V(1,1,1)).multiply(new M4().makeTranslation(-yr[b].x,-yr[b].y,-yr[b].z)));
 const tris=[];const v=new V(),o=new V(),t=new V();for(let i=0;i<p.count;i+=3){const T=[];let nn=new V();for(let k=0;k<3;k++){o.set(0,0,0);v.fromBufferAttribute(p,i+k);for(let w=0;w<2;w++){const wt=[sw.getX(i+k),sw.getY(i+k)][w];if(wt)o.addScaledVector(t.copy(v).applyMatrix4(M[[si.getX(i+k),si.getY(i+k)][w]]),wt);}T.push(o.clone());}
  tris.push({T,col:[c.getX(i),c.getY(i),c.getZ(i)]});}return tris;}
function gunTris(fr){const out=[];for(const l of Object.values(Guns.build[fr.gun.name]().parts))for(const t of l)out.push({T:t.p.map(p=>fr.toW(p.toArray())),col:[t.c.r,t.c.g,t.c.b]});return out;}
function raster(W,H,bg=[0.55,0.62,0.7]){const buf=new Float32Array(W*H*3),z=new Float32Array(W*H).fill(1e9);for(let i=0;i<W*H;i++)buf.set(bg,i*3);const Ld=new V(0.4,0.8,0.5).normalize();
 return{W,H,buf,draw(tris,cam){for(const t of tris){const a=t.T.map(p=>cam(p));if(a.some(p=>p[2]<0.02))continue;const N=new V().crossVectors(t.T[1].clone().sub(t.T[0]),t.T[2].clone().sub(t.T[0]));if(!N.lengthSq())continue;N.normalize();const sh=0.45+0.55*Math.max(0,N.dot(Ld))+0.08*N.y;const ar=(a[1][0]-a[0][0])*(a[2][1]-a[0][1])-(a[2][0]-a[0][0])*(a[1][1]-a[0][1]);if(Math.abs(ar)<1e-9||(t.cull!==false&&ar>0))continue;
  const x0=Math.max(0,Math.floor(Math.min(a[0][0],a[1][0],a[2][0]))),x1=Math.min(W-1,Math.ceil(Math.max(a[0][0],a[1][0],a[2][0]))),y0=Math.max(0,Math.floor(Math.min(a[0][1],a[1][1],a[2][1]))),y1=Math.min(H-1,Math.ceil(Math.max(a[0][1],a[1][1],a[2][1])));
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const px=x+.5,py=y+.5;const w0=((a[1][0]-px)*(a[2][1]-py)-(a[2][0]-px)*(a[1][1]-py))/ar,w1=((a[2][0]-px)*(a[0][1]-py)-(a[0][0]-px)*(a[2][1]-py))/ar,w2=1-w0-w1;if(w0<0||w1<0||w2<0)continue;const d=1/(w0/a[0][2]+w1/a[1][2]+w2/a[2][2]);const i=y*W+x;if(d<z[i]){z[i]=d;buf[i*3]=t.col[0]*sh;buf[i*3+1]=t.col[1]*sh;buf[i*3+2]=t.col[2]*sh;}}}},
 ppm(f){const o=Buffer.alloc(W*H*3);for(let i=0;i<o.length;i++)o[i]=Math.max(0,Math.min(255,255*Math.pow(Math.max(0,buf[i]),1/2.2)));require('fs').writeFileSync(f,Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`),o]));}};}
const persp=(eye,tgt,fovV,W,H,ox=0,up=new V(0,1,0))=>{const f=tgt.clone().sub(eye).normalize(),r=new V().crossVectors(f,up).normalize(),u=new V().crossVectors(r,f);const k=H/2/Math.tan(fovV*Math.PI/360);return p=>{const d=p.clone().sub(eye);const z=d.dot(f);return[ox+W/2+d.dot(r)/z*k,H/2-d.dot(u)/z*k,z];};};
module.exports={makeYeti,PALM,basis,L,GUN,makeK,bakeFrame,skin,gunTris,raster,persp,HR,HL,G0,twoBone,aim};
