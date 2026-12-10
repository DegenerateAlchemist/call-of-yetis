import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import type { WeaponId } from '../../shared/types';
import rig from '../actors/yetiRig.json';
import { AR_SIGHT_HEIGHT, createGun, gunPoint, type Gun } from '../actors/guns';
import type { GameAssets } from '../core/assets';

type Side = 'L' | 'R';
const ARM = ['shoulder', 'elbow', 'wrist'] as const;

/**
 * Yeti arms solved from the gun every frame, so recoil, sway and reloads move the hands too.
 * Everything here lives in "body space": +z ahead, +x to the body's left, y up, origin at the eye.
 */
const POSE = {
  ar: { hip: new Vector3(-0.17, -0.245, 0.47), ads: new Vector3(0, -AR_SIGHT_HEIGHT, 0.36), yaw: 0.07 },
  sniper: { hip: new Vector3(-0.17, -0.225, 0.42), ads: new Vector3(-0.02, -0.17, 0.3), yaw: 0.055 },
};
const SHOULDER = { R: new Vector3(-0.27, -0.47, 0.1), L: new Vector3(0.12, -0.5, 0.34) };
const POLE = { R: new Vector3(-0.7, -1, 0), L: new Vector3(0.75, -1, 0) };
const REST = Object.fromEntries(Object.entries(rig.rest).map(([k, v]) => [k, Vector3.FromArray(v)])) as Record<string, Vector3>;
const HAND = { R: Quaternion.FromArray(rig.handRInGun), L: Quaternion.FromArray(rig.handLInGun) };
const PALM = { R: Vector3.FromArray(rig.palmR), L: Vector3.FromArray(rig.palmL) };

const rotate = (v: Vector3, q: Quaternion) => v.applyRotationQuaternion(q);
const between = (from: Vector3, to: Vector3) => {
  const q = new Quaternion();
  Quaternion.FromUnitVectorsToRef(from.normalizeToNew(), to.normalizeToNew(), q);
  return q;
};
const bell = (t: number, a: number, b: number) => (t <= a || t >= b ? 0 : Math.sin(((t - a) / (b - a)) * Math.PI));
const ease = (t: number) => t * t * (3 - 2 * t);

export interface ViewState {
  ads: number;
  sprint: number;
  /** walk cycle phase in radians */
  bob: number;
  moving: number;
  swayX: number;
  swayY: number;
  recoil: number;
  /** 0..1 while reloading, otherwise null */
  reload: number | null;
  /** 0 = put away, 1 = up */
  raise: number;
}

export class Viewmodel {
  private readonly root: TransformNode;
  private readonly guns: Record<WeaponId, Gun>;
  private readonly bones = new Map<string, TransformNode>();
  private readonly flash: Mesh;
  private readonly flashLight: PointLight;
  private readonly light: HemisphericLight;
  private armsLook = -1;
  private weapon: WeaponId = 'ar';
  private flashUntil = 0;
  private glacier = false;
  private readonly gunOriginals = new Map<PBRMaterial, { albedo: Color3; emissive: Color3; metallic: number | null; roughness: number | null; clearCoat: boolean }>();

  constructor(private readonly scene: Scene, private readonly assets: GameAssets, camera: TargetCamera) {
    this.root = new TransformNode('viewmodel', scene);
    this.root.parent = camera;
    this.root.rotation.y = Math.PI;
    this.guns = { ar: createGun(assets, 'ar', 'vm_ar', scene, true), sniper: createGun(assets, 'sniper', 'vm_sniper', scene, true) };
    this.light = new HemisphericLight('vm_light', new Vector3(-0.3, 1, -0.4), scene);
    this.light.diffuse = new Color3(1, 0.86, 0.7);
    this.light.groundColor = new Color3(0.36, 0.42, 0.62);
    this.light.specular = new Color3(0.5, 0.42, 0.34);
    this.light.intensity = 0.18;
    this.light.includedOnlyMeshes = [];
    for (const g of Object.values(this.guns)) {
      g.root.parent = this.root;
      g.meshes.forEach((m) => {
        this.adopt(m);
        // Clone shared PBR gun materials so Glacier skin only affects the local viewmodel.
        if (m.material instanceof PBRMaterial && !m.name.endsWith('_dot')) {
          const cloned = m.material.clone(`${m.name}_vmMat`);
          m.material = cloned;
          this.gunOriginals.set(cloned, {
            albedo: cloned.albedoColor.clone(),
            emissive: cloned.emissiveColor.clone(),
            metallic: cloned.metallic,
            roughness: cloned.roughness,
            clearCoat: cloned.clearCoat.isEnabled,
          });
        }
      });
    }

    this.flash = MeshBuilder.CreatePlane('vm_flash', { size: 0.3 }, scene);
    const fm = new StandardMaterial('vm_flashMat', scene);
    fm.disableLighting = true;
    fm.emissiveColor = Color3.FromHexString('#FFD98A');
    fm.backFaceCulling = false;
    this.flash.material = fm;
    const star = [];
    const idx = [];
    for (let i = 0; i < 12; i++) {
      const r = i % 2 ? 0.045 : 0.15, a = (i / 12) * Math.PI * 2;
      star.push(Math.cos(a) * r, Math.sin(a) * r, 0);
      idx.push(12, i, (i + 1) % 12);
    }
    star.push(0, 0, 0);
    this.flash.setVerticesData('position', star);
    this.flash.setVerticesData('normal', star.map((_, i) => (i % 3 === 2 ? 1 : 0)));
    this.flash.setIndices(idx);
    this.flash.parent = this.root;
    this.adopt(this.flash);
    this.flash.setEnabled(false);
    this.flashLight = new PointLight('vm_flashLight', new Vector3(0, 0, 0.8), scene);
    this.flashLight.parent = this.root;
    this.flashLight.diffuse = new Color3(1, 0.7, 0.35);
    this.flashLight.range = 9;
    this.flashLight.intensity = 0;
    this.setWeapon('ar');
    this.setVisible(false);
  }

  async setLook(look: number) {
    if (look === this.armsLook) return;
    this.armsLook = look;
    const container = await this.assets.arms(look);
    if (look !== this.armsLook || this.scene.isDisposed) return container.dispose();
    for (const old of this.bones.values()) old.dispose();
    this.bones.clear();
    container.addAllToScene();
    for (const side of ['L', 'R'] as Side[])
      for (const part of ARM) {
        const mesh = this.scene.getMeshByName(`arm_${part}${side}`) as AbstractMesh | null;
        if (!mesh) continue;
        const bone = new TransformNode(`vm_${part}${side}`, this.scene);
        bone.parent = this.root;
        // the mesh keeps its own transform, which undoes vertex compression
        mesh.parent = bone;
        mesh.name = `vm_mesh_${part}${side}`;
        this.adopt(mesh);
        if (mesh.material instanceof PBRMaterial) {
          mesh.material.specularIntensity = 0.3;
          mesh.material.albedoColor = new Color3(0.74, 0.74, 0.76);
        }
        this.bones.set(part + side, bone);
      }
  }

  /** Drawn after the world with its own depth, so it never pokes through walls. */
  private adopt(mesh: AbstractMesh) {
    mesh.renderingGroupId = 1;
    mesh.isPickable = false;
    mesh.applyFog = false;
    mesh.alwaysSelectAsActiveMesh = true;
    this.light.includedOnlyMeshes.push(mesh);
  }

  setWeapon(weapon: WeaponId) {
    this.weapon = weapon;
    this.guns.ar.root.setEnabled(weapon === 'ar');
    this.guns.sniper.root.setEnabled(weapon === 'sniper');
  }

  /** Applies or removes the icy cyan/crystalline Glacier Weapon Skin on first-person weapons. */
  setGlacierSkin(enabled: boolean) {
    if (enabled === this.glacier) return;
    this.glacier = enabled;
    for (const [mat, orig] of this.gunOriginals) {
      if (enabled) {
        mat.albedoColor = new Color3(0.45, 0.91, 1.0);
        mat.emissiveColor = new Color3(0.06, 0.28, 0.4);
        mat.metallic = 0.72;
        mat.roughness = 0.16;
        mat.clearCoat.isEnabled = true;
        mat.clearCoat.intensity = 1.0;
        mat.clearCoat.roughness = 0.08;
      } else {
        mat.albedoColor = orig.albedo.clone();
        mat.emissiveColor = orig.emissive.clone();
        mat.metallic = orig.metallic;
        mat.roughness = orig.roughness;
        mat.clearCoat.isEnabled = orig.clearCoat;
      }
    }
    this.light.diffuse = enabled ? new Color3(0.72, 0.94, 1.0) : new Color3(1, 0.86, 0.7);
    this.light.specular = enabled ? new Color3(0.45, 0.88, 1.0) : new Color3(0.5, 0.42, 0.34);
  }

  setVisible(visible: boolean) {
    this.root.setEnabled(visible);
    if (!visible) this.flashLight.intensity = 0;
  }

  fire(now: number) {
    this.flashUntil = now + 45;
    this.flash.rotation.z = Math.random() * 6;
    this.flash.scaling.setAll(0.75 + Math.random() * 0.5);
  }

  update(now: number, s: ViewState) {
    const pose = POSE[this.weapon], gun = this.guns[this.weapon];
    const hip = 1 - s.ads;
    const r = s.reload;
    const lower = r === null ? 0 : ease(Math.min(1, r / 0.18)) * (1 - ease(Math.max(0, (r - 0.82) / 0.18)));
    const rack = r === null ? 0 : bell(r, 0.68, 0.84);

    const at = Vector3.Lerp(pose.hip, pose.ads, ease(s.ads));
    at.x += Math.sin(s.bob) * 0.011 * s.moving * (0.15 + hip) - s.swayX;
    at.y += -Math.abs(Math.cos(s.bob)) * 0.012 * s.moving * (0.15 + hip) + s.swayY - lower * 0.045 - (1 - s.raise) * 0.42;
    at.z -= s.recoil * (1.5 + hip) + rack * 0.02;
    at.addInPlaceFromFloats(s.sprint * 0.07, -s.sprint * 0.035, -s.sprint * 0.04);
    const pitch = -s.recoil * (0.8 + hip * 1.5) - lower * 0.3 + (1 - s.raise) * 0.7 + s.sprint * 0.32;
    const yaw = pose.yaw * hip + s.sprint * 0.75 + lower * 0.22 - s.swayX * 0.9;
    const roll = lower * 0.5 - s.sprint * 0.22 + Math.sin(s.bob) * 0.012 * s.moving * hip;
    const aim = Quaternion.RotationYawPitchRoll(yaw, pitch, roll);
    gun.root.position.copyFrom(at);
    gun.root.rotationQuaternion = aim;

    // right hand on the grip, left hand on the fore-end except while it swaps the magazine
    const rightRot = aim.multiply(HAND.R);
    const right = at.subtract(rotate(PALM.R, rightRot));
    const leftRot = aim.multiply(HAND.L);
    const fore = at.add(rotate(gunPoint(this.weapon, 'fore'), aim)).subtract(rotate(PALM.L, leftRot));
    const reach = r === null ? 0 : ease(Math.min(1, Math.max(0, (r - 0.12) / 0.16))) * (1 - ease(Math.min(1, Math.max(0, (r - 0.5) / 0.14))));
    const left = Vector3.Lerp(fore, new Vector3(0.16, -0.5, 0.26), reach);
    this.solve('R', right, rightRot);
    this.solve('L', left, leftRot);

    const lit = now < this.flashUntil;
    this.flash.setEnabled(lit);
    this.flashLight.intensity = lit ? 26 : 0;
    if (lit) this.flash.position.copyFrom(at.add(rotate(gunPoint(this.weapon, 'muzzle'), aim)));
  }

  private solve(side: Side, wrist: Vector3, hand: Quaternion) {
    const upper = this.bones.get(`shoulder${side}`), fore = this.bones.get(`elbow${side}`), mitt = this.bones.get(`wrist${side}`);
    if (!upper || !fore || !mitt) return;
    const s = SHOULDER[side];
    const upperRest = REST[`elbow${side}`].subtract(REST[`shoulder${side}`]), foreRest = REST[`wrist${side}`].subtract(REST[`elbow${side}`]);
    const l1 = upperRest.length(), l2 = foreRest.length();
    const to = wrist.subtract(s);
    const d = Math.min(to.length(), (l1 + l2) * 0.995);
    to.normalize();
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const pole = POLE[side].subtract(to.scale(Vector3.Dot(POLE[side], to))).normalize();
    const elbow = s.add(to.scale(a)).add(pole.scale(h));
    const end = s.add(to.scale(d));
    upper.position.copyFrom(s);
    upper.rotationQuaternion = between(upperRest, elbow.subtract(s));
    fore.position.copyFrom(elbow);
    fore.rotationQuaternion = between(foreRest, end.subtract(elbow));
    mitt.position.copyFrom(end);
    mitt.rotationQuaternion = hand;
  }
}
