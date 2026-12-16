import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { ClipName, Yeti } from '../actors/Yeti';
import { soundFX } from '../sound';
import { Mouth } from './Mouth';

/** Arm directions in the yeti's own frame: x to its left, y up, z ahead. */
type Arm = [upper: [number, number, number], fore: [number, number, number]];
const POSES = {
  point: { r: [[-0.3, -0.25, 1], [-0.05, 0.12, 1]] },
  hold: { r: [[-0.45, -0.55, 0.7], [0.1, 0.95, 0.4]] },
  press: { r: [[-0.15, -0.75, 0.75], [0.1, -0.35, 1]] },
  reach: { r: [[-0.1, -0.7, 0.7], [0.1, -0.85, 0.5]], l: [[0.25, -0.9, 0.35], [0, -0.6, 0.8]] },
  offer: { r: [[-0.35, -0.75, 0.55], [-0.35, 0.05, 1]] },
  shrug: { r: [[-0.4, -0.9, 0.2], [-0.75, 0.25, 0.6]], l: [[0.4, -0.9, 0.2], [0.75, 0.25, 0.6]] },
  akimbo: { r: [[-0.8, -0.65, -0.15], [0.55, -0.6, 0.35]], l: [[0.8, -0.65, -0.15], [-0.55, -0.6, 0.35]] },
  cheer: { r: [[-0.5, 0.8, 0.15], [-0.05, 1, 0.1]], l: [[0.5, 0.8, 0.15], [0.05, 1, 0.1]] },
  /** a shake of the head; the arms stay as they are */
  no: {},
} satisfies Record<string, { r?: Arm; l?: Arm }>;
export type Gesture = keyof typeof POSES;

/** `Stand` is not a baked clip: a calm stance worked out below, just breath and a slow shift of weight. */
export type Stance = ClipName | 'Stand';
const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'shoulderL', 'elbowL', 'wristL', 'shoulderR', 'elbowR', 'wristR', 'hipL', 'kneeL', 'ankleL', 'hipR', 'kneeR', 'ankleR'];
/** How far a head turns on its body, in radians, and how fast at most. Whatever is further round than BEHIND is ignored. */
const HEAD = { yaw: 0.72, up: 0.28, down: 0.42, speed: 2.6, behind: 2.1 };
const turn = (x: number, y = 0, z = 0) => Quaternion.RotationYawPitchRoll(y, x, z);

const REST = { shoulder: 0.044, elbow: 0.024 };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const towards = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));

/** A yeti that takes direction: walks, looks, gestures and talks on top of its baked clips. */
export class Actor {
  private path: Vector3[] = [];
  private speed = 0;
  private stride = 0;
  private walking = 0;
  private yaw: number;
  private heading: number;
  private gesture: Gesture | null = null;
  private arms = 0;
  private armPose: { r?: Arm; l?: Arm } = {};
  private headYaw = 0;
  private headPitch = 0;
  private lookAt: Vector3 | null = null;
  private talkUntil = 0;
  private recorded = false;
  private talk = 0;
  private shake = 0;
  private readonly phase = Math.random() * 9;
  private clip: Stance = 'Stand';
  private readonly mouth: Mouth;
  private open = 0;
  private wide = 0.5;
  private readonly hips: Vector3;
  /** the pose being left behind on the way to standing */
  private readonly before = new Map<string, Quaternion>();
  private hipsBefore: Vector3;
  private settle = 1;

  constructor(readonly yeti: Yeti, at: [number, number], yaw: number, gun: boolean) {
    yeti.root.position.set(at[0], 0, at[1]);
    this.yaw = this.heading = yaw;
    this.hips = yeti.bone('hips').position.clone();
    this.hipsBefore = this.hips.clone();
    this.mouth = new Mouth(yeti.bone('head'), yeti.root.getScene());
    this.setClip(gun ? 'Ready_Idle' : 'Stand', gun, true);
  }

  get head(): Vector3 {
    return this.yeti.root.position.add(new Vector3(0, 1.6, 0));
  }

  get hand(): TransformNode {
    return this.yeti.bone('wristR');
  }

  setClip(clip: Stance, gun: boolean, loop: boolean) {
    const was = this.clip;
    this.clip = clip;
    this.yeti.showGun(gun);
    if (clip === 'Stand') {
      if (was === 'Stand') return;
      this.yeti.release();
      for (const b of BONES) this.before.set(b, (this.yeti.bone(b).rotationQuaternion ?? Quaternion.Identity()).clone());
      this.hipsBefore = this.yeti.bone('hips').position.clone();
      this.settle = 0;
      return;
    }
    if (clip === 'Ready_Idle') this.yeti.standReady();
    else this.yeti.play(clip, { loop, speed: 0.9 + (this.phase % 1) * 0.2, restart: true });
  }

  put(at: [number, number], facing: Vector3) {
    this.path = [];
    this.walking = 0;
    this.yeti.root.position.set(at[0], 0, at[1]);
    this.face(facing);
    this.yaw = this.heading;
  }

  walk(path: Vector3[], speed: number) {
    this.path = path;
    this.speed = speed;
  }

  face(at: Vector3) {
    this.heading = Math.atan2(at.x - this.yeti.root.position.x, at.z - this.yeti.root.position.z);
  }

  look(at: Vector3 | null) {
    this.lookAt = at;
  }

  /** `recorded` when a voice is playing for the lips to follow. */
  say(until: number, recorded: boolean) {
    this.talkUntil = until;
    this.recorded = recorded;
  }

  act(gesture: Gesture | null) {
    this.gesture = gesture;
    if (gesture && gesture !== 'no') this.armPose = POSES[gesture];
  }

  /** Moves the body. Call before the clips are evaluated. */
  move(dt: number) {
    const root = this.yeti.root, next = this.path[0];
    if (next) {
      const d = next.subtract(root.position);
      d.y = 0;
      const left = d.length();
      if (left < 0.12) this.path.shift();
      else {
        this.heading = Math.atan2(d.x, d.z);
        const step = Math.min(left, this.speed * dt * Math.max(0.2, Math.cos(wrap(this.heading - this.yaw))));
        root.position.addInPlace(d.scale(step / left));
        this.stride += (step / 1.25) * Math.PI;
      }
    }
    this.walking = towards(this.walking, this.path.length ? 1 : 0, 9, dt);
    this.yaw += wrap(this.heading - this.yaw) * (1 - Math.exp(-(this.path.length ? 7 : 4.5) * dt));
    root.rotation.y = this.yaw;
    root.position.y = -Math.abs(Math.sin(this.stride)) * 0.028 * this.walking;
  }

  /** Standing at ease: feet planted, arms loose, breathing. Sets every bone, so nothing carries over between frames. */
  private stand(now: number, dt: number) {
    const breath = Math.sin(now * 1.55 + this.phase), sway = Math.sin(now * 0.42 + this.phase * 1.7), lean = sway * 0.016;
    const pose: Record<string, Quaternion> = {
      hips: turn(0, 0, lean), spine: turn(0.02 + breath * 0.006, 0, -lean * 0.8), chest: turn(0.02 - breath * 0.012, 0, -lean * 0.4), neck: turn(0.03), head: turn(-0.05 + breath * 0.006),
      shoulderL: turn(0.02 - breath * 0.012, 0, 0.035 + breath * 0.008), shoulderR: turn(0.05 - breath * 0.012, 0, -0.035 - breath * 0.008),
      elbowL: turn(-0.24 - breath * 0.012), elbowR: turn(-0.19 - breath * 0.012), wristL: turn(-0.06), wristR: turn(-0.06),
      hipL: turn(-0.03, 0.12, -lean), hipR: turn(-0.03, -0.1, -lean), kneeL: turn(0.06), kneeR: turn(0.06), ankleL: turn(-0.03), ankleR: turn(-0.03),
    };
    this.settle = Math.min(1, this.settle + dt / 0.4);
    const w = this.settle * this.settle * (3 - 2 * this.settle);
    for (const b of BONES) this.yeti.bone(b).rotationQuaternion = w < 1 ? Quaternion.Slerp(this.before.get(b) ?? pose[b], pose[b], w) : pose[b];
    this.yeti.bone('hips').position.copyFrom(Vector3.Lerp(this.hipsBefore, this.hips, w));
  }

  /** Adds the acting to the pose the clip left behind. Call after the clips are evaluated. */
  pose(now: number, dt: number) {
    const bone = (name: string) => this.yeti.bone(name);
    const add = (name: string, x: number, y: number, z: number) => { const n = bone(name); n.rotationQuaternion = (n.rotationQuaternion ?? Quaternion.Identity()).multiply(Quaternion.RotationYawPitchRoll(y, x, z)); };
    const blend = (name: string, q: Quaternion, w: number) => { const n = bone(name); n.rotationQuaternion = Quaternion.Slerp(n.rotationQuaternion ?? Quaternion.Identity(), q, w); };

    if (this.clip === 'Stand') this.stand(now, dt);
    else if (this.clip === 'Ready_Idle') this.yeti.level();
    if (this.walking > 0.01) {
      const w = this.walking, s = Math.sin(this.stride), c = Math.cos(this.stride), reach = 0.2 + this.speed * 0.13;
      const pitch = (a: number) => Quaternion.RotationYawPitchRoll(0, a, 0);
      for (const [side, k, lift] of [['L', s, c], ['R', -s, -c]] as const) {
        const bend = Math.max(0, lift) * 0.95 + 0.1;
        blend(`hip${side}`, pitch(-k * reach - bend * 0.32), w);
        blend(`knee${side}`, pitch(bend), w);
        blend(`ankle${side}`, pitch(k * reach * 0.45 - bend * 0.35), w);
        // free arms swing against the legs
        if (this.clip === 'Stand' && this.arms < 0.1) { blend(`shoulder${side}`, pitch(k * 0.5), w * 0.8); blend(`elbow${side}`, pitch(-0.35 - Math.max(0, -k) * 0.35), w * 0.8); }
      }
      add('spine', 0.05 * w, s * 0.09 * w, 0);
      add('chest', 0, -s * 0.12 * w, 0);
    }

    // arms: aim both halves along the pose, whatever the body is doing
    this.arms = towards(this.arms, this.gesture && this.gesture !== 'no' ? 1 : 0, 7, dt);
    if (this.arms > 0.01) {
      const local = (name: string): Quaternion => bone(name).rotationQuaternion ?? Quaternion.Identity();
      const chest = local('hips').multiply(local('spine')).multiply(local('chest')), undo = Quaternion.Inverse(chest);
      const beat = this.talk * Math.sin(now * 6.1 + this.phase) * 0.05;
      for (const [side, arm, m] of [['R', this.armPose.r, -1], ['L', this.armPose.l, 1]] as const) {
        if (!arm) continue;
        const aim = (rest: Vector3, d: [number, number, number]) => Quaternion.FromUnitVectorsToRef(rest.normalize(), new Vector3(d[0], d[1] + beat, d[2]).normalize(), new Quaternion());
        const upper = aim(new Vector3(m * REST.shoulder, -0.281, 0), arm[0]), fore = aim(new Vector3(m * REST.elbow, -0.272, 0), arm[1]);
        blend(`shoulder${side}`, undo.multiply(upper), this.arms);
        blend(`elbow${side}`, Quaternion.Inverse(upper).multiply(fore), this.arms);
        blend(`wrist${side}`, Quaternion.Identity(), this.arms);
      }
    }

    let yaw = 0, pitch = 0;
    if (this.lookAt) {
      const d = this.lookAt.subtract(this.head), flat = Math.hypot(d.x, d.z), round = wrap(Math.atan2(d.x, d.z) - this.yaw);
      if (Math.abs(round) < HEAD.behind) {
        yaw = Math.max(-HEAD.yaw, Math.min(HEAD.yaw, round));
        pitch = Math.max(-HEAD.up, Math.min(HEAD.down, -Math.atan2(d.y, flat)));
      }
    }
    const step = (from: number, to: number) => from + Math.max(-HEAD.speed * dt, Math.min(HEAD.speed * dt, towards(0, to - from, 5, dt)));
    this.headYaw = step(this.headYaw, yaw);
    this.headPitch = step(this.headPitch, pitch);
    this.shake = towards(this.shake, this.gesture === 'no' ? 1 : 0, 8, dt);
    const talking = now < this.talkUntil;
    this.talk = towards(this.talk, talking ? 1 : 0, 10, dt);
    const nod = this.talk * (Math.sin(now * 5.3 + this.phase) * 0.035 + Math.sin(now * 2.9) * 0.03), tilt = this.talk * Math.sin(now * 2.3 + this.phase) * 0.045;
    // the turn is shared out along the spine and never adds up to more than HEAD.yaw plus the head shake
    const y = Math.max(-HEAD.yaw, Math.min(HEAD.yaw, this.headYaw + this.shake * Math.sin(now * 8) * 0.24));
    add('chest', 0, y * 0.18, 0);
    add('neck', this.headPitch * 0.4, y * 0.35, 0);
    add('head', this.headPitch * 0.6 + nod, y * 0.47, tilt);

    // lips follow the recording; without one they flap in time with the grumbles
    const said = !talking ? null : this.recorded ? soundFX.mouth() : { open: Math.max(0, Math.sin(now * 17 + this.phase)) * 0.55, wide: 0.5 + Math.sin(now * 5) * 0.3 };
    this.open = towards(this.open, said?.open ?? 0, said && said.open > this.open ? 38 : 20, dt);
    this.wide = towards(this.wide, said?.wide ?? 0.5, 14, dt);
    this.mouth.set(this.open, this.wide);
  }

  dispose() {
    this.mouth.dispose();
    this.yeti.dispose();
  }
}
