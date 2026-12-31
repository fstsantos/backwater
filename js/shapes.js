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
  const crown = (y, d, h) => [[0, 1], [0.16, 1], [0.16, 0.90], [0.24, 0.87], [0.24, 0.74], [0.36, 0.69], [0.52, 0.50], [0.52, 0.43], [0.62, 0.40], [0.74, 0.29], [0.74, 0.22], [0.86, 0.20], [1, 0.10], [1, 0]].map(([a, b]) => [d * a, y - h * b]);   // many small steps, from the wall out to the ceiling

  // ---- stone -----------------------------------------------------------------------------------
  const stone = S.stone = (g, theme, k) => g.mat(T.BLOCK, (BR.STONE[theme] || W1).map(v => v * (k || 1)));
  // A flight of stone steps along a walk w (see layout.js). Each tread is a slab that sticks out a little over the riser.
  // rails: sides with a parapet, -1 and 1; a solid flight goes down to w.bed, any other has a sloping underside.
  // w.wood: of wood in this colour instead, as in the houses
  S.flight = function (g, w, theme, rails) {
    const along = w.dir < 2, neg = w.dir & 1, a0 = along ? w.x0 : w.z0, a1 = along ? w.x1 : w.z1, c0 = along ? w.z0 : w.x0, c1 = along ? w.z1 : w.x1, H = w.y1 - w.y0, n = Math.max(1, Math.round(H / 0.172)), rise = H / n, L = a1 - a0, tr = L / n, up = neg ? -1 : 1, ax = along ? 0 : 1;
    const A = u => (neg ? a1 - u : a0 + u), P = (u, y, c) => (along ? [A(u), y, c] : [c, y, A(u)]), D = (u, y, c) => (along ? [u * up, y, c] : [c, y, u * up]), slope = H / L, k = Math.hypot(1, slope), line = u => w.y0 + slope * u, under = w.t || 0.4, low = w.solid ? Math.max(w.bed === undefined ? w.y0 : w.bed, w.y0 - 14) : null, nose = 0.03, th = 0.055, stuff = k => (w.wood ? g.mat(T.WOOD, w.wood.map(v => v * (k || 1))) : stone(g, theme, k));
    // Stone has a rounded edge, and where people walk, in the middle, the edge is trodden down a finger's breadth; the dirt lies at both ends
    const bev = w.wood ? 0 : 0.012, worn = w.wood || theme === Z.MEADOW ? 0 : theme === Z.WELL ? 0.028 : 0.018, CC = worn ? [0, 0.16, 0.5, 0.84, 1].map(f => lerp(c0, c1, f)) : [c0, c1], SAG = [0, 0.5, 1, 0.5, 0].map(f => f * worn), TONE = worn ? [0.82, 1, 1, 1, 0.82] : [1, 1], UP = [0, 1, 0], OUT = D(-1, 0, 0);
    stuff();
    for (let i = 0; i < n; i++) {
      const y = w.y0 + (i + 1) * rise, u0 = i * tr, u1 = u0 + tr, v = i * 0.45 + 0.05, e = 0.004;
      for (let j = 0; j + 1 < CC.length; j++) {
        const p = CC[j], q = CC[j + 1], a = y - SAG[j], b = y - SAG[j + 1], s = TONE[j], t = TONE[j + 1], dim = w.wood ? 0.52 : 0.74;
        g.quad(P(u0 - nose + bev, a, p), P(u1, y, p), P(u1, y, q), P(u0 - nose + bev, b, q), UP, [[p, v + bev], [p, v + tr], [q, v + tr], [q, v + bev]], [s, dim * s, dim * t, t]);
        if (bev) g.quad(P(u0 - nose, a - bev, p), P(u0 - nose, b - bev, q), P(u0 - nose + bev, b, q), P(u0 - nose + bev, a, p), [OUT, OUT, UP, UP], [[p, v], [q, v], [q, v + bev], [p, v + bev]], [s, t, t, s]);
        g.quad(P(u0 - nose, y - th, p), P(u0 - nose, y - th, q), P(u0 - nose, b - bev, q), P(u0 - nose, a - bev, p), OUT, [[p, v], [q, v], [q, v + th], [p, v + th]], [0.86 * s, 0.86 * t, t, s]);
      }
      g.quad(P(u0, y - rise, c0), P(u0, y - rise, c1), P(u0, y - th, c1), P(u0, y - th, c0), D(-1, 0, 0), [[c0, v + 0.1], [c1, v + 0.1], [c1, v + 0.1 + rise], [c0, v + 0.1 + rise]], [0.78, 0.78, 0.52, 0.52]);
      g.fine = true; g.quad(P(u0 - nose, y - th, c0), P(u0, y - th, c0), P(u0, y - th, c1), P(u0 - nose, y - th, c1), [0, -1, 0], [[c0, v], [c0, v + nose], [c1, v + nose], [c1, v]], [0.6, 0.5, 0.5, 0.6]); g.fine = false;
      for (const [c, sg] of [[c0, -1], [c1, 1]]) {
        if (rails.includes(sg)) continue; const a = w.solid ? low : line(u0) - under, b = w.solid ? low : line(u1) - under;
        g.quad(P(u0, a, c), P(u1, b, c), P(u1, y, c), P(u0, y, c), D(0, 0, sg), [[A(u0), a], [A(u1), b], [A(u1), y], [A(u0), y]]);
        g.quad(P(u0 - nose, y - th, c), P(u0, y - th, c), P(u0, y - bev, c), P(u0 - nose, y - bev, c), D(0, 0, sg), [[0, v], [nose, v], [nose, v + th - bev], [0, v + th - bev]]);
        if (bev) g.quad(P(u0 - nose, y - bev, c), P(u0, y - bev, c), P(u0, y, c), P(u0 - nose + bev, y, c), D(0, 0, sg), [[0, v + th - bev], [nose, v + th - bev], [nose, v + th], [bev, v + th]]);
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
  // In the public offices a railing of steel tubes on a kerb, and round the opening the edge of the floor in the colour of the signs
  const KERB = 0.13, TUBE = [0.70, 0.72, 0.73];
  function railing(g, axis, line, a0, a1, r, open, posts) {
    const a = a0 + (posts[0] ? PT : 0), b = a1 - (posts[1] ? PT : 0), P = (u, y, o) => (axis ? [u, y, line + o] : [line + o, y, u]), bar = (y, h, w) => { if (axis) g.block(a, y, line - w, b, y + h, line + w, 'we'); else g.block(line - w, y, a, line + w, y + h, b, 'ns'); };
    for (const i of [0, 1]) { const k = i ? 1 : -1; g.mat(T.PAINT, r.band); g.wall(axis, line + k * PT, k, 0, KERB, a, b); if (open[i]) hung(g, () => { g.wall(axis, line + k * PT, k, -SLAB, 0, a, b); const p = Math.min(line, line + k * PT); if (axis) g.flat(a, p, b, p + PT, -SLAB, -1); else g.flat(p, a, p + PT, b, -SLAB, -1); }); }
    g.mat(T.PAINT, [0.86, 0.86, 0.84]); if (axis) g.flat(a, line - PT, b, line + PT, KERB, 1); else g.flat(line - PT, a, line + PT, b, KERB, 1);
    g.mat(T.METAL, TUBE); g.tube([P(a, 0.985, 0), P(b, 0.985, 0)], 0.027, 8); for (const y of [0.30, 0.46, 0.62, 0.78]) bar(y, 0.016, 0.008); const n = Math.round((a1 - a0) / 1.2); for (let i = 1; i < n; i++) { const q = P(lerp(a0, a1, i / n), KERB, 0); g.box(q[0], KERB, q[2], axis ? 0.016 : 0.05, 0.835, axis ? 0.05 : 0.016, 0, 'tb'); }
  }
  S.parapet = function (g, axis, line, a0, a1, r, open, posts) {
    if (r.band) return railing(g, axis, line, a0, a1, r, open, posts);
    const a = a0 + (posts[0] ? PT : 0), b = a1 - (posts[1] ? PT : 0), c = a0 + (posts[0] ? PC : 0), d = a1 - (posts[1] ? PC : 0);
    for (const i of [0, 1]) { const k = i ? 1 : -1; parapetFace(g, r, axis, line + k * PT, k, a, b, open[i], 0, 0); if (open[i]) { finish(g, r); hung(g, () => { const p = Math.min(line, line + k * PT), q = p + PT; if (axis) g.flat(a, p, b, q, -SLAB, -1); else g.flat(p, a, q, b, -SLAB, -1); }); } }
    stone(g, r.theme, COPING); if (axis) g.block(c, PH, line - PC, d, PH + 0.085, line + PC, 'ew'); else g.block(line - PC, PH, c, line + PC, PH + 0.085, d, 'ns');
  };
  // arm: which sides a stretch comes in from, [west, east, north, south]; open: no floor in the cell to the [north-west, north-east, south-west, south-east]
  S.post = function (g, x, z, r, arm, open) {
    if (r.band) {
      g.mat(T.PAINT, r.band); g.block(x - PT, 0, z - PT, x + PT, KERB, z + PT, 'tb'); hung(g, () => { for (const q of [0, 1, 2, 3]) if (open[q]) { const x0 = q & 1 ? x : x - PT, z0 = q & 2 ? z : z - PT; g.block(x0, -SLAB, z0, x0 + PT, 0, z0 + PT, 't'); } }); g.mat(T.PAINT, [0.86, 0.86, 0.84]); g.flat(x - PT, z - PT, x + PT, z + PT, KERB, 1);
      g.mat(T.METAL, TUBE); g.box(x, KERB, z, 0.055, 0.86, 0.055, 0, 'tb'); for (const [i, u, v] of [[0, -1, 0], [1, 1, 0], [2, 0, -1], [3, 0, 1]]) if (arm[i]) g.tube([[x, 0.985, z], [x + u * PT, 0.985, z + v * PT]], 0.027, 8); g.sphere(x, 0.985, z, 0.034, 8); return;
    }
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
    const on = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgecd', 'abc', 'abcdefg', 'abcdfg'][n], w = h * 0.52, t = h * 0.15, e = h * 0.018, m = (h - t) / 2, cut = n === 3 ? w * 0.35 : 0;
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
  // Square frames one within the other round (x, z), hanging from the ceiling at y: rows of [half width, how far down]. A frame's own normal leans the way the row runs
  const frames = (g, x, z, y, a, b) => { const [r0, d0] = a, [r1, d1] = b, w = r0 - r1, h = d1 - d0, l = Math.hypot(w, h) || 1; for (const [ux, uz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const P = (r, s, d) => [x + ux * r - uz * r * s, y - d, z + uz * r + ux * r * s]; g.quad(P(r0, -1, d0), P(r0, 1, d0), P(r1, 1, d1), P(r1, -1, d1), [ux * h / l, -w / l, uz * h / l], [[-r0, 0], [r0, 0], [r1, l], [-r1, l]]); } };
  // A lamp that has gone out: a milky pane in its frame, or, where the pane is missing, the tray with its dead tubes
  function deadPanel(g, l) {
    const { x, y, z } = l, k = Math.abs(Math.sin(l.x * 12.9 + l.z * 78.2) * 43758.5) % 1, c = p => [x + p[0], y - p[1], z + p[2]], rim = [0.44, 0.43, 0.38]; g.fine = true; g.mat(T.PAINT, rim); frames(g, x, z, y, [0.60, 0.001], [0.596, 0.020]); frames(g, x, z, y, [0.596, 0.020], [0.560, 0.020]);
    if (k < 0.6) { g.mat(T.PAINT, rim.map(v => v * 0.6)); frames(g, x, z, y, [0.560, 0.020], [0.558, 0.012]); g.mat(T.PAINT, [0.40, 0.40, 0.36]); const n = 12, w = 0.558, s = i => 0.80 + 0.26 * Math.pow(0.5 + 0.5 * Math.cos((i / n * 4 - 0.5) * Math.PI * 2), 2); for (let i = 0; i < n; i++) { const a = -w + 2 * w * i / n, b = a + 2 * w / n; g.quad(c([a, 0.012, -w]), c([b, 0.012, -w]), c([b, 0.012, w]), c([a, 0.012, w]), [0, -1, 0], [[a, -w], [b, -w], [b, w], [a, w]], [s(i), s(i + 1), s(i + 1), s(i)]); } }
    else {
      g.mat(T.PAINT, [0.34, 0.34, 0.31]); frames(g, x, z, y, [0.560, 0.020], [0.47, 0.003]); g.quad(c([-0.47, 0.003, -0.47]), c([0.47, 0.003, -0.47]), c([0.47, 0.003, 0.47]), c([-0.47, 0.003, 0.47]), [0, -1, 0], [[-0.47, -0.47], [0.47, -0.47], [0.47, 0.47], [-0.47, 0.47]]);
      for (const u of [-0.30, 0, 0.30]) { if (u === 0.30 && k > 0.8) continue; g.mat(T.PAINT, [0.62, 0.63, 0.60]); g.tube([[x + u, y - 0.021, z - 0.50], [x + u, y - 0.021, z + 0.50]], 0.017, 10); for (const e of [-1, 1]) { g.mat(T.PAINT, [0.20, 0.19, 0.17]); g.tube([[x + u, y - 0.021, z + e * 0.40], [x + u, y - 0.021, z + e * 0.47]], 0.0175, 10); g.mat(T.METAL, [0.5, 0.5, 0.48]); g.tube([[x + u, y - 0.021, z + e * 0.47], [x + u, y - 0.021, z + e * 0.515]], 0.019, 10); } }
    }
    g.fine = false;
  }
  S.LAMP = {
    panel(g, l, P, mode) {
      if (!l.on) return deadPanel(g, l); g.mat(T.PAINT, P.light, 7.9, mode); const h = 0.58; g.quad([l.x - h, l.y - 0.012, l.z - h], [l.x + h, l.y - 0.012, l.z - h], [l.x + h, l.y - 0.012, l.z + h], [l.x - h, l.y - 0.012, l.z + h], [0, -1, 0], [[-1, -1], [1, -1], [1, 1], [-1, 1]]); },
    spot(g, l) {                                           // all round lamps are seen from close below: enough corners not to be counted
      if (l.wide) {                                        // sunk into a broad white ring
        g.mat(T.PAINT, [0.98, 1.0, 0.98]); g.lathe(l.x, l.z, [[0.150, l.y - 0.009], [0.278, l.y - 0.008]], 14); g.fine = true; g.lathe(l.x, l.z, [[0.150, l.y - 0.012], [0.165, l.y - 0.030], [0.250, l.y - 0.026], [0.285, l.y - 0.010], [0.290, l.y]], 40); g.fine = false;   /* from afar a flat one does */ g.mat(T.PAINT, l.gold ? [1.27, 0.80, 0.30] : [1.1, 1.12, 1.1], 7.5); g.disc([l.x, l.y - 0.010, l.z], [0, -1, 0], 0.152, 28); return;
      }
      g.mat(T.METAL, l.gold ? BRASS : [0.9, 0.93, 0.92]); g.fine = true; g.lathe(l.x, l.z, [[0.165, l.y - 0.05], [0.205, l.y - 0.045], [0.21, l.y]], 32); g.fine = false; g.mat(T.PAINT, l.gold ? [1.27, 0.80, 0.30] : [1.1, 1.12, 1.1], 7.5); g.disc([l.x, l.y - 0.045, l.z], [0, -1, 0], 0.17, 32); },
    disc(g, l) { g.mat(T.PAINT, [1.1, 0.98, 0.76], 3.2); g.lathe(l.x, l.z, [[0, l.y - 0.13], [0.14, l.y - 0.12], [0.24, l.y - 0.08], [0.29, l.y - 0.03], [0.3, l.y]], 32, { smooth: true }); g.mat(T.METAL, [0.6, 0.56, 0.48]); g.lathe(l.x, l.z, [[0.3, l.y - 0.035], [0.33, l.y - 0.03], [0.34, l.y]], 32); },
    dome(g, l) { g.mat(T.PAINT, [1.12, 1.08, 0.86], 4.4); g.lathe(l.x, l.z, [[0, l.y - 0.19], [0.16, l.y - 0.175], [0.27, l.y - 0.115], [0.31, l.y - 0.05]], 40, { smooth: true }); g.mat(T.METAL, [0.72, 0.78, 0.82]); g.lathe(l.x, l.z, [[0.30, l.y - 0.055], [0.36, l.y - 0.052], [0.40, l.y - 0.045], [0.424, l.y - 0.028], [0.43, l.y]], 40, { smooth: true }); },
    pendant(g, l) {
      const y = l.y - 0.62; g.mat(T.METAL, [0.55, 0.55, 0.62]); g.tube([[l.x, l.y + 0.3, l.z], [l.x, y + 0.1, l.z]], 0.018, 6); g.lathe(l.x, l.z, [[0.035, y + 0.16], [0.07, y + 0.1], [0.24, y + 0.03], [0.31, y - 0.02], [0.315, y - 0.05]].reverse(), 36, { smooth: true }); g.ring([l.x, y - 0.05, l.z], [0, -1, 0], 0.25, 0.315, 36);
      g.mat(T.PAINT, [1.1, 1.05, 1.0], 6.5); g.lathe(l.x, l.z, [[0, y - 0.13], [0.13, y - 0.12], [0.22, y - 0.085], [0.27, y - 0.045]], 36, { smooth: true });
    },
    saturn(g, l) { const y = l.y - 0.72; g.mat(T.METAL, [0.55, 0.55, 0.62]); g.tube([[l.x, l.y + 0.3, l.z], [l.x, y + 0.2, l.z]], 0.018, 6); S.planet(g, l.x, y, l.z, 0.21, 22, { lamp: true }); },
    bulk(g, l) { const f = frame(l.x - l.nx * 0.06, l.z - l.nz * 0.06, l.nx, l.nz); g.mat(T.METAL, [0.4, 0.38, 0.33]); bar(g, f, -0.2, 0.2, l.y - 0.14, l.y + 0.14, 0, 0.05); g.mat(T.PAINT, [1.12, 0.96, 0.7], 4.2); bar(g, f, -0.155, 0.155, l.y - 0.095, l.y + 0.095, 0.05, 0.12); g.mat(T.METAL, [0.4, 0.38, 0.33]); for (const u of [-0.08, 0.08]) bar(g, f, u - 0.008, u + 0.008, l.y - 0.12, l.y + 0.12, 0.05, 0.135); },
    sky() {}, none() {},
  };

  // ---- windows, doors, fittings ----------------------------------------------------------------
  const VENT = [0.50, 0.43, 0.105], lit = (c, k) => c.map(v => lerp(v, 1, k) * 1.1);
  S.TRIM = {
    // An air grille: square blades one within the other, each leaning down towards the middle. The slits between them show on the far side only, as in the film
    vent(g, t) {
      const V_ = t.tint || VENT, n = 7, w = 0.596, m = 0.075, p = (w - m) / n, h = 0.014, e = 0.006; for (let i = 0; i < n; i++) { const r = w - i * p; g.mat(T.PAINT, V_); frames(g, t.x, t.z, t.y, [r, 0.002], [r - p + e, 0.002 + h]); g.mat(T.PAINT, V_.map(v => v * 0.55)); frames(g, t.x, t.z, t.y, [r - p + e, 0.002 + h], [r - p, 0.002]); }
      g.mat(T.PAINT, V_); g.quad([t.x - m, t.y - 0.002, t.z - m], [t.x + m, t.y - 0.002, t.z - m], [t.x + m, t.y - 0.002, t.z + m], [t.x - m, t.y - 0.002, t.z + m], [0, -1, 0], [[-m, -m], [m, -m], [m, m], [-m, m]]);
    },
    exit(g, t) { const f = frame(t.x, t.z, t.nx, t.nz); g.mat(T.PAINT, [0.10, 0.12, 0.11]); bar(g, f, -0.27, 0.27, t.y - 0.14, t.y + 0.14, 0, 0.06); g.mat(T.SIGNS, W1, 2.6, 3); rect(g, f, -0.25, t.y - 0.12, 0.25, t.y + 0.12, 0.064, SIGN.exit); },
    plate(g, t) { const f = frame(t.x, t.z, t.nx, t.nz); g.mat(T.PAINT, [0.2, 0.2, 0.24]); bar(g, f, -t.w / 2 - 0.02, t.w / 2 + 0.02, t.y - 0.02, t.y + t.h + 0.02, 0, 0.018); g.mat(T.SIGNS, W1, t.lit || 0, t.lit ? 3 : 0); rect(g, f, -t.w / 2, t.y, t.w / 2, t.y + t.h, 0.022, SIGN[t.sign]); },
    // a smoke alarm on the ceiling of the mint baths: a shallow dome on a plate, with a small red eye
    alarm(g, t) { g.fine = true; g.mat(T.PAINT, [0.92, 0.94, 0.92]); g.lathe(t.x, t.z, [[0.030, t.y - 0.092], [0.075, t.y - 0.086], [0.085, t.y - 0.060], [0.060, t.y - 0.050], [0.060, t.y - 0.036], [0.110, t.y - 0.032], [0.115, t.y - 0.010], [0.115, t.y]], 20); g.disc([t.x, t.y - 0.092, t.z], [0, -1, 0], 0.031, 12); g.mat(T.PAINT, [0.30, 0.33, 0.32]); g.lathe(t.x, t.z, [[0.062, t.y - 0.051], [0.062, t.y - 0.035]], 16); g.mat(T.PAINT, [1.27, 0.10, 0.06], 3.0); g.disc([t.x + 0.052, t.y - 0.089, t.z], [0, -1, 0], 0.007, 8); g.fine = false; },
    // the violet baths: piers under the ribs, a string course, and what hangs between
    pier(g, t, r) { const f = frame(t.x, t.z, t.nx, t.nz), w = t.w / 2; g.mat(r.walls[0][1], r.walls[0][2]); bar(g, f, -w, w, t.y0, t.y1, 0, t.d); if (t.cap) { g.mat(T.PAINT, [0.66, 0.63, 0.82]); bar(g, f, -w - 0.03, w + 0.03, t.y1 - 0.085, t.y1 - 0.04, 0, t.d + 0.03); bar(g, f, -w - 0.06, w + 0.06, t.y1 - 0.04, t.y1 + 0.02, 0, t.d + 0.06); } },
    course(g, t) { const f = frame(t.x, t.z, t.nx, t.nz); g.mat(T.PAINT, [0.66, 0.63, 0.82]); bar(g, f, -1.8, 1.8, t.y, t.y + 0.045, 0, 0.05); },
    switch(g, t) { const f = frame(t.x, t.z, t.nx, t.nz); g.fine = true; g.mat(T.PAINT, [0.06, 0.06, 0.08]); bar(g, f, -0.038, 0.038, t.y, t.y + 0.105, 0, 0.022); g.mat(T.PAINT, [0.30, 0.30, 0.36]); bar(g, f, -0.012, 0.012, t.y + 0.035, t.y + 0.070, 0.022, 0.034); g.fine = false; },
    conduit(g, t, r) { const f = frame(t.x, t.z, t.nx, t.nz), c = r.walls[0][2].map(v => v * 1.12); g.fine = true; g.mat(T.PAINT, c); g.tube([f.p(0, r.bed + 0.1, 0.028), f.p(0, 2.23, 0.028)], 0.016, 7); for (const y of [0.45, 1.05, 1.95]) bar(g, f, -0.032, 0.032, y, y + 0.03, 0, 0.05); g.fine = false; bar(g, f, -0.10, 0.10, 1.34, 1.62, 0, 0.075); g.fine = true; g.mat(T.PAINT, [0.09, 0.09, 0.11]); rect(g, f, -0.075, 1.52, 0.075, 1.575, 0.077); rect(g, f, -0.075, 1.43, 0.075, 1.485, 0.077); g.fine = false; },
    clock(g, t) {                                          // it has stopped at three
      const f = frame(t.x, t.z, t.nx, t.nz), R = 0.20, C = (a, q, o) => f.p(Math.sin(a) * q, t.y + Math.cos(a) * q, o), hand = (a, l, w) => { const u = [Math.sin(a), Math.cos(a)], v = [u[1], -u[0]], P = (e, s) => f.p(u[0] * e + v[0] * s, t.y + u[1] * e + v[1] * s, 0.052); g.quad(P(-0.03, -w), P(l, -w * 0.6), P(l, w * 0.6), P(-0.03, w), f.n, [[0, 0], [l, 0], [l, w], [0, w]]); };
      g.mat(T.PAINT, [1.02, 1.02, 1.0], 0.35, 3); g.disc(f.p(0, t.y, 0.045), f.n, R, 32); const ring = []; for (let i = 0; i <= 32; i++) ring.push(C(i / 32 * TAU, R, 0.03)); g.mat(T.PAINT, [0.14, 0.14, 0.18]); g.tube(ring, 0.024, 8);
      g.fine = true; g.mat(T.PAINT, [0.05, 0.05, 0.06]); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, u = [Math.sin(a), Math.cos(a)], v = [u[1], -u[0]], w = i % 3 ? 0.003 : 0.006, P = (e, s) => f.p(u[0] * e + v[0] * s, t.y + u[1] * e + v[1] * s, 0.048); g.quad(P(R * 0.76, -w), P(R * 0.90, -w), P(R * 0.90, w), P(R * 0.76, w), f.n, [[0, 0], [1, 0], [1, 1], [0, 1]]); } hand(TAU / 4, 0.092, 0.009); hand(0, 0.142, 0.006); g.fine = false;
    },
    lunette(g, t, r, m) {
      const f = frame(t.x, t.z, t.nx, t.nz), top = t.y + t.h, out = arch(t.w, t.y, top, 0.17, 8); g.mat(T.PAINT, lit(t.c, 0.45), 3.4, 3); fan(g, f, out, 0.012); m.zone = r.theme; m.fine = true; m.mat(0, lit(t.c, 0.45), 0, 8); fan(m, f, out, 0.016); m.fine = false;   // drawn with the window panes, foliage() in shaders.js; the plain light behind stays for whoever does not draw those
      g.mat(T.PAINT, [0.66, 0.66, 0.74]); g.fine = true; trim(g, f, out, 0.075, 0.07); g.fine = false; bar(g, f, -t.w / 2 - 0.09, t.w / 2 + 0.09, t.y - 0.08, t.y, 0, 0.12); g.fine = true; for (const u of [-1, 1]) bar(g, f, u * t.w / 6 - 0.012, u * t.w / 6 + 0.012, t.y, top - 0.035, 0.01, 0.035); g.fine = false;
    },
    door(g, t, r, m) {
      const f = frame(t.x, t.z, t.nx, t.nz), y = t.y, top = 2.02, c = [0.17, 0.165, 0.22]; g.mat(T.PAINT, c); bar(g, f, -0.45, 0.45, y, top, 0, 0.05); g.mat(T.PAINT, c.map(v => v * 1.35)); bar(g, f, -0.56, -0.45, y, top + 0.1, 0, 0.1); bar(g, f, 0.45, 0.56, y, top + 0.1, 0, 0.1); bar(g, f, -0.62, 0.62, top + 0.1, top + 0.19, 0, 0.15); bar(g, f, -0.45, 0.45, top, top + 0.1, 0, 0.09);
      const luck = k => Math.abs(Math.sin((f.x + t.x) * 12.9 + (f.z + t.z) * 78.2 + k * 37.7) * 43758.5) % 1; g.mat(T.PAINT, [1.10, 0.98, 0.76], 2.4, 3); rect(g, f, -0.27, 0.62, 0.27, 1.66, 0.054); g.mat(T.PAINT, [0.03, 0.03, 0.035]); rect(g, f, -0.27, 1.66, 0.27, 1.80, 0.054); rect(g, f, -0.33, 0.08, 0.33, 0.36, 0.054);
      m.zone = r.theme; m.fine = true; m.mat(0, [luck(1), luck(2), 1], 0, 7); rect(m, f, -0.27, 0.62, 0.27, 1.80, 0.058); m.fine = false;   // the room behind it: backroom() in shaders.js
      g.fine = true; g.mat(T.PAINT, c.map(v => v * 1.6)); trim(g, f, [[-0.29, 0.60], [-0.29, 1.82], [0.29, 1.82], [0.29, 0.60]], 0.05, 0.075, true, 0.05); g.mat(T.METAL, CHROME); bar(g, f, 0.36, 0.40, 0.84, 1.08, 0.05, 0.1); g.fine = false;
    },
    hoop(g, t) {
      g.mat(T.METAL, CHROME); const s = [1, -1, 1, -1][t.dir], P = (a, y) => (t.along ? [t.x + a * s, t.y + y, t.z] : [t.x, t.y + y, t.z + a * s]), pts = [P(-0.34, t.foot - t.y + 0.05), P(-0.34, 0.42)];
      for (let i = 0; i <= 12; i++) { const a = Math.PI * (1 - i / 12); pts.push(P(Math.cos(a) * 0.34, 0.62 + Math.sin(a) * 0.34)); } pts.push(P(0.34, 0)); g.tube(pts, 0.022, 10); for (const q of [P(0.34, 0)]) g.lathe(q[0], q[2], [[0.05, q[1]], [0.05, q[1] + 0.02], [0.022, q[1] + 0.03]], 12);
    },
    grip(g, t) { g.mat(T.METAL, CHROME); const f = frame(t.x, t.z, t.nx, t.nz), k = Math.sin(t.tilt), c = Math.cos(t.tilt), P = (q, o) => f.p(q * k, t.y + q * c, o); g.tube([P(-0.36, 0), P(-0.36, 0.06), P(0.36, 0.06), P(0.36, 0)], 0.014, 8); },
    // Night pool: a window between two tiled piers, flowers on the sill
    bay(g, t, r, m) {
      const f = frame(t.x, t.z, t.nx, t.nz), top = Math.min(r.ceil, 3.6), y0 = 0.98, y1 = top - 0.62, pier = r.walls[0].slice(1), base = r.bed; g.mat(T.PAINT, [0.60, 0.90, 1.28], 0.95, 3); rect(g, f, -1.4, y0, 1.4, y1, 0.015); m.zone = r.theme; m.fine = true; m.mat(0, [(t.seed % 997) / 997, y1 / 4, 1], 0, 9); rect(m, f, -1.4, y0, 1.4, y1, 0.02); m.fine = false;   // a niche with the sun in it: niche() in shaders.js
      g.mat(T.PAINT, [0.10, 0.20, 0.30]); trim(g, f, [[-1.4, y0], [-1.4, y1], [1.4, y1], [1.4, y0]], 0.05, 0.05, true);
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
    glass(g, t, r, m) {
      const f = frame(t.x, t.z, t.nx, t.nz), y0 = 0.22, y1 = Math.min(r.ceil - 0.42, 3.0); g.mat(T.MOSAIC, [1.25, 1.10, 1.09], 2.6, 3); rect(g, f, -1.8, y0, 1.8, y1, 0.012); m.zone = r.theme; m.fine = true; m.mat(0, [Math.abs(Math.sin((f.x + t.x) * 3.1 + (f.z + t.z) * 5.7)), Math.abs(Math.sin((f.x + t.x) * 7.3 - (f.z + t.z) * 2.9)), 1], 0, 10); rect(m, f, -1.8, y0, 1.8, y1, 0.016); m.fine = false;   // dazzle() in shaders.js
      g.mat(T.PAINT, [0.94, 0.90, 0.89]); bar(g, f, -1.8, 1.8, y0 - 0.12, y0, 0, 0.07); bar(g, f, -1.8, 1.8, y1, y1 + 0.12, 0, 0.07); g.fine = true; for (const u of [-1.8, -0.6, 0.6]) bar(g, f, u - 0.02, u + 0.02, y0, y1, 0, 0.045, 'tb'); g.fine = false;
    },
    // Mint baths: the glass door to a stairwell, a threshold just above the water, and beside it a little white box with a lamp in it
    hatch(g, t, r, m) {
      const f = frame(t.x, t.z, t.nx, t.nz), y0 = 0.10, y1 = 2.08, w = 0.74, PALE = [0.90, 0.93, 0.89], luck = k => Math.abs(Math.sin((f.x + t.x) * 3.7 + (f.z + t.z) * 6.1 + k * 2.3) * 971.3) % 1; g.mat(T.PAINT, [1.10, 0.80, 0.70], 1.1, 3); rect(g, f, -w, y0, w, y1, 0.012); m.zone = r.theme; m.fine = true; m.mat(0, [luck(1), luck(2), 1], 0, 11); rect(m, f, -w, y0, w, y1, 0.016); m.fine = false;   // landing() in shaders.js
      g.mat(T.PAINT, PALE); trim(g, f, [[-w, y0], [-w, y1], [w, y1], [w, y0]], 0.10, 0.07); S.stone(g, Z.MINT); bar(g, f, -w - 0.14, w + 0.14, y0 - 0.5, y0, 0, 0.24); g.fine = true; g.mat(T.METAL, CHROME); bar(g, f, -0.018, 0.018, y0, y1 - 0.04, 0.02, 0.05); for (const u of [-0.10, 0.10]) { g.tube([f.p(u, 0.92, 0.03), f.p(u, 0.92, 0.085), f.p(u, 1.32, 0.085), f.p(u, 1.32, 0.03)], 0.011, 8); }
      g.mat(T.PAINT, PALE); bar(g, f, -1.24, -1.11, 1.46, 1.63, 0, 0.045); g.mat(T.PAINT, [0.10, 1.27, 0.40], 2.2, 3); rect(g, f, -1.19, 1.585, -1.16, 1.60, 0.047); g.fine = false;
    },
    // White corridors: a round-headed window onto the clouds
    skylight(g, t) {
      const f = frame(t.x, t.z, t.nx, t.nz), top = t.y + t.h, out = arch(t.w, t.y, top, 0.62, 14); g.mat(T.SKY, W1, 0.98, 3); fan(g, f, out, 0.012); g.mat(T.PAINT, [0.86, 0.86, 0.80]); trim(g, f, out, 0.16, 0.10); g.fine = true; trim(g, f, arch(t.w - 0.16, t.y, top - 0.08, 0.6, 14), 0.05, 0.05); g.fine = false; bar(g, f, -t.w / 2 - 0.2, t.w / 2 + 0.2, t.y - 0.13, t.y, 0, 0.2);
      g.mat(T.PAINT, [0.80, 0.80, 0.75]); trim(g, f, [[-t.w / 2, 0.2], [-t.w / 2, t.y - 0.25], [t.w / 2, t.y - 0.25], [t.w / 2, 0.2]], 0.045, 0.03, true);
    },
    // White corridors: panelling with a round-headed door in the middle
    panels(g, t, r) {
      const f = frame(t.x, t.z, t.nx, t.nz), y0 = r.k ? 0 : r.bed, h = Math.min(r.ceil, 4.2), top = Math.min(3.0, h - 0.75), w = r.walls[0][2], lite = w.map(v => v * 1.08), dark = w.map(v => v * 0.70); g.span = [y0, r.ceil];
      g.mat(T.PAINT, lite); trim(g, f, arch(1.42, y0, top, 0.71, 16), 0.13, 0.075); g.fine = true; trim(g, f, arch(1.12, y0, top - 0.17, 0.56, 14), 0.035, 0.045); g.fine = false; g.mat(T.PAINT, dark); fan(g, f, arch(1.05, y0, top - 0.2, 0.52, 12), 0.006);
      g.fine = true; g.mat(T.PAINT, lite); trim(g, f, [[-0.38, 0.2], [-0.38, 0.95], [0.38, 0.95], [0.38, 0.2]], 0.03, 0.03, true); trim(g, f, arch(0.76, 1.12, top - 0.36, 0.36, 13), 0.03, 0.03, true); g.fine = false;
      for (const s of [-1, 1]) { g.fine = true; trim(g, f, [[s * 0.98 - 0.13, 0.2], [s * 0.98 - 0.13, top - 0.2], [s * 0.98 + 0.13, top - 0.2], [s * 0.98 + 0.13, 0.2]], 0.028, 0.03, true); g.fine = false; bar(g, f, s * 1.36 - 0.17, s * 1.36 + 0.17, y0, h - 0.52, 0, 0.06); g.fine = true; for (const u of [-0.07, 0, 0.07]) bar(g, f, s * 1.36 + u - 0.017, s * 1.36 + u + 0.017, 0.4, h - 0.8, 0.06, 0.078, 'tb'); g.fine = false; bar(g, f, s * 1.36 - 0.21, s * 1.36 + 0.21, h - 0.62, h - 0.5, 0, 0.1); }
      cornice(g, f, -1.8 + (t.on && t.on[0] ? 0 : HALF), 1.8 - (t.on && t.on[1] ? 0 : HALF), crown(h, 0.26, 0.46)); if (t.ringed) { const c = f.p(0, top - 0.62, 0.07); S.planet(g, c[0], c[1], c[2], 0.075, 14, { brass: true, lean: 0.3 * (f.nx || f.nz) }); } else if (t.knob) { g.mat(T.METAL, BRASS); g.fine = true; bar(g, f, 0.40, 0.435, 0.92, 1.06, 0.04, 0.10); g.mat(T.PAINT, [0.05, 0.05, 0.045]); const o = []; for (let i = 0; i < 20; i++) o.push([Math.cos(i / 20 * TAU) * 0.13, top - 0.62 + Math.sin(i / 20 * TAU) * 0.2]); fan(g, f, o, 0.04); g.mat(T.PAINT, lite); trim(g, f, o, 0.04, 0.06, true); g.fine = false; }
    },
    sunlit() { /* only a patch of light: build.js paints it */ },
    // The same wall where a door goes through it
    flank(g, t, r) {
      const f = frame(t.x, t.z, t.nx, t.nz), y0 = r.k ? 0 : r.bed, h = Math.min(r.ceil, 4.2), lite = r.walls[0][2].map(v => v * 1.08); g.span = [y0, r.ceil]; g.mat(T.PAINT, lite);
      for (const s of [-1, 1]) { bar(g, f, s * 1.40 - 0.13, s * 1.40 + 0.13, y0, h - 0.52, 0, 0.06); bar(g, f, s * 1.40 - 0.17, s * 1.40 + 0.17, h - 0.62, h - 0.5, 0, 0.1); g.fine = true; for (const u of [-0.05, 0.05]) bar(g, f, s * 1.40 + u - 0.017, s * 1.40 + u + 0.017, y0 + 0.4, h - 0.8, 0.06, 0.078, 'tb'); g.fine = false; }
      cornice(g, f, -1.8 + (t.on && t.on[0] ? 0 : HALF), 1.8 - (t.on && t.on[1] ? 0 : HALF), crown(h, 0.26, 0.46));
    },
    // An old gilded sconce, as in the film (video3 025s): a long plate that runs out into a point above and below, slender arms, tall candles
    sconce(g, t) {
      const f = frame(t.x, t.z, t.nx, t.nz), OLD = [0.62, 0.40, 0.14], DIM = [0.44, 0.27, 0.085], o = []; for (let i = 0; i < 20; i++) { const a = i / 20 * TAU, c = Math.cos(a), q = Math.sin(a), k = Math.pow(Math.abs(q), 5); o.push([c * 0.052 * (1 - 0.35 * Math.abs(q)), t.y - 0.07 + q * 0.155 + Math.sign(q) * k * 0.075]); }
      g.mat(T.METAL, DIM); fan(g, f, o, 0.085); g.fine = true; g.mat(T.METAL, OLD); trim(g, f, o, 0.018, 0.098, true); { const c = f.p(0, t.y - 0.07, 0.10); g.mat(T.METAL, OLD); g.sphere(c[0], c[1], c[2], 0.026, 10); for (const s of [-1, 1]) { const e = f.p(0, t.y - 0.07 + s * 0.245, 0.09); g.sphere(e[0], e[1], e[2], 0.011, 8); } }
      for (const s of [-1, 0, 1]) {
        const reach = s ? 0.18 : 0.02, up = s ? 0.02 : 0.15, out = s ? 0.10 : 0.17, n = 12, pts = []; for (let i = 0; i <= n; i++) { const a = i / n, b = Math.sin(a * Math.PI); pts.push(f.p(s * reach * Math.pow(a, 0.8), t.y - 0.07 - b * 0.065 + up * a * a, 0.10 + out * Math.sin(a * Math.PI / 2))); } g.mat(T.METAL, OLD); g.tube(pts, v => 0.0105 - 0.003 * v, 8);
        const e = pts[n], q = e[1]; g.lathe(e[0], e[2], [[0.006, q - 0.022], [0.012, q - 0.012], [0.016, q - 0.002], [0.036, q + 0.010], [0.038, q + 0.016], [0.018, q + 0.018], [0.016, q + 0.042], [0.013, q + 0.044]], 26); g.mat(T.PAINT, [1.02, 0.93, 0.74]); g.lathe(e[0], e[2], [[0.0105, q + 0.04], [0.0095, q + 0.19], [0, q + 0.194]], 12); g.fine = false;
        g.mat(T.PAINT, [1.27, 0.83, 0.32], 7.9); g.lathe(e[0], e[2], [[0.002, q + 0.196], [0.0105, q + 0.212], [0.012, q + 0.222], [0.007, q + 0.243], [0, q + 0.268]], 6, { smooth: true }); g.fine = true;
      }
      g.fine = false;
    },
    // The inside of a cell that is solid but for a channel 1.5 m wide
    tunnel(g, t, r) {
      const a = 0.75, h = r.ceil, m = r.walls[0].slice(1), e = 1.8, x = t.x, z = t.z, W = (axis, at, sg, p, q) => { if (q - p < 0.01) return; g.mat(m[0], m[1]); g.wall(axis, at, sg, -0.02, h + 0.02, p, q); if (r.base) { g.fine = true; g.mat(T.PAINT, r.base[1]); g.wall(axis, at + sg * 0.02, sg, 0, r.base[0], p, q); if (axis) g.flat(p, Math.min(at, at + sg * 0.02), q, Math.max(at, at + sg * 0.02), r.base[0], 1); else g.flat(Math.min(at, at + sg * 0.02), p, Math.max(at, at + sg * 0.02), q, r.base[0], 1); if (r.base[2]) { const y = r.base[0], c = at + sg * 0.034; g.mat(T.PAINT, [0.46, 0.40, 0.055]); g.wall(axis, c, sg, y - 0.045, y + 0.004, p, q); if (axis) g.flat(p, Math.min(at, c), q, Math.max(at, c), y + 0.004, 1); else g.flat(Math.min(at, c), p, Math.max(at, c), q, y + 0.004, 1); } g.fine = false; } };
      if (!t.open[0]) W(0, x - a, 1, z - a, z + a); else { W(1, z - a, 1, x - e, x - a); W(1, z + a, -1, x - e, x - a); } if (!t.open[1]) W(0, x + a, -1, z - a, z + a); else { W(1, z - a, 1, x + a, x + e); W(1, z + a, -1, x + a, x + e); }
      if (!t.open[2]) W(1, z - a, 1, x - a, x + a); else { W(0, x - a, 1, z - e, z - a); W(0, x + a, -1, z - e, z - a); } if (!t.open[3]) W(1, z + a, -1, x - a, x + a); else { W(0, x - a, 1, z + a, z + e); W(0, x + a, -1, z + a, z + e); }
      g.mat(r.sill[0], r.sill[1]); const o = a + 0.02; g.flat(x - (t.open[0] ? e : o), z - o, x + (t.open[1] ? e : o), z + o, h, -1); if (t.open[2]) g.flat(x - o, z - e, x + o, z - a, h, -1); if (t.open[3]) g.flat(x - o, z + a, x + o, z + e, h, -1);   // a little into the walls, and the walls a little past it: no light through the joints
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
    const roof = (u, v, y, r, h) => {                      // a tent of eight broad flat panels, yellow and purple by turns, with a red hem and red seams (video2 055s)
      const q = W(u, v), n = 8, rim = [], top = [q[0], y + h, q[1]]; for (let i = 0; i < n; i++) {
        const a = (i + 0.5) / n * TAU, b = (i + 1.5) / n * TAU, m = (a + b) / 2, A = [q[0] + Math.cos(a) * r, y, q[1] + Math.sin(a) * r], B = [q[0] + Math.cos(b) * r, y, q[1] + Math.sin(b) * r], f = r * Math.cos(Math.PI / n), k = Math.hypot(h, f); rim.push(A);
        for (const d of [1, -1]) { const N = [Math.cos(m) * h / k * d, f / k * d, Math.sin(m) * h / k * d], M_ = [(A[0] + B[0]) / 2, y, (A[2] + B[2]) / 2]; g.mat(T.PLUSH, (i & 1 ? PUR : YEL).map(e => e * (d > 0 ? 1 : 0.62)), 0, 4); g.quad(A, M_, B, top, N, [[0, 0], [0.5, 0], [1, 0], [0.5, 1]], d > 0 ? null : [1, 1, 1, 0.55]); }
        const flap = (P_, Q_) => { const nn = [Math.cos(m), 0, Math.sin(m)]; for (const d of [1, -1]) g.quad(P_, Q_, [Q_[0], y - 0.11, Q_[2]], [P_[0], y - 0.11, P_[2]], nn.map(e => e * d), [[0, 1], [1, 1], [1, 0], [0, 0]], d > 0 ? null : [0.7, 0.7, 0.7, 0.7]); }; g.mat(T.PLUSH, RED, 0, 4); flap(A, B);   // the hem hangs down a hand's breadth
        g.tube([[A[0], y + 0.004, A[2]], top], 0.014, 6);
      }
      rim.push(rim[0], rim[1]); g.mat(T.PLUSH, RED, 0, 4); g.tube(rim, 0.026, 8); g.mat(T.PLUSH, YEL, 0, 4); g.sphere(q[0], y + h + 0.03, q[1], 0.07, 12); for (const k of [1, -1]) g.ring([q[0], y + h + 0.03, q[1]], [0.29 * k, 0.94 * k, 0.18 * k], 0.095, 0.15, 24);
    };
    const deck = (u0, u1, v0, v1, y, col) => { const a = W(u0, v0), b = W(u1, v1); g.mat(T.PLUSH, col, 0, 4); g.block(Math.min(a[0], b[0]), y - 0.1, Math.min(a[1], b[1]), Math.max(a[0], b[0]), y, Math.max(a[1], b[1])); };
    const fence = (a, b, y) => { g.mat(T.PLUSH, RAIL, 0, 4); const A = P(a[0], y, a[1]), B = P(b[0], y, b[1]), at = k => [lerp(A[0], B[0], k), 0, lerp(A[2], B[2], k)]; g.tube([[A[0], y + 0.72, A[2]], [B[0], y + 0.72, B[2]]], 0.026, 8); g.fine = true; g.tube([[A[0], y + 0.08, A[2]], [B[0], y + 0.08, B[2]]], 0.016, 6); const n = Math.max(2, Math.round(Math.hypot(A[0] - B[0], A[2] - B[2]) / 0.13)); for (let i = 1; i < n; i++) { const q = at(i / n); g.tube([[q[0], y + 0.08, q[2]], [q[0], y + 0.72, q[2]]], 0.009, 5); } g.fine = false; };
    for (const [u, v] of [[-1.3, -0.7], [-1.3, 0.7], [0.1, -0.7], [0.1, 0.7]]) post(u, v, lo + 1.62, 0.055); for (const [u, v] of [[1.2, -0.9], [1.2, 0.9], [3.0, -0.9], [3.0, 0.9]]) post(u, v, hi + 1.66, 0.06);
    deck(-1.35, 0.15, -0.75, 0.75, lo, RED); deck(1.15, 3.05, -0.95, 0.95, hi, BLUE); roof(-0.6, 0, lo + 1.6, 1.20, 0.80); roof(2.1, 0, hi + 1.62, 1.60, 0.83);   // its top ends a finger's breadth under the painted sky, 5 m above the storey
    fence([-1.3, 0.7], [-0.92, 0.7], lo); fence([-0.02, 0.7], [0.1, 0.7], lo); fence([1.2, 0.9], [2.0, 0.9], hi); fence([3.0, 0.1], [3.0, 0.9], hi); fence([1.2, -0.9], [1.62, -0.9], hi); fence([2.58, -0.9], [3.0, -0.9], hi);
    // slides: tubes wound around a post, in rings of colour
    const spiral = (u, v, R, y1, a0, turns, sg, cols, gap) => { const n = Math.round(turns * 40), pts = []; for (let i = 0; i <= n; i++) { const k = i / n, a = a0 + sg * k * turns * TAU; pts.push(P(u + Math.cos(a) * R, y1 - (y1 - (y0 + 0.42)) * k, v + Math.sin(a) * R)); } const e = pts[n], d = pts[n - 1], l = Math.hypot(e[0] - d[0], e[2] - d[2]); for (let i = 1; i < 5; i++) pts.push([e[0] + (e[0] - d[0]) / l * i * 0.3, e[1] - 0.02 * i, e[2] + (e[2] - d[2]) / l * i * 0.3]);
      const seg = Math.ceil(pts.length / cols.length); cols.forEach((col, i) => { const part = pts.slice(i * seg, Math.min(pts.length, (i + 1) * seg + 1)); if (part.length < 2) return; g.mat(T.PLUSH, col, 0, 4); g.tube(part, 0.37, 28); g.mat(T.PLUSH, col.map(q => q * 0.5), 0, 4); g.tube(pts, 0.34, 24, { inward: true, from: i * seg, to: Math.min(pts.length - 1, (i + 1) * seg) });
        const way = (a, b) => { const d = [0, 1, 2].map(q => b[q] - a[q]), l = Math.hypot(...d); return d.map(q => q / l); }, z = pts.length - 1, at = i * seg; g.mat(T.PLUSH, col, 0, 4);   // a flange over every joint and a rolled lip at both mouths
        if (!i) g.spin(pts[0], way(pts[0], pts[1]), [[0, 0.335], [0, 0.405], [0.07, 0.405], [0.09, 0.368]], 32); else g.spin(pts[at], way(pts[at - 1], pts[at + 1]), [[-0.085, 0.366], [-0.065, 0.402], [0.065, 0.402], [0.085, 0.366]], 32);
        if ((i + 1) * seg >= z) g.spin(pts[z], way(pts[z - 1], pts[z]), [[-0.09, 0.368], [-0.07, 0.405], [0, 0.405], [0, 0.335]], 32); });
      const q = W(u, v); g.mat(T.PLUSH, BLUE, 0, 4); g.lathe(q[0], q[1], [[0.05, y0 - 0.4], [0.05, y1 + 0.2]], 8); for (let i = 9; i < n; i += 14) { const p = pts[i], k = 1 - 0.35 / R; g.tube([[q[0], p[1], q[1]], [lerp(q[0], p[0], k), p[1], lerp(q[1], p[2], k)]], 0.022, 6); } };
    spiral(3.05, -1.75 + 3.2, 1.0, hi + 0.42, -Math.PI / 2 - 0.35, 1.55, 1, [CYAN, CYAN, GRN, YEL, ORG, RED, RED]); spiral(-0.65, 1.95, 0.98, lo + 0.42, -Math.PI / 2 + 0.2, 0.86, -1, [CYAN, CYAN, GRN, YEL, RED]);
    // Yellow railings on both sides of both flights of steps (video2 055s)
    const rail = (u0, u1, ya, yb, v) => { g.mat(T.PLUSH, RAIL, 0, 4); const n = Math.round((u1 - u0) / 0.13), at = (k, h) => P(lerp(u0, u1, k), lerp(ya, yb, k) + h, v); g.tube([at(0, 0.78), at(1, 0.78)], 0.026, 8); for (const k of [0, 1]) g.tube([at(k, k ? 0 : -0.1), at(k, 0.78)], 0.026, 8); g.fine = true; g.tube([at(0, 0.16), at(1, 0.16)], 0.016, 6); for (let i = 1; i < n; i++) g.tube([at(i / n, 0.16), at(i / n, 0.78)], 0.009, 5); g.fine = false; };
    for (const v of [-0.565, 0.565]) rail(-3.22, -1.42, y0 + 0.08, lo, v); for (const v of [-0.465, 0.465]) rail(0.20, 1.10, lo + 0.05, hi, v);
    // The open slide, in orange: a trough of one piece with rolled edges, one wave in it, running out flat above the grass. It stays within a hand's breadth of the straight way the feet take (tower() in dress.js)
    const LEN = 2.65, way = k => { const q = Math.min(k, 1); return y0 + 0.15 + (hi - y0 - 0.15) * (1 - q) + 0.085 * Math.sin(q * TAU) * smooth(0, 0.12, q) - 0.03 * smooth(0.9, 1, q); }, SEC = [[-0.475, 0.225], [-0.500, 0.262], [-0.470, 0.290], [-0.435, 0.265], [-0.425, 0.12], [-0.385, 0.035], [-0.29, 0], [0, -0.004], [0.29, 0], [0.385, 0.035], [0.425, 0.12], [0.435, 0.265], [0.470, 0.290], [0.500, 0.262], [0.475, 0.225]], K = 26, END = 1.17;
    const at_ = (k, j, d) => { const e = 0.01, m = SEC.length - 1, sl = (way(Math.min(k + e, END)) - way(Math.max(k - e, 0))) / (2 * e * LEN), a = SEC[Math.max(0, j - 1)], b = SEC[Math.min(m, j + 1)], tu = b[0] - a[0], th = b[1] - a[1], l = Math.hypot(tu, th) || 1, h = Math.hypot(1, sl), nu = -th / l, nh = tu / l, N = [nu, nh / h, nh * sl / h]; const lift = smooth(1, END, k) * 0.02, p = P(2.1 + SEC[j][0] - nu * d, way(k) + SEC[j][1] + lift - N[1] * d, -0.95 - LEN * k - N[2] * d), q = W(N[0], N[2]); return [p, [q[0] - t.x, N[1], q[1] - t.z]]; };
    g.mat(T.PLUSH, ORG, 0, 4); for (const d of [0, 0.022]) for (let i = 0; i < K; i++) for (let j = 0; j + 1 < SEC.length; j++) { const a = i / K * END, b = (i + 1) / K * END, q = [at_(a, j, d), at_(b, j, d), at_(b, j + 1, d), at_(a, j + 1, d)]; g.quad(q[0][0], q[1][0], q[2][0], q[3][0], q.map(e => (d ? e[1].map(v => -v) : e[1])), [[0, 0], [1, 0], [1, 1], [0, 1]], d ? [0.6, 0.6, 0.6, 0.6] : null); }
    { const lip = []; for (let j = 3; j < SEC.length - 3; j++) lip.push(at_(END, j, 0.008)[0]); g.tube(lip, 0.022, 8); g.mat(T.PLUSH, BLUE, 0, 4); for (const e of [-0.36, 0.36]) g.tube([P(2.1 + e, y0 - 0.4, -0.95 - LEN * 0.80), P(2.1 + e, way(0.80) - 0.02, -0.95 - LEN * 0.80)], 0.032, 8); }
  };
  // The merry-go-round, about its own axis
  S.wheel = function (ringed) {
    const g = new BR.Geo(9000), C = [[1.0, 0.08, 0.06], [0.05, 0.62, 1.0], [0.35, 0.95, 0.10], [0.05, 0.80, 0.95], [1.0, 0.10, 0.30], [0.95, 0.88, 0.05]], n = 72; g.zone = Z.MEADOW; g.span = [-9, 30];
    const p = (q, r, y) => [Math.cos(q) * r, y, Math.sin(q) * r], EDGE = [[1.660, 0.340], [1.690, 0.336], [1.706, 0.322], [1.712, 0.300], [1.712, 0.230], [1.704, 0.208], [1.680, 0.198]], slant = EDGE.map((e, k) => { const a = EDGE[Math.max(0, k - 1)], b = EDGE[Math.min(EDGE.length - 1, k + 1)], l = Math.hypot(a[1] - b[1], b[0] - a[0]); return [(a[1] - b[1]) / l, (b[0] - a[0]) / l]; });      // six boards with a rounded edge
    for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, col = C[Math.floor(i / n * 6)], N = (q, k) => [Math.cos(q) * slant[k][0], slant[k][1], Math.sin(q) * slant[k][0]]; g.mat(T.PLUSH, col, 0, 4); g.quad(p(a, 0, 0.34), p(a, 1.66, 0.34), p(b, 1.66, 0.34), p(b, 0, 0.34), [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]); if (ringed) g.mat(T.PLUSH, [0.08, 0.42, 0.85], 0, 4);
      for (let k = 0; k + 1 < EDGE.length; k++) g.quad(p(a, ...EDGE[k + 1]), p(b, ...EDGE[k + 1]), p(b, ...EDGE[k]), p(a, ...EDGE[k]), [N(a, k + 1), N(b, k + 1), N(b, k), N(a, k)], [[0, 0], [1, 0], [1, 1], [0, 1]]); g.quad(p(a, 1.68, 0.198), p(b, 1.68, 0.198), p(b, 0.3, 0.12), p(a, 0.3, 0.12), [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]); }
    if (!ringed) {                                         // small raised lozenges, turned this way and that, so that no foot slips; a screw at each end of every joint
      g.fine = true; for (let k = 0; k < 11; k++) { const r = 0.42 + k * 0.112, m = Math.round(TAU * r / 0.118 / 6) * 6; for (let i = 0; i < m; i++) { const a = (i + 0.5) / m * TAU, at = Math.floor(a / TAU * 6), gap = Math.abs(a / TAU * 6 - at - 0.5); if ((0.5 - gap) * TAU / 6 * r < 0.055 || Math.abs(r - 1.5) < 0.07 && Math.abs(((a / TAU * 8) % 1) - 0.5) < 0.30) continue; const c = Math.cos(a), q = Math.sin(a), t = (i + k) & 1 ? 0.7 : -0.7, u = [c * Math.cos(t) - q * Math.sin(t), q * Math.cos(t) + c * Math.sin(t)], w = [-u[1], u[0]], x = c * r, z = q * r, P = (e, h, y) => [x + u[0] * e + w[0] * h, y, z + u[1] * e + w[1] * h]; g.mat(T.PLUSH, C[at].map(v => Math.min(1.15, v * 0.80 + 0.13)), 0, 4);
        for (const h of [1, -1]) g.quad(P(-0.034, 0, 0.3445), P(0.034, 0, 0.3445), P(0.010, 0.0105 * h, 0.3403), P(-0.010, 0.0105 * h, 0.3403), [w[0] * h * 0.35, 0.94, w[1] * h * 0.35], [[0, 0], [1, 0], [1, 1], [0, 1]]); } }
      g.mat(T.METAL, [0.62, 0.63, 0.64]); for (let i = 0; i < 6; i++) for (const e of [-1, 1]) for (const r of [0.38, 0.95, 1.58]) { const a = i / 6 * TAU + e * 0.040 / r, c = p(a, r, 0.340); g.lathe(c[0], c[2], [[0.0125, 0.3402], [0.0110, 0.3440], [0, 0.3450]], 8); } g.fine = false;
    }
    if (ringed) { for (const [a, b, t] of [[0.55, 0.86, [0.40, 0.32, 0.21]], [0.86, 1.30, [1.05, 0.86, 0.55]], [1.30, 1.38, [0.10, 0.085, 0.06]], [1.38, 1.665, [0.82, 0.68, 0.46]]]) { g.mat(T.PLUSH, t, 0, 4); g.ring([0, 0.345, 0], [0, 1, 0], a, b, 72); } S.planet(g, 0, 0.46, 0, 0.60, 26, { bare: true, lean: 0 }); }   // some of them are Saturn, and the riders go round in the rings
    else { g.mat(T.PLUSH, [0.96, 0.96, 0.94], 0, 4); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, c = Math.cos(a), q = Math.sin(a), w = 0.013; g.quad([-q * w + c * 0.2, 0.343, c * w + q * 0.2], [q * w + c * 0.2, 0.343, -c * w + q * 0.2], [q * w + c * 1.7, 0.343, -c * w + q * 1.7], [-q * w + c * 1.7, 0.343, c * w + q * 1.7], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]); } g.lathe(0, 0, [[0.24, 0.34], [0.24, 0.365], [0.10, 0.385], [0, 0.387]], 24); }   // pale joints between the six boards, as in the film
    g.mat(T.PLUSH, [0.08, 0.42, 0.85], 0, 4); g.lathe(0, 0, [[0.3, -0.4], [0.3, 0.15]], 16); g.mat(T.PLUSH, [0.92, 0.95, 0.05], 0, 4);
    for (let i = 0; i < 8; i++) {                          // eight hoops to hold on to, their feet in round plates
      const a = (i + 0.5) / 8 * TAU, e = 0.21, p = (q, r, y) => [Math.cos(q) * r, y, Math.sin(q) * r], pts = [p(a - e, 1.5, 0.34), p(a - e, 1.5, 0.75), p(a - e, 1.5, 1.08)]; for (let k = 1; k < 10; k++) { const b = Math.PI * (1 - k / 10), x = Math.sign(Math.cos(b)) * Math.pow(Math.abs(Math.cos(b)), 0.55), y = Math.pow(Math.sin(b), 0.55); pts.push(p(a + e * x, 1.5 - 0.03 * y, 1.08 + 0.19 * y)); } pts.push(p(a + e, 1.5, 1.08), p(a + e, 1.5, 0.75), p(a + e, 1.5, 0.34)); g.tube(pts, 0.026, 10);
      for (const k of [-1, 1]) { const f = p(a + e * k, 1.5, 0.34); g.lathe(f[0], f[2], [[0.062, 0.34], [0.062, 0.356], [0.030, 0.364]], 14); }
    }
    return g.done();
  };

  // ---- what stands alone in the grass of the playground, far from the tower -----------------------
  // p: kind, x, y, z, turn, seed. a: along the thing, b: across it, y: above the grass
  const GLOSS = [[1.0, 0.09, 0.06], [0.97, 0.80, 0.04], [0.05, 0.40, 0.95], [0.10, 0.70, 0.20], [1.0, 0.42, 0.04], [0.60, 0.12, 0.85]];
  // The seat of a swing, or what it hangs from, from its bar at 0 downwards, the bar along x. plank: wood on ropes, 1.56 m long, in the gardens; belt: rubber on chains, 1.75 m, on the playground
  S.hung = function (look, part) {
    const g = new BR.Geo(900), wood = look === 'plank', len = wood ? 1.56 : 1.75, w = wood ? 0.21 : 0.24; g.zone = Z.MEADOW; g.span = [-9, 30];
    if (part === 'ropes') {
      if (wood) {                                          // two strands laid round each other, a knot under the seat
        g.mat(T.PAINT, [0.46, 0.33, 0.21]); const n = 92; for (const k of [-1, 1]) { for (const e of [0, Math.PI]) g.tube(Array.from({ length: n + 1 }, (_, i) => { const a = i * 1.62 + e; return [k * w + 0.0042 * Math.cos(a), lerp(-0.035, -len - 0.03, i / n), 0.0042 * Math.sin(a)]; }), 0.0052, 4); g.sphere(k * w, -len - 0.040, 0, 0.0155, 8); g.tube([[k * w, -len - 0.045, 0], [k * w + 0.004, -len - 0.075, 0.003]], t => 0.006 + 0.004 * t, 5); } return g.done();
      }
      g.mat(T.METAL, [0.60, 0.61, 0.62]); const end = len - 0.105, n = Math.round((end - 0.040) / 0.0335); for (const k of [-1, 1]) {      // link by link, every other one turned
        for (let i = 0; i <= n; i++) { const y = -lerp(0.050, end, i / n), o = []; for (let j = 0; j <= 7; j++) { const a = j / 7 * TAU, c = Math.cos(a) * 0.0098, q = Math.sin(a) * 0.0215; o.push(i & 1 ? [k * w, y + q, c] : [k * w + c, y + q, 0]); } g.tube(o, 0.0030, 3); }
        for (const e of [-1, 1]) g.tube([[k * w, -end - 0.012, 0], [k * (w + 0.002), -len + 0.002, e * 0.070]], 0.0042, 6); g.tube([[k * (w + 0.002), -len + 0.002, -0.074], [k * (w + 0.002), -len + 0.002, 0.074]], 0.0042, 6);
      } return g.done();
    }
    if (wood) { g.mat(T.WOOD, [0.74, 0.47, 0.27]); g.box(0, -len - 0.021, 0, 0.48, 0.020, 0.17); g.box(0, -len - 0.025, 0, 0.472, 0.028, 0.162); g.mat(T.PAINT, [0.10, 0.065, 0.045]); for (const k of [-1, 1]) g.disc([k * w, -len + 0.0036, 0], [0, 1, 0], 0.0125, 10); return g.done(); }      // its edges are taken off
    g.mat(T.PAINT, [0.055, 0.055, 0.06]); const n = 12, hw = 0.085, t = 0.022, P = (i, y, z) => { const u = i / n * 2 - 1; return [u * w, -len - 0.045 * (1 - u * u) - y, z]; };
    for (let i = 0; i < n; i++) { const f = (a, b, c, d, m) => g.quad(a, b, c, d, m, [[0, 0], [0.06, 0], [0.06, 0.17], [0, 0.17]]); f(P(i, 0, -hw), P(i + 1, 0, -hw), P(i + 1, 0, hw), P(i, 0, hw), [0, 1, 0]); f(P(i, t, -hw), P(i + 1, t, -hw), P(i + 1, t, hw), P(i, t, hw), [0, -1, 0]); for (const k of [-1, 1]) f(P(i, 0, k * hw), P(i + 1, 0, k * hw), P(i + 1, t, k * hw), P(i, t, k * hw), [0, 0, k]); }
    for (const [i, k] of [[0, -1], [n, 1]]) g.quad(P(i, 0, -hw), P(i, 0, hw), P(i, t, hw), P(i, t, -hw), [k, 0, 0], [[0, 0], [0.17, 0], [0.17, 0.02], [0, 0.02]]);
    g.mat(T.METAL, [0.66, 0.67, 0.68]); for (const k of [-1, 1]) { g.box(k * 0.2185, -len - 0.0055, 0, 0.040, 0.0030, 0.150); g.box(k * 0.2185, -len - 0.0290, 0, 0.040, 0.0030, 0.150); for (const e of [-0.055, 0, 0.055]) g.lathe(k * 0.2185, e, [[0.0065, -len - 0.0025], [0.0050, -len + 0.0006], [0, -len + 0.0014]], 8); } g.mat(T.PAINT, [0.085, 0.085, 0.09]); for (let i = 2; i < n - 1; i++) { const u = i / n * 2 - 1; g.box(u * w, -len - 0.045 * (1 - u * u), 0, 0.006, 0.0022, 0.150, 0, 'b'); }      // a plate and three rivets at each end, ribs across the rubber
    return g.done();
  };
  S.lone = function (g, p) {
    const c = Math.cos(p.turn), s = Math.sin(p.turn), P = (a, y, b) => [p.x + a * c - b * s, p.y + y, p.z + a * s + b * c], V = (a, y, b) => [a * c - b * s, y, a * s + b * c], luck = n => BR.hash01(n, p.seed, 4400), gloss = q => g.mat(T.PLUSH, q, 0, 4), pick = n => GLOSS[Math.floor(luck(n) * 6)], CHAIN = [0.52, 0.53, 0.54], RUBBER = [0.055, 0.055, 0.06];
    const slab = (a0, y0, a1, y1, w, t) => {               // a board from one end to the other: w to either side, t thick, its upper face on that line
      const l = Math.hypot(a1 - a0, y1 - y0), da = (a1 - a0) / l, dy = (y1 - y0) / l, at = (e, k, b) => P(a0 + da * e + dy * k, y0 + dy * e - da * k, b), f = (q, n, u, v) => g.quad(...q, V(...n), [[0, 0], [u, 0], [u, v], [0, v]]);
      f([at(0, 0, -w), at(l, 0, -w), at(l, 0, w), at(0, 0, w)], [-dy, da, 0], l, w * 2); f([at(0, t, -w), at(l, t, -w), at(l, t, w), at(0, t, w)], [dy, -da, 0], l, w * 2); for (const k of [-1, 1]) f([at(0, 0, k * w), at(l, 0, k * w), at(l, t, k * w), at(0, t, k * w)], [0, 0, k], l, t); f([at(0, 0, -w), at(0, 0, w), at(0, t, w), at(0, t, -w)], [-da, -dy, 0], w * 2, t); f([at(l, 0, -w), at(l, 0, w), at(l, t, w), at(l, t, -w)], [da, dy, 0], w * 2, t);
    };
    if (p.kind === 'dome') {                               // a frame to climb on: ten feet, two rings, five bars to the top
      const row = (y, r, n, o) => Array.from({ length: n }, (_, i) => { const a = (i + o) / n * TAU; return P(Math.cos(a) * r, y, Math.sin(a) * r); }), A = row(-0.15, 1.98, 10, 0), B = row(0.86, 1.72, 10, 0.5), C = row(1.50, 1.02, 5, 0.5), top = P(0, 1.80, 0), bar = (u, v) => g.tube([u, v], 0.021, 7), k = Math.floor(luck(1) * 6), col = i => GLOSS[(k + i) % 6];
      gloss(col(0)); for (let i = 0; i < 10; i++) { bar(A[i], B[i]); bar(A[(i + 1) % 10], B[i]); } gloss(col(1)); for (let i = 0; i < 10; i++) bar(B[i], B[(i + 1) % 10]); for (let i = 0; i < 5; i++) bar(C[i], C[(i + 1) % 5]);
      gloss(col(2)); for (let i = 0; i < 5; i++) for (const j of [-1, 0, 1, 2]) bar(C[i], B[(i * 2 + j + 10) % 10]); gloss(col(3)); for (const q of C) bar(q, top); g.fine = true; gloss([0.93, 0.93, 0.90]); for (const q of [...B, ...C, top]) g.sphere(q[0], q[1], q[2], 0.040, 8); g.fine = false;
    } else if (p.kind === 'swings') {
      const w = 1.95, h = 2.25; gloss(pick(1)); for (const k of [-1, 1]) { for (const e of [-1, 1]) g.tube([P(k * w, h, 0), P(k * w * 1.05, -0.3, e * 1.0)], 0.036, 9); g.tube([P(k * w * 1.028, 0.85, -0.57), P(k * w * 1.028, 0.85, 0.57)], 0.022, 7); } gloss(pick(2)); g.tube([P(-w - 0.08, h, 0), P(w + 0.08, h, 0)], 0.042, 14);
      g.fine = true; g.mat(T.PAINT, RUBBER); for (const k of [-1, 1]) g.spin(P(k * (w + 0.075), h, 0), V(k, 0, 0), [[0, 0.0445], [0.012, 0.0445], [0.017, 0.036], [0.018, 0]], 14); gloss(pick(1)); for (const k of [-1, 1]) g.spin(P(k * w - 0.055, h, 0), V(1, 0, 0), [[0, 0.043], [0.004, 0.054], [0.106, 0.054], [0.110, 0.043]], 16);      // what holds the legs to the bar
      g.mat(T.METAL, [0.62, 0.63, 0.64]); for (const a of [-0.85, 0.85]) for (const k of [-1, 1]) { const u = a + k * 0.24; g.spin(P(u - 0.014, h, 0), V(1, 0, 0), [[0, 0.043], [0, 0.0475], [0.028, 0.0475], [0.028, 0.043]], 14); g.tube(Array.from({ length: 9 }, (_, i) => P(u, h - 0.058 + 0.013 * Math.cos(i / 8 * TAU), 0.013 * Math.sin(i / 8 * TAU))), 0.0036, 5); } for (const k of [-1, 1]) for (const e of [-1, 1]) g.spin(P(k * w * 1.028 + k * 0.034, 0.85, e * 0.60), V(k, 0, 0), [[0, 0.012], [0.007, 0.011], [0.007, 0]], 6); g.fine = false;
      for (const [a, i] of [[-0.85, 0], [0.85, 1]]) if (i === p.over) {      // one of them has been thrown over the bar, more than once. The others move (swings.js)
        const over = true, y = 1.58, hang = 0.05; g.fine = true; g.mat(T.METAL, CHAIN); for (const k of [-1, 1]) { g.tube([P(a + k * 0.24, h - 0.04, 0), P(a + k * 0.24, y + (over ? k * 0.09 : 0), hang)], 0.0075, 5); if (over) for (const o of [0, 0.026, 0.052]) { const r = []; for (let j = 0; j <= 14; j++) { const q = j / 14 * TAU; r.push(P(a + k * 0.24 + o, h + Math.sin(q) * 0.052, Math.cos(q) * 0.052)); } g.tube(r, 0.0075, 5); } }
        g.fine = false; g.mat(T.PAINT, RUBBER); const n = 6, sag = u => y - 0.045 * (1 - u * u) + (over ? u * 0.09 : 0); for (let j = 0; j < n; j++) { const u = j / n * 2 - 1, v = (j + 1) / n * 2 - 1, q = P(0, 0, hang), z0 = p.x, z1 = p.z; p.x += q[0] - P(0, 0, 0)[0]; p.z += q[2] - z1; slab(a + u * 0.24, sag(u), a + v * 0.24, sag(v), 0.085, 0.022); p.x = z0; p.z = z1; }
      }
    } else if (p.kind === 'seesaw') {                      // it lies level as often as not, as if somebody sat at either end
      const h = 0.56, l = 1.70, t = luck(1) < 0.45 ? 0 : (luck(2) < 0.5 ? -1 : 1) * 0.31, at = e => [e * Math.cos(t), h + e * Math.sin(t)], one = Math.floor(luck(3) * 6), two = (one + 1 + Math.floor(luck(4) * 5)) % 6; gloss([0.93, 0.93, 0.90]); for (const b of [-0.17, 0.17]) g.tube([P(-0.34, -0.2, b * 1.5), P(0, h - 0.05, b), P(0.34, -0.2, b * 1.5)], 0.030, 8); g.tube([P(0, h - 0.05, -0.21), P(0, h - 0.05, 0.21)], 0.034, 9);
      for (const k of [-1, 1]) { const [a, y] = at(k * l); gloss(GLOSS[k < 0 ? one : two]); if (k < 0) slab(a, y, 0, h, 0.13, 0.05); else slab(0, h, a, y, 0.13, 0.05); const [a0, y0] = at(k * (l - 0.02)), [a1, y1] = at(k * (l - 0.36)), up = 0.035; g.mat(T.PAINT, RUBBER); if (k < 0) slab(a0, y0 + up, a1, y1 + up, 0.17, 0.034); else slab(a1, y1 + up, a0, y0 + up, 0.17, 0.034);
        const [u, v] = at(k * 1.10); gloss([0.93, 0.93, 0.90]); const n = [-Math.sin(t), Math.cos(t)], q = (d, b) => P(u + n[0] * d, v + n[1] * d, b); g.tube([q(-0.02, -0.10), q(0.22, -0.10), q(0.27, -0.07), q(0.28, 0), q(0.27, 0.07), q(0.22, 0.10), q(-0.02, 0.10)], 0.015, 7); }
    } else if (p.kind === 'tyres') {                       // a row of old tyres, dug in halfway and painted
      const n = p.n, k = Math.floor(luck(1) * 6); for (let i = 0; i < n; i++) { const a = (i - (n - 1) / 2) * 0.80, lean = (luck(10 + i) - 0.5) * 0.16, y0 = -0.06 - 0.10 * luck(30 + i), path = []; for (let j = 0; j <= 18; j++) { const q = -0.35 + (Math.PI + 0.70) * j / 18, y = Math.sin(q) * 0.45; path.push(P(a + y * lean, y0 + y, Math.cos(q) * 0.45)); } gloss(GLOSS[(k + i) % 6].map(v => v * 0.92)); g.tube(path, 0.135, 12); }
    } else {                                               // Saturn on a spring, with handles and rests for the feet
      gloss([0.30, 0.31, 0.33]); const base = P(0, 0, 0); g.lathe(base[0], base[2], [[0.24, base[1] - 0.2], [0.24, base[1] + 0.05], [0, base[1] + 0.055]], 18); const coil = []; for (let i = 0; i <= 78; i++) { const f = i / 78, a = f * TAU * 5.5; coil.push(P(Math.cos(a) * 0.115, 0.06 + f * 0.40, Math.sin(a) * 0.115)); } gloss(pick(1)); g.tube(coil, 0.017, 6);
      const b = P(0, 0.80, 0); S.planet(g, b[0], b[1], b[2], 0.34, 28, { lean: 0.30 }); gloss([0.93, 0.93, 0.90]); g.tube([P(0.18, 1.02, -0.30), P(0.19, 1.13, -0.20), P(0.19, 1.15, 0), P(0.19, 1.13, 0.20), P(0.18, 1.02, 0.30)], 0.018, 8); g.tube([P(0.10, 0.52, -0.42), P(0.10, 0.52, 0.42)], 0.018, 8);
    }
  };

  // ---- the machines that play music ------------------------------------------------------------
  const STEELY = [0.62, 0.64, 0.65];
  // A skin over a net of points P(j, i), closed round in i: both sides of it, outside and inside, each in its own material
  function skin(g, P, rows, seg, outer, inner) {
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], net = []; for (let j = 0; j <= rows; j++) { const r = []; for (let i = 0; i < seg; i++) r.push(P(j, i)); net.push(r); }
    for (const side of [1, -1]) { (side > 0 ? outer : inner)(); let last = -1; for (let j = 0; j <= rows; j++) { const at = g.v; for (let i = 0; i <= seg; i++) { const k = i % seg, u = sub(net[j][(k + 1) % seg], net[j][(k + seg - 1) % seg]), v = sub(net[Math.min(rows, j + 1)][k], net[Math.max(0, j - 1)][k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = (Math.hypot(...n) || 1) * side, p = net[j][k]; g.vert(p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, i / seg * 0.6, j / rows * 0.4); } if (last >= 0) g.weave(last, at, seg); last = at; } }
  }
  const WALNUT = [0.38, 0.215, 0.13], LIGHTER = [0.47, 0.275, 0.165], EBONY = [0.040, 0.038, 0.040], VARNISH = [0.27, 0.125, 0.062];   // VARNISH: for thin pieces, on which the grain would lie crosswise
  S.PLAY = {
    // A cabinet gramophone: x, y, z its middle on the floor, r the way it is turned
    gramophone(g, x, y, z, r) {
      const c = Math.cos(r), s = Math.sin(r), U = [c, 0, -s], F = [s, 0, c], O = (a, b, d) => [x + U[0] * a + F[0] * d, y + b, z + U[2] * a + F[2] * d], box = (a, b, d, w, h, t) => { const q = O(a, b, d); g.box(q[0], q[1], q[2], w, h, t, r); }, wood = q => g.mat(T.WOOD, q);
      wood(WALNUT.map(v => v * 0.8)); box(0, 0, 0, 0.64, 0.07, 0.52); wood(WALNUT); box(0, 0.07, 0, 0.58, 0.60, 0.46); wood(LIGHTER); box(0, 0.67, 0, 0.62, 0.025, 0.50); wood(WALNUT); box(0, 0.695, 0, 0.60, 0.02, 0.48); box(0, 0.715, 0, 0.46, 0.155, 0.40); wood(LIGHTER); box(0, 0.87, 0, 0.49, 0.022, 0.43);
      for (const k of [-1, 1]) { g.fine = true; g.mat(T.PLUSH, VARNISH.map(v => v * 1.2), 0, 4); for (const [a, b, w, h] of [[0.135, 0.13, 0.225, 0.022], [0.135, 0.59, 0.225, 0.022], [0.033, 0.152, 0.022, 0.438], [0.237, 0.152, 0.022, 0.438]]) box(k * a, b, 0.233, w, h, 0.012); wood(WALNUT.map(v => v * 0.88)); box(k * 0.135, 0.19, 0.232, 0.13, 0.36, 0.014); g.mat(T.METAL, BRASS); g.spin(O(k * 0.012, 0.40, 0.234), F, [[0, 0.004], [0.010, 0.005], [0.018, 0.010], [0.026, 0.008], [0.029, 0.001]], 12); g.fine = false; }   // two panelled doors
      const px = 0.03, disc = O(px, 0, 0.02), top = y + 0.892; g.mat(T.METAL, CHROME); g.lathe(disc[0], disc[2], [[0.150, top], [0.156, top + 0.004], [0.156, top + 0.016], [0.150, top + 0.018], [0, top + 0.018]], 36);
      g.mat(T.PLUSH, EBONY, 0, 4); const ridges = [[0.146, top + 0.018], [0.147, top + 0.022]]; for (let i = 0; i < 9; i++) { const q = 0.142 - i * 0.0098; ridges.push([q, top + 0.0245], [q - 0.0049, top + 0.0228]); } ridges.push([0.050, top + 0.0245], [0, top + 0.0245]); g.lathe(disc[0], disc[2], ridges, 40); g.mat(T.PAINT, [0.62, 0.08, 0.06]); g.lathe(disc[0], disc[2], [[0.046, top + 0.0246], [0.045, top + 0.0256], [0, top + 0.0256]], 28); g.fine = true; g.mat(T.PAINT, [0.86, 0.70, 0.34]); g.lathe(disc[0], disc[2], [[0.034, top + 0.0258], [0.031, top + 0.0260]], 28); g.mat(T.METAL, CHROME); g.lathe(disc[0], disc[2], [[0.004, top + 0.020], [0.004, top + 0.036], [0, top + 0.038]], 8); g.fine = false;
      // The horn: out of a brass elbow at the back, up, and over to the front in eight petals
      const path = t => { const a = t * 1.9; return [-0.17 + Math.sin(a) * 0.09 + t * t * 0.40, 0.93 + Math.sin(t * 1.75) * 0.64]; }, R = t => 0.019 + 0.030 * t + 0.26 * Math.pow(t, 4.6), rows = 26, seg = 48, bell = (j, i) => { const t = j / rows, p = path(t), e = 0.01, a = path(t - e), b = path(t + e), tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty), q = i / seg * TAU, m = Math.pow(t, 5), rr = R(t) * (1 + 0.055 * m * Math.cos(q * 8)), u = Math.cos(q) * rr, v = Math.sin(q) * rr, k = 0.014 * m * Math.cos(q * 8); return O(p[0] - ty / l * u + tx / l * k, p[1] + tx / l * u + ty / l * k, v - 0.12 * (1 - t)); };
      skin(g, bell, rows, seg, () => g.mat(T.METAL, [0.80, 0.50, 0.17]), () => g.mat(T.METAL, BRASS)); const rim = []; for (let i = 0; i <= seg; i++) rim.push(bell(rows, i % seg)); g.mat(T.METAL, BRASS); g.tube(rim, 0.0055, 7); const foot = O(-0.17, 0, -0.12); g.lathe(foot[0], foot[2], [[0.046, top - 0.004], [0.046, top + 0.012], [0.030, top + 0.022], [0.026, top + 0.055]], 20);
      g.tube([O(-0.17, 0.935, -0.10), O(-0.165, 0.955, -0.02), O(-0.12, 0.955, 0.06), O(-0.055, 0.945, 0.065)], 0.0095, 9); g.spin(O(-0.055, 0.940, 0.050), F, [[0, 0.001], [0, 0.026], [0.006, 0.029], [0.022, 0.029], [0.028, 0.024], [0.028, 0.001]], 22); g.tube([O(-0.050, 0.925, 0.064), O(-0.046, 0.9165, 0.064)], 0.0014, 5);
      g.mat(T.METAL, CHROME); g.tube([O(0.225, 0.785, 0.06), O(0.270, 0.785, 0.06), O(0.284, 0.779, 0.06), O(0.290, 0.765, 0.06), O(0.290, 0.712, 0.06), O(0.296, 0.698, 0.06), O(0.310, 0.692, 0.06), O(0.345, 0.692, 0.06)], 0.0075, 8); g.mat(T.PLUSH, VARNISH, 0, 4); g.spin(O(0.300, 0.692, 0.06), U, [[0, 0.004], [0.004, 0.014], [0.030, 0.017], [0.058, 0.013], [0.062, 0.002]], 14);
    },
    // A wireless set of bent wood on a small table
    radio(g, x, y, z, r) {
      const c = Math.cos(r), s = Math.sin(r), F = [s, 0, c], U = [c, 0, -s], V = (a, b, d) => [U[0] * a + F[0] * d, b, U[2] * a + F[2] * d], O = (a, b, d) => { const v = V(a, 0, d); return [x + v[0], y + b, z + v[2]]; }, box = (a, b, d, w, h, t) => { const q = O(a, b, d); g.box(q[0], q[1], q[2], w, h, t, r); };
      g.mat(T.WOOD, LIGHTER.map(v => v * 0.9)); box(0, 0.525, 0, 0.66, 0.026, 0.44); g.mat(T.PLUSH, VARNISH, 0, 4); for (const d of [-0.165, 0.165]) box(0, 0.455, d, 0.52, 0.07, 0.018); for (const a of [-0.255, 0.255]) box(a, 0.455, 0, 0.018, 0.07, 0.33);
      for (const a of [-1, 1]) for (const d of [-1, 1]) { const w = 0.019, v = 0.011, T1 = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; for (let i = 0; i < 4; i++) { const p = T1[i], q = T1[(i + 1) % 4], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], A = 0.262 * a, D = 0.172 * d, A1 = 0.285 * a, D1 = 0.192 * d; g.quad(O(A1 + p[0] * v, 0, D1 + p[1] * v), O(A1 + q[0] * v, 0, D1 + q[1] * v), O(A + q[0] * w, 0.525, D + q[1] * w), O(A + p[0] * w, 0.525, D + p[1] * w), V(m[0], 0, m[1]), [[0, 0], [0.04, 0], [0.04, 0.5], [0, 0.5]]); } }
      const hw = 0.255, h0 = 0.566, h1 = 0.862, rr = 0.075, deep = 0.105, out = []; for (const [cx, cy, a0] of [[hw - rr, h1 - rr, 0], [-hw + rr, h1 - rr, 1]]) for (let i = 0; i <= 9; i++) { const a = (a0 + i / 9) * Math.PI / 2; out.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, Math.cos(a), Math.sin(a)]); } out.push([-hw, h0, -1, 0]); out.unshift([hw, h0, 1, 0]);
      g.mat(T.WOOD, WALNUT); const row = d => { const at = g.v; let u = 0; out.forEach(([a, b, na, nb], i) => { if (i) u += Math.hypot(a - out[i - 1][0], b - out[i - 1][1]); const p = O(a, b, d), n = V(na, nb, 0); g.vert(p[0], p[1], p[2], n[0], n[1], n[2], d, u); }); return at; }; g.weave(row(-deep), row(deep), out.length - 1);
      const cap = (d, sg, shrink, mat) => { mat(); const n = V(0, 0, sg), m = [0, (h0 + h1) / 2], mid = O(m[0], m[1], d), v0 = g.vert(mid[0], mid[1], mid[2], n[0], n[1], n[2], 0, 0); out.forEach(([a, b]) => { const p = O(a * shrink, m[1] + (b - m[1]) * shrink, d); g.vert(p[0], p[1], p[2], n[0], n[1], n[2], a, b); }); const k = out.length; for (let i = 1; i <= k; i++) { const j = i % k + 1; if (sg > 0) g.tri(v0, v0 + i, v0 + j); else g.tri(v0, v0 + j, v0 + i); } };
      cap(deep, 1, 1, () => g.mat(T.PLUSH, VARNISH.map(v => v * 0.8), 0, 4)); cap(-deep, -1, 1, () => g.mat(T.PAINT, [0.10, 0.07, 0.05])); g.mat(T.PLUSH, VARNISH, 0, 4); const edge = out.map(([a, b]) => O(a * 0.985, (h0 + h1) / 2 + (b - (h0 + h1) / 2) * 0.985, deep)); edge.push(edge[0]); g.tube(edge, 0.008, 7);
      g.mat(T.PLUSH, [0.58, 0.46, 0.28]); g.card(O(-0.215, 0.600, deep + 0.003), V(0.225, 0, 0), [0, 0.225, 0], F); g.mat(T.PLUSH, VARNISH.map(v => v * 1.25), 0, 4); for (let i = 0; i < 6; i++) box(-0.215 + 0.0125 + i * 0.040, 0.592, deep + 0.006, 0.011, 0.241, 0.014); for (const b of [0.590, 0.825]) box(-0.1025, b, deep + 0.006, 0.243, 0.012, 0.017);   // cloth behind six laths
      g.mat(T.SIGNS, W1, 1.1, 3); g.card(O(0.035, 0.722, deep + 0.006), V(0.185, 0, 0), [0, 0.092, 0], F, SIGN.dial); g.mat(T.METAL, BRASS); const bez = [[0.035, 0.722], [0.220, 0.722], [0.220, 0.814], [0.035, 0.814]].map(([a, b]) => O(a, b, deep + 0.005)); for (let i = 0; i < 4; i++) g.tube([bez[i], bez[(i + 1) % 4]], 0.0055, 7);
      for (const a of [0.075, 0.180]) { g.mat(T.PLUSH, [0.88, 0.80, 0.62], 0, 4); g.spin(O(a, 0.652, deep), F, [[0, 0.029], [0.006, 0.030], [0.010, 0.026], [0.026, 0.022], [0.031, 0.017], [0.032, 0.001]], 24); g.fine = true; g.mat(T.PAINT, [0.20, 0.13, 0.08]); box(a, 0.658, deep + 0.0325, 0.0035, 0.013, 0.002); g.fine = false; }
      g.mat(T.PAINT, [0.05, 0.04, 0.04]); for (const a of [-0.21, 0.21]) for (const d of [-0.075, 0.075]) { const q = O(a, 0, d); g.lathe(q[0], q[2], [[0.016, y + 0.550], [0.018, y + 0.567]], 10); }
      g.mat(T.METAL, CHROME); g.tube([O(0.200, 0.835, -0.05), O(0.268, 1.02, -0.05)], 0.0058, 7); g.tube([O(0.268, 1.02, -0.05), O(0.336, 1.205, -0.05)], 0.0044, 6); g.tube([O(0.336, 1.205, -0.05), O(0.395, 1.365, -0.05)], 0.0032, 6); const tip = O(0.396, 1.368, -0.05); g.sphere(tip[0], tip[1], tip[2], 0.0075, 8);
    },
    // A horn on a bracket, high on a wall, facing (nx, nz)
    speaker(g, x, y, z, nx, nz) {
      const F = [nx, 0, nz], U = [nz, 0, -nx], tilt = -0.16, C = Math.cos(tilt), Q = Math.sin(tilt), O = (a, b, d) => { const e = d - 0.16, b1 = b * C + e * Q, d1 = 0.16 + e * C - b * Q; return [x + U[0] * a + F[0] * d1, y + b1, z + U[2] * a + F[2] * d1]; }, W = (a, b, d) => [x + U[0] * a + F[0] * d, y + b, z + U[2] * a + F[2] * d], ENAMEL = [0.76, 0.80, 0.77];
      const prof = [[0.052, 0.13], [0.060, 0.17], [0.078, 0.22], [0.108, 0.27], [0.150, 0.315], [0.198, 0.350], [0.245, 0.372], [0.262, 0.376]], at = t => { const k = Math.min(prof.length - 2, Math.floor(t * (prof.length - 1))), f = t * (prof.length - 1) - k; return [lerp(prof[k][0], prof[k + 1][0], f), lerp(prof[k][1], prof[k + 1][1], f)]; }, seg = 40, rows = 14, bell = (j, i) => { const [q, d] = at(j / rows), a = i / seg * TAU; return O(Math.cos(a) * q, Math.sin(a) * q, d); };
      skin(g, bell, rows, seg, () => g.mat(T.PAINT, ENAMEL), () => g.mat(T.PAINT, ENAMEL.map(v => v * 0.72))); g.mat(T.PAINT, ENAMEL.map(v => v * 1.08)); const rim = []; for (let i = 0; i <= seg; i++) rim.push(bell(rows, i % seg)); g.tube(rim, 0.009, 8);
      const nose = O(0, 0, 0), tipp = O(0, 0, 1), ax = [0, 1, 2].map(i => tipp[i] - nose[i]); g.mat(T.PAINT, ENAMEL.map(v => v * 0.90)); g.spin(nose, ax, [[0.17, 0.001], [0.17, 0.030], [0.225, 0.052], [0.262, 0.060], [0.285, 0.056], [0.300, 0.040], [0.306, 0.001]], 28);   // the cone in its mouth that folds the sound
      g.mat(T.PAINT, [0.34, 0.37, 0.37]); g.spin(nose, ax, [[0.012, 0.001], [0.012, 0.050], [0.020, 0.058], [0.118, 0.058], [0.130, 0.050], [0.140, 0.050], [0.140, 0.001]], 28); g.mat(T.METAL, STEELY); for (const k of [-1, 1]) g.tube([W(k * 0.072, -0.10, 0.012), W(k * 0.078, -0.06, 0.055), O(k * 0.066, 0, 0.075)], 0.008, 7);
      const fr = frame(x, z, nx, nz); g.mat(T.PAINT, ENAMEL.map(v => v * 0.8)); bar(g, fr, -0.11, 0.11, y - 0.16, y - 0.045, 0, 0.014); g.fine = true; g.mat(T.METAL, STEELY); for (const k of [-1, 1]) g.spin(W(k * 0.092, -0.102, 0.014), F, [[0, 0.009], [0.004, 0.008], [0.006, 0.001]], 10); g.mat(T.PAINT, [0.09, 0.10, 0.10]); g.tube([O(0, -0.045, 0.02), W(0.02, -0.12, 0.03), W(0.05, -0.02, 0.012), W(0.06, 0.20, 0.009), W(0.06, 0.95, 0.009)], 0.0055, 6); g.fine = false;
    },
  };
}, true);
