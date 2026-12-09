// Frost city math & noise kernel
// Core scalar math, deterministic PRNG, DOM detection and 2D value/fBm noise.

const Noise = {
  fbm(px, py, octaves = 4) {
    let total = 0;
    let weight = 0.5;
    let freq = 1;
    for (let step = 0; step < octaves; step++) {
      total += weight * this.value(px * freq, py * freq);
      freq *= 2;
      weight *= 0.5;
    }
    return total;
  },

  value(px, py) {
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    const fx = px - ix;
    const fy = py - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);

    const n00 = this.hash(ix, iy);
    const n10 = this.hash(ix + 1, iy);
    const n01 = this.hash(ix, iy + 1);
    const n11 = this.hash(ix + 1, iy + 1);

    const row0 = n00 + (n10 - n00) * sx;
    const row1 = n01 + (n11 - n01) * sx;
    return row0 + (row1 - row0) * sy;
  },

  hash(gx, gy) {
    const raw = Math.sin(gx * 127.1 + gy * 311.7) * 43758.5453;
    return raw - Math.floor(raw);
  }
};

const U = {
  // Environment & UI formatting
  hasDOM() {
    return typeof document !== 'undefined' && typeof document.createElement === 'function';
  },

  el(elementId) {
    if (typeof document === 'undefined' || !document.getElementById) return null;
    return document.getElementById(elementId);
  },

  fmtTime(clockHours) {
    const wholeHour = Math.floor(clockHours) % 24;
    const wholeMin = Math.floor((clockHours % 1) * 60);
    return `${String(wholeHour).padStart(2, '0')}:${String(wholeMin).padStart(2, '0')}`;
  },

  // Deterministic Mulberry32 PRNG for reproducible Frost City generation
  seeded(initialSeed) {
    let state = initialSeed >>> 0;
    return () => {
      state = (state + 0x6D2B79F5) >>> 0;
      let mix = state;
      mix = Math.imul(mix ^ (mix >>> 15), mix | 1);
      mix ^= mix + Math.imul(mix ^ (mix >>> 7), mix | 61);
      return ((mix ^ (mix >>> 14)) >>> 0) / 4294967296;
    };
  },

  rand(minVal = 0, maxVal = 1) {
    return minVal + Math.random() * (maxVal - minVal);
  },

  randi(minInt, maxInt) {
    return Math.floor(minInt + Math.random() * (maxInt - minInt + 1));
  },

  pick(items) {
    return items[Math.floor(Math.random() * items.length)];
  },

  // Scalar interpolation, clamping and angle utilities
  clamp(val, lo, hi) {
    if (val < lo) return lo;
    if (val > hi) return hi;
    return val;
  },

  lerp(start, end, alpha) {
    return start + (end - start) * alpha;
  },

  smooth(edge0, edge1, val) {
    const norm = U.clamp((val - edge0) / (edge1 - edge0), 0, 1);
    return norm * norm * (3 - 2 * norm);
  },

  damp(rate, deltaSec) {
    return 1 - Math.exp(-rate * deltaSec);
  },

  wrap(radians) {
    const fullTurn = Math.PI * 2;
    let angle = radians;
    while (angle > Math.PI) angle -= fullTurn;
    while (angle < -Math.PI) angle += fullTurn;
    return angle;
  },

  dist2(x1, z1, x2, z2) {
    const dx = x1 - x2;
    const dz = z1 - z2;
    return dx * dx + dz * dz;
  },

  // Convert sRGB hex into linear-space THREE.Color for the HDR pipeline
  C(hexColor) {
    return new THREE.Color(hexColor).convertSRGBToLinear();
  }
};
