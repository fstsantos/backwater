/* Shared constants, hashing, RNG and noise. Everything hangs off one global: BR.
   Every file wraps its contents in BR.module(). Those marked as shared are also handed, as source text, to the
   background workers (workers.js), so they must not touch the page or three.js. */
'use strict';
var BR = { shared: [], module(f, shared) { if (shared) BR.shared.push(f); f(BR); } };

BR.module(function (BR) {
  BR.CELL = 3.6;            // metres per maze cell
  BR.N = 8;                 // cells per chunk side
  BR.CHUNK = BR.CELL * BR.N;
  BR.SUB = 4;               // floor-height samples per cell side
  BR.SUBM = BR.CELL / BR.SUB;
  BR.HALF = 0.2;            // half wall thickness
  BR.FLOORS = 8;            // storeys in the building
  BR.RISE = 5.4;            // from one floor to the next
  BR.SLAB = 0.4;            // thickness of a floor
  BR.START = 3;             // the walk begins on the fourth floor
  BR.VOID = -99;            // floor height where there is no floor
  BR.HIGH = 99;             // "ceiling" of a cell that is open to the storey above
  BR.ATLAS = 10;            // light atlas holds 10x10 chunks of every storey, addressed toroidally

  BR.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  BR.lerp = (a, b, t) => a + (b - a) * t;
  BR.smooth = (a, b, v) => { const t = BR.clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  BR.mod = (a, n) => ((a % n) + n) % n;

  // Integer hash -> uint32
  function hash(x, y, s) {
    let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
  }
  BR.hash = hash;
  BR.hash01 = (x, y, s) => hash(x, y, s) / 4294967296;
  BR.strSeed = str => { let h = 2166136261; for (const c of String(str)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };

  class Rng {
    constructor(seed) { this.s = seed >>> 0; }
    f() {
      let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    range(a, b) { return a + (b - a) * this.f(); }
    int(n) { return Math.floor(this.f() * n); }          // 0..n-1
    chance(p) { return this.f() < p; }
    pick(a) { return a[this.int(a.length)]; }
    weighted(pairs) {                                    // [[value, weight], ...]
      let t = 0; for (const p of pairs) t += p[1];
      let r = this.f() * t;
      for (const p of pairs) { r -= p[1]; if (r < 0) return p[0]; }
      return pairs[pairs.length - 1][0];
    }
  }
  BR.Rng = Rng;

  // Smooth value noise over the plane
  BR.noise = function (x, y, s) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    let u = x - x0, v = y - y0;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const a = BR.hash01(x0, y0, s), b = BR.hash01(x0 + 1, y0, s);
    const c = BR.hash01(x0, y0 + 1, s), d = BR.hash01(x0 + 1, y0 + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };

  // Half floats, for the light textures
  const F = new Float32Array(1), I = new Uint32Array(F.buffer);
  BR.half = function (v) {
    F[0] = v; const x = I[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112, m = x & 0x7fffff;
    if (e <= 0) return e < -10 ? s : s | ((m | 0x800000) >>> (14 - e));
    return e >= 31 ? s | 0x7bff : s | (e << 10) | (m >>> 13);
  };
  BR.unhalf = function (h) {
    const s = h & 0x8000 ? -1 : 1, e = (h >>> 10) & 31, m = h & 1023;
    return e ? s * Math.pow(2, e - 15) * (1 + m / 1024) : s * m * 5.9604645e-8;
  };

  // The swell of the water: [x frequency, z frequency, speed, phase, share of the height]. shaders.js draws the same sum
  BR.WAVES = [[0.42, 0.19, 0.95, 0.0, 0.34], [-0.23, 0.55, 1.12, 1.7, 0.26], [0.88, -0.47, 1.55, 4.1, 0.17], [-1.05, -0.83, 1.83, 2.6, 0.12], [1.72, 0.94, 2.25, 5.3, 0.07], [-0.71, 2.13, 2.52, 0.9, 0.04]];
  BR.swell = function (x, z, t) { let h = 0; for (const w of BR.WAVES) h += Math.sin(w[0] * x + w[1] * z + w[2] * t + w[3]) * w[4]; return h; };
}, true);
