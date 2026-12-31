/* What moves in the metro, as shapes to be drawn again and again: one car of each kind of train with its doors, the steps of
   the escalators, the leaves of the glass doors, turnstile arms, letters of the screens. trains.js moves them.
   A car lies along z round its own middle: y = 0 is its floor, level with the platform. It is 14.4 m long, its three doors on
   each side 4.8 m apart, and so are those of the next car: every train stops with all its doors where the platform has them */
'use strict';
BR.module(function (BR) {
  const { T, Z, clamp, lerp } = BR, S = BR.shapes, M = BR.metro, { DOOR, CAR, STEP } = M, TAU = 6.283185307, UV = [[0, 0], [1, 0], [1, 1], [0, 1]], UP = [0, 1, 0];
  const { write, width, pad, bend, unit } = BR.bureau.tools, over = BR.bureau.over, INSIDE = 8, PANE = 13;            // INSIDE: lit by the lamps of the car itself (surfFS); PANE: glass (glassFS)
  const W = 1.45, IN = 1.36, TOP = 2.0, OPEN = 0.65, ROOF = 2.24, SILL = 0.86, HEAD = 1.74;     // half the width outside and inside, the height of the doors, half their width, the ceiling, the windows
  const STEEL = [0.72, 0.74, 0.75], BLACK = [0.028, 0.029, 0.032];
  // blue and green: short cars of steel, each with a door at either end that leads to the next one; long: one room from end to end, with folds where the cars meet
  const KIND = BR.metro.KIND = {
    blue: { long: false, side: STEEL, ribs: true, stripe: [0.06, 0.17, 0.56], door: [0.22, 0.46, 0.72], face: [0.09, 0.10, 0.12], seat: [0.10, 0.22, 0.50], wall: [0.80, 0.81, 0.78], bar: STEEL, cars: 7 },
    green: { long: false, side: STEEL, ribs: false, stripe: [0.05, 0.36, 0.20], door: [0.66, 0.68, 0.69], face: [0.10, 0.11, 0.11], seat: [0.10, 0.36, 0.24], wall: [0.82, 0.83, 0.80], bar: STEEL, cars: 7 },
    long: { long: true, side: [0.62, 0.64, 0.66], ribs: false, stripe: [0.93, 0.70, 0.045], door: [0.50, 0.52, 0.54], face: [0.05, 0.052, 0.058], seat: [0.66, 0.50, 0.24], wall: [0.88, 0.89, 0.87], bar: STEEL, cars: 11 },
  };
  const DOORS = [-DOOR, 0, DOOR];
  const ends = K => (K.long ? CAR / 2 : CAR / 2 - 0.22);
  // The windows on one side: between two doors a pair of them, one more beyond the outer doors
  const windows = K => { const o = []; for (const d of [-DOOR, 0]) o.push([d + 0.98, d + 2.32], [d + 2.48, d + 3.82]); const e = ends(K) - (K.long ? 0.62 : 0.55); o.push([-e, -DOOR - 0.98], [DOOR + 0.98, e]); return o; };
  // Rectangles of a wall that has holes: [z0, z1, y0, y1] with the holes cut out
  function pierced(z0, z1, y0, y1, holes) {
    const zs = [...new Set([z0, z1, ...holes.flatMap(h => [h[0], h[1]])])].filter(v => v >= z0 && v <= z1).sort((a, b) => a - b), ys = [...new Set([y0, y1, ...holes.flatMap(h => [h[2], h[3]])])].filter(v => v >= y0 && v <= y1).sort((a, b) => a - b), o = [];
    for (let j = 0; j + 1 < ys.length; j++) { let from = null; for (let i = 0; i < zs.length; i++) { const free = i + 1 < zs.length && !holes.some(h => zs[i] >= h[0] - 1e-6 && zs[i + 1] <= h[1] + 1e-6 && ys[j] >= h[2] - 1e-6 && ys[j + 1] <= h[3] + 1e-6); if (free && from === null) from = zs[i]; if (!free && from !== null) { o.push([from, zs[i], ys[j], ys[j + 1]]); from = null; } } } return o;
  }
  // Nothing along the train is longer than a step or two: in the curves it follows the track, and long pieces would come apart from short ones
  const PART = 1.8, along = (a, b, f) => { const e = Math.sign(b - a) || 1; let p = a; while ((b - p) * e > 1e-6) { let q = e > 0 ? (Math.floor(p / PART + 1e-6) + 1) * PART : (Math.ceil(p / PART - 1e-6) - 1) * PART; if ((q - b) * e > 0) q = b; f(p, q); p = q; } };
  const sheet = (g, x, k, a, b, y0, y1, s0, s1) => along(a, b, (z0, z1) => g.quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], [k, 0, 0], [[z0, y0], [z1, y0], [z1, y1], [z0, y1]], s0 === undefined ? undefined : [s0, s0, s1, s1]));
  const lid = (g, x0, x1, a, b, y, up, sh) => (sh ? one(g, x0, x1, a, b, y, up, sh) : along(a, b, (z0, z1) => one(g, x0, x1, z0, z1, y, up))), one = (g, x0, x1, z0, z1, y, up, sh) => g.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, up, 0], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], sh);

  // ---- outside ---------------------------------------------------------------------------------
  function outside(g, K) {
    const L = ends(K), holes = DOORS.map(d => [d - OPEN, d + OPEN, 0, TOP]).concat(windows(K).map(w => [w[0], w[1], SILL, HEAD])); g.zone = Z.METRO; g.span = [-1.2, 5];
    for (const k of [-1, 1]) {
      const x = k * W; g.mat(T.METAL, K.side); for (const [a, b, y0, y1] of pierced(-L, L, -0.05, 2.12, holes)) sheet(g, x, k, a, b, y0, y1); g.mat(T.PAINT, [0.075, 0.077, 0.082]); sheet(g, x, k, -L, L, -0.78, -0.05);
      // a dark band round the windows, the stripes, the ribs under them
      g.mat(T.PAINT, K.long ? [0.045, 0.047, 0.052] : [0.52, 0.53, 0.54]); for (const [a, b, y0, y1] of pierced(-L, L, SILL - 0.07, HEAD + 0.07, holes.map(h => (h[2] ? h : [h[0] - 0.09, h[1] + 0.09, 0, 3])))) if (K.long || windows(K).some(w => a >= w[0] - 0.075 && b <= w[1] + 0.075)) sheet(g, x + k * 0.004, k, a, b, y0, y1);
      const free = DOORS.map(d => [d - OPEN - 0.09, d + OPEN + 0.09, -1, 3]); g.mat(T.PAINT, K.stripe); for (const [y0, y1] of K.long ? [[2.0, 2.12]] : [[0.52, 0.60], [0.66, 0.70]]) for (const [a, b, p, q] of pierced(-L, L, y0, y1, K.long ? [] : free)) sheet(g, x + k * 0.005, k, a, b, p, q);
      if (K.ribs) { g.mat(T.PAINT, [0.40, 0.41, 0.42]); for (let i = 0; i < 9; i++) for (const [a, b, p, q] of pierced(-L, L, 0.02 + i * 0.05, 0.034 + i * 0.05, free)) sheet(g, x + k * 0.004, k, a, b, p, q); }
      g.mat(T.METAL, [0.56, 0.57, 0.58]); for (const d of DOORS) { for (const e of [-1, 1]) sheet(g, x + k * 0.010, k, d + e * (OPEN + 0.045) - 0.045, d + e * (OPEN + 0.045) + 0.045, -0.02, TOP + 0.08); sheet(g, x + k * 0.010, k, d - OPEN - 0.09, d + OPEN + 0.09, TOP, TOP + 0.08); lid(g, Math.min(k * IN, k * (W + 0.02)), Math.max(k * IN, k * (W + 0.02)), d - OPEN, d + OPEN, 0.002, 1); }
      g.mat(T.PAINT, [1.0, 0.45, 0.08], 1.6, 3); for (const d of DOORS) sheet(g, x + k * 0.006, k, d + OPEN + 0.16, d + OPEN + 0.22, 1.86, 1.92);
      const R = [[W, 2.12], [W - 0.03, 2.26], [1.28, 2.42], [0.98, 2.52], [0, 2.56]]; g.mat(T.PAINT, [0.34, 0.35, 0.36]); for (let i = 0; i + 1 < R.length; i++) { const [a, y] = R[i], [b, h] = R[i + 1], n = unit([(h - y) * k, a - b, 0]); along(-L, L, (p, q) => g.quad([k * a, y, p], [k * a, y, q], [k * b, h, q], [k * b, h, p], n, [[p, 0], [q, 0], [q, 0.3], [p, 0.3]])); }
    }
    // underneath: the frame, what hangs from it, and two bogies on their wheels
    g.mat(T.PAINT, [0.05, 0.05, 0.052]); lid(g, -W, W, -L, L, -0.55, -1); for (const z of [-5.0, 5.0]) { g.box(0, -0.86, z, 2.0, 0.26, 2.7, 0, 't'); for (const e of [-1.05, 1.05]) for (const k of [-1, 1]) { g.mat(T.METAL, [0.34, 0.34, 0.34]); g.spin([k * 0.86, -0.54, z + e], [k, 0, 0], [[-0.07, 0], [-0.07, 0.40], [0.07, 0.40], [0.07, 0]], 18); g.mat(T.PAINT, [0.05, 0.05, 0.052]); } } for (const [z, l] of [[-1.9, 1.6], [0.3, 1.9], [2.3, 1.2]]) g.box(0.55 * (z > 1 ? -1 : 1), -0.92, z, 1.2, 0.40, l, 0, 't');
    if (!K.long) for (const e of [-1, 1]) {                // the end walls, with the hole for the door to the next car, and the coupling
      const z = e * L, put = (x0, x1, y0, y1) => g.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, e], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]); g.mat(T.PAINT, [0.20, 0.205, 0.215]); put(-W, -0.42, -0.5, 2.3); put(0.42, W, -0.5, 2.3); put(-0.42, 0.42, 1.98, 2.3); put(-0.42, 0.42, -0.5, 0); g.mat(T.PAINT, [0.07, 0.07, 0.072]); g.box(0, -0.72, z + e * 0.12, 0.22, 0.20, 0.30); g.mat(T.METAL, [0.42, 0.43, 0.44]); g.box(0, -0.025, z + e * 0.11, 0.86, 0.025, 0.24);
    }
  }
  // The front of a train. It looks towards -z; the far end is the same, turned round
  function front(g, K) {
    const L = ends(K), z = -L, S_ = [[-0.80, 0.02, W - 0.02], [-0.30, 0.52, W - 0.06], [0.55, 0.60, W - 0.07], [0.95, 0.52, W - 0.08], [2.05, 0.16, W - 0.14], [2.42, 0.02, 1.10]], at = (r, i) => { const [y, d, w] = r, a = i / 10 * 2 - 1, q = 1 - Math.pow(Math.abs(a), 5); return [a * w, y, z - 0.02 - d * q]; }; g.zone = Z.METRO; g.span = [-1.2, 5]; const face = K.long ? [0.60, 0.62, 0.64] : [0.78, 0.79, 0.80];
    for (let j = 0; j + 1 < S_.length; j++) { g.mat(T.PLUSH, j === 0 ? [0.09, 0.09, 0.095] : j === 1 && !K.long ? K.stripe : j === 3 ? K.face : j > 3 ? face.map(v => v * 0.6) : face, 0, 4); for (let i = 0; i < 10; i++) { const a = at(S_[j], i), b = at(S_[j], i + 1), c = at(S_[j + 1], i + 1), d = at(S_[j + 1], i), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = unit([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]), s = n[2] > 0 ? -1 : 1; g.quad(a, b, c, d, n.map(q => q * s), UV); } }
    const put = (x0, x1, y0, y1, d, c, glow) => { g.mat(T.PAINT, c, glow || 0, glow ? 3 : 0); g.quad([x0, y0, z - d], [x1, y0, z - d], [x1, y1, z - d], [x0, y1, z - d], [0, 0, -1], UV); }; put(-0.42, 0.42, 1.74, 1.90, 0.40, [0.015, 0.012, 0.01]); g.mat(T.PAINT, [0.05, 0.05, 0.05]); g.box(0.30, 1.02, z - 0.545, 0.018, 0.62, 0.012);
  }
  const lights = (g, K, red) => { const z = -ends(K); g.zone = Z.METRO; g.mat(T.PAINT, red ? [1.0, 0.03, 0.02] : [1.0, 0.98, 0.90], red ? 4.5 : 7.5, 3); for (const k of [-1, 1]) for (const [y, r] of red ? [[0.34, 0.075]] : [[0.36, 0.085], [2.16, 0.05]]) g.disc([k * (y > 2 ? 0.78 : 1.02), y, z - (y > 2 ? 0.20 : 0.52)], [0, 0, -1], r, 14); };

  // ---- inside ----------------------------------------------------------------------------------
  function inside(g, K) {
    const L = ends(K), holes = DOORS.map(d => [d - OPEN, d + OPEN, 0, TOP]).concat(windows(K).map(w => [w[0], w[1], SILL, HEAD])), P = (l, c, glow) => g.mat(l, c, glow || 0, glow ? 3 : INSIDE); g.zone = Z.METRO; g.span = [0, ROOF];
    P(T.PAINT, [0.19, 0.195, 0.205]); for (const [a, b, s] of [[-IN, -0.9, 0.62], [-0.9, 0.9, 0.95], [0.9, IN, 0.62]]) for (let z = -L; z < L - 0.01; z += CAR / 8) { const e = Math.min(L, z + CAR / 8); lid(g, a, b, z, e, 0.004, 1, a < -1 ? [0.55, 0.95, 0.95, 0.55] : b > 1 ? [0.95, 0.55, 0.55, 0.95] : undefined); }
    for (const k of [-1, 1]) {
      const x = k * IN; P(T.PAINT, K.wall); for (const [a, b, y0, y1] of pierced(-L, L, 0, 2.02, holes)) sheet(g, x, -k, a, b, y0, y1, 0.60 + 0.20 * y0, 0.60 + 0.20 * y1);
      P(T.PAINT, [0.60, 0.61, 0.60]); for (const [a, b, y0, y1] of holes) { const j = z => (z0 => g.quad([x, y0, z0], [k * W, y0, z0], [k * W, y1, z0], [x, y1, z0], [0, 0, z === a ? 1 : -1], UV))(z); j(a); j(b); if (y0) lid(g, Math.min(x, k * W), Math.max(x, k * W), a, b, y0, 1); lid(g, Math.min(x, k * W), Math.max(x, k * W), a, b, y1, -1); }
      P(T.PAINT, [0.10, 0.10, 0.105]); for (const w of windows(K)) for (const [a, b, y0, y1] of [[w[0] - 0.03, w[1] + 0.03, SILL - 0.03, SILL], [w[0] - 0.03, w[1] + 0.03, HEAD, HEAD + 0.03], [w[0] - 0.03, w[0], SILL, HEAD], [w[1], w[1] + 0.03, SILL, HEAD]]) sheet(g, x - k * 0.003, -k, a, b, y0, y1);
      // the slope between wall and ceiling, with the plan of the line over the doors, and the lamps
      P(T.PAINT, K.wall); along(-L, L, (p, q) => g.quad([x, 2.02, p], [x, 2.02, q], [k * 1.02, ROOF, q], [k * 1.02, ROOF, p], unit([-k * 0.5, -1, 0]), [[p, 0], [q, 0], [q, 0.4], [p, 0.4]])); P(T.PAINT, [1.0, 1.02, 1.0], 5.2); for (let z = -L + 0.12; z < L - 0.2; z += 1.8) { const e = Math.min(z + 1.68, L - 0.1); lid(g, Math.min(k * 0.72, k * 0.90), Math.max(k * 0.72, k * 0.90), z, e, ROOF - 0.012, -1); }
      for (const d of DOORS) { const n = unit([-k * 0.54, -0.84, 0]), Q = (z, t, o) => [k * lerp(1.33, 1.05, t) + n[0] * o, lerp(2.04, 2.22, t) + n[1] * o, z]; P(T.PAINT, [0.93, 0.93, 0.92]); g.quad(Q(d - 0.62, 0.05, 0.004), Q(d + 0.62, 0.05, 0.004), Q(d + 0.62, 0.95, 0.004), Q(d - 0.62, 0.95, 0.004), n, UV); P(T.PAINT, K.stripe); g.quad(Q(d - 0.54, 0.46, 0.006), Q(d + 0.54, 0.46, 0.006), Q(d + 0.54, 0.54, 0.006), Q(d - 0.54, 0.54, 0.006), n, UV); g.fine = true; P(T.PAINT, [0.10, 0.10, 0.10]); for (let i = 0; i < 11; i++) g.quad(Q(d - 0.516 + i * 0.1, 0.40, 0.008), Q(d - 0.484 + i * 0.1, 0.40, 0.008), Q(d - 0.484 + i * 0.1, 0.60, 0.008), Q(d - 0.516 + i * 0.1, 0.60, 0.008), n, UV); g.fine = false; }
      // seats along the wall between the doors
      const bench = (a, b) => {
        const n = Math.round((b - a) / 0.48), w = (b - a) / n; P(T.PAINT, K.long ? [0.86, 0.87, 0.85] : [0.60, 0.61, 0.60]); g.block(Math.min(k * IN, k * 0.93), 0.20, a, Math.max(k * IN, k * 0.93), 0.40, b, ''); g.quad([k * 0.96, 0.20, a], [k * 0.96, 0.20, b], [k * 1.12, 0, b], [k * 1.12, 0, a], [-k, 0, 0], UV);
        for (let i = 0; i < n; i++) { const z = a + (i + 0.5) * w; P(T.PLUSH, K.seat); g.within = 0; pad(g, [k * 1.13, 0.425, z], [0, 0, 1], UP, w - 0.03, 0.42, 0.05, 5, 12); pad(g, [k * 1.325, 0.66, z], [0, 0, 1], [-k, 0.10, 0], w - 0.03, 0.40, 0.05, 5, 12); }
      };
      for (const d of [-DOOR, 0]) bench(d + 0.98, d + 3.82); const e = L - (K.long ? 0.62 : 0.55); bench(DOOR + 0.98, e); bench(-e, -DOOR - 0.98);
      // glass beside the doors, held by a bent bar from floor to ceiling
      for (const d of DOORS) for (const s of [-1, 1]) { const z = d + s * 0.90; P(T.METAL, K.bar); g.tube(bend([[k * 0.80, 0.03, z], [k * 0.78, 0.55, z], [k * 0.80, 1.35, z], [k * 0.93, 1.85, z], [k * 1.00, 2.20, z]], 3), 0.017, 7); g.tube([[k * 0.80, 0.52, z], [k * 1.34, 0.52, z]], 0.012, 6); g.tube([[k * 0.80, 1.32, z], [k * 1.34, 1.32, z]], 0.012, 6); }
    }
    P(T.PAINT, [0.90, 0.905, 0.89]); lid(g, -1.02, 1.02, -L, L, ROOF, -1); P(T.PAINT, [0.40, 0.41, 0.41]); for (let z = -L + 1.8; z < L; z += 3.6) lid(g, -0.24, 0.24, z - 0.55, z + 0.55, ROOF - 0.004, -1); g.fine = true; P(T.PAINT, [0.16, 0.16, 0.165]); for (let z = -L + 1.8; z < L; z += 3.6) for (let i = -5; i <= 5; i++) lid(g, -0.22, 0.22, z + i * 0.1 - 0.018, z + i * 0.1 + 0.018, ROOF - 0.006, -1); g.fine = false;
    // rails overhead and poles in the middle, before the doors
    P(T.METAL, K.bar); for (const k of [-1, 1]) g.tube(Array.from({ length: 9 }, (_, i) => [k * 0.52, 1.93, lerp(-L + 0.3, L - 0.3, i / 8)]), 0.016, 7); for (let z = -L + 0.9; z < L; z += 2.4) for (const k of [-1, 1]) g.tube([[k * 0.52, 1.93, z], [k * 0.52, ROOF, z]], 0.012, 5); P(K.long ? T.PLUSH : T.METAL, K.long ? [0.93, 0.70, 0.04] : K.bar); for (const d of DOORS) g.tube([[0, 0, d], [0, ROOF, d]], 0.018, 8);
    if (K.long) for (const e of [-1, 1]) {                  // where two of them are joined: folds of grey rubber on all sides, narrower than the rest
      const w = 1.02, h = 2.06, n = 7; for (let i = 0; i < n; i++) { const z0 = e * (L - i * 0.40 / n), z1 = e * (L - (i + 1) * 0.40 / n), zm = (z0 + z1) / 2, q = 0.05; P(T.PAINT, [0.24, 0.245, 0.25]); for (const [a, b, s] of [[z0, zm, 1], [zm, z1, -1]]) { const u0 = s > 0 ? 0 : q, u1 = s > 0 ? q : 0; for (const k of [-1, 1]) g.quad([k * (w + u0), 0, a], [k * (w + u1), 0, b], [k * (w + u1), h + u1, b], [k * (w + u0), h + u0, a], unit([-k, 0, s * e * 0.6]), UV, [0.5, 0.5, 0.9, 0.9]); g.quad([-w - u0, h + u0, a], [w + u0, h + u0, a], [w + u1, h + u1, b], [-w - u1, h + u1, b], unit([0, -1, s * e * 0.6]), UV); } }
      const z = e * (L - 0.40), put = (x0, x1, y0, y1) => g.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, -e], UV, [0.6, 0.6, 0.9, 0.9]); P(T.PAINT, K.wall); put(-IN, -1.02, 0, 2.02); put(1.02, IN, 0, 2.02); put(-1.02, 1.02, 2.06, ROOF); P(T.METAL, [0.5, 0.51, 0.52]); lid(g, -1.02, 1.02, Math.min(z, e * L), Math.max(z, e * L), 0.012, 1);
    } else for (const e of [-1, 1]) {
      const z = e * (L - 0.05), put = (x0, x1, y0, y1) => g.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, -e], UV, [0.62, 0.62, 0.95, 0.95]); P(T.PAINT, K.wall); put(-IN, -0.42, 0, 2.02); put(0.42, IN, 0, 2.02); put(-0.42, 0.42, 1.98, ROOF); put(-1.02, -0.42, 2.02, ROOF); put(0.42, 1.02, 2.02, ROOF); for (const k of [-1, 1]) g.quad([k * 1.02, 2.02, z], [k * IN, 2.02, z], [k * 1.02, ROOF, z], [k * 1.02, ROOF, z], [0, 0, -e], UV); P(T.METAL, [0.5, 0.51, 0.52]); for (const k of [-1, 1]) g.box(k * 0.445, 0, z - e * 0.01, 0.05, 2.0, 0.06, 0, 'b'); g.box(0, 1.98, z - e * 0.01, 0.94, 0.05, 0.06);
    }
  }
  // The end of the last car, where nobody drives any more: a wall with a dark window in it
  function cab(g, K) { const z = -ends(K) + 0.62, P = (l, c) => g.mat(l, c, 0, INSIDE), put = (x0, x1, y0, y1, o) => g.quad([x0, y0, z + o], [x1, y0, z + o], [x1, y1, z + o], [x0, y1, z + o], [0, 0, 1], UV, [0.62, 0.62, 0.95, 0.95]); g.zone = Z.METRO; g.span = [0, ROOF]; P(T.PAINT, K.wall); put(-IN, IN, 0, ROOF, 0); P(T.PAINT, [0.55, 0.56, 0.56]); put(-0.42, 0.42, 0.02, 2.0, 0.004); P(T.PAINT, [0.02, 0.022, 0.026]); put(-0.27, 0.27, 1.0, 1.75, 0.008); put(-1.2, -0.62, 1.0, 1.75, 0.004); put(0.62, 1.2, 1.0, 1.75, 0.004); P(T.METAL, STEEL); g.box(0.34, 0.98, z + 0.03, 0.03, 0.16, 0.04); }

  // ---- doors -----------------------------------------------------------------------------------
  // The leaves on one side (k) of a car that slide towards e: three of them, as one shape
  function leaves(g, K, k, e) {
    g.zone = Z.METRO; g.span = [0, 5]; for (const d of DOORS) {
      const z0 = d + (e > 0 ? 0 : -OPEN), z1 = z0 + OPEN, w0 = z0 + 0.13, w1 = z1 - 0.13, hole = [[w0, w1, 0.80, 1.72]]; for (const [x, n, mode] of [[k * (W - 0.02), k, 0], [k * (W - 0.055), -k, INSIDE]]) { g.mat(T.METAL, mode ? [0.62, 0.63, 0.63] : K.door, 0, mode); for (const [a, b, y0, y1] of pierced(z0, z1, 0.005, TOP, hole)) sheet(g, x, n, a, b, y0, y1, mode ? 0.62 : 1, mode ? 0.92 : 1); g.mat(T.PAINT, [0.03, 0.03, 0.032], 0, mode); for (const [a, b, y0, y1] of [[w0 - 0.02, w1 + 0.02, 0.78, 0.80], [w0 - 0.02, w1 + 0.02, 1.72, 1.74], [w0 - 0.02, w0, 0.80, 1.72], [w1, w1 + 0.02, 0.80, 1.72], [e > 0 ? z0 : z1 - 0.018, e > 0 ? z0 + 0.018 : z1, 0.005, TOP]]) sheet(g, x + n * 0.002, n, a, b, y0, y1); g.mat(T.PAINT, [0.92, 0.55, 0.04], 0, mode); sheet(g, x + n * 0.003, n, w0, w1, 1.56, 1.72); }
      g.mat(T.PAINT, [0.05, 0.05, 0.052]); const z = e > 0 ? z0 : z1; g.quad([k * (W - 0.02), 0, z], [k * (W - 0.055), 0, z], [k * (W - 0.055), TOP, z], [k * (W - 0.02), TOP, z], [0, 0, -e], UV);
    }
  }
  const glassIn = (g, x, k, z0, z1, y0, y1) => { g.mat(0, [0.4, 0.5, 0.5], 0, PANE); g.quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], [k, 0, 0], [[z0, y0], [z1, y0], [z1, y1], [z0, y1]]); };
  function panes(g, K) { g.zone = Z.METRO; for (const k of [-1, 1]) { for (const w of windows(K)) glassIn(g, k * (W - 0.03), k, w[0], w[1], SILL, HEAD); for (const d of DOORS) for (const s of [-1, 1]) { const z = d + s * 0.90; g.mat(0, [0.4, 0.5, 0.5], 0, PANE); g.quad([k * 0.82, 0.55, z], [k * 1.34, 0.55, z], [k * 1.34, 1.30, z], [k * 0.82, 1.30, z], [0, 0, s], UV); } } }
  const leafPanes = (g, K, k, e) => { g.zone = Z.METRO; for (const d of DOORS) { const z0 = d + (e > 0 ? 0 : -OPEN); glassIn(g, k * (W - 0.038), k, z0 + 0.13, z0 + OPEN - 0.13, 0.80, 1.72); } };
  // The door between two short cars, one leaf that slides aside, seen from both sides
  function between(g, K) { g.zone = Z.METRO; g.span = [0, 5]; for (const n of [-1, 1]) { const z = n * 0.015, put = (x0, x1, y0, y1, o) => g.quad([x0, y0, z + n * o], [x1, y0, z + n * o], [x1, y1, z + n * o], [x0, y1, z + n * o], [0, 0, n], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], [0.62, 0.62, 0.92, 0.92]); g.mat(T.PAINT, [0.62, 0.64, 0.65], 0, INSIDE); put(-0.43, -0.25, 0.01, 1.99, 0); put(0.25, 0.43, 0.01, 1.99, 0); put(-0.25, 0.25, 0.01, 0.95, 0); put(-0.25, 0.25, 1.72, 1.99, 0); g.mat(T.METAL, STEEL, 0, INSIDE); put(0.32, 0.36, 0.88, 1.12, 0.012); g.mat(T.PAINT, [0.92, 0.55, 0.04], 0, INSIDE); put(-0.20, 0.20, 1.78, 1.92, 0.003); } }

  // ---- the platform's glass doors, steps, arms ---------------------------------------------------
  // One leaf, its edge at z = 0, that slides towards e. side: the way to the platform
  function screenLeaf(g, e, side) {
    g.zone = Z.METRO; g.span = [0, 5]; const w = 0.675, H = M.HEAD, bar = (z0, z1, y0, y1) => { const a = e * z0, b = e * z1; g.block(-0.028, y0, Math.min(a, b), 0.028, y1, Math.max(a, b)); }; g.mat(T.PAINT, [0.075, 0.077, 0.083]); bar(0, 0.045, 0.03, H - 0.01); bar(w - 0.045, w, 0.03, H - 0.01); bar(0.045, w - 0.045, 0.03, 0.13); bar(0.045, w - 0.045, H - 0.08, H - 0.01);
    g.mat(T.PAINT, [0.93, 0.70, 0.045]); const s = (z0, z1, y0, y1, o = 0.030) => sheet(g, side * o, side, Math.min(e * z0, e * z1), Math.max(e * z0, e * z1), y0, y1); s(0.045, w - 0.045, 1.00, 1.09, 0.004); g.mat(T.PAINT, [0.05, 0.05, 0.05]); g.fine = true; s(0.10, w - 0.12, 1.052, 1.060, 0.006); s(0.10, w - 0.22, 1.030, 1.036, 0.006); g.fine = false;
    g.mat(T.PAINT, [0.92, 0.93, 0.94]); const q = (a, b, c, d) => g.quad([side * 0.005, a[1], e * a[0]], [side * 0.005, b[1], e * b[0]], [side * 0.005, c[1], e * c[0]], [side * 0.005, d[1], e * d[0]], [side, 0, 0], UV); q([0.14, 1.24], [0.34, 1.24], [0.34, 1.27], [0.14, 1.27]); q([0.30, 1.17], [0.42, 1.255], [0.30, 1.34], [0.33, 1.255]);
  }
  // 27 steps, for one storey; `under`: one more that hides below the floor at the foot
  function steps(g, under, still, count = 27) {
    g.zone = Z.METRO; g.span = [-9, 40]; g.tall = 1; const w = STEP / 2 - 0.006; for (let i = under ? -1 : 0; i < count; i++) {
      const z = i * 0.4, y = i * 0.2; if (still) { g.mat(T.PAINT, [0.34, 0.34, 0.335]); g.quad([-w, y - 0.2, z], [w, y - 0.2, z], [w, y, z], [-w, y, z], [0, 0, -1], UV, [0.6, 0.6, 1, 1]); g.quad([-w, y, z], [w, y, z], [w, y, z + 0.4], [-w, y, z + 0.4], UP, UV, [1, 1, 0.7, 0.7]); g.mat(T.PAINT, [0.93, 0.70, 0.045]); lid(g, -w, w, z, z + 0.045, y + 0.002, 1); g.quad([-w, y - 0.03, z - 0.001], [w, y - 0.03, z - 0.001], [w, y, z - 0.001], [-w, y, z - 0.001], [0, 0, -1], UV); continue; }
      g.mat(T.METAL, [0.34, 0.345, 0.35]); g.quad([-w, y - 0.2, z], [w, y - 0.2, z], [w, y, z], [-w, y, z], [0, 0, -1], UV, [0.5, 0.5, 1, 1]); g.mat(T.PAINT, [0.23, 0.235, 0.24]); g.quad([-w, y, z], [w, y, z], [w, y, z + 0.4], [-w, y, z + 0.4], UP, UV, [1, 1, 0.65, 0.65]); g.mat(T.PAINT, [0.93, 0.70, 0.045]); lid(g, -w, w, z, z + 0.022, y + 0.002, 1); for (const k of [-1, 1]) lid(g, Math.min(k * w, k * (w - 0.03)), Math.max(k * w, k * (w - 0.03)), z, z + 0.4, y + 0.002, 1);
      g.fine = true; g.mat(T.PAINT, [0.055, 0.056, 0.058]); for (let j = 0; j < 17; j++) { const x = -w + 0.055 + j * 0.0545; lid(g, x, x + 0.022, z + 0.03, z + 0.395, y + 0.0015, 1); } for (let j = 0; j < 9; j++) { const x = -w + 0.055 + j * 0.108; g.quad([x, y - 0.2, z - 0.001], [x + 0.03, y - 0.2, z - 0.001], [x + 0.03, y - 0.03, z - 0.001], [x, y - 0.03, z - 0.001], [0, 0, -1], UV); } g.fine = false;
    }
  }
  function arm(g) { g.zone = Z.METRO; g.span = [0, 5]; g.mat(T.METAL, STEEL); g.sphere(0, 0, 0, 0.055, 12); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU, d = unit([0.80, Math.cos(a) * 0.60, Math.sin(a) * 0.60]); g.tube([[0, 0, 0], d.map(v => v * 0.52)], 0.019, 8); } }      // three arms round an axis that leans outwards: the lowest one bars the way

  function piece(key) {
    const [what, kind, a, b] = key.split(','), g = new BR.Geo(what === 'in' ? 14000 : 3000), K = KIND[kind];
    if (what === 'out') outside(g, K); else if (what === 'in') inside(g, K); else if (what === 'front') front(g, K); else if (what === 'white') lights(g, K, false); else if (what === 'red') lights(g, K, true); else if (what === 'cab') cab(g, K); else if (what === 'leaves') leaves(g, K, +a, +b); else if (what === 'panes') panes(g, K); else if (what === 'leafpanes') leafPanes(g, K, +a, +b); else if (what === 'between') between(g, K);
    else if (what === 'screen') screenLeaf(g, +kind, +a); else if (what === 'screenpane') { g.zone = Z.METRO; const e = +kind; glassIn(g, 0, 1, Math.min(e * 0.045, e * 0.63), Math.max(e * 0.045, e * 0.63), 0.13, M.HEAD - 0.08); } else if (what === 'pane') { g.zone = Z.METRO; glassIn(g, 0, 1, -0.5, 0.5, 0, 1); }
    else if (what === 'steps') steps(g, kind === '1', false, +a || 27); else if (what === 'stair') steps(g, false, true, +a || 27); else if (what === 'arm') arm(g); else if (what === 'lid') { g.zone = Z.METRO; g.span = [-9, 40]; const lit = kind === 'bright', n = lit ? -1 : 1, P = M.PIPE; g.mat(T.PAINT, lit ? [1.0, 0.99, 0.95] : [0.003, 0.003, 0.004], lit ? 5.5 : 0, lit ? 3 : 0); for (const k of [-1, 1]) for (let i = 0; i + 1 < P.length; i++) g.quad([0, 0.9, 0], [k * P[i][0], P[i][1], 0], [k * P[i + 1][0], P[i + 1][1], 0], [0, 0.9, 0], [0, 0, n], UV); g.quad([-2.45, -0.7, 0], [2.45, -0.7, 0], [2.45, 0.9, 0], [-2.45, 0.9, 0], [0, 0, n], UV); } return g.done();
  }
  // Letters of a screen, round (0, 0): rows of [text, x, y, height, colour as `over` wants it, side]
  function text(rows) { const m = new BR.Geo(400), f = S.frame(0, 0, 0, 1); m.zone = Z.METRO; for (const [s, x, y, h, c, side, most] of rows) write(m, f, s, x, y, h, 0, c, side || 0, most); return m.done(); }
  Object.assign(M, { piece, text, KIND, ends, OPEN, IN, BODY: W, ROOF, over });
}, true);
