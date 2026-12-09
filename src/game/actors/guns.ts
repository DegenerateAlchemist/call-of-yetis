import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import type { WeaponId } from '../../shared/types';
import type { GameAssets } from '../core/assets';
import rig from './yetiRig.json';

/** Offset from the grip to a point on the gun, in the gun frame (+z barrel, +y up). */
export const gunPoint = (weapon: WeaponId, which: 'fore' | 'muzzle') => Vector3.FromArray(rig.guns[weapon][which]);

/** height of the red dot above the grip */
export const AR_SIGHT_HEIGHT = rig.sightHeight;

export interface Gun {
  /** origin in the grip, +z along the barrel */
  root: TransformNode;
  meshes: Mesh[];
}

/** `near` is the detailed model for your own hands. */
export function createGun(assets: GameAssets, weapon: WeaponId, name: string, scene: Scene, near = false): Gun {
  const root = new TransformNode(name, scene);
  root.rotationQuaternion = Quaternion.Identity();
  const meshes: Mesh[] = [];
  for (const source of (near ? assets.gunsNear : assets.guns)[weapon].meshes) {
    if (!(source instanceof Mesh) || source.getTotalVertices() === 0) continue;
    const mesh = source.clone(`${name}_${source.name}`, null);
    // the local transform stays: compressed vertices are scaled back up by it
    mesh.parent = root;
    mesh.setEnabled(true);
    if (mesh.material instanceof PBRMaterial) mesh.material.specularIntensity = 0.8;
    meshes.push(mesh);
  }
  if (near && weapon === 'ar') {
    const dot = MeshBuilder.CreateSphere(`${name}_dot`, { diameter: 0.0026, segments: 8 }, scene);
    dot.parent = root;
    dot.position.set(0, AR_SIGHT_HEIGHT, 0.055);
    const m = new StandardMaterial(`${name}_dotMat`, scene);
    m.disableLighting = true;
    m.emissiveColor = new Color3(1, 0.32, 0.16);
    dot.material = m;
    meshes.push(dot);
  }
  for (const m of meshes) m.isPickable = false;
  return { root, meshes };
}
