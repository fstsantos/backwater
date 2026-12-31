/* The parking garage of a shopping centre that nobody has come to. Where the garages are, on which storeys, and where their
   ramps lie is decided in layout.js (lotIn, rampOf); this file furnishes a storey (dress, lamps) and turns it into polygons
   (build, ramp). Everything is laid out in lanes: u runs along them, v across, both in metres from the corner of the block.
   Every four cells of v are a lane with a row of bays on either side; along both ends of a block runs a wide cross lane. */
'use strict';
BR.module(function (BR) {
  const { CELL, RISE, HIGH, E, PASS, T, Z, Rng, hash, hash01, clamp, lerp, smooth } = BR, N = BR.BLOCK, SIDE = BR.SIDE, S = BR.shapes, W1 = [1, 1, 1];
  const BAY = 2.4, DEEP = 4.7, ROW = 4 * CELL, BEAM = 0.5, RAIL = 0.95, KERB = 0.2, NEST = 0.27;   // width and length of a bay; from lane to lane; how far the beams hang down; height and thickness of the parapets; from one trolley to the next in a row
  const WHITE = [0.94, 0.94, 0.91], YELLOW = [1.0, 0.72, 0.06], BLACK = [0.045, 0.045, 0.05], CONCRETE = [0.62, 0.63, 0.615], STEEL = [0.74, 0.76, 0.77];
  const wear = (n, id) => hash01(n, id, 4300), cones = id => [[-1.05 + 0.2 * wear(60, id), 0.55], [0.92, 0.75 + 0.3 * wear(61, id)]];      // cones: where the two before a trestle stand, across the bay and out from it

  // ---- what stands where ------------------------------------------------------------------------
  // How well a storey is lit: some have been given up
  const lit = (r, s) => { const q = hash01(r.lot.id, s, BR.getSeed() + 4200); return q < 0.2 ? 0.55 : q < 0.45 ? 0.78 : 0.95; };
  // Is a part of a storey, as large as a chunk, dark until somebody walks into it (lot.js)? Only the lamps in its middle are there at all, for its light must not reach the next one; and never two side by side, or between them it would stay black
  const asleep = (cx, cz, s) => !((cx + cz + s) & 1) && hash01(cx * 3 + s, cz, BR.getSeed() + 4510) < 0.46;
  // Fluorescent tubes, two rows of them over every lane, set off against each other
  function lamps(L, rng, r) {
    const ax = r.lot.ax, k = lit(r, L.s), c = BR.PLACES[Z.GARAGE].light;
    BR.eachCell(L, r, (x, z) => {
      const u = ax ? z : x, v = (ax ? x : z) & 3, h = L.cel[x + z * N]; if (h === HIGH || (v !== 1 && v !== 2) || (u + v) % 2 === 0) return;
      const cx = x % BR.N, cz = z % BR.N, on = rng.chance(k), flick = on && cx > 1 && cx < 6 && cz > 1 && cz < 6 && rng.chance(k < 0.9 ? 0.16 : 0.05) ? 1 : 0;   // flickering light must not reach a neighbouring chunk
      if (asleep(L.bx * 2 + (x >> 3), L.bz * 2 + (z >> 3), L.s)) { rng.chance(0.5); const inner = cx > 1 && cx < 6 && cz > 1 && cz < 6; L.lamps.push({ room: r.id, kind: 'tube', x: (x + 0.5) * CELL, z: (z + 0.5) * CELL, y: h, ax, on: inner ? 1 : 0, flick: inner ? 1 : 0, sensor: true, buzz: 0, hw: ax ? 0.08 : 0.6, hd: ax ? 0.6 : 0.08, show: 0.3, c, i: 1.75, reach: 11.5, lofty: false }); return; }
      const tone = hash01((L.bx * N + x) * 5 + L.s, L.bz * N + z, BR.getSeed() + 4520);      // here and there one of another make has been put in, warmer or colder than the rest
      L.lamps.push({ room: r.id, kind: 'tube', x: (x + 0.5) * CELL, z: (z + 0.5) * CELL, y: h, ax, on: on ? 1 : 0, flick, buzz: flick ? Math.max(0.7, r.hum) : on && rng.chance(0.5) ? r.hum * rng.range(0.6, 1.3) : 0, hw: ax ? 0.08 : 0.6, hd: ax ? 0.6 : 0.08, show: 0.3, c: tone < 0.09 ? [1.10, 0.86, 0.60] : tone < 0.16 ? [0.80, 0.97, 1.16] : c, i: L.cv[x + z * N] === 1 ? 0.6 : 1.3, reach: 11.5, lofty: false });   // those over the opening of a ramp hang close to the side of the next one
    });
  }

  function dress(L, rng, r) {
    const kit = BR.kit, ax = r.lot.ax, G = L.garage = { r, ax, bays: [], lines: [], stains: [], arrows: [], cars: [], carts: [], doors: [], big: [], fits: [], lobby: null }, full = [];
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
        const q = { u: u + BAY / 2, v: e, sg, red: rng.chance(0.012), n: G.bays.length }; G.bays.push(q); kit.solid(L, Object.assign(box(q.u - 0.84, e + sg * 0.62 - 0.075, q.u + 0.84, e + sg * 0.62 + 0.075), { y1: 0.11 }));   // the wheel stop: one steps over it, wheels do not

        if (rng.chance(0.0045) && clear(u, Math.min(e, e + sg * DEEP), u + BAY, Math.max(e, e + sg * DEEP))) { q.red = true; q.car = true; const o = { u: q.u + rng.range(-0.08, 0.08), v: e + sg * rng.range(2.75, 2.95), turn: rng.range(-0.03, 0.03) + (rng.chance(0.5) ? Math.PI : 0) }; G.cars.push(o); kit.solid(L, Object.assign(box(o.u - 0.9, o.v - 2.2, o.u + 0.9, o.v + 2.2), { y1: 0.65, perch: box(o.u - 0.78, o.v - 2.06, o.u + 0.78, o.v + 2.06) }));
          // One can climb onto it: bonnet, windscreen, roof and boot, a step at a time. roof: how high the eyes may be up there, under the beams and pipes
          const K = [0.03, 0.12, 0.27, 0.33, 0.39, 0.44, 0.66, 0.73, 0.79, 0.84, 0.97], back = Math.abs(o.turn) > 1 ? -1 : 1; for (let k = 0; k + 1 < K.length; k++) { const a = o.v + back * (K[k] - 0.5) * LONG, b = o.v + back * (K[k + 1] - 0.5) * LONG, h0 = high(K[k]), h1 = high(K[k + 1]), up = (h1 > h0) === (b > a); L.walks.push(Object.assign(box(o.u - 0.80, Math.min(a, b), o.u + 0.80, Math.max(a, b)), { y0: Math.min(h0, h1), y1: Math.max(h0, h1), dir: (ax ? 0 : 2) + (up ? 0 : 1), kind: 'perch', perch: true, room: r.id, solid: true, t: 0.14, guard: false, on: 'sheet', roof: r.lid - BEAM - 0.48 })); }
        }
        if (rng.chance(0.42)) G.stains.push([q.u + rng.range(-0.3, 0.3), e + sg * rng.range(3.2, 4.0), rng.range(0.16, 0.42), rng.range(0.30, 0.62), rng.f() * 6.28]);
      }
    }
    // Arrows on the lanes, people keep to the right; and before the ramps
    const right = ax ? -1 : 1, arrow = (u, v, d) => { if (clear(u - 1.1, v - 0.5, u + 1.1, v + 0.5)) G.arrows.push([u, v, d]); };
    for (let i = 0; i < 4; i++) if (!r.ramp || r.ramp.v !== 4 * i) for (const u of [3, 8, 13]) for (const d of [1, -1]) arrow(u * CELL + d * 1.5, (i + 0.5) * ROW + d * right * 1.28, d);
    if (r.ramp && !r.last) { const q = BR.rampOf(r, r.k); arrow((q.up > 0 ? q.u0 : q.u1) * CELL - q.up * 2.6, (q.v0 + 1) * CELL, q.up); }

    // Trolleys: here and there one that rolled away, and a row pushed together beside the shops. They can be pushed about (trolleys.js), so they are no part of the building
    const cart = (u, v, turn) => { if (!clear(u - 0.6, v - 0.6, u + 0.6, v + 0.6) || Math.min(u, v, SIDE - u, SIDE - v) < 0.8) return; const [x, z] = ax ? [v, u] : [u, v]; G.carts.push({ x, z, turn, n: 1 }); };
    for (let i = rng.weighted([[0, 4], [1, 4], [2, 2], [3, 1]]); i > 0; i--) cart(rng.range(3, SIDE - 3), rng.int(4) * ROW + rng.range(5.2, 9.2), rng.f() * 6.28);
    if (G.lobby) { const f = G.lobby, n = 2 + rng.int(4); const [x, z] = f.at(-4.35, 0.75 + (n - 1) * NEST / 2); G.carts.push({ x, z, turn: Math.atan2(-f.nx, -f.nz), n }); }

    // With dice of their own: bays with a use, the barrier before a ramp, signs over the ends of the lanes, a crossing before the shops
    { const D = new Rng(hash(L.bx * 11 + L.s, L.bz, BR.getSeed() + 4350)), at = q => box(q.u - 0.01, q.v, q.u + 0.01, q.v + 0.01), free = G.bays.filter(q => !q.car && !q.red); G.signs = []; G.crossing = null;
      if (G.lobby) { const f = G.lobby, d = q => { const b = at(q); return Math.hypot(b.x0 - f.wx, b.z0 - f.wz); }; for (const q of free.slice().sort((a, b) => d(a) - d(b)).slice(0, 3)) q.use = 'chair'; if (clear(...uv(f.rect(-1.9, 1.9, 3.2, 7.0)))) G.crossing = f; }
      const run = n => { const o = free.filter(q => !q.use); if (!o.length) return []; const a = D.pick(o), l = [a]; while (l.length < n) { const b = o.find(q => q.v === a.v && q.sg === a.sg && Math.abs(q.u - l[l.length - 1].u - BAY) < 0.01); if (!b) break; l.push(b); } return l; };
      if (D.chance(0.55)) { const l = run(4); if (l.length > 1) l.forEach((q, i) => { q.use = 'ev'; if (i % 2 === 0 && i + 1 < l.length) { q.post = true; kit.solid(L, Object.assign(box(q.u + BAY / 2 - 0.17, q.v - 0.12, q.u + BAY / 2 + 0.17, q.v + 0.12), { y1: 1.5 })); } }); }
      if (D.chance(0.6)) for (const q of run(1)) { q.use = 'shut'; const v = q.v + q.sg * 4.1; kit.solid(L, Object.assign(box(q.u - 0.95, v - 0.10, q.u + 0.95, v + 0.10), { y1: 0.95 })); for (const [du, dv] of cones(q.n * 13 + L.s)) { const a = q.u + du, b = v - q.sg * dv; kit.round(L, ax ? b : a, ax ? a : b, 0.13, -9, 0.57); } }
      if (D.chance(0.5)) for (const q of run(1 + D.int(2))) q.use = 'moto';
      if (r.ramp && !r.last) { const q = BR.rampOf(r, r.k), u = (q.up > 0 ? q.u0 : q.u1) * CELL - q.up * 2.0, v = (q.v0 + q.v1) / 2 * CELL; G.boom = { u, v, up: q.up, half: (q.v1 - q.v0) / 2 * CELL }; kit.solid(L, Object.assign(box(u - 0.42, v - 0.21, u + 0.42, v + 0.21), { y1: 1.15 })); }
      for (let i = 0; i < 4; i++) if (!r.ramp || r.ramp.v !== 4 * i) for (const e of [0, 1]) { const u = (e ? 13 : 3) * CELL, v = (i + 0.5) * ROW, x = Math.floor((ax ? v : u) / CELL), z = Math.floor((ax ? u : v) / CELL), m = G.lobby ? (ax ? G.lobby.wx : G.lobby.wz) : -99, shop = Math.abs(m - v) < 3; if (L.cell[x + z * N] !== r.id || L.cel[x + z * N] === HIGH || !(shop || D.chance(0.42))) continue; G.signs.push({ u, v, shop: shop ? Math.sign((ax ? G.lobby.wz : G.lobby.wx) - u) : 0, way: D.chance(0.5) ? 1 : -1 }); }
    }

    // The number of the floor, as tall as a child, on a few bare walls between the beams
    const bare = kit.runs(L, r).flatMap(f => { const o = []; for (let i = 0; i + 2 <= f.n; i++) if ((f.d < 2 ? f.z : f.x) % 2 === i % 2) o.push(kit.face(f.d, f.d < 2 ? f.x : f.x + i, f.d < 2 ? f.z + i : f.z, 2)); return o; }).filter(f => kit.free(L, f));
    for (let i = 1 + rng.int(3); i > 0 && bare.length; i--) { const f = bare.splice(rng.int(bare.length), 1)[0]; if (kit.free(L, f)) { kit.claim(L, f); G.big.push(f); } }
    // What else hangs on bare walls, from lots of its own. Doors for the staff and mirrors only at the ends of the lanes, where no bay lies before them
    { const q = new Rng(hash(L.bx * 7 + L.s, L.bz, BR.getSeed() + 4330)); for (const f of bare) { const say = q.f(), pick = q.f(), u = q.range(-1.6, 1.6); if (say > 0.46 || !kit.free(L, f)) continue; const end = (f.d < 2) === !ax, kind = end ? (pick < 0.34 ? 'door' : pick < 0.56 ? 'box' : pick < 0.76 ? 'mirror' : 'grille') : pick < 0.42 ? 'pipe' : pick < 0.72 ? 'box' : 'grille';
      kit.claim(L, f); G.fits.push({ f, kind, u, seed: q.f() }); if (kind === 'pipe') kit.solid(L, Object.assign(f.rect(u - 0.16, u + 0.16, 0, 0.26), { y1: 3 })); else if (kind === 'box') kit.solid(L, Object.assign(f.rect(u - 0.32, u + 0.32, 0, 0.2), { y0: 0.9, y1: 2.0 })); } }
  }

  // ---- shapes made once -------------------------------------------------------------------------
  // A car under a dust sheet: the sheet falls from roof, bonnet and boot to the floor all round
  const ROOF = [[0, 0.60], [0.05, 0.80], [0.27, 0.95], [0.44, 1.42], [0.66, 1.44], [0.84, 1.10], [0.95, 1.02], [1, 0.72]], LONG = 4.36;   // the height of the sheet along the middle of the car, from its front to its back
  const high = t => { let k = 0; while (k + 2 < ROOF.length && t > ROOF[k + 1][0]) k++; const [a, h] = ROOF[k], [b, q] = ROOF[k + 1]; return lerp(h, q, smooth(a, b, t)); };
  let sheet = null;
  function covered() {
    if (sheet) return sheet; const len = LONG, A = 40, B = 30, p = [], n = [], uv = [], i = [];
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

  // One of the three meshes of a row of n trolleys, its middle at 0 and the handles towards +z. ramp: lit by both storeys, as the ramp itself is
  function trolleys(part, n, ramp) {
    const g = new BR.Geo(9000 * n), w = wires(); g.zone = Z.GARAGE; g.tall = ramp ? 1 : 0; g.span = [-9, 30];
    for (let i = 0; i < n; i++) {
      const z = ((n - 1) / 2 - i) * NEST, put = (k, layer, tint) => { g.mat(layer, tint); g.put(w[k], 0, 0, z, 0, 1); };
      if (part === 'shade') mark(g, 'blob', [-0.5, 0, z - 0.5], [1, 0, 0], [0, 0, 1], [0, 1, 0], [0.50, 0.50, 0.50], 0); else if (part === 'wires') put('basket', T.METAL, STEEL); else { put('frame', T.METAL, STEEL); put('wheels', T.PAINT, BLACK); put('grip', T.PLUSH, [0.85, 0.10, 0.07]); }
    }
    return g.done();
  }

  // ---- polygons ---------------------------------------------------------------------------------
  // A tube light: a white tray under the ceiling with the bare tube in it
  S.LAMP.tube = (g, l, P, mode) => {
    const a = 0.66, y = l.y, bar = (h, c, y0, y1, skip) => (l.ax ? g.block(l.x - c, y0, l.z - h, l.x + c, y1, l.z + h, skip) : g.block(l.x - h, y0, l.z - c, l.x + h, y1, l.z + c, skip)); g.mat(T.PAINT, [0.80, 0.81, 0.79]); bar(a, 0.07, y - 0.075, y, 't');
    for (const k of [-1, 1]) { const q = k * (a - 0.02); if (l.ax) g.box(l.x, y - 0.135, l.z + q, 0.05, 0.06, 0.03); else g.box(l.x + q, y - 0.135, l.z, 0.03, 0.06, 0.05); }
    g.mat(T.PAINT, l.on ? [1.02, 1.08, 1.03].map((v, i) => Math.min(1.27, v * l.c[i] / P.light[i])) : [0.34, 0.35, 0.34], l.on ? 7.6 : 0, mode); const e = a - 0.035; g.tube(l.ax ? [[l.x, y - 0.108, l.z - e], [l.x, y - 0.108, l.z + e]] : [[l.x - e, y - 0.108, l.z], [l.x + e, y - 0.108, l.z]], 0.02, 8);
  };

  const mark = (m, id, a, u, v, n, tint, gain) => { const q = BR.INK[id]; m.mat(0, tint, gain); m.card(a, u, v, n, [q[0] / 2048, (q[1] + q[3]) / 2048, (q[0] + q[2]) / 2048, q[1] / 2048]); };   // see build.js

  // A red cupboard on the wall with a hose rolled up behind the glass. P, D: as in ramp; u: its middle; c, sg: the wall and the side it hangs on
  function hose(g, m, P, D, u, c, sg, seed) { const q = P(u, 0, c), n = D(0, 0, sg); BR.bureau.reel(g, m, S.frame(q[0], q[2], n[0], n[2]), 0.86, seed, 0.85); }      // as BR.bureau.reel draws it, a fire extinguisher beside it
  // What hangs on a bare wall. q: a frame on that wall, its u = 0 where the thing is; lid: the ceiling; r: its dice
  function fitting(g, m, q, kind, lid, r) {
    const PALE = [0.60, 0.62, 0.62], tube = (pts, rad, n = 8) => g.tube(pts.map(p => q.p(...p)), rad, n), bar = (...a) => S.bar(g, q, ...a), flat = (u0, y0, u1, y1, o) => g.quad(q.p(u0, y0, o), q.p(u1, y0, o), q.p(u1, y1, o), q.p(u0, y1, o), q.n, [[u0, y0], [u1, y0], [u1, y1], [u0, y1]]);
    const danger = (u, y, k, o) => { const tri = (h, e) => g.quad(q.p(u - h, y - h * 0.58, e), q.p(u, y - h * 0.58, e), q.p(u + h, y - h * 0.58, e), q.p(u, y + h * 1.15, e), q.n, [[0, 0], [0.5, 0], [1, 0], [0.5, 1]]); g.mat(T.PAINT, BLACK); tri(k, o); g.mat(T.PAINT, YELLOW); tri(k * 0.80, o + 0.0008); g.mat(T.PAINT, BLACK); for (const [a, b, c, d] of [[0.10, 0.62, -0.20, 0.10], [-0.20, 0.10, 0.10, 0.16], [0.18, 0.18, -0.06, -0.40]]) { const w = k * 0.09; g.quad(q.p(u + a * k - w, y + b * k, o + 0.0016), q.p(u + a * k + w, y + b * k, o + 0.0016), q.p(u + c * k + w, y + d * k, o + 0.0016), q.p(u + c * k - w, y + d * k, o + 0.0016), q.n, [[0, 0], [1, 0], [1, 1], [0, 1]]); } };   // a yellow triangle with a flash in it
    if (kind === 'door') {                                 // two leaves of steel, for people who know where they are going. They do not open
      const w = 0.88, h = 2.08, leaf = r() < 0.5 ? [0.40, 0.43, 0.45] : [0.30, 0.36, 0.40]; g.mat(T.PAINT, [0.27, 0.28, 0.29]); bar(-w - 0.07, -w, 0, h + 0.07, 0, 0.055); bar(w, w + 0.07, 0, h + 0.07, 0, 0.055); bar(-w, w, h, h + 0.07, 0, 0.055);
      g.mat(T.PAINT, leaf); for (const k of [-1, 1]) flat(k < 0 ? -w : 0.004, 0.012, k < 0 ? -0.004 : w, h, 0.022); g.mat(T.PAINT, BLACK); flat(-w, 0, w, h, 0.012);
      g.mat(T.METAL, STEEL); for (const k of [-1, 1]) flat(k < 0 ? -w + 0.05 : 0.05, 0.05, k < 0 ? -0.05 : w - 0.05, 0.30, 0.024); g.fine = true; for (const k of [-1, 1]) { bar(k * 0.085 - 0.022, k * 0.085 + 0.022, 0.92, 1.14, 0.022, 0.030); tube([[k * 0.085, 1.07, 0.03], [k * 0.085, 1.07, 0.075], [k * 0.20, 1.07, 0.075]], 0.010, 7); for (const y of [0.35, 1.05, 1.75]) bar(k * w - 0.012, k * w + 0.012, y, y + 0.11, 0.022, 0.062); }
      bar(-0.62, -0.28, 1.46, 1.60, 0.022, 0.026); g.mat(T.PAINT, [0.10, 0.10, 0.11]); for (const [y, l] of [[1.548, 0.22], [1.508, 0.15]]) flat(-0.45 - l / 2, y, -0.45 + l / 2, y + 0.018, 0.027); g.mat(T.PLUSH, [0.12, 0.12, 0.125]); bar(-0.30, 0.30, h - 0.12, h - 0.05, 0.022, 0.075); g.fine = false;   // a plate worn past reading, and the closer
      mark(m, 'smudge', q.p(-0.55, 0.62, 0.031), q.v(1.1, 0, 0), [0, 0.9, 0], q.n, [0.80, 0.79, 0.77], 0);
    } else if (kind === 'pipe') {                          // rain from the roof goes down here, behind a guard against bumpers
      const x = r() < 0.5 ? PALE : [0.34, 0.35, 0.35], o = 0.125; g.mat(T.PAINT, x); tube([[0, lid, o], [0, -0.02, o]], 0.075, 14); for (const y of [0.30, 1.55, lid - 0.42]) g.spin(q.p(0, y, o), [0, 1, 0], [[0, 0.075], [0, 0.092], [0.09, 0.092], [0.09, 0.075]], 16); g.fine = true; g.mat(T.METAL, STEEL); for (const y of [0.75, 1.95, lid - 0.75]) { g.spin(q.p(0, y, o), [0, 1, 0], [[0, 0.075], [0, 0.081], [0.03, 0.081], [0.03, 0.075]], 16); bar(-0.02, 0.02, y, y + 0.03, 0, 0.06); } g.fine = false;
      const top = 1.05; for (let i = 0; i < 7; i++) { g.mat(T.PAINT, i & 1 ? BLACK : YELLOW); const y0 = 0.05 + (top - 0.05) * i / 7, y1 = 0.05 + (top - 0.05) * (i + 1) / 7; bar(-0.17, 0.17, y0, y1, 0.235, 0.247, i ? (i < 6 ? 'tb' : 'b') : 't'); for (const k of [-1, 1]) bar(k * 0.17 - 0.006, k * 0.17 + 0.006, y0, y1, 0, 0.247, i ? (i < 6 ? 'tb' : 'b') : 't'); }
      mark(m, 'drip', q.p(-0.55, 1.1, 0.004), q.v(1.1, 0, 0), [0, lid - 1.1, 0], q.n, [0.74, 0.70, 0.63], 0);
    } else if (kind === 'box') {                           // what the lamps of this storey hang on
      const w = 0.30, y0 = 1.02, y1 = 1.90, d = 0.17; g.mat(T.PAINT, PALE); bar(-w, w, y0, y1, 0, d); g.fine = true; g.mat(T.PAINT, [0.20, 0.21, 0.21]); S.trim(g, S.frame(...(p => [p[0], p[2]])(q.p(0, 0, d)), q.nx, q.nz), [[-w + 0.03, y0 + 0.03], [w - 0.03, y0 + 0.03], [w - 0.03, y1 - 0.03], [-w + 0.03, y1 - 0.03]], 0.006, 0.001, true); g.mat(T.METAL, STEEL); g.spin(q.p(w - 0.075, 1.46, d), q.n, [[0, 0.018], [0.010, 0.018], [0.012, 0]], 10); g.fine = false;
      danger(-0.02, 1.63, 0.075, d + 0.002); g.mat(T.PAINT, PALE); bar(w + 0.16, w + 0.36, 1.34, 1.62, 0, 0.09); g.mat(T.PAINT, r() < 0.5 ? [0.75, 0.07, 0.05] : [0.12, 0.12, 0.13]); g.spin(q.p(w + 0.26, 1.50, 0.09), q.n, [[0, 0.034], [0.022, 0.034], [0.026, 0.026], [0.026, 0]], 14);
      g.mat(T.PAINT, [0.50, 0.51, 0.51]); for (const [u, k] of [[-0.18, 1], [-0.06, 1], [0.06, 1]]) tube([[u, y1, 0.05], [u, lid, 0.05]], 0.016, 7); tube([[w + 0.26, 1.62, 0.035], [w + 0.26, 2.28, 0.035], [w + 0.20, 2.34, 0.035], [0.20, 2.34, 0.035], [0.16, 2.38, 0.035], [0.16, lid, 0.035]], 0.012, 6); g.fine = true; for (const y of [2.15, 2.75]) bar(-0.21, 0.09, y, y + 0.02, 0, 0.072); g.fine = false;
    } else if (kind === 'mirror') {                        // to look round the corner in. One sees the garage in it, and nobody
      const c = q.p(0, 2.18, 0.30), d = [q.nx * 0.90, -0.28, q.nz * 0.90], l = Math.hypot(...d), n = d.map(v => v / l), R = 0.36; g.mat(T.PLUSH, [1.0, 0.34, 0.04], 0, 4); g.spin(c, n, [[-0.03, 0], [-0.03, R + 0.035], [0.012, R + 0.045], [0.022, R + 0.03], [0.012, R - 0.004]], 34); g.mat(T.METAL, [0.98, 0.99, 1.0]); g.spin(c, n, Array.from({ length: 19 }, (_, i) => { const e = Math.cos(i / 18 * Math.PI / 2); return [0.012 + 0.085 * (1 - e * e), R * e]; }), 40); g.mat(T.METAL, STEEL); tube([[0, 2.42, 0], [0, 2.42, 0.10], [0, 2.20, 0.27]], 0.017, 8); bar(-0.05, 0.05, 2.34, 2.50, 0, 0.008);
    } else {                                               // where the bad air goes
      const w = 0.72, y0 = 1.92, y1 = 2.58; g.mat(T.PAINT, [0.02, 0.02, 0.022]); flat(-w, y0, w, y1, 0.004); g.mat(T.METAL, [0.60, 0.62, 0.62]); bar(-w - 0.05, -w, y0 - 0.05, y1 + 0.05, 0, 0.05); bar(w, w + 0.05, y0 - 0.05, y1 + 0.05, 0, 0.05); bar(-w, w, y0 - 0.05, y0, 0, 0.05); bar(-w, w, y1, y1 + 0.05, 0, 0.05);
      for (let i = 0; i < 9; i++) { const y = y0 + (y1 - y0) * (i + 0.5) / 9, a = q.p(-w, y + 0.030, 0.008), b = q.p(w, y + 0.030, 0.008), c = q.p(w, y - 0.026, 0.044), d = q.p(-w, y - 0.026, 0.044), n = q.v(0, 0.55, 0.83); g.quad(d, c, b, a, n, [[0, 0], [1.44, 0], [1.44, 0.07], [0, 0.07]]); } bar(-0.008, 0.008, y0, y1, 0.02, 0.048);
      mark(m, 'smudge', q.p(-w - 0.3, y1 - 0.1, 0.003), q.v(2 * w + 0.6, 0, 0), [0, 0.75, 0], q.n, [0.70, 0.69, 0.67], 0);   // the dust it has left above
    }
  }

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
    // Its walls are painted like all others, as far up as the slope leaves room; cars have scraped along them on both sides
    const no = r.s0 + r.k + 1, id = Math.round(w.x0 * 3 + w.z0 * 71) + no * 977 + Math.round(BR.getSeed() % 1e6), luck = n => hash01(n, id, 4320), out = [[c0, -1], [c1, 1]];
    const sheer = (c, sg, h0, h1) => { const lid = 0.30, a = clamp((h0 - lid - w.y0) / k, 0, len), b = clamp((h1 - lid - w.y0) / k, 0, len), o = c + sg * 0.004, n = D(0, 0, sg), top = u => Math.min(h1, y(u) + lid), piece = (u, v) => { if (v - u > 1e-3) g.quad(P(u, h0, o), P(v, h0, o), P(v, top(v), o), P(u, top(u), o), n, [[u, h0], [v, h0], [v, top(v)], [u, top(u)]]); }; piece(a, b); piece(b, len); };
    const scrape = (n, c, nn, h, t) => { for (let i = 0; i < n; i++) { const q = (h * 10 + i) * 7 + (c === c0 ? 0 : 500), l = 0.5 + 2.6 * luck(q) * luck(q + 1), u = 0.4 + (len - l - 0.8) * luck(q + 2), e = h + (luck(q + 3) - 0.5) * 0.22, dark = 0.16 + 0.34 * luck(q + 5); for (let j = 0; j < 4; j++) { const v = u + (luck(q + 6 + j) - 0.5) * 0.7, y0 = (t ? y(v) : 0) + e + j * 0.035, y1 = (t ? y(v + l) : 0) + e + j * 0.035 + (luck(q + 9) - 0.5) * 0.05, o = P(v, y0, c), f = P(v + l, y1, c), z = 0.016 + 0.034 * luck(q + 12 + j); mark(m, 'smudge', o, [0, z * 2.6, 0], f.map((x, d) => x - o[d]), nn, [dark, dark, dark], 0); } } };
    m.zone = Z.GARAGE; for (const [c, sg] of out) {
      g.mat(T.PAINT, [0.10, 0.10, 0.105]); sheer(c, sg, 0, 0.14); g.mat(T.PAINT, band); sheer(c, sg, 0.14, 1.16); g.mat(T.PAINT, [0.92, 0.92, 0.90]); sheer(c, sg, 1.16, 1.24);
      scrape(first ? 3 : 5, c + sg * 0.008, D(0, 0, sg), 0.62, false); scrape(5, c - sg * (KERB + 0.004), D(0, 0, -sg), 0.50, true);
      if (first && !r.last) {                            // an arrow and the number of the floor it leads to, in that floor's colour
        const next = BR.BAND[no], u = 14.2, o = c + sg * 0.007, at = P(u, 0, o), f = S.frame(at[0], at[2], D(0, 0, sg)[0], D(0, 0, sg)[2]), h = 1.84, d = D(1 / q, k / q, 0), e = D(-k / q, 1 / q, 0), a = P(u - 2.35, h - 0.12, o); g.mat(T.PAINT, next); S.digit(g, no + 1, f, 0, h - 0.36, 0.72);
        mark(m, 'arrow', a.map((x, i) => x - e[i] * 0.34), e.map(x => x * 0.68), d.map(x => x * 1.55), D(0, 0, sg), next.map(x => Math.min(1.27, x * 1.3)), 0.2);
      }
      if (!first && luck(41 + sg) < 0.5) hose(g, m, P, D, 3 + 9 * luck(43 + sg), c, sg, luck(47 + sg));
    }
    if (last) {                                          // and at the back, under its upper end, the number of this floor
      const F = P(len, 0, (c0 + c1) / 2), f = S.frame(F[0], F[2], D(1, 0, 0)[0], D(1, 0, 0)[2]), W = (c1 - c0) / 2; for (const [h0, h1, t] of [[0, 0.14, [0.10, 0.10, 0.105]], [0.14, 1.16, band], [1.16, 1.24, [0.92, 0.92, 0.90]]]) { g.mat(T.PAINT, t); S.rect(g, f, -W, h0, W, h1, 0.004); }
      const mc = (c0 + c1) / 2, pipe = Math.floor(mc / ROW) * ROW + 3.05, A = P(len, 0, mc + (mc > pipe ? 1.6 : -1.6)), e = S.frame(A[0], A[2], f.nx, f.nz);   // on the side where no pipe hangs before it
      g.mat(T.PAINT, band); S.digit(g, no, e, 0, 1.50, 1.0); mark(m, 'parked', e.p(-1.15, 2.60, 0.005), e.v(2.3, 0, 0), [0, 0.29, 0], e.n, [0.16, 0.16, 0.17], 0);
    }
    m.zone = 0;
    // Grooves across it, against slipping, a broken line down the middle, and an arrow
    const mid = (c0 + c1) / 2, wide = (c1 - c0) / 2 - KERB, lay = (id, u, c, l, h, tint, gain) => { const o = P(u - l / 2, y(u - l / 2) + 0.007, c - h / 2), e = P(u + l / 2, y(u + l / 2) + 0.007, c - h / 2), f = P(u - l / 2, y(u - l / 2) + 0.007, c + h / 2); mark(m, id, o, f.map((v, i) => v - o[i]), e.map((v, i) => v - o[i]), nt, tint, gain); };
    m.zone = Z.GARAGE; for (let u = 0.3; u < len; u += 0.45) lay('patch', u, mid, 0.075, wide * 2 - 0.2, [0.66, 0.66, 0.66], 0); for (let u = 1.2; u < len - 0.8; u += 2.7) lay('patch', u, mid, 1.3, 0.10, [1, 1, 0.97], 1.1);
    { const u = len * 0.5, h = 0.95, o = P(u - 0.95, y(u - 0.95) + 0.008, mid + 1.7 - h / 2 * up), e = P(u + 0.95, y(u + 0.95) + 0.008, mid + 1.7 - h / 2 * up), R = along ? [0, 0, h * up] : [-h * up, 0, 0], s = along ? o : P(u - 0.95, y(u - 0.95) + 0.008, mid + 1.7 + h / 2 * up), t = along ? e : P(u + 0.95, y(u + 0.95) + 0.008, mid + 1.7 + h / 2 * up); mark(m, 'arrow', s, R, t.map((v, i) => v - s[i]), nt, [1, 1, 0.97], 1.0); } m.zone = 0; g.tall = 0;
  }

  // Everything else that belongs to one chunk, by where its middle is. (ox, oz): the chunk's corner in the block
  function build(g, m, V, ox, oz, toys) {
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
        g.mat(T.PAINT, [0.62, 0.055, 0.04]); for (const [c, h, w] of [[a, -1, roofed(u - 1, i * 4) || u === 0], [b, 1, roofed(u + 1, i * 4) || u === N - 1]]) g.tube(w ? [P(m_, lid - 0.56, v), P(c, lid - 0.56, v)] : [P(m_, lid - 0.56, v), P(c - h * 0.42, lid - 0.56, v), P(c - h * 0.33, lid - 0.53, v), P(c - h * 0.30, lid - 0.44, v), P(c - h * 0.30, lid, v)], 0.045, 8);   // before an opening it turns up into the ceiling
        g.mat(T.PAINT, [0.52, 0.53, 0.53]); for (const [c, h, w] of [[a, -1, roofed(u - 1, i * 4) || u === 0], [b, 1, roofed(u + 1, i * 4) || u === N - 1]]) g.tube(w ? [P(m_, lid - 0.535, v + 0.24), P(c, lid - 0.535, v + 0.24)] : [P(m_, lid - 0.535, v + 0.24), P(c - h * 0.52, lid - 0.535, v + 0.24), P(c - h * 0.46, lid - 0.48, v + 0.24), P(c - h * 0.46, lid, v + 0.24)], 0.024, 6);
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
    // What some of them are for, painted on their floor; the posts that go with it. The coat of paint takes only the middle of the ink, or its edges were a blur
    const coat = (u, v, w, h, tint) => { const q = BR.INK.patch, X = t => (q[0] + q[2] * t) / 2048, Y = t => (q[1] + q[3] * t) / 2048, p = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => P(u + a * w / 2, 0.0065, v + b * h / 2)); if (ax) p.reverse(); m.mat(0, tint, 0); m.quad(...p, [0, 1, 0], [[X(0.2), Y(0.2)], [X(0.8), Y(0.2)], [X(0.8), Y(0.8)], [X(0.2), Y(0.8)]]); };
    const lying = (u, v, dv) => { const c = P(u, 0, v), D = ax ? [dv, 0] : [0, dv], R = [-D[1], D[0]]; return { n: [0, 1, 0], p: (a, b, o) => [c[0] + R[0] * a + D[0] * b, 0.0085 + (o || 0), c[2] + R[1] * a + D[1] * b] }; }, shape = (f, tint, list, o) => { g.mat(T.PAINT, tint); for (const q of list) g.quad(...q.map(([a, b]) => f.p(a, b, o || 0)), f.n, [[0, 0], [1, 0], [1, 1], [0, 1]]); };
    for (const q of G.bays) if (q.use && own(q.u, q.v + q.sg * 2.5)) {
      const mid = q.v + q.sg * 2.75, f = lying(q.u, q.v + q.sg * 3.0, -q.sg), id = q.n * 13 + s; if (q.use === 'chair') { coat(q.u, mid, BAY - 0.24, DEEP - 0.5, [0.20, 0.40, 1.05]); BR.metro.wheelchair(g, f, 0.05, 0, 0.62, 0, 0, [0.86, 0.87, 0.88]); }
      else if (q.use === 'ev') { coat(q.u, mid, BAY - 0.24, DEEP - 0.5, [0.34, 0.88, 0.48]); shape(f, [0.86, 0.88, 0.86], [[[0.10, 0.62], [0.34, 0.62], [0.02, 0.02], [-0.30, 0.02]], [[-0.02, 0.10], [0.32, 0.10], [-0.16, -0.62], [-0.16, -0.62]]]); }
      else if (q.use === 'moto') for (const k of [-0.6, 0, 0.6]) { paint('patch', q.u + k, q.v + q.sg * 2.9, 0, 1, 0.07, 3.4, [1, 1, 0.97], 0.9); shape(lying(q.u + k - 0.3, q.v + q.sg * 3.6, -q.sg), [0.80, 0.81, 0.79], [...[-0.21, 0.21].flatMap(b => Array.from({ length: 6 }, (_, i) => { const a = i / 6 * 6.283, c = (i + 1) / 6 * 6.283, R = (t, l) => [b + Math.cos(t) * l, -0.10 + Math.sin(t) * l]; return [R(a, 0.075), R(c, 0.075), R(c, 0.115), R(a, 0.115)]; })), [[-0.20, -0.08], [-0.02, -0.10], [0.06, 0.05], [-0.16, 0.04]], [[0.02, 0.02], [0.08, 0.02], [0.24, -0.10], [0.19, -0.12]], [[-0.24, 0.05], [0.00, 0.05], [0.00, 0.09], [-0.20, 0.09]], [[0.08, 0.02], [0.12, 0.05], [0.06, 0.19], [0.02, 0.17]]]); }
      else if (q.use === 'shut') {                         // closed off with a trestle and two cones; nobody remembers why
        const v = q.v + q.sg * 4.1; for (const k of [-0.72, 0.72]) for (const e of [-1, 1]) { g.mat(T.PAINT, [0.70, 0.71, 0.71]); g.tube([P(q.u + k, 0.0, v + e * 0.22), P(q.u + k, 0.92, v)], 0.018, 6); } const n = 10, st = 1.9 / n; for (let i = 0; i < n; i++) { const a = q.u - 0.95 + i * st; for (const [y0, y1] of [[0.68, 0.90], [0.36, 0.52]]) { g.mat(T.PLUSH, i & 1 ? [0.90, 0.90, 0.87] : [0.78, 0.10, 0.05], 0, 4); block(a, y0, v - 0.018, a + st, y1, v + 0.018, (i ? '0' : '') + (i < n - 1 ? '1' : '')); } }
        for (const [du, dv] of cones(id)) { const c = P(q.u + du, 0, v - q.sg * dv); g.mat(T.PLUSH, [0.88, 0.26, 0.04], 0, 4); g.box(c[0], 0, c[2], 0.30, 0.03, 0.30, wear(62, id) * 1.5); g.lathe(c[0], c[2], [[0.115, 0.03], [0.090, 0.18]], 16); g.lathe(c[0], c[2], [[0.063, 0.34], [0.026, 0.56], [0.020, 0.57], [0.001, 0.57]], 16); g.mat(T.PLUSH, [0.93, 0.93, 0.90], 0, 4); g.lathe(c[0], c[2], [[0.090, 0.18], [0.063, 0.34]], 16); paint('blob', q.u + du, v - q.sg * dv, 1, 0, 0.62, 0.62, [0.55, 0.55, 0.56], 0, 0.0085); }
      }
      if (q.post) {                                      // a post to charge at, between two of them: nothing has ever been plugged in
        const u = q.u + BAY / 2, v = q.v, c = P(u, 0, v), A = frame(u, v, 0, q.sg); g.mat(T.PLUSH, [0.86, 0.88, 0.87], 0, 4); S.bar(g, A, -0.15, 0.15, 0.04, 1.44, -0.09, 0.09); g.mat(T.PAINT, [0.10, 0.105, 0.11]); S.bar(g, A, -0.17, 0.17, 0, 0.04, -0.11, 0.11); S.bar(g, A, -0.155, 0.155, 1.44, 1.47, -0.095, 0.095); g.mat(T.PAINT, [0.10, 0.62, 0.26]); S.rect(g, A, -0.15, 0.94, 0.15, 1.00, 0.094); g.mat(T.PAINT, [0.02, 0.05, 0.045], 1.6, 3); S.rect(g, A, -0.10, 1.12, 0.10, 1.32, 0.094); g.mat(T.PAINT, [0.16, 1.2, 0.42], 3.2, 3); S.rect(g, A, -0.10, 1.375, 0.10, 1.395, 0.096); S.rect(g, A, -0.030, 1.175, 0.030, 1.265, 0.098);
        for (const k of [-1, 1]) { g.mat(T.PLUSH, [0.05, 0.052, 0.058], 0, 4); S.bar(g, A, k * 0.155 - 0.035, k * 0.155 + 0.035, 0.80, 0.90, 0.03, 0.12); g.tube(Array.from({ length: 13 }, (_, i) => { const t = i / 12; return A.p(k * (0.16 + 0.12 * Math.sin(t * 3.14)), 0.84 - 0.62 * Math.sin(t * 3.14) + 0.02, 0.075 - 0.05 * t); }), 0.012, 6); } if (!c) return;
      }
    }
    // Before the shops the lane has a crossing
    if (G.crossing && mine(G.crossing)) { const f = wallAt(G.crossing); for (let i = 0; i < 7; i++) { const u = -1.65 + i * 0.55, a = f.p(u - 0.15, 0.0075, 3.3); mark(m, 'patch', a, f.v(0.30, 0, 0), [f.nx * 3.6, 0, f.nz * 3.6], [0, 1, 0], [1, 1, 0.97], 1.0 + 0.4 * wear(70 + i, s)); } }
    // Signs hang over the ends of some lanes, lit from inside: the floor, which way to drive, which way to the shops
    for (const q of G.signs) if (own(q.u, q.v)) {
      const y1 = lid - BEAM - 0.10, y0 = y1 - 0.42, W = 1.25, ym = (y0 + y1) / 2; for (const k of [-1, 1]) {
        const f = frame(q.u + k * 0.05, q.v, k, 0), dark = [0.93, 0.94, 0.92], right = ax ? k : -k; g.mat(T.PAINT, [0.10, 0.105, 0.11]); S.bar(g, f, -W - 0.03, W + 0.03, y0 - 0.03, y1 + 0.03, -0.05, 0); g.mat(T.PAINT, band, 1.25, 3); S.rect(g, f, -W, y0, W, y1, 0.012); const F = Object.assign({}, f, { p: (u, y, o) => f.p(u, y, (o || 0) + 0.016) }), I = list => { g.mat(T.PAINT, dark, 1.25, 3); for (const e of list) g.quad(...e.map(([a, b]) => F.p(a, b, 0)), f.n, [[0, 0], [1, 0], [1, 1], [0, 1]]); };
        g.mat(T.PAINT, dark, 1.25, 3); S.digit(g, no, F, -W + 0.26, y0 + 0.07, 0.28);
        if (q.shop) { const to = q.shop * k < 0 ? 0 : 1, cx = W - 0.26; words(F, 'shops', 0.02, ym, 1.06, 0.265, 0.004, dark.map(v => v * 1.3), 1.6); I(to ? [[[cx - 0.035, ym + 0.13], [cx + 0.035, ym + 0.13], [cx + 0.035, ym - 0.04], [cx - 0.035, ym - 0.04]], [[cx - 0.12, ym - 0.02], [cx, ym - 0.15], [cx + 0.12, ym - 0.02], [cx, ym - 0.02]]] : [[[cx - 0.035, ym - 0.13], [cx + 0.035, ym - 0.13], [cx + 0.035, ym + 0.04], [cx - 0.035, ym + 0.04]], [[cx - 0.12, ym + 0.02], [cx, ym + 0.15], [cx + 0.12, ym + 0.02], [cx, ym + 0.02]]]); }
        else { const c = 0.02, e = W - 0.32, d = q.way * right; I([[[c - 0.26, ym - 0.10], [c + 0.26, ym - 0.10], [c + 0.24, ym + 0.02], [c - 0.24, ym + 0.02]], [[c - 0.19, ym + 0.02], [c + 0.19, ym + 0.02], [c + 0.13, ym + 0.14], [c - 0.13, ym + 0.14]], [[c - 0.22, ym - 0.14], [c - 0.13, ym - 0.14], [c - 0.13, ym - 0.09], [c - 0.22, ym - 0.09]], [[c + 0.13, ym - 0.14], [c + 0.22, ym - 0.14], [c + 0.22, ym - 0.09], [c + 0.13, ym - 0.09]], [[e - 0.17 * d, ym - 0.035], [e + 0.04 * d, ym - 0.035], [e + 0.04 * d, ym + 0.035], [e - 0.17 * d, ym + 0.035]], [[e + 0.02 * d, ym - 0.12], [e + 0.17 * d, ym], [e + 0.02 * d, ym + 0.12], [e + 0.02 * d, ym]]]); const back = band.map(v => v * 0.75); g.mat(T.PAINT, back, 1.25, 3); g.quad(F.p(c - 0.145, ym + 0.035, 0.004), F.p(c + 0.145, ym + 0.035, 0.004), F.p(c + 0.105, ym + 0.115, 0.004), F.p(c - 0.105, ym + 0.115, 0.004), f.n, [[0, 0], [1, 0], [1, 1], [0, 1]]); for (const u of [-0.17, 0.17]) g.disc(F.p(c + u, ym - 0.04, 0.004), f.n, 0.030, 10); }
      }
      g.mat(T.METAL, STEEL); for (const e of [-0.85, 0.85]) block(q.u - 0.012, y1 + 0.03, q.v + e - 0.012, q.u + 0.012, lid, q.v + e + 0.012, 'tb');
    }
    // The barrier before the ramp: an island with a post on it. The two arms move (lot.js)
    if (G.boom && own(G.boom.u, G.boom.v)) {
      const { u, v, up } = G.boom, c = P(u, 0, v), A = frame(u, v, -up, 0); g.mat(T.PAINT, [0.60, 0.61, 0.60]); block(u - 0.62, 0, v - 0.27, u + 0.62, 0.12, v + 0.27, 'b'); g.mat(T.PAINT, YELLOW); for (const k of [-1, 1]) block(u + k * 0.625 - (k > 0 ? 0.105 : 0), 0, v - 0.275, u + k * 0.625 + (k > 0 ? 0 : 0.105), 0.125, v + 0.275, 'b'); g.mat(T.PLUSH, [0.90, 0.62, 0.05], 0, 4); S.bar(g, A, -0.15, 0.15, 0.12, 1.06, -0.13, 0.13); g.mat(T.PAINT, [0.085, 0.087, 0.092]); S.bar(g, A, -0.17, 0.17, 1.06, 1.10, -0.15, 0.15); S.bar(g, A, -0.09, 0.09, 1.10, 1.17, -0.05, 0.05); g.fine = true; for (const k of [-1, 1]) { const e = frame(u + k * 0.13, v, k, 0); g.mat(T.PAINT, [0.30, 0.21, 0.02]); S.rect(g, e, -0.11, 0.24, 0.11, 0.245, 0.003); S.rect(g, e, -0.11, 0.74, 0.11, 0.745, 0.003); g.mat(T.PAINT, [0.05, 0.05, 0.055]); g.disc(e.p(0.08, 0.49, 0.004), e.n, 0.012, 8); } g.fine = false; paint('blob', u, v, 1, 0, 2.0, 1.2, [0.55, 0.55, 0.56], 0, 0.007);
      toys.push({ kind: 'boom', x: c[0], z: c[2], turn: Math.atan2(A.nx, A.nz), arms: [-1, 1].map(k => (ax ? [k, 0] : [0, k])) });
    }
    for (const [u, v, w, t, a] of G.stains) if (own(u, v)) { paint('blob', u, v, Math.cos(a), Math.sin(a), w * 2, w * 1.5, [t, t, t * 1.02], 0, 0.007); paint('blob', u + Math.cos(a * 3) * w * 1.3, v + Math.sin(a * 3) * w, 1, 0, w * 0.5, w * 0.5, [t, t, t], 0, 0.007); }
    // Every bay has its number, where one drives into it: the floor and two figures more. Some have worn off
    g.fine = true; for (const q of G.bays) { const id = q.n * 17 + s * 301 + K.bx * 7 + K.bz * 91; if (q.use || !own(q.u, q.v + q.sg * 2.5) || wear(80, id) < 0.16) continue; const f = lying(q.u, q.v + q.sg * 4.22, -q.sg), k = 0.52 + 0.30 * wear(81, id), n = q.n % 99 + 1, F = Object.assign({}, f, { p: (a, b, o) => f.p(a, b, 0) }); g.mat(T.PAINT, [k, k, k * 0.97]); [no, Math.floor(n / 10), n % 10].forEach((c, i) => S.digit(g, c, F, (i - 1) * 0.20 + (c === 1 ? -0.04 : 0), -0.13, 0.26)); } g.fine = false;
    for (const [u, v, d] of G.arrows) if (own(u, v)) paint('arrow', u, v, d, 0, 0.85, 1.9, [1, 1, 0.97], 1.05);
    // Here and there black tracks: someone turned into a bay too fast, or stood on the brakes in the lane. A soft band along points (u, v), fading at both ends
    const track = (pts, w, dark) => { const q = BR.INK.patch, x0 = q[0] / 2048, x1 = (q[0] + q[2]) / 2048, y = (q[1] + q[3] / 2) / 2048, L = pts.length - 1, at = i => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(L, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / l * w / 2, (b[0] - a[0]) / l * w / 2]; return [P(pts[i][0] - n[0], 0.0075, pts[i][1] - n[1]), P(pts[i][0] + n[0], 0.0075, pts[i][1] + n[1])]; };
      for (let i = 0; i < L; i++) { const a = at(i), b = at(i + 1), t = lerp(1, dark, smooth(0, 0.35, (i + 0.5) / L) * smooth(1, 0.8, (i + 0.5) / L)); m.mat(0, [t, t, t * 1.01], 0); m.quad(a[0], a[1], b[1], b[0], [0, 1, 0], [[x0, y], [x1, y], [x1, y], [x0, y]]); } };
    const floor_ = pts => pts.every(([u, v]) => ours(Math.floor(u / CELL), Math.floor(v / CELL)));
    for (const q of G.bays) {
      const id = q.n * 31 + s * 1009 + K.bx * 77 + K.bz * 501; if (wear(40, id) > 0.075 || q.car || !own(q.u, q.v + q.sg * 2.5)) continue; const d = wear(41, id) < 0.5 ? 1 : -1, dark = 0.30 + 0.30 * wear(42, id), arc = wear(43, id) < 0.7;
      for (const k of [-0.74, 0.74]) { const pts = []; if (arc) { const R = 4.6 + k, c = [q.u - d * 4.5, q.v + q.sg * 1.6]; for (let i = 0; i <= 14; i++) { const t = i / 14 * 1.32; pts.push([c[0] + d * R * Math.sin(t), c[1] + q.sg * R * Math.cos(t)]); } } else { const v = q.v + q.sg * (ROW / 2 - 1.25) + k, l = 2.6 + 3 * wear(44, id), a = 0.05 * (wear(45, id) - 0.5); for (let i = 0; i <= 22; i++) pts.push([q.u + d * l * (i / 22 - 0.5), v + a * i * i / 54]); } if (floor_(pts)) track(pts, 0.17, dark + 0.12 * (wear(46 + (k > 0 ? 1 : 0), id) - 0.5)); }
    }
    // Where so many have turned off a lane, their tyres have left it darker
    const worn = (u0, u1, v) => { const q = BR.INK.patch, y = (q[1] + q[3] / 2) / 2048, t = [0.83, 0.83, 0.84]; for (const k of [-1, 1]) { const a = (q[0] + q[2] * 0.105) / 2048, b = (q[0] + q[2] * 0.012) / 2048, w = v + k * 0.42; m.mat(0, t, 0); m.quad(P(u0, 0.006, v), P(u1, 0.006, v), P(u1, 0.006, w), P(u0, 0.006, w), [0, 1, 0], [[a, y], [a, y], [b, y], [b, y]]); } };
    for (let i = 0; i < 4; i++) if (!r.ramp || r.ramp.v !== i * 4) for (let u = 0; u < N; u += 2) for (const k of [-2.0, -0.55, 0.55, 2.0]) { const v = (i + 0.5) * ROW + k; if (own((u + 1) * CELL, v) && ours(u, i * 4 + 1) && ours(u + 1, i * 4 + 2)) worn(u * CELL, (u + 2) * CELL, v); }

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
    for (const o of G.fits) if (mine(o.f)) { let n = 0; const e = wallAt(o.f), c = e.p(o.u, 0, 0); fitting(g, m, S.frame(c[0], c[2], e.nx, e.nz), o.kind, lid, () => wear(++n, Math.floor(o.seed * 1e6))); }
    for (const f of G.big) if (mine(f)) { const q = wallAt(f), id = Math.round(f.wx * 3 + f.wz * 71) + s; g.mat(T.PAINT, band); S.digit(g, no, q, 0, 1.36, 1.0); if (ringed) S.halo(g, q, 0, 1.36, 1.0); words(q, 'parked', 0, 2.52, 2.3, 0.29, 0.005, [0.16, 0.16, 0.17]); if (wear(3, id) < 0.5) words(q, 'drip', 1.6, 0.95, 1.6, 1.8, 0.004, [0.72, 0.70, 0.66]); }

    // The shops: four panes of glass with light behind them, a canopy, a sign; a machine that wants to see the ticket, two pots
    if (G.lobby && mine(G.lobby)) {
      const f = wallAt(G.lobby), W = 2.9, H = 2.32, pane = W / 2; g.mat(T.PAINT, [0.17, 0.18, 0.19]); S.bar(g, f, -W - 0.12, W + 0.12, 0, H + 0.12, 0, 0.05);
      for (let i = 0; i < 4; i++) { const u0 = -W + i * pane + 0.03, u1 = u0 + pane - 0.06; m.fine = true; m.mat(0, [1, 1, 1], 0, 6); S.rect(m, f, u0, 0.08, u1, H - 0.02, 0.056); m.fine = false; }   // drawn with the panes of the houses; mode 6: what one sees through them is worked out in the shader, mall()
      g.mat(T.METAL, STEEL); for (let i = 0; i <= 4; i++) S.bar(g, f, -W + i * pane - 0.035, -W + i * pane + 0.035, 0, H, 0.05, 0.085); S.bar(g, f, -W, W, H - 0.03, H + 0.05, 0.05, 0.09); S.bar(g, f, -W, W, 0, 0.10, 0.05, 0.08); for (const u of [-0.16, 0.16]) S.bar(g, f, u - 0.016, u + 0.016, 0.78, 1.42, 0.12, 0.15); g.fine = true; for (const u of [-0.16, 0.16]) for (const y of [0.84, 1.36]) S.bar(g, f, u - 0.012, u + 0.012, y - 0.012, y + 0.012, 0.05, 0.13); g.fine = false;
      g.mat(T.PAINT, [0.22, 0.23, 0.25]); S.bar(g, f, -W - 0.3, W + 0.3, 2.44, 2.56, 0, 0.85); g.mat(T.PAINT, [0.16, 0.17, 0.19]); S.bar(g, f, -1.40, 1.40, 2.56, 3.05, 0.70, 0.84); g.mat(T.PAINT, [0.84, 0.90, 1.0], 0.95, 3); S.rect(g, f, -1.35, 2.59, 1.35, 3.02, 0.845); words(f, 'shops', 0, 2.805, 1.70, 0.425, 0.849, [0.02, 0.06, 0.30]);   // at the front of the canopy, or it hides the sign from everybody who comes near
      { const [a, , b] = f.p(0, 0, 0.95); mark(m, 'patch', [a - f.ux * 1.5 - f.nx * 0.6, 0.007, b - f.uz * 1.5 - f.nz * 0.6], [f.ux * 3, 0, f.uz * 3], [f.nx * 1.2, 0, f.nz * 1.2], [0, 1, 0], [0.50, 0.50, 0.50], 0); g.mat(T.METAL, [0.42, 0.42, 0.40]); S.bar(g, f, -1.40, 1.40, 0, 0.012, 0.42, 1.48); g.mat(T.PLUSH, [0.085, 0.085, 0.092]); S.bar(g, f, -1.36, 1.36, 0.012, 0.020, 0.46, 1.44); }   // a mat in its frame
      { const c = f.p(4.05, 0, 0); BR.bureau.pay(g, m, S.frame(c[0], c[2], f.nx, f.nz)); }
      for (const u of [-3.45, 3.3]) { const [x, , z] = f.p(u, 0, 0.42); g.mat(T.PAINT, [0.72, 0.71, 0.68]); g.lathe(x, z, [[0.20, 0], [0.28, 0.50], [0.30, 0.50], [0.30, 0.55], [0.25, 0.55], [0.24, 0.47]], 20); g.mat(T.STONE, [0.20, 0.15, 0.11]); g.disc([x, 0.47, z], [0, 1, 0], 0.245, 16);
        const k = new BR.Rng(Math.round((x + ox) * 91 + (z + oz) * 57) + s); for (let i = 0; i < 9; i++) { const a = k.f() * 6.283, l = k.range(0.35, 0.95), o = k.range(0.02, 0.15), h = k.range(0.35, 1.0), X = Math.cos(a), Q = Math.sin(a); g.mat(T.PLUSH, k.pick([[0.30, 0.22, 0.12], [0.24, 0.17, 0.10], [0.36, 0.29, 0.15]])); g.tube([[x + X * o, 0.45, z + Q * o], [x + X * (o + l * 0.12), 0.47 + h * 0.55, z + Q * (o + l * 0.12)], [x + X * (o + l * 0.34), 0.47 + h * 0.82, z + Q * (o + l * 0.34)], [x + X * (o + l * 0.55), 0.47 + h * (0.82 - l * 0.35), z + Q * (o + l * 0.55)]], v => 0.010 * (1.15 - v), 5); } }   // whatever grew in them has dried up
    }

    for (const o of G.cars) if (own(o.u, o.v)) { const q = P(o.u, 0, o.v); paint('patch', o.u, o.v, 0, 1, 2.3, 4.9, [0.40, 0.40, 0.41], 0, 0.008); g.span = [0, 30]; g.mat(T.PLUSH, [0.60, 0.63, 0.67]); g.put(covered(), q[0], 0, q[2], o.turn + (ax ? Math.PI / 2 : 0), 1); g.span = [-9, 30]; toys.push({ kind: 'alarm', x: q[0], z: q[2], turn: o.turn + (ax ? Math.PI / 2 : 0) }); }
    const inside = q => q.x >= ox && q.z >= oz && q.x < ox + side && q.z < oz + side;
    G.carts.forEach((o, i) => { if (inside(o)) toys.push({ kind: 'trolley', id: [K.bx, K.bz, s, i].join(), n: o.n, x: o.x - ox, z: o.z - oz, a: o.turn }); });
    m.zone = 0;
  }

  // What moves (lot.js): an arm of the barrier, along x from its hinge; the two lights on the post; the red lamp over a bay in which somebody stands
  function piece(k) {
    const g = new BR.Geo(400); g.zone = Z.GARAGE; g.span = [-9, 30]; if (k === 'arm') { const n = 9, L = 2.95; for (let i = 0; i < n; i++) { const a = 0.12 + i * L / n, b = a + L / n, h = t => lerp(0.055, 0.036, t / 3.1); g.mat(T.PLUSH, i & 1 ? [0.92, 0.92, 0.89] : [0.78, 0.07, 0.05], 0, 4); for (const s of [1, -1]) { g.quad([a, -h(a), s * 0.022], [b, -h(b), s * 0.022], [b, h(b), s * 0.022], [a, h(a), s * 0.022], [0, 0, s], [[a, 0], [b, 0], [b, 0.1], [a, 0.1]]); g.quad([a, s * h(a), -0.022], [b, s * h(b), -0.022], [b, s * h(b), 0.022], [a, s * h(a), 0.022], [0, s, 0], [[a, 0], [b, 0], [b, 0.1], [a, 0.1]]); } } g.mat(T.PLUSH, [0.05, 0.05, 0.055], 0, 4); g.box(0.10 + L + 0.03, -0.045, 0, 0.05, 0.09, 0.05); g.mat(T.PAINT, [0.085, 0.087, 0.092]); g.box(0.02, -0.09, 0, 0.24, 0.18, 0.075); return g.done(); }
    if (k === 'blink') { const c = covered(), at = (a, b) => { const i = (a * 31 + b) * 3; return [[0, 1, 2].map(j => c.p[i + j]), [0, 1, 2].map(j => c.n[i + j])]; }; for (const a of [2, 38]) for (const b of [4, 26]) { const [p, n] = at(a, b); for (let i = 0; i < 9; i++) { const k = i / 8; g.mat(T.PAINT, [lerp(0.62, 1.27, Math.min(1, k * 1.6)), lerp(0.50, 0.50, k), lerp(0.38, 0.05, Math.min(1, k * 1.6))], 0.30 * Math.pow(8.5, k), 3); g.disc(p.map((v, j) => v + n[j] * (0.012 + i * 0.0022)), n, 0.150 * (1 - 0.80 * k), 20); } } return g.done(); }      // seen through the cloth
    if (k === 'eye') { g.mat(T.PAINT, [1.27, 0.06, 0.04], 5.0); g.box(0, -0.020, 0, 0.156, 0.040, 0.106); return g.done(); }
    const c = k === 'go' ? [0.08, 1.1, 0.30] : [1.2, 0.06, 0.03]; for (const s of [1, -1]) { g.mat(T.PAINT, c, 5.5, 3); g.disc([k === 'go' ? 0.045 : -0.045, 0.005, s * 0.053], [0, 0, s], 0.026, 12); } return g.done();
  }
  // Where the lamp over a bay hangs: [along the lane, height, across]
  const eye = (q, lid) => [q.u, lid - BEAM - 0.13 - 0.05, q.v + q.sg * (DEEP + 0.15)];

  BR.garage = { dress, lamps, build, ramp, trolleys, piece, eye, NEST };
}, true);
