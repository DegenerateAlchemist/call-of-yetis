const {THREE,X,LOOKS}=require('./looks.cjs');const fs=require('fs');
const V=THREE.Vector3,Q=THREE.Quaternion;
const path=require('path');const A=path.join(__dirname,'../../public/assets/models/');const CLIPS=path.join(__dirname,'clips/');
function glb(p){const b=fs.readFileSync(p);let o=12,j,bin;while(o<b.length){const l=b.readUInt32LE(o),t=b.readUInt32LE(o+4);o+=8;if(t===0x4E4F534A)j=JSON.parse(b.slice(o,o+l).toString());else bin=b.slice(o,o+l);o+=l;}
 const acc=i=>{const a=j.accessors[i],bv=j.bufferViews[a.bufferView],n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type];const off=(bv.byteOffset||0)+(a.byteOffset||0);const T={5126:[Float32Array,4],5123:[Uint16Array,2],5125:[Uint32Array,4],5121:[Uint8Array,1]}[a.componentType];return new T[0](bin.buffer.slice(bin.byteOffset+off,bin.byteOffset+off+a.count*n*T[1]));};return{j,acc};}
const MAP={hips:'Hips',spine:'Spine',chest:'Spine2',neck:'Neck',head:'Head',shoulderL:'LeftArm',elbowL:'LeftForeArm',wristL:'LeftHand',shoulderR:'RightArm',elbowR:'RightForeArm',wristR:'RightHand',hipL:'LeftUpLeg',kneeL:'LeftLeg',ankleL:'LeftFoot',hipR:'RightUpLeg',kneeR:'RightLeg',ankleR:'RightFoot'};
const SEG={shoulderL:['elbowL','LeftForeArm'],elbowL:['wristL','LeftHand'],shoulderR:['elbowR','RightForeArm'],elbowR:['wristR','RightHand'],hipL:['kneeL','LeftLeg'],kneeL:['ankleL','LeftFoot'],hipR:['kneeR','RightLeg'],kneeR:['ankleR','RightFoot']};
function loadClip(name){const {j,acc}=glb(CLIPS+name+'.glb');const N=j.nodes,par=Array(N.length).fill(-1);N.forEach((n,i)=>(n.children||[]).forEach(c=>par[c]=i));
 const id={};N.forEach((n,i)=>id[(n.name||'').replace(/^mixamorig:?/,'')]=i);
 const an=j.animations[0];const tr={};let times;for(const c of an.channels){const s=an.samplers[c.sampler];times=acc(s.input);(tr[c.target.node]=tr[c.target.node]||{})[c.target.path]=acc(s.output);}
 const fk=(f)=>{const R=[],T=[];const go=i=>{if(R[i])return;const n=N[i];const t=tr[i]||{};const q=(f>=0&&t.rotation)?new Q().fromArray(t.rotation,f*4):new Q().fromArray(n.rotation||[0,0,0,1]);const p=(f>=0&&t.translation)?new V().fromArray(t.translation,f*3):new V().fromArray(n.translation||[0,0,0]);q.normalize();if(par[i]<0){R[i]=q;T[i]=p;}else{go(par[i]);R[i]=R[par[i]].clone().multiply(q);T[i]=p.applyQuaternion(R[par[i]]).add(T[par[i]]);}};N.forEach((_,i)=>go(i));return{R,T};};
 return{name,times,id,fk,rest:fk(-1),n:times.length};}
function yetiRest(rig){const r={};rig.mesh.updateMatrixWorld(true);for(const n of X.BONES)r[n]=rig.bones[n].getWorldPosition(new V());return r;}
function align(clip,yr){const Aq={};for(const b of X.BONES)Aq[b]=new Q();
 for(const b in SEG){const d1=yr[SEG[b][0]].clone().sub(yr[b]).normalize();const d2=clip.rest.T[clip.id[SEG[b][1]]].clone().sub(clip.rest.T[clip.id[MAP[b]]]).normalize();Aq[b].setFromUnitVectors(d1,d2);}
 Aq.wristL.copy(Aq.elbowL);Aq.wristR.copy(Aq.elbowR);return Aq;}
module.exports={THREE,X,LOOKS,V,Q,A,glb,MAP,SEG,loadClip,yetiRest,align};
