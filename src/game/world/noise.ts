/** Smooth 3D value noise and its fractal sums, in about -1..1. Deterministic, so every client builds the same map. */
const hash = (x: number, y: number, z: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
};

export function noise(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const s = (t: number) => t * t * (3 - 2 * t);
  const u = s(x - xi), v = s(y - yi), w = s(z - zi);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const plane = (k: number) => l(l(hash(xi, yi, k), hash(xi + 1, yi, k), u), l(hash(xi, yi + 1, k), hash(xi + 1, yi + 1, k), u), v);
  return l(plane(zi), plane(zi + 1), w);
}

export function fbm(x: number, y: number, z: number, octaves = 4): number {
  let sum = 0, amp = 0.5;
  for (let i = 0; i < octaves; i++) {
    sum += noise(x, y, z) * amp;
    amp *= 0.5;
    // the odd factor and shift keep the octaves from lining up on the grid
    x = x * 2.03 + 11.7; y = y * 2.03 + 5.3; z = z * 2.03 + 7.9;
  }
  return sum;
}

/** Sharp crests with smooth flanks, like eroded rock. 0..1 */
export function ridged(x: number, y: number, z: number, octaves = 5): number {
  let sum = 0, amp = 0.5, carry = 1;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise(x, y, z));
    const r = n * n * carry;
    carry = Math.min(1, r * 1.8);
    sum += r * amp;
    amp *= 0.5;
    x = x * 2.07 + 3.1; y = y * 2.07 + 8.7; z = z * 2.07 + 1.9;
  }
  return sum;
}
