/* The neighbourhood: whole districts under the painted sky with streets, lawns and houses that nobody lives in. The first
   half decides what goes where on one storey of a block (dress.js calls it), the second turns it into polygons (build.js).
   Everything on the ground sits on tiles of 1.8 m, 32 to a block. Metres from the block's corner, heights from the storey. */
'use strict';
BR.module(function (BR) {
  const { T, Z, Rng, hash01, clamp, lerp, smooth, CELL } = BR, SIDE = BR.SIDE, U = 1.8, K = 32, S = BR.shapes, W1 = [1, 1, 1];
  const LAWN = 0, ROAD = 1, PAVE = 2, HOUSE = 3, DRIVE = 4, PATH = 5, WELL = 6, STAIRS = 7;
  const KERB = 0.12, FLOOR = 0.15, WALL = 2.6, CEIL = 2.5, EAVE = 0.45, OUT = 0.2, IN = 0.12;   // the road lies a kerb lower than the lawn, the floor of a house a step higher
  const UP = 2.95, PEAK = 1.8, DEPTH = 2.12, HATCH = 0.75, RUN = 3.6;                           // the upper floor, the ridge above the walls; a cellar's floor, half the width of its stairs and how far out they reach

  const OAK = [0.74, 0.47, 0.27], PLANK = [0.60, 0.44, 0.30];                                   // the wood of the stairs: in the house, and of those down to the cellar

  // ---- the plan --------------------------------------------------------------------------------
  // Streets run through a whole district: one for every column of blocks, one for every second row. They keep clear of the
  // stairwells and stop short of the painted walls in a turning place
  function grid(bx, bz, s) {
    const D = BR.region(bx, bz, s), cx = Math.round(D.px), cz = Math.round(D.pz), same = (x, z) => { if (!BR.town(x, z, s)) return false; const q = BR.region(x, z, s); return q.i === D.i && q.j === D.j; };
    const line = v => {
      const hit = []; for (let k = -5; k <= 5; k++) { const x = v ? bx : cx + k, z = v ? cz + k : bz, w = same(x, z) && BR.wellOf(x, z); if (w && w.s0 <= s && s < w.s0 + w.n) hit.push(v ? [w.x0 * 2, w.x1 * 2] : [w.z0 * 2, w.z1 * 2]); }
      return [14, 13, 15, 12, 16, 11, 17, 10, 18, 9, 19].find(c => hit.every(([a, b]) => b <= c - 2 || a >= c + 6)) ?? 14;
    };
    return { D, X: line(1), Z: (bz - cz) % 2 === 0 ? line(0) : -1, west: same(bx - 1, bz), east: same(bx + 1, bz), north: same(bx, bz - 1), south: same(bx, bz + 1) };
  }

  const PAINTS = [[[0.99, 0.97, 0.90], [1.02, 0.84, 0.42]], [[0.44, 0.76, 0.92], [1.0, 0.96, 0.86]], [[1.04, 0.62, 0.52], [1.0, 0.95, 0.84]], [[0.50, 0.84, 0.58], [1.02, 0.92, 0.62]], [[1.04, 0.70, 0.74], [0.62, 0.82, 0.94]], [[1.0, 0.98, 0.94], [1.0, 0.98, 0.94]]];
  const ROOFS = [[0.80, 0.26, 0.20], [0.34, 0.37, 0.42], [0.26, 0.46, 0.46], [0.52, 0.34, 0.24]], DOORS = [[0.80, 0.13, 0.10], [0.10, 0.30, 0.62], [0.95, 0.76, 0.14], [0.12, 0.42, 0.26]];

  function dress(L, rng, r) {
    const kit = BR.kit, seed = BR.getSeed(), G = grid(L.bx, L.bz, L.s), D = G.D, look = new Rng(BR.hash(D.i * 7 + L.s, D.j, seed + 880));   // what the houses of one district have in common
    const paints = look.pick(PAINTS), roof = look.pick(ROOFS), deep = 4 + look.int(2), wide = 5 + look.int(2), yard = 3, porch = look.chance(0.5), louvres = look.chance(0.65), door = look.int(3), park = !(!L.bx && !L.bz) && rng.chance(0.2);
    const more = new Rng(BR.hash(L.bx * 11 + L.s, L.bz, seed + 881)), white = look.chance(0.65), tap = look.pick([[0.86, 0.12, 0.09], [0.98, 0.74, 0.10]]);   // fences, hydrants and hoops are drawn from lots of their own
    const M = L.meadow = { town: true, p: rng.f() * 6, bumps: [], flat: [], wells: L.rooms.filter(q => q.well).map(q => ({ x0: q.x0 * CELL, z0: q.z0 * CELL, x1: q.x1 * CELL, z1: q.z1 * CELL })), tower: null, wheel: null, map: new Uint8Array(K * K), gap: null, houses: [], trees: [], posts: [], letters: [], hedges: [], lines: [], fences: [], bars: [], taps: [], hoops: [] };
    const map = M.map, busy = new Uint8Array(K * K), cells = (x0, z0, x1, z1, fn) => { for (let z = Math.max(0, z0); z < Math.min(K, z1); z++) for (let x = Math.max(0, x0); x < Math.min(K, x1); x++) fn(x + z * K, x, z); }, fill = (x0, z0, x1, z1, v) => cells(x0, z0, x1, z1, i => { map[i] = v; });
    const roads = [], add = (x0, z0, x1, z1) => roads.push([x0, z0, x1, z1]), a0 = G.north ? 0 : 5, a1 = G.south ? K : K - 5, b0 = G.west ? 0 : 5, b1 = G.east ? K : K - 5;
    add(G.X, a0, G.X + 4, a1); if (!G.north) add(G.X - 2, 5, G.X + 6, 12); if (!G.south) add(G.X - 2, K - 12, G.X + 6, K - 5);
    if (G.Z >= 0) { add(b0, G.Z, b1, G.Z + 4); if (!G.west) add(5, G.Z - 2, 12, G.Z + 6); if (!G.east) add(K - 12, G.Z - 2, K - 5, G.Z + 6); }
    const past = (v, open, d) => (v === 0 || v === K ? v : v + d); for (const [x0, z0, x1, z1] of roads) fill(past(x0, 0, -1), past(z0, 0, -1), past(x1, 0, 1), past(z1, 0, 1), PAVE); for (const q of roads) fill(...q, ROAD);
    // A little green with a tree in the middle of every turning place
    const isle = (x, z) => { fill(x, z, x + 2, z + 2, LAWN); cells(x, z, x + 2, z + 2, i => { busy[i] = 1; }); const r = more.range(1.1, 1.5), t = { x: (x + 1) * U, z: (z + 1) * U, y: 0, r, h: more.range(2.5, 3.0) + r * 0.75 }; M.trees.push(t); kit.round(L, t.x, t.z, 0.16, -1, 5); };
    if (!G.north) isle(G.X + 1, 7); if (!G.south) isle(G.X + 1, K - 9); if (G.Z >= 0) { if (!G.west) isle(7, G.Z + 1); if (!G.east) isle(K - 9, G.Z + 1); }
    const fence = (x0, z0, x1, z1) => { const o = { x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1) }; M.fences.push(o); L.solids.push({ x0: o.x0 - 0.06, z0: o.z0 - 0.06, x1: o.x1 + 0.06, z1: o.z1 + 0.06, y0: -1, y1: 0.92, rail: true }); };
    for (const w of L.rooms) if (w.well) { fill(w.x0 * 2, w.z0 * 2, w.x1 * 2, w.z1 * 2, WELL); const [x, z] = BR.doorstep(w); cells(w.x0 * 2 - 1, w.z0 * 2 - 1, w.x1 * 2 + 1, w.z1 * 2 + 1, i => { busy[i] = 1; }); cells(x * 2 - 1, z * 2 - 1, x * 2 + 3, z * 2 + 3, i => { busy[i] = 1; }); }
    for (let i = 0; i < K; i++) for (const [x, z, d] of [[i, 0, 2], [i, K - 1, 3], [0, i, 0], [K - 1, i, 1]]) { const e = kit.edge(L, x >> 1, z >> 1, d); if (e !== BR.E.WALL && e !== BR.E.OPEN) cells(x - 1, z - 1, x + 2, z + 2, k => { busy[k] = 1; }); }   // whoever comes in from the building finds the way clear

    // Houses along the streets, one like the other, each with its drive, its path and its letter box
    const free = (x0, z0, x1, z1) => { if (x0 < 2 || z0 < 2 || x1 > K - 1 || z1 > K - 1) return false; let ok = true; cells(x0, z0, x1, z1, i => { if (map[i] || busy[i]) ok = false; }); return ok; };
    // Is there room for a cellar, that is, only an ordinary low ceiling in the storey below?
    const hollow = (x0, z0, x1, z1) => { if (!L.s) return true; let ok = true; for (let z = z0 >> 1; z <= (z1 - 1) >> 1; z++) for (let x = x0 >> 1; x <= (x1 - 1) >> 1; x++) if (BR.voidAt(L.gx + x, L.gz + z, L.s - 1) || BR.ceilAt(L.gx + x, L.gz + z, L.s - 1) > 2.95) ok = false; return ok; };
    const lot = (d, kerb, a, w) => {                       // d: the way the front looks, 0 west 1 east 2 north 3 south; kerb: first tile behind the pavement; a: where along the street
      const v = d < 2, sg = d & 1 ? -1 : 1, box = (p, q, u0, u1) => { const c0 = kerb + (sg > 0 ? p : -q), c1 = kerb + (sg > 0 ? q : -p); return v ? [c0, u0, c1, u1] : [u0, c0, u1, c1]; };   // from p to q tiles behind the pavement
      const drive = rng.chance(0.5) ? [a - 2, a] : [a + w, a + w + 2], two = rng.chance(0.45), dp = two ? 5 : deep, whole = box(0, yard + dp, Math.min(a, drive[0]), Math.max(a + w, drive[1])); if (!free(...whole) || !free(...box(yard, yard + dp + 1, a - 1, a + w + 1))) return false;
      const at = 1 + (door + (d & 1)) % (w - 2), h = box(yard, yard + dp, a, a + w); fill(...h, HOUSE); fill(...box(0, yard + 2, ...drive), DRIVE); fill(...box(0, yard, a + at, a + at + 1), PATH);
      const garden = box(yard + dp, yard + dp + 4, a, a + w), [x0, z0, x1, z1] = h.map(q => q * U), k = M.houses.length, mid = i => ((d === 1 || d === 2 ? w - 1 - i : i) + 0.5) * U - w * U / 2;
      const H = { x0, z0, x1, z1, d, w: w * U, dep: dp * U, floors: two ? 2 : 1, top: two ? 5.6 : WALL, cellar: null, door: mid(at), paint: paints[(k + (d & 1)) % 2], roof, leaf: rng.pick(DOORS), porch, louvres, flip: rng.chance(0.5), rnd: rng.f(), wide: w > 5, ajar: rng.range(1.35, 1.9) };
      // Some have a cellar, with a way in from outside like a storm shelter: double doors on a slope against the back wall
      { let i = 0; for (let q = 1; q < w; q++) if (Math.abs(mid(q) - (H.flip ? -0.2 : 0.2)) < Math.abs(mid(i) - (H.flip ? -0.2 : 0.2))) i = q; const out = box(yard + dp, yard + dp + 2, a + i, a + i + 1);
        if (rng.chance(0.5) && free(...box(yard + dp, yard + dp + 3, a + i - 1, a + i + 2)) && hollow(...h) && hollow(...out)) { fill(...out, STAIRS); const [p, q, u, o] = out.map(e => e * U); H.cellar = { u: mid(i), x0: p, z0: q, x1: u, z1: o, along: v, wall: v ? (sg > 0 ? p : u) : sg > 0 ? q : o }; cells(...box(yard + dp + 2, yard + dp + 4, a + i, a + i + 1), e => { busy[e] = 1; }); } }
      M.houses.push(H); solids(L, H, kit, r); const pale = white && more.chance(0.6);
      if (pale) {                                          // white palings round the front garden, open where the path comes in
        const e = 0.07, at_ = (p, u) => (v ? [(kerb + sg * p) * U, u * U] : [u * U, (kerb + sg * p) * U]), run = (p, u, q, w) => fence(...at_(p, u), ...at_(q, w)); cells(...box(0, yard, a, a + w), i => { busy[i] = 1; });
        run(e, a + e, e, a + at - 0.03); run(e, a + at + 1.03, e, a + w - e); run(e, a + e, yard - 0.03, a + e); run(e, a + w - e, yard - 0.03, a + w - e);
      }
      if (more.chance(0.35)) { const u = (drive[0] + drive[1]) / 2 * U, c = (kerb + sg * (yard + 2.1)) * U, q = v ? [c, u] : [u, c]; M.hoops.push({ x: q[0], z: q[1], nx: v ? -sg : 0, nz: v ? 0 : -sg }); kit.round(L, q[0], q[1], 0.07, -1, 3.4); }
      if ((H.cellar ? free(...garden.map((e, i) => (v ? i === (sg > 0 ? 0 : 2) : i === (sg > 0 ? 1 : 3)) ? e + sg * 3 : e)) : free(...garden)) && rng.chance(0.6)) {            // a hedge round the back garden, with a way in beside the house
        cells(...garden, i => { busy[i] = 2; }); const [gx0, gz0, gx1, gz1] = garden.map(q => q * U), t = 0.35, far = v ? (sg > 0 ? gx1 : gx0) : sg > 0 ? gz1 : gz0, put = (p, q, u, w) => { const o = { x0: Math.min(p, u), z0: Math.min(q, w), x1: Math.max(p, u), z1: Math.max(q, w) }; if (pale) { const mx = (o.x0 + o.x1) / 2, mz = (o.z0 + o.z1) / 2; if (o.x1 - o.x0 > o.z1 - o.z0) fence(o.x0 + 0.35, mz, o.x1 - 0.35, mz); else fence(mx, o.z0 + 0.35, mx, o.z1 - 0.35); return; } M.hedges.push(o); L.solids.push(Object.assign({ y0: -1, y1: 0.98, rail: true }, o)); };
        if (v) { put(far - sg * t * 2, gz0, far, gz1); put(sg > 0 ? gx0 + 1.6 : gx0, gz0, sg > 0 ? gx1 : gx1 - 1.6, gz0 + t * 2); put(gx0, gz1 - t * 2, gx1, gz1); } else { put(gx0, far - sg * t * 2, gx1, far); put(gx0, sg > 0 ? gz0 + 1.6 : gz0, gx0 + t * 2, sg > 0 ? gz1 : gz1 - 1.6); put(gx1 - t * 2, gz0, gx1, gz1); }
      }
      { const u = (drive[0] < a ? drive[1] + 0.3 : drive[0] - 0.3) * U, c = (kerb + sg * 0.25) * U, q = v ? [c, u] : [u, c]; M.letters.push({ x: q[0], z: q[1], d, c: H.leaf }); kit.round(L, q[0], q[1], 0.09, -1, 1.15); }
      return true;
    };
    if (!park) for (const [d, kerb, len] of [[1, G.X - 1, 0], [0, G.X + 5, 0]].concat(G.Z >= 0 ? [[3, G.Z - 1, 1], [2, G.Z + 5, 1]] : [])) for (let a = 2 + rng.int(2); a < K - wide;) { if (rng.chance(0.9) && lot(d, kerb, a, wide)) a += wide + 3; else a++; }
    else {                                                 // or a green with the playground on it
      const spots = []; for (let i = 0; i < 60; i++) { const x = rng.range(9, SIDE - 9), z = rng.range(9, SIDE - 9); spots.push([x, z]); }
      const room = (x, z) => { let d = Math.min(x, z, SIDE - x, SIDE - z); cells(0, 0, K, K, (i, a, b) => { if (map[i]) d = Math.min(d, Math.hypot(Math.max(a * U - x, 0, x - (a + 1) * U), Math.max(b * U - z, 0, z - (b + 1) * U))); }); return d; };
      const t = spots.find(q => room(...q) > 7.6), w = spots.find(q => room(...q) > 4.2 && (!t || Math.hypot(q[0] - t[0], q[1] - t[1]) > 9));
      if (t) { M.flat.push([t[0], t[1], 4.2, 0.68]); M.tower = { x: t[0], z: t[1], y: 0.68, turn: rng.int(4) }; kit.tower(L, M, r); }
      if (w) { M.flat.push([w[0], w[1], 2.2, 0.4]); M.wheel = { x: w[0], z: w[1], y: 0.4 }; kit.round(L, w[0], w[1], 1.75, -9, 1.6); L.props.push({ kind: 'wheel', x: w[0], z: w[1], y: 0.4, r: 0, ringed: false }); }
    }

    // Street lamps on the pavement, and the broken line down the middle of the road
    const isRoad = (x, z) => x >= 0 && z >= 0 && x < K && z < K && map[x + z * K] === ROAD, walk = (x, z) => x >= 0 && z >= 0 && x < K && z < K && map[x + z * K] === PAVE;
    const aside = (i, at) => (at(i) !== PATH ? i : at(i + 1) !== PATH ? i + 1 : i - 1);   // never right in front of somebody's door
    for (let i = 3; i < K; i += 9) for (const [x, z, nx, nz, on] of [[(G.X + (i % 2 ? 0 : 4)) * U + (i % 2 ? -0.35 : 0.35), (aside(i, k => map[G.X + (i % 2 ? -2 : 5) + k * K]) + 0.5) * U, i % 2 ? 1 : -1, 0, walk(G.X + (i % 2 ? -1 : 4), i)], [(aside(i, k => map[k + (G.Z + (i % 2 ? -2 : 5)) * K]) + 0.5) * U, (G.Z + (i % 2 ? 0 : 4)) * U + (i % 2 ? -0.35 : 0.35), 0, i % 2 ? 1 : -1, G.Z >= 0 && walk(i, G.Z + (i % 2 ? -1 : 4))]]) if (on) { M.posts.push({ x, z, nx, nz }); kit.round(L, x, z, 0.11, -1, 5); }
    const zebra = i => G.Z >= 0 && [G.Z - 1, G.Z + 4].some(q => q === i || q === i + 1), zebraX = i => [G.X - 1, G.X + 4].some(q => q === i || q === i + 1);
    for (let i = 0; i < K; i += 2) { if (zebra(i)) { /* a zebra crossing */ } else if (isRoad(G.X - 1, i) || isRoad(G.X - 1, i + 1)) { /* a crossing or a turning place */ } else if (isRoad(G.X, i) && isRoad(G.X, i + 1)) M.lines.push([(G.X + 2) * U, (i + 1) * U, 0]); if (G.Z >= 0 && !zebraX(i) && !isRoad(i, G.Z - 1) && !isRoad(i + 1, G.Z - 1) && isRoad(i, G.Z) && isRoad(i + 1, G.Z)) M.lines.push([(i + 1) * U, (G.Z + 2) * U, 1]); }

    if (G.Z >= 0) for (let i = 0; i < 8; i++) {            // where two streets meet one crosses on the stripes
      const o = (i + 0.5) * 0.9; for (const q of [G.Z - 1, G.Z + 4]) if (isRoad(G.X, q) && walk(G.X - 1, q) && walk(G.X + 4, q)) M.bars.push([G.X * U + o, (q + 0.5) * U, 0.46, 1.45]); for (const q of [G.X - 1, G.X + 4]) if (isRoad(q, G.Z) && walk(q, G.Z - 1) && walk(q, G.Z + 4)) M.bars.push([(q + 0.5) * U, G.Z * U + o, 1.45, 0.46]);
    }
    for (let i = 0, n = 2; i < 30 && n > 0; i++) {         // a hydrant or two, clear of the lamps, the drives and the crossings
      const v = G.Z < 0 || more.chance(0.5), k = 3 + more.int(K - 6), sd = more.chance(0.5), a = (v ? G.X : G.Z) + (sd ? 4 : -1), [tx, tz] = v ? [a, k] : [k, a], [bx, bz] = v ? [sd ? 1 : -1, 0] : [0, sd ? 1 : -1]; if (!walk(tx, tz) || busy[tx + tz * K] || !isRoad(tx - bx, tz - bz) || map[tx + bx + (tz + bz) * K] !== LAWN) continue;
      const x = (tx + 0.5 + bx * 0.22) * U, z = (tz + 0.5 + bz * 0.22) * U; if (M.posts.some(p => Math.hypot(p.x - x, p.z - z) < 3) || M.taps.some(p => Math.hypot(p.x - x, p.z - z) < 20)) continue; M.taps.push({ x, z, c: tap, v }); kit.round(L, x, z, 0.17, -1, 0.72); n--;
    }

    // How far every corner of the tiles is from anything level, for the lie of the land: first along each row of tiles, then across the rows
    const g = M.gap = new Float32Array((K + 1) * (K + 1)), along = new Uint8Array(K * (K + 1)), hard = (x, z) => map[x + z * K] || busy[x + z * K];
    for (let z = 0; z < K; z++) {
      let d = 99; for (let x = 0; x <= K; x++) { d = x && hard(x - 1, z) ? 0 : Math.min(99, d + 1); along[x + z * (K + 1)] = d; }
      d = 99; for (let x = K; x >= 0; x--) { d = x < K && hard(x, z) ? 0 : Math.min(99, d + 1); const k = x + z * (K + 1); if (d < along[k]) along[k] = d; }
    }
    for (let z = 0; z <= K; z++) for (let x = 0; x <= K; x++) {
      let best = 1e9, dx = 0, dz = 0; for (let b = 0; b < K; b++) { const u = along[x + b * (K + 1)], v = b >= z ? b - z : z - b - 1; if (u < 99 && u * u + v * v < best) { best = u * u + v * v; dx = u; dz = v; } }
      g[x + z * (K + 1)] = Math.min(x, z, K - x, K - z, best < 1e9 ? Math.hypot(dx, dz) : K) * U;
    }
    for (let i = park ? 9 : 5; i > 0; i--) M.bumps.push([rng.range(5, SIDE - 5), rng.range(5, SIDE - 5), rng.range(8, 14), rng.range(0.6, park ? 2.1 : 1.5)]);

    // Trees, round as if from a toy box
    for (let i = 0, n = park ? 9 : 6; i < 40 && n > 0; i++) {
      const x = rng.range(2.5, SIDE - 2.5), z = rng.range(2.5, SIDE - 2.5), i0 = Math.floor(x / U) + Math.floor(z / U) * K; if (map[i0] || busy[i0] || gapAt(M, x, z) < 0.9) continue;
      if (M.trees.some(t => Math.hypot(t.x - x, t.z - z) < 4.5) || M.fences.some(f => x > f.x0 - 0.6 && x < f.x1 + 0.6 && z > f.z0 - 0.6 && z < f.z1 + 0.6) || M.houses.some(h => x > h.x0 - 2.2 && x < h.x1 + 2.2 && z > h.z0 - 2.2 && z < h.z1 + 2.2) || M.flat.some(f => Math.hypot(f[0] - x, f[1] - z) < f[2] + 2.5)) continue;
      const rad = rng.range(0.95, 1.9), y = lawn(M, x, z); M.trees.push({ x, z, y, r: rad, h: y + rng.range(2.3, 3.0) + rad * 0.75 }); kit.round(L, x, z, 0.16, -1, 5); n--;
    }
    for (let z = 0; z < BR.BLOCK; z++) for (const [x, d] of [[0, 0], [BR.BLOCK - 1, 1]]) glow(x, z, d); for (let x = 0; x < BR.BLOCK; x++) for (const [z, d] of [[0, 2], [BR.BLOCK - 1, 3]]) glow(x, z, d);
    function glow(x, z, d) { const e = kit.edge(L, x, z, d); if (e !== BR.E.OPEN && BR.PASS[e]) kit.glow(L, r, kit.face(d, x, z, 1), 0, 2.4, { c: [1.0, 1.0, 0.96], i: 2.6, reach: 11 }); }
    for (let i = 0; i < 2; i++) { const x = rng.range(4, SIDE - 4), z = rng.range(4, SIDE - 4), t = map[Math.floor(x / U) + Math.floor(z / U) * K]; if (t !== HOUSE && t !== WELL && kit.wellGap(M, x, z) > 1) kit.ball(L, x, z, rng.int(5), 0.2, 0.2 + height(M, x, z)); }
  }

  // ---- the lie of the land ---------------------------------------------------------------------
  function gapAt(M, x, z) { const u = clamp(x / U, 0, K - 1e-4), v = clamp(z / U, 0, K - 1e-4), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, g = M.gap, k = i + j * (K + 1); return lerp(lerp(g[k], g[k + 1], a), lerp(g[k + K + 1], g[k + K + 2], a), b); }
  // The grass: level beside everything that was built, low hills where nothing was
  function lawn(M, x, z) {
    const e = smooth(0.4, 8.5, gapAt(M, x, z)); let h = 0; if (e > 0) { for (const b of M.bumps) { const dx = x - b[0], dz = z - b[1], q = (dx * dx + dz * dz) / (b[2] * b[2]); if (q < 1) { const w = 1 - q; h += b[3] * w * w * (1 + 0.5 * q); } } h += (Math.sin(x * 0.31 + M.p) + Math.sin(z * 0.37 - M.p)) * 0.07 + 0.10; h = Math.max(0, h); if (h > 1.2) h = 1.2 + 1.1 * (1 - Math.exp((1.2 - h) / 1.1)); h *= e; }
    for (const f of M.flat) { const d = Math.hypot(x - f[0], z - f[1]); if (d < f[2] + 2.5) h = lerp(f[3], h, smooth(f[2], f[2] + 2.5, d)); } return h;
  }
  const tile = (M, x, z) => M.map[clamp(Math.floor(x / U), 0, K - 1) + clamp(Math.floor(z / U), 0, K - 1) * K];
  // Height of whatever is underfoot
  function height(M, x, z) { const t = tile(M, x, z); return t === LAWN ? lawn(M, x, z) : t === ROAD ? -KERB : t === HOUSE ? FLOOR : t === STAIRS ? ramp(M, x, z) : 0; }
  const within = (q, x, z) => x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1;
  function ramp(M, x, z) { for (const h of M.houses) { const c = h.cellar; if (c && within(c, x, z)) return -DEPTH * (1 - clamp(Math.abs((c.along ? x : z) - c.wall) / RUN, 0, 1)); } return 0; }
  const below = (M, x, z) => M.houses.some(h => h.cellar && within(h, x, z));
  // The same for somebody dy above the lawn: whoever is well below it is in a cellar
  function stand(M, x, z, dy, Y, out) { if (dy < -0.5 && tile(M, x, z) === HOUSE && below(M, x, z)) { out.head = Math.min(out.head, Y - 0.2); return -DEPTH; } return height(M, x, z); }
  const tread = (M, x, z, dy) => { const t = tile(M, x, z); return t === LAWN ? null : t === HOUSE && dy > -0.5 ? 'carpet' : 'stone'; };

  // ---- one house -------------------------------------------------------------------------------
  // Seen from the street: u from left to right about the middle of the front, v from the front to the back. Downstairs one
  // room along the front and two behind it, or with a kitchen beside the first in the wider ones. Where there is an upper
  // floor, wooden stairs climb along the wall behind the front room, from the middle of the house to a landing by the side wall,
  // with four rooms round it
  function plan(H) {
    const W = H.w / 2, D = H.dep, m = H.flip ? -1 : 1, two = H.floors > 1, mid = two ? 4.9 : Math.round(D * 0.54 * 10) / 10, n = (two ? 0.3 : 0.5) * m, k = H.wide && !two ? -m * (W - 3.3) : null, door = [H.door - 0.5, H.door + 0.5];
    const win = (c, w, y = FLOOR) => ({ a: c - w / 2, b: c + w / 2, y0: y + 0.85, y1: y + 1.95, win: true }), way = (c, w, y = FLOOR) => ({ a: c - w / 2, b: c + w / 2, y0: y, y1: y + 2.0 });
    const clash = c => c - 0.9 < door[1] + 0.25 && c + 0.9 > door[0] - 0.25 || (k !== null && Math.abs(c - k) < 1.05), front = [-W + 1.6, -W / 3, 0, W / 3, W - 1.6].filter(c => !clash(c)), put = []; for (const c of [front[0], front[front.length - 1], ...front]) if (c !== undefined && put.every(q => Math.abs(q - c) > 2.1)) put.push(c);
    const shell = (f, b, s) => [{ along: 1, c: OUT / 2, a0: -W, a1: W, t: OUT, out: -1, ops: f }, { along: 1, c: D - OUT / 2, a0: -W, a1: W, t: OUT, out: 1, ops: b }, { along: 0, c: -W + OUT / 2, a0: 0, a1: D, t: OUT, out: -1, ops: s() }, { along: 0, c: W - OUT / 2, a0: 0, a1: D, t: OUT, out: 1, ops: s() }];
    const inner = (along, c, a0, a1, ops) => ({ along, c, a0, a1, t: IN, out: 0, ops }), floors = [];
    {
      const walls = shell([{ a: door[0], b: door[1], y0: FLOOR, y1: FLOOR + 2.0, main: true }, ...put.map(c => win(c, 1.5))], [win((n - W) / 2, 1.5), win((n + W) / 2, 1.5)], () => [win(two ? 1.9 : mid / 2, 1.3), win((mid + D) / 2, 1.1)]), list = [{ u0: -W, u1: n, v0: mid, v1: D }, { u0: n, u1: W, v0: mid, v1: D }];
      walls.push(inner(1, mid, -W + OUT, W - OUT, two ? [way(2.5 * m, 0.95)] : [way(n - 1.3, 0.95), way(n + 1.3, 0.95)]), inner(0, n, mid + IN / 2, D - OUT, two ? [way((mid + D) / 2, 0.95)] : []));
      if (k === null) list.unshift({ u0: -W, u1: W, v0: 0, v1: mid }); else { walls.push(inner(0, k, OUT, mid - IN / 2, [way(mid / 2, 1.8)])); list.unshift({ u0: -W, u1: k, v0: 0, v1: mid, tiled: k < 0 }, { u0: k, u1: W, v0: 0, v1: mid, tiled: k > 0 }); }
      floors.push({ y: FLOOR, ceil: two ? 2.62 : CEIL, lo: -0.1, hi: two ? 2.8 : WALL, walls, list });
    }
    let stairs = null; if (two) {
      const F = mid - 2.05, walls = shell([-0.72, -0.28, 0.28, 0.72].map(q => win(q * W, 1.1, UP)), [win((n - W) / 2, 1.5, UP), win((n + W) / 2, 1.1, UP)], () => [win(F / 2, 1.1, UP), win((F + mid) / 2, 0.8, UP), win((mid + D) / 2, 1.1, UP)]);
      walls.push(inner(1, mid, -W + OUT, W - OUT, [way(2.5 * m, 0.95, UP)]), inner(0, n, mid + IN / 2, D - OUT, [way((mid + D) / 2, 0.95, UP)]), inner(1, F, -W + OUT, W - OUT, [way(-W / 2, 0.95, UP), way(W / 2, 0.95, UP)]), inner(0, 0, OUT, F - IN / 2, []));
      floors.push({ y: UP, ceil: 5.4, lo: 2.8, hi: H.top, walls, list: [{ u0: -W, u1: 0, v0: 0, v1: F }, { u0: 0, u1: W, v0: 0, v1: F }, { u0: -W, u1: W, v0: F, v1: mid }, { u0: -W, u1: n, v0: mid, v1: D }, { u0: n, u1: W, v0: mid, v1: D }] });
      const from = m * (5.65 - W), to = m * (1.25 - W), open = m * (4.88 - W); stairs = { m: -m, from, to, open,   // m: the way they climb
        v0: mid - 1.06, v1: mid - 0.06, hole: [Math.min(open, to), Math.max(open, to), mid - 1.06, mid - 0.06] };
    }
    for (const fl of floors) {
      for (const q of fl.list) q.light = [];
      for (const w of fl.walls) if (w.out) for (const o of w.ops) { const c = (o.a + o.b) / 2, u = w.along ? c : w.c, v = w.along ? w.c : c, a = u - (w.along ? 0 : w.out * 0.3), b = v - (w.along ? w.out * 0.3 : 0), q = fl.list.find(q => a > q.u0 && a < q.u1 && b > q.v0 && b < q.v1); if (q) q.light.push({ u, v, y: (o.y0 + o.y1) / 2, nu: w.along ? 0 : -w.out, nv: w.along ? -w.out : 0, area: (o.b - o.a) * (o.y1 - o.y0) }); }
    }
    return { floors, stairs, W, D, mid };
  }
  // A rectangle [u0, u1, v0, v1] without the hole in it, as up to four others
  const minus = ([a, b, c, d], h) => (!h || h[0] >= b || h[1] <= a || h[2] >= d || h[3] <= c ? [[a, b, c, d]] : [[a, b, c, Math.max(c, h[2])], [a, b, Math.min(d, h[3]), d], [a, Math.max(a, h[0]), Math.max(c, h[2]), Math.min(d, h[3])], [Math.min(b, h[1]), b, Math.max(c, h[2]), Math.min(d, h[3])]].filter(q => q[1] - q[0] > 1e-3 && q[3] - q[2] > 1e-3));
  const NX = [-1, 1, 0, 0], NZ = [0, 0, -1, 1];
  // The front of a house as a frame: p(u, y, o), o out into the street
  const frontOf = (H, ox, oz) => { const nx = NX[H.d], nz = NZ[H.d]; return S.frame((H.d === 0 ? H.x0 : H.d === 1 ? H.x1 : (H.x0 + H.x1) / 2) - ox, (H.d === 2 ? H.z0 : H.d === 3 ? H.z1 : (H.z0 + H.z1) / 2) - oz, nx, nz); };
  const area = (f, u0, u1, v0, v1) => { const a = f.p(u0, 0, -v0), b = f.p(u1, 0, -v1); return { x0: Math.min(a[0], b[0]), z0: Math.min(a[2], b[2]), x1: Math.max(a[0], b[0]), z1: Math.max(a[2], b[2]) }; };
  const towards = v => (v[0] > 0.5 ? 0 : v[0] < -0.5 ? 1 : v[2] > 0.5 ? 2 : 3);                        // the direction of a flight, see layout.js
  const slope = v => lerp(0.85, 0.15, clamp(v / RUN, 0, 1));                                           // how high the cheeks of a cellar door are, v out from the wall
  function solids(L, H, kit, r) {
    const f = frontOf(H, 0, 0), { floors, stairs: st, W, D } = plan(H), box = (u0, u1, v0, v1, y0, y1, o) => L.solids.push(Object.assign(area(f, u0, u1, v0, v1), { y0, y1 }, o)), walk = (u0, u1, v0, v1, o) => L.walks.push(Object.assign(area(f, u0, u1, v0, v1), { kind: 'house', room: r.id, solid: false, t: 0.3, guard: false }, o));
    for (const fl of floors) for (const w of fl.walls) { let a = w.a0; const y0 = fl.lo - 0.02, y1 = fl.hi + (fl.hi === H.top ? 0 : -0.1), run = b => { if (b - a > 0.01) { if (w.along) box(a, b, w.c - w.t / 2, w.c + w.t / 2, y0, y1); else box(w.c - w.t / 2, w.c + w.t / 2, a, b, y0, y1); } }; for (const o of w.ops.filter(o => !o.win).sort((p, q) => p.a - q.a)) { run(o.a); a = o.b; } run(w.a1); }
    if (st) {                                              // the stairs, the upper floor round them, and the railing up there
      walk(st.from, st.to, st.v0, st.v1, { y0: FLOOR, y1: UP, dir: towards(f.v(st.m, 0, 0)), guard: true, stone: true, on: 'stone' }); for (const q of minus([-W + 0.1, W - 0.1, 0.1, D - 0.1], st.hole)) walk(...q, { y0: UP, y1: UP, dir: 0, on: 'carpet' });
      for (let i = 1; i < 5; i++) box(lerp(st.from, st.to, i / 5), lerp(st.from, st.to, (i + 1) / 5), st.v0, st.v1, -0.12, lerp(FLOOR, UP, i / 5) - 0.24);   // nobody walks through them from the side, and whoever climbs them is clear of it by more than a shoulder
      box(st.open, st.to, st.v0 - 0.04, st.v0 + 0.04, UP - 0.05, UP + 0.9, { rail: true }); box(st.open - 0.04, st.open + 0.04, st.v0, st.v1, UP - 0.05, UP + 0.9, { rail: true });
    }
    if (H.porch) for (const k of [-1, 1]) { const p = f.p(H.door + k * 1.0, 0, 1.25); kit.round(L, p[0], p[2], 0.07, -0.2, 2.4); }
    if (H.cellar) {
      const c = H.cellar.u, y0 = -DEPTH - 0.3, y1 = -0.2, B = 0.25; box(-W, W, 0, B, y0, y1); box(-W, -W + B, 0, D, y0, y1); box(W - B, W, 0, D, y0, y1); box(-W, c - HATCH, D - B, D, y0, y1); box(c + HATCH, W, D - B, D, y0, y1);
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) box(c + s * HATCH, c + s * (HATCH + 0.17), D + i * RUN / 4, D + (i + 1) * RUN / 4, y0, slope((i + 0.5) * RUN / 4) + 0.6);
      for (const k of [-1, 1]) { const p = f.p(k * W / 3, 0, -D / 2); kit.round(L, p[0], p[2], 0.06, y0, y1); } box(-W + B, -W + B + 0.4, D * 0.2, D * 0.2 + 2.2, y0, y1);
    }
  }

  // ---- shadows ---------------------------------------------------------------------------------
  // Does a house or a tree stand between a point and the sun? 0..1
  function shadow(M, x, y, z) {
    const D = BR.SUN; let s = 0;
    const box = (x0, y0, z0, x1, y1, z1) => { let a = 0, b = 1e9; for (const [p, d, l, h] of [[x, D[0], x0, x1], [y, D[1], y0, y1], [z, D[2], z0, z1]]) { const t0 = (l - p) / d, t1 = (h - p) / d; a = Math.max(a, Math.min(t0, t1)); b = Math.min(b, Math.max(t0, t1)); } return b > a + 0.02; };
    for (const h of M.houses) {
      if (x > h.x1 + 1 || z > h.z1 + 1 || x < h.x0 - 5 || z < h.z0 - 5) continue; if (box(h.x0, -1, h.z0, h.x1, h.top - 0.2, h.z1)) return 1; const v = h.d < 2, d = v ? h.x1 - h.x0 : h.z1 - h.z0;
      for (const [k, e, o] of [[-0.06, -0.25, 0.3], [0.13, 0.3, 1.0], [0.33, 1.0, PEAK]]) { const y0 = h.top + e, y1 = h.top + o; const a = k * d; if (v ? box(h.x0 + a, y0, h.z0 - 0.3, h.x1 - a, y1, h.z1 + 0.3) : box(h.x0 - 0.3, y0, h.z0 + a, h.x1 + 0.3, y1, h.z1 - a)) return 1; }
    }
    for (const t of M.trees) { const dy = t.h - y; if (dy <= 0) continue; const k = dy / D[1], d = Math.hypot(x + D[0] * k - t.x, z + D[2] * k - t.z); s = Math.max(s, smooth(t.r * 1.15, t.r * 0.8, d)); }
    for (const q of M.fences) if (s < 0.42 && y < 0.8 && x < q.x1 + 0.1 && z < q.z1 + 0.1 && x > q.x0 - 1.1 && z > q.z0 - 1.1 && box(q.x0 - 0.04, 0.1, q.z0 - 0.04, q.x1 + 0.04, 0.82, q.z1 + 0.04)) s = 0.42;   // light falls through between the palings
    for (const q of M.hedges) if (y < 0.9 && x < q.x1 && z < q.z1 && x > q.x0 - 1 && z > q.z0 - 1 && box(q.x0, -1, q.z0, q.x1, 0.95, q.z1)) return 1;
    return s;
  }

  // ---- polygons --------------------------------------------------------------------------------
  const ASPHALT = [0.98, 0.98, 1.0], SLAB = [0.92, 0.91, 0.88], CONCRETE = [1.0, 0.99, 0.95], WHITE = [1.04, 1.04, 1.02];
  // The ground: grass, road, pavement and drives, tile by tile, each as fine as its shadows and slopes ask for
  function ground(g, M, ox, oz) {
    const n = 16, i0 = Math.round(ox / U), j0 = Math.round(oz / U); g.zone = Z.MEADOW; g.tall = 0; g.span = [0, 30];
    const q = new Float32Array(16), h = new Float32Array(16);
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      const X = a * U, Q = b * U, t = M.map[i0 + a + (j0 + b) * K]; if (t === HOUSE || t === WELL || t === STAIRS) continue; const y0 = t === ROAD ? -KERB : 0; let plain = true;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const x = ox + X + i * 0.6, z = oz + Q + j * 0.6, y = t === LAWN ? lawn(M, x, z) : y0, k = i + j * 4; h[k] = y; q[k] = 1 - 0.74 * BR.shaded(M, x, y + 0.03, z); if (Math.abs(y - y0) > 0.002 || Math.abs(q[k] - q[0]) > 0.01) plain = false; }
      if (t === LAWN) g.mat(T.TURF, W1); else if (t === ROAD) g.mat(T.ASPHALT, ASPHALT); else if (t === PAVE) g.mat(T.BLOCK, SLAB); else g.mat(T.STONE, CONCRETE);
      const m = plain ? 1 : 3, st = U / m, v0 = g.v;
      for (let j = 0; j <= m; j++) for (let i = 0; i <= m; i++) { const k = plain ? 0 : i + j * 4, x = X + i * st, z = Q + j * st, y = plain ? y0 : h[k]; let nx = 0, nz = 0; if (t === LAWN && !plain) { const e = 0.3; nx = (lawn(M, ox + x - e, oz + z) - lawn(M, ox + x + e, oz + z)) / (2 * e); nz = (lawn(M, ox + x, oz + z - e) - lawn(M, ox + x, oz + z + e)) / (2 * e); } const l = Math.hypot(nx, nz, 1); g.vert(x, y, z, nx / l, 1 / l, nz / l, ox + x, oz + z, q[k]); }
      for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const c = v0 + i + j * (m + 1), d = c + 1, e = c + m + 1, f = e + 1; g.tri(c, e, d); g.tri(d, e, f); }
      if (t !== ROAD) continue; const near = (x, z) => (x < 0 || z < 0 || x >= K || z >= K ? ROAD : M.map[x + z * K]), kx = i0 + a, kz = j0 + b, w = 0.15, y1 = 0.02; g.mat(T.STONE, [1.0, 0.99, 0.96]);
      if (near(kx - 1, kz) !== ROAD) { g.wall(0, X, 1, -KERB, y1, Q, Q + U); g.flat(X - w, Q, X, Q + U, y1, 1); g.wall(0, X - w, -1, 0, y1, Q, Q + U); } if (near(kx + 1, kz) !== ROAD) { g.wall(0, X + U, -1, -KERB, y1, Q, Q + U); g.flat(X + U, Q, X + U + w, Q + U, y1, 1); g.wall(0, X + U + w, 1, 0, y1, Q, Q + U); }
      if (near(kx, kz - 1) !== ROAD) { g.wall(1, Q, 1, -KERB, y1, X, X + U); g.flat(X, Q - w, X + U, Q, y1, 1); g.wall(1, Q - w, -1, 0, y1, X, X + U); } if (near(kx, kz + 1) !== ROAD) { g.wall(1, Q + U, -1, -KERB, y1, X, X + U); g.flat(X, Q + U, X + U, Q + U + w, y1, 1); g.wall(1, Q + U + w, 1, 0, y1, X, X + U); }
    }
  }

  // A sheet of ink laid over something: see mark in build.js
  const mark = (m, id, a, u, v, n, tint, gain) => { const q = BR.INK[id]; m.mat(0, tint, gain); m.card(a, u, v, n, [q[0] / 2048, (q[1] + q[3]) / 2048, (q[0] + q[2]) / 2048, q[1] / 2048]); };

  // A patch of sun with the corners O, a and b, as much of it as lies in the rectangle [u0, u1, v0, v1] of the plan
  function sunlit(m, O, a, b, [u0, u1, v0, v1], P) {
    const q = BR.INK.patch, o = P(0, 0, 0), U = P(1, 0, 0), V = P(0, 0, 1), at = (s, t) => [0, 1, 2].map(i => O[i] + (a[i] - O[i]) * s + (b[i] - O[i]) * t), on = (p, E) => (p[0] - o[0]) * (E[0] - o[0]) + (p[2] - o[2]) * (E[2] - o[2]);
    let poly = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const far of [p => on(p, U) - u0, p => u1 - on(p, U), p => on(p, V) - v0, p => v1 - on(p, V)]) {
      const next = []; poly.forEach((p, i) => { const r = poly[(i + 1) % poly.length], d = far(at(...p)), e = far(at(...r)); if (d >= 0) next.push(p); if ((d < 0) !== (e < 0)) next.push([0, 1].map(k => p[k] + (r[k] - p[k]) * d / (d - e))); }); poly = next; if (poly.length < 3) return;
    }
    m.mat(0, [1.0, 0.93, 0.76], 3.4); const v = m.v, X = poly.map(p => at(...p)); X.forEach((p, i) => m.vert(p[0], p[1], p[2], 0, 1, 0, (q[0] + q[2] * poly[i][0]) / 2048, (q[1] + q[3] * (1 - poly[i][1])) / 2048));
    let turn = 0; X.forEach((p, i) => { const r = X[(i + 1) % X.length]; turn += p[2] * r[0] - p[0] * r[2]; }); for (let i = 1; i + 1 < X.length; i++) if (turn > 0) m.tri(v, v + i, v + i + 1); else m.tri(v, v + i + 1, v + i);
  }
  const INDOORS = 5;                                       // the shader's mode for rooms lit only by what comes in at the window
  function house(g, m, H, ox, oz) {
    const f = frontOf(H, ox, oz), { floors, stairs: st, W, D } = plan(H), TOP = H.top, RIDGE = TOP + PEAK, P = (u, y, v) => f.p(u, y, -v), nU = f.v(1, 0, 0), nV = f.v(0, 0, -1), neg = n => n.map(q => -q), paper = H.rnd < 0.18, wallIn = paper ? [T.PAPER, W1] : [T.PAINT, [[1.0, 0.98, 0.92], [0.93, 0.98, 1.0], [1.0, 0.94, 0.90], [0.95, 1.0, 0.93]][Math.floor(H.rnd * 40) % 4]];
    g.zone = Z.MEADOW; g.tall = 0; g.span = [0, 30]; g.fine = false; g.shade = 1;
    // Daylight in a room, at a point of it that faces (nu, ny, nv): all its windows, and a little from the walls
    const dayOn = list => (u, y, v, nu, ny, nv) => {
      const a = u + nu * 0.12, b = v + nv * 0.12, q = list.find(q => a > q.u0 && a < q.u1 && b > q.v0 && b < q.v1); if (!q) return 0.12; let s = 0.070 + 0.032 * q.light.length;
      for (const w of q.light) { const du = w.u - u, dy = w.y - y, dv = w.v - v, r2 = du * du + dy * dy + dv * dv + 0.30, r = Math.sqrt(r2), c = Math.max(0, (nu * du + ny * dy + nv * dv) / r), e = Math.max(0, -(w.nu * du + w.nv * dv) / r); s += w.area * c * (0.14 + e) / r2 * 1.02; } return Math.min(1, s);
    };
    // A flat piece between (a0, b0) and (a1, b1), in steps small enough for the light on it
    const pane = (at, n, a0, a1, b0, b1, sh, step) => { const na = Math.max(1, Math.ceil((a1 - a0) / step - 0.01)), nb = Math.max(1, Math.ceil((b1 - b0) / step - 0.01)); if (a1 - a0 < 1e-3 || b1 - b0 < 1e-3) return; for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) { const p = lerp(a0, a1, i / na), q = lerp(a0, a1, (i + 1) / na), r = lerp(b0, b1, j / nb), s = lerp(b0, b1, (j + 1) / nb); g.quad(at(p, r), at(q, r), at(q, s), at(p, s), n, [[p, r], [q, r], [q, s], [p, s]], [sh(p, r), sh(q, r), sh(q, s), sh(p, s)]); } };

    for (const fl of floors) { const { walls, list } = fl, day = dayOn(list), eave = fl.hi === TOP, WALL = fl.hi, CEIL = fl.ceil, FLOOR = fl.y;
    for (const w of walls) for (const side of [-1, 1]) {
      const outer = w.out === side, c = w.c + side * w.t / 2, n = w.along ? (side > 0 ? nV : neg(nV)) : side > 0 ? nU : neg(nU), at = (a, y) => (w.along ? P(a, y, c) : P(c, y, a)), lo = outer ? fl.lo : FLOOR, hi = outer ? WALL : CEIL;
      const sh = outer ? (a, y) => (w.along && y > WALL - 0.66 ? 0.22 : 1) : (a, y) => (w.along ? day(a, y, c, 0, 0, side) : day(c, y, a, side, 0, 0)), step = outer ? 99 : 1.2, ops = w.ops.slice().sort((p, q) => p.a - q.a);
      if (outer) g.mat(T.CLAP, H.paint); else g.mat(wallIn[0], wallIn[1], 0, INDOORS);
      const cuts = [0.55].concat(eave && w.along ? [WALL - 0.70, WALL - 0.62] : []), face = (a, y) => (eave && w.along && y > WALL - 0.66 ? 0.22 : 1) * (0.66 + 0.34 * smooth(-0.1, 0.55, y)), strip = (a, b, y0, y1) => { if (outer) { const Y = [y0, ...cuts.filter(y => y > y0 + 0.01 && y < y1 - 0.01), y1]; for (let i = 0; i + 1 < Y.length; i++) pane(at, n, a, b, Y[i], Y[i + 1], eave && w.along && Y[i] > WALL - 0.65 ? () => 0.22 : face, 99); } else pane(at, n, a, b, y0, y1, sh, step); };
      let a = w.a0; const end = w.a1; for (const o of ops) { strip(a, o.a, lo, hi); strip(o.a, o.b, lo, o.y0); strip(o.a, o.b, o.y1, hi); a = o.b; } strip(a, end, lo, hi);
      if (!outer) { g.mat(T.PAINT, WHITE, 0, INDOORS); g.fine = true; const skirt = (p, q) => { if (q - p < 0.02) return; const e = side * 0.016, k = (a, y) => (w.along ? P(a, y, c + e) : P(c + e, y, a)), s = (a, y) => sh(a, y); pane(k, n, p, q, FLOOR, FLOOR + 0.11, s, 1.8); const l = (a, o) => (w.along ? P(a, FLOOR + 0.11, c + o * e) : P(c + o * e, FLOOR + 0.11, a)); pane(l, [0, 1, 0], p, q, 0, 1, a => s(a, FLOOR + 0.2), 1.8); }; let a = w.a0; for (const o of ops) if (!o.win) { skirt(a, o.a); a = o.b; } skirt(a, end); g.fine = false; }
    }
    // Openings: their insides, frames outside, glazing bars, and what the sun throws through them on the floor
    for (const w of walls) for (const o of w.ops) {
      const t = w.t / 2, at = (a, y, e) => (w.along ? P(a, y, w.c + e) : P(w.c + e, y, a)), A = w.along ? nU : nV, inside = w.out ? 0.75 : 0.35, dim = w.out ? 1 : 0.3; g.mat(T.PAINT, WHITE, 0, INDOORS); const s0 = w.out > 0 ? dim : inside, s1 = w.out > 0 ? inside : dim, sh = [s1, s0, s0, s1];
      for (const [a, k] of [[o.a, 1], [o.b, -1]]) g.quad(at(a, o.y0, -t), at(a, o.y0, t), at(a, o.y1, t), at(a, o.y1, -t), A.map(q => q * k), [[0, o.y0], [w.t, o.y0], [w.t, o.y1], [0, o.y1]], sh.map(q => q * 0.8)); g.quad(at(o.a, o.y1, -t), at(o.b, o.y1, -t), at(o.b, o.y1, t), at(o.a, o.y1, t), [0, -1, 0], [[o.a, 0], [o.b, 0], [o.b, w.t], [o.a, w.t]], [s1 * 0.6, s1 * 0.6, s0 * 0.6, s0 * 0.6]); if (o.win || o.main) g.quad(at(o.a, o.y0, -t), at(o.b, o.y0, -t), at(o.b, o.y0, t), at(o.a, o.y0, t), [0, 1, 0], [[o.a, 0], [o.b, 0], [o.b, w.t], [o.a, w.t]], [s1, s1, s0, s0]);
      const c = (o.a + o.b) / 2, q = at(c, 0, w.out * t), out = (w.along ? nV : nU).map(v => v * (w.out || 1)), F = S.frame(q[0], q[2], out[0], out[2]), hw = (o.b - o.a) / 2, b = 0.10, lay = (mode, d) => { g.mat(T.PAINT, WHITE, 0, mode); S.bar(g, F, -hw - b, -hw, o.win ? o.y0 - b : w.out ? 0 : FLOOR, o.y1 + b, 0, d); S.bar(g, F, hw, hw + b, o.win ? o.y0 - b : w.out ? 0 : FLOOR, o.y1 + b, 0, d); S.bar(g, F, -hw, hw, o.y1, o.y1 + b, 0, d); };
      if (w.out) {
        lay(0, 0.045); if (o.win && H.louvres && w.out < 0 && w.along) for (const s of [-1, 1]) {   // shutters in the colour of the door
          const e = hw + b + 0.02, far = c + s * (e + 0.36); if (Math.abs(far) > W - 0.12 || w.ops.some(q => q !== o && Math.min(Math.abs(q.a - far), Math.abs(q.b - far)) < 0.16) || w.ops.some(q => q !== o && far > q.a && far < q.b)) continue;
          const k = w.along && w.out < 0 ? -1 : 1, p = s * k > 0 ? e : -e - 0.34, y0 = o.y0 - 0.06, y1 = o.y1 + 0.06; g.mat(T.PAINT, H.leaf); S.bar(g, F, p, p + 0.34, y0, y1, 0, 0.035); g.mat(T.CLAP, H.leaf.map(v => v * 0.92)); for (const [a, z] of [[y0 + 0.05, (y0 + y1) / 2 - 0.025], [(y0 + y1) / 2 + 0.025, y1 - 0.05]]) g.quad(F.p(p + 0.045, a, 0.038), F.p(p + 0.295, a, 0.038), F.p(p + 0.295, z, 0.038), F.p(p + 0.045, z, 0.038), F.n, [[p * 3, a * 3], [p * 3 + 0.75, a * 3], [p * 3 + 0.75, z * 3], [p * 3, z * 3]]);
        }
        if (o.win) { const r = H.rnd * 97.3 + o.a * 1.713 + o.y0 * 0.917 + w.c * 0.311, e = -0.08; m.fine = true; m.mat(0, [r % 1, (r * 5.17) % 1, 0]); m.quad(F.p(-hw, o.y0, e), F.p(hw, o.y0, e), F.p(hw, o.y1, e), F.p(-hw, o.y1, e), F.n, [[0, 0], [1, 0], [1, 1], [0, 1]]); m.fine = false; }   // the glass, all four panes
        g.mat(T.PAINT, WHITE); if (o.win) { S.bar(g, F, -hw - b - 0.03, hw + b + 0.03, o.y0 - b, o.y0, 0, 0.09); const my = (o.y0 + o.y1) / 2, back = S.frame(q[0] - out[0] * w.t, q[2] - out[2] * w.t, -out[0], -out[2]); S.bar(g, F, -0.022, 0.022, o.y0, o.y1, -0.09, -0.07, 'tb'); S.bar(g, F, -hw, hw, my - 0.03, my + 0.03, -0.09, -0.06, 'lr'); g.mat(T.PAINT, WHITE, 0, INDOORS); g.shade = 0.34; S.bar(g, back, -0.022, 0.022, o.y0, o.y1, -0.11, -0.09, 'tb'); S.bar(g, back, -hw, hw, my - 0.03, my + 0.03, -0.11, -0.08, 'lr');   /* the outer half of every bar belongs to the day, the inner half to the room */ g.shade = 1; }
        if (out[0] * BR.SUN[0] + out[2] * BR.SUN[2] > 0) {   // the sun is on this side
          const u = w.along ? c : w.c, v = w.along ? w.c : c, gu = u - (w.along ? 0 : w.out * 0.3), gv = v - (w.along ? w.out * 0.3 : 0), R = list.find(q => gu > q.u0 && gu < q.u1 && gv > q.v0 && gv < q.v1), spots = R ? minus([Math.max(R.u0, -W + OUT), Math.min(R.u1, W - OUT), Math.max(R.v0, OUT), Math.min(R.v1, D - OUT)], fl.y === UP && st ? st.hole : null) : [];   // it ends at the walls of the room
          const fall = (a, y) => { const p = at(a, y, -w.out * t), k = (y - FLOOR) / BR.SUN[1]; return [p[0] - BR.SUN[0] * k, FLOOR + 0.008, p[2] - BR.SUN[2] * k]; }, top = eave ? Math.min(o.y1, WALL - 0.72) : o.y1, half = (o.y0 + top) / 2, bits = o.win ? [[o.a + 0.03, c - 0.03, o.y0, half - 0.03], [c + 0.03, o.b - 0.03, o.y0, half - 0.03], [o.a + 0.03, c - 0.03, half + 0.03, top], [c + 0.03, o.b - 0.03, half + 0.03, top]] : [[o.a, o.b, o.y0 + 0.05, H.porch ? 1.2 : top]];
          for (const [p, q, y0, y1] of bits) { const O = fall(p, y0), a = fall(q, y0), b = fall(p, y1); for (const e of spots) sunlit(m, O, a, b, e, P); }
        }
      } else { g.fine = true; for (const k of [-1, 1]) { const q = at(c, 0, k * t), n = (w.along ? nV : nU).map(v => v * k), F = S.frame(q[0], q[2], n[0], n[2]); g.mat(T.PAINT, WHITE, 0, INDOORS); g.shade = 0.4; for (const e of [-1, 1]) S.bar(g, F, e > 0 ? hw : -hw - 0.07, e > 0 ? hw + 0.07 : -hw, FLOOR, o.y1 + 0.07, 0, 0.02); S.bar(g, F, -hw, hw, o.y1, o.y1 + 0.07, 0, 0.02); g.shade = 1; } g.fine = false; }
    }
    // Light switches beside the doors and sockets under the windows
    { g.fine = true; const plate = (w, a, y, k, hw, hh, d, tint) => { const c = w.c + k * w.t / 2, at = (a, y, e) => (w.along ? P(a, y, c + k * e) : P(c + k * e, y, a)), p = at(a - hw, y - hh, 0), q = at(a + hw, y + hh, d); g.mat(T.PAINT, tint, 0, INDOORS); g.shade = Math.max(0.12, w.along ? day(a, y, c, 0, 0, k) : day(c, y, a, k, 0, 0)); g.block(Math.min(p[0], q[0]), y - hh, Math.min(p[2], q[2]), Math.max(p[0], q[0]), y + hh, Math.max(p[2], q[2])); g.shade = 1; };
      for (const w of walls) for (const o of w.ops) {
        const k = w.out ? -w.out : 1; if (o.win) { const a = o.a + 0.22; plate(w, a, FLOOR + 0.32, k, 0.042, 0.042, 0.010, [1.04, 1.03, 0.98]); for (const e of [-0.012, 0.012]) plate(w, a + e, FLOOR + 0.32, k, 0.004, 0.010, 0.0115, [0.12, 0.12, 0.12]); continue; }
        const s = o.main ? (H.flip ? -1 : 1) : H.rnd < 0.5 ? 1 : -1, a = s > 0 ? o.b + 0.20 : o.a - 0.20; if (a < w.a0 + 0.25 || a > w.a1 - 0.25 || w.ops.some(q => q !== o && a > q.a - 0.2 && a < q.b + 0.2) || walls.some(q => q !== w && q.along !== w.along && Math.abs(q.c - a) < 0.2)) continue; plate(w, a, FLOOR + 1.15, k, 0.038, 0.060, 0.010, [1.04, 1.03, 0.98]); plate(w, a, FLOOR + 1.155, k, 0.008, 0.016, 0.020, WHITE);
      } g.fine = false; }
    // What stood here has left four dents in the carpet, and where a rug lay the carpet has kept its colour
    list.forEach((q, i) => {
      const r = new Rng(Math.floor(H.rnd * 1e9) + (fl === floors[0] ? 0 : 500) + i * 17), h = st && [Math.min(st.from, st.to), Math.max(st.from, st.to), st.v0, st.v1], hit = h && q.u0 < h[1] && q.u1 > h[0] && q.v0 < h[3] && q.v1 > h[2], v1 = hit ? h[2] - 0.15 : q.v1; if (q.tiled || !r.chance(0.7)) return;
      const lay = (id, u, v, hu, hv, tint, gain) => { const p = P(u - hu, FLOOR + 0.006, v - hv); mark(m, id, p, nU.map(e => e * 2 * hu), nV.map(e => e * 2 * hv), [0, 1, 0], tint, gain); };
      const hu = r.range(0.42, 0.75), hv = r.range(0.30, 0.45), room = (a, b) => (q.u1 - q.u0 > 2 * a + 1 && v1 - q.v0 > 2 * b + 0.8 ? [r.range(q.u0 + a + 0.45, q.u1 - a - 0.45), r.range(q.v0 + b + 0.35, v1 - b - 0.35)] : null), t = room(hu, hv); if (t) for (const a of [-1, 1]) for (const b of [-1, 1]) lay('blob', t[0] + a * hu, t[1] + b * hv, 0.055, 0.055, [0.42, 0.40, 0.36], 0);
      const wu = r.range(0.75, 1.15), wv = r.range(0.5, 0.8), c = r.chance(0.6) && room(wu, wv); if (c) lay('patch', c[0], c[1], wu, wv, [1.0, 0.985, 0.95], 0.17);
    });
    // Floors and ceilings, open where the stairs come up
    for (const q of list) {
      const u0 = q.u0 + (q.u0 === -W ? OUT : 0), u1 = q.u1 - (q.u1 === W ? OUT : 0), v0 = q.v0 + (q.v0 === 0 ? OUT : 0), v1 = q.v1 - (q.v1 === D ? OUT : 0), upper = fl !== floors[0]; if (q.tiled) g.mat(T.DECK, [0.90, 0.90, 0.86], 0, INDOORS); else g.mat(T.CARPET, paper ? W1 : [1.02, 1.0, 1.04], 0, INDOORS);
      for (const [a0, a1, b0, b1] of minus([u0, u1, v0, v1], upper && st ? st.hole : null)) pane((a, b) => P(a, FLOOR, b), [0, 1, 0], a0, a1, b0, b1, (a, b) => day(a, FLOOR, b, 0, 1, 0), 0.9); g.mat(T.PAINT, [1.03, 1.03, 1.01], 0, INDOORS); for (const [a0, a1, b0, b1] of minus([u0, u1, v0, v1], !upper && st ? st.hole : null)) pane((a, b) => P(a, CEIL, b), [0, -1, 0], a0, a1, b0, b1, (a, b) => 0.8 * day(a, CEIL, b, 0, -1, 0) + 0.10, 1.2);
      { const a = (u0 + u1) / 2, b = (v0 + v1) / 2 - (st && !upper && q.u1 - q.u0 > 5 ? 0.8 : 0), p = P(a, 0, b); g.fine = true; g.mat(T.PAINT, [0.92, 0.90, 0.84], 0, INDOORS); g.shade = 0.3; g.lathe(p[0], p[2], [[0, CEIL - 0.10], [0.10, CEIL - 0.09], [0.15, CEIL - 0.05], [0.16, CEIL]], 14, { smooth: true }); g.shade = 1; g.fine = false; }   // a lamp that is off
    }
    }
    if (st) flight(g, st, P, nU, nV, floors[0].ceil);
    if (H.cellar) cellar(g, m, H, P, nU, nV, W, D);
    // Where pictures used to hang, the wall has kept its colour
    { const r = new Rng(Math.floor(H.rnd * 1e9)), w = floors[floors.length - 1].walls[st ? 6 : 4], lift = floors[floors.length - 1].y - FLOOR, n = nV.map(v => -v); for (let i = 0; i < 2; i++) { const a = r.range(-W + 0.8, W - 0.8), hw = r.range(0.22, 0.42), hh = r.range(0.2, 0.34), y = r.range(1.45, 1.65) + lift; if (w.ops.some(o => a + hw > o.a - 0.15 && a - hw < o.b + 0.15)) continue; const p = P(a - hw, y - hh, w.c - w.t / 2 - 0.004); mark(m, 'patch', p, nU.map(v => v * 2 * hw), [0, 2 * hh, 0], n, [1.0, 1.0, 1.0], 0.13); } }

    // The roof: two slopes with the ridge along the street, boarded underneath
    { const k = (RIDGE - TOP) / (D / 2), l = Math.hypot(1, k), th = 0.13, over = 0.30, X = W + over, half = D / 2 + EAVE, len = half * l, y = v => RIDGE - Math.abs(v - D / 2) * k, col = H.roof.map(v => v * 1.1);
      for (const sg of [-1, 1]) {
        const e = sg < 0 ? -EAVE : D + EAVE, up = [nV[0] * sg * k / l, 1 / l, nV[2] * sg * k / l], dn = up.map(v => -v), Q = (u, v, o) => P(u, y(v) + o, v); g.mat(T.SHINGLE, col); g.quad(Q(-X, e, th), Q(X, e, th), Q(X, D / 2, th), Q(-X, D / 2, th), up, [[-X, 0], [X, 0], [X, len], [-X, len]]);
        g.mat(T.PAINT, WHITE, 0, INDOORS); g.quad(Q(-X, e, 0), Q(X, e, 0), Q(X, D / 2, 0), Q(-X, D / 2, 0), dn, [[-X, 0], [X, 0], [X, len], [-X, len]], [0.62, 0.62, 0.3, 0.3]); g.mat(T.PAINT, WHITE); g.quad(Q(-X, e, -0.03), Q(X, e, -0.03), Q(X, e, th), Q(-X, e, th), nV.map(v => v * sg), [[-X, 0], [X, 0], [X, th], [-X, th]]);
        for (const s of [-1, 1]) { g.mat(T.PAINT, WHITE); g.quad(Q(s * X, e, -0.03), Q(s * X, D / 2, -0.03), Q(s * X, D / 2, th), Q(s * X, e, th), nU.map(v => v * s), [[0, 0], [len, 0], [len, th], [0, th]]); }
      }
      g.mat(T.CLAP, H.paint); for (const s of [-1, 1]) for (const [a, b] of [[0, D / 2], [D, D / 2]]) g.quad(P(s * W, TOP, a), P(s * W, TOP, b), P(s * W, RIDGE, b), P(s * W, TOP, a), nU.map(v => v * s), [[a, TOP], [b, TOP], [b, RIDGE], [a, TOP]]);
      const cu = W * (H.flip ? -0.5 : 0.5), cv = D * 0.66, c = P(cu, 0, cv); g.mat(T.STONE, [0.72, 0.42, 0.34]); g.box(c[0], y(cv) - 0.3, c[2], 0.62, RIDGE + 0.32 - y(cv) + 0.3, 0.62, 0, 'b'); g.mat(T.STONE, [0.95, 0.93, 0.9]); g.box(c[0], RIDGE + 0.32, c[2], 0.74, 0.08, 0.74); }
    // Corner boards, the doorstep of stone, the door itself, standing open, and a porch
    g.mat(T.PAINT, WHITE); for (const s of [-1, 1]) for (const [v, o] of [[0, 1], [D, -1]]) { const p = P(s * W, 0, v); g.box(p[0], -0.1, p[2], 0.14, TOP + 0.1, 0.14, 0, 'tb'); }
    for (const [q, n, w] of [[P(0, 0, 0), neg(nV), W], [P(0, 0, D), nV, W], [P(-W, 0, D / 2), neg(nU), D / 2], [P(W, 0, D / 2), nU, D / 2]]) { g.mat(T.STONE, [0.50, 0.50, 0.50]); S.bar(g, S.frame(q[0], q[2], n[0], n[2]), -w - 0.03, w + 0.03, -0.12, 0.13, 0, 0.03, 'b'); }
    for (const s of [-1, 1]) { const q = P(s * W, 0, D / 2), F = S.frame(q[0], q[2], nU[0] * s, nU[2] * s), y = TOP + PEAK * 0.34, h = 0.52; g.mat(T.CLAP, [0.60, 0.60, 0.60]); g.quad(F.p(-0.24, y, 0.012), F.p(0.24, y, 0.012), F.p(0.24, y + h, 0.012), F.p(-0.24, y + h, 0.012), F.n, [[0, y * 2], [1, y * 2], [1, (y + h) * 2], [0, (y + h) * 2]]); g.mat(T.PAINT, WHITE); S.trim(g, F, [[-0.24, y], [0.24, y], [0.24, y + h], [-0.24, y + h]], 0.07, 0.03, true); }
    g.mat(T.PAINT, WHITE); if (st) for (const [q, n, w] of [[P(0, 0, 0), neg(nV), W], [P(0, 0, D), nV, W], [P(-W, 0, D / 2), neg(nU), D / 2], [P(W, 0, D / 2), nU, D / 2]]) S.bar(g, S.frame(q[0], q[2], n[0], n[2]), -w, w, 2.70, 2.88, 0, 0.035);   // a board where the upper floor begins
    S.stone(g, Z.MEADOW); { const p = P(H.door, 0, -0.32), v = H.d < 2; g.box(p[0], -0.05, p[2], v ? 0.64 : 1.7, 0.13, v ? 1.7 : 0.64, 0, 'b'); }
    { const a = H.ajar, hu = H.door - 0.5 * (H.flip ? -1 : 1), k = H.flip ? -1 : 1, du = Math.cos(a) * k, dv = Math.sin(a), E = (l, y, o) => P(hu + du * l - dv * k * o, y, OUT + dv * l + du * k * o), n = nU.map((v, i) => -v * dv * k + nV[i] * du * k); g.mat(T.PAINT, H.leaf, 0, INDOORS); const y0 = FLOOR + 0.01, y1 = 2.13, uv = [[0, y0], [0.98, y0], [0.98, y1], [0, y1]]; for (const [o, s, b] of [[0.02, 1, 0.42], [-0.02, -1, 0.5]]) g.quad(E(0, y0, o), E(0.98, y0, o), E(0.98, y1, o), E(0, y1, o), n.map(v => v * s), uv, [b, b * 0.8, b * 0.7, b * 0.9]); g.quad(E(0.98, y0, -0.02), E(0.98, y0, 0.02), E(0.98, y1, 0.02), E(0.98, y1, -0.02), nU.map((v, i) => v * du + nV[i] * dv), [[0, 0], [0.04, 0], [0.04, 2], [0, 2]], [0.3, 0.3, 0.3, 0.3]);
      g.fine = true; for (const s of [1, -1]) { const c = E(0.49, 0, 0.02 * s), F = S.frame(c[0], c[2], n[0] * s, n[2] * s); g.shade = s > 0 ? 0.42 : 0.5; for (const [a, b] of [[0.32, 1.0], [1.18, 1.98]]) for (const [p, q] of [[-0.36, -0.05], [0.05, 0.36]]) S.trim(g, F, [[p, a], [q, a], [q, b], [p, b]], 0.035, 0.014, true); } g.shade = 1;
      const q = E(0.9, 1.05, 0.05); g.mat(T.METAL, [1.0, 0.82, 0.45]); g.sphere(q[0], q[1], q[2], 0.032, 8); g.fine = false; }
    if (H.porch) { const v = H.d < 2, r = P(H.door, 0, -0.75); g.mat(T.PAINT, WHITE); g.box(r[0], 2.36, r[2], v ? 1.5 : 2.5, 0.14, v ? 2.5 : 1.5, 0, 'b'); g.mat(T.PAINT, WHITE, 0, INDOORS); { const X = v ? 0.75 : 1.25, Y = v ? 1.25 : 0.75; g.quad([r[0] - X, 2.36, r[2] - Y], [r[0] + X, 2.36, r[2] - Y], [r[0] + X, 2.36, r[2] + Y], [r[0] - X, 2.36, r[2] + Y], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.62, 0.62, 0.62, 0.62]); } g.mat(T.PAINT, WHITE); for (const s of [-1, 1]) { const p = P(H.door + s, 0, -1.25); g.box(p[0], -0.05, p[2], 0.11, 2.42, 0.11, 0, 'tb'); } }
  }

  // The stairs inside: of wood, the user's wish, unlike all others; with a slim white banister on the open side and round the opening above
  function flight(g, st, P, nU, nV, ceil) {
    const a = P(st.from, 0, st.v0), b = P(st.to, 0, st.v1), [h0, h1, v0, v1] = st.hole, keep = g.within; g.within = INDOORS; g.shade = 0.40;
    S.flight(g, { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), z0: Math.min(a[2], b[2]), z1: Math.max(a[2], b[2]), y0: FLOOR, y1: UP, dir: towards(nU.map(v => v * st.m)), solid: true, bed: FLOOR - 0.01, wood: OAK }, Z.MEADOW, []);
    g.mat(T.PAINT, WHITE); const q = (p, r, s, w, n, sh) => g.quad(p, r, s, w, n, [[0, 0], [1, 0], [1, 0.3], [0, 0.3]], [sh, sh, sh, sh]), side = (u, v, w, z, n) => q(P(u, ceil, v), P(w, ceil, z), P(w, UP, z), P(u, UP, v), n, 0.9);
    side(h0, v0, h1, v0, nV); side(h0, v1, h1, v1, nV.map(v => -v)); side(h0, v0, h0, v1, nU); side(h1, v0, h1, v1, nU.map(v => -v)); g.fine = true;
    const at = u => lerp(FLOOR, UP, clamp((u - st.from) / (st.to - st.from), 0, 1)), post = (u, v, y, w, h) => { const p = P(u, 0, v); g.box(p[0], y, p[2], w, h, w, 0, 'b'); }, n = Math.round((UP - FLOOR) / 0.172), e = st.v0 + 0.03;   // as many as there are steps, see S.flight; each stands in the middle of its own
    for (let i = 1; i < n; i++) { const u = lerp(st.from, st.to, i / n), c = lerp(st.from, st.to, (i + 0.5) / n), y = FLOOR + (UP - FLOOR) * (i + 1) / n; if ((c - st.open) * st.m < 0 || at(c) + 0.9 < ceil) post(c, e, y, 0.028, at(c) + 0.88 - y); if ((u - st.open) * st.m > 0) post(u, st.v0, UP, 0.028, 0.86); } for (let i = 1; i < 4; i++) post(st.open, lerp(st.v0, st.v1, i / 4), UP, 0.028, 0.86);
    g.fine = false; const last = st.from + (st.to - st.from) * 0.52; g.mat(T.WOOD, OAK); g.tube([P(st.from + 0.05 * st.m, at(st.from) + 0.91, e), P(last, at(last) + 0.88, e)], 0.03, 8); g.tube([P(st.to, UP + 0.88, st.v0), P(st.open, UP + 0.88, st.v0)], 0.03, 8); g.tube([P(st.open, UP + 0.88, st.v0), P(st.open, UP + 0.88, st.v1)], 0.03, 8);
    g.mat(T.PAINT, WHITE); post(st.from + 0.05 * st.m, e, FLOOR, 0.10, 1.0); post(st.open, st.v0, UP, 0.09, 0.98); post(st.to, st.v0, UP, 0.09, 0.98); g.shade = 1; g.within = keep;
  }

  // The cellar: a sloping pair of doors against the back of the house, standing open; wooden steps down between two walls;
  // and a low room of concrete blocks under the whole house, with a bulb that still burns
  function cellar(g, m, H, P, nU, nV, W, D) {
    const c = H.cellar.u, B = 0.25, L = RUN, y0 = -DEPTH, y1 = -0.04, CEM = [0.80, 0.80, 0.78], neg = n => n.map(q => -q), keep = g.within, r = new Rng(Math.floor(H.rnd * 1e9) + 5), foot = v => -DEPTH * (1 - v / L);
    const Q = (a, b, d, e, n, uv, sh) => g.quad(a, b, d, e, n, uv, sh), dim = (y, v) => clamp(lerp(0.95, 0.20, -y / DEPTH) + 0.15 * v / L, 0.1, 1);
    for (const s of [-1, 1]) {
      const u = c + s * HATCH, o = u + s * 0.17; for (let i = 0; i < 4; i++) {
        const a = i * L / 4, b = (i + 1) * L / 4, A = D + a, E = D + b; g.within = INDOORS; g.mat(T.STONE, CEM);
        Q(P(u, foot(a) - 0.2, A), P(u, foot(b) - 0.2, E), P(u, 0, E), P(u, 0, A), nU.map(v => -v * s), [[A, foot(a) - 0.2], [E, foot(b) - 0.2], [E, 0], [A, 0]], [dim(foot(a), a), dim(foot(b), b), dim(0, b), dim(0, a)]); Q(P(u, 0, A), P(u, 0, E), P(u, slope(b), E), P(u, slope(a), A), nU.map(v => -v * s), [[A, 0], [E, 0], [E, slope(b)], [A, slope(a)]], [0.95, 0.95, 1, 1]);
        g.within = 0; g.mat(T.STONE, CEM); Q(P(o, -0.1, A), P(o, -0.1, E), P(o, slope(b), E), P(o, slope(a), A), nU.map(v => v * s), [[A, 0], [E, 0], [E, slope(b)], [A, slope(a)]], [0.7, 0.7, 1, 1]); Q(P(u, slope(a), A), P(u, slope(b), E), P(o, slope(b), E), P(o, slope(a), A), [nV[0] * 0.19, 0.98, nV[2] * 0.19], [[A, 0], [E, 0], [E, 0.17], [A, 0.17]]);
      }
      Q(P(u, -0.1, D + L), P(o, -0.1, D + L), P(o, slope(L), D + L), P(u, slope(L), D + L), nV, [[0, 0], [0.17, 0], [0.17, 0.2], [0, 0.2]]);
      // the door on this side, thrown open and leaning outwards; planks with two battens and a handle
      const k = Math.sin(1.15), h = Math.cos(1.15), w = HATCH + 0.02, len = Math.hypot(L, slope(0) - slope(L)), n = [nU[0] * s * -k, h, nU[2] * s * -k], X = (v, d, e) => { const p = P(o + s * (d * h) - s * k * (e || 0), slope(v) + d * k + h * (e || 0), D + v); return p; }, col = H.leaf.map(v => v * 0.8 + 0.08);
      for (const [e, f, sh] of [[0.025, 1, 1], [-0.025, -1, 0.9]]) { g.mat(T.CLAP, col); Q(X(0.04, 0, e), X(L - 0.04, 0, e), X(L - 0.04, w, e), X(0.04, w, e), n.map(v => v * f), [[0, 0], [len, 0], [len, w], [0, w]], [sh, sh, sh, sh]); }
      for (const [a, b] of [[0, 0], [w, w]]) Q(X(0.04, a, -0.025), X(L - 0.04, a, -0.025), X(L - 0.04, b, 0.025), X(0.04, b, 0.025), [0, 1, 0], [[0, 0], [len, 0], [len, 0.05], [0, 0.05]]); for (const v of [0.04, L - 0.04]) Q(X(v, 0, -0.025), X(v, w, -0.025), X(v, w, 0.025), X(v, 0, 0.025), v > 1 ? nV : neg(nV), [[0, 0], [w, 0], [w, 0.05], [0, 0.05]]);
      g.mat(T.PAINT, col.map(v => v * 0.8)); for (const v of [0.5, L - 0.6]) Q(X(v, 0.05, 0.05), X(v + 0.14, 0.05, 0.05), X(v + 0.14, w - 0.05, 0.05), X(v, w - 0.05, 0.05), n, [[0, 0], [0.14, 0], [0.14, w], [0, w]]);
      g.fine = true; g.mat(T.METAL, [0.7, 0.7, 0.72]); g.tube([X(L * 0.5, w - 0.12, 0.03), X(L * 0.5, w - 0.12, 0.09), X(L * 0.5 + 0.2, w - 0.12, 0.09), X(L * 0.5 + 0.2, w - 0.12, 0.03)], 0.012, 6); g.fine = false;
    }
    g.within = INDOORS; g.shade = 0.62; { const a = P(c - HATCH, 0, D), b = P(c + HATCH, 0, D + L); S.flight(g, { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), z0: Math.min(a[2], b[2]), z1: Math.max(a[2], b[2]), y0, y1: 0, dir: towards(nV), solid: true, bed: y0 - 0.05, wood: PLANK }, Z.MEADOW, []); } g.shade = 1;

    // The room. Its light: what falls down the steps, and the bulb
    const bu = c > 0 ? -W * 0.34 : W * 0.34, bv = D * 0.46, by = -0.36, glow = (u, y, v, nu, ny, nv) => {
      let s = 0.035; { const du = c - u, dy = -0.75 - y, dv = D + 0.4 - v, r2 = du * du + dy * dy + dv * dv + 0.4, q = Math.sqrt(r2); s += 3.0 * Math.max(0, (nu * du + ny * dy + nv * dv) / q) * (0.10 + Math.max(0, dv / q)) / r2 * 0.75; }
      { const du = bu - u, dy = by - y, dv = bv - v, r2 = du * du + dy * dy + dv * dv + 0.25, q = Math.sqrt(r2); s += 0.62 * (0.10 + 0.90 * Math.max(0, (nu * du + ny * dy + nv * dv) / q)) / r2; } return Math.min(1, s);
    };
    const pane = (at, n, a0, a1, b0, b1, sh, step) => { const na = Math.max(1, Math.ceil((a1 - a0) / step - 0.01)), nb = Math.max(1, Math.ceil((b1 - b0) / step - 0.01)); for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) { const p = lerp(a0, a1, i / na), q = lerp(a0, a1, (i + 1) / na), u = lerp(b0, b1, j / nb), s = lerp(b0, b1, (j + 1) / nb); Q(at(p, u), at(q, u), at(q, s), at(p, s), n, [[p, u], [q, u], [q, s], [p, s]], [sh(p, u), sh(q, u), sh(q, s), sh(p, s)]); } };
    const u0 = B - W, u1 = W - B, v0 = B, v1 = D - B; g.mat(T.BLOCK, [0.74, 0.74, 0.73]);
    pane((a, y) => P(a, y, v0), nV, u0, u1, y0, y1, (a, y) => glow(a, y, v0, 0, 0, 1), 0.8); for (const [a, b] of [[u0, c - HATCH], [c + HATCH, u1]]) pane((q, y) => P(q, y, v1), neg(nV), a, b, y0, y1, (q, y) => glow(q, y, v1, 0, 0, -1), 0.8);
    pane((a, y) => P(u0, y, a), nU, v0, v1, y0, y1, (a, y) => glow(u0, y, a, 1, 0, 0), 0.8); pane((a, y) => P(u1, y, a), neg(nU), v0, v1, y0, y1, (a, y) => glow(u1, y, a, -1, 0, 0), 0.8);
    g.mat(T.STONE, [0.72, 0.72, 0.71]); for (const s of [-1, 1]) pane((a, y) => P(c + s * HATCH, y, a), nU.map(v => -v * s), v1, D, y0, y1, () => 0.34, 9); pane((a, b) => P(a, y1, b), [0, -1, 0], c - HATCH, c + HATCH, v1, D, () => 0.3, 9);
    pane((a, b) => P(a, y0, b), [0, 1, 0], u0, u1, v0, v1, (a, b) => glow(a, y0, b, 0, 1, 0), 0.6); pane((a, b) => P(a, y0, b), [0, 1, 0], c - HATCH, c + HATCH, v1, D, () => 0.42, 9);
    g.mat(T.CLAP, [0.60, 0.42, 0.27]); pane((a, b) => P(a, y1, b), [0, -1, 0], u0, u1, v0, v1, (a, b) => glow(a, y1, b, 0, -1, 0) * 0.8 + 0.02, 0.9);
    g.mat(T.PAINT, [0.56, 0.39, 0.25]); for (let v = v0 + 0.5; v < v1 - 0.2; v += 0.9) for (const [n, at] of [[[0, -1, 0], (a, b) => P(a, y1 - 0.16, v + b)], [neg(nV), (a, b) => P(a, y1 - 0.08 + (b - 0.045) * 1.78, v)], [nV, (a, b) => P(a, y1 - 0.08 + (b - 0.045) * 1.78, v + 0.09)]]) pane(at, n, u0, u1, 0, 0.09, a => glow(a, y1 - 0.12, v, 0, -0.7, n[1] ? 0 : (n === nV ? 0.7 : -0.7)) + 0.03, 1.4);
    g.shade = 0.30; g.mat(T.PAINT, [0.60, 0.22, 0.16]); for (const k of [-1, 1]) { const p = P(k * W / 3, 0, D / 2); g.lathe(p[0], p[2], [[0.09, y0], [0.09, y0 + 0.02], [0.05, y0 + 0.03], [0.05, y1 - 0.18], [0.09, y1 - 0.17], [0.09, y1 - 0.15]], 10); }
    // shelves along one wall, with what somebody put by
    g.mat(T.PAINT, [0.62, 0.45, 0.30]); const sv = D * 0.2; for (const h of [0.35, 0.85, 1.35]) { const p = P(u0 + 0.19, 0, sv + 1.1), v = H.d < 2; g.box(p[0], y0 + h, p[2], v ? 2.2 : 0.36, 0.035, v ? 0.36 : 2.2); } for (const e of [0.02, 1.1, 2.18]) { const p = P(u0 + 0.35, 0, sv + e); g.box(p[0], y0, p[2], 0.05, 1.62, 0.05); }
    g.fine = true; for (const h of [0.385, 0.885, 1.385]) for (let e = 0.2; e < 2.05; e += 0.17) if (r.chance(0.42)) { const p = P(u0 + 0.12 + r.f() * 0.12, 0, sv + e), a = 0.045 + r.f() * 0.015, b = 0.12 + r.f() * 0.07; g.mat(T.PAINT, r.pick([[0.75, 0.16, 0.10], [0.80, 0.56, 0.12], [0.30, 0.42, 0.16], [0.72, 0.70, 0.64]])); g.lathe(p[0], p[2], [[a, y0 + h], [a, y0 + h + b], [a * 0.8, y0 + h + b + 0.015], [a * 0.8, y0 + h + b + 0.03], [0, y0 + h + b + 0.03]], 9); } g.fine = false; g.shade = 1;
    { const p = P(bu, 0, bv); g.mat(T.PAINT, [0.10, 0.09, 0.08]); g.tube([[p[0], y1, p[2]], [p[0], by + 0.10, p[2]]], 0.007, 5); g.lathe(p[0], p[2], [[0.022, by + 0.04], [0.026, by + 0.10], [0.012, by + 0.11]], 8); g.within = 0; g.mat(T.PAINT, [1.2, 0.84, 0.44], 6.5); g.sphere(p[0], by, p[2], 0.042, 12); }
    g.within = keep; const write = (id, u, v, n, y, w, h) => { const p = P(u, 0, v), F = S.frame(p[0], p[2], n[0], n[2]); mark(m, id, F.p(-w / 2, y0 + y, 0.006), F.v(w, 0, 0), [0, h, 0], F.n, [0.05, 0.05, 0.05], 0); };   // left to right for whoever faces the wall
    if (r.chance(0.6)) write('tally', r.range(u0 + 1.4, u1 - 1.4), v0, nV, 1.05, 0.62, 0.62); if (r.chance(0.4)) { const id = r.pick(['stay', 'they', 'asmHalt', 'asmKey', 'wakeA']), k = id.startsWith('asm') ? 0.25 : 0.5; write(id, u1, r.range(v0 + 1.4, v1 - 1.4), neg(nU), 0.95, 1.3, 1.3 * k); }
  }

  // White palings between two points, along x or along z, with a post every two metres
  function palings(g, f, ox, oz) {
    const along = f.x1 - f.x0 > f.z1 - f.z0, a0 = along ? f.x0 : f.z0, len = (along ? f.x1 : f.z1) - a0, c = (along ? f.z0 - oz : f.x0 - ox), o = a0 - (along ? ox : oz), P = (a, y, d) => (along ? [a, y, c + d] : [c + d, y, a]), N = (a, y, d) => (along ? [a, y, d] : [d, y, a]); if (len < 0.3) return; g.mat(T.PAINT, WHITE);
    const n = Math.max(2, Math.round(len / 0.165)), st = len / n, w = 0.042, t = 0.012, y0 = 0.07, y1 = 0.76, y2 = 0.86, face = (p, q, u, v, nn) => { const flip = (() => { const A = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], B = [v[0] - p[0], v[1] - p[1], v[2] - p[2]]; return (A[1] * B[2] - A[2] * B[1]) * nn[0] + (A[2] * B[0] - A[0] * B[2]) * nn[1] + (A[0] * B[1] - A[1] * B[0]) * nn[2] < 0; })(); const uv = [[0, 0], [0.1, 0], [0.1, 0.8], [0, 0.8]]; if (flip) g.quad(p, v, u, q, nn, uv); else g.quad(p, q, u, v, nn, uv); };
    for (let i = 0; i < n; i++) {
      const a = o + (i + 0.5) * st, b = w * 0.12; for (const d of [-t, t]) { const s = Math.sign(d); face(P(a - w, y0, d), P(a + w, y0, d), P(a + w, y1, d), P(a - w, y1, d), N(0, 0, s)); face(P(a - w, y1, d), P(a + w, y1, d), P(a + b, y2, d), P(a - b, y2, d), N(0, 0, s)); }
      for (const s of [-1, 1]) face(P(a + s * w, y0, -t), P(a + s * w, y0, t), P(a + s * w, y1, t), P(a + s * w, y1, -t), N(s, 0, 0));
    }
    const bar = (a, b, h0, h1, d0, d1) => { const p = P(a, h0, d0), q = P(b, h1, d1); g.block(Math.min(p[0], q[0]), h0, Math.min(p[2], q[2]), Math.max(p[0], q[0]), h1, Math.max(p[2], q[2])); };
    bar(o, o + len, 0.22, 0.29, -0.038, -0.013); bar(o, o + len, 0.58, 0.65, -0.038, -0.013); const m = Math.max(1, Math.round(len / 2)); for (let i = 0; i <= m; i++) { const a = o + len * i / m; bar(a - 0.045, a + 0.045, -0.05, 0.93, -0.06, 0.03); }
  }

  // A single leaf at c on something green that faces n (T1 and T2 lie in its surface). For whoever stands near: without them a tree
  // has the outline of a ball and a hedge that of a box. They lie like shingles, their tips standing off. R(k): its lots, 0..1
  function leaf(g, R, c, n, T1, T2, shade) {
    const e = R(1) * 6.283185307, ce = Math.cos(e), se = Math.sin(e), out = 0.45 + 0.4 * R(2), len = 0.10 + 0.07 * R(3), half = 0.028 + 0.016 * R(4), u = R(5) * 9, v = R(6) * 9;
    const side = [0, 1, 2].map(k => T1[k] * ce + T2[k] * se), along = [0, 1, 2].map(k => (T2[k] * ce - T1[k] * se) * (1 - out * 0.4) + n[k] * out), at = (k, s) => [0, 1, 2].map(m => c[m] + along[m] * len * k + side[m] * half * s);
    g.tint = [0.86, 1.0, 0.72].map(m => m * (0.95 + 0.5 * R(7))); g.quad(at(0, 0), at(0.45, 1), at(1, 0), at(0.45, -1), n, [[u, v], [u + 0.01, v], [u + 0.01, v + 0.01], [u, v + 0.01]], [shade, shade, shade, shade]);
  }

  // Everything that belongs to one chunk, by where its middle is
  function build(g, m, M, ox, oz) {
    const C = SIDE / 2, own = (x, z) => x >= ox && z >= oz && x < ox + C && z < oz + C; g.zone = Z.MEADOW; g.tall = 0; g.span = [0, 30];
    for (const h of M.houses) if (own((h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2)) house(g, m, h, ox, oz);
    for (const [x, z, v] of M.lines) if (own(x, z)) { const a = v ? [x - ox - 0.95, -KERB + 0.006, z - oz - 0.065] : [x - ox - 0.065, -KERB + 0.006, z - oz - 0.95]; mark(m, 'patch', a, v ? [1.9, 0, 0] : [0.13, 0, 0], v ? [0, 0, 0.13] : [0, 0, 1.9], [0, 1, 0], [1.0, 0.96, 0.80], 4.2); }
    g.zone = Z.MEADOW;
    // The shadow of something slender: points [height, half its width, how far off its foot in x, in z]. It lies on whatever is
    // there, lawn, pavement or road, and is left out where the shade of a house or a tree lies already
    const cast = (x0, z0, pts) => {
      const q = BR.INK.patch, D = BR.SUN, v = (q[1] + q[3] / 2) / 2048, G = pts.map(([h, w, dx = 0, dz = 0]) => [x0 + dx - D[0] / D[1] * h, z0 + dz - D[2] / D[1] * h, w * 1.15 + 0.012 * h]); m.mat(0, [0.27, 0.29, 0.34], 0);
      for (let i = 0; i + 1 < G.length; i++) {
        const [A, B] = [G[i], G[i + 1]], l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1e-3, n = Math.ceil(l / 0.3), sx = -(B[1] - A[1]) / l, sz = (B[0] - A[0]) / l, at = k => [0, 1, 2].map(j => lerp(A[j], B[j], k / n));
        for (let k = 0; k < n; k++) {
          const a = at(k), b = at(k + 1), cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2, on = tile(M, cx, cz); if (on === HOUSE || on === WELL || on === STAIRS || cx < 0 || cz < 0 || cx > SIDE || cz > SIDE) return; if (shadow(M, cx, 0.05, cz) > 0.4) continue;
          const y = 0.016 + (on === ROAD ? -KERB : on === LAWN ? lawn(M, cx, cz) : 0), V = (e, s) => [e[0] + sx * e[2] * s - ox, y, e[1] + sz * e[2] * s - oz]; m.quad(V(a, -1), V(a, 1), V(b, 1), V(b, -1), [0, 1, 0], [[q[0] / 2048, v], [(q[0] + q[2]) / 2048, v], [(q[0] + q[2]) / 2048, v], [q[0] / 2048, v]]);
        }
      }
    };
    for (const p of M.posts) if (own(p.x, p.z)) {          // a street lamp, off like all the others
      cast(p.x, p.z, [[0, 0.10], [0.55, 0.10], [0.62, 0.055], [4.2, 0.045], [4.55, 0.04, p.nx * 0.5, p.nz * 0.5], [4.58, 0.04, p.nx * 1.06, p.nz * 1.06]]); cast(p.x, p.z, [[4.57, 0.11, p.nx * 1.06, p.nz * 1.06], [4.57, 0.11, p.nx * 1.66, p.nz * 1.66]]); const x = p.x - ox, z = p.z - oz; g.mat(T.PAINT, [0.30, 0.36, 0.36]); g.lathe(x, z, [[0.10, -0.02], [0.10, 0.5], [0.055, 0.62], [0.045, 4.2]], 10); g.tube([[x, 4.15, z], [x + p.nx * 0.12, 4.42, z + p.nz * 0.12], [x + p.nx * 0.5, 4.58, z + p.nz * 0.5], [x + p.nx * 1.25, 4.60, z + p.nz * 1.25]], 0.035, 8); g.box(x + p.nx * 1.35, 4.52, z + p.nz * 1.35, p.nx ? 0.62 : 0.24, 0.11, p.nx ? 0.24 : 0.62); g.mat(T.PAINT, [1.0, 0.98, 0.90]); g.box(x + p.nx * 1.38, 4.50, z + p.nz * 1.38, p.nx ? 0.46 : 0.17, 0.025, p.nx ? 0.17 : 0.46);
    }
    const blot = (x, z, r, y = 0.014) => mark(m, 'blob', [x - r, y, z - r], [2 * r, 0, 0], [0, 0, 2 * r], [0, 1, 0], [0.25, 0.25, 0.25], 0);
    for (const [x, z, a, b] of M.bars) if (own(x, z)) mark(m, 'patch', [x - ox - a / 2, -KERB + 0.006, z - oz - b / 2], [a, 0, 0], [0, 0, b], [0, 1, 0], [1.0, 0.98, 0.90], 4.0);
    for (const f of M.fences) if (own((f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2)) palings(g, f, ox, oz);
    for (const p of M.taps) if (own(p.x, p.z)) {           // a hydrant
      const x = p.x - ox, z = p.z - oz; blot(x, z, 0.34); cast(p.x, p.z, [[0, 0.15], [0.06, 0.12], [0.52, 0.13], [0.64, 0.05], [0.70, 0.03]]); g.mat(T.PLUSH, p.c, 0, 4);
      g.lathe(x, z, [[0.160, -0.02], [0.160, 0.035], [0.150, 0.045], [0.112, 0.05], [0.104, 0.08], [0.100, 0.445], [0.112, 0.455], [0.138, 0.46], [0.142, 0.47], [0.142, 0.505], [0.136, 0.515]], 22); g.lathe(x, z, [[0.128, 0.513], [0.122, 0.555], [0.100, 0.600], [0.066, 0.632], [0.034, 0.645]], 22, { smooth: true }); g.lathe(x, z, [[0.040, 0.642], [0.040, 0.655], [0.026, 0.66], [0.026, 0.70], [0.001, 0.70]], 6);
      const N = (a, b, y, rad, far) => { const d = [a, 0, b], c = [x, y, z]; g.spin(c, d, [[0.07, rad], [far - 0.045, rad], [far - 0.045, rad * 1.22], [far - 0.006, rad * 1.22], [far, rad * 1.1], [far, 0.018], [far + 0.022, 0.018], [far + 0.022, 0]], 16); };   // the caps of its mouths: one to the road, one to each side
      N(p.v ? 0 : 1, p.v ? 1 : 0, 0.365, 0.040, 0.165); N(p.v ? 0 : -1, p.v ? -1 : 0, 0.365, 0.040, 0.165); for (const s of [-1, 1]) if (M.map[Math.floor((p.x + (p.v ? s * 0.9 : 0)) / U) + Math.floor((p.z + (p.v ? 0 : s * 0.9)) / U) * K] === ROAD) N(p.v ? s : 0, p.v ? 0 : s, 0.31, 0.055, 0.175);
      g.fine = true; for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * 6.283185307; for (const [rad, y] of [[0.137, 0.045], [0.124, 0.512]]) g.box(x + Math.cos(a) * rad, y, z + Math.sin(a) * rad, 0.018, 0.014, 0.018, -a); } g.fine = false;
    }
    for (const p of M.hoops) if (own(p.x, p.z)) {          // a basketball hoop at the end of a drive
      const x = p.x - ox, z = p.z - oz, X = d => x + p.nx * d, Q = d => z + p.nz * d, v = p.nx !== 0, box = (d, y, w, h, t) => g.box(X(d), y, Q(d), v ? t : w, h, v ? w : t); blot(x, z, 0.22); cast(p.x, p.z, [[0, 0.045], [3.05, 0.045], [3.30, 0.04, p.nx * 0.3, p.nz * 0.3]]); { const e = (k, h) => [h, 0.41 * BR.SUN[v ? 0 : 2] / BR.SUN[1] * 0.72, p.nx * 0.52 + (v ? 0 : k), p.nz * 0.52 + (v ? k : 0)]; cast(p.x, p.z, [e(-0.6, 3.35), e(0.6, 3.35)]); } g.mat(T.PAINT, [0.34, 0.37, 0.40]); g.tube([[x, -0.05, z], [x, 3.05, z], [X(0.16), 3.28, Q(0.16)], [X(0.5), 3.34, Q(0.5)]], 0.045, 9);
      g.mat(T.PAINT, WHITE); box(0.52, 2.94, 1.20, 0.82, 0.035); g.mat(T.PLUSH, [0.88, 0.16, 0.08], 0, 4); for (const [w, h, y, e] of [[0.50, 0.035, 3.08, 0], [0.50, 0.035, 3.42, 0], [0.035, 0.37, 3.08, -0.235], [0.035, 0.37, 3.08, 0.235]]) g.box(X(0.543) + (v ? 0 : e), y, Q(0.543) + (v ? e : 0), v ? 0.012 : w, h, v ? w : 0.012);
      g.mat(T.PLUSH, [1.0, 0.40, 0.08], 0, 4); const ring = []; for (let i = 0; i <= 18; i++) { const a = i / 18 * 6.283185307; ring.push([X(0.80) + Math.cos(a) * 0.23, 3.05, Q(0.80) + Math.sin(a) * 0.23]); } g.tube(ring, 0.011, 6);
    }
    for (const p of M.letters) if (own(p.x, p.z)) {        // a letter box: a tin tunnel on a post, a door at either end, and a flag that nobody has put up
      const x = p.x - ox, z = p.z - oz, v = p.d < 2, L = [v ? 1 : 0, 0, v ? 0 : 1], A = [v ? 0 : 1, 0, v ? 1 : 0], Q = (l, a, y) => [x + L[0] * l + A[0] * a, y, z + L[2] * l + A[2] * a], B = (l, a, y, sl, sy, sa) => { const c = Q(l, a, y); g.box(c[0], c[1], c[2], v ? sl : sa, sy, v ? sa : sl); }, dark = p.c.map(q => q * 0.82);
      blot(x, z, 0.16); cast(p.x, p.z, [[0, 0.045], [0.93, 0.045]]); cast(p.x + L[0] * 0.12, p.z + L[2] * 0.12, [[0.92, 0.17], [1.20, 0.15]]);
      g.mat(T.PAINT, WHITE); g.box(x, -0.05, z, 0.09, 0.96, 0.09, 0, 'tb'); B(0, 0, 0.905, 0.40, 0.025, 0.17); g.fine = true; for (const s of [-1, 1]) B(s * 0.09, 0, 0.80, 0.03, 0.105, 0.05); g.fine = false;
      const rim = [[-0.1, 0.93, -1, 0], [-0.1, 1.10, -1, 0]]; for (let i = 1; i < 14; i++) { const a = Math.PI * (1 - i / 14); rim.push([Math.cos(a) * 0.1, 1.10 + Math.sin(a) * 0.1, Math.cos(a), Math.sin(a)]); } rim.push([0.1, 1.10, 1, 0], [0.1, 0.93, 1, 0]);
      const row = (l, k) => { const at = g.v; rim.forEach(([a, y, na, ny], i) => { const c = Q(l, a * k, 1.03 + (y - 1.03) * k); g.vert(c[0], c[1], c[2], A[0] * na, ny, A[2] * na, l, i * 0.03); }); return at; }, end = (l, k, s) => { const c = Q(l, 0, 1.05), at = g.vert(c[0], c[1], c[2], L[0] * s, 0, L[2] * s, 0, 0), n = rim.length; rim.forEach(([a, y]) => { const e = Q(l, a * k, 1.03 + (y - 1.03) * k); g.vert(e[0], e[1], e[2], L[0] * s, 0, L[2] * s, a, y); }); const turn = (A[0] * L[2] - A[2] * L[0]) * s > 0; for (let i = 1; i <= n; i++) { const o = i % n + 1; if (turn) g.tri(at, at + i, at + o); else g.tri(at, at + o, at + i); } };
      g.mat(T.PLUSH, p.c, 0, 4); g.weave(row(-0.23, 1), row(0.23, 1), rim.length - 1); { const c = [Q(-0.23, -0.1, 0.93), Q(0.23, -0.1, 0.93), Q(0.23, 0.1, 0.93), Q(-0.23, 0.1, 0.93)]; g.quad(...c, [0, -1, 0], [[0, 0], [0.4, 0], [0.4, 0.2], [0, 0.2]]); }
      for (const s of [-1, 1]) { end(s * 0.23, 1, s); g.mat(T.PLUSH, dark, 0, 4); g.weave(row(s * 0.222, 1.05), row(s * 0.236, 1.05), rim.length - 1); end(s * 0.236, 1.05, s); g.fine = true; B(s * 0.244, 0, 1.135, 0.016, 0.03, 0.03); g.fine = false; g.mat(T.PLUSH, p.c, 0, 4); }
      g.mat(T.PLUSH, p.c[0] > 0.6 && p.c[1] < 0.3 ? [0.98, 0.94, 0.86] : [0.90, 0.14, 0.10], 0, 4); B(0.06, 0.108, 1.055, 0.16, 0.022, 0.010); B(-0.05, 0.108, 1.045, 0.055, 0.042, 0.011);
    }
    for (const h of M.hedges) if (own((h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2)) {
      const e = 0.10, x0 = h.x0 - ox, x1 = h.x1 - ox, z0 = h.z0 - oz, z1 = h.z1 - oz, y = 0.98; g.mat(T.LEAF, [0.72, 0.88, 0.62]); const P = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], I = [[x0 + e, z0 + e], [x1 - e, z0 + e], [x1 - e, z1 - e], [x0 + e, z1 - e]], N = [[0, -1], [1, 0], [0, 1], [-1, 0]]; g.flat(x0 + e, z0 + e, x1 - e, z1 - e, y, 1);
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, [a, b] = [P[i], P[j]], [c, d] = [I[i], I[j]], n = [N[i][0], 0, N[i][1]], t = [N[i][0] * 0.7, 0.71, N[i][1] * 0.7], s = N[i][0] ? 1 : 0, l = (p, h) => [p[s], h]; g.quad([a[0], -0.1, a[1]], [b[0], -0.1, b[1]], [b[0], y - e, b[1]], [a[0], y - e, a[1]], [n, n, t, t], [l(a, 0), l(b, 0), l(b, y - e), l(a, y - e)], [0.55, 0.55, 1, 1]); g.quad([a[0], y - e, a[1]], [b[0], y - e, b[1]], [d[0], y, d[1]], [c[0], y, c[1]], [t, t, [0, 1, 0], [0, 1, 0]], [l(a, y - e), l(b, y - e), l(d, y + e), l(c, y + e)]); }
      g.fine = true; const id = Math.round(h.x0 * 10) * 7 + Math.round(h.z0 * 10) * 131; let c = 0;
      const strew = (n, at, face, A, B) => { for (let i = 0; i < n; i++) { const q = c++, R = k => hash01(q, id, 950 + k), p = at(R(8), R(9)); leaf(g, R, p, face, A, B, p[1] > 0.7 ? 1 : 0.55 + 0.6 * Math.max(0, p[1])); } };
      const w = x1 - x0, d = z1 - z0; strew(Math.round(w * d * 45), (a, b) => [x0 + a * w, y - 0.015, z0 + b * d], [0, 1, 0], [1, 0, 0], [0, 0, 1]);   // on top, along the edges, down the sides
      for (let i = 0; i < 4; i++) { const n = N[i], long = n[0] ? d : w, on = (a, y, o) => (n[0] ? [(n[0] > 0 ? x1 : x0) + n[0] * o, y, z0 + a * d] : [x0 + a * w, y, (n[1] > 0 ? z1 : z0) + n[1] * o]), T1 = n[0] ? [0, 0, 1] : [1, 0, 0]; strew(Math.round(long * 16), a => on(a, y - e * 0.5, -e * 0.5), [n[0] * 0.7, 0.71, n[1] * 0.7], T1, [-n[0] * 0.71, 0.7, -n[1] * 0.71]); strew(Math.round(long * 22), (a, b) => on(a, 0.03 + b * (y - e - 0.03), -0.01), [n[0], 0, n[1]], T1, [0, 1, 0]); }
      g.fine = false;
    }
    for (const t of M.trees) if (own(t.x, t.z)) {
      const x = t.x - ox, z = t.z - oz; g.mat(T.STONE, [0.55, 0.42, 0.32]); g.lathe(x, z, [[0.20, t.y - 0.1], [0.13, t.y + 0.25], [0.10, t.h]], 9); g.mat(T.LEAF, [0.86, 1.0, 0.72]); const rows = 16 + Math.round(t.r * 2), seg = 28 + Math.round(t.r * 4), lump = (a, b, c) => 1 + 0.04 * Math.sin(3.1 * a + t.x) * Math.sin(3.7 * b + t.z) + 0.035 * Math.sin(7.3 * b + t.x) * Math.sin(6.7 * c + t.z) + 0.03 * Math.sin(8.9 * a + t.z) * Math.sin(9.7 * c + 1.3), lit = y => 0.55 + 0.45 * smooth(-0.8, 0.5, y); let last = -1;
      const row = (j, cap) => { const a = j / rows * Math.PI, at = g.v; for (let i = 0; i <= seg; i++) { const b = (i % seg) / seg * 6.283185307, nx = Math.sin(a) * Math.cos(b), ny = Math.cos(a), nz = Math.sin(a) * Math.sin(b), w = lump(nx, ny, nz); g.vert(x + nx * t.r * w, t.h + ny * t.r * 0.94 * w, z + nz * t.r * w, nx, ny, nz, cap ? nx * t.r : i / seg * 6 * t.r, cap ? nz * t.r : j / rows * 3 * t.r, lit(ny)); } return at; };
      const top = Math.round(rows * 0.25), low = rows - top; for (let j = 0; j < rows; j++) { const cap = j < top || j >= low; if (last < 0 || j === top || j === low) last = row(j, cap); const at = row(j + 1, cap); g.weave(last, at, seg); last = at; }   // above and below the picture of the leaves is laid on flat, or it would run together at the poles
      g.fine = true; const id = Math.round(t.x * 10) * 7 + Math.round(t.z * 10) * 131, R = (i, k) => hash01(i, id, 900 + k);
      for (let i = 0, n = Math.round(420 * t.r * t.r); i < n; i++) {
        const ny = 1 - 2 * (i + 0.5) / n, q = Math.sqrt(1 - ny * ny), b = i * 2.399963 + R(i, 0), nx = q * Math.cos(b), nz = q * Math.sin(b), w = lump(nx, ny, nz) * t.r - 0.02;
        leaf(g, k => R(i, k), [x + nx * w, t.h + ny * w * 0.94, z + nz * w], [nx, ny, nz], [-Math.sin(b), 0, Math.cos(b)], [-ny * Math.cos(b), q, -ny * Math.sin(b)], lit(ny));
      }
      g.fine = false;
    }
  }

  BR.streets = { plan, dress, paved: (M, x, z) => tile(M, x, z) !== LAWN, height, stand, tread, shadow, ground, build, indoors: (M, x, z) => tile(M, x, z) === HOUSE };
}, true);
