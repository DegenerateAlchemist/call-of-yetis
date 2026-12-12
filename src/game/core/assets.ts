import { SceneLoader } from '@babylonjs/core/Loading/sceneLoader';
import { MeshoptCompression } from '@babylonjs/core/Meshes/Compression/meshoptCompression';
import { AssetContainer } from '@babylonjs/core/assetContainer';
import { Scene } from '@babylonjs/core/scene';
// features Babylon only adds when their file is imported
import '@babylonjs/core/Animations/animatable';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import '@babylonjs/core/Particles/particleSystemComponent';
import '@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent';
import '@babylonjs/core/Rendering/outlineRenderer';
import '@babylonjs/core/Rendering/depthRendererSceneComponent';
import '@babylonjs/loaders/glTF/2.0';
import { LOOKS } from '../../shared/looks';
import type { WeaponId } from '../../shared/types';
import { fresh } from './fresh';

// Self-hosted: the default points at Babylon's CDN and one failed request there would stop the game from starting.
MeshoptCompression.Configuration = { decoder: { url: '/vendor/meshopt/meshopt_decoder.js' } };

const TIMEOUT_MS = 12_000;

async function loadOnce(root: string, file: string, scene: Scene): Promise<AssetContainer> {
  let timer = 0;
  const timeout = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error(`${file} took too long to load`)), TIMEOUT_MS);
  });
  try {
    return await Promise.race([SceneLoader.LoadAssetContainerAsync(root, fresh(file), scene), timeout]);
  } finally {
    window.clearTimeout(timer);
  }
}

const load = (root: string, file: string, scene: Scene) => loadOnce(root, file, scene).catch(() => loadOnce(root, file, scene));

export interface GameAssets {
  yetis: AssetContainer[];
  clips: AssetContainer;
  /** light versions for other yetis */
  guns: Record<WeaponId, AssetContainer>;
  /** detailed versions for your own hands */
  gunsNear: Record<WeaponId, AssetContainer>;
  arms(look: number): Promise<AssetContainer>;
}

/** Loads everything a match needs. Rejects if a file fails twice; `onProgress` counts real files. */
export async function loadAssets(scene: Scene, onProgress: (done: number, total: number) => void): Promise<GameAssets> {
  const total = LOOKS.length + 5;
  let done = 0;
  const track = async (p: Promise<AssetContainer>) => {
    const c = await p;
    onProgress(++done, total);
    return c;
  };
  const yetiDir = '/assets/models/yeti/', gunDir = '/assets/models/weapons/';
  const [clips, ar, sniper, arNear, sniperNear, ...yetis] = await Promise.all([
    track(load(yetiDir, 'anims.glb', scene)),
    track(load(gunDir, 'ar.glb', scene)),
    track(load(gunDir, 'sniper.glb', scene)),
    track(load(gunDir, 'ar_near.glb', scene)),
    track(load(gunDir, 'sniper_near.glb', scene)),
    ...LOOKS.map((l) => track(load(yetiDir, `${l.file}.glb`, scene))),
  ]);
  return { yetis, clips, guns: { ar, sniper }, gunsNear: { ar: arNear, sniper: sniperNear }, arms: (look) => load(yetiDir, `arms_${LOOKS[look].file}.glb`, scene) };
}
