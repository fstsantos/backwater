/* Light baking. Each cell gets an 8x8 patch of light samples, denser near its edges, holding soft-shadowed
   lamp light + bounce + ambient occlusion. Because patches never blend across a cell edge, light cannot leak
   through walls, and hundreds of lamps cost the graphics card just two texture reads. Every storey has its own
   patches; the walls of tall halls blend from one storey's light to the next.
   Texture 0: rgb = steady light, a = light from flickering lamps
   Texture 1: rg = dominant horizontal light direction, b = nearness to open water, a = share of the light that has
   bounced at least once (all a ceiling ever gets) */
'use strict';
BR.module(function (BR) {
  const { CELL, N, SUB, SUBM, CHUNK, RISE, HALF, VOID, Z, E, GAP, clamp } = BR;
  const M = 4, W = N + 2 * M;                             // chunk plus a 4-cell margin
  const NODE = [0, 0.2, 0.7, 1.4, 2.2, 2.9, 3.4, 3.6];    // must match warp() in shaders.js
  const RES = BR.LMRES = N * 8;

  // Light passing an edge at a given position along it (10 cm steps, softened). By edge type, see BR.E
  const KINDS = GAP.length, LUT = new Float32Array(KINDS * 38), CELLT = [1, 0, 0.3, 0.6, 0.5, 0.5, 0.5, 0.06, 0.9, 0.48, 0.95, 0.3, 0.3], PEAK = [1, 0, 0.85, 0.92, 1, 1, 0.92, 0.22, 1, 0.97, 1, 0.85, 0.8];
  for (let t = 0; t < KINDS; t++) for (let i = 0; i < 38; i++) { const g = GAP[t], a = i * 0.1; if (g) LUT[t * 38 + i] = PEAK[t] * Math.min(g[0] <= HALF ? 1 : clamp((a - g[0]) / 0.24 + 0.5, 0, 1), g[1] >= 3.4 ? 1 : clamp((g[1] - a) / 0.24 + 0.5, 0, 1)); }
  const pass = (type, a) => { if (type < 2) return 1 - type; const f = a * 10, i = f | 0, k = type * 38 + i; return LUT[k] + (LUT[k + 1] - LUT[k]) * (f - i); };

  // What the frame of an opening takes away, PEAK, is not lost in the line of the wall but over the first metre and a quarter behind it: right in the opening nothing is missing yet, and so the light makes no step there. d: how far behind the wall the point is that receives it
  const RIM = 1.25, ease = PEAK.map((v, i) => (i === E.HOLE || !v ? 0 : 1 / v - 1)), into = (type, a, d) => { const v = pass(type, a); if (d >= RIM || !ease[type]) return v; const q = 1 - d / RIM; return v * (1 + ease[type] * q * q * (3 - 2 * q)); };

  const slot = type => type > 1 && type !== E.HOLE && GAP[type][0] > HALF && GAP[type][1] < 3.4;   // an opening with wall on both sides

  // How much light the surfaces of each kind of place throw back: r g b, and the flickering share
  const RHO = [[0.66, 0.61, 0.38, 0.57], [0.62, 0.69, 0.71, 0.66], [0.34, 0.40, 0.43, 0.4], [0.46, 0.60, 0.65, 0.6], [0.71, 0.70, 0.70, 0.66], [0.55, 0.55, 0.68, 0.6], [0.22, 0.34, 0.46, 0.35], [0.68, 0.67, 0.60, 0.66], [0.5, 0.6, 0.5, 0.5], [0.58, 0.55, 0.48, 0.55], [0.50, 0.51, 0.50, 0.5], [0.70, 0.69, 0.66, 0.66], [0.55, 0.53, 0.50, 0.52], [0.46, 0.46, 0.46, 0.46]];

  const EX = new Uint8Array(W * W), EZ = new Uint8Array(W * W), WET = new Uint8Array(W * SUB * W * SUB), KIND = new Uint8Array(W * W), CV = new Uint8Array(W * W);

  function vis(x0, z0, x1, z1) {
    let t = 1; const dx = x1 - x0, dz = z1 - z0; let a = Math.floor(x0 / CELL), b = Math.floor(x1 / CELL);
    if (a !== b) {
      if (a > b) { const s = a; a = b; b = s; }
      for (let k = a + 1; k <= b; k++) { const z = z0 + dz * (k * CELL - x0) / dx, j = Math.floor(z / CELL), ty = EX[k + j * W]; if (ty) { t *= into(ty, z - j * CELL, Math.abs(k * CELL - x0)); if (t < 0.01) return 0; } }
    }
    a = Math.floor(z0 / CELL); b = Math.floor(z1 / CELL);
    if (a !== b) {
      if (a > b) { const s = a; a = b; b = s; }
      for (let k = a + 1; k <= b; k++) { const x = x0 + dx * (k * CELL - z0) / dz, i = Math.floor(x / CELL), ty = EZ[i + k * W]; if (ty) { t *= into(ty, x - i * CELL, Math.abs(k * CELL - z0)); if (t < 0.01) return 0; } }
    }
    return t;
  }

  // Is the way between a point on this storey and a lamp on another one clear of floors? OPEN[k + 5] marks the cells
  // without a floor, k storeys up; planes run from the receiver to the lamp
  const OPEN = Array.from({ length: 11 }, () => new Uint8Array(W * W));
  function clear(px, pz, l) {                             // how much of the lamp can be seen through all of them, 0 to 1, without any steps
    let least = 1;
    for (let p = l.p0; p <= l.p1; p++) {
      const t = (p * RISE - l.from) / (l.y - l.from), w = Math.max(WIDE * t, 0.05), cx = px + (l.X - px) * t, cz = pz + (l.Z - pz) * t, O = OPEN[p + 5]; let sum = 0;
      for (let j = Math.floor((cz - w) / CELL); j * CELL < cz + w; j++) { const b = Math.min(cz + w, (j + 1) * CELL) - Math.max(cz - w, j * CELL); if (b > 0) for (let i = Math.floor((cx - w) / CELL); i * CELL < cx + w; i++) if (O[i + j * W]) { const a = Math.min(cx + w, (i + 1) * CELL) - Math.max(cx - w, i * CELL); if (a > 0) sum += a * b; } }
      least = Math.min(least, sum / (4 * w * w)); if (least < 1e-4) return 0;
    }
    return least > 0.9999 ? 1 : least;
  }

  const WIDE = 1.75;                                      // a lamp on another storey counts as this wide to every side, or the edge of each gallery would draw hard stripes on the walls
  const acc = new Float64Array(6);                        // r g b flick dirx dirz
  function direct(px, pz, list) {
    acc.fill(0);
    for (const l of list) {
      const dx = l.X - px, dz = l.Z - pz, r2 = dx * dx + dz * dz; if (r2 >= l.R2) continue; let v;
      if (l.far && l.part) {                              // from another storey: look at the ends of the lamp separately, for softer gallery shadows
        const q = clear(px, pz, l); if (!q) continue; v = q * vis(px, pz, l.X, l.Z);
      } else if (l.hw + l.hd > 0.3) v = 0.5 * (vis(px, pz, l.X - l.hw * 0.7, l.Z - l.hd * 0.7) + vis(px, pz, l.X + l.hw * 0.7, l.Z + l.hd * 0.7));
      else v = vis(px, pz, l.X, l.Z);
      if (v <= 0) continue;
      const w = 1 - r2 / l.R2, e = l.i * v * w * w / Math.pow(1 + r2 / l.H2, 1.5);
      if (l.flick) acc[3] += e; else { acc[0] += e * l.c[0]; acc[1] += e * l.c[1]; acc[2] += e * l.c[2]; }
      const q = e / Math.sqrt(r2 + l.H2); acc[4] += dx * q; acc[5] += dz * q;
    }
  }

  const half = BR.half;
  BR.bake = function* (cx, cz, s) {
    const ox = (cx * N - M) * CELL, oz = (cz * N - M) * CELL, me = BR.layout(cx, cz, s), planes = new Set(), lamps = [], pillars = [], around = [];
    for (let dz = -1; dz < 2; dz++) for (let dx = -1; dx < 2; dx++) {
      const L = BR.layout(cx + dx, cz + dz, s), X0 = (cx + dx) * CHUNK - ox, Z0 = (cz + dz) * CHUNK - oz; around.push([dx, dz, L]);
      for (const p of L.pillars) { const X = p.x + X0, Q = p.z + Z0; if (X > M * CELL - 3 && Q > M * CELL - 3 && X < (M + N) * CELL + 3 && Q < (M + N) * CELL + 3) pillars.push([X, Q, p.s, p.round || p.kind === 'mushroom']); }
      for (const l of BR.shineAt(cx + dx, cz + dz, s)) {
        if (!l.on) continue; const h = l.y > 0.5 ? Math.max(0.9, l.y - 0.5) : l.far ? 1.2 - l.y : 1.0;
        const o = { X: l.x + X0, Z: l.z + Z0, R2: l.reach * l.reach, H2: h * h, i: l.i * Math.min(1, 2.4 / h), c: l.c, flick: l.flick, hw: l.hw, hd: l.hd, reach: l.reach, far: l.far || 0, y: l.y, part: 1 };
        if (o.X + o.reach < M * CELL - 14 || o.X - o.reach > (M + N) * CELL + 14 || o.Z + o.reach < M * CELL - 14 || o.Z - o.reach > (M + N) * CELL + 14) continue;
        if (o.far) { o.from = 1.1; o.p0 = Math.min(1, o.far + 1); o.p1 = Math.max(0, o.far); for (let p = o.p0; p <= o.p1; p++) planes.add(p); }
        lamps.push(o);
      }
    }
    // scratch grids are shared: only one bake may be in flight
    for (const [dx, dz, L] of around) {
      const above = [...planes].map(p => [OPEN[p + 5], BR.layout(cx + dx, cz + dz, s + p)]);
      for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
        const i = dx * N + x + M, j = dz * N + z + M; if (i < 0 || j < 0 || i >= W || j >= W) continue; const r = L.rooms[L.cell[x + z * N]];
        EX[i + j * W] = L.ex[x + z * (N + 1)]; EZ[i + j * W] = L.ez[x + z * N]; KIND[i + j * W] = r.theme; CV[i + j * W] = L.cv[x + z * N]; for (const [o, V] of above) o[i + j * W] = V.cv[x + z * N] === 1 ? 1 : 0;
        for (let b = 0; b < SUB; b++) for (let a = 0; a < SUB; a++) { const h = L.h[x * SUB + a + (z * SUB + b) * N * SUB]; WET[i * SUB + a + (j * SUB + b) * W * SUB] = r.k === 0 && h !== VOID && h < r.sea - 0.01 ? 1 : 0; }
      }
    }

    // Bounce light: one sample per cell, diffused through the openings
    const F = new Float32Array(W * W * 4), G = new Float32Array(W * W * 4), B = new Float32Array(W * W * 4);
    for (let j = 1; j < W - 1; j++) for (let i = 1; i < W - 1; i++) {
      const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL; direct(x + 0.9, z + 0.6, lamps.filter(l => Math.abs(l.X - x) < l.reach + 1 && Math.abs(l.Z - z) < l.reach + 1));
      for (let c = 0; c < 4; c++) F[(i + j * W) * 4 + c] = acc[c]; if (i === W - 2 && j % 3 === 0) yield;
    }
    for (let it = 0; it < 7; it++) {
      for (let k = 0; k < W * W; k++) for (let c = 0; c < 4; c++) B[k * 4 + c] = RHO[KIND[k]][c] * (F[k * 4 + c] + G[k * 4 + c]);
      for (let j = 1; j < W - 1; j++) for (let i = 1; i < W - 1; i++) {
        const k = i + j * W, w = CELLT[EX[k]] * 0.15, e = CELLT[EX[k + 1]] * 0.15, n = CELLT[EZ[k]] * 0.15, q = CELLT[EZ[k + W]] * 0.15;
        for (let c = 0; c < 4; c++) G[k * 4 + c] = 0.38 * B[k * 4 + c] + w * B[(k - 1) * 4 + c] + e * B[(k + 1) * 4 + c] + n * B[(k - W) * 4 + c] + q * B[(k + W) * 4 + c];
      }
    }
    yield;

    const t0 = new Uint16Array(RES * RES * 4), t1 = new Uint16Array(RES * RES * 4), segs = [], near4 = new Float32Array(4), nearX = new Float32Array(4), nearZ = new Float32Array(4), AIR = new Map();
    const seen = (l, X0, Z0) => {                         // is a lamp on another storey seen by the whole cell, by none of it, or partly (then every sample looks for itself)
      let some = false, all = true; for (const u of [0.02, 1.8, 3.58]) for (const v of [0.02, 1.8, 3.58]) { const q = clear(X0 + u, Z0 + v, l); if (q) some = true; if (q < 1) all = false; } l.part = all ? 0 : 1; return some;
    };
    const air = (i, j) => {                               // light in the middle of a cell with nothing around it
      const k = i + j * W; let o = AIR.get(k); if (o) return o; const X0 = i * CELL, Z0 = j * CELL, mx = X0 + CELL / 2, mz = Z0 + CELL / 2;
      direct(mx, mz, lamps.filter(l => Math.abs(l.X - mx) < l.reach && Math.abs(l.Z - mz) < l.reach && (!l.far || seen(l, X0, Z0)))); const sum = acc[0] * 0.3 + acc[1] * 0.6 + acc[2] * 0.1 + acc[3] * 0.85 + 0.03; let all = 0, back = 0; o = [0, 0, 0, 0, acc[4] / sum, acc[5] / sum, 0, 0];
      for (let c = 0; c < 4; c++) { o[c] = Math.min(60, acc[c] + G[k * 4 + c]); all += o[c]; back += G[k * 4 + c]; } o[7] = clamp(back / (all + 1e-4), 0, 1); AIR.set(k, o); return o;
    };
    const airy = (i, j) => { const k = i + j * W; return CV[k] === 1 && !EX[k] && !EX[k + 1] && !EZ[k] && !EZ[k + W]; }, rough = new Float64Array(8);
    for (let cj = 0; cj < N; cj++) {
      for (let ci = 0; ci < N; ci++) {
        const i = ci + M, j = cj + M, k = i + j * W, X0 = i * CELL, Z0 = j * CELL, mx = X0 + CELL / 2, mz = Z0 + CELL / 2, r = me.rooms[me.cell[ci + cj * N]];
        if (r.theme === Z.MEADOW) { for (let b = 0; b < 8; b++) for (let a = 0; a < 8; a++) { const q = ((cj * 8 + b) * RES + ci * 8 + a) * 4; t0[q] = t0[q + 1] = t0[q + 2] = half(1); t1[q + 3] = half(1); } continue; }   // open air, lit by the sun in the shader
        const near = lamps.filter(l => {
          if (Math.abs(l.X - mx) >= l.reach + 1.8 || Math.abs(l.Z - mz) >= l.reach + 1.8) return false; if (!l.far) return true;
          return seen(l, X0, Z0);
        });
        segs.length = 0;                                  // nearby wall pieces, for occlusion
        const seg = (t, x, z, dx, dz, line) => {
          if (!t || t === E.BEAM || t === E.RAIL) return; const g = t === E.HOLE ? [1.8, 1.8] : GAP[t] || [1.8, 1.8];
          if (g[0] > HALF) segs.push([x, z, x + dx * g[0], z + dz * g[0], line]); if (g[1] < 3.4) segs.push([x + dx * g[1], z + dz * g[1], x + dx * 3.6, z + dz * 3.6, line]);
        };
        const shutX = b => b && EX[k + (b > 0 ? 1 : 0)] === E.WALL, shutZ = b => b && EZ[k + (b > 0 ? W : 0)] === E.WALL;   // what stands behind the wall of this cell is somebody else's
        for (let a = 0; a < 2; a++) for (let b = -1; b < 2; b++) { if (!shutZ(b)) seg(EX[i + a + (j + b) * W], (i + a) * CELL, (j + b) * CELL, 0, 1, a); if (!shutX(b)) seg(EZ[i + b + (j + a) * W], (i + b) * CELL, (j + a) * CELL, 1, 0, 2 + a); }
        const posts = pillars.filter(p => Math.abs(p[0] - mx) < p[2] + 3.4 && Math.abs(p[1] - mz) < p[2] + 3.4);
        const wW = EX[k], wE = EX[k + 1], wN = EZ[k], wS = EZ[k + W], hollow = airy(i, j), brink = [];
        if (hollow) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) if ((a || b) && !airy(i + a, j + b)) brink.push([a, b]);
        // A tunnel swallows the light: it halves with every 80 cm from the mouth, and one cell in there is next to nothing left
        const mouths = r.kind === 'tunnel' ? [[wW, -1, 0], [wE, 1, 0], [wN, 0, -1], [wS, 0, 1]].filter(m => m[0] !== E.WALL && BR.roomAt(cx * N + ci + m[1], cz * N + cj + m[2], s).kind !== 'tunnel') : null, swallow = (x, z) => { let d = CELL; for (const m of mouths) d = Math.min(d, m[1] < 0 ? x : m[1] > 0 ? CELL - x : m[2] < 0 ? z : CELL - z); return 0.014 + 0.986 * Math.exp(-d / 0.98) * clamp((CELL - d) / 1.2, 0, 1); };
        for (let b = 0; b < 8; b++) for (let a = 0; a < 8; a++) {
          const q = ((cj * 8 + b) * RES + ci * 8 + a) * 4;
          // In the garage whole parts of a storey go dark by themselves (lot.js), and in the metro single lamps fail, each chunk by its own dial: that light has faded out where the next part begins, or the floor would show the border as a line
          const d_ = r.theme === Z.GARAGE || r.theme === Z.METRO ? Math.min(ci * CELL + NODE[a], (N - ci) * CELL - NODE[a], cj * CELL + NODE[b], (N - cj) * CELL - NODE[b]) / 5 : 1, rim = d_ >= 1 ? 1 : d_ * d_ * (3 - 2 * d_);
          let even = 0;                                     // open air in a hall, and the ceiling over it: one sample a cell, and an even passage from one to the next; towards other cells it passes into what is worked out for every point
          if (hollow) {
            const u = NODE[a] / CELL - 0.5, v = NODE[b] / CELL - 0.5, wx = Math.abs(u), wz = Math.abs(v), A = air(i, j), B_ = air(i + Math.sign(u), j), C_ = air(i, j + Math.sign(v)), D = air(i + Math.sign(u), j + Math.sign(v)); even = 1;
            for (const [e, f] of brink) { const g = Math.max(e < 0 ? NODE[a] : e > 0 ? CELL - NODE[a] : 0, f < 0 ? NODE[b] : f > 0 ? CELL - NODE[b] : 0), t = clamp(g / 1.7, 0, 1); even = Math.min(even, t * t * (3 - 2 * t)); }
            for (let c = 0; c < 8; c++) rough[c] = (A[c] * (1 - wx) + B_[c] * wx) * (1 - wz) + (C_[c] * (1 - wx) + D[c] * wx) * wz;
            let ao = 1, aos = 1; for (const p of posts) { const x = X0 + NODE[a] - p[0], z = Z0 + NODE[b] - p[1], d = Math.max(0, (p[3] ? Math.hypot(x, z) : Math.max(Math.abs(x), Math.abs(z))) - p[2]); ao *= 1 - 0.34 * Math.exp(-d * 4); aos *= 1 - 0.16 * Math.exp(-d * 1.8); }
            const dim = ((1 - rough[7]) * (0.35 + 0.65 * ao) + rough[7] * ao) * aos; for (let c = 0; c < 4; c++) rough[c] *= dim; rough[3] *= rim;
            if (even > 0.999) { for (let c = 0; c < 8; c++) if (c < 4) t0[q + c] = half(rough[c]); else t1[q + c - 4] = half(rough[c]); continue; }
          }
          const save = (T, n, v, c) => { T[n] = half(even ? v + (rough[c] - v) * even : v); };
          let lx = NODE[a], lz = NODE[b];
          const ea = a === 0 ? wW : a === 7 ? wE : 0, eb = b === 0 ? wN : b === 7 ? wS : 0; if (!eb && slot(ea)) lz = clamp(lz, GAP[ea][0] + 0.12, GAP[ea][1] - 0.12); if (!ea && slot(eb)) lx = clamp(lx, GAP[eb][0] + 0.12, GAP[eb][1] - 0.12);   // samples in the line of a wall are only ever seen on the inside faces of its opening: they are taken in the opening, at the same spot from either side
          const sx = lx, sz = lz, minW = pass(wW, sz) < 0.5 ? 0.24 : 0.004, maxE = pass(wE, sz) < 0.5 ? 3.36 : 3.596, minN = pass(wN, sx) < 0.5 ? 0.24 : 0.004, maxS = pass(wS, sx) < 0.5 ? 3.36 : 3.596;
          lx = clamp(lx, minW, maxE); lz = clamp(lz, minN, maxS); if (mouths) { const u = clamp(lx, 1.17, 2.43), v = clamp(lz, 1.17, 2.43), ox = (lx < u ? wW : wE) !== E.WALL, oz = (lz < v ? wN : wS) !== E.WALL; if (u !== lx && !ox) lx = u; if (v !== lz && !oz) lz = v; if (lx !== u && lz !== v) { if (Math.abs(lx - u) < Math.abs(lz - v)) lx = u; else lz = v; } }   // a tunnel is solid but for its channel: no light is worked out inside the masonry
          const px = X0 + lx, pz = Z0 + lz; direct(px, pz, near);
          // interpolate bounce between reachable neighbours
          const u = lx / CELL - 0.5, v = lz / CELL - 0.5, wx = Math.abs(u), wz = Math.abs(v), nx = u < 0 ? k - 1 : k + 1, nz = v < 0 ? k - W : k + W, nd = u < 0 ? nz - 1 : nz + 1;
          const thru = (t, at, w) => CELLT[t] + (into(t, at, 0) - CELLT[t]) * w * 2;   // through a doorway: as much as there is of it on the whole, but right at the wall all or nothing, as one stands in the opening or beside it; so the light goes through it without a step
          const tx = thru(u < 0 ? wW : wE, lz, wx), tz = thru(v < 0 ? wN : wS, lx, wz), tx2 = thru(EX[u < 0 ? nz : nz + 1], v < 0 ? CELL : 0, wx), tz2 = thru(EZ[v < 0 ? nx : nx + W], u < 0 ? CELL : 0, wz);   // the openings of the cells round the corner, taken at the corner itself: that is where the cell on the other side stands beside them
          // Where two cells meet both must weigh the four round that corner alike, or the light makes a step there: what lies behind a wall
          // counts as far as it is reached round the corner, fully at the edge of the cell and not at all in its middle
          const tw = tx + Math.max(0, tz * tx2 * tz2 - tx) * wz * 2, tn = tz + Math.max(0, tx * tz2 * tx2 - tz) * wx * 2, w0 = (1 - wx) * (1 - wz), w1 = wx * (1 - wz) * tw, w2 = (1 - wx) * wz * tn, w3 = wx * wz * Math.max(tx * tz2, tz * tx2), ws = 1 / (w0 + w1 + w2 + w3);
          let ao = 1, aos = 1;
          near4.fill(99);                                   // the nearest piece of each of the four walls: a wall made of several pieces is still one wall
          for (const g of segs) { const ax = g[2] - g[0], az = g[3] - g[1], t = clamp(((px - g[0]) * ax + (pz - g[1]) * az) / (ax * ax + az * az), 0, 1), ex = px - g[0] - ax * t, ez = pz - g[1] - az * t, d = Math.max(0, Math.sqrt(ex * ex + ez * ez) - HALF); if (d < near4[g[4]]) { near4[g[4]] = d; nearX[g[4]] = g[0] + ax * t; nearZ[g[4]] = g[1] + az * t; } }
          for (const p of [0, 1]) for (const q of [2, 3]) if (near4[p] < 9 && near4[q] < 9 && Math.abs(nearX[p] - nearX[q]) < 0.03 && Math.abs(nearZ[p] - nearZ[q]) < 0.03) near4[near4[p] < near4[q] ? q : p] = 99;   // two walls that meet in the point nearest to here are one corner, not two: the cell on its other side sees only one of them
          for (const d of near4) if (d < 9) { ao *= 1 - 0.34 * Math.exp(-d * 4.2); aos *= 1 - 0.18 * Math.exp(-d * 1.5); }
          for (const p of posts) { const d = Math.max(0, (p[3] ? Math.hypot(px - p[0], pz - p[1]) : Math.max(Math.abs(px - p[0]), Math.abs(pz - p[1]))) - p[2]); ao *= 1 - 0.34 * Math.exp(-d * 4); aos *= 1 - 0.16 * Math.exp(-d * 1.8); }
          const sum = acc[0] * 0.3 + acc[1] * 0.6 + acc[2] * 0.1 + acc[3] * 0.85 + 0.03, dark = mouths ? swallow(lx, lz) : 1; let bounced = 0, all = 0;
          for (let c = 0; c < 4; c++) { const ind = (G[k * 4 + c] * w0 + G[nx * 4 + c] * w1 + G[nz * 4 + c] * w2 + G[nd * 4 + c] * w3) * ws * ao, t = (acc[c] * (0.35 + 0.65 * ao) + ind) * aos; save(t0, q + c, Math.min(60, t * dark) * (c === 3 ? rim : 1), c); bounced += ind * aos; all += t; }
          // nearest visible water
          let best = 9, bx = 0, bz = 0; const si = Math.floor(px / SUBM), sj = Math.floor(pz / SUBM);
          for (let z = -3; z < 4; z++) for (let x = -3; x < 4; x++) if (WET[si + x + (sj + z) * W * SUB]) {
            const qx = clamp(px, (si + x) * SUBM + 0.02, (si + x + 1) * SUBM - 0.02), qz = clamp(pz, (sj + z) * SUBM + 0.02, (sj + z + 1) * SUBM - 0.02), d = (qx - px) * (qx - px) + (qz - pz) * (qz - pz); if (d < best) { best = d; bx = qx; bz = qz; }
          }
          best = Math.sqrt(best); const wet = best < 2.7 ? (1 - best / 2.7) * (best ? vis(px, pz, bx, bz) : 1) : 0;
          save(t1, q, acc[4] / sum, 4); save(t1, q + 1, acc[5] / sum, 5); save(t1, q + 2, wet, 6); save(t1, q + 3, clamp(bounced / (all + 1e-4), 0, 1), 7);
        }
      }
      yield;
    }
    return { t0, t1 };
  };
}, true);
