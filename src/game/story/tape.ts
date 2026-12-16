import { Material } from '@babylonjs/core/Materials/material';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { GeoBuilder } from '../world/GeoBuilder';

/** Lofi's cassette, a little larger than life so it reads across the square. Lies in the xy plane, facing +z. */
export function createTape(scene: Scene): TransformNode {
  const g = new GeoBuilder('plain'), root = new TransformNode('tape', scene);
  g.box(0, 0, 0, 0.3, 0.19, 0.05, '#2C2F3A', { round: 0.012 });
  for (const z of [0.0265, -0.0265]) {
    g.box(0, 0.022, z, 0.25, 0.105, 0.004, '#FFC02E', { round: 0.001 });
    g.box(0, 0.062, z * 1.06, 0.25, 0.02, 0.004, '#E8542A', { round: 0.001 });
    g.box(0, 0.01, z * 1.08, 0.14, 0.045, 0.004, '#FAF7F2', { round: 0.001 });
    for (const x of [-0.045, 0.045]) g.tube([x, 0.01, z * 0.9], [x, 0.01, z * 1.2], 0.017, 0.017, '#2C2F3A', 10);
    g.box(0, -0.075, z, 0.17, 0.03, 0.006, '#3D4252', { round: 0.001 });
  }
  const paint = scene.getMaterialByName('plain') as Material;
  for (const m of g.build('tape', scene, { plain: paint, wood: paint, stone: paint, snow: paint, ice: paint })) (m as Mesh).parent = root;
  return root;
}
