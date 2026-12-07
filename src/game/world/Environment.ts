import type { Camera } from '@babylonjs/core/Cameras/camera';
import { CascadedShadowGenerator } from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import { Scene } from '@babylonjs/core/scene';
import { fresh } from '../core/fresh';
import { HAZE, linear } from './palette';

/** Late afternoon: the sun is low in the west-south-west, so every wall throws a long blue shadow. */
export const SUN_DIRECTION = new Vector3(0.74, -0.44, -0.52).normalize();

export class Environment {
  readonly shadows: ShadowGenerator;
  private readonly snow: ParticleSystem;
  private readonly snowEmitter = new Vector3(0, 12, 0);
  private readonly sky: Mesh;

  constructor(private readonly scene: Scene, camera: Camera, private readonly low: boolean) {
    scene.clearColor = Color4.FromColor3(Color3.FromHexString(HAZE), 1);
    scene.ambientColor = Color3.Black();
    scene.fogMode = Scene.FOGMODE_LINEAR;
    scene.fogColor = Color3.FromHexString(HAZE);
    scene.fogStart = 60;
    scene.fogEnd = 640;

    const sky = new HemisphericLight('sky', new Vector3(0.1, 1, 0.05), scene);
    sky.diffuse = linear('#B4C3DE');
    sky.groundColor = linear('#A8A3AE');
    sky.specular = Color3.Black();
    sky.intensity = 1.4;

    const sun = new DirectionalLight('sun', SUN_DIRECTION, scene);
    sun.diffuse = linear('#FFCB93');
    sun.specular = linear('#FFD9A8');
    sun.intensity = 3.6;
    sun.position = SUN_DIRECTION.scale(-70);

    this.shadows = this.createShadows(sun, camera);
    this.sky = this.createSky();
    this.snow = this.createSnowfall();
    this.createPostProcess(camera);
  }

  castShadow(mesh: AbstractMesh) {
    this.shadows.addShadowCaster(mesh, false);
  }

  update(eye: Vector3) {
    this.snowEmitter.set(eye.x, eye.y + 11, eye.z);
    this.sky.position.copyFrom(eye);
  }

  private createShadows(sun: DirectionalLight, camera: Camera) {
    if (this.low || !CascadedShadowGenerator.IsSupported) {
      sun.autoUpdateExtends = true;
      const plain = new ShadowGenerator(this.low ? 1024 : 2048, sun);
      plain.usePercentageCloserFiltering = true;
      plain.filteringQuality = ShadowGenerator.QUALITY_LOW;
      plain.bias = 0.004;
      plain.normalBias = 0.03;
      const map = plain.getShadowMap();
      if (map) map.refreshRate = 2;
      return plain;
    }
    const csm = new CascadedShadowGenerator(1536, sun, undefined, camera);
    csm.numCascades = 3;
    csm.lambda = 0.78;
    csm.shadowMaxZ = 75;
    csm.stabilizeCascades = true;
    csm.cascadeBlendPercentage = 0.08;
    csm.depthClamp = true;
    csm.autoCalcDepthBounds = false;
    csm.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
    csm.bias = 0.006;
    csm.normalBias = 0.02;
    return csm;
  }

  private createSky(): Mesh {
    const N = 96, M = 48, pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
      const phi = (j / M) * Math.PI, th = (i / N) * Math.PI * 2;
      pos.push(Math.sin(phi) * Math.sin(th) * 380, Math.cos(phi) * 380, Math.sin(phi) * Math.cos(th) * 380);
      uv.push(i / N, j / M);
      if (i < N && j < M) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    }
    const dome = new Mesh('sky', this.scene);
    dome.setVerticesData('position', pos);
    dome.setVerticesData('uv', uv);
    dome.setIndices(idx);
    const mat = new StandardMaterial('skyMat', this.scene);
    mat.disableLighting = true;
    // painted by tools/textures/bake.py; without it the dome is plain haze
    const tex = new Texture(fresh('/assets/textures/sky.webp'), this.scene, true, false, Texture.BILINEAR_SAMPLINGMODE, null, () => {
      mat.emissiveTexture = null;
      mat.emissiveColor = Color3.FromHexString(HAZE);
    });
    tex.wrapV = Texture.CLAMP_ADDRESSMODE;
    mat.emissiveTexture = tex;
    mat.emissiveColor = Color3.Black();
    mat.backFaceCulling = false;
    mat.fogEnabled = false;
    dome.material = mat;
    dome.isPickable = false;
    dome.applyFog = false;
    dome.alwaysSelectAsActiveMesh = true;
    return dome;
  }

  private createSnowfall(): ParticleSystem {
    const tex = new DynamicTexture('flakeTex', 32, this.scene, false);
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    const g = c.createRadialGradient(16, 16, 0, 16, 16, 15);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.7)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 32, 32);
    tex.update();
    tex.hasAlpha = true;
    const ps = new ParticleSystem('snowfall', this.low ? 90 : 260, this.scene);
    ps.particleTexture = tex;
    ps.emitter = this.snowEmitter;
    ps.minEmitBox = new Vector3(-22, -6, -22);
    ps.maxEmitBox = new Vector3(22, 4, 22);
    ps.color1 = new Color4(1, 0.95, 0.88, 0.85);
    ps.color2 = new Color4(0.92, 0.95, 1, 0.6);
    ps.colorDead = new Color4(1, 1, 1, 0);
    ps.minSize = 0.03;
    ps.maxSize = 0.085;
    ps.minLifeTime = 5;
    ps.maxLifeTime = 9;
    ps.emitRate = this.low ? 13 : 38;
    ps.gravity = new Vector3(0, -0.12, 0);
    ps.direction1 = new Vector3(0.3, -1.1, -0.4);
    ps.direction2 = new Vector3(1.1, -1.8, 0.3);
    ps.minEmitPower = 0.8;
    ps.maxEmitPower = 1.2;
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.preWarmCycles = 160;
    ps.preWarmStepOffset = 4;
    ps.start();
    return ps;
  }

  private createPostProcess(camera: Camera) {
    const tone = (ip: ImageProcessingConfiguration) => {
      ip.toneMappingEnabled = true;
      ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_KHR_PBR_NEUTRAL;
      ip.exposure = 1;
      ip.contrast = 1.05;
    };
    if (this.low) return tone(this.scene.imageProcessingConfiguration);
    const p = new DefaultRenderingPipeline('post', true, this.scene, [camera]);
    p.samples = 4;
    p.fxaaEnabled = true;
    p.bloomEnabled = true;
    p.bloomThreshold = 0.92;
    p.bloomWeight = 0.22;
    p.bloomKernel = 48;
    p.bloomScale = 0.4;
    p.imageProcessingEnabled = true;
    tone(p.imageProcessing.imageProcessingConfiguration);
    p.imageProcessing.vignetteEnabled = true;
    p.imageProcessing.vignetteWeight = 1.1;
    p.imageProcessing.vignetteColor = new Color4(0.12, 0.1, 0.2, 0);
  }

  dispose() {
    this.snow.dispose();
  }
}

export const makeGlowDisc = (scene: Scene, name: string, radius: number, hex: string, alpha: number) => {
  const disc = MeshBuilder.CreateDisc(name, { radius, tessellation: 40 }, scene);
  const m = new StandardMaterial(`${name}Mat`, scene);
  m.disableLighting = true;
  m.emissiveColor = Color3.FromHexString(hex);
  m.alpha = alpha;
  disc.material = m;
  disc.isPickable = false;
  return disc;
};
