/* The parking garage of a shopping centre that nobody has come to. Where the garages are, on which storeys, and where their
   ramps lie is decided in layout.js (lotIn, rampOf); this file furnishes a storey (dress, lamps) and turns it into polygons
   (build, ramp). Everything is laid out in lanes: u runs along them, v across, both in metres from the corner of the block.
   Every four cells of v are a lane with a row of bays on either side; along both ends of a block runs a wide cross lane. */
'use strict';
BR.module(function (BR) {
  const { CELL, RISE, HIGH, E, PASS, T, Z, Rng, hash, hash01, clamp, lerp, smooth } = BR, N = BR.BLOCK, SIDE = BR.SIDE, S = BR.shapes, W1 = [1, 1, 1];
  const BAY = 2.4, DEEP = 4.7, ROW = 4 * CELL, BEAM = 0.5, RAIL = 0.95, KERB = 0.2;   // width and length of a bay; from lane to lane; how far the beams hang down; height and thickness of the parapets
  const WHITE = [0.94, 0.94, 0.91], YELLOW = [1.0, 0.72, 0.06], BLACK = [0.045, 0.045, 0.05], CONCRETE = [0.62, 0.63, 0.615], STEEL = [0.74, 0.76, 0.77];
  const wear = (n, id) => hash01(n, id, 4300);

  // ---- what stands where ------------------------------------------------------------------------
  // How well a storey is lit: some have been given up
  const lit = (r, s) => { const q = hash01(r.lot.id, s, BR.getSeed() + 4200); return q < 0.2 ? 0.55 : q < 0.45 ? 0.78 : 0.95; };
  // Fluorescent tubes, two rows of them over every lane, set off against each other
  function lamps(L, rng, r) {
    const ax = r.lot.ax, k = lit(r, L.s), c = BR.PLACES[Z.GARAGE].light;
    BR.eachCell(L, r, (x, z) => {
      const u = ax ? z : x, v = (ax ? x : z) & 3, h = L.cel[x + z * N]; if (h === HIGH || (v !== 1 && v !== 2) || (u + v) % 2 === 0) return;
      const cx = x % BR.N, cz = z % BR.N, on = rng.chance(k), flick = on && cx > 1 && cx < 6 && cz > 1 && cz < 6 && rng.chance(k < 0.9 ? 0.16 : 0.05) ? 1 : 0;   // flickering light must not reach a neighbouring chunk
      L.lamps.push({ room: r.id, kind: 'tube', x: (x + 0.5) * CELL, z: (z + 0.5) * CELL, y: h, ax, on: on ? 1 : 0, flick, buzz: flick ? Math.max(0.7, r.hum) : on && rng.chance(0.5) ? r.hum * rng.range(0.6, 1.3) : 0, hw: ax ? 0.08 : 0.6, hd: ax ? 0.6 : 0.08, show: 0.3, c, i: L.cv[x + z * N] === 1 ? 0.6 : 1.3, reach: 11.5, lofty: false });   // those over the opening of a ramp hang close to the side of the next one
    });
  }

  function dress(L, rng, r) {
    const kit = BR.kit, ax = r.lot.ax, G = L.garage = { r, ax, bays: [], lines: [], stains: [], arrows: [], cars: [], carts: [], doors: [], big: [], lobby: null }, full = [];
    const uv = q => (ax ? [q.z0, q.x0, q.z1, q.x1] : [q.x0, q.z0, q.x1, q.z1]), box = (u0, v0, u1, v1) => (ax ? { x0: v0, z0: u0, x1: v1, z1: u1 } : { x0: u0, z0: v0, x1: u1, z1: v1 });
    const clear = (u0, v0, u1, v1) => full.every(q => u1 <= q[0] || u0 >= q[2] || v1 <= q[1] || v0 >= q[3]), taken = (u0, v0, u1, v1) => full.push([u0, v0, u1, v1]);
    kit.columns(L, r);
    // What must stay free: stairwells and the floor before their doors, the ramps, the floor before the doors to other places
    for (const w of L.rooms) if (w.well) { const [x, z] = BR.doorstep(w); full.push(uv({ x0: Math.min(w.x0, x) * CELL, z0: Math.min(w.z0, z) * CELL, x1: Math.max(w.x1, x + 1) * CELL, z1: Math.max(w.z1, z + 1) * CELL })); }
    if (r.ramp) taken(3 * CELL, r.ramp.v * CELL, 13 * CELL, (r.ramp.v + 4) * CELL);
    for (let i = 0; i < N; i++) for (const [x, z, d] of [[0, i, 0], [N - 1, i, 1], [i, 0, 2], [i, N - 1, 3]]) { const t = kit.edge(L, x, z, d); if (t === E.OPEN || !PASS[t] || L.cell[x + z * N] !== r.id) continue; const f = kit.face(d, x, z, 1); G.doors.push(f); full.push(uv(f.rect(-1.25, 1.25, -0.2, 3.4))); kit.glow(L, r, f, 0, 2.5, { i: 0.45, reach: 7, c: [0.92, 0.96, 1.0] }); }

    // The way into the shops, on a wall across the end of the lanes: bright glass doors that do not open
    const ends = kit.runs(L, r).filter(f => f.n >= 3 && (f.d < 2) === !ax && kit.free(L, f)); const gates = ends.flatMap(f => { const o = []; for (let k = 0; k + 3 <= f.n; k++) { const m = ((f.d < 2 ? f.z : f.x) + k + 1) & 3; if (m === 1 || m === 2) o.push(kit.face(f.d, f.d < 2 ? f.x : f.x + k, f.d < 2 ? f.z + k : f.z, 3)); } return o; });   // at the end of a lane, where no pipe runs before the sign
    if (gates.length && rng.chance(0.8)) {
      const f = rng.pick(gates), q = uv(f.rect(-4.6, 4.6, -0.2, 3)); if (clear(...q)) {
        kit.claim(L, f); full.push(q); G.lobby = f; for (const u of [-1.6, 1.6]) kit.glow(L, r, f, u, 2.0, { i: 0.85, reach: 10, c: [1.0, 0.95, 0.86], hw: 0.8, hd: 0.8 });
        kit.solid(L, Object.assign(f.rect(3.75, 4.35, 0, 0.45), { y1: 1.6 })); for (const u of [-3.45, 3.3]) { const [x, z] = f.at(u, 0.42); kit.round(L, x, z, 0.3, -9, 0.6); }
      }
    }

    // Bays, with a line between two of them; above each a small lamp that says whether it is free. Now and then it says a bay is taken where nothing stands
    for (let i = 0; i < 4; i++) for (const sg of [1, -1]) {
      if (r.ramp && r.ramp.v === 4 * i) continue; const e = (sg > 0 ? i : i + 1) * ROW; let before = false;
      for (let b = 0; b <= 18; b++) {
        const u = 2 * CELL + b * BAY, ok = b < 18 && clear(u, Math.min(e, e + sg * DEEP), u + BAY, Math.max(e, e + sg * DEEP)); if (ok || before) G.lines.push([u, e, sg]); before = ok; if (!ok) continue;
        const q = { u: u + BAY / 2, v: e, sg, red: rng.chance(0.012), n: G.bays.length }; G.bays.push(q);
        if (rng.chance(0.0045) && clear(u, Math.min(e, e + sg * DEEP), u + BAY, Math.max(e, e + sg * DEEP))) { q.red = true; q.car = true; const o = { u: q.u + rng.range(-0.08, 0.08), v: e + sg * rng.range(2.75, 2.95), turn: rng.range(-0.03, 0.03) + (rng.chance(0.5) ? Math.PI : 0) }; G.cars.push(o); kit.solid(L, Object.assign(box(o.u - 0.9, o.v - 2.2, o.u + 0.9, o.v + 2.2), { y1: 1.35 })); }
        if (rng.chance(0.42)) G.stains.push([q.u + rng.range(-0.3, 0.3), e + sg * rng.range(3.2, 4.0), rng.range(0.16, 0.42), rng.range(0.30, 0.62), rng.f() * 6.28]);
      }
    }
    // Arrows on the lanes, people keep to the right; and before the ramps
    const right = ax ? -1 : 1, arrow = (u, v, d) => { if (clear(u - 1.1, v - 0.5, u + 1.1, v + 0.5)) G.arrows.push([u, v, d]); };
    for (let i = 0; i < 4; i++) if (!r.ramp || r.ramp.v !== 4 * i) for (const u of [3, 8, 13]) for (const d of [1, -1]) arrow(u * CELL + d * 1.5, (i + 0.5) * ROW + d * right * 1.28, d);
    if (r.ramp && !r.last) { const q = BR.rampOf(r, r.k); arrow((q.up > 0 ? q.u0 : q.u1) * CELL - q.up * 2.6, (q.v0 + 1) * CELL, q.up); }

    // Trolleys: here and there one that rolled away, and a row pushed together beside the shops
    const cart = (u, v, turn) => { if (!clear(u - 0.6, v - 0.6, u + 0.6, v + 0.6) || Math.min(u, v, SIDE - u, SIDE - v) < 0.8) return; const [x, z] = ax ? [v, u] : [u, v]; G.carts.push({ x, z, turn }); kit.round(L, x, z, 0.36, -9, 1.02); };
    for (let i = rng.weighted([[0, 4], [1, 4], [2, 2], [3, 1]]); i > 0; i--) cart(rng.range(3, SIDE - 3), rng.int(4) * ROW + rng.range(5.2, 9.2), rng.f() * 6.28);
    if (G.lobby) { const f = G.lobby, n = 2 + rng.int(4); for (let i = 0; i < n; i++) { const [x, z] = f.at(-4.35, 0.75 + i * 0.27); G.carts.push({ x, z, turn: Math.atan2(-f.nx, -f.nz) }); } kit.solid(L, Object.assign(f.rect(-4.7, -4.0, 0.2, 1.3 + (n - 1) * 0.27), { y1: 1.0 })); }

    // The number of the floor, as tall as a child, on a few bare walls between the beams
    const bare = kit.runs(L, r).flatMap(f => { const o = []; for (let i = 0; i + 2 <= f.n; i++) if ((f.d < 2 ? f.z : f.x) % 2 === i % 2) o.push(kit.face(f.d, f.d < 2 ? f.x : f.x + i, f.d < 2 ? f.z + i : f.z, 2)); return o; }).filter(f => kit.free(L, f));
    for (let i = 1 + rng.int(3); i > 0 && bare.length; i--) { const f = bare.splice(rng.int(bare.length), 1)[0]; if (kit.free(L, f)) { kit.claim(L, f); G.big.push(f); } }
  }

  // ---- shapes made once -------------------------------------------------------------------------
  // A car under a dust sheet: the sheet falls from roof, bonnet and boot to the floor all round
  let sheet = null;
  function covered() {
    if (sheet) return sheet; const len = 4.36, A = 40, B = 30, p = [], n = [], uv = [], i = [];
    const roof = [[0, 0.60], [0.05, 0.80], [0.27, 0.95], [0.44, 1.42], [0.66, 1.44], [0.84, 1.10], [0.95, 1.02], [1, 0.72]], high = t => { let k = 0; while (k + 2 < roof.length && t > roof[k + 1][0]) k++; const [a, h] = roof[k], [b, q] = roof[k + 1]; return lerp(h, q, smooth(a, b, t)); };
    const at = (a, b) => {                                 // a: 0 to A along the car, with one row more at each end on the floor; b: over it from side to side
      const end = a <= 0 || a >= A, t = clamp((a - 1) / (A - 2), 0, 1), z = (t - 0.5) * len + (a <= 0 ? -0.09 : a >= A ? 0.09 : 0), h = high(t), w = 0.87 * (1 - 0.16 * Math.pow(Math.abs(2 * t - 1), 5)), q = b / B * 2 - 1, k = Math.abs(q), side = clamp((k - 0.52) / 0.48, 0, 1), top = clamp(k / 0.52, 0, 1), up = end ? 0 : h * (1 - 0.045 * top * top) - side * side * 0.05 - (h * 0.955 - 0.05) * Math.pow(side, 1.15), hang = 1 - clamp(up / h, 0, 1);
      const fold = hang * hang * (0.030 * Math.sin(z * 9.1 + 1) + 0.022 * Math.sin(z * 17.3 + q) + 0.02 * Math.sin(q * 23)), x = Math.sign(q) * (w * (k < 0.52 ? 0.80 * top : 0.80 + 0.20 * Math.sqrt(side)) + (side > 0 ? 0.05 * hang + fold : 0));
      return [x, Math.max(0.004, up + (end ? 0 : 0.008 * Math.sin(z * 5.3) * Math.sin(q * 6))), z + (end ? fold : 0)];
    };
    for (let a = 0; a <= A; a++) for (let b = 0; b <= B; b++) { const q = at(a, b), l = at(Math.max(0, a - 1), b), r = at(Math.min(A, a + 1), b), d = at(a, Math.max(0, b - 1)), u = at(a, Math.min(B, b + 1)), s = r.map((v, k) => v - l[k]), t = u.map((v, k) => v - d[k]), c = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]], m = Math.hypot(...c) || 1; p.push(...q); n.push(...c.map(v => v / m)); uv.push(b / B * 3.6, q[2]); }
    for (let a = 0; a < A; a++) for (let b = 0; b < B; b++) { const o = a * (B + 1) + b, q = o + B + 1; i.push(o, q, o + 1, o + 1, q, q + 1); }
    return (sheet = { p, n, uv, i });
  }
  // What a Geo has collected, in the form that Geo.put takes
  const mesh = q => { const n = [], c = []; for (let k = 0; k < q.p.length / 3; k++) { n.push(q.n[k * 4] / 127, q.n[k * 4 + 1] / 127, q.n[k * 4 + 2] / 127); c.push(1, 1, 1); } return { p: q.p, n, c, uv: q.t, sh: Array.from({ length: q.p.length / 3 }, (_, k) => q.c[k * 4 + 3] / 255), i: q.i }; };
  // A shopping trolley, its handle towards +z: the frame, the wires of the basket, the wheels, the grip
  let trolley = null;
  function wires() {
    if (trolley) return trolley; const make = f => { const g = new BR.Geo(3000); f(g); return mesh(g.done()); }, y0 = 0.52, y1 = 0.98, low = [-0.17, 0.17, -0.40, 0.30], top = [-0.26, 0.26, -0.50, 0.38];   // x from, to, z from, to
    const c = (q, i) => [q[i === 0 || i === 3 ? 0 : 1], q[i < 2 ? 2 : 3]], edge = (i, a, y) => { const t = (y - y0) / (y1 - y0), j = (i + 1) % 4, p = k => { const l = c(low, k), h = c(top, k); return [lerp(l[0], h[0], t), lerp(l[1], h[1], t)]; }, A = p(i), B = p(j); return [lerp(A[0], B[0], a), y, lerp(A[1], B[1], a)]; };
    trolley = {
      frame: make(g => { for (let i = 0; i < 4; i++) { g.tube([edge(i, 0, y1), edge(i, 1, y1)], 0.009, 6); g.tube([edge(i, 0, y0), edge(i, 1, y0)], 0.006, 5); g.tube([edge(i, 0, y0), edge(i, 0, y1)], 0.007, 5); }
        for (const k of [-1, 1]) { g.tube([[k * 0.25, 1.03, 0.47], [k * 0.25, 0.95, 0.36], [k * 0.21, 0.50, 0.30], [k * 0.23, 0.20, 0.36], [k * 0.23, 0.13, 0.32], [k * 0.15, 0.13, -0.42]], 0.012, 6); g.tube([[k * 0.16, 0.13, -0.36], [k * 0.17, 0.52, -0.30]], 0.010, 6); } g.tube([[-0.15, 0.13, -0.42], [0.15, 0.13, -0.42]], 0.011, 6); }),
      basket: make(g => { for (let i = 0; i < 4; i++) { const n = i & 1 ? 15 : 9; for (let k = 1; k < n; k++) g.tube([edge(i, k / n, y0), edge(i, k / n, y1)], 0.0028, 3); for (let k = 1; k < 5; k++) { const y = lerp(y0, y1, k / 5); g.tube([edge(i, 0, y), edge(i, 1, y)], 0.0032, 3); } } for (let k = 1; k < 13; k++) { const z = lerp(low[2], low[3], k / 13); g.tube([[low[0], y0, z], [low[1], y0, z]], 0.0028, 3); } for (const x of [-0.08, 0, 0.08]) g.tube([[x, y0, low[2]], [x, y0, low[3]]], 0.0032, 3); }),
      wheels: make(g => { for (const [x, z] of [[-0.23, 0.33], [0.23, 0.33], [-0.15, -0.38], [0.15, -0.38]]) g.spin([x, 0.056, z], [1, 0, 0], [[-0.016, 0.001], [-0.016, 0.05], [-0.010, 0.056], [0.010, 0.056], [0.016, 0.05], [0.016, 0.001]], 14); }),
      grip: make(g => { g.tube([[-0.25, 1.03, 0.47], [0.25, 1.03, 0.47]], 0.017, 9); g.box(0, 1.045, 0.45, 0.17, 0.012, 0.05); }),
    };
    return trolley;
  }

  // ---- polygons ---------------------------------------------------------------------------------
  // A tube light: a white tray under the ceiling with the bare tube in it
  S.LAMP.tube = (g, l, P, mode) => {
    const a = 0.66, y = l.y, bar = (h, c, y0, y1, skip) => (l.ax ? g.block(l.x - c, y0, l.z - h, l.x + c, y1, l.z + h, skip) : g.block(l.x - h, y0, l.z - c, l.x + h, y1, l.z + c, skip)); g.mat(T.PAINT, [0.80, 0.81, 0.79]); bar(a, 0.07, y - 0.075, y, 't');
    for (const k of [-1, 1]) { const q = k * (a - 0.02); if (l.ax) g.box(l.x, y - 0.135, l.z + q, 0.05, 0.06, 0.03); else g.box(l.x + q, y - 0.135, l.z, 0.03, 0.06, 0.05); }
    g.mat(T.PAINT, l.on ? [1.02, 1.08, 1.03] : [0.34, 0.35, 0.34], l.on ? 7.6 : 0, mode); const e = a - 0.035; g.tube(l.ax ? [[l.x, y - 0.108, l.z - e], [l.x, y - 0.108, l.z + e]] : [[l.x - e, y - 0.108, l.z], [l.x + e, y - 0.108, l.z]], 0.02, 8);
  };

  const mark = (m, id, a, u, v, n, tint, gain) => { const q = BR.INK[id]; m.mat(0, tint, gain); m.card(a, u, v, n, [q[0] / 2048, (q[1] + q[3]) / 2048, (q[0] + q[2]) / 2048, q[1] / 2048]); };   // see build.js

  // One half of a ramp: the way up between two parapets, solid down to the floor it stands on
  function ramp(g, m, w, r) {
    const along = w.dir < 2, neg = w.dir & 1, a0 = along ? w.x0 : w.z0, a1 = along ? w.x1 : w.z1, c0 = along ? w.z0 : w.x0, c1 = along ? w.z1 : w.x1, len = a1 - a0, k = (w.y1 - w.y0) / len, q = Math.hypot(1, k), up = neg ? -1 : 1, first = w.y0 < 0.1, last = w.y1 > RISE - 0.1, band = BR.BAND[r.s0 + r.k];
    const P = (u, y, c) => { const a = neg ? a1 - u : a0 + u; return along ? [a, y, c] : [c, y, a]; }, D = (u, y, c) => (along ? [u * up, y, c] : [c, y, u * up]), y = u => w.y0 + k * u, nt = D(-k / q, 1 / q, 0);
    const strip = (c, d, h0, h1, n) => g.quad(P(0, y(0) + h0, c), P(len, y(len) + h0, c), P(len, y(len) + h1, d), P(0, y(0) + h1, d), n, [[0, h0], [len, h0], [len, h1], [0, h1]]);
    g.zone = Z.GARAGE; g.tall = 1; g.span = [-9, 30]; g.mat(T.STONE, [0.50, 0.515, 0.515]); g.quad(P(0, y(0), c0 + KERB), P(len, y(len), c0 + KERB), P(len, y(len), c1 - KERB), P(0, y(0), c1 - KERB), nt, [[0, 0], [len * q, 0], [len * q, c1 - c0], [0, c1 - c0]]);
    for (const [c, sg] of [[c0, -1], [c1, 1]]) {
      const d = c - sg * KERB; g.mat(T.PAINT, CONCRETE.map(v => v * 0.86)); g.quad(P(0, 0, c), P(len, 0, c), P(len, y(len) + RAIL, c), P(0, y(0) + RAIL, c), D(0, 0, sg), [[0, 0], [len, 0], [len, y(len) + RAIL], [0, y(0) + RAIL]]);
      g.mat(T.PAINT, band); strip(c + sg * 0.004, c + sg * 0.004, 0.40, 0.72, D(0, 0, sg)); g.mat(T.PAINT, CONCRETE);
      strip(d, d, 0.12, 0.40, D(0, 0, -sg)); g.mat(T.PAINT, BLACK.map(v => v * 2)); strip(d, d, 0, 0.12, D(0, 0, -sg)); g.mat(T.PAINT, band); strip(d, d, 0.40, 0.72, D(0, 0, -sg)); g.mat(T.PAINT, CONCRETE); strip(d, d, 0.72, RAIL, D(0, 0, -sg));
      g.mat(T.PAINT, CONCRETE.map(v => v * 1.15)); g.quad(P(0, y(0) + RAIL, c), P(len, y(len) + RAIL, c), P(len, y(len) + RAIL, d), P(0, y(0) + RAIL, d), nt, [[0, 0], [len, 0], [len, KERB], [0, KERB]]);
      if (first) { g.mat(T.PAINT, YELLOW); g.quad(P(0, 0, c), P(0, 0, d), P(0, RAIL, d), P(0, RAIL, c), D(-1, 0, 0), [[0, 0], [KERB, 0], [KERB, RAIL], [0, RAIL]]); }
      if (last) { g.mat(T.PAINT, YELLOW); g.quad(P(len, w.y1, c), P(len, w.y1, d), P(len, w.y1 + RAIL, d), P(len, w.y1 + RAIL, c), D(1, 0, 0), [[0, 0], [KERB, 0], [KERB, RAIL], [0, RAIL]]); }
    }
    if (last) { g.mat(T.PAINT, CONCRETE); g.quad(P(len, 0, c0), P(len, 0, c1), P(len, w.y1, c1), P(len, w.y1, c0), D(1, 0, 0), [[c0, 0], [c1, 0], [c1, w.y1], [c0, w.y1]]); }
    // Grooves across it, against slipping, a broken line down the middle, and an arrow
    const mid = (c0 + c1) / 2, wide = (c1 - c0) / 2 - KERB, lay = (id, u, c, l, h, tint, gain) => { const o = P(u - l / 2, y(u - l / 2) + 0.007, c - h / 2), e = P(u + l / 2, y(u + l / 2) + 0.007, c - h / 2), f = P(u - l / 2, y(u - l / 2) + 0.007, c + h / 2); mark(m, id, o, f.map((v, i) => v - o[i]), e.map((v, i) => v - o[i]), nt, tint, gain); };
    m.zone = Z.GARAGE; for (let u = 0.3; u < len; u += 0.45) lay('patch', u, mid, 0.075, wide * 2 - 0.2, [0.66, 0.66, 0.66], 0); for (let u = 1.2; u < len - 0.8; u += 2.7) lay('patch', u, mid, 1.3, 0.10, [1, 1, 0.97], 1.1);
    { const u = len * 0.5, h = 0.95, o = P(u - 0.95, y(u - 0.95) + 0.008, mid + 1.7 - h / 2 * up), e = P(u + 0.95, y(u + 0.95) + 0.008, mid + 1.7 - h / 2 * up), R = along ? [0, 0, h * up] : [-h * up, 0, 0], s = along ? o : P(u - 0.95, y(u - 0.95) + 0.008, mid + 1.7 + h / 2 * up), t = along ? e : P(u + 0.95, y(u + 0.95) + 0.008, mid + 1.7 + h / 2 * up); mark(m, 'arrow', s, R, t.map((v, i) => v - s[i]), nt, [1, 1, 0.97], 1.0); } m.zone = 0; g.tall = 0;
  }

  // Everything else that belongs to one chunk, by where its middle is. (ox, oz): the chunk's corner in the block
  function build(g, m, V, ox, oz) {
    const K = V.block, G = K.garage, r = G.r, s = K.s, ax = G.ax, lid = r.lid, side = SIDE / 2, band = BR.BAND[s], no = s + 1, star = BR.saturn(), ringed = star && star.s === s, cell = (u, v) => (ax ? v + u * N : u + v * N), ours = (u, v) => u >= 0 && v >= 0 && u < N && v < N && K.cell[cell(u, v)] === r.id;
    const P = (u, y, v) => (ax ? [v - ox, y, u - oz] : [u - ox, y, v - oz]), own = (u, v) => { const q = P(u, 0, v); return q[0] >= 0 && q[2] >= 0 && q[0] < side && q[2] < side; }, mine = f => own(ax ? f.wz : f.wx, ax ? f.wx : f.wz);
    // A box between two corners, without the faces named: 0 and 1 at its ends along u, 2 and 3 along v, t top, b bottom
    const LET = ax ? 'nswe' : 'wens', block = (u0, y0, v0, u1, y1, v1, skip) => { const a = P(u0, y0, v0), b = P(u1, y1, v1); g.block(a[0], y0, a[2], b[0], y1, b[2], (skip || '').replace(/[0-3]/g, c => LET[c])); };
    const frame = (u, v, nu, nv) => { const q = P(u, 0, v); return S.frame(q[0], q[2], ax ? nv : nu, ax ? nu : nv); }, wallAt = f => S.frame(f.wx - ox, f.wz - oz, f.nx, f.nz);
    // Paint on the floor, its middle at (u, v) and its top towards (du, dv); w wide, h long
    const paint = (id, u, v, du, dv, w, h, tint, gain, y = 0.006) => { const c = P(u, y, v), D = ax ? [dv, du] : [du, dv], R = [-D[1], D[0]]; mark(m, id, [c[0] - R[0] * w / 2 - D[0] * h / 2, y, c[2] - R[1] * w / 2 - D[1] * h / 2], [R[0] * w, 0, R[1] * w], [D[0] * h, 0, D[1] * h], [0, 1, 0], tint, gain); };
    const words = (f, id, u, y, w, h, o, tint, gain) => mark(m, id, f.p(u - w / 2, y - h / 2, o), f.v(w, 0, 0), [0, h, 0], f.n, tint, gain || 0);
    g.zone = m.zone = Z.GARAGE; g.tall = 0; g.span = [-9, 30];

    // Beams across the lanes, from column to column, wherever there is a ceiling to hold
    const roofed = (u, v) => ours(u, v) && K.cel[cell(u, v)] !== HIGH, beam = (u, v) => v >= 0 && v < N && roofed(u, v) && (u ? roofed(u - 1, v) : BR.kit.edge(K, ax ? v : 0, ax ? 0 : v, ax ? 2 : 0) === E.OPEN);
    for (let u = 0; u < N; u += 2) for (let v = 0; v < N; v++) if (beam(u, v) && own(u * CELL + 0.01, (v + 0.5) * CELL)) { g.mat(T.PAINT, [0.59, 0.60, 0.585]); block(u * CELL - 0.17, lid - BEAM, v * CELL, u * CELL + 0.17, lid, (v + 1) * CELL, 't' + (v === 0 || beam(u, v - 1) ? '2' : '') + (v === N - 1 || beam(u, v + 1) ? '3' : '')); }
    // Under them the red pipe of the sprinklers, a thin grey one, and over one row of bays a duct
    const air = hash(r.lot.id * 5 + K.bx, K.bz, s + 4310) % 4;
    for (let i = 0; i < 4; i++) for (let u = 0; u < N; u++) {
      const v = i * ROW + 3.05, a = u * CELL, b = a + CELL, m_ = a + CELL / 2; if (roofed(u, i * 4) && own(m_, v)) {
        g.mat(T.PAINT, [0.62, 0.055, 0.04]); for (const [c, h, w] of [[a, -1, roofed(u - 1, i * 4) || u === 0], [b, 1, roofed(u + 1, i * 4) || u === N - 1]]) g.tube(w ? [P(m_, lid - 0.56, v), P(c, lid - 0.56, v)] : [P(m_, lid - 0.56, v), P(c - h * 0.42, lid - 0.56, v), P(c - h * 0.33, lid - 0.53, v), P(c - h * 0.30, lid - 0.44, v), P(c - h * 0.30, lid, v)], 0.045, 8);   // before an opening it turns up into the ceiling g.mat(T.PAINT, [0.52, 0.53, 0.53]); for (const [c, h, w] of [[a, -1, roofed(u - 1, i * 4) || u === 0], [b, 1, roofed(u + 1, i * 4) || u === N - 1]]) g.tube(w ? [P(m_, lid - 0.535, v + 0.24), P(c, lid - 0.535, v + 0.24)] : [P(m_, lid - 0.535, v + 0.24), P(c - h * 0.52, lid - 0.535, v + 0.24), P(c - h * 0.46, lid - 0.48, v + 0.24), P(c - h * 0.46, lid, v + 0.24)], 0.024, 6);
        g.fine = true; { const q = P(m_ - 0.6, 0, v); g.mat(T.METAL, [0.8, 0.7, 0.45]); g.lathe(q[0], q[2], [[0.028, lid - 0.70], [0.028, lid - 0.694], [0.008, lid - 0.69], [0.010, lid - 0.60]], 8); g.mat(T.METAL, STEEL); block(a + 0.3, lid - 0.62, v - 0.055, a + 0.33, lid, v + 0.055, 't'); } g.fine = false;
      }
      const w = i * ROW + 11.5; if (i === air && roofed(u, i * 4 + 3) && own(m_, w)) { const e = [roofed(u - 1, i * 4 + 3) || u === 0 ? '0' : '', roofed(u + 1, i * 4 + 3) || u === N - 1 ? '1' : ''].join(''); g.mat(T.METAL, [0.66, 0.68, 0.69]); block(a, lid - 0.88, w - 0.36, b, lid - 0.52, w + 0.36, e); g.fine = true; for (const c of [a + 0.6, a + 2.4]) block(c - 0.02, lid - 0.90, w - 0.385, c + 0.02, lid - 0.50, w + 0.385); g.mat(T.GRILLE, [0.62, 0.63, 0.63]); if (u % 2) block(m_ - 0.25, lid - 0.89, w - 0.25, m_ + 0.25, lid - 0.875, w + 0.25, 't'); g.fine = false; }
    }

    // Columns: the number of the floor on the two sides one sees from the lanes
    for (const p of V.pillars) { const id = Math.round((p.x + ox) * 7 + (p.z + oz) * 131) + s * 17; g.mat(T.PAINT, WHITE); for (const k of [-1, 1]) { const f = ax ? S.frame(p.x, p.z + k * p.s, 0, k) : S.frame(p.x + k * p.s, p.z, k, 0); S.digit(g, no, f, 0, 0.36, 0.60); if (ringed && wear(1, id) < 0.5) S.halo(g, f, 0, 0.44, 0.36); } }

    // The bays
    for (const [u, v, sg] of G.lines) if (own(u, v + sg * 2.5)) { const id = Math.round(u * 10) * 31 + Math.round(v * 10) + s * 7; paint('patch', u, v + sg * (0.3 + DEEP) / 2, 0, 1, 0.11, DEEP - 0.3, [1, 1, 0.97], 0.75 + 0.75 * wear(2, id)); }
    for (const q of G.bays) {
      if (!own(q.u, q.v + q.sg * 2.5)) continue; const a = q.u - BAY / 2, b = q.u + BAY / 2, t = q.v + q.sg * (DEEP + 0.15), y = lid - BEAM - 0.13, o = q.v + q.sg * 0.62;
      g.mat(T.PAINT, [0.70, 0.71, 0.71]); block(a, y, t - 0.055, b, y + 0.07, t + 0.055, '01'); g.fine = true; block(a + 0.15, y + 0.07, t - 0.01, a + 0.17, lid, t + 0.01, 'tb'); g.fine = false;      // the tray with the wires, hung from the ceiling
      g.mat(T.PAINT, [0.16, 0.17, 0.17]); block(q.u - 0.09, y - 0.035, t - 0.06, q.u + 0.09, y, t + 0.06, 't'); g.mat(T.PAINT, q.red ? [1.27, 0.06, 0.04] : [0.10, 1.27, 0.34], 5.0); block(q.u - 0.07, y - 0.065, t - 0.045, q.u + 0.07, y - 0.035, t + 0.045, 't');
      g.mat(T.PAINT, BLACK.map(v => v * 1.6)); block(q.u - 0.84, 0, o - 0.075, q.u + 0.84, 0.10, o + 0.075, 'b'); g.fine = true; g.mat(T.PAINT, YELLOW); for (const k of [-0.62, 0, 0.62]) block(q.u + k - 0.10, 0, o - 0.079, q.u + k + 0.10, 0.104, o + 0.079, 'b'); g.fine = false;
    }
    for (const [u, v, w, t, a] of G.stains) if (own(u, v)) { paint('blob', u, v, Math.cos(a), Math.sin(a), w * 2, w * 1.5, [t, t, t * 1.02], 0, 0.007); paint('blob', u + Math.cos(a * 3) * w * 1.3, v + Math.sin(a * 3) * w, 1, 0, w * 0.5, w * 0.5, [t, t, t], 0, 0.007); }
    for (const [u, v, d] of G.arrows) if (own(u, v)) paint('arrow', u, v, d, 0, 0.85, 1.9, [1, 1, 0.97], 1.05);
    // Where so many have turned off a lane, their tyres have left it darker
    for (let i = 0; i < 4; i++) if (!r.ramp || r.ramp.v !== i * 4) for (let u = 0; u < N; u += 2) for (const k of [-2.0, -0.55, 0.55, 2.0]) { const v = (i + 0.5) * ROW + k; if (own((u + 1) * CELL, v) && ours(u, i * 4 + 1) && ours(u + 1, i * 4 + 2)) paint('patch', (u + 1) * CELL, v, 1, 0, 0.42, CELL * 2.12, [0.86, 0.86, 0.87], 0); }

    // Round the opening for the ramp from below: a parapet, as far as the next ramp does not stand there already
    if (r.ramp && r.k) {
      const q = BR.rampOf(r, r.k - 1), w = KERB / 2, bar = (u0, v0, u1, v1) => { if (!own((u0 + u1) / 2, (v0 + v1) / 2)) return; g.mat(T.PAINT, BLACK.map(v => v * 2)); block(u0, 0, v0, u1, 0.12, v1, 't'); g.mat(T.PAINT, CONCRETE); block(u0, 0.12, v0, u1, 0.40, v1, 'tb'); block(u0, 0.72, v0, u1, RAIL, v1, 'b'); g.mat(T.PAINT, band); block(u0, 0.40, v0, u1, 0.72, v1, 'tb'); };
      for (const v of [q.v0, q.v1]) if (r.last || v !== r.ramp.v + 2) for (let u = q.h0; u < q.h1; u++) bar(u * CELL - (u === q.h0 && q.up > 0 ? w : 0), v * CELL - w, (u + 1) * CELL + (u === q.h1 - 1 && q.up < 0 ? w : 0), v * CELL + w);
      const u = (q.up > 0 ? q.h0 : q.h1) * CELL; for (let v = q.v0; v < q.v1; v++) bar(u - w, v * CELL + (v === q.v0 ? w : 0), u + w, (v + 1) * CELL - (v === q.v1 - 1 ? w : 0));
    }
    // Before a ramp hangs a striped beam that tells how high a car may be
    if (r.ramp && !r.last) {
      const q = BR.rampOf(r, r.k), u = (q.up > 0 ? q.u0 : q.u1) * CELL - q.up * 0.5, v0 = q.v0 * CELL + 0.3, v1 = q.v1 * CELL - 0.3, c = (v0 + v1) / 2; if (own(u, c)) {
        const n = 16, st = (v1 - v0) / n; for (let i = 0; i < n; i++) { g.mat(T.PAINT, i & 1 ? BLACK.map(v => v * 1.6) : YELLOW); block(u - 0.06, 2.16, v0 + i * st, u + 0.06, 2.34, v0 + (i + 1) * st, (i ? '2' : '') + (i < n - 1 ? '3' : '')); }
        g.mat(T.METAL, STEEL); for (const v of [v0 + 0.5, v1 - 0.5]) block(u - 0.012, 2.34, v - 0.012, u + 0.012, lid, v + 0.012, 'tb');   // the sign hangs beside the pipes, not behind them
        g.mat(T.PAINT, YELLOW); const at = c + (q.v0 % 4 ? -0.9 : 1.5); block(u - 0.03, 2.40, at - 1.15, u + 0.03, 2.96, at + 1.15); for (const k of [-1, 1]) words(frame(u + k * 0.03, at, k, 0), 'limit', 0, 2.68, 2.0, 0.5, 0.004, [0.05, 0.05, 0.05]);
      }
    }

    // Signs over the doors to other places
    for (const f of G.doors) if (mine(f)) { const q = wallAt(f); g.mat(T.PAINT, [0.14, 0.15, 0.17]); S.bar(g, q, -0.80, 0.80, 2.30, 2.68, 0, 0.09); g.mat(T.PAINT, [0.84, 0.90, 1.0], 0.95, 3); S.rect(g, q, -0.77, 2.33, 0.77, 2.65, 0.093); words(q, 'shops', 0, 2.49, 1.24, 0.31, 0.097, [0.02, 0.06, 0.30]); }
    for (const f of G.big) if (mine(f)) { const q = wallAt(f), id = Math.round(f.wx * 3 + f.wz * 71) + s; g.mat(T.PAINT, band); S.digit(g, no, q, 0, 1.36, 1.0); if (ringed) S.halo(g, q, 0, 1.36, 1.0); words(q, 'parked', 0, 2.52, 2.3, 0.29, 0.005, [0.16, 0.16, 0.17]); if (wear(3, id) < 0.5) words(q, 'drip', 1.6, 0.95, 1.6, 1.8, 0.004, [0.72, 0.70, 0.66]); }

    // The shops: four panes of glass with light behind them, a canopy, a sign; a machine that wants to see the ticket, two pots
    if (G.lobby && mine(G.lobby)) {
      const f = wallAt(G.lobby), W = 2.9, H = 2.32, pane = W / 2; g.mat(T.PAINT, [0.17, 0.18, 0.19]); S.bar(g, f, -W - 0.12, W + 0.12, 0, H + 0.12, 0, 0.05);
      for (let i = 0; i < 4; i++) { const u0 = -W + i * pane + 0.045, u1 = u0 + pane - 0.09, y = [0.10, 0.62, 1.35, H - 0.03]; for (let j = 0; j < 3; j++) { g.mat(T.PAINT, [[0.62, 0.55, 0.42], [0.90, 0.82, 0.66], [1.02, 0.95, 0.80]][j], 1.45, 3); g.quad(f.p(u0, y[j], 0.056), f.p(u1, y[j], 0.056), f.p(u1, y[j + 1], 0.056), f.p(u0, y[j + 1], 0.056), f.n, [[u0, y[j]], [u1, y[j]], [u1, y[j + 1]], [u0, y[j + 1]]]); } }
      g.mat(T.METAL, STEEL); for (let i = 0; i <= 4; i++) S.bar(g, f, -W + i * pane - 0.035, -W + i * pane + 0.035, 0, H, 0.05, 0.085); S.bar(g, f, -W, W, H - 0.03, H + 0.05, 0.05, 0.09); S.bar(g, f, -W, W, 0, 0.10, 0.05, 0.08); for (const u of [-0.16, 0.16]) S.bar(g, f, u - 0.016, u + 0.016, 0.78, 1.42, 0.12, 0.15); g.fine = true; for (const u of [-0.16, 0.16]) for (const y of [0.84, 1.36]) S.bar(g, f, u - 0.012, u + 0.012, y - 0.012, y + 0.012, 0.05, 0.13); g.fine = false;
      g.mat(T.PAINT, [0.22, 0.23, 0.25]); S.bar(g, f, -W - 0.3, W + 0.3, 2.44, 2.56, 0, 0.85); g.mat(T.PAINT, [0.84, 0.90, 1.0], 0.95, 3); S.bar(g, f, -1.35, 1.35, 2.58, 3.10, 0.02, 0.16); words(f, 'shops', 0, 2.84, 1.92, 0.48, 0.164, [0.02, 0.06, 0.30]);
      { const [a, , b] = f.p(0, 0, 0.95); mark(m, 'patch', [a - f.ux * 1.5 - f.nx * 0.6, 0.007, b - f.uz * 1.5 - f.nz * 0.6], [f.ux * 3, 0, f.uz * 3], [f.nx * 1.2, 0, f.nz * 1.2], [0, 1, 0], [0.34, 0.33, 0.33], 0); }
      g.mat(T.PAINT, [0.86, 0.60, 0.06]); S.bar(g, f, 3.78, 4.32, 0, 1.55, 0, 0.42); g.mat(T.PAINT, [0.09, 0.10, 0.11]); S.bar(g, f, 3.84, 4.26, 0.86, 1.47, 0.42, 0.43); g.mat(T.PAINT, [0.42, 0.95, 0.80], 1.7, 3); S.rect(g, f, 3.90, 1.16, 4.20, 1.40, 0.434); g.mat(T.PAINT, [0.02, 0.02, 0.02]); S.rect(g, f, 3.93, 1.00, 4.07, 1.02, 0.434); g.mat(T.METAL, STEEL); S.rect(g, f, 4.11, 0.95, 4.21, 1.06, 0.434); g.mat(T.PAINT, [0.12, 0.13, 0.14]); S.bar(g, f, 3.90, 4.20, 0.30, 0.52, 0.42, 0.44);
      for (const u of [-3.45, 3.3]) { const [x, , z] = f.p(u, 0, 0.42); g.mat(T.PAINT, [0.72, 0.71, 0.68]); g.lathe(x, z, [[0.20, 0], [0.28, 0.50], [0.30, 0.50], [0.30, 0.55], [0.25, 0.55], [0.24, 0.47]], 20); g.mat(T.STONE, [0.20, 0.15, 0.11]); g.disc([x, 0.47, z], [0, 1, 0], 0.245, 16); }
    }

    for (const o of G.cars) if (own(o.u, o.v)) { const q = P(o.u, 0, o.v); paint('patch', o.u, o.v, 0, 1, 2.3, 4.9, [0.40, 0.40, 0.41], 0, 0.008); g.span = [0, 30]; g.mat(T.PLUSH, [0.60, 0.63, 0.67]); g.put(covered(), q[0], 0, q[2], o.turn + (ax ? Math.PI / 2 : 0), 1); g.span = [-9, 30]; }
    const inside = q => q.x >= ox && q.z >= oz && q.x < ox + side && q.z < oz + side;
    for (const o of G.carts) if (inside(o)) {
      const w = wires(), x = o.x - ox, z = o.z - oz; mark(m, 'blob', [x - 0.5, 0.007, z - 0.5], [1, 0, 0], [0, 0, 1], [0, 1, 0], [0.50, 0.50, 0.50], 0); g.mat(T.METAL, STEEL); g.put(w.frame, x, 0, z, o.turn, 1); g.fine = true; g.put(w.basket, x, 0, z, o.turn, 1); g.fine = false; g.mat(T.PAINT, BLACK); g.put(w.wheels, x, 0, z, o.turn, 1); g.mat(T.PLUSH, [0.85, 0.10, 0.07]); g.put(w.grip, x, 0, z, o.turn, 1);
    }
    m.zone = 0;
  }

  BR.garage = { dress, lamps, build, ramp };
}, true);
