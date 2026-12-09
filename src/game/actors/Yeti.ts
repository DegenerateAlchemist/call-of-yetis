import { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import type { WeaponId } from '../../shared/types';
import type { GameAssets } from '../core/assets';
import { createGun, type Gun } from './guns';
import rig from './yetiRig.json';

export type ClipName =
  | 'Rifle_Aiming_Idle' | 'Idle_Crouching_Aiming' | 'Crouch_Walking' | 'Run_Forward' | 'Backwards_Rifle_Run' | 'Strafe_Left' | 'Strafe_Right'
  | 'Rifle_Jump' | 'Reloading' | 'Hit_Reaction' | 'Death' | 'Death_From_Front_Headshot' | 'Crouch_Death' | 'Happy_Idle' | 'Defeated' | 'Ready_Idle';

/** dusk blue: a black line breaks up into splinters along the fur */
const OUTLINE = '#34415F';
let serial = 0;

/** One animated yeti holding a gun. Its root stands on the ground and faces +z at rotation 0. */
export class Yeti {
  readonly root: TransformNode;
  readonly body: Mesh[] = [];
  private readonly clips = new Map<string, AnimationGroup>();
  private readonly hand: TransformNode;
  private gun: Gun | null = null;
  private sided = false;
  private readonly bones: Map<string, TransformNode>;
  private current: AnimationGroup | null = null;

  constructor(private readonly assets: GameAssets, look: number, weapon: WeaponId, private readonly scene: Scene) {
    const id = `yeti${serial++}`;
    this.root = new TransformNode(id, scene);
    const copy = assets.yetis[look].instantiateModelsToScene((n) => `${id}_${n}`, false, { doNotInstantiate: true });
    const nodes = new Map<string, TransformNode>();
    this.bones = nodes;
    for (const r of copy.rootNodes) {
      r.parent = this.root;
      for (const n of [r as TransformNode, ...(r as TransformNode).getChildTransformNodes(false)]) nodes.set(n.name.slice(id.length + 1), n);
      for (const m of r.getChildMeshes(false)) if (m instanceof Mesh && m.getTotalVertices() > 0) this.body.push(m);
    }
    for (const m of this.body) {
      m.isPickable = false;
      m.alwaysSelectAsActiveMesh = false;
      m.receiveShadows = true;
      // skinned bounds stay in the rest pose, so give them room to move
      m.setBoundingInfo(m.getBoundingInfo());
      m.getBoundingInfo().scale(1.6);
      m.renderOutline = true;
      m.outlineColor = Color3.FromHexString(OUTLINE).toLinearSpace();
      m.outlineWidth = 0.004;
      if (m.material instanceof PBRMaterial) m.material.specularIntensity = 0.4;
    }
    this.hand = nodes.get('wristR')!;
    for (const source of assets.clips.animationGroups) {
      const clip = source.clone(`${id}_${source.name}`, (t: TransformNode) => nodes.get(t.name) ?? t);
      clip.enableBlending = true;
      clip.blendingSpeed = 0.14;
      this.clips.set(source.name, clip);
    }
    this.setWeapon(weapon);
  }

  get meshes(): Mesh[] {
    return [...this.body, ...(this.gun?.meshes ?? [])];
  }

  setWeapon(weapon: WeaponId) {
    this.gun?.root.dispose();
    this.gun = createGun(this.assets, weapon, `${this.root.name}_gun`, this.scene);
    this.gun.root.parent = this.hand;
    this.gun.root.position = Vector3.FromArray(rig.palmR);
    this.gun.root.rotationQuaternion = Quaternion.FromArray(rig.gunInHandR);
  }

  play(name: ClipName, { loop = true, speed = 1, restart = false } = {}) {
    const next = this.clips.get(name);
    if (!next) return;
    if (next === this.current && !restart) {
      next.speedRatio = speed;
      return;
    }
    this.current?.stop();
    next.start(loop, speed);
    this.current = next;
  }

  /** Gun held low, waiting. The clip bounces along to music: slowed right down it is only a shift of weight. */
  standReady() {
    this.play('Ready_Idle', { speed: 0.14, restart: true });
  }

  /** Keeps the head up while standing ready. Call after the clips are evaluated. */
  level() {
    this.bone('neck').rotationQuaternion = Quaternion.RotationYawPitchRoll(0, 0.04, 0);
    this.bone('head').rotationQuaternion = Quaternion.RotationYawPitchRoll(0, -0.04, 0);
  }

  /** Leaves every bone where it is, for someone else to move. */
  release() {
    this.current?.stop();
    this.current = null;
  }

  bone(name: string): TransformNode {
    return this.bones.get(name)!;
  }

  showGun(on: boolean) {
    this.gun?.root.setEnabled(on);
  }

  /** Team colour of the outline, or null for the plain one. */
  setSide(color: string | null) {
    this.sided = color !== null;
    for (const m of this.body) m.outlineColor = Color3.FromHexString(color ?? OUTLINE);
  }

  /** Thicker lines far away, so a yeti is still a shape against the snow at 30 m. */
  setOutline(distance: number) {
    const width = this.sided ? Math.max(0.016, Math.min(0.075, distance * 0.0034)) : Math.max(0.003, Math.min(0.045, distance * 0.0013));
    for (const m of this.body) m.outlineWidth = width;
  }

  dispose() {
    for (const c of this.clips.values()) c.dispose();
    this.gun?.root.dispose();
    this.root.dispose(false, false);
  }
}
