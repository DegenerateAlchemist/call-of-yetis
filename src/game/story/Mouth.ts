import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';

/** The generator's muzzle and lip line, measured from the head joint. */
const MUZZLE = { y: -0.0294, z: 0.1254, rx: 0.132, ry: 0.1099, rz: 0.0796 };
/** Height of the painted smile across the face; the mouth hangs from it. */
const lip = (x: number) => -0.0648 + 0.05 * x + 2 * x * x;
const COLS = 18, ROWS = 8;

type Layer = { color: [number, number, number]; top: number; bottom: number; width: number; lift: number };
/** Parts from back to front. `top` and `bottom` are shares of the opening. */
const LAYERS: Layer[] = [
  { color: [0.035, 0.04, 0.07], top: 0, bottom: 1.13, width: 1.1, lift: 0.006 },
  { color: [0.3, 0.035, 0.06], top: 0.02, bottom: 1, width: 1, lift: 0.0072 },
  { color: [0.86, 0.27, 0.32], top: 0.62, bottom: 0.97, width: 0.68, lift: 0.0084 },
  { color: [0.95, 0.94, 0.9], top: 0.03, bottom: 0.2, width: 0.84, lift: 0.0084 },
];

/** A mouth that opens over the painted smile, drawn on the curve of the muzzle. */
export class Mouth {
  private readonly mesh: Mesh;
  private readonly at: Float32Array;

  constructor(head: TransformNode, scene: Scene) {
    const n = LAYERS.length * (COLS + 1) * (ROWS + 1), colors: number[] = [], normals: number[] = [], indices: number[] = [];
    this.at = new Float32Array(n * 3);
    LAYERS.forEach((layer, l) => {
      const base = l * (COLS + 1) * (ROWS + 1);
      for (let i = 0; i < (COLS + 1) * (ROWS + 1); i++) { colors.push(...layer.color, 1); normals.push(0, 0, 1); }
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const a = base + r * (COLS + 1) + c, b = a + COLS + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    });
    this.mesh = new Mesh('mouth', scene);
    const data = new VertexData();
    data.positions = this.at;
    data.normals = normals;
    data.colors = colors;
    data.indices = indices;
    data.applyToMesh(this.mesh, true);
    const m = new StandardMaterial('mouth', scene);
    m.specularColor = Color3.Black();
    m.backFaceCulling = false;
    this.mesh.material = m;
    this.mesh.parent = head;
    this.mesh.isPickable = false;
    this.mesh.alwaysSelectAsActiveMesh = true;
    this.mesh.setEnabled(false);
  }

  /** open: 0 shut to 1 shouting. wide: 0 for "oo" to 1 for "ee". */
  set(open: number, wide: number) {
    const on = open > 0.04;
    this.mesh.setEnabled(on);
    if (!on) return;
    const drop = 0.008 + open * 0.045, half = 0.031 + wide * 0.019 + open * 0.004;
    let i = 0;
    for (const { top, bottom, width, lift } of LAYERS) {
      for (let r = 0; r <= ROWS; r++) for (let c = 0; c <= COLS; c++) {
        const u = (c / COLS) * 2 - 1, share = top + (bottom - top) * (r / ROWS), x = u * half * width;
        // flat along the lip, round below it
        const round = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u), 2.6)));
        const y = lip(x) - share * drop * round;
        const k = 1 - (x / MUZZLE.rx) ** 2 - ((y - MUZZLE.y) / MUZZLE.ry) ** 2;
        this.at[i++] = x;
        this.at[i++] = y;
        this.at[i++] = MUZZLE.z + MUZZLE.rz * Math.sqrt(Math.max(0.02, k)) + lift;
      }
    }
    this.mesh.updateVerticesData('position', this.at);
  }

  dispose() {
    this.mesh.dispose(false, true);
  }
}
