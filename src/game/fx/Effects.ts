import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import { Scene } from '@babylonjs/core/scene';
import type { ArenaBox } from '../../shared/map';
import type { Vec3 } from '../../shared/types';
import { PAINT } from '../world/palette';

const TRACERS = 24;
const MARKS = 48;
const UP = Vector3.Up();

const CHIP: Partial<Record<ArenaBox['kind'], string>> = {
  log: PAINT.larch, crate: PAINT.larch, logpile: PAINT.larch, stall: PAINT.larch, slab: PAINT.larch, sill: PAINT.larch, rail: PAINT.cream, fence: PAINT.red, sled: PAINT.larch, trunk: PAINT.cedar,
  plank: PAINT.cream, hut: PAINT.red, hull: PAINT.cream, metal: '#FFD27A', container: '#FFD27A', snowcat: '#FFD27A', drums: '#FFD27A', boombox: '#FFD27A',
};

/** Pooled hit effects. Nothing is created or destroyed during a match. */
export class Effects {
  private readonly tracers: Array<{ mesh: Mesh; until: number }> = [];
  private readonly marks: Mesh[] = [];
  private readonly puffs: ParticleSystem;
  private readonly chips: ParticleSystem;
  private readonly flashes: Array<{ mesh: Mesh; until: number }> = [];
  private readonly flashLight: PointLight;
  private flashLightUntil = 0;
  private nextTracer = 0;
  private nextMark = 0;
  private nextFlash = 0;

  constructor(private readonly scene: Scene) {
    const unlit = (name: string, hex: string, alpha = 1) => {
      const m = new StandardMaterial(name, scene);
      m.disableLighting = true;
      m.emissiveColor = Color3.FromHexString(hex);
      m.alpha = alpha;
      return m;
    };
    const tracerMat = unlit('tracerMat', '#FFE2A0', 0.85);
    const flashMat = unlit('flashMat', '#FFD98A');
    const markMat = unlit('markMat', '#2A2E3C', 0.72);
    markMat.zOffset = -2;
    for (let i = 0; i < TRACERS; i++) {
      const mesh = MeshBuilder.CreateBox('tracer', { width: 0.018, height: 0.018, depth: 1 }, scene);
      mesh.material = tracerMat;
      mesh.rotationQuaternion = Quaternion.Identity();
      this.tracers.push({ mesh, until: 0 });
      this.park(mesh);
    }
    for (let i = 0; i < 8; i++) {
      const mesh = MeshBuilder.CreateIcoSphere('flash', { radius: 0.11, subdivisions: 1 }, scene);
      mesh.material = flashMat;
      this.flashes.push({ mesh, until: 0 });
      this.park(mesh);
    }
    for (let i = 0; i < MARKS; i++) {
      const mesh = MeshBuilder.CreateDisc('mark', { radius: 0.035, tessellation: 7, sideOrientation: Mesh.DOUBLESIDE }, scene);
      mesh.material = markMat;
      this.marks.push(mesh);
      this.park(mesh);
    }
    this.flashLight = new PointLight('shotLight', Vector3.Zero(), scene);
    this.flashLight.diffuse = new Color3(1, 0.72, 0.38);
    this.flashLight.range = 8;
    this.flashLight.intensity = 0;
    this.puffs = this.burst('puffs', 260, 0.1, 0.42, 0.55, -2);
    this.chips = this.burst('chips', 200, 0.025, 0.06, 0.5, -11);
  }

  /** Powder pouring down the mountain face to the north-west. */
  avalanche(on: boolean) {
    // made ahead of time with nothing in it, so it is ready the moment it is called for
    if (!this.slide) {
      const ps = this.burst('puffs', 420, 9, 26, 7, -1.2);
      ps.emitter = new Vector3(-100, 80, -166);
      ps.minEmitBox = new Vector3(-34, -8, -14);
      ps.maxEmitBox = new Vector3(34, 14, 10);
      ps.direction1 = new Vector3(0, -0.95, 0.75);
      ps.direction2 = new Vector3(0.7, -0.65, 1.15);
      ps.minEmitPower = 9;
      ps.maxEmitPower = 17;
      ps.color1 = new Color4(1, 0.98, 0.97, 0.75);
      ps.color2 = new Color4(0.86, 0.88, 0.96, 0.6);
      ps.colorDead = new Color4(0.95, 0.95, 1, 0);
      ps.minAngularSpeed = -0.4;
      ps.maxAngularSpeed = 0.4;
      ps.manualEmitCount = -1;
      ps.updateSpeed = 1 / 60;
      this.slide = ps;
    }
    this.slide.emitRate = on ? 85 : 0;
  }
  private slide: ParticleSystem | null = null;

  private park(mesh: Mesh) {
    mesh.isPickable = false;
    mesh.setEnabled(false);
  }

  private burst(name: string, capacity: number, min: number, max: number, life: number, gravity: number) {
    const tex = new DynamicTexture(`${name}Tex`, 32, this.scene, false);
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    if (name === 'puffs') {
      const g = c.createRadialGradient(16, 16, 0, 16, 16, 15);
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.5)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
    } else c.fillStyle = '#fff';
    c.fillRect(name === 'puffs' ? 0 : 6, name === 'puffs' ? 0 : 6, name === 'puffs' ? 32 : 20, name === 'puffs' ? 32 : 20);
    tex.update();
    tex.hasAlpha = true;
    const ps = new ParticleSystem(name, capacity, this.scene);
    ps.particleTexture = tex;
    ps.emitter = Vector3.Zero();
    ps.minEmitBox = ps.maxEmitBox = Vector3.Zero();
    ps.minSize = min;
    ps.maxSize = max;
    ps.minLifeTime = life * 0.5;
    ps.maxLifeTime = life;
    ps.gravity = new Vector3(0, gravity, 0);
    ps.minAngularSpeed = -6;
    ps.maxAngularSpeed = 6;
    ps.emitRate = 0;
    ps.manualEmitCount = 0;
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.start();
    return ps;
  }

  private emit(ps: ParticleSystem, at: Vector3, normal: Vector3, hex: string, count: number, power: number) {
    const c = Color3.FromHexString(hex);
    ps.emitter = at.clone();
    ps.color1 = new Color4(c.r, c.g, c.b, 1);
    ps.color2 = new Color4(c.r * 0.85, c.g * 0.88, c.b * 0.95, 0.85);
    ps.colorDead = new Color4(c.r, c.g, c.b, 0);
    ps.direction1 = normal.scale(1).addInPlaceFromFloats(-0.7, -0.2, -0.7);
    ps.direction2 = normal.scale(2).addInPlaceFromFloats(0.7, 1.1, 0.7);
    ps.minEmitPower = power * 0.4;
    ps.maxEmitPower = power;
    ps.manualEmitCount = count;
  }

  impact(at: Vec3, box: ArenaBox | null) {
    const p = new Vector3(at.x, at.y, at.z);
    const n = box ? boxNormal(p, box) : UP.clone();
    const chip = box && CHIP[box.kind];
    if (chip) this.emit(this.chips, p, n, chip, 9, 2.6);
    this.emit(this.puffs, p, n, box ? (chip ? '#E9D9C4' : '#D8ECF6') : '#FFFFFF', chip ? 3 : 8, 1.4);
    if (!box) return;
    const mark = this.marks[this.nextMark++ % MARKS];
    mark.setEnabled(true);
    mark.position.copyFrom(p.add(n.scale(0.012)));
    mark.lookAt(mark.position.add(n));
    mark.scaling.setAll(0.8 + Math.random() * 0.6);
  }

  /** A hit yeti sheds snow and fluff. Nobody bleeds. */
  fluff(at: Vec3, big: boolean) {
    this.emit(this.puffs, new Vector3(at.x, at.y, at.z), UP, '#FFFFFF', big ? 26 : 9, big ? 2.6 : 1.6);
  }

  tracer(from: Vector3, to: Vec3, now: number) {
    const end = new Vector3(to.x, to.y, to.z), dir = end.subtract(from), len = dir.length();
    if (len < 2) return;
    const t = this.tracers[this.nextTracer++ % TRACERS];
    t.until = now + 55;
    t.mesh.setEnabled(true);
    const shown = Math.min(len * 0.6, 14);
    t.mesh.position.copyFrom(from.add(dir.scale((len * 0.5) / len)));
    t.mesh.scaling.z = shown;
    t.mesh.lookAt(end);
  }

  muzzle(at: Vector3, now: number) {
    const f = this.flashes[this.nextFlash++ % this.flashes.length];
    f.until = now + 45;
    f.mesh.setEnabled(true);
    f.mesh.position.copyFrom(at);
    f.mesh.scaling.setAll(0.8 + Math.random() * 0.7);
    this.flashLight.position.copyFrom(at);
    this.flashLight.intensity = 22;
    this.flashLightUntil = now + 45;
  }

  update(now: number) {
    for (const t of this.tracers) if (t.until && now > t.until) { t.mesh.setEnabled(false); t.until = 0; }
    for (const f of this.flashes) if (f.until && now > f.until) { f.mesh.setEnabled(false); f.until = 0; }
    if (now > this.flashLightUntil) this.flashLight.intensity = 0;
  }
}

function boxNormal(p: Vector3, b: ArenaBox): Vector3 {
  const dx = (p.x - b.x) / (b.w / 2), dy = (p.y - b.y) / (b.h / 2), dz = (p.z - b.z) / (b.d / 2);
  const ax = Math.abs(dx), ay = Math.abs(dy), az = Math.abs(dz);
  if (ax >= ay && ax >= az) return new Vector3(Math.sign(dx), 0, 0);
  if (ay >= az) return new Vector3(0, Math.sign(dy), 0);
  return new Vector3(0, 0, Math.sign(dz));
}
