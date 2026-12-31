import { UniversalCamera } from '@babylonjs/core/Cameras/universalCamera';
import { Engine } from '@babylonjs/core/Engines/engine';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { BOOMBOX, PLAYER_EYE_HEIGHT, raycastMap, type ArenaBox } from '../shared/map';
import type { MatchSnapshot, PlayerState, ServerMessage, Stance, Vec3, WeaponId } from '../shared/types';
import { WEAPONS } from '../shared/weapons';
import { RemotePlayers } from './actors/RemotePlayers';
import { Yeti } from './actors/Yeti';
import { loadAssets, type GameAssets } from './core/assets';
import { Effects } from './fx/Effects';
import { Input } from './player/Input';
import { Movement } from './player/Movement';
import { Viewmodel } from './player/Viewmodel';
import { soundFX, type FootstepSurface } from './sound';
import { ScenePlayer, type Caption } from './story/ScenePlayer';
import { FILM } from './story/script';
import { Environment } from './world/Environment';
import { buildWorld, type World } from './world/buildWorld';

export type Stage = 'lobby' | 'film' | 'briefing' | 'match';

export interface AmmoState {
  weapon: WeaponId;
  ammo: number;
  reloading: boolean;
}

export interface GameCallbacks {
  onState(position: Vec3, yaw: number, pitch: number, weapon: WeaponId, stance: Stance): void;
  onShoot(origin: Vec3, direction: Vec3): void;
  onAmmo(state: AmmoState): void;
  onLock(locked: boolean): void;
  onAim(aiming: boolean): void;
}

/** What the HUD reads every frame, without going through React. */
export interface View {
  x: number;
  z: number;
  yaw: number;
  /** crosshair gap in px */
  spread: number;
}

const HIP_FOV = (74 * Math.PI) / 180;
const SEND_MS = 50;
const HERO = new Vector3(0.95, 0, 19.2);
const SURFACE: Partial<Record<ArenaBox['kind'], FootstepSurface>> = { slab: 'wood', crate: 'wood', stall: 'wood', sled: 'wood', stone: 'stone', boulder: 'stone', container: 'metal', snowcat: 'metal', drums: 'metal' };

/** Asks for the fast GPU first, then takes whatever the browser offers. Throws when neither works. */
function startEngine(container: HTMLElement, antialias: boolean): [HTMLCanvasElement, Engine] {
  let failure: unknown;
  for (const options of [{ stencil: false, powerPreference: 'high-performance' as const }, { stencil: false, failIfMajorPerformanceCaveat: false }]) {
    // a canvas that failed once can stay broken, so each try gets a new one
    const canvas = document.createElement('canvas');
    canvas.className = 'game-canvas';
    container.appendChild(canvas);
    try {
      return [canvas, new Engine(canvas, antialias, options)];
    } catch (e) {
      failure = e;
      canvas.remove();
    }
  }
  throw failure;
}

export class Game {
  readonly view: View = { x: 0, z: 0, yaw: 0, spread: 8 };
  readonly low: boolean;
  private readonly canvas: HTMLCanvasElement;
  private readonly engine: Engine;
  private readonly scene: Scene;
  private readonly camera: UniversalCamera;
  private readonly env: Environment;
  private readonly input: Input;
  private readonly body = new Movement();
  private world!: World;
  private assets!: GameAssets;
  private effects!: Effects;
  private others!: RemotePlayers;
  private gunView!: Viewmodel;
  private hero: Yeti | null = null;
  private acting: ScenePlayer | null = null;
  private shaking = 0;

  private stage: Stage = 'lobby';
  private stageAt = performance.now();
  private look = 0;
  private weapon: WeaponId = 'ar';
  private glacierSkin = false;
  private ready = false;
  private disposed = false;

  private yaw = 0;
  private pitch = 0;
  private alive = false;
  /** false after a spawn until the player has control; the server keeps us hidden and safe until then */
  private deployed = false;
  private live = true;
  private me: PlayerState | null = null;
  private localId: string | null = null;

  private readonly ammo: Record<WeaponId, number> = { ar: WEAPONS.ar.maxAmmo, sniper: WEAPONS.sniper.maxAmmo };
  private reloadFrom = 0;
  private aiming = false;
  private adsBlend = 0;
  private sprintBlend = 0;
  private raise = 0;
  private recoil = 0;
  private climb = 0;
  private bob = 0;
  private stepped = 0;
  private swayX = 0;
  private swayY = 0;
  private lastShotAt = 0;
  private triggerHeld = false;
  private lastSentAt = 0;
  private lastFrameAt = performance.now();
  private slowFrames = 0;
  private scale = 1;

  constructor(container: HTMLElement, private readonly on: GameCallbacks) {
    this.low = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.matchMedia('(pointer: coarse)').matches;

    [this.canvas, this.engine] = startEngine(container, !this.low);
    this.scale = this.low ? 1 / Math.min(1.5, window.devicePixelRatio || 1) : 1 / Math.min(2, window.devicePixelRatio || 1);
    this.engine.setHardwareScalingLevel(this.scale);
    this.scene = new Scene(this.engine);
    this.scene.useRightHandedSystem = true;
    this.scene.skipPointerMovePicking = true;
    this.scene.autoClear = true;
    this.camera = new UniversalCamera('eye', new Vector3(0, PLAYER_EYE_HEIGHT, 30), this.scene);
    this.camera.minZ = 0.05;
    this.camera.maxZ = 420;
    this.camera.fov = HIP_FOV;
    this.camera.inputs.clear();
    this.scene.onAfterAnimationsObservable.add(() => { if (this.stage === 'lobby') this.hero?.level(); });
    this.env = new Environment(this.scene, this.camera, this.low);
    this.input = new Input(this.canvas, {
      jump: () => this.alive && this.body.jump(performance.now()),
      reload: () => this.reload(),
      crouch: () => this.toggleCrouch(),
      aim: (on) => this.setAim(on),
      toggleAim: () => this.setAim(!this.aiming),
      weapon: (slot) => this.switchWeapon(slot === 'next' ? (this.weapon === 'ar' ? 'sniper' : 'ar') : slot),
      lockChanged: (locked) => this.on.onLock(locked),
    });
    window.addEventListener('resize', this.resize);
    if (import.meta.env.DEV) (window as unknown as { __game: Game }).__game = this;
  }

  /** Resolves when the first frame has been drawn. Rejects if a required file cannot be loaded. */
  async load(onProgress: (fraction: number) => void) {
    onProgress(0.04);
    // sign lettering is painted into textures, so the fonts have to be there first
    await Promise.all([document.fonts.load('400 40px "Bowlby One"'), document.fonts.load('700 40px Overpass')]).catch(() => {});
    if (this.disposed) return;
    // let the loading screen paint before the heavy part
    await new Promise((r) => setTimeout(r, 30));
    if (this.disposed) return;
    const world = await buildWorld(this.scene, this.env, this.low, () => this.disposed);
    if (!world || this.disposed) return;
    this.world = world;
    this.effects = new Effects(this.scene);
    onProgress(0.2);
    this.assets = await loadAssets(this.scene, (done, total) => onProgress(0.2 + (done / total) * 0.7));
    if (this.disposed) return;
    this.others = new RemotePlayers(this.scene, this.assets, this.env, (at) =>
      soundFX.playSpatialFootstep(this.surfaceAt(at.x, at.y, at.z), at, this.eyePosition(), this.yaw),
    );
    this.gunView = new Viewmodel(this.scene, this.assets, this.camera);
    this.gunView.setGlacierSkin(this.glacierSkin);
    await this.gunView.setLook(this.look);
    if (this.disposed) return;
    this.placeHero();
    this.placeStageCamera(performance.now());
    await this.scene.whenReadyAsync();
    if (this.disposed) return;
    this.scene.render();
    this.ready = true;
    this.engine.runRenderLoop(this.frame);
    onProgress(1);
  }

  setLoadout(look: number, weapon: WeaponId) {
    const changed = look !== this.look || weapon !== this.weapon;
    this.look = look;
    if (this.weapon !== weapon) this.switchWeapon(weapon, true);
    if (!this.ready || !changed) return;
    void this.gunView.setLook(look).catch(() => {});
    if (this.stage === 'lobby') this.placeHero();
  }

  setGlacierSkin(enabled: boolean) {
    this.glacierSkin = enabled;
    this.gunView?.setGlacierSkin(enabled);
  }

  setStage(stage: Stage) {
    if (stage === this.stage) return;
    this.stage = stage;
    this.stageAt = performance.now();
    this.hero?.root.setEnabled(stage === 'lobby');
    if (stage === 'lobby') {
      this.input.free();
      this.others?.clear();
      this.me = null;
      this.localId = null;
      this.alive = false;
      if (this.ready) this.placeHero();
      this.world?.setBoombox('idle');
      soundFX.setBoombox(null);
    }
  }

  /** Acts the film out in the world. Returns the way to end it early. */
  playFilm(mode: string, onCaption: (c: Caption | null) => void, onEnd: () => void): () => void {
    soundFX.unlock();
    this.acting?.dispose();
    const player = new ScenePlayer(FILM, this.scene, this.assets, this.env, {
      shake: (power) => { this.shaking = Math.max(this.shaking, power); soundFX.rumble(power); },
      avalanche: (on) => this.effects.avalanche(on),
      aim: (from, at, fov) => this.aimCamera(from, at, fov),
    }, mode, onCaption, onEnd);
    this.acting = player;
    return () => {
      player.dispose();
      this.shaking = 0;
      if (this.acting === player) this.acting = null;
    };
  }

  private shake(dt: number, now: number) {
    if (this.shaking < 0.01) return;
    const k = this.shaking * 0.02, t = now / 1000;
    this.camera.rotation.x += Math.sin(t * 41) * k * 0.6 + Math.sin(t * 23.7) * k * 0.4;
    this.camera.rotation.y += Math.sin(t * 37.3) * k * 0.5;
    this.camera.rotation.z += Math.sin(t * 29.1) * k * 0.5;
    this.shaking *= Math.exp(-0.75 * dt);
  }

  /** Call from a click or tap. */
  capture() {
    soundFX.unlock();
    this.input.capture();
  }

  enableTouch() {
    soundFX.unlock();
    this.input.enableTouch();
  }

  release() {
    this.input.free();
  }

  readonly touch = {
    stick: (x: number, y: number) => this.input.setTouchStick(x, y),
    look: (dx: number, dy: number) => this.input.addTouchLook(dx, dy),
    fire: (on: boolean) => { this.input.trigger = on && this.input.locked; },
    jump: () => { if (this.alive) this.body.jump(performance.now()); },
    reload: () => this.reload(),
    aim: () => this.setAim(!this.aiming),
    weapon: () => this.switchWeapon(this.weapon === 'ar' ? 'sniper' : 'ar'),
    crouch: () => this.toggleCrouch(),
  };

  applySnapshot(s: MatchSnapshot, localId: string | null) {
    if (!this.ready || this.stage === 'lobby') return;
    this.localId = localId;
    this.live = s.phase === 'live';
    const me = s.players.find((p) => p.id === localId) ?? null;
    if (me) {
      const spawned = me.alive && (!this.alive || !this.me);
      // the server moved us (respawn or new match): it wins
      const moved = Math.hypot(me.position.x - this.body.x, me.position.z - this.body.z) > 6;
      if (spawned || (me.alive && me.shielded && moved)) this.spawn(me);
      this.alive = me.alive;
      if (!me.alive) this.setAim(false);
    }
    this.me = me;
    this.others.sync(s.players, localId);
    const { holderId, contested } = s.boombox;
    this.world.setBoombox(contested ? 'contested' : holderId === null ? 'idle' : holderId === localId ? 'mine' : 'theirs');
  }

  shotFx(msg: Extract<ServerMessage, { type: 'shot_fx' }>) {
    if (!this.ready || this.stage !== 'match' || msg.shooterId === this.localId) return;
    const now = performance.now();
    const from = new Vector3(msg.origin.x, msg.origin.y, msg.origin.z);
    const dir = new Vector3(msg.end.x, msg.end.y, msg.end.z).subtractInPlace(from).normalize();
    const muzzle = from.add(dir.scale(0.75)).addInPlaceFromFloats(0, -0.16, 0);
    soundFX.playSpatialShot(msg.weapon, msg.origin, this.eyePosition(), this.yaw);
    this.effects.muzzle(muzzle, now);
    this.effects.tracer(muzzle, msg.end, now);
    const hit = raycastMap(msg.origin, dir, WEAPONS[msg.weapon].range);
    if (hit && Math.abs(hit.dist - Vector3.Distance(from, new Vector3(msg.end.x, msg.end.y, msg.end.z))) < 0.3) this.effects.impact(msg.end, hit.box);
  }

  hitFx(target: PlayerState, killed: boolean) {
    if (this.ready) this.effects.fluff({ x: target.position.x, y: target.position.y + 1.15, z: target.position.z }, killed);
  }

  /** Where a name tag over a yeti belongs, in fractions of the screen. Null when it is behind you. */
  tagAt(id: string): { x: number; y: number; distance: number } | null {
    const at = this.ready ? this.others.positionOf(id) : null;
    if (!at) return null;
    const head = new Vector3(at.x, at.y + 2.12, at.z), eye = this.camera.position;
    const ahead = (at.x - eye.x) * -Math.sin(this.camera.rotation.y) + (at.z - eye.z) * -Math.cos(this.camera.rotation.y);
    if (ahead < 0.4) return null;
    const p = Vector3.Project(head, Matrix.IdentityReadOnly, this.scene.getTransformMatrix(), this.camera.viewport.toGlobal(1, 1));
    return { x: p.x, y: p.y, distance: Vector3.Distance(head, eye) };
  }

  private spawn(me: PlayerState) {
    this.body.place(me.position.x, me.position.y, me.position.z);
    this.yaw = me.yaw;
    this.pitch = 0;
    this.ammo.ar = WEAPONS.ar.maxAmmo;
    this.ammo.sniper = WEAPONS.sniper.maxAmmo;
    this.reloadFrom = 0;
    this.raise = 0;
    this.deployed = false;
    soundFX.stopReload();
    this.emitAmmo();
  }

  private toggleCrouch() {
    if (this.alive) this.body.toggleCrouch(performance.now());
  }

  private setAim(on: boolean) {
    const next = on && this.alive && !this.reloadFrom;
    if (next === this.aiming) return;
    this.aiming = next;
    this.on.onAim(next);
  }

  private switchWeapon(next: WeaponId, instant = false) {
    if (next === this.weapon) return;
    this.weapon = next;
    this.reloadFrom = 0;
    soundFX.stopReload();
    this.setAim(false);
    this.gunView?.setWeapon(next);
    this.raise = instant ? 1 : 0;
    this.emitAmmo();
  }

  private emitAmmo() {
    this.on.onAmmo({ weapon: this.weapon, ammo: this.ammo[this.weapon], reloading: this.reloadFrom > 0 });
  }

  private reload() {
    const spec = WEAPONS[this.weapon];
    if (!this.alive || this.reloadFrom || this.ammo[this.weapon] === spec.maxAmmo) return;
    this.setAim(false);
    this.reloadFrom = performance.now();
    soundFX.playReload(this.weapon, spec.reloadMs);
    this.emitAmmo();
  }

  private tryShoot(now: number) {
    const spec = WEAPONS[this.weapon];
    if (!this.live || this.reloadFrom || this.raise < 0.85 || now - this.lastShotAt < spec.fireRateMs) return;
    if (!spec.automatic && this.triggerHeld) return;
    this.triggerHeld = true;
    if (this.ammo[this.weapon] <= 0) return this.reload();
    this.lastShotAt = now;
    this.ammo[this.weapon] -= 1;
    const spread = this.currentSpread();
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
    const yaw = this.yaw + Math.cos(a) * r, pitch = this.pitch + this.climb + Math.sin(a) * r;
    const dir = { x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
    const eye = this.eyePosition();
    this.on.onShoot(eye, dir);

    const kick = spec.recoilKick * (this.body.crouched ? 0.75 : 1);
    this.recoil = Math.min(0.09, this.recoil + kick);
    this.climb = Math.min(0.09, this.climb + kick * (this.aiming ? 0.42 : 0.55));
    this.yaw += (Math.random() - 0.5) * kick * 0.35;
    this.gunView.fire(now);
    soundFX.playShot(this.weapon);
    const hit = raycastMap(eye, dir, spec.range);
    if (hit && !this.yetiInTheWay(eye, dir, hit.dist)) this.effects.impact({ x: eye.x + dir.x * hit.dist, y: eye.y + dir.y * hit.dist, z: eye.z + dir.z * hit.dist }, hit.box);
    this.emitAmmo();
    if (this.ammo[this.weapon] === 0) this.reload();
  }

  private readonly targets: PlayerState[] = [];
  setTargets(players: PlayerState[]) {
    this.targets.length = 0;
    this.targets.push(...players.filter((p) => p.alive && p.id !== this.localId));
  }
  private yetiInTheWay(eye: Vec3, dir: Vec3, before: number) {
    return this.targets.some((p) => {
      const cx = p.position.x - eye.x, cy = p.position.y + 0.95 - eye.y, cz = p.position.z - eye.z;
      const t = cx * dir.x + cy * dir.y + cz * dir.z;
      return t > 0 && t < before && Math.hypot(cx - dir.x * t, cz - dir.z * t) < 0.45 && Math.abs(cy - dir.y * t) < 0.95;
    });
  }

  private currentSpread() {
    const spec = WEAPONS[this.weapon];
    const motion = Math.min(1, this.body.speed / 8) * 0.03 + (this.body.grounded ? 0 : 0.035);
    const hip = (spec.hipSpread + motion) * (this.body.crouched ? 0.7 : 1) + this.recoil * 0.25;
    return hip * (1 - this.adsBlend * 0.95) + 0.0008;
  }

  private eyePosition(): Vec3 {
    return { x: this.body.x, y: this.body.y + this.body.eye, z: this.body.z };
  }

  private surfaceAt(x: number, y: number, z: number): FootstepSurface {
    const under = raycastMap({ x, y: y + 0.4, z }, { x: 0, y: -1, z: 0 }, 1);
    return (under?.box && SURFACE[under.box.kind]) || 'snow';
  }

  private placeHero() {
    this.hero?.dispose();
    this.hero = new Yeti(this.assets, this.look, this.weapon, this.scene);
    this.hero.root.position.copyFrom(HERO);
    this.hero.root.rotation.y = -0.42;
    this.hero.standReady();
    this.hero.setOutline(1);
    this.hero.meshes.forEach((m) => this.env.castShadow(m));
    this.hero.root.setEnabled(this.stage === 'lobby');
  }

  private aimCamera(from: Vector3, at: Vector3, fovDeg: number) {
    this.camera.position.copyFrom(from);
    const d = at.subtract(from);
    this.camera.rotation.set(Math.atan2(d.y, Math.hypot(d.x, d.z)), Math.atan2(-d.x, -d.z), 0);
    this.camera.fov = (fovDeg * Math.PI) / 180;
  }

  private placeStageCamera(now: number) {
    const t = (now - this.stageAt) / 1000;
    if (this.stage === 'lobby') {
      const narrow = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight) < 1.4;
      const drift = Math.sin(t * 0.35) * 0.09;
      this.aimCamera(new Vector3(0.1 + drift, 1.22, 23.2), new Vector3((narrow ? 0.9 : 0.86) + drift * 0.4, 1.2, 19.2), 34);
      return;
    }
    // briefing: a slow glide in over the hot springs towards the beacon
    const u = Math.min(1, t / 3.2), e = u * u * (3 - 2 * u);
    this.aimCamera(Vector3.Lerp(new Vector3(24, 27, 52), new Vector3(11, 14, 32), e), new Vector3(0, 6 - e * 2, 0), 58);
  }

  private frame = () => {
    const now = performance.now();
    const raw = now - this.lastFrameAt;
    const dt = Math.min(0.05, raw / 1000);
    this.lastFrameAt = now;
    this.adaptQuality(raw);
    if (this.stage === 'match') this.updateMatch(dt, now);
    else if (this.stage === 'film') {
      this.gunView.setVisible(false);
      this.acting?.update(now);
      this.shake(dt, now);
    } else {
      this.gunView.setVisible(false);
      this.placeStageCamera(now);
      this.others.update(dt, this.camera.position);
    }
    this.world.update(now / 1000, dt);
    this.effects.update(now);
    this.env.update(this.camera.position);
    this.scene.render();
  };

  private updateMatch(dt: number, now: number) {
    const { body, input } = this;
    input.pollGamepad(dt);
    const spec = WEAPONS[this.weapon];
    const sens = 0.0021 * (this.camera.fov / HIP_FOV);
    if (input.locked && this.alive) {
      this.yaw -= input.lookX * sens;
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - input.lookY * sens));
      this.swayX = Math.max(-0.03, Math.min(0.03, this.swayX + input.lookX * 0.00028));
      this.swayY = Math.max(-0.03, Math.min(0.03, this.swayY + input.lookY * 0.00028));
    }
    input.lookX = input.lookY = 0;

    if (this.reloadFrom && now - this.reloadFrom >= spec.reloadMs) {
      this.reloadFrom = 0;
      this.ammo[this.weapon] = spec.maxAmmo;
      this.emitAmmo();
    }

    if (this.alive) {
      const [x, y] = input.locked && this.live ? input.stick : [0, 0];
      const before = { x: body.x, z: body.z };
      body.update(dt, now, this.yaw, { x, y, sprint: input.sprint, aiming: this.aiming, heavy: this.weapon === 'sniper' });
      const moved = Math.hypot(body.x - before.x, body.z - before.z);
      if (body.grounded && !body.sliding(now)) {
        const stride = body.sprinting ? 2.2 : 1.55;
        this.stepped += moved;
        this.bob += (moved / stride) * Math.PI;
        if (this.stepped > stride || body.landed) {
          this.stepped = 0;
          soundFX.playFootstep(this.surfaceAt(body.x, body.y, body.z), body.landed ? 0.32 : body.sprinting ? 0.28 : 0.2);
        }
      }
      if (input.trigger && input.locked) this.tryShoot(now);
    }
    if (!input.trigger) this.triggerHeld = false;

    const approach = (value: number, target: number, rate: number) => value + (target - value) * (1 - Math.exp(-rate * dt));
    this.adsBlend = approach(this.adsBlend, this.aiming ? 1 : 0, 16);
    this.sprintBlend = approach(this.sprintBlend, body.sprinting && body.speed > 5 && !this.reloadFrom && now - this.lastShotAt > 250 ? 1 : 0, 10);
    this.raise = Math.min(1, this.raise + dt * 3.4);
    this.recoil = approach(this.recoil, 0, 13);
    this.climb = approach(this.climb, 0, input.trigger ? 3.5 : 9);
    this.swayX = approach(this.swayX, 0, 9);
    this.swayY = approach(this.swayY, 0, 9);

    const wide = body.sprinting ? 1.07 : body.sliding(now) ? 1.12 : 1;
    const fov = HIP_FOV * wide + ((spec.adsFov * Math.PI) / 180 - HIP_FOV * wide) * this.adsBlend;
    this.camera.fov = approach(this.camera.fov, fov, 18);
    const dead = !this.alive && this.me !== null;
    this.camera.position.set(body.x, body.y + (dead ? 0.5 : body.eye + body.dip), body.z);
    this.camera.rotation.set(this.pitch + this.climb, this.yaw, dead ? 0.35 : body.sliding(now) ? 0.05 : 0);

    const scoped = this.weapon === 'sniper' && this.adsBlend > 0.72;
    this.gunView.setVisible(this.alive && !scoped);
    this.gunView.update(now, {
      ads: this.adsBlend, sprint: this.sprintBlend, bob: this.bob, moving: Math.min(1, body.speed / 6) * (body.grounded ? 1 : 0),
      swayX: this.swayX, swayY: this.swayY, recoil: this.recoil, raise: 1 - Math.pow(1 - this.raise, 3),
      reload: this.reloadFrom ? Math.min(1, (now - this.reloadFrom) / spec.reloadMs) : null,
    });
    this.others.update(dt, this.camera.position);

    this.view.x = body.x;
    this.view.z = body.z;
    this.view.yaw = this.yaw;
    this.view.spread = (Math.tan(this.currentSpread()) / Math.tan(this.camera.fov / 2)) * (this.canvas.clientHeight / 2);
    soundFX.setBoombox(Math.hypot(body.x - BOOMBOX.x, body.z - BOOMBOX.z));

    if (input.locked) this.deployed = true;
    if (now - this.lastSentAt >= SEND_MS && this.alive && this.deployed) {
      this.lastSentAt = now;
      const stance: Stance = this.reloadFrom ? 'reload' : body.crouched || body.sliding(now) ? 'crouch' : 'stand';
      this.on.onState({ x: body.x, y: body.y, z: body.z }, this.yaw, this.pitch, this.weapon, stance);
    }
  }

  /** Drops resolution gently only when frames stay genuinely slow. */
  private adaptQuality(frameMs: number) {
    if (document.hidden || frameMs > 250) return;
    this.slowFrames = Math.max(0, this.slowFrames + (frameMs > 34 ? 1 : -0.5));
    const maxScale = this.low ? 1.25 : 1;
    if (this.slowFrames < 120 || this.scale >= maxScale) return;
    this.slowFrames = 0;
    this.scale = Math.min(maxScale, this.scale * 1.15);
    this.engine.setHardwareScalingLevel(this.scale);
  }

  private resize = () => this.engine.resize();

  dispose() {
    this.disposed = true;
    this.acting?.dispose();
    window.removeEventListener('resize', this.resize);
    this.input.dispose();
    soundFX.setBoombox(null);
    this.engine.stopRenderLoop();
    this.scene.dispose();
    this.engine.dispose();
    this.canvas.remove();
  }
}
