/* Turns one storey of a chunk into meshes: walls, floors, ceilings, stone stairs, lamps and whatever dress.js put there.
   Runs in the workers. Heights are relative to the storey; a hall several floors high is drawn in slices, one per storey. */
'use strict';
BR.module(function (BR) {
  const { CELL, N, SUB, SUBM, CHUNK, HALF, RISE, VOID, HIGH, SLAB, E, T, Z, GAP, PASS, Geo, Rng, hash, clamp, lerp, smooth, mod } = BR, NS = BR.NS, S = BR.shapes, B = BR.BLOCK, SIDE = BR.SIDE;
  const W1 = [1, 1, 1], BLACK = [0.004, 0.005, 0.006], TAU = 6.283185307;

  // ---- walls -----------------------------------------------------------------------------------
  // Outline of the hole in a wall, bottom to top: [y, left, right]
  function outline(type, ceil, base) {
    const [a, b] = GAP[type];
    if (type === E.WIDE) return [[base, a, b], [Math.min(2.5, ceil - 0.35), a, b]];
    if (type === E.HOLE) return [[1.32, a, b], [1.9, a, b]];
    if (type === E.PORTAL) return [[base, a, b], [ceil > 3.6 ? 2.9 : ceil, a, b]];
    if (type === E.BEAM) return [[base, a, b], [ceil - 0.32, a, b]];
    if (type === E.TUNNEL) return [[base, a, b], [Math.min(2.2, ceil - 0.004), a, b]];
    if (type !== E.ARCH) return [[base, a, b], [2.2, a, b]];
    const r = (b - a) / 2, s = clamp(ceil - r - 0.45, 1.3, 1.8), o = [[base, a, b]]; for (let i = 0; i <= 12; i++) { const t = i / 12 * Math.PI / 2; o.push([s + Math.sin(t) * r, 1.8 - Math.cos(t) * r, 1.8 + Math.cos(t) * r]); } return o;
  }
  // Part of a wall face, split where the finish changes with height
  function finish(g, r, axis, at, sg, y0, y1, a0, a1, b0, b1) {
    if (y1 - y0 < 1e-4) return; const c0 = b0 === undefined ? a0 : b0, c1 = b1 === undefined ? a1 : b1; let y = y0;
    const put = (top, m) => { const t = Math.min(top, y1); if (t <= y + 1e-4) return; const f = (y - y0) / (y1 - y0), h = (t - y0) / (y1 - y0); g.mat(m[0], m[1]); g.wall(axis, at, sg, y, t, lerp(a0, c0, f), lerp(a1, c1, f), lerp(a0, c0, h), lerp(a1, c1, h)); y = t; };
    if (r.k === 0 && r.bed < r.sea - 0.01) put(r.sea, r.under);
    for (const w of r.walls) { if (y >= y1 - 1e-4) return; put(w[0], [w[1], w[2]]); }
  }
  // How far the space in front of a surface reaches down and up (for shading), and whether it goes on above this storey
  function extent(g, r, floor, top) {
    g.zone = r.theme; g.tall = top === HIGH ? 1 : 0; if (r.decks) { g.span = [floor, top === HIGH ? RISE + r.lid : top]; return; }
    g.span = top === HIGH ? [floor - r.k * RISE, (r.n - 1 - r.k) * RISE + r.lid] : r.n > 1 && r.last ? [floor - r.k * RISE, top] : [floor, top];
  }
  function skirting(g, r, axis, at, sg, y, a0, a1) {
    if (!r.base || a1 - a0 < 0.02) return; const [h, tint, capped] = r.base;
    const strip = (o, y0, y1) => { const p = at + sg * o; g.wall(axis, p, sg, y0, y1, a0, a1); if (axis) g.flat(a0, Math.min(at, p), a1, Math.max(at, p), y1, 1); else g.flat(Math.min(at, p), a0, Math.max(at, p), a1, y1, 1); };
    const ends = o => { for (const [a, k] of [[a0, -1], [a1, 1]]) g.quad(...(axis ? [[a, y, at], [a, y, at + sg * o], [a, y + h, at + sg * o], [a, y + h, at]] : [[at, y, a], [at + sg * o, y, a], [at + sg * o, y + h, a], [at, y + h, a]]), axis ? [k, 0, 0] : [0, 0, k], [[0, y], [o, y], [o, y + h], [0, y + h]]); };
    g.mat(T.PAINT, tint); strip(0.022, y, y + h); g.fine = true; ends(0.022); g.fine = false; if (capped) { g.fine = true; g.mat(T.PAINT, [0.46, 0.40, 0.055]); strip(0.034, y + h - 0.045, y + h + 0.004); g.fine = false; }
  }

  // Under the open sky a stairwell is not painted over like the walls all round: it stands there as a tower of stone
  const TOWER = [[99, T.BLOCK, BR.STONE[Z.MEADOW]]], outdoors = (r, ...near) => (r.theme === Z.MEADOW && near.some(q => q.well && BR.stands(q)) ? Object.assign({}, r, { walls: TOWER }) : r);

  // High up in the painted sky there are small windows and doors of rooms that are hardly ever built when one looks up at them: through the bare opening one would see more sky.
  // So a pane lit by the room behind it, and a shut door. Both only have a face on the side of the lawn; from the room one looks out as ever
  const BEHIND = { [Z.YELLOW]: [0.50, 0.44, 0.17], [Z.FLOOD]: [0.40, 0.50, 0.52], [Z.SEA]: [0.36, 0.46, 0.52], [Z.CAVE]: [0.24, 0.42, 0.46], [Z.MINT]: [0.30, 0.50, 0.44], [Z.VIOLET]: [0.34, 0.26, 0.60], [Z.NIGHT]: [0.05, 0.12, 0.36], [Z.WHITE]: [0.52, 0.50, 0.42] }, LIT = { dark: 0.25, black: 0.04, dim: 0.55 };
  function shutter(g, type, f, q) {
    const [a, b] = GAP[type], w = (b - a) / 2, o = -HALF; if (type === E.HOLE) {
      const k = LIT[q.light] || 1, y0 = 1.32, y1 = 1.9, ym = (y0 + y1) / 2; g.mat(T.PAINT, (BEHIND[q.theme] || BEHIND[Z.WHITE]).map(v => v * k), 1); g.quad(f.p(-w, y0, o), f.p(w, y0, o), f.p(w, y1, o), f.p(-w, y1, o), f.n, [[0, 0], [1, 0], [1, 1], [0, 1]], [0.62, 0.72, 1, 0.86]);
      g.mat(T.PAINT, [0.92, 0.92, 0.90]); for (const [p, r, z, u] of [[-w, y0, w, y0 + 0.045], [-w, y1 - 0.045, w, y1], [-w, y0, -w + 0.045, y1], [w - 0.045, y0, w, y1], [-0.018, y0, 0.018, y1], [-w, ym - 0.018, w, ym + 0.018]]) S.rect(g, f, p, r, z, u, o + 0.03); return;
    }
    g.mat(T.PAINT, [0.95, 0.94, 0.90]); S.rect(g, f, -w, 0, w, 2.2, o); for (const [y0, y1] of [[0.20, 0.96], [1.12, 2.02]]) for (const [p, z] of [[-w + 0.12, -0.05], [0.05, w - 0.12]]) for (const [i, j, k, l, v] of [[p, y1 - 0.035, z, y1, 0.62], [p, y0, p + 0.03, y1, 0.74], [z - 0.03, y0, z, y1, 1.12], [p, y0, z, y0 + 0.035, 1.2]]) { g.tint = [0.95 * v, 0.94 * v, 0.90 * v]; S.rect(g, f, i, j, k, l, o + 0.012); } g.mat(T.METAL, [0.95, 0.78, 0.45]); S.rect(g, f, w - 0.10, 0.98, w - 0.05, 1.08, o + 0.03);   // flat, like all of it: nothing here may be seen from the room
  }

  // One wall between room A (low side) and room B (high side); s0: where it starts; ca, cb: ceilings of the cells on either side
  function wallEdge(g, type, axis, line, s0, A, Bq, fa, fb, ca, cb, la, lb) {
    A = outdoors(A, Bq); Bq = outdoors(Bq, A);
    if (!type || type === E.RAIL) return; if (fa === VOID) fa = 0; if (fb === VOID) fb = 0;
    const va = fa === 0 && A.k > 0, vb = fb === 0 && Bq.k > 0, solid = type === E.WALL || type === E.HALF_A || type === E.HALF_B, ends = [s0 + HALF, s0 + CELL - HALF], ceil = Math.min(A.ceil, Bq.ceil), gap = GAP[type], base = Math.max(fa, fb), P = solid ? null : outline(type, ceil, base);
    for (const [r, sg, fl, upper, top, low] of [[A, -1, fa, va, ca, la], [Bq, 1, fb, vb, cb, lb]]) {
      if (r.shell || A.part === 'tunnel' || Bq.part === 'tunnel') continue;                               // the metro draws those itself, and round the mouths of its tunnels too (platforms.js)
      if (r.kind === 'tunnel') {                             // the channel (S.TRIM.tunnel) is a little wider than the door of a stairwell: what is left on both sides of the door
        if (P && gap[0] > 1.05) for (const [a, b, u, v] of [[1.05, gap[0], 0, 0.022], [gap[1], 2.55, 0.022, 0]]) { extent(g, r, 0, r.ceil); finish(g, r, axis, line + sg * HALF, sg, -0.02, r.ceil + 0.02, s0 + a, s0 + b); skirting(g, r, axis, line + sg * HALF, sg, 0, s0 + a - u, s0 + b + v); }
        continue;
      }
      const at = line + sg * HALF, yb = upper ? 0 : Math.min(fl, low, r.sea) - 0.03, yt = r.ceil + (r.theme === Z.MEADOW && !r.last ? 0.03 : 0); extent(g, r, fl, top);
      if (!P) { const a = type === E.HALF_B ? s0 + gap[1] : ends[0], b = type === E.HALF_A ? s0 + gap[0] : ends[1]; finish(g, r, axis, at, sg, yb, yt, a, b); skirting(g, r, axis, at, sg, fl, a - (type === E.HALF_B ? 0.022 : 0), b + (type === E.HALF_A ? 0.022 : 0)); continue; }
      finish(g, r, axis, at, sg, yb, P[0][0], ends[0], ends[1]);
      for (let i = 0; i + 1 < P.length; i++) { const p = P[i], q = P[i + 1]; if (p[1] > HALF + 0.01) { finish(g, r, axis, at, sg, p[0], q[0], ends[0], s0 + p[1], ends[0], s0 + q[1]); finish(g, r, axis, at, sg, p[0], q[0], s0 + p[2], ends[1], s0 + q[2], ends[1]); } }
      finish(g, r, axis, at, sg, P[P.length - 1][0], yt, ends[0], ends[1]);
      if (type === E.HOLE) skirting(g, r, axis, at, sg, fl, ends[0], ends[1]); else if (P[0][1] > HALF + 0.01) { skirting(g, r, axis, at, sg, fl, ends[0], s0 + P[0][1] + 0.022); skirting(g, r, axis, at, sg, fl, s0 + P[0][2] - 0.022, ends[1]); }
      if (r.theme === Z.MEADOW && (type === E.HOLE || type === E.LEAP)) shutter(g, type, S.frame(axis ? s0 + 1.8 : at, axis ? at : s0 + 1.8, axis ? 0 : sg, axis ? sg : 0), r === A ? Bq : A);
      if (r.theme === Z.MEADOW && type !== E.HOLE) { const f = S.frame(axis ? s0 + 1.8 : at, axis ? at : s0 + 1.8, axis ? 0 : sg, axis ? sg : 0), w = (gap[1] - gap[0]) / 2 + 0.05; g.mat(T.PAINT, [0.60, 0.545, 0.175]); S.trim(g, f, [[-w, 0], [-w, 2.25], [w, 2.25], [w, 0]], 0.1, 0.05); }
    }
    // Reveal: the inside faces of the opening
    const R = A.theme === Z.MEADOW ? Bq : Bq.theme === Z.MEADOW ? A : A.kind === 'tunnel' ? A : Bq.kind === 'tunnel' ? Bq : A.pool ? A : Bq.pool ? Bq : A, papered = A.theme === Z.YELLOW && Bq.theme === Z.YELLOW && type !== E.HOLE; g.zone = R.theme; g.tall = 0; g.span = [base, ceil];
    const paint = () => (papered ? g.mat(R.walls[0][1], R.walls[0][2]) : g.mat(R.sill[0], R.sill[1])); paint();
    const V = axis ? (s, y, t) => [s0 + s, y, line + t] : (s, y, t) => [line + t, y, s0 + s], Nn = axis ? (s, y) => [s, y, 0] : (s, y) => [0, y, s];
    const LAP = HALF + 0.003;   // a hair past the faces of the wall, which are cut into other pieces: no light through the joint
    // An opening in the painted sky that is shut from there: the half of its depth before the shutter lies in the light of the sky, the other in that of the room. By night it would shine otherwise
    const across = t => (t + LAP) / LAP * HALF;
    const split = (type === E.LEAP || type === E.HOLE) && (A.theme === Z.MEADOW) !== (Bq.theme === Z.MEADOW) ? (A.theme === Z.MEADOW ? -1 : 1) : 0, part = (s, y, s2, y2, n, n2, u, u2, a, b) => g.quad(V(s, y, a), V(s, y, b), V(s2, y2, b), V(s2, y2, a), [n, n, n2, n2], [[across(a), u], [across(b), u], [across(b), u2], [across(a), u2]]);
    const band = (...q) => { if (!split) { part(...q, -LAP, LAP); return; } const z = g.zone, sp = g.span; part(...q, split < 0 ? 0 : -LAP, split < 0 ? LAP : 0); g.zone = Z.MEADOW; g.span = [0, 30]; part(...q, split < 0 ? -LAP : 0, split < 0 ? 0 : LAP); g.zone = z; g.span = sp; };
    const foot = (s, d, y) => { if (papered) { skirting(g, R, 1 - axis, s0 + s, d, y, line - HALF - 0.022, line + HALF + 0.022); paint(); } };
    if (!P) { if (type === E.WALL) return; const s = type === E.HALF_A ? gap[0] : gap[1], d = type === E.HALF_A ? 1 : -1, yb = Math.min(fa, fb), yt = Math.max(A.ceil, Bq.ceil); band(s, yb, s, yt, Nn(d, 0), Nn(d, 0), yb, yt); foot(s, d, yb); return; }
    const nrm = i => { const a = P[Math.max(1, i - 1)] || P[0], b = P[Math.min(P.length - 1, i + 1)], dy = b[0] - a[0], ds = b[1] - a[1], l = Math.hypot(dy, ds) || 1; return [dy / l, ds / l]; }, curved = P.length > 2; let u = 0;
    for (let i = 0; i + 1 < P.length; i++) {
      const p = P[i], q = P[i + 1], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = curved && i ? nrm(i) : [1, 0], m = curved && i ? nrm(i + 1) : [1, 0];
      band(p[1], p[0], q[1], q[0], Nn(n[0], -n[1]), Nn(m[0], -m[1]), p[0] + u, p[0] + u + l); band(p[2], p[0], q[2], q[0], Nn(-n[0], -n[1]), Nn(-m[0], -m[1]), p[0] + u, p[0] + u + l); u += l - (q[0] - p[0]);
    }
    const last = P[P.length - 1], first = P[0]; if (type !== E.HOLE && type !== E.ARCH) { foot(first[1], 1, base); foot(first[2], -1, base); }
    if (last[2] - last[1] > 0.02 && (last[0] < ceil - 0.01 || Math.abs(A.ceil - Bq.ceil) > 0.02)) { const y = Math.min(last[0], ceil - 0.004); if (R.kind === 'tunnel') g.mat(R.sill[0], R.sill[1]); band(last[1], y, last[2], y, Nn(0, -1), Nn(0, -1), 0, last[2] - last[1]); }
    if (type === E.HOLE || Math.min(fa, fb) < base - 0.01) { const y = first[0] + (type !== E.HOLE ? 0.002 : 0); if (type !== E.HOLE) S.stone(g, R.theme); band(first[1], y, first[2], y, Nn(0, 1), Nn(0, 1), 0, first[2] - first[1]); }   // thresholds are stone, like the steps they lead to
  }

  // ---- the cavern's roof -----------------------------------------------------------------------
  const STEM = 0.8, FLARE = 2.72, FLAREH = 3.0;            // the columns spread into the ceiling along a quarter of an ellipse
  function mushroom(g, p, r, low) {
    const w = Math.round(TAU * STEM / 0.15) * 0.15, prof = [], top = r.ceil, y0 = r.last ? top - FLAREH : top;
    if (low < r.sea && r.k === 0) { g.mat(r.under[0], r.under[1]); g.lathe(p.x, p.z, [[STEM, low], [STEM, r.sea]], 28, { wrap: w }); g.mat(r.walls[0][1], r.walls[0][2]); g.lathe(p.x, p.z, [[STEM, r.sea], [STEM, y0]], 28, { wrap: w }); }
    else { g.mat(r.walls[0][1], r.walls[0][2]); g.lathe(p.x, p.z, [[STEM, low], [STEM, y0]], 28, { wrap: w }); }
    if (!r.last) return; for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI / 2; prof.push([STEM + FLARE * (1 - Math.cos(a)), y0 + FLAREH * Math.sin(a)]); }
    g.mat(r.walls[0][1], r.walls[0][2], 0, r.sky ? 2 : 0); g.lathe(p.x, p.z, prof, 36, { wrap: w, smooth: true, along: true });
  }
  const drop = (list, x, z) => { let y = 0; for (const p of list) { const d = Math.hypot(p.x - x, p.z - z); if (d < STEM + FLARE && d > STEM) y = Math.max(y, FLAREH * (1 - Math.sin(Math.acos(clamp(1 - (d - STEM) / FLARE, 0, 1))))); } return y; };
  // Rim of the skylight, traced cell by cell, and the daylight above it. (ox, oz): the chunk's corner in the block
  function skylight(g, r, X, Q, ox, oz, caps, room) {
    const G = 16, st = CELL / G, F = (i, j) => BR.skyGap(r, ox + X + i * st, oz + Q + j * st), f = []; let any = false, near = 99; for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) { const v = F(i, j); f.push(v); near = Math.min(near, v); if (v < 0) any = true; } if (near > 0.3) return;
    const top = r.ceil + clamp(room - r.ceil, 0.08, 0.95), at = (i, j) => f[i + j * (G + 1)], cut = (a, b, va, vb) => { const t = va / (va - vb); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }, m = r.walls[0];
    if (any) for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], v = c.map(q => at(q[0], q[1])), pts = []; for (let k = 0; k < 4; k++) { const n = (k + 1) & 3; if ((v[k] < 0) !== (v[n] < 0)) pts.push(cut(c[k], c[n], v[k], v[n])); }
      for (let k = 0; k + 1 < pts.length; k += 2) {
        const [a, b] = [pts[k], pts[k + 1]].map(q => [X + q[0] * st, Q + q[1] * st]), nn = q => { const e = 0.05, x = ox + q[0], z = oz + q[1], u = BR.skyGap(r, x - e, z) - BR.skyGap(r, x + e, z), w = BR.skyGap(r, x, z - e) - BR.skyGap(r, x, z + e), l = Math.hypot(u, w) || 1; return [u / l, 0, w / l]; }, ya = r.ceil - drop(caps, a[0], a[1]) - 0.01, yb = r.ceil - drop(caps, b[0], b[1]) - 0.01, u = r.sky.ax ? 1 : 0;
        g.mat(m[1], [0.86, 0.93, 0.95]); g.quad([a[0], ya, a[1]], [b[0], yb, b[1]], [b[0], top, b[1]], [a[0], top, a[1]], [nn(a), nn(b), nn(b), nn(a)], [[a[u] * 1.1, ya], [b[u] * 1.1, yb], [b[u] * 1.1, top], [a[u] * 1.1, top]]);
      }
    }
    g.mat(T.PAINT, [1.14, 1.24, 1.27], 7.9, 3); g.flat(X, Q, X + CELL, Q + CELL, top, -1);
    g.mat(T.PAINT, [1.08, 1.18, 1.22], 5.6, 3); if (top - r.ceil < 0.5) return; const v0 = r.sky.ax ? Q : X; if (Math.round((r.sky.ax ? oz + Q : ox + X) / CELL) % 4 === 1) { const v = v0 + 1.5; if (r.sky.ax) g.block(X, top - 0.34, v, X + CELL, top - 0.04, v + 0.5, 'ew'); else g.block(v, top - 0.34, Q, v + 0.5, top - 0.04, Q + CELL, 'ns'); }   // a bridge across the light, now and then
  }

  // ---- the violet vault ------------------------------------------------------------------------
  const RIB = [[-0.23, 0], [-0.19, 0.035], [-0.11, 0.05], [-0.075, 0.085], [0.075, 0.085], [0.11, 0.05], [0.19, 0.035], [0.23, 0]];
  function vault(g, r, X, Q, ox, oz) {
    const cell = r.ax ? (ox + X) / CELL : (oz + Q) / CELL, k = r.bays.findIndex(v => v > cell + 0.01), a = r.bays[k - 1] * CELL, b = r.bays[k] * CELL, o = r.ax ? ox : oz, m = (a + b) / 2, h = (b - a) / 2, up = 1.05, spring = r.ceil - up, seg = 8, P = (c, y, v) => (r.ax ? [c, y, v] : [v, y, c]);
    const f = c => { const t = clamp((c + o - m) / h, -1, 1); return [spring + up * Math.sqrt(Math.max(0, 1 - t * t)), t]; }, n = c => { const [, t] = f(c), q = Math.sqrt(Math.max(0.02, 1 - t * t)), u = up / h * t / q, l = Math.hypot(1, u); return r.ax ? [-u / l, -1 / l, 0] : [0, -1 / l, -u / l]; };
    const c0 = r.ax ? X : Q, v0 = r.ax ? Q : X; g.mat(r.top[0], r.top[1]);
    for (let i = 0; i < seg; i++) { const p = c0 + CELL * i / seg, q = c0 + CELL * (i + 1) / seg, y = f(p)[0], w = f(q)[0]; g.quad(P(p, y, v0), P(q, w, v0), P(q, w, v0 + CELL), P(p, y, v0 + CELL), [n(p), n(q), n(q), n(p)], [[p, v0], [q, v0], [q, v0 + CELL], [p, v0 + CELL]]); }
    g.mat(r.top[0], r.top[1].map(v => v * 1.08));          // ribs, moulded in steps. [across, below the vault]
    for (let i = 0; i < seg; i++) { const v = v0 + CELL / 2, p = c0 + CELL * i / seg, q = c0 + CELL * (i + 1) / seg, y = f(p)[0], w = f(q)[0], np = n(p), nq = n(q); for (let k = 0; k + 1 < RIB.length; k++) { const [e, d] = RIB[k], [e1, d1] = RIB[k + 1], l = Math.hypot(e1 - e, d1 - d), lean = u => { const t = (e1 - e) / l, s = -(d1 - d) / l; return r.ax ? [u[0] * t, u[1] * t, s] : [s, u[1] * t, u[2] * t]; }; g.quad(P(p, y - d, v + e), P(q, w - d, v + e), P(q, w - d1, v + e1), P(p, y - d1, v + e1), [lean(np), lean(nq), lean(nq), lean(np)], [[p, e], [q, e], [q, e1], [p, e1]]); } }
    for (const [line, d] of [[a, 1], [b, -1]]) { const c = line - o; if (c < c0 - 0.01 || c > c0 + CELL + 0.01) continue; const edge = line === r.bays[0] * CELL || line === r.bays[r.bays.length - 1] * CELL, w = edge ? HALF + 0.12 : 0.3; const x0 = Math.min(c, c + d * w), x1 = Math.max(c, c + d * w); if (r.ax) g.block(x0, spring - (edge ? 0.12 : 0.42), v0, x1, spring + 0.02, v0 + CELL, 'ns'); else g.block(v0, spring - (edge ? 0.12 : 0.42), x0, v0 + CELL, spring + 0.02, x1, 'ew'); if (edge) { const e = HALF + 0.17, u0 = Math.min(c, c + d * e), u1 = Math.max(c, c + d * e); if (r.ax) g.block(u0, spring + 0.02, v0, u1, spring + 0.075, v0 + CELL, 'ns'); else g.block(v0, spring + 0.02, u0, v0 + CELL, spring + 0.075, u1, 'ew'); } }
  }

  // ---- the sea ---------------------------------------------------------------------------------
  // A tiled causeway: flat on top, bevelled, and sheer down into the dark
  function causeway(g, w, T0) {
    const a0 = w.along ? w.x0 : w.z0, a1 = w.along ? w.x1 : w.z1, m = w.along ? (w.z0 + w.z1) / 2 : (w.x0 + w.x1) / 2, y = w.y1, wide = w.kind === 'sunk' ? 0.6 : 0.4, bev = 0.28, P = (a, h, c) => (w.along ? [a, h, m + c] : [m + c, h, a]), D = (h, c) => (w.along ? [0, h, c] : [c, h, 0]); g.mat(T.DECK, [0.73, 0.83, 1.13]);
    // where it meets the crossing the bevels are mitred
    const mit = e => { const c = T0 && T0[w.along ? 0 : 1]; return c !== undefined && Math.abs(Math.abs(e - c) - 0.6) < 0.02 ? Math.sign(e - c) : 0; }, m0 = mit(a0), m1 = mit(a1), s0 = m0 ? a0 - 0.2 * m0 : a0, s1 = m1 ? a1 - 0.2 * m1 : a1, t0 = m0 ? a0 + (bev - 0.2) * m0 : a0, t1 = m1 ? a1 + (bev - 0.2) * m1 : a1;
    if (w.kind === 'cross') { g.quad(P(m - 0.4 - m + (a0 + a1) / 2, y, -0.4), P((a0 + a1) / 2 + 0.4, y, -0.4), P((a0 + a1) / 2 + 0.4, y, 0.4), P((a0 + a1) / 2 - 0.4, y, 0.4), [0, 1, 0], [[0, 0], [0.8, 0], [0.8, 0.8], [0, 0.8]]); return; }
    g.quad(P(s0, y, -wide), P(s1, y, -wide), P(s1, y, wide), P(s0, y, wide), [0, 1, 0], [[s0, 0], [s1, 0], [s1, 2 * wide], [s0, 2 * wide]]);
    for (const k of [-1, 1]) {
      const q = Math.SQRT1_2; g.quad(P(s0, y, k * wide), P(s1, y, k * wide), P(t1, y - bev, k * (wide + bev)), P(t0, y - bev, k * (wide + bev)), D(q, k * q), [[s0, 0.4], [s1, 0.4], [t1, 0.02], [t0, 0.02]]);
      g.quad(P(t0, y - bev, k * (wide + bev)), P(t1, y - bev, k * (wide + bev)), P(t1, -14, k * (wide + bev)), P(t0, -14, k * (wide + bev)), D(0, k), [[t0, -0.0], [t1, 0], [t1, -13.6], [t0, -13.6]]);
    }
    if (w.kind === 'sunk') for (const [e, k] of [[a0, -1], [a1, 1]]) {   // between the curved walls it breaks off, and whoever swims across sees its ends
      const n = w.along ? [k, 0, 0] : [0, 0, k], W = wide + bev; g.quad(P(e, y - bev, -W), P(e, y - bev, W), P(e, y, wide), P(e, y, -wide), n, [[-W, -bev], [W, -bev], [wide, 0], [-wide, 0]]); g.quad(P(e, -14, -W), P(e, -14, W), P(e, y - bev, W), P(e, y - bev, -W), n, [[-W, -14 - y], [W, -14 - y], [W, -bev], [-W, -bev]]);
    }
  }
  // The wall with the eyes, as far as it lies in this chunk. (ox, oz): the chunk's corner in the block
  function eyeWall(g, W, ox, oz) {
    const o = W.along ? ox : oz, c = W.mid - (W.along ? oz : ox), lo = W.lo - o, hi = W.hi - o, P = (a, y, s) => (W.along ? [a, y, c + s] : [c + s, y, a]), inside = (a, s) => { const q = P(a, 0, s); return q[0] >= 0 && q[2] >= 0 && q[0] < CHUNK && q[2] < CHUNK; };
    const front = W.sg > 0 ? lo : hi, back = W.sg > 0 ? hi : lo, L = hi - lo, D = d => (W.along ? [d, 0, 0] : [0, 0, d]), yb = -14, OUT = [0.265, 0.28, 0.29], TOP = [0.80, 0.84, 0.88], IN = [0.82, 0.79, 0.99]; g.span = [-0.9, 7.7];   // glossy grey tiles outside, large lilac ones in the passage
    const hole = 2.6, st = 2.8; for (const k of [-1, 1]) for (let s = hole; s < W.half - 0.01; s += st) { const e = Math.min(W.half, s + st), a = k * s, b = k * e; g.mat(T.BATH, OUT); for (const [p, d] of [[front, -W.sg], [back, W.sg]]) if (inside(p, (a + b) / 2)) g.quad(P(p, yb, a), P(p, yb, b), P(p, W.top, b), P(p, W.top, a), D(d), [[a, yb], [b, yb], [b, W.top], [a, W.top]]); g.mat(T.BIG, TOP); for (let q = 0; q < 2; q++) { const u = lo + L * q / 2, v = lo + L * (q + 1) / 2; if (inside((u + v) / 2, (a + b) / 2)) g.quad(P(u, W.top, a), P(v, W.top, a), P(v, W.top, b), P(u, W.top, b), [0, 1, 0], [[u, a], [v, a], [v, b], [u, b]]); } g.mat(T.BATH, OUT); if (e >= W.half - 0.01) for (let q = 0; q < 2; q++) { const u = lo + L * q / 2, v = lo + L * (q + 1) / 2; if (inside((u + v) / 2, b)) g.quad(P(u, yb, b), P(v, yb, b), P(v, W.top, b), P(u, W.top, b), W.along ? [0, 0, k] : [k, 0, 0], [[u, yb], [v, yb], [v, W.top], [u, W.top]]); } }
    const n = 24, at = i => { const k = i / n * 8, [m, h] = BR.canyon(W, k); return { a: front + W.sg * k, m, h, k }; };
    for (const k of [-1, 1]) {
      let len = 0; const pt = i => { const q = at(i); return [q.a, q.m + k * q.h]; };
      for (let i = 0; i < n; i++) {
        const p = pt(i), q = pt(i + 1), l = Math.hypot(q[0] - p[0], q[1] - p[1]), nn = j => { const a = pt(Math.max(0, j - 1)), b = pt(Math.min(n, j + 1)), dx = b[0] - a[0], ds = b[1] - a[1], e = Math.hypot(dx, ds), s = -k * Math.sign(dx); return W.along ? [-ds / e * s, 0, dx / e * s] : [dx / e * s, 0, -ds / e * s]; };
        if (inside((p[0] + q[0]) / 2, p[1])) { g.mat(T.BIG, IN); g.quad(P(p[0], yb, p[1]), P(q[0], yb, q[1]), P(q[0], W.top, q[1]), P(p[0], W.top, p[1]), [nn(i), nn(i + 1), nn(i + 1), nn(i)], [[len, yb], [len + l, yb], [len + l, W.top], [len, W.top]]); g.mat(T.BIG, TOP); g.quad(P(p[0], W.top, p[1]), P(q[0], W.top, q[1]), P(q[0], W.top, k * hole), P(p[0], W.top, k * hole), [0, 1, 0], [[p[0], p[1]], [q[0], q[1]], [q[0], k * hole], [p[0], k * hole]]); }
        len += l;
      }
      g.mat(T.BATH, OUT); for (const [p, d, j] of [[front, -W.sg, 0], [back, W.sg, n]]) { const e = pt(j)[1]; if (inside(p, (e + k * hole) / 2)) g.quad(P(p, yb, e), P(p, yb, k * hole), P(p, W.top, k * hole), P(p, W.top, e), D(d), [[e, yb], [k * hole, yb], [k * hole, W.top], [e, W.top]]); }
    }
  }

  // ---- the playground's ground -----------------------------------------------------------------
  const SUN = BR.SUN = (() => { const v = [0.46, 0.74, 0.49], l = Math.hypot(...v); return v.map(q => q / l); })();
  function shaded(M, x, y, z) {                            // does the tower or the merry-go-round stand between here and the sun, or a house?
    for (const w of M.wells) if (!w.behind && x < w.x1 && z < w.z1 && x > w.x0 - 9 && z > w.z0 - 9) { let a = 0, b = ((M.town ? 10.4 : 5) - y) / SUN[1]; for (const [p, d, l, h] of [[x, SUN[0], w.x0, w.x1], [z, SUN[2], w.z0, w.z1]]) { a = Math.max(a, (l - p) / d); b = Math.min(b, (h - p) / d); } if (b > a + 0.03) return 1; }
    if (M.town) { const s = BR.streets.shadow(M, x, y, z); if (s >= 1 || !M.tower) return M.wheel ? Math.max(s, smooth(1.95, 1.45, Math.hypot(x + SUN[0] * (M.wheel.y + 0.34 - y) / SUN[1] - M.wheel.x, z + SUN[2] * (M.wheel.y + 0.34 - y) / SUN[1] - M.wheel.z))) : s; }
    const hit = (cx, cz, h, r) => { if (h <= y) return 0; const t = (h - y) / SUN[1], d = Math.hypot(x + SUN[0] * t - cx, z + SUN[2] * t - cz); return smooth(r + 0.25, r - 0.25, d); }, t = M.tower, o = M.wheel || { x: -99, z: -99, y: 0 }, W = (u, v) => [t.x + u * t.c - v * t.s, t.z + u * t.s + v * t.c], a = W(2.1, 0), b = W(-0.6, 0), c = W(3.05, 1.45), d = W(-0.65, 1.95), e = W(2.1, -2.2), f = W(-2.3, 0); let s = 0;
    for (const [q, h, r] of [[a, t.high + 1.75, 1.35], [a, t.high, 1.05], [b, t.low + 1.7, 1.0], [b, t.low, 0.8], [c, t.high + 0.1, 1.35], [c, t.high - 0.9, 1.35], [d, t.low, 1.3], [e, t.y + 0.9, 0.65], [f, t.y + 0.5, 0.6], [[o.x, o.z], o.y + 0.34, 1.7]]) s = Math.max(s, hit(q[0], q[1], h, r)); if (M.lone) for (const p of M.lone) if (Math.abs(p.x - x) < 7 && Math.abs(p.z - z) < 7) for (const [cx, cz, h, r, k] of p.dark) s = Math.max(s, k * hit(cx, cz, h, r)); return M.town ? Math.max(s, BR.streets.shadow(M, x, y, z)) : s;
  }
  BR.shaded = shaded;
  function turf(g, M, ox, oz, own) {
    const n = 48, st = CHUNK / n, H = (x, z) => BR.hill(M, x, z), v0 = g.v; g.mat(T.TURF, W1); g.span = [0, 30]; g.zone = Z.MEADOW;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = i * st, z = j * st, X = ox + x, Q = oz + z, y = H(X, Q), e = 0.3, dx = (H(X + e, Q) - H(X - e, Q)) / (2 * e), dz = (H(X, Q + e) - H(X, Q - e)) / (2 * e), l = Math.hypot(dx, dz, 1); g.vert(x, y, z, -dx / l, 1 / l, -dz / l, x, z, 1 - 0.72 * shaded(M, X, y + 0.03, Q)); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { if (!own(Math.floor(i * N / n), Math.floor(j * N / n))) continue; const a = v0 + i + j * (n + 1), b = a + 1, c = a + n + 1, d = c + 1; g.tri(a, c, b); g.tri(b, c, d); }
  }

  // ---- marks: drawings, shadows and patches of sun, laid over the finished surfaces ------------
  // The picture there is multiplied by 1 where the sheet is empty and by tint * (1 + gain) where it is inked
  const mark = (m, id, a, u, v, n, tint, gain) => { const q = BR.INK[id]; m.mat(0, tint, gain); m.card(a, u, v, n, [q[0] / 2048, (q[1] + q[3]) / 2048, (q[0] + q[2]) / 2048, q[1] / 2048]); };
  const blot = (m, x, y, z, w, d, k) => mark(m, 'blob', [x - w / 2, y + 0.006, z - d / 2], [w, 0, 0], [0, 0, d], [0, 1, 0], [k, k, k], 0);

  // Does a parapet need a post at this corner of the maze? Not where it runs straight on or ends inside a wall
  function postAt(gx, gz, s) {
    const n = BR.edgeW(gx, gz - 1, s), so = BR.edgeW(gx, gz, s), w = BR.edgeN(gx - 1, gz, s), e = BR.edgeN(gx, gz, s), R = E.RAIL, solid = (t, gone) => t && t !== R && t !== gone;
    if (solid(n, E.HALF_A) || solid(so, E.HALF_B) || solid(w, E.HALF_A) || solid(e, E.HALF_B)) return false; const k = (n === R) + (so === R) + (w === R) + (e === R); return k > 0 && !(k === 2 && ((n === R && so === R) || (w === R && e === R)));
  }

  // ---- the night pool: what its columns carry, as in the film -------------------------------------
  const COURSE = [0.66, 0.63, 0.82], STEPS = [0.20, 0.36, 0.46], LEDGE = [[0.08, 0.34], [0.16, 0.22], [0.24, 0.12]];   // how far out and how far below the ceiling
  function night(g, p, r, ox, oz) {
    const a = p.s, y = r.ceil; if (r.last) {              // a capital in steps; in the broad underside of its last one two dark hollows on every side
      g.mat(T.PAINT, STEPS); for (const [e, h] of [[0.08, 0.34], [0.16, 0.22], [0.40, 0.12]]) g.block(p.x - a - e, y - h, p.z - a - e, p.x + a + e, y - h + 0.12, p.z + a + e, 't');
      g.fine = true; g.mat(T.PAINT, [0.012, 0.028, 0.05]); for (const k of [-1, 1]) for (const u of [-0.5, 0.5]) for (const ax of [0, 1]) { const c = k * (a + 0.28), v = u * a, X = p.x + (ax ? v : c), Q = p.z + (ax ? c : v), h = 0.07; g.flat(X - h, Q - h, X + h, Q + h, y - 0.123, -1); } g.fine = false;
    }
    if (r.k > 0) return; const id = Math.round((p.x + ox) * 7 + (p.z + oz) * 131) + r.s0 * 17, q = BR.hash01(1, id, 720), d = Math.floor(BR.hash01(2, id, 720) * 4), nx = [-1, 1, 0, 0][d], nz = [0, 0, -1, 1][d], f = S.frame(p.x + nx * a, p.z + nz * a, nx, nz); if (q > 0.62) return; g.fine = true;
    if (q < 0.34) {                                        // two dark rings side by side, for something to be tied to them
      for (const k of [-1, 1]) { const u = k * 0.10, c = 1.62, path = []; for (let i = 0; i <= 20; i++) { const w = i / 20 * 6.283185307; path.push(f.p(u + Math.sin(w) * 0.052, c - 0.095 + Math.cos(w) * 0.105, 0.022 + 0.030 * (1 - Math.cos(w)) * 0.5)); } g.mat(T.PLUSH, [0.045, 0.06, 0.075], 0, 4); g.tube(path, 0.013, 7); g.tube([f.p(u, c, 0), f.p(u, c, 0.034)], 0.020, 8); g.sphere(...f.p(u, c, 0.036), 0.022, 8); }
    } else {                                               // a small framed board with writing nobody can read
      const w = 0.125, y0 = 1.72, y1 = 2.10; g.mat(T.PAINT, [0.86, 0.92, 0.92]); S.bar(g, f, -w - 0.022, w + 0.022, y0 - 0.022, y1 + 0.022, 0, 0.018); g.mat(T.PAINT, [0.035, 0.05, 0.065]); S.rect(g, f, -w, y0, w, y1, 0.020); g.mat(T.PAINT, [0.42, 0.50, 0.52]);
      for (let i = 0; i < 8; i++) { const l = i === 0 ? 0.7 : 0.35 + 0.6 * BR.hash01(10 + i, id, 720), h = y1 - 0.045 - i * 0.041; S.rect(g, f, -w + 0.022, h - 0.007, -w + 0.022 + (w * 2 - 0.044) * l, h + 0.005, 0.021); }
    }
    g.fine = false;
  }

  // ---- the chunk -------------------------------------------------------------------------------
  BR.buildChunk = function* (cx, cz, s) {
    const L = BR.layout(cx, cz, s), K = L.block, g = new Geo(12000), m = new Geo(256), q_ = new Geo(64), home = new Geo(64), deep = new Geo(64), street = new Geo(64), words = new Geo(64), rng = new Rng(hash(cx, cz, 4242 + s * 97)), toys = [], room = (x, z) => L.rooms[L.cell[x + z * N]], sx0 = cx * NS, sz0 = cz * NS, ox = L.ox * CELL, oz = L.oz * CELL;
    const caps = K.pillars.filter(p => p.kind === 'mushroom').map(p => ({ x: p.x - ox, z: p.z - oz }));

    // Walls
    // In the public offices a wall that goes on past the opening of a gallery has neither skirting nor belt half-way up, where no floor is
    const plain = new Map(), bald = (q, x, z) => { if (q.theme !== Z.BUREAU || q.k === 0 || q.well || BR.voidAt(x, z, s) !== 1) return q; let o = plain.get(q); if (!o) plain.set(q, o = Object.assign({}, q, { walls: q.walls.slice(-1) })); return o; };
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const r = room(x, z), X = x * CELL, Q = z * CELL, u = x * SUB, v = z * SUB, Wt = L.ex[x + z * (N + 1)], Nt = L.ez[x + z * N], gx = L.gx + x, gz = L.gz + z, west = BR.roomAt(gx - 1, gz, s), north = BR.roomAt(gx, gz - 1, s), own = L.cel[x + z * N], lowest = (a, b, da, db) => { let m = 0; for (let i = 0; i < SUB; i++) { const h = BR.subH(sx0 + u + a + i * da, sz0 + v + b + i * db, s); if (h !== VOID) m = Math.min(m, h); } return m; };
      if (Wt) wallEdge(g, Wt, 0, X, Q, bald(west, gx - 1, gz), bald(r, gx, gz), BR.subH(sx0 + u - 1, sz0 + v + 1, s), L.h[u + (v + 1) * NS], BR.ceilAt(gx - 1, gz, s), own, lowest(-1, 0, 0, 1), lowest(0, 0, 0, 1)); if (Nt) wallEdge(g, Nt, 1, Q, X, bald(north, gx, gz - 1), bald(r, gx, gz), BR.subH(sx0 + u + 1, sz0 + v - 1, s), L.h[u + 1 + v * NS], BR.ceilAt(gx, gz - 1, s), own, lowest(0, -1, 1, 0), lowest(0, 0, 1, 0));
      const dress = q => ({ walls: q.theme === Z.MEADOW ? [[T.BLOCK, BR.STONE[Z.MEADOW]]] : [[q.walls[0][1], q.walls[0][2]]], base: q.base, theme: q.theme, band: q.theme === Z.BUREAU ? BR.OFFICE[q.style].band : q.theme === Z.METRO ? q.band : null }), bare = (a, b) => BR.voidAt(gx + a, gz + b, s) !== 0;
      for (const [t, ax] of [[Wt, 0], [Nt, 1]]) if (t === E.RAIL && !r.decks) { g.zone = r.theme; g.tall = r.last ? 0 : 1; g.span = [-9, 30]; S.parapet(g, ax, ax ? Q : X, ax ? X : Q, (ax ? X : Q) + CELL, dress(r), [ax ? bare(0, -1) : bare(-1, 0), bare(0, 0)], [postAt(gx, gz, s), ax ? postAt(gx + 1, gz, s) : postAt(gx, gz + 1, s)]); }
      if (!r.decks && postAt(gx, gz, s)) { const own = Wt === E.RAIL || Nt === E.RAIL ? r : BR.roomAt(gx - 1, gz - 1, s); g.zone = own.theme; g.tall = own.last ? 0 : 1; g.span = [-9, 30]; S.post(g, X, Q, dress(own), [BR.edgeN(gx - 1, gz, s) === E.RAIL, Nt === E.RAIL, BR.edgeW(gx, gz - 1, s) === E.RAIL, Wt === E.RAIL], [bare(-1, -1), bare(0, -1), bare(-1, 0), bare(0, 0)]); }
      // Post where walls meet
      const tn = BR.edgeW(gx, gz - 1, s), tw = BR.edgeN(gx - 1, gz, s), wall = t => t && t !== E.RAIL, n = wall(tn) && tn !== E.HALF_A, so = wall(Wt) && Wt !== E.HALF_B, w = wall(tw) && tw !== E.HALF_A, e = wall(Nt) && Nt !== E.HALF_B; if (!(n || so || w || e)) continue;
      const NW = BR.roomAt(gx - 1, gz - 1, s), h = HALF, mouth = [NW, north, west, r].some(q => q.part === 'tunnel'), f = (q, axis, at, sg, a, b, du, dv) => { if (q.kind === 'tunnel' || q.shell || mouth) return; q = bald(outdoors(q, NW, north, west, r), gx + du, gz + dv); const y = BR.subH(sx0 + u + du, sz0 + v + dv, s), fl = y === VOID ? 0 : y; extent(g, q, fl, BR.ceilAt(gx + du, gz + dv, s)); finish(g, q, axis, at, sg, q.k > 0 ? 0 : Math.min(fl, q.sea) - 0.03, q.ceil, a, b); skirting(g, q, axis, at, sg, fl, a - 0.02, b + 0.02); };
      if (!n) { f(NW, 1, Q - h, -1, X - h, X, -1, -1); f(north, 1, Q - h, -1, X, X + h, 0, -1); } if (!so) { f(west, 1, Q + h, 1, X - h, X, -1, 0); f(r, 1, Q + h, 1, X, X + h, 0, 0); }
      if (!w) { f(NW, 0, X - h, -1, Q - h, Q, -1, -1); f(west, 0, X - h, -1, Q, Q + h, -1, 0); } if (!e) { f(north, 0, X + h, 1, Q - h, Q, 0, -1); f(r, 0, X + h, 1, Q, Q + h, 0, 0); }
    }
    yield;

    // How high something may reach into the ceiling of a cell before it comes out of the floor above, which may be a pool's
    const clearance = (x, z) => { if (s >= BR.FLOORS - 1) return 99; let low = 0; for (let b = 0; b < SUB; b++) for (let a = 0; a < SUB; a++) { const h = BR.subH(sx0 + x * SUB + a, sz0 + z * SUB + b, s + 1); if (h !== VOID) low = Math.min(low, h); } return RISE + low - 0.07; };
    // Floors and ceilings. Under a staircase the floor darkens towards its foot
    const over_ = L.walks.filter(w => !w.solid && (w.kind === 'flight' || w.kind === 'well' || w.kind === 'half')), dusk = (x, z) => { let d = 1; for (const w of over_) { const e = Math.max(w.x0 - x, x - w.x1, w.z0 - z, z - w.z1); if (e < 0.6) d = Math.min(d, lerp(0.30 + 0.70 * clamp(BR.climb(w, x, z) / 3.4, 0, 1), 1, smooth(-0.1, 0.6, e))); } return d; };
    if (L.meadow) { const open = (x, z) => room(x, z).theme === Z.MEADOW; if (L.meadow.town) BR.streets.ground(g, L.meadow, ox, oz); else turf(g, L.meadow, ox, oz, open); g.zone = Z.MEADOW; g.span = [0, 30]; if (!L.meadow.town) g.mat(T.TURF, W1); if (!L.meadow.town) for (const [on, q] of [[ox === 0, [-0.05, 0, 0.05, CHUNK]], [ox > 0, [CHUNK - 0.05, 0, CHUNK + 0.05, CHUNK]], [oz === 0, [0, -0.05, CHUNK, 0.05]], [oz > 0, [0, CHUNK - 0.05, CHUNK, CHUNK + 0.05]]]) if (on) g.flat(...q, -0.006, 1); /* under the doorsills: the floor beyond has its corners elsewhere, and between the two there were cracks */ g.mat(T.SKY, W1); for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) if (open(x, z)) { const c = L.cel[x + z * N]; if (c === HIGH) continue; if (L.meadow.town) S.stone(g, Z.MEADOW, 0.9); g.flat(x * CELL, z * CELL, (x + 1) * CELL, (z + 1) * CELL, L.meadow.town ? c : room(x, z).ceil, -1); } }   // over a neighbourhood only the undersides of balconies: its sky is one storey up
    const lid_ = (r, x0, z0, x1, z1, h, hi) => { q_.fine = false; q_.zone = r.theme; q_.tall = 0; q_.span = [h, hi]; q_.mat(r.basin[0], BLACK); q_.flat(x0, z0, x1, z1, h, 1); };   // what one sees of a pit from above
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const r = room(x, z), X = x * CELL, Q = z * CELL, over = L.cel[x + z * N], hi = over === HIGH ? (r.decks ? 1 : r.n - 1 - r.k) * RISE + r.lid : over, h0 = L.h[x * SUB + z * SUB * NS], p0 = L.pit[x * SUB + z * SUB * NS]; if (r.rock || r.bare) continue; if (r.theme === Z.MEADOW) { if (r.k > 0) { g.zone = Z.MEADOW; g.tall = 0; g.span = [-RISE, 30]; g.mat(T.SKY, W1); g.flat(X, Q, X + CELL, Q + CELL, r.ceil, -1); if (h0 !== VOID) { S.stone(g, Z.MEADOW); g.flat(X, Q, X + CELL, Q + CELL, 0, 1); } } continue; }
      g.zone = r.theme; g.tall = 0; let level = true; const under = over_.some(w => w.x0 - 0.6 < X + CELL && w.x1 + 0.6 > X && w.z0 - 0.6 < Q + CELL && w.z1 + 0.6 > Q); if (under) level = false; for (let b = 0; b < SUB && level; b++) for (let a = 0; a < SUB; a++) { const i = x * SUB + a + (z * SUB + b) * NS; if (L.h[i] !== h0 || L.pit[i] !== p0) { level = false; break; } }
      const lay = (h, pit) => { g.span = [h, hi]; if (pit) g.mat(r.theme === Z.FLOOD ? r.basin[0] : T.PAINT, BLACK); else if (h < -0.01) g.mat(r.basin[0], r.basin[1]); else g.mat(r.floor[0], r.floor[1]); };
      if (level) { if (h0 !== VOID) { if (p0 > 1) lid_(r, X, Q, X + CELL, Q + CELL, h0, hi); else { lay(h0, p0); g.flat(X, Q, X + CELL, Q + CELL, h0, 1); } } }
      else for (let b = 0; b < SUB; b++) for (let a = 0; a < SUB;) { const k = x * SUB + a + (z * SUB + b) * NS, h = L.h[k]; let n = 1; if (h === VOID) { a++; continue; } while (!under && a + n < SUB && L.h[k + n] === h && L.pit[k + n] === L.pit[k]) n++; lay(h, L.pit[k]); const x0 = X + a * SUBM, z0 = Q + b * SUBM, x1 = x0 + n * SUBM, z1 = z0 + SUBM; if (L.pit[k] > 1) lid_(r, x0, z0, x1, z1, h, hi); else if (under) g.quad([x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1], [0, 1, 0], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], [dusk(x0, z0), dusk(x1, z0), dusk(x1, z1), dusk(x0, z1)]); else g.flat(x0, z0, x1, z1, h, 1); a += n; }
      if (over === HIGH || r.kind === 'tunnel' || r.shell) continue;
      g.span = [r.last && !r.well && !r.decks ? -r.k * RISE : 0, over]; const lid = K.lids.get(L.ox + x + (L.oz + z) * B), top = r.top, rise = lid ? Math.min(lid.h, clearance(x, z) - over) : 0;
      if (r.last && r.theme === Z.VIOLET) { vault(g, r, X, Q, ox, oz); continue; }
      g.mat(top[0], top[1], 0, r.last && r.sky ? 2 : 0);
      if (lid && rise > 0.2) {                             // a recess in the ceiling, tiled like the rest and unlit
        const cxm = X + 1.8, czm = Q + 1.8, x0 = cxm - lid.w, x1 = cxm + lid.w, z0 = czm - lid.d, z1 = czm + lid.d, y = over + rise; g.flat(X, Q, X + CELL, z0, over, -1); g.flat(X, z1, X + CELL, Q + CELL, over, -1); g.flat(X, z0, x0, z1, over, -1); g.flat(x1, z0, X + CELL, z1, over, -1);
        g.shade = 0.42; g.mat(top[0], top[1]); g.wall(0, x0, 1, over, y, z0, z1); g.wall(0, x1, -1, over, y, z0, z1); g.wall(1, z0, 1, over, y, x0, x1); g.wall(1, z1, -1, over, y, x0, x1); g.shade = 0.3; g.flat(x0, z0, x1, z1, y, -1); g.shade = 1;
      } else g.flat(X, Q, X + CELL, Q + CELL, over, -1);
      if (r.last && r.sky) skylight(g, r, X, Q, ox, oz, caps, clearance(x, z));
      if (r.last && r.theme === Z.CAVE) {                  // the walls curve into the roof
        const R = 1.0, sides = [[L.ex[x + z * (N + 1)], 0, X + HALF, 1, Q], [L.ex[x + 1 + z * (N + 1)], 0, X + CELL - HALF, -1, Q], [L.ez[x + z * N], 1, Q + HALF, 1, X], [L.ez[x + (z + 1) * N], 1, Q + CELL - HALF, -1, X]]; g.mat(r.walls[0][1], r.walls[0][2]);
        for (const [t, ax, at, sg, a] of sides) if (t === E.WALL || t === E.DOOR) for (let i = 0; i < 6; i++) { const p = i / 6 * Math.PI / 2, q = (i + 1) / 6 * Math.PI / 2, V = (o, y, k) => (ax ? [k, y, at + sg * o] : [at + sg * o, y, k]), pt = e => [R * (1 - Math.cos(e)), over - R + R * Math.sin(e)], nn = e => (ax ? [0, -Math.sin(e), sg * Math.cos(e)] : [sg * Math.cos(e), -Math.sin(e), 0]), [o0, y0] = pt(p), [o1, y1] = pt(q), u0 = over - R + R * p, u1 = over - R + R * q; g.quad(V(o0, y0, a), V(o0, y0, a + CELL), V(o1, y1, a + CELL), V(o1, y1, a), [nn(p), nn(p), nn(q), nn(q)], [[a, u0], [a + CELL, u0], [a + CELL, u1], [a, u1]]); }
      }
    }
    // The pits of the flooded halls below their lids: walls and bottom, shown to nobody but a diver (World.thin)
    if (L.pit.some(d => d > 1)) for (let v = 0; v < NS; v++) for (let u = 0; u < NS; u++) {
      const d = L.pit[u + v * NS], r = room(u >> 2, v >> 2); q_.fine = true; q_.tall = 0;
      if (d > 1) { q_.zone = r.theme; q_.span = [-d, r.ceil]; q_.mat(r.basin[0], BLACK); q_.flat(u * SUBM, v * SUBM, (u + 1) * SUBM, (v + 1) * SUBM, -d, 1); }
      for (const ax of [0, 1]) {
        const du = ax ? 0 : 1, own = (ax ? v : u) > 0, d2 = own ? L.pit[u - du + (v - ax) * NS] : BR.subPit(sx0 + u - du, sz0 + v - ax, s); if (d === d2 || (d < 2 && d2 < 2)) continue;
        const here = d > d2, far = Math.max(d, d2), near = Math.min(d, d2), brim = near > 1 ? -near : here ? L.h[u + v * NS] : own ? L.h[u - du + (v - ax) * NS] : BR.subH(sx0 + u - du, sz0 + v - ax, s), o = here ? r : BR.roomAt(Math.floor((sx0 + u - du) / SUB), Math.floor((sz0 + v - ax) / SUB), s);
        q_.zone = o.theme; q_.span = [-far, o.ceil]; q_.mat(o.basin[0], BLACK); q_.wall(ax, (ax ? v : u) * SUBM, here ? 1 : -1, -far, brim, (ax ? u : v) * SUBM, (ax ? u + 1 : v + 1) * SUBM);
      }
    }
    // On the bottom of a few of them lies one of the lamps from the ceiling, askew, and it still burns (`glims`: World.thin lets the nearest one shine)
    if (q_.v) {
      const lot = new Rng(hash(cx * 5 + s, cz * 3, BR.getSeed() + 4610)), spots = []; for (let v = 1; v < NS - 1; v++) for (let u = 1; u < NS - 1; u++) { const d = L.pit[u + v * NS]; let ok = d > 1; for (let b = -1; b < 2 && ok; b++) for (let a = -1; a < 2; a++) if (L.pit[u + a + (v + b) * NS] !== d) ok = false; if (ok) spots.push([u, v, d]); }
      if (spots.length && lot.chance(0.12)) {
        const [u, v, d] = lot.pick(spots), x = (u + 0.5) * SUBM, z = (v + 0.5) * SUBM, t = lot.f() * TAU, c = Math.cos(t), e = Math.sin(t), lean = 0.13, P = (a, y, b) => [x + a * c - b * e, -d + 0.02 + y + (a + 0.6) * lean, z + a * e + b * c], up = [-lean * c, 1, -lean * e], W = 0.6, F = 0.54, H = 0.09, uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
        q_.fine = true; q_.zone = Z.FLOOD; q_.tall = 0; q_.span = [-d, 3]; q_.mat(T.PAINT, W1, 3.2); q_.quad(P(-F, H - 0.012, -F), P(F, H - 0.012, -F), P(F, H - 0.012, F), P(-F, H - 0.012, F), up, uv); q_.mat(T.PAINT, [0.62, 0.64, 0.65]);
        for (const k of [-1, 1]) { q_.quad(P(-W, H, k * F), P(W, H, k * F), P(W, H, k * W), P(-W, H, k * W), up, uv); q_.quad(P(k * F, H, -F), P(k * F, H, F), P(k * W, H, F), P(k * W, H, -F), up, uv); q_.quad(P(-W, -0.02, k * W), P(W, -0.02, k * W), P(W, H, k * W), P(-W, H, k * W), [-e * k, 0, c * k], uv); q_.quad(P(k * W, -0.02, -W), P(k * W, -0.02, W), P(k * W, H, W), P(k * W, H, -W), [c * k, 0, e * k], uv); }
        toys.push({ kind: 'glim', x, y: -d + 0.25, z });
      }
    }
    // Steps between different levels, and the edges of galleries
    if (!L.meadow) for (let v = 0; v < NS; v++) for (let u = 0; u < NS; u++) {
      const h = L.h[u + v * NS], pit = L.pit[u + v * NS];
      for (const ax of [0, 1]) {
        const du = ax ? 0 : 1, dv = ax, own = (ax ? v : u) > 0, h2 = own ? L.h[u - du + (v - dv) * NS] : BR.subH(sx0 + u - du, sz0 + v - dv, s); if (h2 === h) continue;
        const at = (ax ? v : u) * SUBM, a = (ax ? u : v) * SUBM, ra = BR.roomAt(Math.floor((sx0 + u) / SUB), Math.floor((sz0 + v) / SUB), s), rb = BR.roomAt(Math.floor((sx0 + u - du) / SUB), Math.floor((sz0 + v - dv) / SUB), s);
        if (h === VOID || h2 === VOID) { if (ra !== rb && (ra.theme !== Z.METRO || ra.rock || rb.rock) || ra.bare || rb.bare) continue; const r = ra; g.zone = r.theme; g.tall = r.last ? 2 : 1; g.span = [-r.k * RISE, 30]; if (r.well) S.stone(g, Z.WELL); else if (r.theme === Z.YELLOW) g.mat(T.PAINT, r.sill[1]); else if (r.theme === Z.MEADOW) S.stone(g, Z.MEADOW); else if (r.decks) { g.mat(T.PAINT, r.top[1]); g.tall = 2; } else g.mat(r.walls[0][1], r.walls[0][2]); g.wall(ax, at, h === VOID ? 1 : -1, r.decks ? r.lid - RISE : -SLAB, 0, a, a + SUBM); g.tall = 0; continue; }   // between two floors of a garage there is more than a slab
        if (ra.theme === Z.TERMINAL) continue; const here = h < h2, r = here ? ra : rb, dark = here ? pit : own ? L.pit[u - du + (v - dv) * NS] : BR.subPit(sx0 + u - du, sz0 + v - dv, s); g.zone = r.theme; g.tall = 0; g.span = [Math.min(h, h2), r.ceil];
        if (dark) g.mat(r.theme === Z.FLOOD ? r.basin[0] : T.PAINT, BLACK); else g.mat(r.basin[0], r.basin[1]); g.wall(ax, at, here ? 1 : -1, Math.min(h, h2), Math.max(h, h2), a, a + SUBM);
      }
      if (h === 0 && L.cv[(u >> 2) + (v >> 2) * N]) { const r = room(u >> 2, v >> 2); g.zone = r.theme; g.tall = 2; g.span = [-RISE, 30]; S.stone(g, r.theme, 0.8); g.flat(u * SUBM, v * SUBM, (u + 1) * SUBM, (v + 1) * SUBM, -SLAB, -1); g.tall = 0; }   // undersides of landings that stand in the open
    }
    yield;

    // Stone: stairs, steps, landings; and the causeways of the sea
    const T0 = L.sea ? (t => [(t.x + 0.5) * CELL - cx * CHUNK, (t.z + 0.5) * CELL - cz * CHUNK])(BR.trunks(L.bx, L.bz)) : null;
    for (const w of L.walks) if (!w.perch && !w.own) {
      const r = L.rooms[w.room]; g.zone = r.theme; g.tall = r.k > 0 || !r.last ? 1 : 0; g.span = [-r.k * RISE + Math.min(0, r.bed), 30];
      if (w.kind === 'well') { const low = r.ax ? w.x0 + w.x1 < (r.x0 + r.x1) * CELL - 2 * ox : w.z0 + w.z1 < (r.z0 + r.z1) * CELL - 2 * oz; S.flight(g, w, Z.WELL, [low ? 1 : -1]); }
      else if (w.kind === 'half') { S.stone(g, Z.WELL); g.block(w.x0, w.y1 - 0.3, w.z0, w.x1, w.y1, w.z1); }
      else if (w.kind === 'flight') { g.tall = 1; S.flight(g, w, r.theme, r.theme === Z.CAVE ? [] : [-1, 1]); }
      else if (w.kind === 'ramp') BR.garage.ramp(g, m, w, r);
      else if (w.kind === 'steps' || w.kind === 'dip') S.flight(g, w, r.theme, []);
      else if (w.kind === 'land') S.slab(g, Object.assign({}, w, { y1: w.y1 + 0.004, x0: w.x0 + 0.002, x1: w.x1 - 0.002, z0: w.z0 + 0.002, z1: w.z1 - 0.002 }), r.theme, Math.max(w.bed, -14));      // in a doorway it lies on the floor of the room behind: at one height with it the tiles came through the stone in torn patches; and its ends lay in the face of a wall
     
      else if (w.kind === 'way' || w.kind === 'sunk' || w.kind === 'cross') causeway(g, w, T0);
    }
    if (L.sea && L.sea.wall) { g.zone = Z.SEA; g.tall = 0; eyeWall(g, L.sea.wall, ox, oz); }
    for (const r of L.rooms) if (r.steps && r.k > 0) {      // landings of the grand stairs: a stone parapet on the two sides that hang in the open
      const q = r.steps, along = q.side < 2, F = BR.flightBox(r), near = q.side === 0 || q.side === 2, t = 0.16; g.zone = r.theme; g.tall = r.last ? 0 : 1; g.span = [-r.k * RISE, 30];
      for (const [b, end] of [[F.high, q.dir ? 0 : 1]].concat(r.last ? [] : [[F.low, q.dir ? 1 : 0]])) {
        const x0 = b.x0 * SUBM - ox, x1 = b.x1 * SUBM - ox, z0 = b.z0 * SUBM - oz, z1 = b.z1 * SUBM - oz, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; if (cx < 0 || cz < 0 || cx >= CHUNK || cz >= CHUNK) continue;
        if (along) { S.guard(g, near ? x1 - t : x0, z0, near ? x1 : x0 + t, z1, r.theme); S.guard(g, near ? x0 + 0.1 : x0 + t, end ? z1 - t : z0, near ? x1 - t : x1 - 0.1, end ? z1 : z0 + t, r.theme); }
        else { S.guard(g, x0, near ? z1 - t : z0, x1, near ? z1 : z0 + t, r.theme); S.guard(g, end ? x1 - t : x0, near ? z0 + 0.1 : z0 + t, end ? x1 : x0 + t, near ? z1 - t : z1 - 0.1, r.theme); }
      }
    }
    const star = BR.saturn(), ringed = star && star.s === s, number = (f, u, y, h) => { S.digit(g, s + 1, f, u, y, h); if (ringed) S.halo(g, f, u, y, h); };   // on Saturn's own floor the number wears a ring
    for (const w of L.wells) {
      const r = L.rooms[w.room], dir = w.flip ? -1 : 1; g.tall = 0; g.zone = Z.WELL; g.span = [0, 30]; g.mat(T.PAINT, [0.10, 0.09, 0.08]);
      const u0 = w.ax ? (w.flip ? w.z1 - 0.95 : w.z0 + 0.95) : w.flip ? w.x1 - 0.95 : w.x0 + 0.95;           // the floor's number beside the landing, on both side walls
      if (w.ax) { number(S.frame(w.x0 + HALF, u0, 1, 0), 0, 1.5, 0.95); number(S.frame(w.x1 - HALF, u0, -1, 0), 0, 1.5, 0.95); } else { number(S.frame(u0, w.z0 + HALF, 0, 1), 0, 1.5, 0.95); number(S.frame(u0, w.z1 - HALF, 0, -1), 0, 1.5, 0.95); }
      const gx = Math.floor(cx * N + w.x0 / CELL + 0.01), gz = Math.floor(cz * N + w.z0 / CELL + 0.01), door = w.ax ? BR.edgeN(gx, gz + (w.flip ? 2 : 0), s) : BR.edgeW(gx + (w.flip ? 2 : 0), gz, s);
      if (door === E.DOOR) {                               // and outside, next to a door that always has its sign lit
        const at = (w.ax ? (w.flip ? w.z1 : w.z0) : w.flip ? w.x1 : w.x0) - dir * HALF, c = (w.ax ? w.x0 : w.z0) + 1.8, f = S.frame(w.ax ? c : at, w.ax ? at : c, w.ax ? 0 : -dir, w.ax ? -dir : 0), o = BR.roomAt(Math.floor(cx * N + (f.x + f.nx) / CELL), Math.floor(cz * N + (f.z + f.nz) / CELL), s); g.zone = o.theme; S.TRIM.exit(g, { x: f.x, z: f.z, nx: f.nx, nz: f.nz, y: 2.42 }); g.mat(T.PAINT, [0.10, 0.09, 0.08]); number(f, 1.12, 1.45, 0.5);
      }
      { const out = [[w.ax ? w.x0 + 1.8 : w.flip ? w.x1 + 1 : w.x0 - 1, w.ax ? (w.flip ? w.z1 + 1 : w.z0 - 1) : w.z0 + 1.8]][0], o = BR.roomAt(Math.floor(cx * N + out[0] / CELL), Math.floor(cz * N + out[1] / CELL), s); if (o.theme === Z.MEADOW) {
        const h = HALF, x0 = w.x0 - h, x1 = w.x1 + h, z0 = w.z0 - h, z1 = w.z1 + h; g.zone = Z.MEADOW; g.tall = 0; g.span = [-9, 30]; S.stone(g, Z.MEADOW, 1.12);
        if (o.last) for (const [e, a, b] of [[0.16, 0.62, 0.40], [0.26, 0.40, 0.12]]) { const y = o.ceil; g.block(x0 - e, y - a, z0 - e, x1 + e, y - b, z0); g.block(x0 - e, y - a, z1, x1 + e, y - b, z1 + e); g.block(x0 - e, y - a, z0, x0, y - b, z1); g.block(x1, y - a, z0, x1 + e, y - b, z1); }
        // Round the other three sides, where the neighbourhood is: a foot of larger stones, a course of stone where the next storey begins, and in both long sides a narrow window beside the flight of stairs behind it
        const under = (dx, dz) => BR.roomAt(Math.floor(cx * N + ((x0 + x1) / 2 + dx) / CELL), Math.floor(cz * N + ((z0 + z1) / 2 + dz) / CELL), s).theme === Z.MEADOW, wide = (x1 - x0) / 2 + 1, deep = (z1 - z0) / 2 + 1, side = [under(-wide, 0), under(wide, 0), under(0, -deep), under(0, deep)], front = w.ax ? (w.flip ? 3 : 2) : w.flip ? 1 : 0;
        // Where the tower ends in the wall of another room, what goes round it ends inside that wall. The foot goes 0.39 m into the lawn, no deeper: 0.4 m under it the sky of the storey below begins, and it would look out of that
        const course = (e, a, b, gap) => { for (let d = 0; d < 4; d++) { if (!side[d] || (d === front && !gap)) continue; const t = d < 2 ? 0 : e, i = d < 2 ? 2 : 0, lo = (d < 2 ? z0 : x0) + (side[i] ? -t : 0.05), hi = (d < 2 ? z1 : x1) + (side[i + 1] ? t : -0.05), mid = d < 2 ? (z0 + z1) / 2 : (x0 + x1) / 2; for (const [p, q] of d === front ? [[lo, mid - gap], [mid + gap, hi]] : [[lo, hi]]) if (d < 2) g.block(d ? x1 : x0 - e, a, p, d ? x1 + e : x0, b, q); else g.block(p, a, d > 2 ? z1 : z0 - e, q, b, d > 2 ? z1 + e : z0); } };
        if (o.k === 0) { S.stone(g, Z.MEADOW, 0.86); course(0.11, -0.39, 0.46, 0.92); S.stone(g, Z.MEADOW, 1.04); course(0.055, 0.46, 0.54, 0.92); } else { S.stone(g, Z.MEADOW, 1.08); course(0.09, -0.06, 0.12, 0); course(0.05, -0.18, -0.06, 0); }
        for (const k of [0, 1]) { if (!side[w.ax ? k : 2 + k]) continue;
          const u = (w.ax ? (w.flip ? w.z1 - 4.05 : w.z0 + 4.05) : w.flip ? w.x1 - 4.05 : w.x0 + 4.05), n = k ? 1 : -1, y0 = k ? 0.90 : 2.55, y1 = y0 + 1.45, hw = 0.19, at = w.ax ? (k ? w.x1 : w.x0) : k ? w.z1 : w.z0;   // the lower flight runs along the low side, the upper one along the other
          for (const out of [1, -1]) { const f = w.ax ? S.frame(at + n * out * h, u, n * out, 0) : S.frame(u, at + n * out * h, 0, n * out); g.zone = out > 0 ? Z.MEADOW : Z.WELL; g.span = out > 0 ? [-9, 30] : [0, 30];
            if (out > 0) g.mat(T.PAINT, [0.17, 0.22, 0.27]); else g.mat(T.PAINT, [0.80, 0.93, 1.05], 1); g.quad(f.p(-hw, y0, 0.006), f.p(hw, y0, 0.006), f.p(hw, y1, 0.006), f.p(-hw, y1, 0.006), f.n, [[0, 0], [hw * 2, 0], [hw * 2, 1.45], [0, 1.45]], out > 0 ? [1.5, 1.2, 0.5, 0.6] : undefined);
            g.mat(T.PAINT, out > 0 ? [0.70, 0.71, 0.70] : [0.30, 0.29, 0.27]); for (let i = 1; i < 4; i++) S.bar(g, f, -hw, hw, y0 + i * 1.45 / 4 - 0.012, y0 + i * 1.45 / 4 + 0.012, 0, 0.028, 'lr'); S.bar(g, f, -0.012, 0.012, y0, y1, 0, 0.024, 'tb');
            S.stone(g, out > 0 ? Z.MEADOW : Z.WELL, 1.1); if (out < 0) { S.trim(g, f, [[-hw, y0], [hw, y0], [hw, y1], [-hw, y1]], 0.13, 0.045, true); continue; }   // inside a flat surround: what stands out further turns black there
            S.bar(g, f, -hw - 0.13, -hw, y0, y1, 0, 0.075, 'tb'); S.bar(g, f, hw, hw + 0.13, y0, y1, 0, 0.075, 'tb'); S.bar(g, f, -hw - 0.20, hw + 0.20, y1, y1 + 0.20, 0, 0.095); S.bar(g, f, -hw - 0.17, hw + 0.17, y0 - 0.11, y0, 0, 0.13); }
          g.zone = Z.MEADOW; g.span = [-9, 30]; }
        // On some towers ivy has come up from the lawn at one of the two corners away from the door, round both sides of it
        if (o.k === 0 && L.meadow && L.meadow.town) { const M = L.meadow, id = Math.round(M.p * 1e5) + Math.round(ox + x0) * 31 + Math.round(oz + z0), q = n => BR.hash01(n, id, 690), k = q(1) < 0.5 ? 0 : 1; if (q(0) < 0.6) for (const one of [k, 1 - k]) {
          const near = w.flip ? -1 : 1, cxn = w.ax ? (one ? x1 : x0) : w.flip ? x0 : x1, czn = w.ax ? (w.flip ? z0 : z1) : one ? z1 : z0, sg = one ? 1 : -1, faces = w.ax ? [[sg, 0, 0, -near], [0, near, -sg, 0]] : [[0, sg, -near, 0], [near, 0, 0, -sg]];   // out of the wall, along it away from the corner: the long side, the back
          if (faces.some(([nx, nz, tx, tz]) => BR.roomAt(Math.floor(cx * N + (cxn + nx * 0.5 + tx * 0.5) / CELL), Math.floor(cz * N + (czn + nz * 0.5 + tz * 0.5) / CELL), s).theme !== Z.MEADOW)) continue;   // behind that side of the corner is another room
          const grass = faces.map(([nx, nz, tx, tz]) => [0.5, 1.6].every(e => { const X = cxn + tx * e + nx * 0.5 + ox, Q = czn + tz * e + nz * 0.5 + oz; return X > 0 && Q > 0 && X < SIDE && Q < SIDE && !BR.streets.paved(M, X, Q); })); if (!grass[0] && !grass[1]) continue;
          const high = 2.6 + 1.5 * q(2); faces.forEach(([nx, nz, tx, tz], i) => { const f = S.frame(cxn, czn, nx, nz); BR.streets.ivy(g, f, f.ux * tx + f.uz * tz > 0 ? 1 : -1, !grass[i] ? 0.55 + 0.3 * q(5) : i ? 1.7 + 1.5 * q(3) : 1.6 + 0.7 * q(4), high, id + i * 977, 0.11); }); break;
        } }
        S.stone(g, Z.MEADOW, 1.12);
        if (o.k > 0) for (const k of [-1.25, 1.25]) for (const [l, a, b] of [[2.2, 0.40, 0.72], [1.4, 0.72, 1.06], [0.7, 1.06, 1.42]]) { const t = 0.17, c = (w.ax ? w.x0 : w.z0) + 1.8 + k, q = w.ax ? (w.flip ? z1 : z0) : w.flip ? x1 : x0, u = w.flip ? q : q - l, v = w.flip ? q + l : q; if (w.ax) g.block(c - t, -b, u, c + t, -a, v); else g.block(u, -b, c - t, v, -a, c + t); }
      } }
      if (w.last) { const c = w.flip ? (w.ax ? w.z1 : w.x1) - 1.8 : (w.ax ? w.z0 : w.x0) + 1.8, e = w.ax ? w.x0 : w.z0; g.zone = Z.WELL; const hi = w.flip ? 0 : 1; S.parapet(g, w.ax ? 1 : 0, c, e + HALF, e + 1.8, { walls: [[T.BLOCK, BR.STONE[Z.WELL]]], theme: Z.WELL }, [!hi, !!hi], [false, false]); }   // where no further flight goes up
    }
    g.tall = 0;

    // Columns
    for (const p of L.pillars) {
      const r = L.rooms[p.room], u = Math.round(p.x / SUBM), v = Math.round(p.z / SUBM), H = (a, b) => BR.subH(sx0 + a, sz0 + b, s), fl = r.k > 0 ? 0 : Math.min(H(u, v), H(u - 1, v), H(u, v - 1), H(u - 1, v - 1)), low = r.k > 0 ? (r.decks ? r.lid - RISE : 0) : Math.min(fl === VOID ? 0 : fl, r.sea) - 0.03, a = p.s; extent(g, r, fl === VOID ? 0 : fl, r.last || r.decks ? r.ceil : HIGH);
      if (p.kind === 'mushroom') { mushroom(g, p, r, low); continue; }
      if (p.round) {
        const mos = p.kind === 'mosaic', w = Math.round(TAU * a / 0.16) * 0.16, wet = low < r.sea && r.k === 0; if (wet) { g.mat(r.under[0], r.under[1]); g.lathe(p.x, p.z, [[a, low], [a, r.sea]], 26, { wrap: w }); } if (mos) g.mat(T.MOSAIC, [0.74, 0.98, 1.02]); else g.mat(T.PAINT, r.theme === Z.WHITE ? [0.89, 0.90, 0.92] : r.theme === Z.METRO ? [0.60, 0.585, 0.55] : r.theme === Z.BUREAU ? r.walls[r.walls.length - 1][2] : r.walls[0][2]); g.lathe(p.x, p.z, [[a, wet ? r.sea : low], [a, r.ceil]], 26, { wrap: w });
        if (!mos && r.last && r.theme !== Z.BUREAU) { g.lathe(p.x, p.z, [[a + 0.02, r.ceil - 0.42], [a + 0.05, r.ceil - 0.38], [a + 0.05, r.ceil - 0.3], [a + 0.16, r.ceil - 0.14], [a + 0.18, r.ceil]], 26, { smooth: true }); } continue;
      }
      const X_ = L.gx + Math.round(p.x / CELL), Z_ = L.gz + Math.round(p.z / CELL), q = r.theme === Z.BUREAU && (r.style === 3 || r.k > 0 && [0, 1, 2, 3].every(i => BR.voidAt(X_ - (i & 1), Z_ - (i >> 1), s) === 1)) ? Object.assign({}, r, { walls: r.walls.slice(-1) }) : r;   // no dark foot half-way up, where no floor is
      for (const [ax, sg, d] of [[0, 1, 0], [0, -1, 1], [1, 1, 2], [1, -1, 3]]) {
        const at = (ax ? p.z : p.x) + sg * a, c = ax ? p.x : p.z, top = p.face === (d ^ 1) ? -0.25 : r.ceil; finish(g, q, ax, at, sg, low, top, c - a, c + a); if (fl === 0 && r.k === 0) skirting(g, r, ax, at, sg, 0, c - a - 0.022, c + a + 0.022);
        if (top < 0) { g.mat(r.walls[0][1], r.walls[0][2]); g.put(BR.sculpt('face'), ax ? c : at, -0.25, ax ? at : c, ax ? (sg > 0 ? 0 : Math.PI) : sg > 0 ? Math.PI / 2 : -Math.PI / 2, 1); }
      }
      if (p.kind === 'pier' && r.last) { g.mat(T.PAINT, [0.70, 0.70, 0.77]); const y = r.ceil - 1.47; g.block(p.x - a - 0.08, y, p.z - a - 0.08, p.x + a + 0.08, y + 0.1, p.z + a + 0.08); }
      if (r.theme === Z.NIGHT) night(g, p, r, ox, oz);
    }
    // The same steps run along the tops of all walls of a night pool. The four edges of a cell, and whether a wall there reaches the corner at its low or its high end
    const shut = (t, hi) => !(t === E.OPEN || t === E.RAIL || t === E.BEAM || t === (hi ? E.HALF_A : E.HALF_B)), sides = (gx, gz) => [BR.edgeW(gx, gz, s), BR.edgeW(gx + 1, gz, s), BR.edgeN(gx, gz, s), BR.edgeN(gx, gz + 1, s)];
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const r = room(x, z), violet = r.theme === Z.VIOLET; if (violet ? r.k > 0 : r.theme !== Z.NIGHT || !r.last || L.cel[x + z * N] === HIGH) continue; const gx = cx * N + x, gz = cz * N + z, t = sides(gx, gz), X = x * CELL, Q = z * CELL, y = r.ceil; g.zone = r.theme; g.tall = 0; g.span = [r.k > 0 ? 0 : r.bed, y]; if (violet) g.mat(T.PAINT, COURSE); else g.mat(T.PAINT, STEPS);
      for (let d = 0; d < 4; d++) {
        if (!shut(t[d], false) && !shut(t[d], true)) continue; const low = d < 2 ? 2 : 0, on = d < 2 ? [sides(gx, gz - 1)[d], sides(gx, gz + 1)[d]] : [sides(gx - 1, gz)[d], sides(gx + 1, gz)[d]], far = d & 1;   // far: is it the high side of the cell
        const at = d < 2 ? X : Q, o = d < 2 ? Q : X, face = far ? at + CELL - HALF : at + HALF, sg = far ? -1 : 1, piece = (a, b, q0, q1, y0) => { const [u, v] = [Math.min(face + sg * q0, face + sg * q1), Math.max(face + sg * q0, face + sg * q1)]; if (d < 2) g.block(u, y0, a, v, y0 + (violet ? 0.05 : 0.12), b, violet ? '' : 't'); else g.block(a, y0, u, b, y0 + (violet ? 0.05 : 0.12), v, violet ? '' : 't'); };
        const end = hi => { if (!shut(t[d], hi)) return [CELL / 2, 1]; if (shut(t[low + (hi ? 1 : 0)], far)) return [hi ? CELL - HALF : HALF, 0]; return shut(on[hi ? 1 : 0], !hi) ? [hi ? CELL : 0, 0] : [hi ? CELL + HALF : -HALF, 1]; }, [a, ea] = end(false), [b, eb] = end(true);   // into a corner of the room, on into the next cell, or round the end of the wall
        if (violet) {                                      // left out where an arch or a wide opening reaches higher
          const gap = t[d] !== E.WALL && t[d] !== E.HALF_A && t[d] !== E.HALF_B && outline(t[d], r.ceil, 0).slice(-1)[0][0] > 2.2 ? GAP[t[d]] : null, e = 0.05, q = 2.225; if (gap) { piece(o + a, o + gap[0] - 0.02, 0, e, q); piece(o + gap[1] + 0.02, o + b, 0, e, q); } else piece(o + a, o + b, 0, e, q);
          if (ea) piece(o + a - e, o + a, -2 * HALF, e, q); if (eb) piece(o + b, o + b + e, -2 * HALF, e, q); continue;
        }
        for (const [e, h] of LEDGE) { piece(o + a, o + b, 0, e, y - h); if (ea) piece(o + a - e, o + a, -2 * HALF, e, y - h); if (eb) piece(o + b, o + b + e, -2 * HALF, e, y - h); }
      }
    }
    yield;

    // Lamps, windows, doors, mouldings
    for (const l of L.lamps) { const r = L.rooms[l.room]; g.zone = r.theme; g.span = [-9, 30]; S.LAMP[l.kind](g, l, BR.PLACES[r.theme], l.flick ? 1 : 0); }
    for (const t of L.trims) { const r = t.room === undefined ? room(clamp(Math.floor(t.x / CELL), 0, N - 1), clamp(Math.floor(t.z / CELL), 0, N - 1)) : L.rooms[t.room]; g.zone = r.theme; g.tall = 0; g.span = [Math.min(0, r.bed), r.ceil]; S.TRIM[t.kind](g, t, r, m);
      if (t.kind === 'sunlit') { const f = S.frame(t.x, t.z, t.nx, t.nz); mark(m, 'patch', f.p(-1.55 * t.s, 0.62, 0.012), f.v(2.5 * t.s, -1.15, 0), f.v(0, 2.35, 0), f.n, [0.72, 1.02, 1.30], 2.0); continue; }
      if (t.kind === 'panels' && t.sun) { const f = S.frame(t.x, t.z, t.nx, t.nz), a = f.p(-1.25, 0.25, 0.085); mark(m, 'arch', a, f.v(2.5, 0.42, 0), f.v(0, 2.75, 0), f.n, [1.22, 1.12, 0.86], 3.0); }
      if (t.kind === 'bay' && t.red) blot(m, t.x + t.nx * 0.5, r.bed, t.z + t.nz * 0.5, 2, 1, 0.8); }
    for (const q of L.inks) {
      const tint = q.tint || [0.025, 0.025, 0.025], gain = q.gain || 0; if (q.flat) { const y = q.y + 0.006; if (q.turn) mark(m, q.id, [q.x - q.w / 2, y, q.z + q.h / 2], [q.w, 0, 0], [0, 0, -q.h], [0, 1, 0], tint, gain); else mark(m, q.id, [q.x - q.h / 2, y, q.z - q.w / 2], [0, 0, q.w], [q.h, 0, 0], [0, 1, 0], tint, gain); continue; }
      const f = S.frame(q.x, q.z, q.nx, q.nz); mark(m, q.id, f.p(-q.w / 2, q.y - q.h / 2, 0), f.v(q.w, 0, 0), [0, q.h, 0], f.n, tint, gain);
    }

    // Things
    for (const p of L.props) {
      const r = p.room === undefined ? room(clamp(Math.floor(p.x / CELL), 0, N - 1), clamp(Math.floor(p.z / CELL), 0, N - 1)) : L.rooms[p.room]; g.zone = r.theme;
      if (p.kind === 'ball') toys.push({ kind: 'ball', x: p.x, y: p.y, z: p.z, c: p.c, r: p.r, afloat: !!p.afloat, tub: !!p.tub, s: p.s || 0, sea: r.sea, zone: r.theme });
      else if (p.kind === 'wheel') toys.push({ kind: 'wheel', x: p.x, y: p.y, z: p.z, ringed: p.ringed });
      else if (p.kind === 'bulge') { extent(g, r, r.bed, r.ceil); S.bulge(g, p, r); }
      else { extent(g, r, p.y, L.cel[clamp(Math.floor(p.x / CELL), 0, N - 1) + clamp(Math.floor(p.z / CELL), 0, N - 1) * N]); g.mat(p.kind === 'head' ? T.MARBLE : T.PLUSH, W1); g.put(BR.sculpt(p.kind), p.x, p.y, p.z, p.r, p.k);
        if (p.kind === 'head') {                           // it stands on a plinth from the bottom of the sea: whoever dives looks up at that and not into an open neck
          const q = p.k, x = p.x - 0.95 * q * Math.sin(p.r), z = p.z - 0.95 * q * Math.cos(p.r), h = BR.subH(sx0 + Math.floor(x / SUBM), sz0 + Math.floor(z / SUBM), s), b = h === VOID ? -24 : h, y = p.y - 3.46 * q; S.stone(g, r.theme); g.lathe(x, z, [[2.5 * q, b - 0.05], [2.5 * q, b + 0.7], [2.2 * q, b + 0.9], [2.0 * q, b + 1.0], [2.0 * q, y - 0.55], [2.1 * q, y - 0.45], [2.3 * q, y - 0.3], [2.3 * q, y], [0.02, y]], 40);
        }
        if (p.kind === 'bear') blot(m, p.x, 0, p.z, 1.5, 1.5, 0.28); }
    }
    if (L.meadow && L.meadow.town) { m.zone = Z.MEADOW; BR.streets.build(g, m, L.meadow, ox, oz, toys, home, deep); m.zone = 0; }
    if (K.garage) BR.garage.build(g, m, L, ox, oz, toys); if (K.left) BR.left.build(g, m, K, ox, oz);
    if (K.metro) BR.metro.build(g, m, L, ox, oz, toys); if (K.terminal) BR.terminal.build(g, m, L, ox, oz, toys, street, words); if (K.gates) { BR.metro.gates(g, m, L, ox, oz, toys); BR.portals.build(g, m, L, ox, oz, toys); }
    if (K.bureau) BR.bureau.build(g, m, L, ox, oz, toys); else if (K.totems) BR.bureau.lonely(g, m, L, ox, oz);
    if (L.meadow && L.meadow.lone) for (const p of L.meadow.lone) if (p.x >= ox && p.z >= oz && p.x < ox + CHUNK && p.z < oz + CHUNK) { m.zone = Z.MEADOW; for (const [x, z, w] of p.feet) blot(m, x - ox, p.y + 0.01, z - oz, w, w, 0.35); m.zone = 0; g.zone = Z.MEADOW; g.tall = 0; g.span = [-9, 30]; S.lone(g, Object.assign({}, p, { x: p.x - ox, z: p.z - oz })); if (p.kind === 'swings') for (const i of [0, 1]) if (i !== p.over) { const a = i ? 0.85 : -0.85; toys.push({ kind: 'swing', look: 'belt', x: p.x - ox + a * Math.cos(p.turn), y: p.y + 2.25, z: p.z - oz + a * Math.sin(p.turn), turn: -p.turn, len: 1.75, tilt: p.hang[i], nudge: i === (p.over ? 0 : 1) ? 0.42 : 0 }); } }
    if (L.meadow && L.meadow.tower) { const M = Object.assign({}, L.meadow), t = Object.assign({}, M.tower); t.x -= ox; t.z -= oz; M.tower = t; if (t.x >= 0 && t.z >= 0 && t.x < CHUNK && t.z < CHUNK) { g.zone = Z.MEADOW; g.tall = 0; g.span = [-9, 30]; S.tower(g, M); for (const w of K.walks) if (w.kind === 'steps' && w.stone) S.flight(g, { x0: w.x0 - ox, x1: w.x1 - ox, z0: w.z0 - oz, z1: w.z1 - oz, y0: w.y0, y1: w.y1, dir: w.dir, solid: true, bed: w.bed }, Z.MEADOW, []); } }

    // The machine that plays music, if this chunk has one
    const src = BR.sourceIn && BR.sourceIn(cx, cz, s);
    if (src) { const lx = src.x - cx * CHUNK, lz = src.z - cz * CHUNK; g.zone = L.rooms[L.cell[Math.floor(clamp(lx + (src.nx || 0) * 0.3, 0, CHUNK - 0.01) / CELL) + Math.floor(clamp(lz + (src.nz || 0) * 0.3, 0, CHUNK - 0.01) / CELL) * N]].theme; g.tall = 0; g.span = [0, 30]; if (src.prop === 'speaker') S.PLAY.speaker(g, lx, src.y, lz, src.nx, src.nz); else { S.PLAY[src.prop](g, lx, src.fl, lz, src.r); blot(m, lx, src.fl, lz, 1.2, 1.1, 0.35); if (src.prop === 'radio') { const c = Math.cos(src.r), q = Math.sin(src.r); for (const a of [-0.285, 0.285]) for (const d of [-0.192, 0.192]) blot(m, lx + c * a + q * d, src.fl + 0.001, lz - q * a + c * d, 0.11, 0.11, 0.35); } } }
    yield;

    // What the water, the skylight and the sun patches need to know about every 0.9 m of floor:
    // height of the ground (a pit is down as bottomless, however deep it can really be), level of the water (-99: none; in a neighbourhood -130, less 32 in the open, less up to 24 for the light of the street lamps), distance to the skylight's edge, kind of place
    const bed = new Uint16Array(NS * NS * 4), posts = []; let water = false;
    if (L.meadow && L.meadow.town) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { if ((i < 0 && ox > 0) || (i > 0 && ox === 0) || (j < 0 && oz > 0) || (j > 0 && oz === 0) || !BR.town(K.bx + i, K.bz + j, s)) continue; const M = i || j ? BR.blockAt(K.bx + i, K.bz + j, s).meadow : L.meadow; if (M && M.posts) for (const p of M.posts) posts.push([i * BR.SIDE + p.x + p.nx * 1.38, j * BR.SIDE + p.z + p.nz * 1.38]); }
    for (let v = 0; v < NS; v++) for (let u = 0; u < NS; u++) {
      const r = room(u >> 2, v >> 2), h = L.h[u + v * NS], i = (u + v * NS) * 4, wet = r.k === 0 && h !== VOID && h < r.sea - 0.01; if (wet) water = true;
      bed[i] = BR.half(h === VOID ? -20 : L.pit[u + v * NS] && r.theme === Z.FLOOD ? -11 : h === 0 && r.theme === Z.MEADOW ? BR.hill(L.meadow, ox + (u + 0.5) * SUBM, oz + (v + 0.5) * SUBM) : h); { const o = r.theme === Z.MEADOW && L.meadow && L.meadow.town && h !== VOID ? BR.streets.sheltered(L.meadow, ox + (u + 0.5) * SUBM, oz + (v + 0.5) * SUBM, posts) : null; bed[i + 1] = BR.half(wet ? r.sea : o ? -130 - 32 * o[0] - 24 * o[1] : -99); } { const wx = ox + (u + 0.5) * SUBM, wz = oz + (v + 0.5) * SUBM; bed[i + 2] = BR.half(r.theme === Z.MEADOW ? !L.meadow ? 1 : 1 - 0.80 * shaded(L.meadow, wx, BR.hill(L.meadow, wx, wz) + 0.1, wz) : r.sky ? BR.skyGap(r, wx, wz) : 9); } bed[i + 3] = BR.half(r.theme === Z.MEADOW && (!L.meadow || L.meadow.town && BR.streets.paved(L.meadow, ox + (u + 0.5) * SUBM, oz + (v + 0.5) * SUBM)) ? Z.WELL : r.theme);
    }
    // And by cell, for what shiny things reflect: the lamp overhead (strength, half its size, round or flickering) and how high it hangs
    const cells = new Uint8Array(N * N * 4), SHOWS = { panel: 0, tube: 0, tray: 0, spot: 100, disc: 100, dome: 100, pendant: 100, saturn: 100 };
    for (let i = 0; i < N * N; i++) cells[i * 4 + 2] = L.cel[i] === HIGH ? 0 : Math.min(255, L.cel[i] * 40);
    for (const l of L.lamps) if (l.on && l.kind in SHOWS) { const i = (clamp(Math.floor(l.x / CELL), 0, N - 1) + clamp(Math.floor(l.z / CELL), 0, N - 1) * N) * 4; cells[i] = Math.min(255, l.i * 100); cells[i + 1] = (l.show || l.hw) * 100; cells[i + 3] = l.flick ? 200 : SHOWS[l.kind]; }
    // The cells of a stairwell say which way it runs instead, so that the shader can light it from its own two lamps
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const r = room(x, z); if (!r.well) continue; const back = (r.ax ? L.oz + z - r.z0 : L.ox + x - r.x0) === (r.flip ? 0 : 1); cells[(x + z * N) * 4 + 3] = 101 + (r.ax ? 1 : 0) + (r.flip ? 2 : 0) + (back ? 4 : 0) + (r.last ? 8 : 0);
    }
    return { mesh: g.done(), home: home.v ? home.done() : null, deep: deep.v ? deep.done() : null, street: street.v ? street.done() : null, words: words.v ? words.done() : null, marks: m.v ? m.done() : null, pits: q_.v ? q_.done() : null, toys, bed, cells, water };
  };
}, true);
