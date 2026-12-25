/* How things are shaped: stone stairs and parapets, windows, doors, mouldings, lamps, the playground, the machines that
   play music. Every function adds polygons to a Geo. Whatever people climb on is stone. */
'use strict';
BR.module(function (BR) {
  const { CELL, HALF, RISE, SLAB, T, Z, Rng, clamp, lerp, smooth } = BR, W1 = [1, 1, 1], TAU = 6.283185307;
  const CHROME = [0.86, 0.90, 0.93], BRASS = [1.0, 0.80, 0.42], S = BR.shapes = {};

  // Signs on the painted sheet, in eighths of it, y down: [x, y, w, h]
  const sign = (x, y, w, h) => [x / 8, (y + h) / 8, (x + w) / 8, y / 8];
  S.SIGN = { exit: sign(0, 0, 4, 2), dial: sign(4, 0, 4, 2), pool: sign(0, 2, 8, 2), dive: sign(0, 4, 2, 2), rules: sign(2, 4, 2, 2), poster: sign(4, 4, 4, 2), baths: sign(4, 6, 4, 2), clock: sign(0, 6, 2, 2), pane: sign(2, 6, 2, 2) };
  const SIGN = S.SIGN;

  // ---- drawing on a wall: u to the right, y up, o out of the wall ------------------------------
  const frame = S.frame = (x, z, nx, nz) => { const ux = nz, uz = -nx; return { x, z, nx, nz, ux, uz, n: [nx, 0, nz], p: (u, y, o) => [x + ux * u + nx * (o || 0), y, z + uz * u + nz * (o || 0)], v: (u, y, o) => [ux * u + nx * (o || 0), y, uz * u + nz * (o || 0)] }; };
  const rect = S.rect = (g, f, u0, y0, u1, y1, o, q) => g.quad(f.p(u0, y0, o), f.p(u1, y0, o), f.p(u1, y1, o), f.p(u0, y1, o), f.n, q ? [[q[0], q[1]], [q[2], q[1]], [q[2], q[3]], [q[0], q[3]]] : [[u0, y0], [u1, y0], [u1, y1], [u0, y1]]);
  // The normals of a worked edge: turned by t out of the plane, along (u, y) in the plane of the wall
  const turned = (f, u, y, t) => { const v = f.v(u * t, y * t, 0), n = [f.nx + v[0], v[1], f.nz + v[2]], l = Math.hypot(...n); return n.map(q => q / l); };
  // A block standing out of the wall between two depths
  const bar = S.bar = (g, f, u0, u1, y0, y1, o0, o1, skip) => {
    const no = skip || '', t = clamp(0.028 / (u1 - u0), 0.05, 0.60), nl = turned(f, -1, 0, t), nr = turned(f, 1, 0, t); g.quad(f.p(u0, y0, o1), f.p(u1, y0, o1), f.p(u1, y1, o1), f.p(u0, y1, o1), [nl, nr, nr, nl], [[u0, y0], [u1, y0], [u1, y1], [u0, y1]]);
    const side = (u, k) => g.quad(f.p(u, y0, o0), f.p(u, y0, o1), f.p(u, y1, o1), f.p(u, y1, o0), (n => [f.v(k, 0, 0), n, n, f.v(k, 0, 0)])(turned(f, k, 0, 1.3)), [[o0, y0], [o1, y0], [o1, y1], [o0, y1]], [0.56, 0.97, 0.97, 0.56]), lid = (y, k) => g.quad(f.p(u0, y, o0), f.p(u1, y, o0), f.p(u1, y, o1), f.p(u0, y, o1), [0, k, 0], [[u0, o0], [u1, o0], [u1, o1], [u0, o1]], k > 0 ? [0.5, 0.5, 1, 1] : [0.32, 0.32, 0.62, 0.62]);
    if (!no.includes('l')) side(u0, -1); if (!no.includes('r')) side(u1, 1); if (!no.includes('t')) lid(y1, 1); if (!no.includes('b')) lid(y0, -1);
  };
  // Outline of a round-headed opening, from one foot over the top to the other. rise: height of the curved part
  const arch = S.arch = (w, y0, y1, rise, seg) => {
    const h = w / 2, q = Math.min(rise, h), R = (h * h + q * q) / (2 * q), a = Math.asin(clamp(h / R, -1, 1)), out = [[-h, y0]]; for (let i = 0; i <= seg; i++) { const t = -a + 2 * a * i / seg; out.push([Math.sin(t) * R, y1 - R + Math.cos(t) * R]); } out.push([h, y0]); return out;
  };
  const fan = S.fan = (g, f, pts, o) => { const c = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length]; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; g.quad(f.p(c[0], c[1], o), f.p(a[0], a[1], o), f.p(m[0], m[1], o), f.p(b[0], b[1], o), f.n, [c, a, m, b]); } };
  // A flat moulding of width w that follows a line on the wall and stands out by d
  const trim = S.trim = (g, f, pts, w, d, closed, back) => {
    const m = pts.length, o0 = back || 0, N = pts.map((p, i) => {
      const a = pts[closed ? (i - 1 + m) % m : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % m : Math.min(m - 1, i + 1)], u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]], l = Math.hypot(...u) || 1, k = Math.hypot(...v) || 1, e = Math.hypot(...u) ? [u[0] / l, u[1] / l] : [v[0] / k, v[1] / k], h = Math.hypot(...v) ? [v[0] / k, v[1] / k] : e;
      const n = [-(e[1] + h[1]), e[0] + h[0]], q = Math.hypot(...n) || 1, c = Math.max(0.35, (-e[1] * n[0] + e[0] * n[1]) / q); return [n[0] / q / c, n[1] / q / c];
    });
    for (let i = 0; i < (closed ? m : m - 1); i++) {
      const j = (i + 1) % m, a = pts[i], b = pts[j], A = [a[0] - N[i][0] * w / 2, a[1] - N[i][1] * w / 2], B = [b[0] - N[j][0] * w / 2, b[1] - N[j][1] * w / 2], C = [b[0] + N[j][0] * w / 2, b[1] + N[j][1] * w / 2], D = [a[0] + N[i][0] * w / 2, a[1] + N[i][1] * w / 2], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l], t = clamp(0.028 / w, 0.08, 0.60), lo = turned(f, -n[0], -n[1], t), hi = turned(f, n[0], n[1], t);
      g.quad(f.p(A[0], A[1], d), f.p(B[0], B[1], d), f.p(C[0], C[1], d), f.p(D[0], D[1], d), [lo, lo, hi, hi], [A, B, C, D]);
      for (const [P, Q, k] of [[A, B, -1], [D, C, 1]]) g.quad(f.p(P[0], P[1], o0), f.p(Q[0], Q[1], o0), f.p(Q[0], Q[1], d), f.p(P[0], P[1], d), ((v, q) => [v, v, q, q])(f.v(n[0] * k, n[1] * k, 0), turned(f, n[0] * k, n[1] * k, 1.3)), [[0, 0], [l, 0], [l, d], [0, d]], [0.52, 0.52, 0.96, 0.96]);
    }
  };
  // A cornice: a profile [[out, y], ...], from the bottom up, drawn along the wall
  const cornice = S.cornice = (g, f, u0, u1, prof) => { for (let i = 0; i + 1 < prof.length; i++) { const [a, y] = prof[i], [b, h] = prof[i + 1], l = Math.hypot(b - a, h - y) || 1; g.quad(f.p(u0, y, a), f.p(u1, y, a), f.p(u1, h, b), f.p(u0, h, b), f.v(0, -(b - a) / l, (h - y) / l), [[u0, y], [u1, y], [u1, h], [u0, h]]); } };
  const crown = (y, d, h) => [[0, y - h], [d * 0.3, y - h], [d * 0.3, y - h * 0.72], [d * 0.62, y - h * 0.4], [d, y - h * 0.28], [d, y]];

  // ---- stone -----------------------------------------------------------------------------------
  const stone = S.stone = (g, theme, k) => g.mat(T.BLOCK, (BR.STONE[theme] || W1).map(v => v * (k || 1)));
  // A flight of stone steps along a walk w (see layout.js). Each tread is a slab that sticks out a little over the riser.
  // rails: sides with a parapet, -1 and 1; a solid flight goes down to w.bed, any other has a sloping underside.
  // w.wood: of wood in this colour instead, as in the houses
  S.flight = function (g, w, theme, rails) {
    const along = w.dir < 2, neg = w.dir & 1, a0 = along ? w.x0 : w.z0, a1 = along ? w.x1 : w.z1, c0 = along ? w.z0 : w.x0, c1 = along ? w.z1 : w.x1, H = w.y1 - w.y0, n = Math.max(1, Math.round(H / 0.172)), rise = H / n, L = a1 - a0, tr = L / n, up = neg ? -1 : 1, ax = along ? 0 : 1;
    const A = u => (neg ? a1 - u : a0 + u), P = (u, y, c) => (along ? [A(u), y, c] : [c, y, A(u)]), D = (u, y, c) => (along ? [u * up, y, c] : [c, y, u * up]), slope = H / L, k = Math.hypot(1, slope), line = u => w.y0 + slope * u, under = w.t || 0.4, low = w.solid ? Math.max(w.bed === undefined ? w.y0 : w.bed, w.y0 - 14) : null, nose = 0.03, th = 0.055, stuff = k => (w.wood ? g.mat(T.WOOD, w.wood.map(v => v * (k || 1))) : stone(g, theme, k));
    stuff();
    for (let i = 0; i < n; i++) {
      const y = w.y0 + (i + 1) * rise, u0 = i * tr, u1 = u0 + tr, v = i * 0.45 + 0.05, e = 0.004;
      g.quad(P(u0 - nose, y, c0), P(u1, y, c0), P(u1, y, c1), P(u0 - nose, y, c1), [0, 1, 0], [[c0, v], [c0, v + tr], [c1, v + tr], [c1, v]], w.wood ? [1, 0.52, 0.52, 1] : [1, 0.74, 0.74, 1]);
      g.quad(P(u0 - nose, y - th, c0), P(u0 - nose, y - th, c1), P(u0 - nose, y, c1), P(u0 - nose, y, c0), D(-1, 0, 0), [[c0, v], [c1, v], [c1, v + th], [c0, v + th]], [0.86, 0.86, 1.0, 1.0]);
      g.quad(P(u0, y - rise, c0), P(u0, y - rise, c1), P(u0, y - th, c1), P(u0, y - th, c0), D(-1, 0, 0), [[c0, v + 0.1], [c1, v + 0.1], [c1, v + 0.1 + rise], [c0, v + 0.1 + rise]], [0.78, 0.78, 0.52, 0.52]);
      g.fine = true; g.quad(P(u0 - nose, y - th, c0), P(u0, y - th, c0), P(u0, y - th, c1), P(u0 - nose, y - th, c1), [0, -1, 0], [[c0, v], [c0, v + nose], [c1, v + nose], [c1, v]], [0.6, 0.5, 0.5, 0.6]); g.fine = false;
      for (const [c, sg] of [[c0, -1], [c1, 1]]) {
        if (rails.includes(sg)) continue; const a = w.solid ? low : line(u0) - under, b = w.solid ? low : line(u1) - under;
        g.quad(P(u0, a, c), P(u1, b, c), P(u1, y, c), P(u0, y, c), D(0, 0, sg), [[A(u0), a], [A(u1), b], [A(u1), y], [A(u0), y]]);
        g.quad(P(u0 - nose, y - th, c), P(u0, y - th, c), P(u0, y, c), P(u0 - nose, y, c), D(0, 0, sg), [[0, v], [nose, v], [nose, v + th], [0, v + th]]);
      }
    }
    { const yb = w.solid ? low : w.y1 - under; g.quad(P(L, yb, c0), P(L, yb, c1), P(L, w.y1, c1), P(L, w.y1, c0), D(1, 0, 0), [[c0, yb], [c1, yb], [c1, w.y1], [c0, w.y1]]); const y0 = w.solid ? low : w.y0 - under; if (w.y0 - y0 > 0.01) g.quad(P(0, y0, c0), P(0, y0, c1), P(0, w.y0, c1), P(0, w.y0, c0), D(-1, 0, 0), [[c0, y0], [c1, y0], [c1, w.y0], [c0, w.y0]]); }
    if (!w.solid) { stuff(0.92); g.quad(P(0, w.y0 - under, c0), P(L, w.y1 - under, c0), P(L, w.y1 - under, c1), P(0, w.y0 - under, c1), D(slope / k, -1 / k, 0), [[0, c0], [L * k, c0], [L * k, c1], [0, c1]]); stuff(); }
    const wide = 0.16, over = 0.98;
    for (const sg of rails) {                              // parapets of the same stone, with a coping
      const c = sg < 0 ? c0 : c1, d = c - sg * wide, m = (c + d) / 2, q = 0.135, cap = 0.075, bot = u => (w.solid ? low : line(u) - under);
      g.quad(P(0, bot(0), c), P(L, bot(L), c), P(L, line(L) + over, c), P(0, line(0) + over, c), D(0, 0, sg), [[A(0), bot(0)], [A(L), bot(L)], [A(L), line(L) + over], [A(0), line(0) + over]]);
      g.quad(P(0, line(0), d), P(L, line(L), d), P(L, line(L) + over, d), P(0, line(0) + over, d), D(0, 0, -sg), [[A(0), line(0)], [A(L), line(L)], [A(L), line(L) + over], [A(0), line(0) + over]], [0.8, 0.8, 1, 1]);
      const T0 = (u, y, e) => P(u, line(u) + over + y, m + e * q), nt = D(-slope / k, 1 / k, 0);
      g.quad(T0(0, cap, -1), T0(L, cap, -1), T0(L, cap, 1), T0(0, cap, 1), nt, [[0, 0.02], [L * k, 0.02], [L * k, 0.29], [0, 0.29]]);
      for (const e of [-1, 1]) { g.quad(T0(0, 0, e), T0(L, 0, e), T0(L, cap, e), T0(0, cap, e), D(0, 0, e), [[0, 0.02], [L * k, 0.02], [L * k, 0.1], [0, 0.1]]); g.quad(T0(0, 0, e), T0(L, 0, e), T0(L, 0, 0), T0(0, 0, 0), D(slope / k, -1 / k, 0), [[0, 0], [L, 0], [L, 0.1], [0, 0.1]], [0.6, 0.6, 0.6, 0.6]); }
      for (const [u, n] of [[0, -1], [L, 1]]) { const y0 = bot(u), y1 = line(u) + over; g.quad(P(u, y0, c), P(u, y0, d), P(u, y1, d), P(u, y1, c), D(n, 0, 0), [[c, y0], [d, y0], [d, y1], [c, y1]]); g.quad(P(u, y1, m - q), P(u, y1, m + q), P(u, y1 + cap, m + q), P(u, y1 + cap, m - q), D(n, 0, 0), [[m - q, 0.02], [m + q, 0.02], [m + q, 0.1], [m - q, 0.1]]); }
      if (rails.length > 1 || w.newel) for (const u of [0, L]) { const p = P(u, 0, m), y = line(u), b = !w.solid ? y - under : u ? y - 0.5 : Math.max(low, y - 0.3); g.box(p[0], b, p[2], 0.3, y + over + 0.2 - b, 0.3); g.box(p[0], y + over + 0.2, p[2], 0.37, 0.07, 0.37); }
    }
  };
  // A level slab of stone
  S.slab = function (g, w, theme, low) { stone(g, theme); g.block(w.x0, low, w.z0, w.x1, w.y1, w.z1, w.solid ? 'b' : ''); };
  // Parapets stand on the edge of a gallery: the wall's own finish under a stone coping. A stretch runs between two corners
  // of the maze; where stretches meet at an angle, or one ends in the open, a post closes the corner.
  // open: is there no floor on the low, the high side? posts: does a post stand at the low, the high end?
  const PT = 0.1, PH = 0.93, PC = 0.17, PB = 0.02, COPING = 1.22;         // half its thickness, height, half the coping, skirting; the coping is of paler stone, so that its line reads from below
  const hung = (g, f) => { const t = g.tall; g.tall = 2; f(); g.tall = t; }, finish = (g, r) => { const m = r.walls[0]; g.mat(m[0] === T.SKY ? T.PAINT : m[0], m[1]); };
  function parapetFace(g, r, axis, at, k, a, b, open, e0, e1) {   // one face; e0, e1: how much further the skirting goes
    finish(g, r); g.wall(axis, at, k, 0, PH, a, b); if (open) { hung(g, () => g.wall(axis, at, k, -SLAB, 0, a, b)); return; } if (!r.base) return;
    const p = at + k * PB, h = r.base[0]; g.mat(T.PAINT, r.base[1]); g.wall(axis, p, k, 0, h, a - e0, b + e1); if (axis) g.flat(a - e0, Math.min(at, p), b + e1, Math.max(at, p), h, 1); else g.flat(Math.min(at, p), a - e0, Math.max(at, p), b + e1, h, 1);
  }
  S.parapet = function (g, axis, line, a0, a1, r, open, posts) {
    const a = a0 + (posts[0] ? PT : 0), b = a1 - (posts[1] ? PT : 0), c = a0 + (posts[0] ? PC : 0), d = a1 - (posts[1] ? PC : 0);
    for (const i of [0, 1]) { const k = i ? 1 : -1; parapetFace(g, r, axis, line + k * PT, k, a, b, open[i], 0, 0); if (open[i]) { finish(g, r); hung(g, () => { const p = Math.min(line, line + k * PT), q = p + PT; if (axis) g.flat(a, p, b, q, -SLAB, -1); else g.flat(p, a, q, b, -SLAB, -1); }); } }
    stone(g, r.theme, COPING); if (axis) g.block(c, PH, line - PC, d, PH + 0.085, line + PC, 'ew'); else g.block(line - PC, PH, c, line + PC, PH + 0.085, d, 'ns');
  };
  // arm: which sides a stretch comes in from, [west, east, north, south]; open: no floor in the cell to the [north-west, north-east, south-west, south-east]
  S.post = function (g, x, z, r, arm, open) {
    for (const [side, axis, k, lo, hi] of [[0, 0, -1, 0, 2], [1, 0, 1, 1, 3], [2, 1, -1, 0, 1], [3, 1, 1, 2, 3]]) {
      if (arm[side]) continue; const c = axis ? x : z, at = (axis ? z : x) + k * PT, end = axis ? [0, 1] : [2, 3];
      parapetFace(g, r, axis, at, k, c - PT, c, open[lo], arm[end[0]] ? 0 : PB, 0); parapetFace(g, r, axis, at, k, c, c + PT, open[hi], 0, arm[end[1]] ? 0 : PB);
    }
    finish(g, r); hung(g, () => { for (const q of [0, 1, 2, 3]) if (open[q]) { const x0 = q & 1 ? x : x - PT, z0 = q & 2 ? z : z - PT; g.flat(x0, z0, x0 + PT, z0 + PT, -SLAB, -1); } });
    stone(g, r.theme, COPING); g.block(x - PC, PH, z - PC, x + PC, PH + 0.085, z + PC, 'wens'.split('').filter((_, i) => arm[i]).join(''));
  };
  // A stone parapet on the free side of a landing, all of it inside the box
  S.guard = function (g, x0, z0, x1, z1, theme) { stone(g, theme); g.block(x0, 0, z0, x1, 0.98, z1, 'bt'); const e = 0.04; g.block(x0 - e, 0.98, z0 - e, x1 + e, 1.055, z1 + e); };

  // A stencilled numeral on a wall
  S.digit = function (g, n, f, u0, y, h) {
    const on = [0, 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgecd', 'abc', 'abcdefg'][n], w = h * 0.52, t = h * 0.15, e = h * 0.018, m = (h - t) / 2, cut = n === 3 ? w * 0.35 : 0;
    const R = { a: [0, h - t, w, t], d: [0, 0, w, t], g: [cut, m, w - cut, t], f: [0, m + t / 2, t, m + t / 2], b: [w - t, m + t / 2, t, m + t / 2], e: [0, 0, t, m + t / 2], c: [w - t, 0, t, m + t / 2] };
    for (const k of on) { const [a, b, c, d] = R[k], i = k === 'a' || k === 'd' || k === 'g' ? e : 0, u = u0 + a - w / 2 + i, yy = y + b + (i ? 0 : e); rect(g, f, u, yy, u + c - 2 * i, yy + d - (i ? 0 : 2 * e), 0.006); }
  };

  // The ring around a number: it passes in front of the figure below and behind it above
  S.halo = function (g, f, u0, y, h) {
    const A = h * 0.70, B = h * 0.17, t = h * 0.05, C = Math.cos(0.32), Q = Math.sin(0.32), n = 44, P = (a, k) => { const u = Math.cos(a) * (A + k), v = Math.sin(a) * (B + k); return f.p(u0 + u * C - v * Q, y + h / 2 + u * Q + v * C, 0.007); };
    for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, m = (a + b) / 2; if (Math.sin(m) > 0 && Math.abs(Math.cos(m)) * A < h * 0.33) continue; g.quad(P(a, 0), P(b, 0), P(b, t), P(a, t), f.n, [[0, 0], [t, 0], [t, t], [0, t]]); }
  };

  // ---- a little Saturn -------------------------------------------------------------------------
  // Banded globe and rings, leaning a little. o.lamp: the globe shines; o.brass: all of it is metal; o.bare: no rings
  S.planet = function (g, x, y, z, r, seg, o) {
    const { lamp, brass, bare, lean = 0.42 } = o || {}, C = Math.cos(lean), Q = Math.sin(lean), R = (a, b, c) => [a * C - b * Q, a * Q + b * C, c], BANDS = [[0.58, 0.52, 0.38], [0.78, 0.60, 0.33], [1.02, 0.80, 0.48], [0.84, 0.58, 0.29], [1.10, 0.90, 0.60], [1.14, 0.96, 0.66], [0.86, 0.61, 0.32], [1.02, 0.80, 0.50], [0.76, 0.58, 0.33], [0.56, 0.50, 0.38]], n = BANDS.length, N = R(0, 1, 0);
    const row = t => { const at = g.v; for (let i = 0; i <= seg; i++) { const a = i / seg * TAU, m = R(Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a)); g.vert(x + m[0] * r, y + m[1] * r, z + m[2] * r, m[0], m[1], m[2], i / seg * 0.1, t * 0.03); } return at; };
    for (let j = 0; j < n; j++) { if (lamp) g.mat(T.PAINT, BANDS[j].map(v => v * 1.08), 4.2); else if (brass) g.mat(T.METAL, BRASS); else g.mat(T.PLUSH, BANDS[j], 0, 4); g.weave(row(j / n * Math.PI), row((j + 1) / n * Math.PI), seg); }
    if (!bare) for (const [a, b, t] of [[1.28, 1.50, [0.42, 0.33, 0.22]], [1.52, 1.92, [1.02, 0.84, 0.55]], [2.0, 2.24, [0.80, 0.67, 0.46]]]) { if (lamp || brass) g.mat(T.METAL, BRASS.map(v => v * (t[0] * 0.5 + 0.5))); else g.mat(T.PLUSH, t, 0, 4); g.ring([x, y, z], N, a * r, b * r, seg); g.ring([x, y, z], N.map(v => -v), a * r, b * r, seg); }
  };

  // ---- lamps -----------------------------------------------------------------------------------
  S.LAMP = {
    panel(g, l, P, mode) { g.mat(T.PAINT, l.on ? P.light : [0.5, 0.5, 0.46], l.on ? 7.9 : 0, mode); const h = 0.58; g.quad([l.x - h, l.y - 0.012, l.z - h], [l.x + h, l.y - 0.012, l.z - h], [l.x + h, l.y - 0.012, l.z + h], [l.x - h, l.y - 0.012, l.z + h], [0, -1, 0], [[-1, -1], [1, -1], [1, 1], [-1, 1]]); },
    spot(g, l) { g.mat(T.METAL, l.gold ? BRASS : [0.9, 0.93, 0.92]); g.fine = true; g.lathe(l.x, l.z, [[0.165, l.y - 0.05], [0.205, l.y - 0.045], [0.21, l.y]], 16); g.fine = false; g.mat(T.PAINT, l.gold ? [1.27, 0.80, 0.30] : [1.1, 1.12, 1.1], 7.5); g.disc([l.x, l.y - 0.045, l.z], [0, -1, 0], 0.17, 16); },
    disc(g, l) { g.mat(T.PAINT, [1.1, 0.98, 0.76], 3.2); g.lathe(l.x, l.z, [[0, l.y - 0.13], [0.14, l.y - 0.12], [0.24, l.y - 0.08], [0.29, l.y - 0.03], [0.3, l.y]], 20, { smooth: true }); g.mat(T.METAL, [0.6, 0.56, 0.48]); g.lathe(l.x, l.z, [[0.3, l.y - 0.035], [0.33, l.y - 0.03], [0.34, l.y]], 20); },
    dome(g, l) { g.mat(T.PAINT, [1.12, 1.08, 0.86], 4.4); g.lathe(l.x, l.z, [[0, l.y - 0.19], [0.16, l.y - 0.175], [0.27, l.y - 0.115], [0.31, l.y - 0.05]], 24, { smooth: true }); g.mat(T.METAL, [0.72, 0.78, 0.82]); g.lathe(l.x, l.z, [[0.30, l.y - 0.055], [0.40, l.y - 0.045], [0.43, l.y - 0.02], [0.43, l.y]], 24); },
    pendant(g, l) {
      const y = l.y - 0.62; g.mat(T.METAL, [0.55, 0.55, 0.62]); g.tube([[l.x, l.y + 0.3, l.z], [l.x, y + 0.1, l.z]], 0.018, 6); g.lathe(l.x, l.z, [[0.035, y + 0.16], [0.07, y + 0.1], [0.24, y + 0.03], [0.31, y - 0.02], [0.315, y - 0.05]].reverse(), 20, { smooth: true }); g.ring([l.x, y - 0.05, l.z], [0, -1, 0], 0.25, 0.315, 20);
      g.mat(T.PAINT, [1.1, 1.05, 1.0], 6.5); g.lathe(l.x, l.z, [[0, y - 0.13], [0.13, y - 0.12], [0.22, y - 0.085], [0.27, y - 0.045]], 20, { smooth: true });
    },
    saturn(g, l) { const y = l.y - 0.72; g.mat(T.METAL, [0.55, 0.55, 0.62]); g.tube([[l.x, l.y + 0.3, l.z], [l.x, y + 0.2, l.z]], 0.018, 6); S.planet(g, l.x, y, l.z, 0.21, 22, { lamp: true }); },
    bulk(g, l) { const f = frame(l.x - l.nx * 0.06, l.z - l.nz * 0.06, l.nx, l.nz); g.mat(T.METAL, [0.4, 0.38, 0.33]); bar(g, f, -0.2, 0.2, l.y - 0.14, l.y + 0.14, 0, 0.05); g.mat(T.PAINT, [1.12, 0.96, 0.7], 4.2); bar(g, f, -0.155, 0.155, l.y - 0.095, l.y + 0.095, 0.05, 0.12); g.mat(T.METAL, [0.4, 0.38, 0.33]); for (const u of [-0.08, 0.08]) bar(g, f, u - 0.008, u + 0.008, l.y - 0.12, l.y + 0.12, 0.05, 0.135); },
    sky() {}, none() {},
  };

  // ---- windows, doors, fittings ----------------------------------------------------------------
  const lit = (c, k) => c.map(v => lerp(v, 1, k) * 1.1);
  S.TRIM = {
    vent(g, t) { g.mat(T.GRILLE, [0.62, 0.53, 0.13]); g.card([t.x - 0.6, t.y - 0.008, t.z - 0.6], [1.2, 0, 0], [0, 0, 1.2], [0, -1, 0]); },
    exit(g, t) { const f = frame(t.x, t.z, t.nx, t.nz); g.mat(T.PAINT, [0.10, 0.12, 0.11]); bar(g, f, -0.27, 0.27, t.y - 0.14, t.y + 0.14, 0, 0.06); g.mat(T.SIGNS, W1, 2.6, 3); rect(g, f, -0.25, t.y - 0.12, 0.25, t.y + 0.12, 0.064, SIGN.exit); },
    plate(g, t) { const f = frame(t.x, t.z, t.nx, t.nz); g.mat(T.PAINT, [0.2, 0.2, 0.24]); bar(g, f, -t.w / 2 - 0.02, t.w / 2 + 0.02, t.y - 0.02, t.y + t.h + 0.02, 0, 0.018); g.mat(T.SIGNS, W1, t.lit || 0, t.lit ? 3 : 0); rect(g, f, -t.w / 2, t.y, t.w / 2, t.y + t.h, 0.022, SIGN[t.sign]); },
    lunette(g, t) {
      const f = frame(t.x, t.z, t.nx, t.nz), top = t.y + t.h, out = arch(t.w, t.y, top, 0.17, 8); g.mat(T.PAINT, lit(t.c, 0.45), 3.4, 3); fan(g, f, out, 0.012);
      g.mat(T.PAINT, [0.66, 0.66, 0.74]); g.fine = true; trim(g, f, out, 0.075, 0.07); g.fine = false; bar(g, f, -t.w / 2 - 0.09, t.w / 2 + 0.09, t.y - 0.08, t.y, 0, 0.12); g.fine = true; bar(g, f, -0.014, 0.014, t.y, top - 0.02, 0.01, 0.035); bar(g, f, -t.w / 2, t.w / 2, t.y + t.h * 0.52, t.y + t.h * 0.52 + 0.022, 0.01, 0.03); g.fine = false;
    },
    door(g, t) {
      const f = frame(t.x, t.z, t.nx, t.nz), y = t.y, top = 2.02, c = [0.17, 0.165, 0.22]; g.mat(T.PAINT, c); bar(g, f, -0.45, 0.45, y, top, 0, 0.05); g.mat(T.PAINT, c.map(v => v * 1.35)); bar(g, f, -0.56, -0.45, y, top + 0.1, 0, 0.1); bar(g, f, 0.45, 0.56, y, top + 0.1, 0, 0.1); bar(g, f, -0.62, 0.62, top + 0.1, top + 0.19, 0, 0.15); bar(g, f, -0.45, 0.45, top, top + 0.1, 0, 0.09);
      g.mat(T.SIGNS, W1, 2.8, 3); rect(g, f, -0.25, 0.42, 0.25, 1.72, 0.056, SIGN.pane); g.fine = true; g.mat(T.PAINT, c.map(v => v * 1.6)); trim(g, f, [[-0.27, 0.4], [-0.27, 1.74], [0.27, 1.74], [0.27, 0.4]], 0.05, 0.075, true, 0.05); g.mat(T.METAL, CHROME); bar(g, f, 0.33, 0.37, 0.78, 1.02, 0.05, 0.1); g.fine = false;
    },
    hoop(g, t) {
      g.mat(T.METAL, CHROME); const s = [1, -1, 1, -1][t.dir], P = (a, y) => (t.along ? [t.x + a * s, t.y + y, t.z] : [t.x, t.y + y, t.z + a * s]), pts = [P(-0.34, t.foot - t.y + 0.05), P(-0.34, 0.42)];
      for (let i = 0; i <= 12; i++) { const a = Math.PI * (1 - i / 12); pts.push(P(Math.cos(a) * 0.34, 0.62 + Math.sin(a) * 0.34)); } pts.push(P(0.34, 0)); g.tube(pts, 0.022, 10); for (const q of [P(0.34, 0)]) g.lathe(q[0], q[2], [[0.05, q[1]], [0.05, q[1] + 0.02], [0.022, q[1] + 0.03]], 12);
    },
    grip(g, t) { g.mat(T.METAL, CHROME); const f = frame(t.x, t.z, t.nx, t.nz), k = Math.sin(t.tilt), c = Math.cos(t.tilt), P = (q, o) => f.p(q * k, t.y + q * c, o); g.tube([P(-0.36, 0), P(-0.36, 0.06), P(0.36, 0.06), P(0.36, 0)], 0.014, 8); },
    // Night pool: a window between two tiled piers, flowers on the sill
    bay(g, t, r) {
      const f = frame(t.x, t.z, t.nx, t.nz), top = Math.min(r.ceil, 3.6), y0 = 0.98, y1 = top - 0.62, pier = r.walls[0].slice(1), base = r.bed; g.mat(T.PAINT, [0.60, 0.90, 1.28], 0.95, 3); rect(g, f, -1.4, y0, 1.4, y1, 0.015);
      g.mat(T.PAINT, [0.10, 0.20, 0.30]); trim(g, f, [[-1.4, y0], [-1.4, y1], [1.4, y1], [1.4, y0]], 0.09, 0.09, true); for (const u of [-0.47, 0.47]) bar(g, f, u - 0.022, u + 0.022, y0, y1, 0.01, 0.06, 'tb'); bar(g, f, -1.4, 1.4, 2.05, 2.09, 0.01, 0.055, 'lr');   // the bars are there from far away as well
      g.mat(pier[0], pier[1]); bar(g, f, -1.8, -1.44, base, top - 0.34, 0, 0.52); bar(g, f, 1.44, 1.8, base, top - 0.34, 0, 0.52); bar(g, f, -1.44, 1.44, base, y0 - 0.12, 0, 0.3, 'lr');
      g.mat(T.PAINT, [0.20, 0.36, 0.46]); bar(g, f, -1.44, 1.44, y0 - 0.12, y0 - 0.02, 0, 0.36); for (const [a, b] of [[-1.8, -1.4], [1.4, 1.8]]) { bar(g, f, a, b, top - 0.34, top - 0.22, 0, 0.6); bar(g, f, a - (a < 0 ? 0 : 0.08), b + (a < 0 ? 0.08 : 0), top - 0.22, top - 0.12, 0, 0.7); bar(g, f, a - (a < 0 ? 0 : 0.16), b + (a < 0 ? 0.16 : 0), top - 0.12, top, 0, 0.8); }
      if (r.ceil > 3.7) { g.mat(pier[0], pier[1]); bar(g, f, -1.8, -1.44, top, r.ceil, 0, 0.4); bar(g, f, 1.44, 1.8, top, r.ceil, 0, 0.4); }
      if (!t.red) return; const q = new Rng(t.seed), tall = u => 0.80 - Math.abs(u) * 0.36;
      // The heart of the bush, dark and dense: it stands on the sill, and no daylight comes through it
      { g.mat(T.LEAF, [0.10, 0.19, 0.20]); const seg = 22, rows = 7; let last = -1; for (let j = 0; j <= rows; j++) { const at = g.v, a = j / rows * Math.PI / 2; for (let i = 0; i <= seg; i++) { const b = i / seg * Math.PI, w = 1 + 0.10 * Math.sin(i * 1.9 + t.seed % 7) * Math.sin(j * 1.7 + 1), x = Math.cos(b) * Math.cos(a), y = Math.sin(a), z = Math.sin(b) * Math.cos(a), P = f.p(x * 1.16 * w, y0 - 0.02 + y * 0.56 * w, 0.03 + z * 0.24 * w), n = f.v(x * 0.4, y * 0.8, z); g.vert(P[0], P[1], P[2], n[0], n[1], n[2], x * 1.9, y * 1.0 - z * 0.5, 0.35 + 0.65 * y); } if (last >= 0) g.weave(last, at, seg); last = at; } }
      g.fine = true;
      // A leaf or a petal from c, turned by a and raised by b, folded along its middle: one half in the light, the other less. s0, s1: how light it is at its foot and at its tip
      // The back of a leaf is left out where it plainly faces the wall; whatever is seen nearly edge on has both sides, for one looks at it from the water below or from the steps above. flat: without the fold, for what is small or deep inside
      const room = f.v(0, -0.10, 0.995), leaf = (c, a, b, len, wide, col, s0, s1, flat) => {
        const d = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)], w = [-Math.sin(a), 0, Math.cos(a)], P = (k, e, h) => [c[0] + d[0] * len * k + w[0] * wide * e, c[1] + d[1] * len * k + w[1] * wide * e - (h || 0) * wide, c[2] + d[2] * len * k + w[2] * wide * e], m = f.v(0, 0.35, 0.94), mid = (s0 + s1) / 2; g.mat(T.PAINT, col);
        const face_ = (d[1] * w[2] - d[2] * w[1]) * room[0] + (d[2] * w[0] - d[0] * w[2]) * room[1] + (d[0] * w[1] - d[1] * w[0]) * room[2], up = face_ > 0, both = Math.abs(face_) < 0.55;
        const face = (pts, k, on) => { const v = g.v, A = () => { g.tri(v, v + 1, v + 3); g.tri(v + 1, v + 2, v + 3); }, B = () => { g.tri(v, v + 3, v + 1); g.tri(v + 1, v + 3, v + 2); }; for (const [o, s] of pts) g.vert(o[0], o[1], o[2], m[0], m[1], m[2], 0.05, 0.05, Math.min(1, s * k)); if (on || both) A(); if (!on || both) B(); };
        if (flat) face([[P(0, 0), s0], [P(0.42, -1, -0.35), mid], [P(1, 0), s1], [P(0.42, 1, -0.35), mid * 0.8]], 0.9, up); else for (const [e, k] of [[-1, 1], [1, 0.68]]) face([[P(0, 0), s0], [P(0.42, e, -0.35), mid], [P(1, 0), s1], [P(0.42, 0), mid * 0.9]], k, up === e < 0);
      };
      for (let i = 0; i < 380; i++) { g.fine = i % 9 > 0; const u = (q.f() + q.f() - 1) * 1.3, h = q.f() * tall(u), up = h / 0.8; leaf(f.p(u, y0 + h, 0.05 + q.f() * 0.24), q.f() * TAU, q.f() * 1.5 - 0.35, 0.12 + q.f() * 0.10, 0.030 + q.f() * 0.022, [0.035 + q.f() * 0.04, 0.11 + q.f() * 0.13, 0.045], 0.18 + 0.3 * up, 0.45 + 0.55 * up); }
      // Flowers, most of them on top, where the light is
      for (let i = 0; i < 92; i++) {
        const u = (q.f() + q.f() - 1) * 1.2, h = tall(u) * (0.30 + 0.74 * Math.sqrt(q.f())), c = f.p(u, y0 + h, 0.14 + q.f() * 0.20), k = 0.55 + q.f() * 0.5, turn = q.f() * TAU;
        {                                                  // a plain one below each of them, which is still there from far away and in the water
          g.fine = false; g.mat(T.PAINT, [0.60 * k + 0.14, 0.010, 0.05 * k + 0.015]); const o = f.p(u, y0 + h - 0.012, 0.13 + 0.10), X = f.v(1, 0, 0), n = f.v(0, 0.35, 0.94), at = (a, e) => [o[0] + X[0] * Math.cos(a) * e, o[1] + Math.sin(a) * e, o[2] + X[2] * Math.cos(a) * e];
          for (let j = 0; j < 3; j++) { const a = turn + j * 1.047, v = g.v; for (const [s, e] of [[0, 0.085], [0.5, 0.045], [1, 0.085], [1.5, 0.045]]) { const w = at(a + s * Math.PI, e); g.vert(w[0], w[1], w[2], n[0], n[1], n[2], 0.05, 0.05, 0.8); } if (X[0] * n[2] - X[2] * n[0] > 0) { g.tri(v, v + 1, v + 2); g.tri(v, v + 2, v + 3); } else { g.tri(v, v + 2, v + 1); g.tri(v, v + 3, v + 2); } } g.fine = true;
        }
        for (const [n, a0, len, rise] of [[6, 0, 0.082, 0.12], [5, 0.5, 0.052, 0.65]]) for (let j = 0; j < n; j++) leaf(c, turn + a0 + j / n * TAU + q.f() * 0.25, rise + q.f() * 0.5, len + q.f() * 0.02, 0.027, [0.66 * k + 0.16, 0.010, 0.055 * k + 0.015], 0.30, 0.95, n === 5);
        const y = [c[0], c[1] + 0.012, c[2]]; for (let j = 0; j < 3; j++) leaf(y, turn + j * 2.1, 0.8, 0.022, 0.010, [0.95, 0.66, 0.10], 0.8, 1, true);
      }
      g.fine = false;
    },
    // The window on Saturn: one pane, a deep dark frame, a sill of stone
    space(g, t, r, m) {                                    // the view itself goes with the glass (m): there its long program holds nobody up while the game is loading
      const f = frame(t.x, t.z, t.nx, t.nz), a = t.w / 2, y0 = t.y, y1 = t.y + t.h; g.span = [0, 30]; m.fine = true; m.mat(T.SPACE, W1, 0, 3); rect(m, f, -a, y0, a, y1, 0.015); m.fine = false; g.mat(T.PAINT, [0.115, 0.095, 0.065]);
      bar(g, f, -a - 0.17, -a, y0, y1 + 0.17, 0, 0.24); bar(g, f, a, a + 0.17, y0, y1 + 0.17, 0, 0.24); bar(g, f, -a, a, y1, y1 + 0.17, 0, 0.24, 'lr'); g.mat(T.PAINT, [0.20, 0.165, 0.11]); trim(g, f, [[-a, y0], [-a, y1], [a, y1], [a, y0]], 0.07, 0.10, true);
      S.stone(g, Z.YELLOW); bar(g, f, -a - 0.27, a + 0.27, y0 - 0.17, y0, 0, 0.36);
    },
    // Mint baths: a panel of glass mosaic with the light behind it, in a pale frame
    glass(g, t, r) {
      const f = frame(t.x, t.z, t.nx, t.nz), y0 = 0.22, y1 = Math.min(r.ceil - 0.42, 3.0); g.mat(T.MOSAIC, [1.25, 1.10, 1.09], 4.6, 3); rect(g, f, -1.8, y0, 1.8, y1, 0.012);
      g.mat(T.PAINT, [0.94, 0.90, 0.89]); bar(g, f, -1.8, 1.8, y0 - 0.12, y0, 0, 0.07); bar(g, f, -1.8, 1.8, y1, y1 + 0.12, 0, 0.07); g.fine = true; for (const u of [-1.8, -0.6, 0.6]) bar(g, f, u - 0.02, u + 0.02, y0, y1, 0, 0.045, 'tb'); g.fine = false;
    },
    // White corridors: a round-headed window onto the clouds
    skylight(g, t) {
      const f = frame(t.x, t.z, t.nx, t.nz), top = t.y + t.h, out = arch(t.w, t.y, top, 0.62, 14); g.mat(T.SKY, W1, 0.98, 3); fan(g, f, out, 0.012); g.mat(T.PAINT, [0.86, 0.86, 0.80]); trim(g, f, out, 0.16, 0.10); g.fine = true; trim(g, f, arch(t.w - 0.16, t.y, top - 0.08, 0.6, 14), 0.05, 0.05); g.fine = false; bar(g, f, -t.w / 2 - 0.2, t.w / 2 + 0.2, t.y - 0.13, t.y, 0, 0.2);
      g.mat(T.PAINT, [0.80, 0.80, 0.75]); trim(g, f, [[-t.w / 2, 0.2], [-t.w / 2, t.y - 0.25], [t.w / 2, t.y - 0.25], [t.w / 2, 0.2]], 0.045, 0.03, true);
    },
    // White corridors: panelling with a round-headed door in the middle
    panels(g, t, r) {
      const f = frame(t.x, t.z, t.nx, t.nz), y0 = r.k ? 0 : r.bed, h = Math.min(r.ceil, 4.2), top = Math.min(3.0, h - 0.75), w = r.walls[0][2], lite = w.map(v => v * 1.08), dark = w.map(v => v * 0.70); g.span = [y0, r.ceil];
      g.mat(T.PAINT, lite); trim(g, f, arch(1.42, y0, top, 0.71, 12), 0.13, 0.075); g.fine = true; trim(g, f, arch(1.12, y0, top - 0.17, 0.56, 10), 0.035, 0.045); g.fine = false; g.mat(T.PAINT, dark); fan(g, f, arch(1.05, y0, top - 0.2, 0.52, 10), 0.006);
      g.fine = true; g.mat(T.PAINT, lite); trim(g, f, [[-0.38, 0.2], [-0.38, 0.95], [0.38, 0.95], [0.38, 0.2]], 0.03, 0.03, true); trim(g, f, arch(0.76, 1.12, top - 0.36, 0.36, 8), 0.03, 0.03, true); g.fine = false;
      for (const s of [-1, 1]) { g.fine = true; trim(g, f, [[s * 0.98 - 0.13, 0.2], [s * 0.98 - 0.13, top - 0.2], [s * 0.98 + 0.13, top - 0.2], [s * 0.98 + 0.13, 0.2]], 0.028, 0.03, true); g.fine = false; bar(g, f, s * 1.36 - 0.17, s * 1.36 + 0.17, y0, h - 0.52, 0, 0.06); g.fine = true; for (const u of [-0.07, 0, 0.07]) bar(g, f, s * 1.36 + u - 0.017, s * 1.36 + u + 0.017, 0.4, h - 0.8, 0.06, 0.078, 'tb'); g.fine = false; bar(g, f, s * 1.36 - 0.21, s * 1.36 + 0.21, h - 0.62, h - 0.5, 0, 0.1); }
      cornice(g, f, -1.8 + (t.on && t.on[0] ? 0 : HALF), 1.8 - (t.on && t.on[1] ? 0 : HALF), crown(h, 0.26, 0.46)); if (t.ringed) { const c = f.p(0, top - 0.62, 0.07); S.planet(g, c[0], c[1], c[2], 0.075, 14, { brass: true, lean: 0.3 * (f.nx || f.nz) }); } else if (t.knob) { g.mat(T.METAL, BRASS); g.fine = true; bar(g, f, 0.40, 0.435, 0.92, 1.06, 0.04, 0.10); g.mat(T.PAINT, [0.05, 0.05, 0.045]); const o = []; for (let i = 0; i < 16; i++) o.push([Math.cos(i / 16 * TAU) * 0.13, top - 0.62 + Math.sin(i / 16 * TAU) * 0.2]); fan(g, f, o, 0.04); g.mat(T.PAINT, lite); trim(g, f, o, 0.04, 0.06, true); g.fine = false; }
    },
    sunlit() { /* only a patch of light: build.js paints it */ },
    // The same wall where a door goes through it
    flank(g, t, r) {
      const f = frame(t.x, t.z, t.nx, t.nz), y0 = r.k ? 0 : r.bed, h = Math.min(r.ceil, 4.2), lite = r.walls[0][2].map(v => v * 1.08); g.span = [y0, r.ceil]; g.mat(T.PAINT, lite);
      for (const s of [-1, 1]) { bar(g, f, s * 1.40 - 0.13, s * 1.40 + 0.13, y0, h - 0.52, 0, 0.06); bar(g, f, s * 1.40 - 0.17, s * 1.40 + 0.17, h - 0.62, h - 0.5, 0, 0.1); g.fine = true; for (const u of [-0.05, 0.05]) bar(g, f, s * 1.40 + u - 0.017, s * 1.40 + u + 0.017, y0 + 0.4, h - 0.8, 0.06, 0.078, 'tb'); g.fine = false; }
      cornice(g, f, -1.8 + (t.on && t.on[0] ? 0 : HALF), 1.8 - (t.on && t.on[1] ? 0 : HALF), crown(h, 0.26, 0.46));
    },
    sconce(g, t) {
      const f = frame(t.x, t.z, t.nx, t.nz), OLD = [0.60, 0.385, 0.135]; g.mat(T.METAL, OLD); const o = []; for (let i = 0; i < 12; i++) o.push([Math.cos(i / 12 * TAU) * 0.05, t.y - 0.06 + Math.sin(i / 12 * TAU) * 0.16]); fan(g, f, o, 0.09); g.fine = true; trim(g, f, o, 0.02, 0.1, true);
      for (const s of [-1, 0, 1]) {
        const up = s ? 0 : 0.14, pts = []; for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI; pts.push(f.p(s * 0.17 * i / 8, t.y - 0.08 - Math.sin(a) * 0.07 + up * i / 8, 0.10 + 0.13 * Math.sin(a / 2))); } g.mat(T.METAL, OLD); g.tube(pts, 0.011, 6);
        const e = pts[8], q = e[1]; g.lathe(e[0], e[2], [[0.012, q - 0.01], [0.034, q + 0.012], [0.03, q + 0.02]], 10); g.mat(T.PAINT, [0.95, 0.92, 0.8]); g.lathe(e[0], e[2], [[0.011, q + 0.02], [0.011, q + 0.13], [0, q + 0.132]], 8); g.fine = false; g.mat(T.PAINT, [1.27, 0.83, 0.32], 7.9); g.sphere(e[0], q + 0.17, e[2], 0.021, 6, 2.3); g.fine = true;
      }
      g.fine = false;
    },
    // The inside of a cell that is solid but for a channel 1.5 m wide
    tunnel(g, t, r) {
      const a = 0.75, h = r.ceil, m = r.walls[0].slice(1), e = 1.8, x = t.x, z = t.z, W = (axis, at, sg, p, q) => { if (q - p < 0.01) return; g.mat(m[0], m[1]); g.wall(axis, at, sg, 0, h, p, q); if (r.base) { g.fine = true; g.mat(T.PAINT, r.base[1]); g.wall(axis, at + sg * 0.02, sg, 0, r.base[0], p, q); if (axis) g.flat(p, Math.min(at, at + sg * 0.02), q, Math.max(at, at + sg * 0.02), r.base[0], 1); else g.flat(Math.min(at, at + sg * 0.02), p, Math.max(at, at + sg * 0.02), q, r.base[0], 1); g.fine = false; } };
      if (!t.open[0]) W(0, x - a, 1, z - a, z + a); else { W(1, z - a, 1, x - e, x - a); W(1, z + a, -1, x - e, x - a); } if (!t.open[1]) W(0, x + a, -1, z - a, z + a); else { W(1, z - a, 1, x + a, x + e); W(1, z + a, -1, x + a, x + e); }
      if (!t.open[2]) W(1, z - a, 1, x - a, x + a); else { W(0, x - a, 1, z - e, z - a); W(0, x + a, -1, z - e, z - a); } if (!t.open[3]) W(1, z + a, -1, x - a, x + a); else { W(0, x - a, 1, z + a, z + e); W(0, x + a, -1, z + a, z + e); }
      g.mat(r.sill[0], r.sill[1]); g.flat(x - (t.open[0] ? e : a), z - a, x + (t.open[1] ? e : a), z + a, h, -1); if (t.open[2]) g.flat(x - a, z - e, x + a, z - a, h, -1); if (t.open[3]) g.flat(x - a, z + a, x + a, z + e, h, -1);
    },
  };

  // ---- things ----------------------------------------------------------------------------------
  S.BALL = [[1.15, 0.03, 0.035], [0.05, 0.95, 0.10], [0.95, 0.90, 0.06], [0.10, 0.32, 1.10], [0.95, 0.10, 0.90]];
  S.ball = function (c, zone) { const g = new BR.Geo(1400); g.zone = zone || 0; g.span = [-9, 30]; if (c === 5) S.planet(g, 0, 0, 0, 1, 28); else { g.mat(T.PLUSH, S.BALL[c], 0, 4); g.sphere(0, 0, 0, 1, 28); } return g.done(); };

  // Half cylinder of wall that swells into the room
  S.bulge = function (g, p, r) { const rad = p.r, y = r.k ? 0 : Math.min(r.bed, r.sea) - 0.03, a = Math.atan2(p.nz, p.nx), h = Math.acos(0.5 / rad) + 0.02, o = { a0: a - h, a1: a + h, wrap: Math.round(2 * h * rad / 0.04) * 0.04 }; g.span = [r.bed, r.ceil]; if (y < r.sea) { g.mat(r.under[0], r.under[1]); g.lathe(p.x, p.z, [[rad, y], [rad, r.sea]], 28, o); } g.mat(T.MOSAIC, [0.80, 0.80, 0.78]); g.lathe(p.x, p.z, [[rad, r.sea], [rad, r.ceil]], 28, o); };

  // The playground tower: M as in dress.js, y0 the ground under it
  S.tower = function (g, M, hill) {
    const t = M.tower, c = t.c, s = t.s, W = (u, v) => [t.x + u * c - v * s, t.z + u * s + v * c], turn = -t.turn * Math.PI / 2, P = (u, y, v) => { const q = W(u, v); return [q[0], y, q[1]]; }, BLUE = [0.10, 0.16, 0.55], YEL = [1.1, 0.92, 0.05], PUR = [0.78, 0.07, 0.86], CYAN = [0.05, 0.86, 0.95], RED = [1.0, 0.09, 0.05], ORG = [1.15, 0.50, 0.04], GRN = [0.05, 0.60, 0.16], RAIL = [1.0, 0.82, 0.22], y0 = t.y, lo = t.low, hi = t.high;
    const post = (u, v, y, r) => { const q = W(u, v); g.mat(T.PLUSH, BLUE, 0, 4); g.lathe(q[0], q[1], [[r, y0 - 0.5], [r, y]], 10); };
    const roof = (u, v, y, r, h) => {                      // a round tent of coloured wedges with a red hem
      const q = W(u, v), n = 14, rim = []; for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, A = [q[0] + Math.cos(a) * r, y, q[1] + Math.sin(a) * r], B = [q[0] + Math.cos(b) * r, y, q[1] + Math.sin(b) * r], C = [q[0], y + h, q[1]], k = Math.hypot(h, r), at = (e, d) => [Math.cos(e) * h / k * d, r / k * d, Math.sin(e) * h / k * d], m = (a + b) / 2; rim.push(A); for (const d of [1, -1]) { g.mat(T.PLUSH, (i & 1 ? PUR : YEL).map(e => e * (d > 0 ? 1 : 0.6)), 0, 4); g.quad(A, B, C, C, [at(a, d), at(b, d), at(m, d), at(m, d)], [[0, 0], [1, 0], [0.5, 1], [0.5, 1]]); } }
      rim.push(rim[0], rim[1]); g.mat(T.PLUSH, RED, 0, 4); g.tube(rim, 0.034, 8); g.mat(T.PLUSH, YEL, 0, 4); g.sphere(q[0], y + h + 0.03, q[1], 0.07, 10); for (const k of [1, -1]) g.ring([q[0], y + h + 0.03, q[1]], [0.29 * k, 0.94 * k, 0.18 * k], 0.095, 0.15, 18);
    };
    const deck = (u0, u1, v0, v1, y, col) => { const a = W(u0, v0), b = W(u1, v1); g.mat(T.PLUSH, col, 0, 4); g.block(Math.min(a[0], b[0]), y - 0.1, Math.min(a[1], b[1]), Math.max(a[0], b[0]), y, Math.max(a[1], b[1])); };
    const fence = (a, b, y) => { g.mat(T.PLUSH, RAIL, 0, 4); const A = P(a[0], y, a[1]), B = P(b[0], y, b[1]), at = k => [lerp(A[0], B[0], k), 0, lerp(A[2], B[2], k)]; g.tube([[A[0], y + 0.72, A[2]], [B[0], y + 0.72, B[2]]], 0.026, 8); g.fine = true; g.tube([[A[0], y + 0.08, A[2]], [B[0], y + 0.08, B[2]]], 0.016, 6); const n = Math.max(2, Math.round(Math.hypot(A[0] - B[0], A[2] - B[2]) / 0.13)); for (let i = 1; i < n; i++) { const q = at(i / n); g.tube([[q[0], y + 0.08, q[2]], [q[0], y + 0.72, q[2]]], 0.009, 5); } g.fine = false; };
    for (const [u, v] of [[-1.3, -0.7], [-1.3, 0.7], [0.1, -0.7], [0.1, 0.7]]) post(u, v, lo + 1.62, 0.055); for (const [u, v] of [[1.2, -0.9], [1.2, 0.9], [3.0, -0.9], [3.0, 0.9]]) post(u, v, hi + 1.66, 0.06);
    deck(-1.35, 0.15, -0.75, 0.75, lo, RED); deck(1.15, 3.05, -0.95, 0.95, hi, BLUE); roof(-0.6, 0, lo + 1.6, 1.12, 0.62); roof(2.1, 0, hi + 1.62, 1.5, 0.78);
    fence([-1.3, 0.7], [0.1, 0.7], lo); fence([1.2, 0.9], [2.0, 0.9], hi); fence([3.0, 0.1], [3.0, 0.9], hi); fence([1.2, -0.9], [1.62, -0.9], hi); fence([2.58, -0.9], [3.0, -0.9], hi);
    // slides: tubes wound around a post, in rings of colour
    const spiral = (u, v, R, y1, a0, turns, sg, cols, gap) => { const n = Math.round(turns * 26), pts = []; for (let i = 0; i <= n; i++) { const k = i / n, a = a0 + sg * k * turns * TAU; pts.push(P(u + Math.cos(a) * R, y1 - (y1 - (y0 + 0.42)) * k, v + Math.sin(a) * R)); } const e = pts[n], d = pts[n - 1], l = Math.hypot(e[0] - d[0], e[2] - d[2]); for (let i = 1; i < 5; i++) pts.push([e[0] + (e[0] - d[0]) / l * i * 0.3, e[1] - 0.02 * i, e[2] + (e[2] - d[2]) / l * i * 0.3]);
      const seg = Math.ceil(pts.length / cols.length); cols.forEach((col, i) => { const part = pts.slice(i * seg, Math.min(pts.length, (i + 1) * seg + 1)); if (part.length < 2) return; g.mat(T.PLUSH, col, 0, 4); g.tube(part, 0.37, 20); g.mat(T.PLUSH, col.map(q => q * 0.5), 0, 4); g.tube(part, 0.34, 14, { inward: true });
        const way = (a, b) => { const d = [0, 1, 2].map(q => b[q] - a[q]), l = Math.hypot(...d); return d.map(q => q / l); }, z = pts.length - 1, at = i * seg; g.mat(T.PLUSH, col, 0, 4);   // a flange over every joint and a rolled lip at both mouths
        if (!i) g.spin(pts[0], way(pts[0], pts[1]), [[0, 0.335], [0, 0.405], [0.07, 0.405], [0.09, 0.368]], 20); else g.spin(pts[at], way(pts[at - 1], pts[at + 1]), [[-0.085, 0.366], [-0.065, 0.402], [0.065, 0.402], [0.085, 0.366]], 20);
        if ((i + 1) * seg >= z) g.spin(pts[z], way(pts[z - 1], pts[z]), [[-0.09, 0.368], [-0.07, 0.405], [0, 0.405], [0, 0.335]], 20); });
      const q = W(u, v); g.mat(T.PLUSH, BLUE, 0, 4); g.lathe(q[0], q[1], [[0.05, y0 - 0.4], [0.05, y1 + 0.2]], 8); for (let i = 6; i < n; i += 9) { const p = pts[i]; g.tube([[q[0], p[1], q[1]], [p[0], p[1], p[2]]], 0.022, 6); } };
    spiral(3.05, -1.75 + 3.2, 1.0, hi + 0.42, -Math.PI / 2 - 0.35, 1.55, 1, [CYAN, CYAN, GRN, YEL, ORG, RED, RED]); spiral(-0.65, 1.95, 0.98, lo + 0.42, -Math.PI / 2 + 0.2, 0.86, -1, [CYAN, CYAN, GRN, YEL, RED]);
    // the open slide, in orange
    const n = 14, prof = k => y0 + 0.15 + (hi - y0 - 0.15) * (1 - k); for (const [off, thick] of [[-0.42, 1], [0.42, 1]]) { g.mat(T.PLUSH, ORG, 0, 4); const e = []; for (let i = 0; i <= n; i++) { const k = i / n; e.push(P(2.1 + off, prof(k) + 0.24, -0.95 - 2.65 * k)); } g.tube(e, 0.045, 8); for (let i = 0; i < n; i++) { const a = e[i], b = e[i + 1]; for (const d of [1, -1]) g.quad([a[0], a[1] - 0.26, a[2]], [b[0], b[1] - 0.26, b[2]], b, a, [c * d, 0, s * d], [[0, 0], [1, 0], [1, 1], [0, 1]]); } }
    for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, q = [P(1.66, prof(a), -0.95 - 2.65 * a), P(2.54, prof(a), -0.95 - 2.65 * a), P(2.54, prof(b), -0.95 - 2.65 * b), P(1.66, prof(b), -0.95 - 2.65 * b)], L = Math.hypot(hi - y0, 2.65), nn = W(0, -(hi - y0) / L); for (const d of [1, -1]) g.quad(q[0], q[1], q[2], q[3], [(nn[0] - t.x) * d, 2.65 / L * d, (nn[1] - t.z) * d], [[0, 0], [1, 0], [1, 1], [0, 1]]); }
  };
  // The merry-go-round, about its own axis
  S.wheel = function (ringed) {
    const g = new BR.Geo(3000), C = [[1.0, 0.08, 0.06], [0.05, 0.62, 1.0], [0.35, 0.95, 0.10], [0.05, 0.80, 0.95], [1.0, 0.10, 0.30], [0.95, 0.88, 0.05]], n = 36; g.zone = Z.MEADOW; g.span = [-9, 30];
    for (let i = 0; i < n; i += 1) { const a = i / n * TAU, b = (i + 1) / n * TAU, m = (a + b) / 2, col = C[Math.floor(i / n * 6)], p = (q, r, y) => [Math.cos(q) * r, y, Math.sin(q) * r]; g.mat(T.PLUSH, col, 0, 4); g.quad(p(a, 0, 0.34), p(a, 1.7, 0.34), p(b, 1.7, 0.34), p(b, 0, 0.34), [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]); g.mat(T.PLUSH, [0.08, 0.42, 0.85], 0, 4); g.quad(p(a, 1.7, 0.2), p(b, 1.7, 0.2), p(b, 1.7, 0.34), p(a, 1.7, 0.34), [Math.cos(m), 0, Math.sin(m)], [[0, 0], [1, 0], [1, 1], [0, 1]]); g.quad(p(a, 1.7, 0.2), p(b, 1.7, 0.2), p(b, 0.3, 0.12), p(a, 0.3, 0.12), [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]); }
    if (ringed) { for (const [a, b, t] of [[0.55, 0.86, [0.40, 0.32, 0.21]], [0.86, 1.30, [1.05, 0.86, 0.55]], [1.30, 1.38, [0.10, 0.085, 0.06]], [1.38, 1.70, [0.82, 0.68, 0.46]]]) { g.mat(T.PLUSH, t, 0, 4); g.ring([0, 0.345, 0], [0, 1, 0], a, b, 40); } S.planet(g, 0, 0.46, 0, 0.60, 26, { bare: true, lean: 0 }); }   // some of them are Saturn, and the riders go round in the rings
    g.mat(T.PLUSH, [0.08, 0.42, 0.85], 0, 4); g.lathe(0, 0, [[0.3, -0.4], [0.3, 0.15]], 16); g.mat(T.PLUSH, [0.92, 0.95, 0.05], 0, 4);
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU, e = 0.19, p = (q, r, y) => [Math.cos(q) * r, y, Math.sin(q) * r]; const pts = [p(a - e, 1.5, 0.34), p(a - e, 1.5, 1.05), p(a - e * 0.8, 1.48, 1.17), p(a, 1.47, 1.22), p(a + e * 0.8, 1.48, 1.17), p(a + e, 1.5, 1.05), p(a + e, 1.5, 0.34)]; g.tube(pts, 0.026, 8); }
    return g.done();
  };

  // ---- the machines that play music ------------------------------------------------------------
  const WOOD = [0.34, 0.17, 0.07];
  S.PLAY = {
    gramophone(g, x, y, z, r) {
      const c = Math.cos(r), s = Math.sin(r), dark = WOOD.map(v => v * 0.8);
      g.mat(T.PLUSH, dark, 0, 4); g.box(x, y, z, 0.62, 0.74, 0.5, r); g.mat(T.PLUSH, WOOD, 0, 4); g.box(x, y + 0.74, z, 0.44, 0.16, 0.4, r);
      g.mat(T.PAINT, [0.05, 0.05, 0.06]); g.lathe(x, z, [[0.16, y + 0.9], [0.16, y + 0.915], [0, y + 0.916]], 20); g.mat(T.PAINT, [0.7, 0.12, 0.08]); g.lathe(x, z, [[0.05, y + 0.917], [0, y + 0.918]], 12);
      const path = [], rad = []; for (let i = 0; i <= 18; i++) { const t = i / 18, a = t * 1.9; path.push([-0.2 + Math.sin(a) * 0.1 + t * t * 0.42, 0.92 + Math.sin(t * 1.75) * 0.62]); rad.push(0.018 + 0.03 * t + 0.27 * Math.pow(t, 5)); }   // the horn bends up and out over the platter
      for (let i = 0; i < 18; i++) for (const inw of [1, -1]) {
        const seg = 18, ringOf = k => { const p = path[k], q = path[Math.min(18, k + 1)], o = path[Math.max(0, k - 1)], tx = q[0] - o[0], ty = q[1] - o[1], l = Math.hypot(tx, ty); return { p, r: rad[k], nx: -ty / l, ny: tx / l }; }, A = ringOf(i), B = ringOf(i + 1); g.mat(T.METAL, inw > 0 ? BRASS : [0.7, 0.4, 0.12]);
        for (let k = 0; k < seg; k++) {
          const pt = (R, q) => { const u = Math.cos(q), v = Math.sin(q), lx = R.p[0] + R.nx * R.r * u, ly = R.p[1] + R.ny * R.r * u, lz = R.r * v; return [[x + lx * c + lz * s, y + ly, z - lx * s + lz * c], [(R.nx * u * c + v * s) * inw, R.ny * u * inw, (-R.nx * u * s + v * c) * inw]]; };
          const a0 = k / seg * TAU, a1 = (k + 1) / seg * TAU, a = pt(A, a0), b = pt(A, a1), d = pt(B, a1), e = pt(B, a0); g.quad(a[0], b[0], d[0], e[0], [a[1], b[1], d[1], e[1]], [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]]);
        }
      }
    },
    radio(g, x, y, z, r) {
      const c = Math.cos(r), s = Math.sin(r), F = [s, 0, c], U = [c, 0, -s], O = (a, b, d) => [x + U[0] * a + F[0] * d, y + b, z + U[2] * a + F[2] * d];
      g.mat(T.PLUSH, WOOD.map(v => v * 0.7), 0, 4); g.box(x, y + 0.52, z, 0.62, 0.04, 0.42, r); for (const [a, d] of [[-0.27, -0.17], [0.27, -0.17], [-0.27, 0.17], [0.27, 0.17]]) { const q = O(a, 0, d); g.box(q[0], y, q[2], 0.035, 0.52, 0.035, r); }
      g.mat(T.PLUSH, WOOD, 0, 4); g.box(x, y + 0.56, z, 0.5, 0.3, 0.2, r); g.mat(T.GRILLE, [0.62, 0.48, 0.24]); g.card(O(-0.23, 0.59, 0.102), [U[0] * 0.24, 0, U[2] * 0.24], [0, 0.24, 0], F);
      g.mat(T.SIGNS, W1, 1.1, 3); g.card(O(0.03, 0.72, 0.102), [U[0] * 0.2, 0, U[2] * 0.2], [0, 0.1, 0], F, SIGN.dial); g.mat(T.PAINT, [0.9, 0.82, 0.6]); for (const a of [0.07, 0.19]) { const q = O(a, 0.62, 0.11); g.box(q[0], q[1], q[2], 0.045, 0.045, 0.03, r); }
      g.mat(T.METAL, CHROME); g.tube([O(0.2, 0.86, 0), O(0.42, 1.35, 0)], 0.004, 5);
    },
    speaker(g, x, y, z, nx, nz) {                          // a horn tannoy on a wall, facing (nx, nz)
      const r = Math.atan2(nx, nz), c = Math.cos(r), s = Math.sin(r), seg = 20, prof = [[0.05, 0.02], [0.055, 0.16], [0.09, 0.26], [0.17, 0.34], [0.24, 0.38]];
      for (const inw of [1, -1]) for (let k = 0; k + 1 < prof.length; k++) for (let i = 0; i < seg; i++) {
        g.mat(T.PAINT, inw > 0 ? [0.80, 0.84, 0.84] : [0.42, 0.46, 0.47]); const pt = (q, a) => { const lx = Math.cos(a) * q[0], ly = Math.sin(a) * q[0]; return [x + lx * c + q[1] * s, y + ly, z - lx * s + q[1] * c]; }, nn = a => [Math.cos(a) * c * inw, Math.sin(a) * inw, -Math.cos(a) * s * inw];
        const a0 = i / seg * TAU, a1 = (i + 1) / seg * TAU; g.quad(pt(prof[k], a0), pt(prof[k], a1), pt(prof[k + 1], a1), pt(prof[k + 1], a0), [nn(a0), nn(a1), nn(a1), nn(a0)], [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]]);
      }
      g.mat(T.METAL, CHROME); g.box(x + nx * 0.02, y - 0.12, z + nz * 0.02, 0.12, 0.24, 0.03, r);
    },
  };
}, true);
