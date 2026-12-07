import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import { Scene } from '@babylonjs/core/scene';
import { BOOMBOX, BOXES, type Zone } from '../../shared/map';
import { fresh } from '../core/fresh';
import type { Environment } from './Environment';
import { GeoBuilder, seeded, type Surface } from './GeoBuilder';
import { buildSolid, lantern, type Layers } from './kit';
import { PAINT, linear } from './palette';
import { buildDrifts, buildEdges, buildGround, buildLake, buildMountains } from './surroundings';

export interface World {
  /** seconds since start, camera position */
  update(time: number, dt: number): void;
  setBoombox(state: 'idle' | 'mine' | 'theirs' | 'contested'): void;
}

const layers = (): Layers => ({ solid: new GeoBuilder(), ice: new GeoBuilder(), glow: new GeoBuilder('plain') });

/** Builds in small steps and hands the page back in between, so the browser never freezes. */
export async function buildWorld(scene: Scene, env: Environment, low: boolean, stopped: () => boolean): Promise<World | null> {
  const pause = () => new Promise<void>((r) => setTimeout(r, 0));
  GeoBuilder.detail = low ? 0.6 : 1;
  const mats = surfaces(scene, low);
  const { snow } = mats;

  const glow = new StandardMaterial('glow', scene);
  glow.disableLighting = true;
  glow.emissiveColor = Color3.White();
  const glowMats = { plain: glow, wood: glow, stone: glow, snow: glow, ice: glow };

  // the range is far away: stretch the rock texture over whole faces
  const distant = stretched(mats.stone, 'distant', 0.075, 1.1);

  const freeze = (mesh: Mesh | Mesh[], shadows: 'cast' | 'receive' | 'both' | 'none'): void => {
    if (Array.isArray(mesh)) return mesh.forEach((m) => freeze(m, shadows));
    mesh.receiveShadows = shadows === 'receive' || shadows === 'both';
    if (shadows === 'cast' || shadows === 'both') env.castShadow(mesh);
    mesh.freezeWorldMatrix();
    mesh.doNotSyncBoundingInfo = true;
  };

  // one mesh per zone and material, so the camera can cull whole districts
  const zones = new Map<Zone, Layers>();
  for (const box of BOXES) {
    let g = zones.get(box.zone);
    if (!g) zones.set(box.zone, (g = layers()));
    buildSolid(g, box);
  }
  await pause();
  if (stopped()) return null;
  decorate(zones.get('B')!);
  for (const [zone, g] of zones) {
    freeze(g.solid.build(`zone_${zone}`, scene, mats), 'both');
    freeze(g.ice.build(`zone_${zone}_ice`, scene, mats), 'both');
    freeze(g.glow.build(`zone_${zone}_glow`, scene, glowMats), 'none');
  }

  await pause();
  if (stopped()) return null;
  const edge = layers(), woods = new GeoBuilder();
  buildEdges(edge, woods, low);
  freeze(woods.build('woods', scene, mats), 'none');
  freeze(edge.solid.build('edge', scene, mats), low ? 'none' : 'both');
  freeze(edge.ice.build('edge_ice', scene, mats), 'receive');

  freeze(buildGround(scene, snow), 'receive');
  const drifts = new GeoBuilder();
  buildDrifts(drifts);
  freeze(drifts.build('drifts', scene, mats), 'receive');

  await pause();
  if (stopped()) return null;
  const lake = new GeoBuilder('ice'), lakeIce = stretched(mats.ice, 'lake', 0.16, 0.6);
  buildLake(lake);
  freeze(lake.build('lake', scene, { ...mats, ice: lakeIce }), 'receive');

  const far = new GeoBuilder();
  buildMountains(far, low);
  freeze(far.build('mountains', scene, { plain: distant, wood: distant, stone: distant, snow: distant, ice: distant }), 'none');

  await pause();
  if (stopped()) return null;
  signs(scene, mats, freeze);
  springs(scene, low);
  const lift = chairlift(scene, mats, env);
  const beam = beaconBeam(scene);
  const ring = boomboxRing(scene);

  return {
    update(time, _dt) {
      lift(time);
      beam(time);
      ring.update(time);
    },
    setBoombox: ring.set,
  };
}

/** Lantern strings from the beacon deck out to the market stalls. */
function decorate(g: Layers) {
  const rnd = seeded(8);
  const string = (a: [number, number, number], b: [number, number, number], sag: number, bunting: boolean) => {
    const n = Math.round(Math.hypot(a[0] - b[0], a[2] - b[2]) / 0.7);
    const at = (t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag, a[2] + (b[2] - a[2]) * t];
    for (let i = 0; i < n; i++) {
      const p = at(i / n), q = at((i + 1) / n), m = at((i + 0.5) / n);
      g.solid.tube(p, q, 0.012, 0.012, PAINT.ink, 3, { caps: false });
      if (bunting) {
        const hex = [PAINT.red, PAINT.cream, PAINT.teal, PAINT.lamp][i % 4], dx = (q[0] - p[0]) * 0.32, dz = (q[2] - p[2]) * 0.32;
        const l: [number, number, number] = [m[0] - dx, m[1], m[2] - dz], r: [number, number, number] = [m[0] + dx, m[1], m[2] + dz], t: [number, number, number] = [m[0], m[1] - 0.34, m[2]];
        g.solid.tri(l, t, r, hex);
        g.solid.tri(r, t, l, hex);
      } else if (i % 2) lantern(g, m[0], m[1] - 0.13, m[2], 0.17 + rnd() * 0.04);
    }
  };
  const deck = 5.4;
  string([-0.9, deck + 1.4, -0.9], [-6.5, 3.2, -14], 1.1, false);
  string([0.9, deck + 1.4, -0.9], [6.5, 3.2, -19], 1.5, true);
  string([0.9, deck + 1.4, 0.9], [6.5, 3.2, 13.5], 1.1, false);
  string([-0.9, deck + 1.4, 0.9], [-6.5, 3.2, 18], 1.5, true);
  string([0.9, deck + 1.4, 0], [12.5, 3.2, -8], 1.1, true);
  string([-0.9, deck + 1.4, 0], [-13.5, 3.2, 8], 1.1, false);
}

/** The same surface seen at another scale. */
function stretched(from: PBRMaterial, name: string, scale: number, bump: number): PBRMaterial {
  const m = from.clone(name);
  for (const key of ['albedoTexture', 'bumpTexture'] as const) {
    const source = from[key];
    if (!(source instanceof Texture)) continue;
    const t = new Texture(source.url, source.getScene(), false, false, Texture.TRILINEAR_SAMPLINGMODE, null, () => { m[key] = null; });
    t.uScale = t.vScale = scale;
    t.anisotropicFilteringLevel = source.anisotropicFilteringLevel;
    if (key === 'bumpTexture') t.level = bump;
    m[key] = t;
  }
  return m;
}

/** One material per surface. The textures only carry grain and wear; the colour is in the vertices. */
function surfaces(scene: Scene, low: boolean): Record<Surface, PBRMaterial> {
  const make = (name: Surface, roughness: number, specular: number, lift: number, bump: number) => {
    const m = new PBRMaterial(name, scene);
    m.metallic = 0;
    m.roughness = roughness;
    m.specularIntensity = specular;
    if (name === 'plain') return m;
    // a file that fails to load is dropped, so the surface still draws in its plain colour
    const load = (file: string, drop: () => void) => {
      const t = new Texture(fresh(`/assets/textures/${file}.webp`), scene, false, false, Texture.TRILINEAR_SAMPLINGMODE, null, drop);
      t.anisotropicFilteringLevel = low ? 2 : 8;
      return t;
    };
    m.albedoTexture = load(name, () => { m.albedoTexture = null; });
    // the grain averages below white: lift it back, so painted colours come out as painted
    m.albedoColor = new Color3(lift, lift, lift);
    if (!low) {
      const t = load(`${name}_n`, () => { m.bumpTexture = null; });
      t.level = bump;
      m.bumpTexture = t;
    }
    return m;
  };
  const mats = {
    plain: make('plain', 0.7, 0.4, 1, 0),
    wood: make('wood', 0.82, 0.35, 1.3, 0.9),
    stone: make('stone', 0.92, 0.3, 1.28, 0.9),
    snow: make('snow', 0.78, 0.45, 1.06, 0.6),
    ice: make('ice', 0.2, 0.9, 1.25, 0.8),
  };
  mats.ice.emissiveColor = linear('#1B4358').scale(0.42);
  return mats;
}

/** Hand-painted trail signs. They tell players where they are without a HUD. */
function signs(scene: Scene, mats: Record<Surface, PBRMaterial>, freeze: (m: Mesh | Mesh[], s: 'cast' | 'both' | 'none') => void) {
  type Grade = 'circle' | 'square' | 'diamond';
  const posts: Array<[text: string, sub: string, grade: Grade, x: number, z: number, yaw: number]> = [
    ['Timber Row', 'Lodge and cabin', 'circle', -17.2, -13, Math.PI / 2],
    ['Ice Run', 'Boathouse and grotto', 'diamond', 17.2, -13.4, -Math.PI / 2],
    ['Hot springs', 'No splashing', 'circle', -3.2, 24.5, Math.PI],
    ['Depot', 'Staff only', 'square', -8.6, -28.4, 0],
    ['Ice Run', 'Thin ice. Probably', 'diamond', 17.4, 9.4, -Math.PI / 2],
    ['Timber Row', 'Wipe your feet', 'circle', -17.6, 11.6, Math.PI / 2],
  ];
  const W = 1024, H = 256, tex = new DynamicTexture('signTex', { width: W, height: H * posts.length }, scene, true);
  const c = tex.getContext() as unknown as CanvasRenderingContext2D;
  posts.forEach(([text, sub, grade], i) => {
    const y = i * H;
    c.fillStyle = '#12372F';
    c.fillRect(0, y, W, H);
    c.strokeStyle = '#FAF7F2';
    c.lineWidth = 10;
    c.strokeRect(18, y + 18, W - 36, H - 36);
    c.fillStyle = grade === 'circle' ? '#35B58F' : grade === 'square' ? '#3D8FE0' : '#17191C';
    c.strokeStyle = '#FAF7F2';
    c.lineWidth = 7;
    c.save();
    c.translate(130, y + H / 2);
    c.beginPath();
    if (grade === 'circle') c.arc(0, 0, 56, 0, Math.PI * 2);
    else { if (grade === 'diamond') c.rotate(Math.PI / 4); c.rect(-46, -46, 92, 92); }
    c.fill();
    c.stroke();
    c.restore();
    c.fillStyle = '#FAF7F2';
    c.textBaseline = 'middle';
    c.font = '400 92px "Bowlby One", sans-serif';
    c.fillText(text, 226, y + 104);
    c.fillStyle = '#FFC02E';
    c.font = '700 50px Overpass, sans-serif';
    c.fillText(sub, 230, y + 188);
  });
  tex.update();
  tex.anisotropicFilteringLevel = 8;
  const mat = new PBRMaterial('signMat', scene);
  mat.albedoTexture = tex;
  mat.metallic = 0;
  mat.roughness = 0.8;
  mat.backFaceCulling = false;
  const wood = new GeoBuilder();
  posts.forEach(([, , , x, z, yaw], i) => {
    const face = MeshBuilder.CreatePlane(`sign_${i}`, { width: 2.3, height: 0.58 }, scene);
    const n = posts.length;
    face.setVerticesData('uv', [0, 1 - (i + 1) / n, 1, 1 - (i + 1) / n, 1, 1 - i / n, 0, 1 - i / n]);
    face.position.set(x + Math.sin(yaw) * 0.075, 2.45, z + Math.cos(yaw) * 0.075);
    face.rotation.y = yaw;
    face.material = mat;
    face.isPickable = false;
    freeze(face, 'none');
    wood.box(x, 2.45, z, 2.42, 0.7, 0.1, PAINT.larchDark, { yaw });
    wood.pillow(0, 0, 0, 2.5, 0.16, 0.26, PAINT.snow, { round: 0.12, lump: 0.05, freq: 2, cell: 0.2, map: (p) => [x + p[0] * Math.cos(yaw) + p[2] * Math.sin(yaw), 2.86 + p[1], z - p[0] * Math.sin(yaw) + p[2] * Math.cos(yaw)], seed: i });
    for (const s of [-0.9, 0.9]) wood.tube([x + Math.cos(yaw) * s, 0, z - Math.sin(yaw) * s], [x + Math.cos(yaw) * s, 2.9, z - Math.sin(yaw) * s], 0.05, 0.05, PAINT.larchDark, 6);
  });
  freeze(wood.build('sign_wood', scene, mats), 'both');
}

/** Two thermal pools with drifting steam. */
function springs(scene: Scene, low: boolean) {
  const water = new PBRMaterial('water', scene);
  water.albedoColor = linear('#2FA7A5');
  water.emissiveColor = linear('#1C7F86').scale(0.55);
  water.metallic = 0;
  water.roughness = 0.12;
  const tex = new DynamicTexture('steamTex', 64, scene, false);
  const c = tex.getContext() as unknown as CanvasRenderingContext2D;
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 31);
  g.addColorStop(0, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  tex.update();
  tex.hasAlpha = true;
  for (const [x, z, w, d] of [[-6.6, 33, 6.1, 5.2], [6.9, 27.4, 5.4, 5.6]]) {
    const pool = MeshBuilder.CreateBox('pool', { width: w, depth: d, height: 0.08 }, scene);
    pool.position.set(x, 0.05, z);
    pool.material = water;
    pool.isPickable = false;
    pool.receiveShadows = true;
    pool.freezeWorldMatrix();
    const ps = new ParticleSystem('steam', low ? 14 : 34, scene);
    ps.particleTexture = tex;
    ps.emitter = new Vector3(x, 0.2, z);
    ps.minEmitBox = new Vector3(-w / 2, 0, -d / 2);
    ps.maxEmitBox = new Vector3(w / 2, 0.1, d / 2);
    ps.color1 = new Color4(1, 0.93, 0.86, 0.3);
    ps.color2 = new Color4(0.9, 0.93, 1, 0.2);
    ps.colorDead = new Color4(1, 1, 1, 0);
    ps.minSize = 1;
    ps.maxSize = 2.4;
    ps.minLifeTime = 2.5;
    ps.maxLifeTime = 4.5;
    ps.emitRate = low ? 4 : 9;
    ps.direction1 = new Vector3(-0.2, 0.5, -0.2);
    ps.direction2 = new Vector3(0.4, 1, 0.2);
    ps.minAngularSpeed = -0.4;
    ps.maxAngularSpeed = 0.4;
    ps.gravity = Vector3.Zero();
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.preWarmCycles = 120;
    ps.preWarmStepOffset = 3;
    ps.start();
  }
}

/** The lift still runs. Chairs pass over the square, high above anything you can stand on. */
function chairlift(scene: Scene, mats: Record<Surface, PBRMaterial>, env: Environment) {
  const x0 = 10.6, gap = 3.2, zEnd = 78, base = 13.5;
  const heightAt = (z: number) => base + Math.pow(z / 60, 2) * 5;
  const towers = new GeoBuilder('plain');
  for (const z of [-54, 54]) {
    towers.tube([x0 + gap / 2, -1, z], [x0 + gap / 2, heightAt(z) + 0.6, z], 0.42, 0.28, PAINT.spruce, 10);
    towers.box(x0 + gap / 2, heightAt(z) + 0.5, z, gap + 1, 0.34, 0.4, PAINT.spruce);
    for (const s of [0, gap]) towers.box(x0 + s, heightAt(z) + 0.2, z, 0.3, 0.3, 1.8, PAINT.lamp);
  }
  for (const s of [0, gap])
    for (let i = 0; i < 26; i++) {
      const z = -zEnd + i * 6;
      towers.tube([x0 + s, heightAt(z), z], [x0 + s, heightAt(z + 6), z + 6], 0.035, 0.035, PAINT.ink, 4, { caps: false });
    }
  const line = towers.build('lift_line', scene, mats)[0];
  line.freezeWorldMatrix();

  const chair = new GeoBuilder('plain');
  chair.tube([0, 0, 0], [0, -2, 0], 0.045, 0.045, PAINT.ink, 5);
  chair.box(0, -2.9, 0, 1.7, 0.1, 0.55, PAINT.red);
  chair.box(0, -2.5, -0.27, 1.7, 0.75, 0.08, PAINT.red);
  for (const s of [-0.8, 0.8]) chair.box(s, -2.45, -0.05, 0.07, 1, 0.5, PAINT.ink);
  chair.box(0, -2.0, -0.05, 1.7, 0.08, 0.08, PAINT.ink);
  chair.pillow(0, -2.8, 0.02, 1.6, 0.12, 0.46, PAINT.snow, { round: 0.14, lump: 0.04, freq: 2, cell: 0.25 });
  const template = chair.build('lift_chair', scene, mats)[0];
  const count = 16, nodes: TransformNode[] = [];
  for (let i = 0; i < count; i++) {
    const m = i === 0 ? template : template.createInstance(`lift_chair_${i}`);
    nodes.push(m);
    env.castShadow(m);
  }
  const loop = zEnd * 4;
  return (time: number) => {
    nodes.forEach((n, i) => {
      const s = (time * 2.2 + (i * loop) / count) % loop;
      const up = s < zEnd * 2;
      const z = up ? -zEnd + s : zEnd * 3 - s;
      n.position.set(up ? x0 : x0 + gap, heightAt(z), z);
      n.rotation.set(Math.sin(time * 1.1 + i * 2) * 0.035, up ? 0 : Math.PI, Math.sin(time * 0.8 + i) * 0.03);
    });
  };
}

function beaconBeam(scene: Scene) {
  const beam = MeshBuilder.CreateCylinder('beam', { height: 70, diameterTop: 5, diameterBottom: 1.3, tessellation: 20, cap: Mesh.NO_CAP }, scene);
  beam.position.set(0, 60, 0);
  const tex = new DynamicTexture('beamTex', { width: 4, height: 128 }, scene, false);
  const c = tex.getContext() as unknown as CanvasRenderingContext2D;
  const g = c.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, '#000000');
  g.addColorStop(1, '#4ff0d8');
  c.fillStyle = g;
  c.fillRect(0, 0, 4, 128);
  tex.update();
  const m = new StandardMaterial('beamMat', scene);
  m.disableLighting = true;
  m.emissiveTexture = tex;
  m.alphaMode = 1;
  m.alpha = 0.2;
  m.backFaceCulling = false;
  m.fogEnabled = false;
  beam.material = m;
  beam.isPickable = false;
  beam.freezeWorldMatrix();
  return (time: number) => {
    m.alpha = 0.17 + Math.sin(time * 1.3) * 0.035;
  };
}

function boomboxRing(scene: Scene) {
  const colors = { idle: '#FAF7F2', mine: '#FFC02E', theirs: '#FF6B5E', contested: '#FF8A3D' };
  const flatRing = (name: string, width: number, y: number, m: StandardMaterial) => {
    const n = 72, R = BOOMBOX.radius, pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      for (const r of [R - width, R]) pos.push(Math.sin(a) * r, 0, Math.cos(a) * r);
      if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const mesh = new Mesh(name, scene);
    mesh.setVerticesData('position', pos);
    mesh.setIndices(idx);
    mesh.position.set(BOOMBOX.x, y, BOOMBOX.z);
    m.disableLighting = true;
    m.backFaceCulling = false;
    mesh.material = m;
    mesh.isPickable = false;
    return mesh;
  };
  const m = new StandardMaterial('ringMat', scene), pm = new StandardMaterial('ringPulseMat', scene);
  flatRing('ring', 0.2, 0.025, m);
  const pulse = flatRing('ringPulse', 0.12, 0.03, pm);
  let state: keyof typeof colors = 'idle';
  const paint = () => {
    m.emissiveColor = Color3.FromHexString(colors[state]);
    pm.emissiveColor = m.emissiveColor;
  };
  paint();
  return {
    set(next: keyof typeof colors) {
      if (next === state) return;
      state = next;
      paint();
    },
    update(time: number) {
      // one pulse per beat of the track
      const t = (time * (76 / 60)) % 1;
      pulse.scaling.set(0.16 + t * 0.84, 1, 0.16 + t * 0.84);
      pm.alpha = (1 - t) * (state === 'idle' ? 0.35 : 0.8);
    },
  };
}
