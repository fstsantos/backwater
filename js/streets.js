/* The neighbourhood: whole districts under the painted sky with streets, lawns and houses that nobody lives in. The first
   half decides what goes where on one storey of a block (dress.js calls it), the second turns it into polygons (build.js).
   Everything on the ground sits on tiles of 1.8 m, 32 to a block. Metres from the block's corner, heights from the storey. */
'use strict';
BR.module(function (BR) {
  const { T, Z, Rng, hash01, clamp, lerp, smooth, CELL } = BR, SIDE = BR.SIDE, U = 1.8, K = 32, S = BR.shapes, W1 = [1, 1, 1];
  const LAWN = 0, ROAD = 1, PAVE = 2, HOUSE = 3, DRIVE = 4, PATH = 5, WELL = 6, STAIRS = 7, STATION = 8;      // STATION: a way down to the metro (gates.js)
  const KERB = 0.12, FLOOR = 0.15, WALL = 2.6, CEIL = 2.5, EAVE = 0.45, OUT = 0.2, IN = 0.12;   // the road lies a kerb lower than the lawn, the floor of a house a step higher
  const PIER = 0.5;                                        // half the width of what a fireplace stands on in the cellar
  const BREAST = 0.56, DEEP = 0.38, MOUTH = 0.38, ARCH = 0.74;                                 // a chimney breast: half its width and how far it stands out; half the width and the height of its opening
  const TILE_ = 0.15;                                      // the small tiles in kitchens and bathrooms (T.TILE, see shaders.js)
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

  // What grows there: most trees are clipped round, some have a crown of their own, some are cypresses, and now and then one is in blossom
  const sort = t => { const q = hash01(Math.round(t.x * 10), Math.round(t.z * 10), 930); return q < 0.40 ? 'ball' : q < 0.70 ? 'crown' : q < 0.86 ? 'cypress' : 'blossom'; }, slim = t => ({ r: 0.36 * t.r + 0.13, y0: t.y + 0.20, y1: t.y + 2.7 + 1.75 * t.r }), girth = k => Math.pow(1 - k, 0.52) * smooth(-0.04, 0.22, k) * 1.10, stem = t => (t.kind === 'cypress' ? slim(t).r * 0.92 : 0.16);   // slim: a cypress; girth: how thick it is, k of the way up
  function dress(L, rng, r) {
    const kit = BR.kit, seed = BR.getSeed(), G = grid(L.bx, L.bz, L.s), D = G.D, look = new Rng(BR.hash(D.i * 7 + L.s, D.j, seed + 880));   // what the houses of one district have in common
    const paints = look.pick(PAINTS), roof = look.pick(ROOFS), deep = 4 + look.int(2), wide = 5 + look.int(2), yard = 3, porch = look.chance(0.5), louvres = look.chance(0.65), door = look.int(3), park = !(!L.bx && !L.bz) && rng.chance(0.2);
    const more = new Rng(BR.hash(L.bx * 11 + L.s, L.bz, seed + 881)), white = look.chance(0.65), tap = look.pick([[0.86, 0.12, 0.09], [0.98, 0.74, 0.10]]), no = 1 + look.int(8);   // fences, hydrants and hoops are drawn from lots of their own
    const M = L.meadow = { town: true, p: rng.f() * 6, bumps: [], flat: [], wells: L.rooms.filter(q => q.well).map(q => ({ x0: q.x0 * CELL, z0: q.z0 * CELL, x1: q.x1 * CELL, z1: q.z1 * CELL, behind: !BR.stands(q) })), tower: null, wheel: null, map: new Uint8Array(K * K), gap: null, houses: [], trees: [], posts: [], letters: [], hedges: [], lines: [], fences: [], bars: [], taps: [], hoops: [], drives: [], yards: [] };
    const map = M.map, busy = new Uint8Array(K * K), cells = (x0, z0, x1, z1, fn) => { for (let z = Math.max(0, z0); z < Math.min(K, z1); z++) for (let x = Math.max(0, x0); x < Math.min(K, x1); x++) fn(x + z * K, x, z); }, fill = (x0, z0, x1, z1, v) => cells(x0, z0, x1, z1, i => { map[i] = v; });
    const roads = [], add = (x0, z0, x1, z1) => roads.push([x0, z0, x1, z1]), a0 = G.north ? 0 : 5, a1 = G.south ? K : K - 5, b0 = G.west ? 0 : 5, b1 = G.east ? K : K - 5;
    add(G.X, a0, G.X + 4, a1); if (!G.north) add(G.X - 2, 5, G.X + 6, 12); if (!G.south) add(G.X - 2, K - 12, G.X + 6, K - 5);
    if (G.Z >= 0) { add(b0, G.Z, b1, G.Z + 4); if (!G.west) add(5, G.Z - 2, 12, G.Z + 6); if (!G.east) add(K - 12, G.Z - 2, K - 5, G.Z + 6); }
    const past = (v, open, d) => (v === 0 || v === K ? v : v + d); for (const [x0, z0, x1, z1] of roads) fill(past(x0, 0, -1), past(z0, 0, -1), past(x1, 0, 1), past(z1, 0, 1), PAVE); for (const q of roads) fill(...q, ROAD);
    // A little green with a tree in the middle of every turning place
    const isle = (x, z) => { fill(x, z, x + 2, z + 2, LAWN); cells(x, z, x + 2, z + 2, i => { busy[i] = 1; }); const r = more.range(1.1, 1.5), t = { x: (x + 1) * U, z: (z + 1) * U, y: 0, r, h: more.range(2.5, 3.0) + r * 0.75 }; t.kind = sort(t); M.trees.push(t); kit.round(L, t.x, t.z, stem(t), -1, 5); };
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
      const at = 1 + (door + (d & 1)) % (w - 2), h = box(yard, yard + dp, a, a + w); fill(...h, HOUSE); fill(...box(0, yard + 2, ...drive), DRIVE); M.drives.push({ r: box(0, yard + 2, ...drive).map(q => q * U), v, sg }); fill(...box(0, yard, a + at, a + at + 1), PATH);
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
      { const p = (kerb + sg * (yard + dp)) * U + sg * (H.cellar ? 4.4 : 3.9), u = (a + w / 2) * U; M.yards.push({ x: v ? p : u, z: v ? u : p, v, aside: H.cellar ? w * U / 2 - 1.9 : 0, c: H.leaf }); }
      if (more.chance(0.35)) { const u = (drive[0] + drive[1]) / 2 * U, c = (kerb + sg * (yard + 2.1)) * U, q = v ? [c, u] : [u, c]; M.hoops.push({ x: q[0], z: q[1], nx: v ? -sg : 0, nz: v ? 0 : -sg }); kit.round(L, q[0], q[1], 0.07, -1, 3.4); }
      if ((H.cellar ? free(...garden.map((e, i) => (v ? i === (sg > 0 ? 0 : 2) : i === (sg > 0 ? 1 : 3)) ? e + sg * 3 : e)) : free(...garden)) && rng.chance(0.6)) {            // a hedge round the back garden, with a way in beside the house
        cells(...garden, i => { busy[i] = 2; }); const [gx0, gz0, gx1, gz1] = garden.map(q => q * U), t = 0.35, far = v ? (sg > 0 ? gx1 : gx0) : sg > 0 ? gz1 : gz0, put = (p, q, u, w) => { const o = { x0: Math.min(p, u), z0: Math.min(q, w), x1: Math.max(p, u), z1: Math.max(q, w) }; if (pale) { const mx = (o.x0 + o.x1) / 2, mz = (o.z0 + o.z1) / 2; if (o.x1 - o.x0 > o.z1 - o.z0) fence(o.x0 + 0.35, mz, o.x1 - 0.35, mz); else fence(mx, o.z0 + 0.35, mx, o.z1 - 0.35); return; } M.hedges.push(o); L.solids.push(Object.assign({ y0: -1, y1: 0.98, rail: true }, o)); };
        if (v) { put(far - sg * t * 2, gz0, far, gz1); put(sg > 0 ? gx0 + 1.6 : gx0, gz0, sg > 0 ? gx1 : gx1 - 1.6, gz0 + t * 2); put(gx0, gz1 - t * 2, gx1, gz1); } else { put(gx0, far - sg * t * 2, gx1, far); put(gx0, sg > 0 ? gz0 + 1.6 : gz0, gx0 + t * 2, sg > 0 ? gz1 : gz1 - 1.6); put(gx1 - t * 2, gz0, gx1, gz1); }
      }
      { const u = (drive[0] < a ? drive[1] + 0.3 : drive[0] - 0.3) * U, c = (kerb + sg * 0.25) * U, q = v ? [c, u] : [u, c]; M.letters.push({ x: q[0], z: q[1], d, c: H.leaf, no });   /* every house of a district has the same number */  kit.round(L, q[0], q[1], 0.09, -1, 1.15); }
      return true;
    };
    BR.metro.street(L, M, [[1, G.X - 1], [0, G.X + 5]].concat(G.Z >= 0 ? [[3, G.Z - 1], [2, G.Z + 5]] : []), { free, fill, block: (...q) => cells(...q, i => { busy[i] = 1; }) });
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
      const rad = rng.range(0.95, 1.9), y = lawn(M, x, z); { const t = { x, z, y, r: rad, h: y + rng.range(2.3, 3.0) + rad * 0.75 }; t.kind = sort(t); M.trees.push(t); kit.round(L, x, z, stem(t), -1, 5); } n--;
    }
    for (let z = 0; z < BR.BLOCK; z++) for (const [x, d] of [[0, 0], [BR.BLOCK - 1, 1]]) glow(x, z, d); for (let x = 0; x < BR.BLOCK; x++) for (const [z, d] of [[0, 2], [BR.BLOCK - 1, 3]]) glow(x, z, d);
    function glow(x, z, d) { const e = kit.edge(L, x, z, d); if (e !== BR.E.OPEN && BR.PASS[e]) kit.glow(L, r, kit.face(d, x, z, 1), 0, 2.4, { c: [1.0, 1.0, 0.96], i: 2.6, reach: 11 }); }
    for (let i = 0; i < 2; i++) { const x = rng.range(4, SIDE - 4), z = rng.range(4, SIDE - 4), t = map[Math.floor(x / U) + Math.floor(z / U) * K]; if (t !== HOUSE && t !== WELL && kit.wellGap(M, x, z) > 1) kit.ball(L, x, z, rng.int(5), 0.2, 0.2 + height(M, x, z)); }
    // Left behind some of the houses: a clothes line, sometimes with one sheet still on it, a swing, a bird bath, a paddling pool that is still full, a table with two chairs, a barbecue, a kennel. From lots of their own, and only where nothing else stands
    { const r = new Rng(BR.hash(L.bx * 13 + L.s, L.bz, seed + 882)); M.yards = M.yards.filter(y => {
        const kind = r.pick(y.aside ? ['bath', 'pool', 'pool', 'table', 'grill', 'kennel'] : ['line', 'line', 'line', 'swing', 'swing', 'bath', 'pool', 'pool', 'table', 'table', 'grill', 'kennel']), say = r.f(), side = r.sign ? r.sign() : r.chance(0.5) ? 1 : -1, wide = { bath: 0.5, grill: 0.5, kennel: 0.9, pool: 1.15, table: 1.5 }[kind] || 2.5, deep = { pool: 1.15, table: 1.5, kennel: 0.9 }[kind] || 0.6; y.kind = kind; y.seed = say; if (say > 0.62) return false; if (y.v) y.z += y.aside * side; else y.x += y.aside * side; y.y = lawn(M, y.x, y.z);
        for (const a of [-wide, 0, wide]) for (const b of [-deep, deep]) { const x = y.x + (y.v ? b : a), z = y.z + (y.v ? a : b); if (x < 1 || z < 1 || x > SIDE - 1 || z > SIDE - 1 || tile(M, x, z) !== LAWN || M.trees.some(t => Math.hypot(t.x - x, t.z - z) < 1.3) || M.fences.concat(M.hedges).some(f => x > f.x0 - 0.5 && x < f.x1 + 0.5 && z > f.z0 - 0.5 && z < f.z1 + 0.5) || kit.wellGap(M, x, z) < 1) return false; }
        const at = (a, b, q, h) => kit.round(L, y.x + (y.v ? b : a), y.z + (y.v ? a : b), q, -1, y.y + h); if (y.kind === 'line') for (const k of [-1, 1]) at(k * 2.3, 0, 0.05, 2); else if (y.kind === 'bath') at(0, 0, 0.27, 0.8); else if (y.kind === 'pool') kit.solid(L, { x0: y.x - 1, x1: y.x + 1, z0: y.z - 1, z1: y.z + 1, round: true, hollow: TUB, y0: -1, y1: y.y + 0.42 }); else if (y.kind === 'grill') at(0, 0, 0.28, 0.95); else if (y.kind === 'kennel') { const e = y.v ? [0.52, 0.42] : [0.42, 0.52]; L.solids.push({ x0: y.x - e[0], x1: y.x + e[0], z0: y.z - e[1], z1: y.z + e[1], y0: -1, y1: y.y + 0.95 }); } else if (y.kind === 'table') { at(0, 0, 0.46, 0.72); for (const [a, b, , down] of seats(y)) at(a, b, down ? 0.36 : 0.24, down ? 0.5 : 0.85); } else for (const k of [-1, 1]) for (const e of [-1, 1]) at(k * 1.5, e * 0.62, 0.06, 1.2);
        // in more than half of the pools a ball, that floats there (World.roll)
        if (y.kind === 'pool') { const q = new Rng(Math.floor(y.seed * 1e9)); q.f(); if (q.chance(0.55)) { const a = q.f() * 6.28, d = q.range(0.2, 0.62); L.props.push({ kind: 'ball', tub: true, afloat: true, x: y.x + Math.cos(a) * d, z: y.z + Math.sin(a) * d, y: y.y + 0.33, c: q.pick([0, 2, 1]), r: 0.10, s: a }); } }
        // what of it lies between the lawn and the sun, as discs: x, z, height, radius
        y.casts = ({ bath: [[0, 0, 0.75, 0.33]], pool: [[0, 0, 0.30, 0.98]], grill: [[0, 0, 0.72, 0.27]], kennel: [[0, 0.2, 0.68, 0.40], [0, -0.2, 0.68, 0.40], [0, 0.25, 0.3, 0.42], [0, -0.25, 0.3, 0.42]], table: [[0, 0, 0.68, 0.50], ...seats(y).map(q => [q[0], q[1], 0.42, 0.24])] }[y.kind] || []).map(([a, b, h, q]) => [y.x + (y.v ? b : a), y.z + (y.v ? a : b), y.y + h, q]);
        return true;
      }); M.tubs = M.yards.filter(y => y.kind === 'pool'); }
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
  function height(M, x, z) { const t = tile(M, x, z); return t === LAWN ? lawn(M, x, z) : t === ROAD ? -KERB : t === HOUSE ? FLOOR : t === STAIRS ? ramp(M, x, z) : t === STATION ? BR.metro.height(M, x, z) : 0; }
  const within = (q, x, z) => x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1;
  function ramp(M, x, z) { for (const h of M.houses) { const c = h.cellar; if (c && within(c, x, z)) return -DEPTH * (1 - clamp(Math.abs((c.along ? x : z) - c.wall) / RUN, 0, 1)); } return 0; }
  const below = (M, x, z) => M.houses.some(h => h.cellar && within(h, x, z));
  // The same for somebody dy above the lawn: whoever is well below it is in a cellar
  // The paddling pools: one can jump over the rim, which gives a little under the feet, and stands on their floor. [the pool, how far from its middle]
  const TUB = 0.79, FULL = 0.30; function tub(M, x, z) { if (M.tubs) for (const y of M.tubs) { const d = Math.hypot(x - y.x, z - y.z); if (d < 0.97) return [y, d]; } return null; }
  function stand(M, x, z, dy, Y, out) { const q = tub(M, x, z); if (q) return q[0].y + (q[1] < TUB ? 0.02 : 0.44); if (dy < -0.5 && tile(M, x, z) === HOUSE && below(M, x, z)) { out.head = Math.min(out.head, Y - 0.2); return -DEPTH; } if (M.station && tile(M, x, z) === STATION) return BR.metro.height(M, x, z); return height(M, x, z); }
  const tread = (M, x, z, dy) => { const t = tile(M, x, z); if (t === LAWN) return tub(M, x, z) ? 'rubber' : null; if (t !== HOUSE || dy <= -0.5) return 'stone'; const H = M.houses.find(h => within(h, x, z)); return H && dy < 1 && boards(H) ? 'stone' : 'carpet'; };
  // Half of the houses have floorboards on the ground floor, shown by texture coordinates 100 m off (see surfFS): of which wood
  function boards(H) { const r = H.rnd * 41.7 % 1; return r < 0.22 ? [0.70, 0.46, 0.27] : r < 0.38 ? [0.44, 0.27, 0.16] : r < 0.50 ? [0.80, 0.64, 0.46] : null; }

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
      if (H.rnd * 173.3 % 1 < 0.7) floors[1].list[m > 0 ? 4 : 3].tiled = true;   // a bathroom, the back room with the door to the landing
      const from = m * (5.65 - W), to = m * (1.25 - W), open = m * (4.88 - W); stairs = { m: -m, from, to, open,   // m: the way they climb
        v0: mid - 1.06, v1: mid - 0.06, hole: [Math.min(open, to), Math.max(open, to), mid - 1.06, mid - 0.06] };
    }
    for (const fl of floors) {
      for (const q of fl.list) q.light = [];
      for (const w of fl.walls) if (w.out) for (const o of w.ops) { const c = (o.a + o.b) / 2, u = w.along ? c : w.c, v = w.along ? w.c : c, a = u - (w.along ? 0 : w.out * 0.3), b = v - (w.along ? w.out * 0.3 : 0), q = fl.list.find(q => a > q.u0 && a < q.u1 && b > q.v0 && b < q.v1); if (q) q.light.push({ u, v, y: (o.y0 + o.y1) / 2, nu: w.along ? 0 : -w.out, nv: w.along ? -w.out : 0, area: (o.b - o.a) * (o.y1 - o.y0) }); }
    }
    // The fireplace: between the two doors behind the front room, or back to back with the stairs. s: which way it looks
    const hearth = two ? { u: -m * W / 2, v: mid + IN / 2, s: 1 } : { u: n, v: mid - IN / 2, s: -1 };
    return { floors, stairs, W, D, mid, hearth };
  }
  // Doors between the rooms, in somewhat more than half of the frames: thrown right open, almost back against the wall, where there is room for that. w the wall, o the opening, k: the room it opens into, h: where its
  // hinges are, d: which way from there it reaches
  function leaves(H, { floors, stairs: st, hearth: he, D }, fl) {
    const r = new Rng(Math.floor(H.rnd * 1e9) + 311 + (fl === floors[0] || fl.y === floors[0].y ? 0 : 1)), { walls } = fl, all = []; for (const w of walls) if (!w.out) for (const o of w.ops) {
      const there = r.chance(0.62), lot = r.f(), wide = o.b - o.a - 0.02, ways = []; if (!there || wide > 1.1) continue;
      for (const k of [-1, 1]) for (const e of [0, 1]) {   // e: which side its hinges are on
        const h = e ? o.b : o.a, d = e ? 1 : -1, x0 = Math.min(h, h + d * 1.02), x1 = Math.max(h, h + d * 1.02), side = w.c + k * 0.25; if (x0 < w.a0 + 0.08 || x1 > w.a1 - 0.08 || w.ops.some(q => q !== o && q.a < x1 + 0.1 && q.b > x0 - 0.1)) continue;
        if (walls.some(q => q.along !== w.along && q.c > x0 - 0.1 && q.c < x1 + 0.1 && q.a0 < side && q.a1 > side)) continue; if (w.along && he.s === k && Math.abs(w.c - he.v) < 0.3 && he.u + BREAST > x0 - 0.05 && he.u - BREAST < x1 + 0.05) continue;
        if (st && w.along && k < 0 && Math.abs(w.c - D * 0.5) < 1 && Math.min(st.from, st.to) < x1 + 0.1 && Math.max(st.from, st.to) > x0 - 0.1) continue; ways.push([k, h, d]);
      }
      if (ways.length) { const [k, h, d] = ways[Math.floor(lot * ways.length)]; all.push({ w, o, k, h, d, lot, wide }); }
    } return all;
  }
  // A rectangle [u0, u1, v0, v1] without the hole in it, as up to four others
  const minus = ([a, b, c, d], h) => (!h || h[0] >= b || h[1] <= a || h[2] >= d || h[3] <= c ? [[a, b, c, d]] : [[a, b, c, Math.max(c, h[2])], [a, b, Math.min(d, h[3]), d], [a, Math.max(a, h[0]), Math.max(c, h[2]), Math.min(d, h[3])], [Math.min(b, h[1]), b, Math.max(c, h[2]), Math.min(d, h[3])]].filter(q => q[1] - q[0] > 1e-3 && q[3] - q[2] > 1e-3));
  const NX = [-1, 1, 0, 0], NZ = [0, 0, -1, 1];
  // The front of a house as a frame: p(u, y, o), o out into the street
  const frontOf = (H, ox, oz) => { const nx = NX[H.d], nz = NZ[H.d]; return S.frame((H.d === 0 ? H.x0 : H.d === 1 ? H.x1 : (H.x0 + H.x1) / 2) - ox, (H.d === 2 ? H.z0 : H.d === 3 ? H.z1 : (H.z0 + H.z1) / 2) - oz, nx, nz); };
  const area = (f, u0, u1, v0, v1) => { const a = f.p(u0, 0, -v0), b = f.p(u1, 0, -v1); return { x0: Math.min(a[0], b[0]), z0: Math.min(a[2], b[2]), x1: Math.max(a[0], b[0]), z1: Math.max(a[2], b[2]) }; };
  const towards = v => (v[0] > 0.5 ? 0 : v[0] < -0.5 ? 1 : v[2] > 0.5 ? 2 : 3);                        // the direction of a flight, see layout.js
  const slope = v => lerp(0.85, 0.15, clamp(v / RUN, 0, 1));                                           // how high the cheeks of a cellar door are, v out from the wall
  // Before a house: raised beds of flowers under its front windows, and where the drive runs along its side, the bins. [u0, u1] and [u, v, side]
  const BED = 0.60;
  function frontage(M, H) {
    const q = n => hash01(n, Math.floor(H.rnd * 1e6), 770), { floors, W } = plan(H), beds = [], bins = [];
    if (q(0) < 0.42) for (const o of floors[0].walls[0].ops) { if (!o.win) continue; let a = Math.max(o.a - 0.14, -W + 0.30), b = Math.min(o.b + 0.14, W - 0.30); const room = H.porch ? 1.35 : 0.75; if (a < H.door + room && b > H.door - room) { if ((a + b) / 2 > H.door) a = H.door + room; else b = H.door - room; } if (b - a > 0.8) beds.push([a, b]); }
    const f = frontOf(H, 0, 0), at = (u, v) => { const p = f.p(u, 0, -v); return p[0] > 0 && p[2] > 0 && p[0] < SIDE && p[2] < SIDE && tile(M, p[0], p[2]) === DRIVE; };
    if (q(1) < 0.45) for (const s of [-1, 1]) if (at(s * (W + 0.75), 1.2) && at(s * (W + 0.75), 2.6)) { bins.push([s * (W + 0.40), 1.45, s]); if (q(2) < 0.6) bins.push([s * (W + 0.42), 2.12, s]); break; }
    return { beds, bins };
  }
  function solids(L, H, kit, r) {                          // and what has been left in it: home.js
    const f = frontOf(H, 0, 0), { floors, stairs: st, W, D, hearth: he } = plan(H), box = (u0, u1, v0, v1, y0, y1, o) => L.solids.push(Object.assign(area(f, u0, u1, v0, v1), { y0, y1 }, o)), walk = (u0, u1, v0, v1, o) => L.walks.push(Object.assign(area(f, u0, u1, v0, v1), { kind: 'house', room: r.id, solid: false, t: 0.3, guard: false }, o));
    for (const fl of floors) for (const w of fl.walls) { let a = w.a0; const y0 = fl.lo - 0.02, y1 = fl.hi + (fl.hi === H.top ? 0 : -0.1), run = b => { if (b - a > 0.01) { if (w.along) box(a, b, w.c - w.t / 2, w.c + w.t / 2, y0, y1); else box(w.c - w.t / 2, w.c + w.t / 2, a, b, y0, y1); } }; for (const o of w.ops.filter(o => !o.win).sort((p, q) => p.a - q.a)) { run(o.a); a = o.b; } run(w.a1); }
    box(he.u - BREAST, he.u + BREAST, Math.min(he.v, he.v + he.s * DEEP), Math.max(he.v, he.v + he.s * DEEP), -0.12, H.top);
    if (st) {                                              // the stairs, the upper floor round them, and the railing up there
      walk(st.from, st.to, st.v0, st.v1, { y0: FLOOR, y1: UP, dir: towards(f.v(st.m, 0, 0)), guard: true, stone: true, on: 'stone' }); for (const q of minus([-W + 0.1, W - 0.1, 0.1, D - 0.1], st.hole)) walk(...q, { y0: UP, y1: UP, dir: 0, on: 'carpet' });
      for (let i = 1; i < 5; i++) box(lerp(st.from, st.to, i / 5), lerp(st.from, st.to, (i + 1) / 5), st.v0, st.v1, -0.12, lerp(FLOOR, UP, i / 5) - 0.24);   // nobody walks through them from the side, and whoever climbs them is clear of it by more than a shoulder
      box(st.open, st.to, st.v0 - 0.04, st.v0 + 0.04, UP - 0.05, UP + 0.9, { rail: true }); box(st.open - 0.04, st.open + 0.04, st.v0, st.v1, UP - 0.05, UP + 0.9, { rail: true });
    }
    BR.home.solids(H, box, walk); if (H.porch) for (const k of [-1, 1]) { const p = f.p(H.door + k * 1.0, 0, 1.25); kit.round(L, p[0], p[2], 0.07, -0.2, 2.4); }
    { const q = frontage(L.meadow, H); for (const [a, b] of q.beds) box(a, b, -BED, 0, -0.1, 0.45); const top = q.bins.length ? { u0: Math.min(...q.bins.map(b => b[0])) - 0.27, u1: Math.max(...q.bins.map(b => b[0])) + 0.27, v0: q.bins[0][1] - 0.28, v1: q.bins[q.bins.length - 1][1] + 0.28 } : null; if (top) walk(top.u0, top.u1, top.v0, top.v1, { y0: 0.972, y1: 0.972, dir: 0, kind: 'perch', perch: true, solid: true, on: 'bin' }); for (const [u, v] of q.bins) box(u - 0.29, u + 0.29, v - 0.27, v + 0.27, -0.1, 0.65, { perch: area(f, top.u0, top.u1, top.v0, top.v1) }); }   // one can climb onto the bins: two that stand together are one place to stand on
    if (H.cellar) {
      const c = H.cellar.u, y0 = -DEPTH - 0.3, y1 = -0.2, B = 0.25; box(-W, W, 0, B, y0, y1); box(-W, -W + B, 0, D, y0, y1); box(W - B, W, 0, D, y0, y1); box(-W, c - HATCH, D - B, D, y0, y1); box(c + HATCH, W, D - B, D, y0, y1);
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) box(c + s * HATCH, c + s * (HATCH + 0.42), D + i * RUN / 4, D + (i + 1) * RUN / 4, y0, slope((i + 0.5) * RUN / 4) + 0.6);
      { const v = he.v + he.s * DEEP / 2; box(he.u - PIER, he.u + PIER, v - 0.3, v + 0.3, y0, y1); }
      for (const k of [-1, 1]) { const p = f.p(k * W / 3, 0, -D / 2); kit.round(L, p[0], p[2], 0.06, y0, y1); } box(-W + B, -W + B + 0.4, D * 0.2, D * 0.2 + 2.2, y0, y1);
    }
  }

  // ---- shadows ---------------------------------------------------------------------------------
  // Does a house or a tree stand between a point and the sun? 0..1
  function shadow(M, x, y, z) {
    const D = BR.SUN; let s = 0;
    const box = (x0, y0, z0, x1, y1, z1) => { let a = 0, b = 1e9; for (const [p, d, l, h] of [[x, D[0], x0, x1], [y, D[1], y0, y1], [z, D[2], z0, z1]]) { const t0 = (l - p) / d, t1 = (h - p) / d; a = Math.max(a, Math.min(t0, t1)); b = Math.min(b, Math.max(t0, t1)); } return b > a + 0.02; };
    if (M.station && x < M.station.x1 && z < M.station.z1 && x > M.station.x0 - 4 && z > M.station.z0 - 4 && box(M.station.x0, -1, M.station.z0, M.station.x1, 4.2, M.station.z1)) return 1;
    for (const h of M.houses) {
      if (x > h.x1 + 1 || z > h.z1 + 1 || x < h.x0 - 5 || z < h.z0 - 5) continue; if (box(h.x0, -1, h.z0, h.x1, h.top - 0.2, h.z1)) return 1; const v = h.d < 2, d = v ? h.x1 - h.x0 : h.z1 - h.z0;
      for (const [k, e, o] of [[-0.06, -0.25, 0.3], [0.13, 0.3, 1.0], [0.33, 1.0, PEAK]]) { const y0 = h.top + e, y1 = h.top + o; const a = k * d; if (v ? box(h.x0 + a, y0, h.z0 - 0.3, h.x1 - a, y1, h.z1 + 0.3) : box(h.x0 - 0.3, y0, h.z0 + a, h.x1 + 0.3, y1, h.z1 - a)) return 1; }
    }
    for (const t of M.trees) { if (t.kind === 'cypress') { const q = slim(t); if (Math.hypot(x - t.x, z - t.z) < 9) for (let i = 0; i < 7; i++) { const e = (i + 0.4) / 7, k = (lerp(q.y0, q.y1, e) - y) / D[1]; if (k > 0) { const w = q.r * girth(e); s = Math.max(s, smooth(w * 1.25 + 0.05, w * 0.8, Math.hypot(x + D[0] * k - t.x, z + D[2] * k - t.z))); } } continue; } const dy = t.h - y; if (dy <= 0) continue; const k = dy / D[1], d = Math.hypot(x + D[0] * k - t.x, z + D[2] * k - t.z); s = Math.max(s, smooth(t.r * 1.15, t.r * 0.8, d)); }
    for (const q of M.yards) if (q.casts && Math.abs(q.x - x) < 3 && Math.abs(q.z - z) < 3) for (const [cx, cz, h, r] of q.casts) { const k = (h - y) / D[1]; if (k > 0) s = Math.max(s, 0.85 * smooth(r * 1.15, r * 0.8, Math.hypot(x + D[0] * k - cx, z + D[2] * k - cz))); }
    for (const q of M.fences) if (s < 0.42 && y < 0.8 && x < q.x1 + 0.1 && z < q.z1 + 0.1 && x > q.x0 - 1.1 && z > q.z0 - 1.1 && box(q.x0 - 0.04, 0.1, q.z0 - 0.04, q.x1 + 0.04, 0.82, q.z1 + 0.04)) s = 0.42;   // light falls through between the palings
    for (const q of M.hedges) if (y < 0.9 && x < q.x1 && z < q.z1 && x > q.x0 - 1 && z > q.z0 - 1 && box(q.x0, -1, q.z0, q.x1, 0.95, q.z1)) return 1;
    return s;
  }

  // ---- polygons --------------------------------------------------------------------------------
  const ASPHALT = [0.98, 0.98, 1.0], SLAB = [0.92, 0.91, 0.88], CONCRETE = [1.0, 0.99, 0.95], WHITE = [1.04, 1.04, 1.02];
  // The ground: grass, road, pavement and drives, tile by tile, each as fine as its shadows and slopes ask for
  function ground(g, M, ox, oz) {
    const n = 16, i0 = Math.round(ox / U), j0 = Math.round(oz / U); g.zone = Z.MEADOW; g.tall = 0; g.span = [0, 30];
    const q = new Float32Array(16), h = new Float32Array(16), done = new Map();
    // Heights and shadows of a tile, sixteen of each; plain: one square is enough for it
    const look = (a, b) => {
      const X = a * U, Q = b * U, t = M.map[i0 + a + (j0 + b) * K]; if (t === HOUSE || t === WELL || t === STAIRS || t === STATION) return null; const y0 = t === ROAD ? -KERB : 0; let plain = true;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const x = ox + X + i * 0.6, z = oz + Q + j * 0.6, w = t === LAWN ? lawn(M, x, z) : y0, y = Math.abs(w - y0) > 0.002 ? w : y0, k = i + j * 4; h[k] = y; q[k] = 1 - 0.74 * BR.shaded(M, x, y + 0.03, z); if (y !== y0 || Math.abs(q[k] - q[0]) > 0.01) plain = false; } return { t, y0, plain, q: q[0] };
    };
    const cut = (a, b) => {                                // does the tile there have points along its edges? Beyond the block nobody knows, and both sides put them
      if (i0 + a < 0 || j0 + b < 0 || i0 + a >= K || j0 + b >= K) return true; const k = a + b * 64; let v = done.get(k); if (v === undefined) { const o = look(a, b); done.set(k, v = !!o && !o.plain); } return v;
    };
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      const sides = [cut(a, b - 1), cut(a + 1, b), cut(a, b + 1), cut(a - 1, b)], tile = look(a, b); if (!tile) continue; const X = a * U, Q = b * U, { t, y0, plain } = tile; done.set(a + b * 64, !plain);
      if (t === LAWN) g.mat(T.TURF, W1); else if (t === ROAD) g.mat(T.ASPHALT, ASPHALT); else if (t === PAVE) g.mat(T.BLOCK, SLAB); else g.mat(T.STONE, CONCRETE);
      const m = plain ? 1 : 3, st = U / m, v0 = g.v, kx = i0 + a, kz = j0 + b;
      if (plain && sides.some(v => v)) {                   // whole, next to one that is divided: the points of its edge are here too, or there would be cracks as fine as a hair between them
        const put = (x, z) => g.vert(X + x, y0, Q + z, 0, 1, 0, ox + X + x, oz + Q + z, tile.q), ring = [[0, 0], [U, 0], [U, U], [0, U]]; let c = 0; put(U / 2, U / 2);
        for (let i = 0; i < 4; i++) { const p = ring[i], e = ring[(i + 1) % 4]; put(...p); c++; if (sides[i]) for (const f of i < 2 ? [1, 2] : [2, 1]) { put(p[0] === e[0] ? p[0] : f * 0.6, p[1] === e[1] ? p[1] : f * 0.6); c++; } }
        for (let i = 0; i < c; i++) g.tri(v0, v0 + 1 + (i + 1) % c, v0 + 1 + i);
      } else {
      for (let j = 0; j <= m; j++) for (let i = 0; i <= m; i++) { const k = plain ? 0 : i + j * 4, x = X + i * st, z = Q + j * st, y = plain ? y0 : h[k]; let nx = 0, nz = 0; if (t === LAWN && !plain) { const e = 0.3; nx = (lawn(M, ox + x - e, oz + z) - lawn(M, ox + x + e, oz + z)) / (2 * e); nz = (lawn(M, ox + x, oz + z - e) - lawn(M, ox + x, oz + z + e)) / (2 * e); } const l = Math.hypot(nx, nz, 1); g.vert(x, y, z, nx / l, 1 / l, nz / l, ox + x, oz + z, q[k]); }
      for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const c = v0 + i + j * (m + 1), d = c + 1, e = c + m + 1, f = e + 1; g.tri(c, e, d); g.tri(d, e, f); }
      }
      // At the border of the block a strip of the same reaches under what lies beyond, whose corners are elsewhere
      if (kx === 0) g.flat(X - 0.05, Q, X + 0.05, Q + U, y0 - 0.006, 1); if (kx === K - 1) g.flat(X + U - 0.05, Q, X + U + 0.05, Q + U, y0 - 0.006, 1); if (kz === 0) g.flat(X, Q - 0.05, X + U, Q + 0.05, y0 - 0.006, 1); if (kz === K - 1) g.flat(X, Q + U - 0.05, X + U, Q + U + 0.05, y0 - 0.006, 1);
      if (t !== ROAD) continue; const near = (x, z) => (x < 0 || z < 0 || x >= K || z >= K ? ROAD : M.map[x + z * K]), w = 0.15, y1 = 0.02; g.mat(T.STONE, [1.0, 0.99, 0.96]);
      if (near(kx - 1, kz) !== ROAD) { g.wall(0, X, 1, -KERB - 0.04, y1, Q, Q + U); g.flat(X - w, Q, X, Q + U, y1, 1); g.wall(0, X - w, -1, 0, y1, Q, Q + U); } if (near(kx + 1, kz) !== ROAD) { g.wall(0, X + U, -1, -KERB - 0.04, y1, Q, Q + U); g.flat(X + U, Q, X + U + w, Q + U, y1, 1); g.wall(0, X + U + w, 1, 0, y1, Q, Q + U); }
      if (near(kx, kz - 1) !== ROAD) { g.wall(1, Q, 1, -KERB - 0.04, y1, X, X + U); g.flat(X, Q - w, X + U, Q, y1, 1); g.wall(1, Q - w, -1, 0, y1, X, X + U); } if (near(kx, kz + 1) !== ROAD) { g.wall(1, Q + U, -1, -KERB - 0.04, y1, X, X + U); g.flat(X, Q + U, X + U, Q + U + w, y1, 1); g.wall(1, Q + U + w, 1, 0, y1, X, X + U); }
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
    m.mat(0, [1.0, 0.93, 0.76], 3.4, 9); const v = m.v, X = poly.map(p => at(...p)); X.forEach((p, i) => m.vert(p[0], p[1], p[2], 0, 1, 0, (q[0] + q[2] * poly[i][0]) / 2048, (q[1] + q[3] * (1 - poly[i][1])) / 2048));
    let turn = 0; X.forEach((p, i) => { const r = X[(i + 1) % X.length]; turn += p[2] * r[0] - p[0] * r[2]; }); for (let i = 1; i + 1 < X.length; i++) if (turn > 0) m.tri(v, v + i, v + i + 1); else m.tri(v, v + i + 1, v + i);
  }
  const SASH = 0.05;                                       // width of the wood round the panes of a window
  const INDOORS = 5;                                       // the shader's mode for rooms lit only by what comes in at the window
  // What the street lamps throw into a house without a light of its own: into every room the one that shines in most, through each window
  // that looks towards it, the shape of the panes on floor, ceiling and walls. Seen by night only (mode 10 in markFS).
  // s: along the wall with the window, q: from its outer face into the room, y: height. lamps: x, z
  function lamplight(m, H, lamps, f, { floors, stairs: st, W, D, hearth: he }) {
    const O = f.p(0, 0, 0), nU = f.v(1, 0, 0), nV = f.v(0, 0, -1), B = BR.INK.patch, HIGH = 4.5, GLASS = 0.1, SOFT = 0.05;
    const L = lamps.map(([x, z]) => [(x - O[0]) * nU[0] + (z - O[2]) * nU[2], (x - O[0]) * nV[0] + (z - O[2]) * nV[2]]);
    const clip = (Q, [a0, a1, b0, b1]) => { for (const [i, v, k] of [[0, a0, 1], [0, a1, -1], [1, b0, 1], [1, b1, -1]]) { const o = []; for (let j = 0; j < Q.length; j++) { const p = Q[j], q = Q[(j + 1) % Q.length], d = (p[i] - v) * k, e = (q[i] - v) * k; if (d >= 0) o.push(p); if ((d >= 0) !== (e >= 0)) { const t = d / (d - e); o.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)]); } } Q = o; if (Q.length < 3) return Q; } return Q; };
    const fill = (Q, at, n, uv) => { const X = Q.map(at), v = m.v; let turn = 0; for (let i = 1; i + 1 < X.length; i++) { const a = X[0], b = X[i], c = X[i + 1], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2]; turn += (uy * wz - uz * wy) * n[0] + (uz * wx - ux * wz) * n[1] + (ux * wy - uy * wx) * n[2]; } if (Math.abs(turn) < 1e-3) return; X.forEach((p, i) => { const [a, b] = uv(...Q[i]); m.vert(p[0], p[1], p[2], n[0], n[1], n[2], (B[0] + B[2] * clamp(a, 0, 1)) / 2048, (B[1] + B[3] * (1 - clamp(b, 0, 1))) / 2048); }); for (let i = 1; i + 1 < X.length; i++) if (turn > 0) m.tri(v, v + i, v + i + 1); else m.tri(v, v + i + 1, v + i); };
    const into = (w, o, [u, v]) => { const s = w.along ? u : v, q = w.along ? (w.out > 0 ? D - v : v) : w.out > 0 ? W - u : u + W, r = Math.hypot(s - (o.a + o.b) / 2, q, HIGH - (o.y0 + o.y1) / 2); return q < -1 && r < 24 ? -q / (r * r * r) : 0; }, roomOf = (fl, w, o) => { const c = (o.a + o.b) / 2, e = OUT + 0.1, u = w.along ? c : w.out > 0 ? W - e : e - W, v = w.along ? (w.out > 0 ? D - e : e) : c; return fl.list.find(q => u > q.u0 && u < q.u1 && v > q.v0 && v < q.v1); }, owns = new Map();   // light of one and the same lamp never falls on a spot twice
    for (const fl of floors) for (const R of fl.list) { let best = 0; for (const l of L) { let e = 0; for (const w of fl.walls) if (w.out) for (const o of w.ops) if (o.win && roomOf(fl, w, o) === R) e += into(w, o, l); if (e > best) { best = e; owns.set(R, l); } } }
    for (const fl of floors) for (const w of fl.walls) if (w.out) for (const o of w.ops) if (o.win) {
      const c = (o.a + o.b) / 2, yc = (o.y0 + o.y1) / 2, al = w.along, far = w.out > 0, sq = (u, v) => (al ? [u, far ? D - v : v] : [v, far ? W - u : u + W]), back = (s, q) => (al ? [s, far ? D - q : q] : [far ? W - q : q - W, s]);
      const R = roomOf(fl, w, o), lamp = R && owns.get(R); if (!lamp || !into(w, o, lamp)) continue; const [ls, lq] = sq(...lamp), U0 = R.u0 + (R.u0 === -W ? OUT : IN / 2), U1 = R.u1 - (R.u1 === W ? OUT : IN / 2), V0 = R.v0 + (R.v0 === 0 ? OUT : IN / 2), V1 = R.v1 - (R.v1 === D ? OUT : IN / 2), [sa, qa] = sq(U0, V0), [sb, qb] = sq(U1, V1), s0 = Math.min(sa, sb), s1 = Math.max(sa, sb), q1 = Math.max(qa, qb);
      const P = (s, y, q) => { const [u, v] = back(s, q); return f.p(u, y, -v); }, sd = al ? nU : nV, qd = (al ? nV : nU).map(v => (far ? -v : v)), neg = n => n.map(v => -v);
      // the openings of a wall that light would only fall through: across: it faces the window; at: where it stands, in the plan of the house
      const holes = (across, s, q) => { const [u, v] = back(s, q), line = across === !!al ? v : u; return fl.walls.filter(e => !!e.along === (across === !!al) && Math.abs(e.c - line) < 0.2).flatMap(e => e.ops).map(e => { if (across) return [e.a - 0.07, e.b + 0.07, e.y0, e.y1 + 0.07]; const x = al ? sq(0, e.a)[1] : sq(e.a, 0)[1], z = al ? sq(0, e.b)[1] : sq(e.b, 0)[1]; return [Math.min(x, z) - 0.07, Math.max(x, z) + 0.07, e.y0, e.y1 + 0.07]; }); };
      const cut = (r, list) => list.reduce((a, h) => a.flatMap(e => minus(e, h)), [r]), pit = fl.y === UP && st ? [(([a, b, d, e]) => { const [x, y] = sq(a, d), [z, t] = sq(b, e); return [Math.min(x, z), Math.max(x, z), Math.min(y, t), Math.max(y, t)]; })(st.hole)] : [];
      // something flat that faces the window: q0 where it is drawn, q where it stands, trim: only where this is above zero
      const across_ = (q0, q, rects, trim) => ({ rects, trim, at: p => P(p[0], p[1], q0), n: neg(qd), keep: [-99, 99, -99, 99], hit: (s, y) => { const k = (q - lq) / (OUT - lq); return [ls + (s - ls) * k, HIGH + (y - HIGH) * k]; }, from: (s, y) => { const k = (OUT - lq) / (q - lq); return [ls + (s - ls) * k, HIGH + (y - HIGH) * k]; }, near: p => [Math.hypot(p[0] - ls, q - lq, p[1] - HIGH), q - lq] });
      const half = (Q, g) => { const o = []; for (let j = 0; j < Q.length; j++) { const p = Q[j], q = Q[(j + 1) % Q.length], d = g(...p), e = g(...q); if (d >= 0) o.push(p); if ((d >= 0) !== (e >= 0)) o.push([0, 1].map(i => lerp(p[i], q[i], d / (d - e)))); } return o; };
      const F = fl.y, C = fl.ceil, K = (F - HIGH), IN_ = 0.009, more = [], front = he.v + he.s * DEEP;
      if (al && (he.s > 0) === far && he.u > R.u0 && he.u < R.u1 && front > R.v0 && front < R.v1) { const q = sq(0, front)[1]; more.push(across_(q - 0.006, q, minus([he.u - BREAST, he.u + BREAST, F + (fl === floors[0] ? 0.05 : 0.11), C - IN_], fl === floors[0] ? [he.u - MOUTH, he.u + MOUTH, F - 1, F + ARCH] : null))); }   // the chimney breast, but for its mouth
      if (st && al && !far && fl === floors[0]) { const rise = (UP - FLOOR) / Math.abs(st.to - st.from); more.push(across_(st.v0 - 0.042, st.v0, [[Math.min(st.from, st.to), Math.max(st.from, st.to), F + 0.02, C - IN_]], (u, y) => FLOOR + (u - st.from) * st.m * rise + 0.012 - y)); }   // the boards under the stairs
      const room = (e => [
        { rects: cut([s0 + e, s1 - e, OUT, q1 - e], pit), at: p => P(p[0], F + 0.008, p[1]), n: [0, 1, 0], keep: [-99, 99, -99, HIGH - 0.05], hit: (s, y) => { const k = (HIGH - F) / (HIGH - y); return [ls + (s - ls) * k, lq + (OUT - lq) * k]; }, from: (s, q) => { const k = (OUT - lq) / (q - lq); return [ls + (s - ls) * k, HIGH + (F - HIGH) * k]; }, near: p => [Math.hypot(p[0] - ls, p[1] - lq, K), -K] },
        { rects: [[s0 + e, s1 - e, OUT, q1 - e]], at: p => P(p[0], C - 0.008, p[1]), n: [0, -1, 0], keep: [-99, 99, HIGH + 0.05, 99], hit: (s, y) => { const k = (C - HIGH) / (y - HIGH); return [ls + (s - ls) * k, lq + (OUT - lq) * k]; }, from: (s, q) => { const k = (OUT - lq) / (q - lq); return [ls + (s - ls) * k, HIGH + (C - HIGH) * k]; }, near: p => [Math.hypot(p[0] - ls, p[1] - lq, C - HIGH), C - HIGH] },
        across_(q1 - 0.006, q1, cut([s0 + e, s1 - e, F + 0.11, C - e], holes(true, c, q1))),
        ...[[s0, 1], [s1, -1]].filter(([e, k]) => (ls - e) * k > 0.3).map(([e, k]) => ({ rects: cut([OUT, q1 - IN_, F + 0.11, C - IN_], holes(false, e, OUT + 0.1)), at: p => P(e + k * 0.006, p[1], p[0]), n: k > 0 ? sd : neg(sd), keep: k > 0 ? [-99, ls - 0.05, -99, 99] : [ls + 0.05, 99, -99, 99], hit: (s, y) => { const t = (e - ls) / (s - ls); return [lq + (OUT - lq) * t, HIGH + (y - HIGH) * t]; }, from: (q, y) => { const t = (OUT - lq) / (q - lq); return [ls + (e - ls) * t, HIGH + (y - HIGH) * t]; }, near: p => [Math.hypot(e - ls, p[0] - lq, p[1] - HIGH), Math.abs(e - ls)] })),
        ...more,
      ])(IN_);   // IN_: a little short of every corner, or two of them would lie one before the other there
      const k = (OUT - lq) / (GLASS - lq), my = yc, through = ([a, b, y0, y1], e) => [Math.max(ls + (a - ls) * k, o.a - e), Math.min(ls + (b - ls) * k, o.b + e), Math.max(HIGH + (y0 - HIGH) * k, o.y0 - e), Math.min(HIGH + (y1 - HIGH) * k, o.y1 + e)];
      for (const [a, b] of [[o.a + SASH, c - 0.03], [c + 0.03, o.b - SASH]]) for (const [y0, y1] of [[o.y0 + SASH, my - 0.03], [my + 0.03, o.y1 - SASH]]) {
        const pane = through([a, b, y0, y1], 0); if (pane[1] - pane[0] < 0.03 || pane[3] - pane[2] < 0.03) continue; const r = [pane[0] - SOFT, pane[1] + SOFT, pane[2] - SOFT, pane[3] + SOFT];   // the texture is half as bright SOFT inside its edge
        for (const t of room) {
          const x0 = Math.max(r[0], t.keep[0]), x1 = Math.min(r[1], t.keep[1]), z0 = Math.max(r[2], t.keep[2]), z1 = Math.min(r[3], t.keep[3]); if (x1 - x0 < 0.02 || z1 - z0 < 0.02) continue; const Q = [t.hit(x0, z0), t.hit(x1, z0), t.hit(x1, z1), t.hit(x0, z1)];
          for (const rect of t.rects) { let S_ = clip(Q, rect); if (t.trim && S_.length > 2) S_ = half(S_, t.trim); if (S_.length < 3) continue; const mid = [0, 1].map(i => S_.reduce((q, p) => q + p[i], 0) / S_.length), [d, n] = t.near(mid), g = Math.min(7.9, 1300 * n / (d * d * d)); if (g < 0.25) continue; const q = [1, 0.62, 0.24].map(v => 1 + g * v); m.mat(0, [1, q[1] / q[0], q[2] / q[0]], g, 10); fill(S_, t.at, t.n, (a, b) => { const [s, y] = t.from(a, b); return [(s - r[0]) / (r[1] - r[0]), (y - r[2]) / (r[3] - r[2])]; }); }
        }
      }
    }
  }
  // h: the mesh of what stands in it, toys: what of it does something
  function house(g, m, H, ox, oz, lamps, h, toys) {
    const from = [g, h].map(q => [q, q.v, q.ni, q.ns]), tubes = [];
    if (!lamplit(H)) lamplight(m, H, lamps, frontOf(H, ox, oz), plan(H));
    const f = frontOf(H, ox, oz), { floors, stairs: st, W, D, hearth: he } = plan(H), TOP = H.top, RIDGE = TOP + PEAK, P = (u, y, v) => f.p(u, y, -v), nU = f.v(1, 0, 0), nV = f.v(0, 0, -1), neg = n => n.map(q => -q), paper = H.rnd < 0.18, wallIn = paper ? [T.PAPER, W1] : [T.PAINT, [[1.0, 0.98, 0.92], [0.93, 0.98, 1.0], [1.0, 0.94, 0.90], [0.95, 1.0, 0.93]][Math.floor(H.rnd * 40) % 4]];
    g.zone = Z.MEADOW; g.tall = 0; g.span = [0, 30]; g.fine = false; g.shade = 1;
    // Where the sun lies on the floor, that patch lights the room as well, from below: w.pu, w.pv its middle, w.sun how much comes in
    const sun = [nU, [0, 1, 0], nV].map(e => e[0] * BR.SUN[0] + e[1] * BR.SUN[1] + e[2] * BR.SUN[2]); for (const fl of floors) for (const q of fl.list) for (const w of q.light) { const k = (w.y - fl.y) / sun[1]; w.sun = Math.max(0, -(w.nu * sun[0] + w.nv * sun[2])) * w.area; w.pu = clamp(w.u - sun[0] * k, q.u0 + 0.3, q.u1 - 0.3); w.pv = clamp(w.v - sun[2] * k, q.v0 + 0.3, q.v1 - 0.3); }
    const face0 = (c, e) => c + (c === e ? OUT : IN / 2), face1 = (c, e) => c - (c === e ? OUT : IN / 2), near = d => 1 - 0.30 * Math.exp(-Math.max(d, 0) / 0.26), EDGE = 0.30;   // near: less light where another wall, the floor or the ceiling is close by
    // Daylight in a room, at a point of it that faces (nu, ny, nv): all its windows, the sun on its floor, and a little from the walls
    const dayOn = (list, Y0, Y1) => (u, y, v, nu, ny, nv) => {
      const a = u + nu * 0.12, b = v + nv * 0.12, q = list.find(q => a > q.u0 && a < q.u1 && b > q.v0 && b < q.v1); if (!q) return 0.12; let s = 0.070 + 0.032 * q.light.length;
      for (const w of q.light) { const du = w.u - u, dy = w.y - y, dv = w.v - v, r2 = du * du + dy * dy + dv * dv + 0.30, r = Math.sqrt(r2), c = Math.max(0, (nu * du + ny * dy + nv * dv) / r), e = Math.max(0, -(w.nu * du + w.nv * dv) / r); s += w.area * c * (0.14 + e) / r2 * 1.02; if (w.sun > 0.02 && ny <= 0) { const pu = w.pu - u, py = Y0 - y, pv = w.pv - v, p2 = pu * pu + py * py + pv * pv + 0.35; s += 1.6 * w.sun * Math.max(0, nu * pu + ny * py + nv * pv) * (0.06 * Math.sqrt(p2) - py) / (p2 * p2); } }
      s = Math.min(1, s); if (Math.abs(nu) < 0.5) s *= near(u - face0(q.u0, -W)) * near(face1(q.u1, W) - u); if (Math.abs(nv) < 0.5) s *= near(v - face0(q.v0, 0)) * near(face1(q.v1, D) - v); if (Math.abs(ny) < 0.5) s *= near(y - Y0) * near(Y1 - y); return s;
    };
    // A flat piece between (a0, b0) and (a1, b1), in steps small enough for the light on it. ma, mb: where it has to be cut besides
    const parts = (a, b, step, marks) => { const M = (marks || []).filter(q => q > a + 0.06 && q < b - 0.06), n = Math.max(1, Math.ceil((b - a) / step - 0.01)), o = [a, b, ...M]; for (let i = 1; i < n; i++) { const q = lerp(a, b, i / n); if (M.every(e => Math.abs(e - q) > 0.25)) o.push(q); } return o.sort((p, q) => p - q); };
    const pane = (at, n, a0, a1, b0, b1, sh, step, ma, mb) => { if (a1 - a0 < 1e-3 || b1 - b0 < 1e-3) return; const A = parts(a0, a1, step, ma), B = parts(b0, b1, step, mb); for (let j = 0; j + 1 < B.length; j++) for (let i = 0; i + 1 < A.length; i++) { const p = A[i], q = A[i + 1], r = B[j], s = B[j + 1]; g.quad(at(p, r), at(q, r), at(q, s), at(p, s), n, [[p, r], [q, r], [q, s], [p, s]], [sh(p, r), sh(q, r), sh(q, s), sh(p, s)]); } };

    // Sunlight on something in a room: does the line from there to the sun pass through a window, or the open door?
    const sunny = fl => { const W_ = []; for (const w of fl.walls) if (w.out && (w.along ? sun[2] : sun[0]) * w.out > 0) for (const o of w.ops) W_.push([w.along, w.c, o.a + 0.05, o.b - 0.05, o.y0, Math.min(o.y1 - 0.05, fl.hi === TOP ? fl.hi - 0.72 : 99)]); return (u, y, v) => { for (const [al, c, a, b, y0, y1] of W_) { const k = al ? (c - v) / sun[2] : (c - u) / sun[0]; if (k <= 0) continue; const e = al ? u + sun[0] * k : v + sun[2] * k, q = y + sun[1] * k; if (e > a && e < b && q > y0 && q < y1) return true; } return false; }; };
    const things = BR.home.inside(H), put = (k, light) => { for (const R of things) if (R.k === k) BR.home.draw(R, { h, m, O: P(0, 0, 0), nU, nV, light, lit: lamplit(H), tubes, zone: Z.MEADOW }); }; h.zone = Z.MEADOW; h.tall = 0; h.span = [0, 30]; h.fine = false; h.shade = 1;
    for (const fl of floors) { const { walls, list } = fl, day = dayOn(list, fl.y, fl.ceil), eave = fl.hi === TOP, WALL = fl.hi, CEIL = fl.ceil, FLOOR = fl.y, once = a => [...new Set(a.map(q => Math.round(q * 1e4) / 1e4))], MU = once(list.flatMap(q => [face0(q.u0, -W) + EDGE, face1(q.u1, W) - EDGE])), MV = once(list.flatMap(q => [face0(q.v0, 0) + EDGE, face1(q.v1, D) - EDGE])), MY = [FLOOR + EDGE, CEIL - EDGE];
    for (const w of walls) for (const side of [-1, 1]) {
      const outer = w.out === side, c = w.c + side * w.t / 2, n = w.along ? (side > 0 ? nV : neg(nV)) : side > 0 ? nU : neg(nU), at = (a, y) => (w.along ? P(a, y, c) : P(c, y, a)), lo = outer ? fl.lo : FLOOR, hi = outer ? WALL : CEIL;
      const sh = outer ? (a, y) => (w.along && y > WALL - 0.66 ? 0.22 : 1) : (a, y) => (w.along ? day(a, y, c, 0, 0, side) : day(c, y, a, side, 0, 0)), step = outer ? 99 : 1.2, ops = w.ops.slice().sort((p, q) => p.a - q.a);
      if (outer) g.mat(T.CLAP, H.paint); else g.mat(wallIn[0], wallIn[1], 0, INDOORS);
      const cuts = [0.55].concat(eave && w.along ? [WALL - 0.70, WALL - 0.62] : []), face = (a, y) => (eave && w.along && y > WALL - 0.66 ? 0.22 : 1) * (0.66 + 0.34 * smooth(-0.1, 0.55, y)), strip = (a, b, y0, y1) => { if (outer) { const Y = [y0, ...cuts.filter(y => y > y0 + 0.01 && y < y1 - 0.01), y1]; for (let i = 0; i + 1 < Y.length; i++) pane(at, n, a, b, Y[i], Y[i + 1], eave && w.along && Y[i] > WALL - 0.65 ? () => 0.22 : face, 99); } else pane(at, n, a, b, y0, y1, sh, step, w.along ? MU : MV, MY); };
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
        // the sash: a flat frame in the plane of the bars, so that they end in wood and not in the wall. Its narrow inner edges are only drawn from close by
        const sash = (f, d) => { const e = SASH, y0 = o.y0, y1 = o.y1, was = g.fine, ring = [[-hw, y0, hw, y0 + e], [-hw, y1 - e, hw, y1], [-hw, y0 + e, -hw + e, y1 - e], [hw - e, y0 + e, hw, y1 - e]]; for (const [a, r, z, u] of ring) g.quad(f.p(a, r, d), f.p(z, r, d), f.p(z, u, d), f.p(a, u, d), f.n, [[a, r], [z, r], [z, u], [a, u]]);
          g.fine = true; const k = d - 0.022, x0 = -hw + e, x1 = hw - e, a0 = y0 + e, a1 = y1 - e, edge = (x, y, X, Y, n) => g.quad(f.p(x, y, k), f.p(X, Y, k), f.p(X, Y, d), f.p(x, y, d), f.v(n[0], n[1], 0), [[x + y, 0], [X + Y, 0], [X + Y, 0.022], [x + y, 0.022]]); edge(x0, a0, x1, a0, [0, 1]); edge(x0, a1, x1, a1, [0, -1]); edge(x0, a0, x0, a1, [1, 0]); edge(x1, a0, x1, a1, [-1, 0]); g.fine = was; };
        g.mat(T.PAINT, WHITE); if (o.win) { S.bar(g, F, -hw - b - 0.03, hw + b + 0.03, o.y0 - b, o.y0, 0, 0.09); const my = (o.y0 + o.y1) / 2, back = S.frame(q[0] - out[0] * w.t, q[2] - out[2] * w.t, -out[0], -out[2]); S.bar(g, F, -0.022, 0.022, o.y0, o.y1, -0.09, -0.07, 'tb'); S.bar(g, F, -hw, hw, my - 0.03, my + 0.03, -0.09, -0.06, 'lr'); sash(F, -0.068); g.mat(T.PAINT, WHITE, 0, INDOORS); g.shade = 0.34; g.fine = true; sash(back, -0.088); g.fine = false; S.bar(g, back, -0.022, 0.022, o.y0, o.y1, -0.11, -0.09, 'tb'); S.bar(g, back, -hw, hw, my - 0.03, my + 0.03, -0.11, -0.08, 'lr');   /* the outer half of every bar belongs to the day, the inner half to the room */ g.shade = 1; }
        if (out[0] * BR.SUN[0] + out[2] * BR.SUN[2] > 0) {   // the sun is on this side
          const u = w.along ? c : w.c, v = w.along ? w.c : c, gu = u - (w.along ? 0 : w.out * 0.3), gv = v - (w.along ? w.out * 0.3 : 0), R = list.find(q => gu > q.u0 && gu < q.u1 && gv > q.v0 && gv < q.v1), spots = R ? minus([Math.max(R.u0, -W + OUT), Math.min(R.u1, W - OUT), Math.max(R.v0, OUT), Math.min(R.v1, D - OUT)], fl.y === UP && st ? st.hole : null) : [];   // it ends at the walls of the room
          const fall = (a, y) => { const p = at(a, y, -w.out * t), k = (y - FLOOR) / BR.SUN[1]; return [p[0] - BR.SUN[0] * k, FLOOR + 0.008, p[2] - BR.SUN[2] * k]; }, rim = o.win ? SASH : 0, top = eave ? Math.min(o.y1 - rim, WALL - 0.72) : o.y1 - rim, half = (o.y0 + o.y1) / 2, low = o.y0 + rim, bits = o.win ? [[o.a + rim, c - 0.03, low, half - 0.03], [c + 0.03, o.b - rim, low, half - 0.03], [o.a + rim, c - 0.03, half + 0.03, top], [c + 0.03, o.b - rim, half + 0.03, top]].filter(q => q[3] > q[2] + 0.02) : [[o.a, o.b, o.y0 + 0.05, H.porch ? 1.2 : top]];
          for (const [p, q, y0, y1] of bits) { const O = fall(p, y0), a = fall(q, y0), b = fall(p, y1); for (const e of spots) sunlit(m, O, a, b, e, P); }
        }
      } else { g.fine = true; for (const k of [-1, 1]) { const q = at(c, 0, k * t), n = (w.along ? nV : nU).map(v => v * k), F = S.frame(q[0], q[2], n[0], n[2]); g.mat(T.PAINT, WHITE, 0, INDOORS); g.shade = 0.4; for (const e of [-1, 1]) S.bar(g, F, e > 0 ? hw : -hw - 0.07, e > 0 ? hw + 0.07 : -hw, FLOOR, o.y1 + 0.07, 0, 0.02); S.bar(g, F, -hw, hw, o.y1, o.y1 + 0.07, 0, 0.02); g.shade = 1; } g.fine = false; }
    }
    // Light switches beside the doors and sockets under the windows
    { g.fine = true; const plate = (w, a, y, k, hw, hh, d, tint) => { const c = w.c + k * w.t / 2, at = (a, y, e) => (w.along ? P(a, y, c + k * e) : P(c + k * e, y, a)), p = at(a - hw, y - hh, 0), q = at(a + hw, y + hh, d); g.mat(T.PAINT, tint, 0, INDOORS); g.shade = Math.max(0.12, w.along ? day(a, y, c, 0, 0, k) : day(c, y, a, k, 0, 0)); g.block(Math.min(p[0], q[0]), y - hh, Math.min(p[2], q[2]), Math.max(p[0], q[0]), y + hh, Math.max(p[2], q[2])); g.shade = 1; };
      for (const w of walls) for (const o of w.ops) {
        const k = w.out ? -w.out : 1; if (o.win) { if (fl !== floors[0] && w === walls[H.flip ? 2 : 3] && list.some(q => q.tiled && o.a > q.v0)) continue; const a = o.a + 0.22; plate(w, a, FLOOR + 0.32, k, 0.042, 0.042, 0.010, [1.04, 1.03, 0.98]); for (const e of [-0.012, 0.012]) plate(w, a + e, FLOOR + 0.32, k, 0.004, 0.010, 0.0115, [0.12, 0.12, 0.12]); continue; }
        const s = o.main ? (H.flip ? -1 : 1) : H.rnd < 0.5 ? 1 : -1, a = s > 0 ? o.b + 0.20 : o.a - 0.20; if (a < w.a0 + 0.25 || a > w.a1 - 0.25 || w.ops.some(q => q !== o && a > q.a - 0.2 && a < q.b + 0.2) || walls.some(q => q !== w && q.along !== w.along && Math.abs(q.c - a) < 0.2)) continue; plate(w, a, FLOOR + 1.15, k, 0.038, 0.060, 0.010, [1.04, 1.03, 0.98]); plate(w, a, FLOOR + 1.155, k, 0.008, 0.016, 0.020, WHITE);
      } g.fine = false; }
    // What a kitchen leaves behind when it is taken out: the tiles that ran along behind it, capped pipes, the shadow of cupboards and stove on the wall, clean floor where nobody ever mopped
    { const K_ = fl === floors[0] && list.find(q => q.tiled); if (K_) {
      const w = walls[K_.u1 === W ? 3 : 2], s = -w.out, c = w.c + s * w.t / 2, n = nU.map(v => v * s), at = (a, y, e = 0) => P(c + s * e, y, a), o = w.ops.find(q => q.a < K_.v1) || { a: 1.3, b: 2.6 }, v0 = OUT + 0.02, v1 = K_.v1 - IN / 2 - 0.02, y0 = FLOOR + 0.90, y1 = y0 + TILE_ * 3, r = new Rng(Math.floor(H.rnd * 1e9) + 911), sh = (a, y) => day(c, y, a, s, 0, 0), flip = r.chance(0.5);
      // small tiles with thin pale joints; out of some walls one has come off
      const tile_ = r.pick([[0.98, 0.98, 0.94], [0.72, 0.90, 0.82], [0.98, 0.90, 0.62], [0.72, 0.82, 0.94]]), gaps = [[v0, o.a - 0.02], [o.b + 0.02, v1]]; for (const [a, b] of gaps) { g.mat(T.TILE, tile_, 0, INDOORS); pane((p, y) => at(a + p, y0 + y, 0.008), n, 0, b - a, 0, y1 - y0, (p, y) => sh(a + p, y0 + y), 0.9); g.fine = true; if (r.chance(0.6)) { const X = Math.floor(r.f() * Math.floor((b - a) / TILE_)) * TILE_ + a, Y = Math.floor(r.f() * 3) * TILE_ + y0, e = sh(X, Y), k = 0.003; g.mat(T.PAINT, [0.60, 0.55, 0.47], 0, INDOORS); g.quad(at(X + k, Y + k, 0.0088), at(X + TILE_ - k, Y + k, 0.0088), at(X + TILE_ - k, Y + TILE_ - k, 0.0088), at(X + k, Y + TILE_ - k, 0.0088), n, [[0, 0], [1, 0], [1, 1], [0, 1]], [e, e, e, e]); } g.mat(T.PAINT, tile_.map(v => v * 0.92), 0, INDOORS); pane((p, e) => at(p, y1, e), [0, 1, 0], a, b, 0, 0.008, (p, e) => sh(p, y1), 0.9); g.fine = false; }
      const lay = (id, a, b, h0, h1, tint, gain, e = 0.010) => { const p = at(a, h0, e); mark(m, id, p, nV.map(v => v * (b - a)), [0, h1 - h0, 0], n, tint, gain); };
      lay('patch', v0 + 0.02, v1 - 0.02, FLOOR + 0.02, y0 - 0.01, [0.90, 0.87, 0.80], 0, 0.004); const [cook, cold] = flip ? [gaps[1], gaps[0]] : gaps; { const [a, b] = cold; lay('patch', a + 0.06, b - 0.04, FLOOR + 1.46, FLOOR + 2.12, [1, 1, 1], 0.12, 0.004); } { const e = (cook[0] + cook[1]) / 2; lay('smudge', e - 0.42, e + 0.42, FLOOR + 1.05, FLOOR + 2.20, [0.66, 0.60, 0.48], 0, 0.012); lay('patch', e - 0.31, e + 0.31, FLOOR + 0.02, y0 + 0.02, [0.84, 0.79, 0.70], 0, 0.006); }
      g.fine = true; g.shade = Math.max(0.2, sh((o.a + o.b) / 2, FLOOR + 0.5)); const mid_ = (o.a + o.b) / 2, stub = (a, y, q, l, tint, metal) => { g.mat(metal ? T.METAL : T.PAINT, tint, 0, INDOORS); g.spin(at(a, y), n, [[0, q * 2.1], [0.006, q * 2.1], [0.008, q], [l, q], [l + 0.002, q * 1.25], [l + 0.022, q * 1.25], [l + 0.024, 0]], 14); };
      stub(mid_ - 0.10, FLOOR + 0.52, 0.0095, 0.055, [0.90, 0.56, 0.36], true); stub(mid_ + 0.10, FLOOR + 0.52, 0.0095, 0.055, [0.90, 0.56, 0.36], true); stub(mid_ + 0.02, FLOOR + 0.36, 0.024, 0.045, [0.80, 0.80, 0.78]); { const e = (cook[0] + cook[1]) / 2; stub(e + 0.16, FLOOR + 0.42, 0.0125, 0.07, [0.62, 0.62, 0.60], true); g.mat(T.PAINT, [0.95, 0.70, 0.05], 0, INDOORS); const p = at(e + 0.16, FLOOR + 0.445, 0.06), q = at(e + 0.21, FLOOR + 0.452, 0.075); g.block(Math.min(p[0], q[0]), FLOOR + 0.44, Math.min(p[2], q[2]), Math.max(p[0], q[0]), FLOOR + 0.452, Math.max(p[2], q[2])); }
      for (const a of [cold[0] + 0.24, cold[1] - 0.24]) { const p = at(a - 0.042, FLOOR + 1.10, 0.008), q = at(a + 0.042, FLOOR + 1.184, 0.019); g.mat(T.PAINT, [1.04, 1.03, 0.98], 0, INDOORS); g.block(Math.min(p[0], q[0]), FLOOR + 1.10, Math.min(p[2], q[2]), Math.max(p[0], q[0]), FLOOR + 1.184, Math.max(p[2], q[2])); g.mat(T.PAINT, [0.12, 0.12, 0.12], 0, INDOORS); for (const e of [-0.012, 0.012]) { const u = at(a + e - 0.004, FLOOR + 1.132, 0.018), v = at(a + e + 0.004, FLOOR + 1.152, 0.0205); g.block(Math.min(u[0], v[0]), FLOOR + 1.132, Math.min(u[2], v[2]), Math.max(u[0], v[0]), FLOOR + 1.152, Math.max(u[2], v[2])); } } g.shade = 1; g.fine = false;
      const floor_ = (id, a, b, e0, e1, tint, gain, y = 0.006) => { const p = at(a, FLOOR + y, e0); mark(m, id, p, nV.map(v => v * (b - a)), n.map(v => v * (e1 - e0)), [0, 1, 0], tint, gain); }; floor_('patch', v0, v1, 0.02, 0.58, [1, 1, 1], 0.11); floor_('patch', v0, v1, 0.572, 0.590, [0.56, 0.53, 0.48], 0, 0.007);
      { const u = K_.u1 === W ? K_.u0 + 0.55 : K_.u1 - 0.55, a = v0 + 0.08, q = (x, z, l, d, tint, gain, id = 'patch') => { const p = P(x - l / 2, FLOOR + 0.007, z - d / 2); mark(m, id, p, nU.map(e => e * l), nV.map(e => e * d), [0, 1, 0], tint, gain); }; if (H.door === undefined || Math.abs(u - H.door) > 1.1) { q(u, a + 0.34, 0.66, 0.66, [1, 1, 1], 0.12); for (const x of [-1, 1]) for (const z of [-1, 1]) q(u + x * 0.27, a + 0.34 + z * 0.27, 0.06, 0.06, [0.52, 0.36, 0.22], 0, 'blob'); } }   // four rusty feet: here the refrigerator stood
    } }
    // And a bathroom: tiles half way up all its walls, bare where the tub was, pipes for a basin under the pale shape of its mirror, the hole in the floor
    { const B_ = fl !== floors[0] && list.find(q => q.tiled); if (B_) {
      const m_ = m; { const m = H.flip ? -1 : 1, mid = B_.v0, n_ = m > 0 ? B_.u0 : B_.u1, r = new Rng(Math.floor(H.rnd * 1e9) + 913), tile_ = r.pick([[0.98, 0.98, 0.95], [0.98, 0.76, 0.80], [0.66, 0.86, 0.84], [0.80, 0.86, 0.62]]), HIGH_ = TILE_ * 8, vv = [mid + IN / 2 + 0.004, D - OUT - 0.004], uu = [n_ + m * (IN / 2 + 0.004), m * (W - OUT - 0.004)].sort((p, q) => p - q);
      const sides = [   // the walls all round: w its openings, a0 to a1, a point on it e metres out, which way it looks, how light it is
        { w: walls[4], a: uu, at: (a, y, e) => P(a, y, mid + IN / 2 + e), n: nV, sh: (a, y) => day(a, y, mid + IN / 2, 0, 0, 1) }, { w: walls[1], a: uu, at: (a, y, e) => P(a, y, D - OUT - e), n: neg(nV), sh: (a, y) => day(a, y, D - OUT, 0, 0, -1) },
        { w: walls[m > 0 ? 3 : 2], a: vv, at: (a, y, e) => P(m * (W - OUT - e), y, a), n: nU.map(v => -v * m), sh: (a, y) => day(m * (W - OUT), y, a, -m, 0, 0), tub: true }, { w: walls[5], a: vv, at: (a, y, e) => P(n_ + m * (IN / 2 + e), y, a), n: nU.map(v => v * m), sh: (a, y) => day(n_ + m * IN / 2, y, a, m, 0, 0) }], tub = [(mid + D) / 2 - 0.84, (mid + D) / 2 + 0.84];
      for (const S_ of sides) {
        const cuts_ = [...S_.w.ops.filter(o => o.b > S_.a[0] && o.a < S_.a[1]).map(o => [o.a - (o.win ? 0.02 : 0.10), o.b + (o.win ? 0.02 : 0.10), o.win ? o.y0 - FLOOR - 0.02 : 0])], pieces = []; let a = S_.a[0]; for (const c of cuts_.sort((p, q) => p[0] - q[0])) { if (c[0] > a + 0.03) pieces.push([a, c[0], HIGH_]); if (c[2] > 0.2) pieces.push([Math.max(a, c[0]), Math.min(c[1], S_.a[1]), c[2]]); a = Math.max(a, c[1]); } if (a < S_.a[1] - 0.03) pieces.push([a, S_.a[1], HIGH_]);
        const rows = pieces.flatMap(([a, b, h]) => { if (!S_.tub) return [[a, b, 0.11, h]]; const o = []; const A = Math.max(a, tub[0]), E = Math.min(b, tub[1]); if (A >= E) return [[a, b, 0.11, h]]; if (A > a) o.push([a, A, 0.11, h]); if (h > 0.60) o.push([A, E, 0.60, h]); if (E < b) o.push([E, b, 0.11, h]); return o; });
        for (const [a, b, h0, h1] of rows) {
          const y0 = FLOOR + h0, y1 = FLOOR + h1; g.mat(T.TILE, tile_, 0, INDOORS); pane((p, y) => S_.at(p - 50 * TILE_, FLOOR + y, 0.008), S_.n, a + 50 * TILE_, b + 50 * TILE_, h0, h1, (p, y) => S_.sh(p - 50 * TILE_, FLOOR + y), 0.9); g.fine = true; g.mat(T.PAINT, tile_.map(v => v * 0.95), 0, INDOORS); pane((p, e) => S_.at(p, y1, e), [0, 1, 0], a, b, 0, 0.008, p => S_.sh(p, y1), 0.9); g.fine = false;
        }
      }
      const O = sides[2], M_ = sides[0], N_ = sides[3], lay = (S_, id, a, b, h0, h1, tint, gain, e) => { const p = S_.at(a, FLOOR + h0, e), q = S_.at(b, FLOOR + h0, e); mark(m_, id, p, q.map((v, i) => v - p[i]), [0, h1 - h0, 0], S_.n, tint, gain); }, down = (id, u0, u1, a, b, tint, gain) => { const p = P(Math.min(u0, u1), FLOOR + 0.007, a); mark(m_, id, p, nU.map(v => v * Math.abs(u1 - u0)), nV.map(v => v * (b - a)), [0, 1, 0], tint, gain); };
      lay(O, 'patch', tub[0], tub[1], 0.02, 0.598, [0.74, 0.70, 0.62], 0, 0.004); lay(O, 'smudge', tub[0] + 0.1, tub[1] - 0.1, 0.02, 0.50, [0.80, 0.76, 0.68], 0, 0.006); { const u = m * (W - OUT - 0.02); down('patch', u, u - m * 0.74, tub[0], tub[1], [0.60, 0.57, 0.51], 0); down('smudge', u - m * 0.05, u - m * 0.70, tub[0] + 0.1, tub[1] - 0.1, [0.80, 0.78, 0.72], 0); }
      g.fine = true; const stub = (S_, a, y, q, l, tint, metal) => { g.shade = Math.max(0.2, S_.sh(a, FLOOR + y)); g.mat(metal ? T.METAL : T.PAINT, tint, 0, INDOORS); g.spin(S_.at(a, FLOOR + y, 0.008), S_.n, [[0, q * 2.1], [0.006, q * 2.1], [0.008, q], [l, q], [l + 0.002, q * 1.25], [l + 0.022, q * 1.25], [l + 0.024, 0]], 14); }, COPPER = [0.90, 0.56, 0.36], CHROME = [0.92, 0.93, 0.94];
      stub(O, tub[0] + 0.24, 0.40, 0.0095, 0.05, COPPER, true); stub(O, tub[0] + 0.40, 0.40, 0.0095, 0.05, COPPER, true); const sink = m * Math.min(3.85, W - 0.95); stub(M_, sink - 0.09, 0.58, 0.0095, 0.05, COPPER, true); stub(M_, sink + 0.09, 0.58, 0.0095, 0.05, COPPER, true); stub(M_, sink, 0.44, 0.020, 0.05, [0.82, 0.82, 0.80]); lay(M_, 'patch', sink - 0.26, sink + 0.26, 1.34, 2.02, [1, 1, 1], 0.13, 0.004); for (const a of [-0.22, 0.22]) for (const y of [1.38, 1.98]) stub(M_, sink + a, y, 0.0035, 0.002, [0.35, 0.34, 0.32]);
      const wc = D - OUT - 0.62; if (!walls[5].ops.some(o => wc > o.a - 0.35 && wc < o.b + 0.35)) { const u = n_ + m * (IN / 2 + 0.36), c = P(u, 0, wc), y = FLOOR; g.shade = Math.max(0.25, day(u, y, wc, 0, 1, 0)); g.mat(T.PAINT, [0.84, 0.84, 0.82], 0, INDOORS); g.ring([c[0], y + 0.010, c[2]], [0, 1, 0], 0.050, 0.085, 22); g.mat(T.PAINT, [0.015, 0.015, 0.015], 0, INDOORS); g.ring([c[0], y + 0.009, c[2]], [0, 1, 0], 0, 0.052, 18); g.mat(T.METAL, [0.72, 0.66, 0.50], 0, INDOORS); for (const e of [-0.070, 0.070]) { const p = P(u, 0, wc + e * 2); g.lathe(p[0], p[2], [[0.006, y], [0.006, y + 0.03], [0, y + 0.031]], 6); } stub(N_, wc + 0.24, 0.20, 0.0075, 0.04, CHROME, true); down('blob', u - 0.2, u + 0.24, wc - 0.2, wc + 0.2, [0.74, 0.70, 0.62], 0); }
      { const a = [tub[1] + 0.12, Math.min(tub[1] + 0.62, vv[1] - 0.05)]; if (a[1] - a[0] > 0.35) { g.shade = Math.max(0.25, O.sh((a[0] + a[1]) / 2, FLOOR + 1.4)); g.mat(T.METAL, CHROME, 0, INDOORS); g.tube([O.at(a[0], FLOOR + 1.42, 0.06), O.at(a[1], FLOOR + 1.42, 0.06)], 0.008, 8); for (const e of a) g.tube([O.at(e, FLOOR + 1.42, 0), O.at(e, FLOOR + 1.42, 0.062)], 0.011, 8); } } g.shade = 1; g.fine = false;   // a rail for towels
    } } }
    // The doors between the rooms
    { for (const { w, o, k, h, d, lot, wide } of leaves(H, { floors, stairs: st, hearth: he, D }, fl)) {
      const g0 = 0.10 + 0.13 * ((lot * 7.3) % 1), C = Math.cos(g0), Q = Math.sin(g0), y0 = FLOOR + 0.012, y1 = o.y1 - 0.015, base = w.t / 2 + 0.03, at = (l, y, e) => { const a = h + d * (l * C - e * Q), v = w.c + k * (base + l * Q + e * C); return w.along ? P(a, y, v) : P(v, y, a); };
      const A = w.along ? nU : nV, N = w.along ? nV : nU, face = z => A.map((v, i) => (v * -d * Q + N[i] * k * C) * z), lit = l => { const a = h + d * l, v = w.c + k * 0.3; return Math.max(0.10, w.along ? day(a, 1.2 + FLOOR, v, 0, 0, k) : day(v, 1.2 + FLOOR, a, k, 0, 0)); }, l0 = lit(0.05), l1 = lit(wide), T0 = 0.018;
      g.mat(T.PAINT, [1.02, 1.00, 0.95], 0, INDOORS); const uv = [[0, y0], [wide, y0], [wide, y1], [0, y1]]; g.quad(at(0, y0, T0), at(wide, y0, T0), at(wide, y1, T0), at(0, y1, T0), face(1), uv, [l0 * 0.85, l1, l1, l0 * 0.85]); g.quad(at(0, y0, -T0), at(wide, y0, -T0), at(wide, y1, -T0), at(0, y1, -T0), face(-1), uv, [0.08, 0.22, 0.22, 0.08]);
      g.quad(at(wide, y0, -T0), at(wide, y0, T0), at(wide, y1, T0), at(wide, y1, -T0), A.map((v, i) => v * d * C + N[i] * k * Q), [[0, 0], [0.04, 0], [0.04, 2], [0, 2]], [l1 * 0.7, l1 * 0.7, l1 * 0.7, l1 * 0.7]); g.quad(at(0, y1, -T0), at(wide, y1, -T0), at(wide, y1, T0), at(0, y1, T0), [0, 1, 0], [[0, 0], [wide, 0], [wide, 0.04], [0, 0.04]], [0.2, 0.3, 0.3, 0.2]);
      g.fine = true; g.shade = (l0 + l1) / 2; const c = at(wide / 2, 0, T0), n = face(1), F = S.frame(c[0], c[2], n[0], n[2]), H2 = wide / 2; for (const [a, b] of [[0.22, 0.92], [1.06, 1.84]]) for (const [p, q] of [[-H2 + 0.11, -0.045], [0.045, H2 - 0.11]]) S.trim(g, F, [[p, FLOOR + a], [q, FLOOR + a], [q, FLOOR + b], [p, FLOOR + b]], 0.03, 0.012, true);
      const q = at(wide - 0.07, FLOOR + 0.98, T0 + 0.035); g.mat(T.METAL, [0.95, 0.78, 0.45], 0, INDOORS); g.sphere(q[0], q[1], q[2], 0.027, 8); g.shade = 1; g.fine = false;
    } }
    // What stood here has left four dents in the carpet, and where a rug lay the carpet has kept its colour
    list.forEach((q, i) => {
      const r = new Rng(Math.floor(H.rnd * 1e9) + (fl === floors[0] ? 0 : 500) + i * 17), h = st && [Math.min(st.from, st.to), Math.max(st.from, st.to), st.v0, st.v1], hit = h && q.u0 < h[1] && q.u1 > h[0] && q.v0 < h[3] && q.v1 > h[2], v1 = hit ? h[2] - 0.15 : q.v1; if (q.tiled || !r.chance(0.7)) return;
      const lay = (id, u, v, hu, hv, tint, gain) => { const p = P(u - hu, FLOOR + 0.006, v - hv); mark(m, id, p, nU.map(e => e * 2 * hu), nV.map(e => e * 2 * hv), [0, 1, 0], tint, gain); };
      const hu = r.range(0.42, 0.75), hv = r.range(0.30, 0.45), room = (a, b) => (q.u1 - q.u0 > 2 * a + 1 && v1 - q.v0 > 2 * b + 0.8 ? [r.range(q.u0 + a + 0.45, q.u1 - a - 0.45), r.range(q.v0 + b + 0.35, v1 - b - 0.35)] : null), t = room(hu, hv); if (t && !(fl === floors[0] && boards(H))) for (const a of [-1, 1]) for (const b of [-1, 1]) lay('blob', t[0] + a * hu, t[1] + b * hv, 0.055, 0.055, [0.42, 0.40, 0.36], 0);
      const wu = r.range(0.75, 1.15), wv = r.range(0.5, 0.8), c = r.chance(0.6) && room(wu, wv); if (c) lay('patch', c[0], c[1], wu, wv, [1.0, 0.985, 0.95], 0.17);
    });
    // Floors and ceilings, open where the stairs come up
    for (const q of list) {
      const u0 = q.u0 + (q.u0 === -W ? OUT : 0), u1 = q.u1 - (q.u1 === W ? OUT : 0), v0 = q.v0 + (q.v0 === 0 ? OUT : 0), v1 = q.v1 - (q.v1 === D ? OUT : 0), upper = fl !== floors[0]; const wood = !upper && !q.tiled && boards(H), far = wood ? 100 : 0; if (q.tiled) g.mat(T.DECK, [0.90, 0.90, 0.86], 0, INDOORS); else if (wood) g.mat(T.WOOD, wood, 0, INDOORS); else g.mat(T.CARPET, paper ? W1 : [1.02, 1.0, 1.04], 0, INDOORS);
      for (const [a0, a1, b0, b1] of minus([u0, u1, v0, v1], upper && st ? st.hole : null)) pane((a, b) => P(a - far, FLOOR, b), [0, 1, 0], a0 + far, a1 + far, b0, b1, (a, b) => day(a - far, FLOOR, b, 0, 1, 0), 0.9, [u0 + EDGE + far, u1 - EDGE + far], [v0 + EDGE, v1 - EDGE]); g.mat(T.PAINT, [1.03, 1.03, 1.01], 0, INDOORS); for (const [a0, a1, b0, b1] of minus([u0, u1, v0, v1], !upper && st ? st.hole : null)) pane((a, b) => P(a, CEIL, b), [0, -1, 0], a0, a1, b0, b1, (a, b) => 0.8 * day(a, CEIL, b, 0, -1, 0) + 0.08, 1.2, [u0 + EDGE, u1 - EDGE], [v0 + EDGE, v1 - EDGE]);
      { const a = (u0 + u1) / 2, b = (v0 + v1) / 2 - (st && !upper && q.u1 - q.u0 > 5 ? 0.8 : 0), p = P(a, 0, b); g.fine = true; g.mat(T.PAINT, [1.0, 0.97, 0.89], 0, INDOORS); g.shade = 0.36; g.lathe(p[0], p[2], [0, 0.22, 0.44, 0.64, 0.82, 0.95, 1].map((t, i, l) => [0.172 * Math.sin(t * 1.42), CEIL - 0.020 - 0.088 * Math.cos(t * 1.42)]), 26, { smooth: true });
        // a bowl of milky glass that is off, held by a ring and a knob of brass
        g.mat(T.PAINT, [0.62, 0.45, 0.20], 0, INDOORS); g.shade = 0.34; g.lathe(p[0], p[2], [[0.166, CEIL - 0.036], [0.181, CEIL - 0.034], [0.186, CEIL - 0.022], [0.184, CEIL]], 26, { smooth: true }); g.lathe(p[0], p[2], [[0, CEIL - 0.128], [0.007, CEIL - 0.126], [0.010, CEIL - 0.119], [0.006, CEIL - 0.112], [0.013, CEIL - 0.106]], 10, { smooth: true }); g.shade = 1; g.fine = false; }
    }
    { // The chimney breast, and downstairs the fireplace in it: brick, sooty inside, with a hearth of slate and a shelf above
      const r = new Rng(Math.floor(H.rnd * 1e9) + 77), ground = fl === floors[0], tint = r.chance(0.35) ? [0.96, 0.94, 0.90] : r.pick([[0.66, 0.31, 0.22], [0.58, 0.27, 0.20], [0.70, 0.40, 0.28]]), bare = r.chance(0.5), n = he.s > 0 ? nV : neg(nV), X = (a, y, o) => P(he.u + a, y, he.v + he.s * o), B = 500, SHELF = 1.30, plain = () => g.mat(wallIn[0], wallIn[1], 0, INDOORS), brick = k => g.mat(T.STONE, tint.map(v => v * (k || 1)), 0, INDOORS);
      const soft = v => 0.20 + 0.80 * v;                     // what stands out into a pale room is never quite dark: the walls across from it send light back
      const front = (a0, a1, y0, y1, o = DEEP) => pane((a, y) => X(a - B, y, o), n, a0 + B, a1 + B, y0, y1, (a, y) => soft(day(he.u + a - B, y, he.v + he.s * o, 0, 0, he.s)), 0.9, [], MY), sides = (y0, y1, w = BREAST, d = DEEP) => { for (const k of [-1, 1]) pane((o, y) => X(k * w, y, o - B), nU.map(v => v * k), B, d + B, y0, y1, (o, y) => soft(day(he.u + k * w, y, he.v + he.s * (o - B), k, 0, 0)), 0.9, [], MY); };
      const slab = (a, y0, y1, o0, o1) => { const lit = (y, ny) => Math.max(0.10, day(he.u, y, he.v + he.s * (o1 + 0.02), 0, ny, ny ? 0 : he.s)), q = (A, C, E, F, n, u, v, l) => g.quad(A, C, E, F, n, [[0, 0], [u, 0], [u, v], [0, v]], [l, l, l, l]); q(X(-a, y1, o0), X(a, y1, o0), X(a, y1, o1), X(-a, y1, o1), [0, 1, 0], 2 * a, o1 - o0, lit(y1, 1)); q(X(-a, y0, o0), X(a, y0, o0), X(a, y0, o1), X(-a, y0, o1), [0, -1, 0], 2 * a, o1 - o0, 0.5 * lit(y0, -1)); q(X(-a, y0, o1), X(a, y0, o1), X(a, y1, o1), X(-a, y1, o1), n, 2 * a, y1 - y0, lit(y0, 0)); for (const k of [-1, 1]) q(X(k * a, y0, o0), X(k * a, y0, o1), X(k * a, y1, o1), X(k * a, y1, o0), nU.map(v => v * k), o1 - o0, y1 - y0, 0.7 * lit(y0, 0)); };
      if (!ground) { plain(); front(-BREAST, BREAST, FLOOR, CEIL); sides(FLOOR, CEIL); g.mat(T.PAINT, WHITE, 0, INDOORS); g.fine = true; front(-BREAST - 0.016, BREAST + 0.016, FLOOR, FLOOR + 0.11, DEEP + 0.016); sides(FLOOR, FLOOR + 0.11, BREAST + 0.016, DEEP + 0.016); g.fine = false; }
      else {
        const Y = FLOOR + ARCH, dark = (a, b) => [a, b, b, a], hole = (A, C, E, F, n, u0, u1, y0, y1, sh) => g.quad(A, C, E, F, n, [[u0 + B, y0], [u1 + B, y0], [u1 + B, y1], [u0 + B, y1]], sh); brick(); front(-BREAST, -MOUTH, FLOOR, Y + 0.215); front(MOUTH, BREAST, FLOOR, Y + 0.215); front(-BREAST, BREAST, Y + 0.215, SHELF); sides(FLOOR, SHELF);
        pane((y, a) => X(a, y - B, DEEP), n, Y + B, Y + 0.215 + B, -MOUTH, MOUTH, (y, a) => day(he.u + a, y - B, he.v + he.s * DEEP, 0, 0, he.s), 0.9);   // bricks on end over the opening
        brick(0.32); for (const k of [-1, 1]) hole(X(k * MOUTH, FLOOR, 0.03), X(k * MOUTH, FLOOR, DEEP), X(k * MOUTH, Y, DEEP), X(k * MOUTH, Y, 0.03), nU.map(v => -v * k), 0, DEEP, FLOOR, Y, [0.12, 0.42, 0.34, 0.04]); hole(X(-MOUTH, FLOOR, 0.03), X(MOUTH, FLOOR, 0.03), X(MOUTH, Y, 0.03), X(-MOUTH, Y, 0.03), n, 0, 2 * MOUTH, FLOOR, Y, [0.20, 0.20, 0.05, 0.05]); hole(X(-MOUTH, Y, 0.03), X(MOUTH, Y, 0.03), X(MOUTH, Y, DEEP), X(-MOUTH, Y, DEEP), [0, -1, 0], 0, 2 * MOUTH, 0, DEEP, [0.02, 0.02, 0.12, 0.12]);
        g.mat(T.STONE, [0.42, 0.42, 0.43], 0, INDOORS); { const y = FLOOR + 0.045; slab(BREAST + 0.10, FLOOR, y, DEEP, DEEP + 0.36); g.quad(X(-MOUTH, y, 0.03), X(MOUTH, y, 0.03), X(MOUTH, y, DEEP), X(-MOUTH, y, DEEP), [0, 1, 0], [[0, 0], [0.76, 0], [0.76, 0.35], [0, 0.35]], [0.10, 0.10, 0.36, 0.36]); }
        if (bare) brick(); else plain(); front(-BREAST, BREAST, SHELF, CEIL); sides(SHELF, CEIL);
        const oak = !!boards(H) || r.chance(0.3); if (oak) g.mat(T.WOOD, OAK, 0, INDOORS); else g.mat(T.PAINT, WHITE, 0, INDOORS); slab(BREAST + 0.05, SHELF, SHELF + 0.06, 0, DEEP + 0.15); g.fine = true; slab(BREAST + 0.02, SHELF - 0.05, SHELF, 0, DEEP + 0.08);
        g.mat(T.METAL, [0.10, 0.10, 0.10], 0, INDOORS); g.shade = 0.5; for (let i = 0; i < 7; i++) { const a = -0.24 + i * 0.08; g.tube([X(a, FLOOR + 0.15, 0.08), X(a, FLOOR + 0.15, 0.30), X(a, FLOOR + 0.22, 0.325)], 0.008, 5); } for (const o of [0.11, 0.28]) { g.tube([X(-0.27, FLOOR + 0.14, o), X(0.27, FLOOR + 0.14, o)], 0.009, 5); for (const a of [-0.25, 0.25]) g.tube([X(a, FLOOR + 0.045, o), X(a, FLOOR + 0.14, o)], 0.009, 5); } g.shade = 1; g.fine = false;
        const a = r.range(0.24, 0.40), hh = r.range(0.20, 0.30), k = nU.map(v => v * 2 * a); if (!bare) mark(m, 'patch', X(-a, 1.88 - hh, DEEP + 0.004), k, [0, 2 * hh, 0], n, [1.0, 1.0, 1.0], 0.13);   // a picture hung here
        mark(m, 'blob', X(-0.26, FLOOR + 0.048, 0.08), nU.map(v => v * 0.52), n.map(v => v * 0.24), [0, 1, 0], [0.50, 0.49, 0.47], 0);   // ashes
      }
    }
    { const falls = sunny(fl); put(floors.indexOf(fl), (u, y, v, nu, ny, nv) => { const a = nu * sun[0] + ny * sun[1] + nv * sun[2]; return Math.min(1, 0.13 + 0.85 * day(u, y, v, nu, ny, nv) + (a > 0.05 && falls(u + nu * 0.01, y, v + nv * 0.01) ? 0.80 * a : 0)); }); }
    }
    if (st) flight(g, st, P, nU, nV, floors[0].ceil);
    if (H.cellar) {                                        // how much of the light on everything down there is that of the bulb, which goes on burning when it gets dark outside: kept where other meshes say from where to where a room reaches
      const at = [[g, g.v], [h, h.v]], light = cellar(g, m, H, P, nU, nV, W, D), O = P(0, 0, 0); put(-1, light); h.shade = 1;
      for (const [q, v0] of at) for (let i = v0; i < q.v; i++) { const k = i * 4, x = q.p[i * 3] - O[0], z = q.p[i * 3 + 2] - O[2], a = q.n[k] / 127, c = q.n[k + 2] / 127; q.s[i * 2] = q.c[k + 3] / 255 * light.own(x * nU[0] + z * nU[2], q.p[i * 3 + 1], x * nV[0] + z * nV[2], a * nU[0] + c * nU[2], q.n[k + 1] / 127, a * nV[0] + c * nV[2]); }
    }
    // Where pictures used to hang, the wall has kept its colour
    { const r = new Rng(Math.floor(H.rnd * 1e9)), w = floors[floors.length - 1].walls[st ? 6 : 4], lift = floors[floors.length - 1].y - FLOOR, n = nV.map(v => -v); for (let i = 0; i < 2; i++) { const a = r.range(-W + 0.8, W - 0.8), hw = r.range(0.22, 0.42), hh = r.range(0.2, 0.34), y = r.range(1.45, 1.65) + lift; if (w.ops.some(o => a + hw > o.a - 0.15 && a - hw < o.b + 0.15) || (!st && Math.abs(a - he.u) < BREAST + hw + 0.06)) continue; const p = P(a - hw, y - hh, w.c - w.t / 2 - 0.004); mark(m, 'patch', p, nU.map(v => v * 2 * hw), [0, 2 * hh, 0], n, [1.0, 1.0, 1.0], 0.13); } }

    // The roof: two slopes with the ridge along the street, boarded underneath
    { const k = (RIDGE - TOP) / (D / 2), l = Math.hypot(1, k), th = 0.13, over = 0.30, X = W + over, half = D / 2 + EAVE, len = half * l, y = v => RIDGE - Math.abs(v - D / 2) * k, col = H.roof.map(v => v * 1.1);
      for (const sg of [-1, 1]) {
        const e = sg < 0 ? -EAVE : D + EAVE, up = [nV[0] * sg * k / l, 1 / l, nV[2] * sg * k / l], dn = up.map(v => -v), Q = (u, v, o) => P(u, y(v) + o, v); g.mat(T.SHINGLE, col); g.quad(Q(-X, e, th), Q(X, e, th), Q(X, D / 2, th), Q(-X, D / 2, th), up, [[-X, 0], [X, 0], [X, len], [-X, len]]);
        g.mat(T.PAINT, WHITE, 0, INDOORS); g.quad(Q(-X, e, 0), Q(X, e, 0), Q(X, D / 2, 0), Q(-X, D / 2, 0), dn, [[-X, 0], [X, 0], [X, len], [-X, len]], [0.62, 0.62, 0.3, 0.3]); g.mat(T.PAINT, WHITE); g.quad(Q(-X, e, -0.03), Q(X, e, -0.03), Q(X, e, th), Q(-X, e, th), nV.map(v => v * sg), [[-X, 0], [X, 0], [X, th], [-X, th]]);
        for (const s of [-1, 1]) { g.mat(T.PAINT, WHITE); g.quad(Q(s * X, e, -0.03), Q(s * X, D / 2, -0.03), Q(s * X, D / 2, th), Q(s * X, e, th), nU.map(v => v * s), [[0, 0], [len, 0], [len, th], [0, th]]); }
      }
      g.mat(T.CLAP, H.paint); for (const s of [-1, 1]) for (const [a, b] of [[0, D / 2], [D, D / 2]]) g.quad(P(s * W, TOP, a), P(s * W, TOP, b), P(s * W, RIDGE, b), P(s * W, TOP, a), nU.map(v => v * s), [[a, TOP], [b, TOP], [b, RIDGE], [a, TOP]]);
      const cu = he.u, cv = he.v + he.s * DEEP / 2, c = P(cu, 0, cv), y0 = y(cv) - 0.3, y1 = RIDGE + 0.42; g.mat(T.STONE, [0.70, 0.36, 0.27]);   // the chimney stands over its fireplace
      for (const [k, A, E] of [[1, nU, nV], [-1, nU, nV], [1, nV, nU], [-1, nV, nU]]) { const at = (a, y) => [0, 1, 2].map(i => (i === 1 ? y : c[i] + (A[i] * k + E[i] * a) * 0.33)); g.quad(at(-1, y0), at(1, y0), at(1, y1), at(-1, y1), A.map(v => v * k), [[500, y0], [500.66, y0], [500.66, y1], [500, y1]]); } g.mat(T.STONE, [0.95, 0.93, 0.9]); g.box(c[0], y1, c[2], 0.78, 0.08, 0.78); g.mat(T.STONE, [0.62, 0.30, 0.22]); g.lathe(c[0], c[2], [[0.13, y1 + 0.08], [0.11, y1 + 0.34], [0.13, y1 + 0.36], [0.13, y1 + 0.40]], 10); }
    // Gutters along both eaves, with a pipe down at a corner in front and at two behind
    { const k = PEAK / (D / 2), y = TOP - EAVE * k, tin = [0.90, 0.91, 0.92];
      for (const sg of [-1, 1]) {
        const e = sg < 0 ? -EAVE : D + EAVE, wall = sg < 0 ? 0 : D, q = P(0, 0, e), n = nV.map(v => v * sg), F = S.frame(q[0], q[2], n[0], n[2]), out = (u, y, o) => P(u, y, wall + sg * o), X = W + 0.32; g.mat(T.PAINT, tin); S.bar(g, F, -X, X, y - 0.03, y + 0.075, 0.002, 0.115, 't');
        g.mat(T.PAINT, [0.30, 0.30, 0.31]); const a = P(-X, y + 0.05, e), b = P(X, y + 0.05, e), c = P(X, y + 0.05, e + sg * 0.112), d = P(-X, y + 0.05, e + sg * 0.112); g.quad(a, b, c, d, [0, 1, 0], [[0, 0], [2 * X, 0], [2 * X, 0.1], [0, 0.1]]); g.mat(T.PAINT, tin);
        for (const s of sg < 0 ? [H.flip ? 1 : -1] : [-1, 1]) { if (H.cellar && Math.abs(H.cellar.u - s * (W - 0.17)) < HATCH + 0.4 && sg > 0) continue; const u = s * (W - 0.17); g.tube([out(u, y - 0.01, EAVE + 0.055), out(u, y - 0.10, EAVE + 0.05), out(u, y - 0.42, 0.10), out(u, y - 0.52, 0.065), out(u, 0.24, 0.065), out(u, 0.12, 0.10), out(u, 0.06, 0.24)], 0.038, 7); g.fine = true; for (const h of [0.6, TOP * 0.5, TOP - 1.0]) { const c = out(u, h, 0.05); g.box(c[0], h, c[2], 0.10, 0.03, 0.10); } g.fine = false; }
      } }
    // The electricity meter on the side wall, a lamp over the front door
    { g.fine = true; const s = H.flip ? -1 : 1, q = P(s * W, 0, D - 0.62), F = S.frame(q[0], q[2], nU[0] * s, nU[2] * s), c = F.p(0, 1.42, 0.10); g.mat(T.PAINT, [0.60, 0.61, 0.62]); S.bar(g, F, -0.12, 0.12, 1.20, 1.60, 0, 0.10); g.tube([F.p(0, 1.60, 0.05), F.p(0, TOP - 0.05, 0.05)], 0.018, 6); g.tube([F.p(0, 0.0, 0.05), F.p(0, 1.20, 0.05)], 0.018, 6); g.mat(T.PAINT, [0.16, 0.18, 0.19]); g.sphere(c[0], c[1], c[2], 0.078, 12); g.mat(T.METAL, [0.80, 0.80, 0.80]); { const pts = []; for (let i = 0; i < 16; i++) pts.push([Math.cos(i / 16 * 6.2832) * 0.082, 1.42 + Math.sin(i / 16 * 6.2832) * 0.082]); S.trim(g, S.frame(c[0], c[2], F.nx, F.nz), pts, 0.02, 0.02, true); }
      const l = H.porch ? P(H.door, 0, -0.75) : P(H.door, 0, -0.11), y = H.porch ? 2.27 : 2.36; g.mat(T.METAL, [0.20, 0.19, 0.18]); if (H.porch) g.lathe(l[0], l[2], [[0.05, y + 0.05], [0.07, y + 0.07], [0.07, y + 0.09]], 12); else { const w = P(H.door, 0, 0); g.tube([[w[0], y + 0.02, w[2]], [l[0], y + 0.10, l[2]], [l[0], y + 0.05, l[2]]], 0.010, 6); g.lathe(l[0], l[2], [[0.085, y + 0.035], [0.045, y + 0.065], [0, y + 0.075]], 12); } g.mat(T.PAINT, [1.10, 1.06, 0.96]); g.sphere(l[0], y, l[2], 0.062, 12); g.fine = false; }
    // Corner boards, the doorstep of stone, the door itself, standing open, and a porch
    g.mat(T.PAINT, WHITE); for (const s of [-1, 1]) for (const [v, o] of [[0, 1], [D, -1]]) { const p = P(s * W, 0, v); g.box(p[0], -0.1, p[2], 0.14, TOP + 0.1, 0.14, 0, 'tb'); }
    for (const [q, n, w] of [[P(0, 0, 0), neg(nV), W], [P(0, 0, D), nV, W], [P(-W, 0, D / 2), neg(nU), D / 2], [P(W, 0, D / 2), nU, D / 2]]) { g.mat(T.STONE, [0.50, 0.50, 0.50]); S.bar(g, S.frame(q[0], q[2], n[0], n[2]), -w - 0.03, w + 0.03, -0.12, 0.13, 0, 0.03, 'b'); }
    for (const s of [-1, 1]) { const q = P(s * W, 0, D / 2), F = S.frame(q[0], q[2], nU[0] * s, nU[2] * s), y = TOP + PEAK * 0.34, h = 0.52; g.mat(T.CLAP, [0.60, 0.60, 0.60]); g.quad(F.p(-0.24, y, 0.012), F.p(0.24, y, 0.012), F.p(0.24, y + h, 0.012), F.p(-0.24, y + h, 0.012), F.n, [[0, y * 2], [1, y * 2], [1, (y + h) * 2], [0, (y + h) * 2]]); g.mat(T.PAINT, WHITE); S.trim(g, F, [[-0.24, y], [0.24, y], [0.24, y + h], [-0.24, y + h]], 0.07, 0.03, true); }
    g.mat(T.PAINT, WHITE); if (st) for (const [q, n, w] of [[P(0, 0, 0), neg(nV), W], [P(0, 0, D), nV, W], [P(-W, 0, D / 2), neg(nU), D / 2], [P(W, 0, D / 2), nU, D / 2]]) S.bar(g, S.frame(q[0], q[2], n[0], n[2]), -w, w, 2.70, 2.88, 0, 0.035);   // a board where the upper floor begins
    S.stone(g, Z.MEADOW); { const p = P(H.door, 0, -0.32), v = H.d < 2; g.box(p[0], -0.05, p[2], v ? 0.64 : 1.7, 0.13, v ? 1.7 : 0.64, 0, 'b'); }
    { const a = H.ajar, hu = H.door - 0.5 * (H.flip ? -1 : 1), k = H.flip ? -1 : 1, du = Math.cos(a) * k, dv = Math.sin(a), E = (l, y, o) => P(hu + du * l - dv * k * o, y, OUT + dv * l + du * k * o), n = nU.map((v, i) => -v * dv * k + nV[i] * du * k); g.mat(T.PAINT, H.leaf, 0, INDOORS); const y0 = FLOOR + 0.01, y1 = 2.13, uv = [[0, y0], [0.98, y0], [0.98, y1], [0, y1]]; for (const [o, s, b] of [[0.02, 1, 0.42], [-0.02, -1, 0.5]]) g.quad(E(0, y0, o), E(0.98, y0, o), E(0.98, y1, o), E(0, y1, o), n.map(v => v * s), uv, [b, b * 0.8, b * 0.7, b * 0.9]); g.quad(E(0.98, y0, -0.02), E(0.98, y0, 0.02), E(0.98, y1, 0.02), E(0.98, y1, -0.02), nU.map((v, i) => v * du + nV[i] * dv), [[0, 0], [0.04, 0], [0.04, 2], [0, 2]], [0.3, 0.3, 0.3, 0.3]);
      g.fine = true; for (const s of [1, -1]) { const c = E(0.49, 0, 0.02 * s), F = S.frame(c[0], c[2], n[0] * s, n[2] * s); g.shade = s > 0 ? 0.42 : 0.5; for (const [a, b] of [[0.32, 1.0], [1.18, 1.98]]) for (const [p, q] of [[-0.36, -0.05], [0.05, 0.36]]) S.trim(g, F, [[p, a], [q, a], [q, b], [p, b]], 0.035, 0.014, true); } g.shade = 1;
      const q = E(0.9, 1.05, 0.05); g.mat(T.METAL, [1.0, 0.82, 0.45], 0, INDOORS); g.sphere(q[0], q[1], q[2], 0.032, 8); g.fine = false; }
    if (H.porch) { const v = H.d < 2, r = P(H.door, 0, -0.75); g.mat(T.PAINT, WHITE); g.box(r[0], 2.36, r[2], v ? 1.5 : 2.5, 0.14, v ? 2.5 : 1.5, 0, 'b'); g.mat(T.PAINT, WHITE, 0, INDOORS); { const X = v ? 0.75 : 1.25, Y = v ? 1.25 : 0.75; g.quad([r[0] - X, 2.36, r[2] - Y], [r[0] + X, 2.36, r[2] - Y], [r[0] + X, 2.36, r[2] + Y], [r[0] - X, 2.36, r[2] + Y], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.62, 0.62, 0.62, 0.62]); } g.mat(T.PAINT, WHITE); for (const s of [-1, 1]) { const p = P(H.door + s, 0, -1.25); g.box(p[0], -0.05, p[2], 0.11, 2.42, 0.11, 0, 'tb'); } }
    // And the light of the sets that are on, over all of it
    for (const t of tubes) { const q = BR.home.shine(t, { O: P(0, 0, 0), nU, nV, lit: lamplit(H), zone: Z.MEADOW }, from), [fu, fv] = BR.home.way(t.q.a), n = nU.map((v, i) => v * fu + nV[i] * fv), o = t.list[0], R = t.R, a = P(R.u0, 0, R.v0), b = P(R.u1, 0, R.v1); toys.push({ kind: 'tube', x: q.at[0], y: q.at[1], z: q.at[2], turn: Math.atan2(n[0], n[2]), ch: t.ch, seed: t.q.s % 1000 / 1000, dark: !R.cellar && !lamplit(H), room: [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[2], b[2])], glow: q.mesh, list: t.list.map(e => ({ x: (e.u - o.u) * -fv + (e.v - o.v) * fu, y: e.y - o.y, z: (e.u - o.u) * fu + (e.v - o.v) * fv, w: e.w, h: e.h, b: e.b })) }); }
  }

  // The stairs inside: of wood, the user's wish, unlike all others; with a slim white banister on the open side and round the opening above
  function flight(g, st, P, nU, nV, ceil) {
    const a = P(st.from, 0, st.v0), b = P(st.to, 0, st.v1), [h0, h1, v0, v1] = st.hole, keep = g.within; g.within = INDOORS; g.shade = 0.40;
    S.flight(g, { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), z0: Math.min(a[2], b[2]), z1: Math.max(a[2], b[2]), y0: FLOOR, y1: UP, dir: towards(nU.map(v => v * st.m)), solid: true, bed: FLOOR - 0.01, wood: OAK }, Z.MEADOW, []);
    { // Below the steps it is closed with upright boards, under a white string that follows them, over a skirting; at the high end a small door to whatever is kept there
      const m = st.m, front = nV.map(v => -v), rise = (UP - FLOOR) / Math.abs(st.to - st.from), y = u => FLOOR + (u - st.from) * m * rise, V = st.v0 - 0.014, W0 = st.v0 - 0.030, L = 0.25, foot = st.from + m * L / rise, plank = (h, u) => [100 + h, u + 20], T = BR.T;
      g.mat(T.WOOD, OAK.map(v => v * 1.04)); g.quad(P(foot, FLOOR, V), P(st.to, FLOOR, V), P(st.to, y(st.to) - L, V), P(foot, FLOOR, V), front, [plank(0, foot), plank(0, st.to), plank(y(st.to) - L, st.to), plank(0, foot)]); { const u = st.to + m * 0.014, n = nU.map(v => v * m); g.quad(P(u, FLOOR, st.v0 - 0.014), P(u, FLOOR, st.v1), P(u, ceil, st.v1), P(u, ceil, st.v0 - 0.014), n, [plank(0, st.v0), plank(0, st.v1), plank(ceil, st.v1), plank(ceil, st.v0)]); }
      g.mat(T.PAINT, WHITE); const band = (a, b, h0, h1) => g.quad(P(a, h0(a), W0), P(b, h0(b), W0), P(b, h1(b), W0), P(a, h1(a), W0), front, [[a, h0(a)], [b, h0(b)], [b, h1(b)], [a, h1(a)]]), low = u => Math.max(FLOOR, y(u) - L), top = u => y(u) + 0.012, cut = st.to - m * Math.max(0, (UP - ceil) / rise); band(st.from, foot, low, top); band(foot, cut, low, top); for (const [f, n] of [[low, [0, -1, 0]], [top, [0, 1, 0]]]) g.quad(P(foot, f(foot), W0), P(cut, f(cut), W0), P(cut, f(cut), st.v0), P(foot, f(foot), st.v0), n, [[0, 0], [1, 0], [1, 0.03], [0, 0.03]], [0.6, 0.6, 0.6, 0.6]); const c = st.to - m * 0.62, w = 0.29, skirt = (a, b) => band(a, b, () => FLOOR, u => Math.min(FLOOR + 0.10, Math.max(FLOOR, y(u) - L))); skirt(foot, foot + m * 0.10 / rise); skirt(foot + m * 0.10 / rise, c - m * (w + 0.055)); skirt(c + m * (w + 0.055), st.to);
      const o = P(c, 0, V), F = S.frame(o[0], o[2], front[0], front[2]), h = FLOOR + 1.32; g.mat(T.PAINT, WHITE); S.bar(g, F, -w - 0.055, -w, FLOOR, h + 0.055, 0, 0.022); S.bar(g, F, w, w + 0.055, FLOOR, h + 0.055, 0, 0.022); S.bar(g, F, -w, w, h, h + 0.055, 0, 0.022); g.quad(F.p(-w, FLOOR + 0.008, 0.010), F.p(w, FLOOR + 0.008, 0.010), F.p(w, h - 0.004, 0.010), F.p(-w, h - 0.004, 0.010), F.n, [[0, 0], [0.58, 0], [0.58, 1.3], [0, 1.3]], [0.86, 0.86, 0.86, 0.86]);
      g.fine = true; g.mat(T.PAINT, [0.10, 0.10, 0.10]); for (const [a, b, d, e] of [[-w, FLOOR, -w + 0.005, h], [w - 0.005, FLOOR, w, h], [-w, h - 0.005, w, h], [-w, FLOOR, w, FLOOR + 0.008]]) g.quad(F.p(a, b, 0.0112), F.p(d, b, 0.0112), F.p(d, e, 0.0112), F.p(a, e, 0.0112), F.n, [[0, 0], [1, 0], [1, 1], [0, 1]]); g.mat(T.PAINT, WHITE); for (const [a, b] of [[FLOOR + 0.12, FLOOR + 0.58], [FLOOR + 0.70, h - 0.12]]) S.trim(g, F, [[-w + 0.09, a], [w - 0.09, a], [w - 0.09, b], [-w + 0.09, b]], 0.022, 0.012, true); { const k = F.p(m * (F.ux * nU[0] + F.uz * nU[2] > 0 ? -1 : 1) * (w - 0.055), FLOOR + 0.74, 0.034); g.mat(T.METAL, [0.95, 0.78, 0.45]); g.sphere(k[0], k[1], k[2], 0.021, 10); } g.fine = false;
    }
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
    const bu = c > 0 ? -W * 0.34 : W * 0.34, bv = D * 0.46, by = -0.36, he = plan(H).hearth, pu = he.u, pv = he.v + he.s * DEEP / 2,
      // Does the pier under the fireplace stand between (u, v) and a light at (a, b)?
      behind = (u, v, a, b) => { let t0 = 0, t1 = 0.98; for (const [p, d, l, h] of [[u, a - u, pu - PIER, pu + PIER], [v, b - v, pv - 0.3, pv + 0.3]]) { if (Math.abs(d) < 1e-6) { if (p <= l || p >= h) return 1; continue; } const q = (l - p) / d, r = (h - p) / d; t0 = Math.max(t0, Math.min(q, r)); t1 = Math.min(t1, Math.max(q, r)); } return t1 - t0 > 0.02 ? 0.12 : 1; },
      close = d => 1 - 0.38 * Math.exp(-Math.max(d, 0) / 0.32), glow = (u, y, v, nu, ny, nv, part) => {
      let s = 0.035, other = 0; { const du = c - u, dy = -0.75 - y, dv = D + 0.4 - v, r2 = du * du + dy * dy + dv * dv + 0.4, q = Math.sqrt(r2); s += 3.0 * behind(u + nu * 0.03, v + nv * 0.03, c, D + 0.4) * Math.max(0, (nu * du + ny * dy + nv * dv) / q) * (0.10 + Math.max(0, dv / q)) / r2 * 0.75; other = s - 0.02; }
      { const du = bu - u, dy = by - y, dv = bv - v, r2 = du * du + dy * dy + dv * dv + 0.25, q = Math.sqrt(r2); s += 0.70 * behind(u + nu * 0.03, v + nv * 0.03, bu, bv) * (0.10 + 0.90 * Math.max(0, (nu * du + ny * dy + nv * dv) / q)) / r2; }
      if (part) return 1 - other / s; if (Math.abs(nu) < 0.5) s *= close(u - u0) * close(u1 - u); if (Math.abs(nv) < 0.5) s *= close(v - v0) * close(v1 - v); if (Math.abs(ny) < 0.5) s *= close(y - y0) * close(y1 - y); return Math.min(1, s);
    };
    const pane = (at, n, a0, a1, b0, b1, sh, step) => { const na = Math.max(1, Math.ceil((a1 - a0) / step - 0.01)), nb = Math.max(1, Math.ceil((b1 - b0) / step - 0.01)); for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) { const p = lerp(a0, a1, i / na), q = lerp(a0, a1, (i + 1) / na), u = lerp(b0, b1, j / nb), s = lerp(b0, b1, (j + 1) / nb); Q(at(p, u), at(q, u), at(q, s), at(p, s), n, [[p, u], [q, u], [q, s], [p, s]], [sh(p, u), sh(q, u), sh(q, s), sh(p, s)]); } };
    const u0 = B - W, u1 = W - B, v0 = B, v1 = D - B; g.mat(T.BLOCK, [0.74, 0.74, 0.73]);
    pane((a, y) => P(a, y, v0), nV, u0, u1, y0, y1, (a, y) => glow(a, y, v0, 0, 0, 1), 0.8); for (const [a, b] of [[u0, c - HATCH], [c + HATCH, u1]]) pane((q, y) => P(q, y, v1), neg(nV), a, b, y0, y1, (q, y) => glow(q, y, v1, 0, 0, -1), 0.8);
    pane((a, y) => P(u0, y, a), nU, v0, v1, y0, y1, (a, y) => glow(u0, y, a, 1, 0, 0), 0.8); pane((a, y) => P(u1, y, a), neg(nU), v0, v1, y0, y1, (a, y) => glow(u1, y, a, -1, 0, 0), 0.8);
    g.mat(T.STONE, [0.72, 0.72, 0.71]); for (const s of [-1, 1]) pane((a, y) => P(c + s * HATCH, y, a), nU.map(v => -v * s), v1, D, y0, y1, () => 0.34, 9); pane((a, b) => P(a, y1, b), [0, -1, 0], c - HATCH, c + HATCH, v1, D, () => 0.3, 9);
    pane((a, b) => P(a, y0, b), [0, 1, 0], u0, u1, v0, v1, (a, b) => glow(a, y0, b, 0, 1, 0), 0.6); pane((a, b) => P(a, y0, b), [0, 1, 0], c - HATCH, c + HATCH, v1, D, () => 0.42, 9);
    g.mat(T.WOOD, [0.52, 0.36, 0.23]); pane((b, a) => P(a, y1, b - 100), [0, -1, 0], v0 + 100, v1 + 100, u0, u1, (b, a) => glow(a, y1, b - 100, 0, -1, 0) * 0.8 + 0.02, 0.9);   // the boards of the floor above, and the beams that carry them
    g.mat(T.WOOD, [0.60, 0.42, 0.27]); for (let v = v0 + 0.5; v < v1 - 0.2; v += 0.9) for (const [n, at] of [[[0, -1, 0], (a, b) => P(a, y1 - 0.16, v + b)], [neg(nV), (a, b) => P(a, y1 - 0.08 + (b - 0.045) * 1.78, v)], [nV, (a, b) => P(a, y1 - 0.08 + (b - 0.045) * 1.78, v + 0.09)]]) pane(at, n, u0, u1, 0, 0.09, a => glow(a, y1 - 0.12, v, 0, -0.7, n[1] ? 0 : (n === nV ? 0.7 : -0.7)) + 0.03, 1.4);
    const all = (u, y, v) => { let m = 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) m = Math.max(m, glow(u + a * 0.06, y, v + b * 0.06, a, 0, b)); return Math.min(1, 0.04 + 0.85 * m); };   // the light on something small
    for (const k of [-1, 1]) { const p = P(k * W / 3, 0, D / 2); g.shade = all(k * W / 3, -1.2, D / 2); g.mat(T.PAINT, [0.42, 0.13, 0.09]); g.lathe(p[0], p[2], [[0.09, y0], [0.09, y0 + 0.02], [0.05, y0 + 0.03], [0.05, y1 - 0.18], [0.09, y1 - 0.17], [0.09, y1 - 0.15]], 14); } g.shade = 1;
    // What the fireplace above stands on: a pier of bricks with a little iron door for the ashes
    { g.mat(T.STONE, [0.60, 0.30, 0.22]); const far = 500; for (const k of [-1, 1]) { pane((a, y) => P(pu + a - far, y, pv + k * 0.3), nV.map(q => q * k), far - PIER, far + PIER, y0, y1, (a, y) => glow(pu + a - far, y, pv + k * 0.3, 0, 0, k), 0.5); pane((a, y) => P(pu + k * PIER, y, pv + a - far), nU.map(q => q * k), far - 0.3, far + 0.3, y0, y1, (a, y) => glow(pu + k * PIER, y, pv + a - far, k, 0, 0), 0.6); }
      const k = pv > bv ? -1 : 1, p = P(pu, 0, pv + k * 0.3), F = S.frame(p[0], p[2], nV[0] * k, nV[2] * k); g.shade = all(pu, y0 + 0.5, pv + k * 0.36); g.mat(T.METAL, [0.16, 0.16, 0.17]); S.bar(g, F, -0.13, 0.13, y0 + 0.36, y0 + 0.60, 0, 0.018); g.fine = true; S.bar(g, F, -0.10, 0.10, y0 + 0.39, y0 + 0.57, 0.018, 0.028); S.bar(g, F, 0.075, 0.09, y0 + 0.45, y0 + 0.51, 0.028, 0.055); g.fine = false; g.shade = 1; }
    // A water pipe under the beams, down along the wall
    { const v = v0 + 0.16, y = y1 - 0.25; g.mat(T.METAL, [0.52, 0.34, 0.24]); g.shade = 0.5 * all((u0 + u1) / 2, y, v) + 0.05; g.tube([P(u0, y, v), P(u1 - 0.34, y, v), P(u1 - 0.30, y - 0.04, v), P(u1 - 0.30, y0, v)], 0.017, 7); g.fine = true; for (const u of [u0 + 1.2, (u0 + u1) / 2, u1 - 1.2]) g.tube([P(u - 0.03, y, v), P(u + 0.03, y, v)], 0.025, 8); g.fine = false; g.shade = 1; }
    // shelves along one wall, with what somebody put by
    const sv = D * 0.2, su = u0 + 0.19, turn = H.d < 2 ? 0 : Math.PI / 2; g.mat(T.WOOD, [0.56, 0.40, 0.26]); for (const h of [0.35, 0.85, 1.35]) { const p = P(su, 0, sv + 1.1); g.shade = 0.55 * all(su + 0.2, y0 + h, sv + 1.1) + 0.02; g.box(p[0], y0 + h, p[2], 2.2, 0.035, 0.36, turn); } g.mat(T.PAINT, [0.50, 0.36, 0.24]); for (const e of [0.02, 1.1, 2.18]) { const p = P(u0 + 0.35, 0, sv + e); g.shade = all(u0 + 0.4, y0 + 0.9, sv + e); g.box(p[0], y0, p[2], 0.05, 1.62, 0.05); }
    g.fine = true; for (const h of [0.385, 0.885, 1.385]) for (let e = 0.2; e < 2.05; e += 0.17) if (r.chance(0.42)) { const u = u0 + 0.12 + r.f() * 0.12, p = P(u, 0, sv + e), a = 0.045 + r.f() * 0.015, b = 0.12 + r.f() * 0.07; g.shade = 0.75 * all(u + 0.1, y0 + h + 0.08, sv + e); g.mat(T.PAINT, r.pick([[0.46, 0.06, 0.03], [0.62, 0.32, 0.06], [0.16, 0.22, 0.06], [0.50, 0.46, 0.36]])); g.lathe(p[0], p[2], [[a, y0 + h], [a * 1.02, y0 + h + b * 0.5], [a, y0 + h + b], [a * 0.8, y0 + h + b + 0.012]], 10, { smooth: true }); g.mat(T.METAL, [0.55, 0.52, 0.46]); g.lathe(p[0], p[2], [[a * 0.86, y0 + h + b + 0.010], [a * 0.86, y0 + h + b + 0.032], [0, y0 + h + b + 0.034]], 10); } g.fine = false; g.shade = 1;
    { const p = P(bu, 0, bv); g.mat(T.PAINT, [0.10, 0.09, 0.08]); g.tube([[p[0], y1, p[2]], [p[0], by + 0.10, p[2]]], 0.007, 5); g.lathe(p[0], p[2], [[0.022, by + 0.04], [0.026, by + 0.10], [0.012, by + 0.11]], 8); g.within = 0; g.mat(T.PAINT, [1.2, 0.84, 0.44], 6.5); g.sphere(p[0], by, p[2], 0.042, 12); }
    g.within = keep; const write = (id, u, v, n, y, w, h) => { const p = P(u, 0, v), F = S.frame(p[0], p[2], n[0], n[2]); mark(m, id, F.p(-w / 2, y0 + y, 0.006), F.v(w, 0, 0), [0, h, 0], F.n, [0.05, 0.05, 0.05], 0); };   // left to right for whoever faces the wall
    if (r.chance(0.6)) write('tally', r.range(u0 + 1.4, u1 - 1.4), v0, nV, 1.05, 0.62, 0.62); if (r.chance(0.4)) { const id = r.pick(['stay', 'they', 'asmHalt', 'asmKey', 'wakeA']), k = id.startsWith('asm') ? 0.25 : 0.5; write(id, u1, r.range(v0 + 1.4, v1 - 1.4), neg(nU), 0.95, 1.3, 1.3 * k); }
    return Object.assign((u, y, v, nu, ny, nv) => Math.min(1, 0.03 + 0.92 * glow(u, y, v, nu, ny, nv)), { own: (...p) => glow(...p, true) });
  }

  // What stands behind a house. a: along the house, b: away from it, y: above the lawn
  function frontThings(g, m, M, H, ox, oz, blot, cast) {
    const { beds, bins } = frontage(M, H), f = frontOf(H, ox, oz), P = (u, y, v) => f.p(u, y, -v), q = n => hash01(n, Math.floor(H.rnd * 1e6), 771), HUES = [[0.95, 0.10, 0.12], [1.05, 0.78, 0.08], [0.96, 0.94, 0.90], [0.72, 0.16, 0.62], [1.0, 0.42, 0.10], [0.95, 0.42, 0.58], [0.30, 0.26, 0.85]], hue = [Math.floor(q(3) * 7), Math.floor(q(4) * 7)];
    beds.forEach(([a, b], k) => {
      const id = Math.floor(H.rnd * 1e6) * 3 + k, R = n => hash01(n, id, 772), block = (u0, u1, v0, v1, y0, y1, skip) => { const p = P(u0, y0, v0), e = P(u1, y1, v1); g.block(Math.min(p[0], e[0]), y0, Math.min(p[2], e[2]), Math.max(p[0], e[0]), y1, Math.max(p[2], e[2]), skip || 'b'); }, e = 0.035;
      g.mat(T.WOOD, [0.62, 0.47, 0.33]); block(a, b, -BED, -BED + e, -0.1, 0.25); block(a, a + e, -BED + e, -0.03, -0.1, 0.25); block(b - e, b, -BED + e, -0.03, -0.1, 0.25); g.mat(T.STUCCO, [0.115, 0.080, 0.055]); { const A = P(a, 0.205, -0.03), B = P(b, 0.205, -BED); g.flat(Math.min(A[0], B[0]), Math.min(A[2], B[2]), Math.max(A[0], B[0]), Math.max(A[2], B[2]), 0.205, 1); }
      // the plants: a low, uneven cushion of leaves, over it the flowers, each a star of two squares
      const nx = Math.max(6, Math.round((b - a) / 0.11)), nz = 5, u0 = a + 0.06, u1 = b - 0.06, v0 = -BED + 0.07, v1 = -0.06, top = (i, j) => { const x = i / nx * 2 - 1, z = j / nz * 2 - 1; return 0.20 + (0.13 + 0.09 * R(i * 7 + j * 3 + 500)) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x), 6)), 0.5) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(z), 4)), 0.5); }, at = (i, j) => P(lerp(u0, u1, i / nx) + (i && i < nx ? 0.03 * (R(i * 11 + j) - 0.5) : 0), top(i, j), lerp(v0, v1, j / nz));
      g.mat(T.LEAF, [0.62, 0.84, 0.50]); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const p = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], n = f.v((i + 0.5) / nx > 0.94 ? 0.6 : (i + 0.5) / nx < 0.06 ? -0.6 : 0, 0.85, j < 1 ? 0.6 : j > 3 ? -0.5 : 0), sh = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([x, z]) => 0.45 + 0.55 * smooth(0.20, 0.36, top(x, z))); g.quad(...p, n, [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([x, z]) => [x * 0.14, z * 0.14]), sh); }
      let c = 1000; const spot = () => { const u = lerp(u0 + 0.05, u1 - 0.05, R(++c)), v = lerp(v0 + 0.04, v1 - 0.05, R(++c)); return [u, top(Math.round((u - u0) / (u1 - u0) * nx), Math.round((v - v0) / (v1 - v0) * nz)), v]; };
      for (let i = Math.round((b - a) * 24); i > 0; i--) { const [u, y, v] = spot(), r = 0.026 + 0.016 * R(++c), t = R(++c) * 1.57, col = HUES[hue[R(++c) < 0.62 ? 0 : 1]], lx = 0.5 * (R(++c) - 0.5), lz = 0.35 + 0.5 * R(++c), l = Math.hypot(lx, 1, lz), n = f.v(lx / l, 1 / l, lz / l), h = y + 0.035 + 0.06 * R(++c), k_ = 0.85 + 0.3 * R(++c); g.mat(T.PAINT, col.map(e => e * k_)); for (const w of [t, t + 0.785]) { const C = Math.cos(w) * r * 1.35, D = Math.sin(w) * r * 1.35, z = (x, o) => P(u + x, h - (lx * x + lz * o) / 1, v - o); g.quad(z(C, D), z(-D, C), z(-C, -D), z(D, -C), n, [[0, 0], [0.05, 0], [0.05, 0.05], [0, 0.05]]); } g.fine = true; g.mat(T.PAINT, [0.95, 0.72, 0.12]); { const s_ = r * 0.36, z = (x, o) => P(u + x, h + 0.002 - (lx * x + lz * o), v - o); g.quad(z(s_, 0), z(0, s_), z(-s_, 0), z(0, -s_), n, [[0, 0], [0.01, 0], [0.01, 0.01], [0, 0.01]]); } g.fine = false; }
      g.fine = true; g.mat(T.LEAF, [1, 1, 1]); const T1 = f.v(1, 0, 0), T2 = f.v(0, 0, 1); for (let i = Math.round((b - a) * 60); i > 0; i--) { const [u, y, v] = spot(); const j = c += 9; leaf(g, n => R(j + n), P(u, y - 0.01, v), [0, 1, 0], T1, T2, 0.95); } g.fine = false;
    });
    bins.forEach(([u, v, s], k) => {                       // two wheels, a lid, and the number of the house
      const col = (k ? [[0.05, 0.16, 0.42], [0.42, 0.24, 0.10]] : [[0.045, 0.20, 0.085], [0.115, 0.12, 0.125]])[Math.floor(q(5 + k) * 2)], c = P(u, 0, v), n = f.v(s, 0, 0), F = S.frame(c[0], c[2], n[0], n[2]), H1 = 0.90, ring = [[0.205, 0.215, 0.05], [0.255, 0.275, H1]], pt = (r, i) => F.p([-1, 1, 1, -1][i] * r[0], r[2], [1, 1, -1, -1][i] * r[1]); blot(c[0], c[2], 0.46); cast(c[0] + ox, c[2] + oz, [[0, 0.24], [0.98, 0.27]]);
      g.mat(T.PLUSH, col, 0, 4); [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]].forEach((w, i) => { const j = (i + 1) % 4; g.quad(pt(ring[0], i), pt(ring[0], j), pt(ring[1], j), pt(ring[1], i), F.v(w[0], -0.05, w[2]), [[0, 0], [0.5, 0], [0.5, 0.9], [0, 0.9]], [0.62, 0.62, 1, 1]); });
      S.bar(g, F, -0.275, 0.275, H1 - 0.05, H1, -0.29, 0.295); { const A = [[-0.285, 0.31], [0.285, 0.31], [0.285, -0.30], [-0.285, -0.30]], B = [[-0.20, 0.20], [0.20, 0.20], [0.20, -0.20], [-0.20, -0.20]]; [[0, 1], [1, 0], [0, -1], [-1, 0]].forEach((w, i) => { const j = (i + 1) % 4, p = (e, y) => F.p(e[0], y, e[1]); g.quad(p(A[i], H1 + 0.002), p(A[j], H1 + 0.002), p(A[j], H1 + 0.028), p(A[i], H1 + 0.028), F.v(w[0], 0, w[1]), [[0, 0], [0.5, 0], [0.5, 0.03], [0, 0.03]]); g.quad(p(A[i], H1 + 0.028), p(A[j], H1 + 0.028), p(B[j], H1 + 0.072), p(B[i], H1 + 0.072), F.v(w[0] * 0.4, 0.9, w[1] * 0.4), [[0, 0], [0.5, 0], [0.4, 0.1], [0.1, 0.1]]); }); const p = e => F.p(e[0], H1 + 0.072, e[1]); g.quad(p(B[0]), p(B[1]), p(B[2]), p(B[3]), [0, 1, 0], [[0, 0], [0.4, 0], [0.4, 0.4], [0, 0.4]]); }
      g.tube([F.p(-0.20, H1 + 0.01, -0.335), F.p(0.20, H1 + 0.01, -0.335)], 0.016, 7); g.mat(T.PLUSH, [0.05, 0.05, 0.052]); for (const k_ of [-1, 1]) { const w = F.p(k_ * 0.225, 0.10, -0.235), d = F.v(k_, 0, 0); g.spin(w, d, [[-0.02, 0], [-0.02, 0.10], [0.035, 0.10], [0.035, 0]], 16); }
      if (M.letters.length) { g.fine = true; g.mat(T.PAINT, [0.92, 0.92, 0.88]); const o = 0.262, G = S.frame(F.p(0, 0, o)[0], F.p(0, 0, o)[2], F.nx, F.nz); S.digit(g, M.letters[0].no, G, 0, 0.52, 0.19); g.fine = false; }
    });
  }

  // The two chairs of a garden table: where, which way they face, and whether this one has fallen over
  const seats = p => { const t = p.seed * 97 % 6.2832, u = t + 2.2 + p.seed * 31 % 1.2; return [[Math.sin(t) * 0.72, Math.cos(t) * 0.72, t, false], [Math.sin(u) * 1.12, Math.cos(u) * 1.12, u + 0.5, p.seed * 53 % 1 < 0.6]]; };
  function yardThing(g, m, M, p, ox, oz, toys) {
    const r = new Rng(Math.floor(p.seed * 1e9)), P = (a, y, b) => [p.x - ox + (p.v ? b : a), p.y + y, p.z - oz + (p.v ? a : b)], N = (a, y, b) => (p.v ? [b, y, a] : [a, y, b]), rust = [0.40, 0.26, 0.19], post = [0.60, 0.61, 0.60]; g.fine = false;
    if (p.kind === 'line') {
      const w = 2.3, top = 1.92, sag = a => top + 0.03 - 0.09 * (1 - a * a / (w * w)); g.mat(T.PAINT, post); for (const k of [-1, 1]) { g.tube([P(k * w, -0.4, 0), P(k * w, top, 0)], 0.032, 8); g.tube([P(k * w, top, -0.55), P(k * w, top, 0.55)], 0.024, 7); }
      g.fine = true; g.mat(T.PAINT, [0.50, 0.50, 0.49]); for (const b of [-0.5, 0, 0.5]) { const path = []; for (let i = 0; i <= 10; i++) { const a = -w + 2 * w * i / 10; path.push(P(a, sag(a), b)); } g.tube(path, 0.0045, 4); } g.mat(T.PAINT, [0.66, 0.48, 0.30]); for (let i = 0; i < 6; i++) { const a = r.range(-1.9, 1.9), c = P(a, sag(a) - 0.05, r.pick([-0.5, 0.5])); g.box(c[0], c[1], c[2], 0.013, 0.07, 0.013); } g.fine = false;
      if (r.chance(0.45)) {                                // one sheet, forgotten, in still folds
        const c = r.range(-0.8, 0.8), hw = 0.82, H = 1.22, nx = 22, ny = 6, f = r.range(5, 7), q = r.f() * 6, at = (i, j) => { const u = i / nx * 2 - 1, t = j / ny, a = c + u * hw * (1 - 0.05 * t), k = 0.018 + 0.055 * t; return [a, sag(a) - t * H * (1 + 0.012 * Math.sin(u * 9 + q)), k * Math.sin(u * f + q) + 0.4 * k * Math.sin(u * f * 2.3 + q * 2 + t)]; };
        g.mat(T.PAINT, [1.10, 1.07, 1.01]); for (const s of [-1, 1]) { let last = -1; for (let j = 0; j <= ny; j++) { const row = g.v; for (let i = 0; i <= nx; i++) { const A = at(Math.max(0, i - 1), j), B = at(Math.min(nx, i + 1), j), e = at(i, j), da = B[0] - A[0], db = B[2] - A[2], l = Math.hypot(da, db, 0.25 * da) || 1, n = N(-db / l * s, 0.25 * da / l, da / l * s), c = P(e[0], e[1], e[2]); g.vert(c[0], c[1], c[2], n[0], n[1], n[2], i * 0.08, j * 0.2, s * N(0, 0, 1)[2] * BR.SUN[2] + s * N(0, 0, 1)[0] * BR.SUN[0] > 0 ? 1 : 0.72); } if (last >= 0) g.weave(last, row, nx); last = row; } }
        g.fine = true; g.mat(T.PAINT, [0.66, 0.48, 0.30]); for (const u of [-0.92, 0, 0.92]) { const a = c + u * hw, e = P(a, sag(a) - 0.035, 0); g.box(e[0], e[1], e[2], 0.014, 0.07, 0.030); } g.fine = false;
      }
    } else if (p.kind === 'pool') {                        // a paddling pool: three rings of air, full to a hand's breadth under the rim. Its water is drawn with the panes of the windows (paddle() in shaders.js), the ball in it is a toy of its own
      const c = P(0, 0, 0), dye = [[[0.06, 0.36, 0.95], [1.02, 1.02, 1.0]], [[0.98, 0.80, 0.06], [0.05, 0.62, 0.86]], [[0.95, 0.20, 0.42], [1.02, 1.02, 1.0]]][Math.floor(p.seed * 61 % 1 * 3)], n = 40, ring = (R, y, q) => { const path = []; for (let i = -1; i <= n + 1; i++) { const a = i / n * 6.283185307; path.push([c[0] + Math.cos(a) * R, c[1] + y, c[2] + Math.sin(a) * R]); } g.tube(path, q, 14); };
      for (let i = 0; i < 3; i++) { g.mat(T.PLUSH, dye[i & 1], 0, 4); ring(0.90 - 0.012 * i, 0.085 + i * 0.140, 0.092); }
      m.fine = true; m.mat(0, dye[0], 0, 12); const y = c[1] + FULL, sun = (x, z) => 1 - shadow(M, p.x + x, y + 0.25, p.z + z), v = m.vert(c[0], y, c[2], 0, 1, 0, 0, 0, sun(0, 0)); for (let i = 0; i <= n; i++) { const a = i / n * 6.283185307, x = Math.cos(a) * 0.84, z = Math.sin(a) * 0.84; m.vert(c[0] + x, y, c[2] + z, 0, 1, 0, x, z, sun(x, z)); } for (let i = 1; i <= n; i++) m.tri(v, v + i + 1, v + i); m.fine = false;
      g.fine = true; g.mat(T.PLUSH, dye[0], 0, 4); { const a = r.f() * 6.28, q = [Math.cos(a), Math.sin(a)]; g.tube([[c[0] + q[0] * 0.95, c[1] + 0.40, c[2] + q[1] * 0.95], [c[0] + q[0] * 1.02, c[1] + 0.43, c[2] + q[1] * 1.02]], 0.014, 7); } g.fine = false;   // the valve
    } else if (p.kind === 'table') {                       // white plastic, the kind that stands behind every house
      const PLASTIC = [1.0, 1.0, 0.97], c = P(0, 0, 0); g.mat(T.PLUSH, PLASTIC, 0, 4); g.lathe(c[0], c[2], [[0.47, c[1] + 0.655], [0.50, c[1] + 0.66], [0.505, c[1] + 0.69], [0.49, c[1] + 0.705], [0.45, c[1] + 0.697], [0.022, c[1] + 0.697]], 30, { smooth: false }); g.lathe(c[0], c[2], [[0.022, c[1] + 0.66], [0.47, c[1] + 0.655]], 30);
      for (let i = 0; i < 4; i++) { const a = (i + 0.5) / 4 * 6.2832 + p.seed * 9; g.tube([P(Math.cos(a) * 0.30, 0.67, Math.sin(a) * 0.30), P(Math.cos(a) * 0.40, -0.08, Math.sin(a) * 0.40)], 0.023, 8); } g.mat(T.PAINT, [0.05, 0.05, 0.05]); g.lathe(c[0], c[2], [[0.022, c[1] + 0.698], [0, c[1] + 0.698]], 10);
      g.mat(T.PLUSH, PLASTIC, 0, 4); for (const [a, b, turn, down] of seats(p)) {
        const C = Math.cos(turn), Q = Math.sin(turn), L = (u, y, w) => (down ? [u, 0.335 - w, y - 0.42] : [u, y, w]), D = (u, y, w) => { const e = down ? [u, -w, y] : [u, y, w]; return N(e[0] * C + e[2] * Q, e[1], -e[0] * Q + e[2] * C); }, at = (u, y, w) => { const e = L(u, y, w); return P(a + e[0] * C + e[2] * Q, e[1], b - e[0] * Q + e[2] * C); };   // u to the side, w to the back, away from the table; a fallen one lies on its back
        const bar = (u0, y0, w0, u1, y1, w1, lean = 0) => { const E = (u, y, w) => at(u, y, w + lean * (y - 0.42)), X = [u0, u1], Y = [y0, y1], W = [w0, w1]; for (const k of [0, 1]) { const z = k ? 1 : -1; g.quad(E(X[k], y0, w0), E(X[k], y0, w1), E(X[k], y1, w1), E(X[k], y1, w0), D(z, 0, 0), [[w0, y0], [w1, y0], [w1, y1], [w0, y1]]); g.quad(E(u0, Y[k], w0), E(u1, Y[k], w0), E(u1, Y[k], w1), E(u0, Y[k], w1), D(0, z, 0), [[u0, w0], [u1, w0], [u1, w1], [u0, w1]]); g.quad(E(u0, y0, W[k]), E(u1, y0, W[k]), E(u1, y1, W[k]), E(u0, y1, W[k]), D(0, 0, z), [[u0, y0], [u1, y0], [u1, y1], [u0, y1]]); } };
        bar(-0.22, 0.395, -0.22, 0.22, 0.425, 0.21); bar(-0.22, 0.36, -0.225, 0.22, 0.425, -0.20); bar(-0.22, 0.78, 0.195, 0.22, 0.87, 0.225, 0.22); for (let i = 0; i < 5; i++) { const u = -0.22 + i * 0.10; bar(u, 0.42, 0.195, u + 0.04, 0.78, 0.22, 0.22); }
        for (const k of [-1, 1]) { const u = k * 0.245; bar(u - 0.03, 0.625, -0.24, u + 0.03, 0.65, 0.255); bar(u - 0.022, down ? 0 : -0.06, -0.235, u + 0.022, 0.625, -0.19); bar(u - 0.022, down ? 0 : -0.06, 0.20, u + 0.022, 0.43, 0.245); }
      }
    } else if (p.kind === 'grill') {                       // a kettle on three legs, its lid on
      const c = P(0, 0, 0), t = p.seed * 77 % 6.28, E = p.seed * 19 % 1 < 0.5 ? [0.045, 0.045, 0.05] : [0.55, 0.05, 0.04], leg = (k, q, y) => [c[0] + Math.cos(t + k * 2.0944) * q, c[1] + y, c[2] + Math.sin(t + k * 2.0944) * q];
      g.mat(T.PLUSH, E, 0, 4); g.lathe(c[0], c[2], [[0, c[1] + 0.455], [0.10, c[1] + 0.465], [0.19, c[1] + 0.515], [0.25, c[1] + 0.60], [0.272, c[1] + 0.70], [0.272, c[1] + 0.712]], 28, { smooth: true }); g.lathe(c[0], c[2], [[0.262, c[1] + 0.706], [0.284, c[1] + 0.708], [0.284, c[1] + 0.722], [0.272, c[1] + 0.79], [0.225, c[1] + 0.88], [0.135, c[1] + 0.945], [0, c[1] + 0.965]], 28, { smooth: true });
      g.mat(T.PAINT, [0.62, 0.63, 0.64]); for (let k = 0; k < 3; k++) g.tube([leg(k, 0.17, 0.52), leg(k, 0.31, k ? 0.07 : -0.05)], 0.012, 7); g.fine = true; const ring = []; for (let i = 0; i <= 18; i++) { const a = i / 18 * 6.283185307; ring.push([c[0] + Math.cos(a) * 0.255, c[1] + 0.25, c[2] + Math.sin(a) * 0.255]); } g.tube(ring, 0.006, 5); g.lathe(c[0], c[2], [[0.045, c[1] + 0.958], [0.045, c[1] + 0.966], [0, c[1] + 0.967]], 12);
      g.mat(T.WOOD, OAK); { const a = t + 0.5, q = [Math.cos(a) * 0.07, Math.sin(a) * 0.07]; g.tube([[c[0] - q[0], c[1] + 0.95, c[2] - q[1]], [c[0] - q[0], c[1] + 1.005, c[2] - q[1]], [c[0] + q[0], c[1] + 1.005, c[2] + q[1]], [c[0] + q[0], c[1] + 0.95, c[2] + q[1]]], 0.012, 7); }
      g.mat(T.PAINT, [0.07, 0.07, 0.07]); for (const k of [1, 2]) { const w = leg(k, 0.315, 0.07), d = [Math.cos(t + 3.1416), 0, Math.sin(t + 3.1416)], e = [-d[2], 0, d[0]]; g.spin([w[0] - e[0] * 0.016, w[1], w[2] - e[2] * 0.016], e, [[0, 0], [0, 0.075], [0.032, 0.075], [0.032, 0]], 18); } g.fine = false;
    } else if (p.kind === 'kennel') {                      // whoever lived in it has gone too
      const f = p.seed * 43 % 1 < 0.5 ? 1 : -1, hw = 0.38, hd = 0.48, h = 0.60, top = 0.92, Z_ = f * hd, q4 = (A, B, C, D, n, w, y0, y1, sh) => g.quad(A, B, C, D, n, [[0, y0], [w, y0], [w, y1], [0, y1]], sh); g.mat(T.CLAP, WHITE);
      for (const k of [-1, 1]) { q4(P(k * hw, -0.1, -hd), P(k * hw, -0.1, hd), P(k * hw, h, hd), P(k * hw, h, -hd), N(k, 0, 0), 2 * hd, -0.1, h, [0.6, 0.6, 1, 1]); q4(P(-hw, -0.1, k * hd), P(hw, -0.1, k * hd), P(hw, h, k * hd), P(-hw, h, k * hd), N(0, 0, k), 2 * hw, -0.1, h, [0.6, 0.6, 1, 1]); g.quad(P(-hw, h, k * hd), P(0, h, k * hd), P(hw, h, k * hd), P(0, top, k * hd), N(0, 0, k), [[0, h], [hw, h], [2 * hw, h], [hw, top]]); }
      const rise = (top - h) / hw, l = Math.hypot(1, rise), e = hw + 0.08, y = a => top - Math.abs(a) * rise, z = hd + 0.09, col = p.c.map(v => v * 0.7 + 0.06); for (const k of [-1, 1]) { const up = N(k * rise / l, 1 / l, 0); g.mat(T.SHINGLE, col); g.quad(P(k * e, y(e) + 0.03, -z), P(k * e, y(e) + 0.03, z), P(0, top + 0.03, z), P(0, top + 0.03, -z), up, [[0, 0], [2 * z, 0], [2 * z, e * l], [0, e * l]]); g.mat(T.PAINT, WHITE); g.quad(P(k * e, y(e), -z), P(k * e, y(e), z), P(0, top, z), P(0, top, -z), up.map(v => -v), [[0, 0], [1, 0], [1, 1], [0, 1]], [0.5, 0.5, 0.3, 0.3]); for (const m of [-1, 1]) g.quad(P(k * e, y(e), m * z), P(0, top, m * z), P(0, top + 0.03, m * z), P(k * e, y(e) + 0.03, m * z), N(0, 0, m), [[0, 0], [1, 0], [1, 0.03], [0, 0.03]]); g.quad(P(k * e, y(e), -z), P(k * e, y(e), z), P(k * e, y(e) + 0.03, z), P(k * e, y(e) + 0.03, -z), N(k, 0, 0), [[0, 0], [1, 0], [1, 0.03], [0, 0.03]]); }
      const w = 0.165, base = 0.10, side = 0.32, arch = [[-w, base], [-w, side]]; for (let i = 1; i < 12; i++) { const a = Math.PI * (1 - i / 12); arch.push([Math.cos(a) * w, side + Math.sin(a) * w]); } arch.push([w, side], [w, base]); const o = Z_ + f * 0.006; g.mat(T.PAINT, [0.030, 0.028, 0.026]); for (let i = 0; i + 1 < arch.length; i++) { const A = arch[i], B = arch[i + 1]; g.quad(P(0, base, o), P(0, base, o), P(B[0], B[1], o), P(A[0], A[1], o), N(0, 0, f), [[0, 0], [0, 0], [1, 1], [0, 1]]); }
      g.mat(T.PAINT, p.c); g.tube(arch.map(([a, b]) => P(a, b, o + f * 0.006)), 0.014, 6); g.fine = true; const b = P(0.42, 0, Z_ + f * 0.35); g.mat(T.PLUSH, [0.75, 0.10, 0.08], 0, 4); g.lathe(b[0], b[2], [[0.135, b[1] - 0.02], [0.115, b[1] + 0.20], [0.100, b[1] + 0.205], [0.095, b[1] + 0.19], [0, b[1] + 0.19]], 18); g.fine = false;   // and its bowl
    } else if (p.kind === 'bath') {
      const c = P(0, 0, 0); S.stone(g, Z.MEADOW, 1.1); g.lathe(c[0], c[2], [[0.24, c[1] - 0.2], [0.24, c[1] + 0.06], [0.17, c[1] + 0.10], [0.085, c[1] + 0.18], [0.07, c[1] + 0.42], [0.10, c[1] + 0.58], [0.20, c[1] + 0.66], [0.33, c[1] + 0.72], [0.35, c[1] + 0.78], [0.31, c[1] + 0.78], [0.20, c[1] + 0.725], [0, c[1] + 0.715]], 26, { smooth: false });
      g.mat(T.METAL, [0.30, 0.40, 0.42]); const y = c[1] + 0.752, v = g.vert(c[0], y, c[2], 0, 1, 0, 0, 0); for (let i = 0; i <= 26; i++) { const a = i / 26 * 6.283185307; g.vert(c[0] + Math.cos(a) * 0.262, y, c[2] + Math.sin(a) * 0.262, 0, 1, 0, Math.cos(a), Math.sin(a)); } for (let i = 1; i <= 26; i++) g.tri(v, v + i + 1, v + i);
    } else {
      const w = 1.5, top = 2.05, col = p.c.map(v => v * 0.75 + 0.05); g.mat(T.PLUSH, col, 0, 4); g.tube([P(-w - 0.06, top, 0), P(w + 0.06, top, 0)], 0.036, 9); for (const k of [-1, 1]) for (const e of [-1, 1]) g.tube([P(k * w, top, 0), P(k * w * 1.04, -0.35, e * 0.75)], 0.030, 8);
      for (const [a, swing] of [[-0.62, r.range(-0.03, 0.03)], [0.62, r.range(0.10, 0.22)]]) { const c = P(a, top, 0); toys.push({ kind: 'swing', look: 'plank', x: c[0], y: c[1], z: c[2], turn: p.v ? -Math.PI / 2 : 0, len: 1.56, tilt: p.v ? -swing : swing, nudge: 0 }); }   // one of the seats is not hanging quite straight: let go when somebody comes near (swings.js)
    }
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
  function leaf(g, R, c, n, T1, T2, shade, tint = [0.86, 1.0, 0.72]) {
    const e = R(1) * 6.283185307, ce = Math.cos(e), se = Math.sin(e), out = 0.45 + 0.4 * R(2), len = 0.10 + 0.07 * R(3), half = 0.028 + 0.016 * R(4), u = R(5) * 9, v = R(6) * 9;
    const side = [0, 1, 2].map(k => T1[k] * ce + T2[k] * se), along = [0, 1, 2].map(k => (T2[k] * ce - T1[k] * se) * (1 - out * 0.4) + n[k] * out), at = (k, s) => [0, 1, 2].map(m => c[m] + along[m] * len * k + side[m] * half * s);
    g.tint = tint.map(m => m * (0.95 + 0.5 * R(7))); g.quad(at(0, 0), at(0.45, 1), at(1, 0), at(0.45, -1), n, [[u, v], [u + 0.01, v], [u + 0.01, v + 0.01], [u, v + 0.01]], [shade, shade, shade, shade]);
  }

  // Ivy that has climbed a wall from the lawn at its corner. f: a frame at that corner, d: which way along it the wall runs (1 or -1), wide and high: how far
  // it has come, plinth: how far the foot of the wall stands out (up to 0.54 m), cap(e): no higher than that e metres from the corner. From afar a ragged sheet of leaves, from close by single ones and loose shoots
  function ivy(g, f, d, wide, high, id, plinth, cap = () => 4.6) {
    const R = (i, k) => hash01(i, id, 700 + k), wob = (q, k) => { const i = Math.floor(q), t = q - i; return lerp(R(i + 50, k), R(i + 51, k), t * t * (3 - 2 * t)) - 0.5; }, calm = e => smooth(0, 0.45, e);
    const top = e => Math.min(cap(e), Math.max(0.12, high * (1 - 0.92 * smooth(0.1, 1.05, e / wide) + calm(e) * smooth(wide + 0.1, wide * 0.6, e) * (1.05 * wob(e * 2.1, 1) + 0.42 * wob(e * 5.3, 2)) + 0.10 * calm(e) * wob(e * 11, 8)))), off = (e, y) => 0.055 + plinth * smooth(0.66, 0.50, y) + 0.06 * calm(e) * wob(e * 2.6 + y * 1.9, 3), lit = y => 0.50 + 0.42 * smooth(0, 1.1, y);
    // The sheet. Round the corner it reaches as far as it stands out, so that the sheets of two sides meet there
    const cols = Math.max(4, Math.round(wide / 0.17)), up = Math.ceil((high + 0.4) / 0.6), edge = i => { const e = wide * i / cols, t = top(e), y1 = Math.min(0.50, t), y2 = Math.min(0.66, t), Y = [-0.15, y1, y2]; for (let k = 1; k <= up; k++) Y.push(lerp(y2, t, k / up)); return Y.map(y => { const o = off(e, y), q = i ? e : -o; return { p: f.p(q * d, y, o), uv: [q * 1.3, y * 1.3], y }; }); };
    g.mat(T.LEAF, [0.50, 0.74, 0.50]); let last = edge(0); for (let i = 1; i <= cols; i++) { const now = edge(i); for (let k = 0; k + 1 < now.length; k++) { const q = [last[k], now[k], now[k + 1], last[k + 1]]; if (now[k + 1].y - now[k].y + last[k + 1].y - last[k].y > 0.004) g.quad(...q.map(v => v.p), f.n, q.map(v => v.uv), q.map(v => lit(v.y))); } last = now; }
    // A leaf hangs from its stalk, its tip outwards: two halves, broad at the stalk, folded a little along the middle
    g.mat(T.PAINT, W1); const one = (i, e, y) => { const r = k => R(i, 10 + k), turn = 2.1 * (r(1) - 0.5), len = 0.075 + 0.065 * r(2), half = len * (0.46 + 0.12 * r(3)), out = 0.20 + 0.42 * r(4), c = off(Math.max(e, 0), y) + 0.004, A = [Math.sin(turn), -Math.cos(turn)], B = [A[1], -A[0]], P = (k, s, o) => f.p((e + A[0] * len * k + B[0] * half * s) * d, y + A[1] * len * k + B[1] * half * s, c + len * (k * out + (o || 0))), w = lit(y), t = 0.72 + 0.62 * r(5) + 0.35 * r(6) * r(6);
      g.tint = [0.050 * (0.8 + 0.7 * r(7)) * t, 0.165 * t, 0.020 * t]; for (const h of [1, -1]) g.quad(P(0, 0), P(0.06, 0.78 * h, 0.05), P(0.50, 0.86 * h, 0.06), P(1, 0), f.v(B[0] * d * h * 0.38, B[1] * h * 0.38 + 0.25, 0.9), [[0, 0], [0.05, 0], [0.05, 0.1], [0, 0.1]], [w * 0.8, w, w, w]); };
    g.fine = true; let c = 0; for (let i = 0; i < cols; i++) { const a = wide * i / cols, b = wide * (i + 1) / cols, ta = top(a), tb = top(b), t = Math.min(ta, tb); for (let k = Math.round((b - a) * t * 74); k > 0; k--) { c++; one(c, lerp(a, b, R(c, 4)) - 0.03, 0.02 + (t - 0.02) * R(c, 5)); } for (let k = 4 + Math.round(Math.abs(ta - tb) * 34); k > 0; k--) { c++; const m = R(c, 4); one(c, lerp(a, b, m) + 0.05 * (R(c, 6) - 0.4), lerp(ta, tb, m) + 0.11 * (R(c, 5) - 0.35)); } }
    const turn = Math.min(high, cap(0)); for (let k = Math.round(turn * 14); k > 0; k--) { c++; one(c, -0.05 + 0.08 * R(c, 4), turn * R(c, 5)); }   // round the corner
    for (let q = 0; q < 6; q++) { let e = wide * (0.06 + 0.88 * R(q, 6)), y = top(e) - 0.05, way = 0.6 * (R(q, 7) - 0.4); for (let k = Math.round(6 + 16 * R(q, 8)); k > 0; k--) { c++; way = clamp(way + 0.9 * (R(c, 9) - 0.5), -1.1, 1.1); e += Math.sin(way) * 0.062; y += Math.cos(way) * 0.062; if (e < 0.03 || e > wide + 0.25 || y > cap(e) + 0.4 || y > cap(e + 0.12)) break; one(c, e + 0.03 * (k & 1 ? 1 : -1), y); } }
    g.fine = false;
  }

  // On some houses too, at a corner that stands in the lawn: along the side wall, past the windows and under them, and a little way round the corner
  function creeper(g, M, H, ox, oz) {
    const q = n => hash01(n, Math.floor(H.rnd * 1e6), 730); if (q(0) > 0.35) return null;
    const f = frontOf(H, ox, oz), { floors, W, D } = plan(H), first = Math.floor(q(1) * 4), GAP = 0.24;
    for (let i = 0; i < 4; i++) {
      const c = (first + i) % 4, s = c & 1 ? 1 : -1, back = c > 1; if (back && s === (H.flip ? -1 : 1)) continue;   // the meter hangs there
      const v0 = back ? D : 0, out = back ? 1 : -1, corner = (du, dv) => f.p(s * W + du, 0, -(v0 + dv)), free = (du, dv) => { const p = corner(du, dv), X = p[0] + ox, Q = p[2] + oz; return X > 0 && Q > 0 && X < SIDE && Q < SIDE && tile(M, X, Q) === LAWN; };
      if (![0.3, 1.2, 2.2].every(e => free(s * 0.5, -out * e)) || !free(-s * 0.4, out * 0.5)) continue;
      // how high it may go e metres from the corner: not over a window, and not into the eaves
      const caps = (n, from, dir, roof, extra) => { const holes = floors.flatMap(fl => fl.walls[n].ops).map(o => { const a = (o.a - from) * dir, b = (o.b - from) * dir; return [Math.min(a, b) - GAP - extra, Math.max(a, b) + GAP + extra, o.main ? 0.12 : o.y0 - 0.20]; }); return e => { let h = Math.min(4.6, roof(e)) - 0.06 - 0.20 * Math.abs(Math.sin(e * 5.3 + q(6) * 6)) - 0.10 * Math.abs(Math.sin(e * 13 + q(7) * 6)); for (const [a, b, y] of holes) if (e > a && e < b) h = Math.min(h, y); return h; }; };
      const rise = PEAK / (D / 2), side = caps(s < 0 ? 2 : 3, v0, -out, e => H.top - 0.80 + Math.min(1.3 * e, 0.50 + rise * e), 0), end = caps(back ? 1 : 0, s * W, -s, () => H.top - 0.80, H.louvres && !back ? 0.38 : 0), k = 0.03, o = corner(s * k, out * k), id = Math.floor(H.rnd * 1e6) + c, high = 2.1 + 1.9 * q(2);
      if (g) for (const [n, along, wide, cap] of [[f.v(s, 0, 0), f.v(0, 0, out), 1.7 + 1.1 * q(3), side], [f.v(0, 0, -out), f.v(-s, 0, 0), 0.7 + 0.6 * q(4), end]]) { const F = S.frame(o[0], o[2], n[0], n[2]); ivy(g, F, F.ux * along[0] + F.uz * along[2] > 0 ? 1 : -1, wide, high, id + (cap === end ? 977 : 0), 0, cap); }
      const e = f.v(s, 0, -out); return [o[0], o[2], e[0] * 0.75, e[2] * 0.75];   // where, and which way it looks
    }
  }

  // Everything that belongs to one chunk, by where its middle is
  function build(g, m, M, ox, oz, toys, home) {
    const C = SIDE / 2, own = (x, z) => x >= ox && z >= oz && x < ox + C && z < oz + C; g.zone = Z.MEADOW; g.tall = 0; g.span = [0, 30];
    if (M.station && own((M.station.x0 + M.station.x1) / 2, (M.station.z0 + M.station.z1) / 2)) { BR.metro.entrance(g, m, M.station, ox, oz, toys); g.zone = m.zone = Z.MEADOW; g.tall = 0; g.span = [0, 30]; }
    for (const h of M.houses) if (own((h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2)) { house(g, m, h, ox, oz, M.posts.map(p => [p.x + p.nx * 1.38 - ox, p.z + p.nz * 1.38 - oz]), home, toys); g.zone = Z.MEADOW; g.tall = 0; g.span = [0, 30]; g.shade = 1; creeper(g, M, h, ox, oz); }
    for (const [x, z, v] of M.lines) if (own(x, z)) { const a = v ? [x - ox - 0.95, -KERB + 0.006, z - oz - 0.065] : [x - ox - 0.065, -KERB + 0.006, z - oz - 0.95]; mark(m, 'patch', a, v ? [1.9, 0, 0] : [0.13, 0, 0], v ? [0, 0, 0.13] : [0, 0, 1.9], [0, 1, 0], [1.0, 0.96, 0.80], 4.2); }
    g.zone = Z.MEADOW;
    // What years of road works leave: iron covers, a grating in the gutter, a mended piece, tar poured into cracks. Beside some of the dashes down the middle
    for (const [x, z, v] of M.lines) if (own(x, z)) {
      const h = n => hash01(Math.round(x * 10) * 3 + n, Math.round(z * 10), 760), P = (a, y, b) => (v ? [x - ox + a, y, z - oz + b] : [x - ox + b, y, z - oz + a]), Y = -KERB, road = (a, b) => { const q = v ? [x + a, z + b] : [x + b, z + a]; return q[0] > 0.1 && q[1] > 0.1 && q[0] < SIDE - 0.1 && q[1] < SIDE - 0.1 && tile(M, q[0], q[1]) === ROAD; };   // a along the road, b across it
      let half = 0; while (half < 9 && road(0, half + 0.1)) half += 0.1; let left = 0; while (left < 9 && road(0, -left - 0.1)) left += 0.1; const s = h(1) < 0.5 ? -1 : 1, wide = Math.min(half, left); if (wide < 2 || Math.abs(half - left) > 0.5) continue;
      if (h(2) < 0.13) {                                   // a cover: its frame, the lid, studs in rings so that nobody slips
        const c = P(0.9 * (h(3) - 0.5), Y + 0.007, s * 1.45); g.mat(T.STONE, [0.30, 0.30, 0.30]); g.ring(c, [0, 1, 0], 0.335, 0.40, 30); g.mat(T.PAINT, [0.10, 0.10, 0.105]); g.ring([c[0], c[1] + 0.002, c[2]], [0, 1, 0], 0, 0.325, 30); g.mat(T.PAINT, [0.20, 0.20, 0.205]); g.ring([c[0], c[1] + 0.004, c[2]], [0, 1, 0], 0.285, 0.312, 30);
        g.fine = true; for (const [r, n] of [[0.235, 16], [0.165, 11], [0.095, 6]]) for (let i = 0; i < n; i++) { const t = i / n * 6.283185307 + r * 9; g.box(c[0] + Math.cos(t) * r, c[1] + 0.002, c[2] + Math.sin(t) * r, 0.034, 0.006, 0.034, -t); } g.fine = false;
      }
      if (h(4) < 0.11) for (const k of [-1, 1]) {          // gratings, one on either side
        const b = k * (wide - 0.22), a = 0.6 * (h(5) - 0.5), q = (a0, b0, a1, b1, y, col) => { g.mat(T.PAINT, col); g.quad(P(a + a0, y, b + b0), P(a + a1, y, b + b0), P(a + a1, y, b + b1), P(a + a0, y, b + b1), [0, 1, 0], [[a0, b0], [a1, b0], [a1, b1], [a0, b1]]); };
        q(-0.29, -0.19, 0.29, 0.19, Y + 0.006, [0.17, 0.17, 0.175]); q(-0.255, -0.155, 0.255, 0.155, Y + 0.008, [0.008, 0.008, 0.009]); for (let i = 0; i < 9; i++) { const e = -0.235 + i * 0.0588; q(e - 0.011, -0.155, e + 0.011, 0.155, Y + 0.010, [0.19, 0.19, 0.195]); }
      }
      if (h(6) < 0.15) { const l = 0.9 + 1.7 * h(7), w = 0.7 + 0.6 * h(8), b = s * -1 * (0.35 + w / 2 + 0.5 * h(9)), o = P(-l / 2, Y + 0.0045, b - w / 2), t = 0.60 + 0.14 * h(10); if (road(-l / 2, b) && road(l / 2, b)) mark(m, 'patch', o, v ? [l, 0, 0] : [0, 0, l], v ? [0, 0, w] : [w, 0, 0], [0, 1, 0], [t, t, t * 1.01], 0); }
      if (h(11) < 0.34) {                                  // tar, in a line that wanders like the crack under it
        const q = BR.INK.patch, u0 = q[0] / 2048, u1 = (q[0] + q[2]) / 2048, y = (q[1] + q[3] / 2) / 2048, over = h(12) < 0.6, n = 16, len = over ? wide * 2 - 0.5 : 3 + 3 * h(13), wob = i => 0.5 * (hash01(i >> 2, Math.round(x * 7 + z * 13), 761) - 0.5) * (1 - (i & 3) / 4) + 0.5 * (hash01((i >> 2) + 1, Math.round(x * 7 + z * 13), 761) - 0.5) * (i & 3) / 4 + 0.07 * (hash01(i, Math.round(x * 5 + z * 11), 762) - 0.5), off = over ? 1.5 * (h(14) - 0.5) : s * (0.8 + 0.9 * h(14));
        const at = i => { const e = (i / n - 0.5) * len, w = off + wob(i); return over ? [w, e] : [e, w]; }, t = 0.40; m.mat(0, [t, t, t * 1.02], 0); let last = null; for (let i = 0; i <= n; i++) { const A = at(Math.max(0, i - 1)), B = at(Math.min(n, i + 1)), l = Math.hypot(B[0] - A[0], B[1] - A[1]), k = 0.026 * (0.7 + 0.6 * hash01(i, 5, Math.round(x + z))), e = [-(B[1] - A[1]) / l * k, (B[0] - A[0]) / l * k], c = at(i), now = road(c[0], c[1]) ? [P(c[0] - e[0], Y + 0.0055, c[1] - e[1]), P(c[0] + e[0], Y + 0.0055, c[1] + e[1])] : null; if (last && now) m.quad(last[0], last[1], now[1], now[0], [0, 1, 0], [[u0, y], [u1, y], [u1, y], [u0, y]]); last = now; }
      }
    }
    // The shadow of something slender: points [height, half its width, how far off its foot in x, in z]. It lies on whatever is
    // there, lawn, pavement or road, and is left out where the shade of a house or a tree lies already
    const rim = (x, z) => tile(M, x, z) !== ROAD && [[0.15, 0], [-0.15, 0], [0, 0.15], [0, -0.15]].some(([u, v]) => tile(M, x + u, z + v) === ROAD);   // the kerb stone stands 2 cm above the pavement
    const cast = (x0, z0, pts) => {
      const q = BR.INK.patch, D = BR.SUN, v = (q[1] + q[3] / 2) / 2048, G = pts.map(([h, w, dx = 0, dz = 0]) => [x0 + dx - D[0] / D[1] * h, z0 + dz - D[2] / D[1] * h, w * 1.15 + 0.012 * h]); m.mat(0, [0.27, 0.29, 0.34], 0, 9);   // 9: a shadow the sun throws, gone without it
      // where it bends, both pieces end on the same line, across the middle of the bend
      const dir = i => { const a = G[i], b = G[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-3; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; }, side = G.map((_, i) => { const p = dir(Math.max(0, i - 1)), q = dir(Math.min(G.length - 2, i)), k = Math.max(0.6, 1 + p[0] * q[0] + p[1] * q[1]); return [(p[0] + q[0]) / k, (p[1] + q[1]) / k]; });
      for (let i = 0; i + 1 < G.length; i++) {
        const [A, B] = [G[i], G[i + 1]], l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1e-3, n = Math.ceil(l / 0.3), at = k => [...[0, 1].map(j => lerp(A[j], B[j], k / n)), ...[0, 1].map(j => lerp(side[i][j] * A[2], side[i + 1][j] * B[2], k / n))];
        for (let k = 0; k < n; k++) {
          const a = at(k), b = at(k + 1), cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2, on = tile(M, cx, cz); if (on === HOUSE || on === WELL || on === STAIRS || on === STATION || cx < 0 || cz < 0 || cx > SIDE || cz > SIDE) return; if (shadow(M, cx, 0.05, cz) > 0.4) continue;
          const y = 0.016 + (on === ROAD ? -KERB : on === LAWN ? lawn(M, cx, cz) : rim(cx, cz) || rim(a[0], a[1]) || rim(b[0], b[1]) ? 0.010 : 0), V = (e, s) => [e[0] + e[2] * s - ox, y, e[1] + e[3] * s - oz]; m.quad(V(a, -1), V(a, 1), V(b, 1), V(b, -1), [0, 1, 0], [[q[0] / 2048, v], [(q[0] + q[2]) / 2048, v], [(q[0] + q[2]) / 2048, v], [q[0] / 2048, v]]);
        }
      }
    };
    for (const p of M.posts) if (own(p.x, p.z)) {          // a street lamp, off by day (mode 7: lit at night)
      cast(p.x, p.z, [[0, 0.10], [0.55, 0.10], [0.62, 0.055], [4.2, 0.045], [4.55, 0.04, p.nx * 0.5, p.nz * 0.5], [4.58, 0.04, p.nx * 1.06, p.nz * 1.06], [4.58, 0.11, p.nx * 1.062, p.nz * 1.062], [4.57, 0.11, p.nx * 1.66, p.nz * 1.66]]); const x = p.x - ox, z = p.z - oz; g.mat(T.PAINT, [0.30, 0.36, 0.36]); g.lathe(x, z, [[0.10, -0.02], [0.10, 0.5], [0.055, 0.62], [0.045, 4.2]], 10); g.tube([[x, 4.15, z], [x + p.nx * 0.12, 4.42, z + p.nz * 0.12], [x + p.nx * 0.5, 4.58, z + p.nz * 0.5], [x + p.nx * 1.25, 4.60, z + p.nz * 1.25]], 0.035, 8); g.box(x + p.nx * 1.35, 4.52, z + p.nz * 1.35, p.nx ? 0.62 : 0.24, 0.11, p.nx ? 0.24 : 0.62); g.mat(T.PAINT, [1.0, 0.98, 0.90], 0, 7); g.box(x + p.nx * 1.38, 4.50, z + p.nz * 1.38, p.nx ? 0.46 : 0.17, 0.025, p.nx ? 0.17 : 0.46);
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
    // Joints across the concrete of the drives, two tracks where tyres have been, and where a car used to stand, what dripped from it
    for (const d of M.drives) { const [x0, z0, x1, z1] = d.r, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; if (!own(cx, cz)) continue; const l = (d.v ? x1 - x0 : z1 - z0) / 2, h = (d.v ? z1 - z0 : x1 - x0) / 2, r = new Rng(BR.hash(Math.round(cx * 10), Math.round(cz * 10), 5)), lay = (id, a, b, ha, hb, t) => { const x = cx - ox + (d.v ? a : b), z = cz - oz + (d.v ? b : a), q = d.v ? [ha, hb] : [hb, ha]; mark(m, id, [x - q[0], 0.010, z - q[1]], [2 * q[0], 0, 0], [0, 0, 2 * q[1]], [0, 1, 0], [t, t, t * 0.985], 0); };
      for (const a of [-l / 3, l / 3]) lay('patch', a, 0, 0.011, h, 0.42); for (const b of [-0.76, 0.76]) lay('patch', 0, b + r.range(-0.05, 0.05), l, 0.13, 0.90); if (r.chance(0.7)) { const a = d.sg * l * r.range(0.25, 0.5); for (let i = 0; i < 5; i++) { const q = i ? r.range(0.05, 0.16) : r.range(0.24, 0.38); lay('blob', a + (i ? r.range(-0.4, 0.4) : 0), (i ? r.range(-0.35, 0.35) : 0), q, q * r.range(0.7, 1), i ? 0.50 : 0.62); } } }
    for (const p of M.yards) if (own(p.x, p.z)) yardThing(g, m, M, p, ox, oz, toys);
    for (const h of M.houses) if (own((h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2)) frontThings(g, m, M, h, ox, oz, blot, cast);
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
      const row = (l, k) => { const at = g.v; rim.forEach(([a, y, na, ny], i) => { const c = Q(l, a * k, 1.03 + (y - 1.03) * k); g.vert(c[0], c[1], c[2], A[0] * na, ny, A[2] * na, l, i * 0.03); }); return at; }, end = (l, k, s) => { const c = Q(l, 0, 1.05), at = g.vert(c[0], c[1], c[2], L[0] * s, 0, L[2] * s, 0, 0), n = rim.length; rim.forEach(([a, y]) => { const e = Q(l, a * k, 1.03 + (y - 1.03) * k); g.vert(e[0], e[1], e[2], L[0] * s, 0, L[2] * s, a, y); }); const turn = (A[0] * L[2] - A[2] * L[0]) * s < 0; for (let i = 1; i <= n; i++) { const o = i % n + 1; if (turn) g.tri(at, at + i, at + o); else g.tri(at, at + o, at + i); } };
      g.mat(T.PLUSH, p.c, 0, 4); g.weave(row(-0.23, 1), row(0.23, 1), rim.length - 1); { const c = [Q(-0.23, -0.1, 0.93), Q(0.23, -0.1, 0.93), Q(0.23, 0.1, 0.93), Q(-0.23, 0.1, 0.93)]; g.quad(...c, [0, -1, 0], [[0, 0], [0.4, 0], [0.4, 0.2], [0, 0.2]]); }
      for (const s of [-1, 1]) { end(s * 0.23, 1, s); g.mat(T.PLUSH, dark, 0, 4); g.weave(row(s * 0.222, 1.05), row(s * 0.236, 1.05), rim.length - 1); end(s * 0.236, 1.05, s); g.fine = true; B(s * 0.244, 0, 1.135, 0.016, 0.03, 0.03); g.fine = false; g.mat(T.PLUSH, p.c, 0, 4); }
      g.mat(T.PLUSH, p.c[0] > 0.6 && p.c[1] < 0.3 ? [0.98, 0.94, 0.86] : [0.90, 0.14, 0.10], 0, 4); B(0.06, 0.108, 1.055, 0.16, 0.022, 0.010); B(-0.05, 0.108, 1.045, 0.055, 0.042, 0.011);
      g.fine = true; g.mat(T.PAINT, p.c[0] > 0.9 ? [0.10, 0.09, 0.08] : [1.05, 1.02, 0.94]); for (const s of [-1, 1]) { const c = Q(0, s * 0.1, 0), F = S.frame(c[0], c[2], A[0] * s, A[2] * s), k = F.ux * L[0] + F.uz * L[2]; S.digit(g, p.no, F, (s > 0 ? -0.145 : 0) * k, 0.965, 0.115); } g.fine = false;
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
    for (const t of M.trees) if (own(t.x, t.z)) tree(g, t, ox, oz);
  }

  function tree(g, t, ox, oz) {
    const x = t.x - ox, z = t.z - oz, id = Math.round(t.x * 10) * 7 + Math.round(t.z * 10) * 131, R = (i, k) => hash01(i, id, 900 + k), pink = t.kind === 'blossom', BARK = pink ? [0.38, 0.29, 0.27] : [0.55, 0.42, 0.32]; let count = 0;
    // A blossom: five petals round a darker eye, each flower turned a little its own way
    const flower = (c, n, T1, T2, shade, i) => {
      const l = 0.074 + 0.034 * R(i, 2), q = R(i, 3), k_ = 0.90 + 0.20 * R(i, 5), t1 = (R(i, 6) - 0.5) * 1.3, t2 = (R(i, 7) - 0.5) * 1.3, unit = v => { const w = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / w, v[1] / w, v[2] / w]; };
      const O = unit([0, 1, 2].map(k => n[k] + T1[k] * t1 + T2[k] * t2)), d = T1[0] * O[0] + T1[1] * O[1] + T1[2] * O[2], A = unit([0, 1, 2].map(k => T1[k] - O[k] * d)), B = [O[1] * A[2] - O[2] * A[1], O[2] * A[0] - O[0] * A[2], O[0] * A[1] - O[1] * A[0]], up = 0.10 + 0.40 * R(i, 4), h = 0.01 + 0.07 * R(i, 8);
      g.tint = (q < 0.38 ? [1.08, 0.74, 0.83] : q < 0.80 ? [1.02, 0.57, 0.70] : [0.88, 0.40, 0.54]).map(v => v * k_);
      for (let p = 0; p < 5; p++) { const b = R(i, 1) * 6.283 + p * 1.2566, C = Math.cos(b), D = Math.sin(b), at = (a, s, o) => [0, 1, 2].map(k => c[k] + O[k] * (h + o * l) + (A[k] * C + B[k] * D) * a * l + (B[k] * C - A[k] * D) * s * l); g.quad(at(0.06, 0, 0), at(0.66, 0.40, up * 0.6), at(1, 0, up), at(0.66, -0.40, up * 0.6), O, [[0, 0], [0.05, 0], [0.05, 0.05], [0, 0.05]], [shade * 0.42, shade, shade, shade]); }
    };
    // A ball of leaves about (cx, cy, cz). dense: leaves to a square metre; light(y, ny): how light it is; within: leaves that lie inside another ball are left out
    const ball = (cx, cy, cz, r, rows, seg, dense, light, within, hid) => {
      const lump = (a, b, c) => 1 + 0.04 * Math.sin(3.1 * a + t.x + cx * 9) * Math.sin(3.7 * b + t.z) + 0.035 * Math.sin(7.3 * b + t.x) * Math.sin(6.7 * c + t.z + cz * 9) + 0.03 * Math.sin(8.9 * a + t.z) * Math.sin(9.7 * c + 1.3); if (pink) g.mat(T.STUCCO, [0.92, 0.50, 0.62]); else g.mat(T.LEAF, t.kind === 'crown' ? [0.80, 0.94, 0.62] : [0.86, 1.0, 0.72]); let last = -1;
      const row = (j, cap) => { const a = j / rows * Math.PI, at = g.v; for (let i = 0; i <= seg; i++) { const b = (i % seg) / seg * 6.283185307, nx = Math.sin(a) * Math.cos(b), ny = Math.cos(a), nz = Math.sin(a) * Math.sin(b), w = lump(nx, ny, nz); g.vert(cx + nx * r * w, cy + ny * r * 0.94 * w, cz + nz * r * w, nx, ny, nz, cap ? nx * r : i / seg * 6 * r, cap ? nz * r : j / rows * 3 * r, light(cy + ny * r, ny)); } return at; };
      const top = Math.round(rows * 0.25), low = rows - top; for (let j = 0; j < rows; j++) { const cap = j < top || j >= low; if (last < 0 || j === top || j === low) last = row(j, cap); const at = row(j + 1, cap); g.weave(last, at, seg, hid); last = at; }   // above and below the picture of the leaves is laid on flat, or it would run together at the poles
      g.fine = true; if (pink) g.mat(T.PAINT, W1); for (let i = 0, n = Math.round(dense * r * r); i < n; i++) {
        const ny = 1 - 2 * (i + 0.5) / n, q = Math.sqrt(1 - ny * ny), e = count++, b = i * 2.399963 + R(e, 0), nx = q * Math.cos(b), nz = q * Math.sin(b), w = lump(nx, ny, nz) * r - 0.02, c = [cx + nx * w, cy + ny * w * 0.94, cz + nz * w]; if (within && within(c)) continue;
        if (pink) flower(c, [nx, ny, nz], [-Math.sin(b), 0, Math.cos(b)], [-ny * Math.cos(b), q, -ny * Math.sin(b)], light(c[1], ny), e); else leaf(g, k => R(e, k), c, [nx, ny, nz], [-Math.sin(b), 0, Math.cos(b)], [-ny * Math.cos(b), q, -ny * Math.sin(b)], light(c[1], ny));
      }
      g.fine = false;
    };
    g.mat(T.STONE, BARK);
    if (t.kind === 'ball') { g.lathe(x, z, [[0.20, t.y - 0.1], [0.13, t.y + 0.25], [0.10, t.h]], 9); ball(x, t.h, z, t.r, 16 + Math.round(t.r * 2), 28 + Math.round(t.r * 4), 420, (y, ny) => 0.55 + 0.45 * smooth(-0.8, 0.5, ny)); }
    else if (t.kind === 'cypress') {
      const q = slim(t), h = q.y1 - q.y0, rows = 16, seg = 16, wob = (k, b) => 1 + 0.07 * Math.sin(b * 3 + k * 9 + t.x) + 0.05 * Math.sin(b * 7 - k * 21 + t.z), lit = k => 0.52 + 0.48 * smooth(0, 0.45, k); g.lathe(x, z, [[0.15, t.y - 0.1], [0.10, t.y + 0.4]], 9); g.mat(T.LEAF, [0.46, 0.68, 0.52]); let last = -1;
      const at = (k, b) => { const w = q.r * girth(k) * wob(k, b); return [x + Math.cos(b) * w, q.y0 + h * k, z + Math.sin(b) * w]; };
      for (let j = 0; j <= rows; j++) { const k = j / rows, v = g.v; for (let i = 0; i <= seg; i++) { const b = (i % seg) / seg * 6.283185307, p = at(k, b), sl = q.r * (girth(Math.max(0, k - 0.02)) - girth(Math.min(1, k + 0.02))) / (0.04 * h), l = Math.hypot(1, sl); g.vert(p[0], p[1], p[2], Math.cos(b) / l, sl / l, Math.sin(b) / l, i / seg * 6 * q.r, k * h, lit(k)); } if (last >= 0) g.weave(v, last, seg); last = v; }
      g.fine = true; for (let i = 0, n = Math.round(q.r * h * 520); i < n; i++) { const k = Math.pow(R(i, 9), 1.25) * 0.985, b = i * 2.399963 + R(i, 0), p = at(k, b), C = Math.cos(b), D = Math.sin(b); leaf(g, e => R(i, e), p, [C, 0.25, D], [-D, 0, C], [C * 0.25, 1, D * 0.25], lit(k), [0.44, 0.60, 0.46]); } g.fine = false;
    } else {                                               // several balls on boughs that one sees from below
      const n = 6, r = t.r * 1.06, fork = t.h - 0.62 * r, set = []; for (let i = 0; i < n; i++) { const b = (i + 0.6 * R(i, 20)) / n * 6.283 + R(0, 21) * 6.28, d = r * (0.46 + 0.16 * R(i, 22)); set.push([x + Math.cos(b) * d, t.h + r * (0.34 * R(i, 23) - 0.26), z + Math.sin(b) * d, r * (0.50 + 0.13 * R(i, 24))]); } set.push([x + 0.1 * r, t.h + 0.46 * r, z - 0.08 * r, r * 0.62]);
      g.lathe(x, z, [[0.24, t.y - 0.1], [0.15, t.y + 0.25], [0.115, fork]], 10); for (const [a, y, b] of set) g.tube([[x, fork - 0.12, z], [lerp(x, a, 0.42), lerp(fork, y, 0.45), lerp(z, b, 0.42)], [a, y, b]], 0.048, 7);
      const light = (y, ny) => (0.60 + 0.40 * smooth(-0.8, 0.6, ny)) * (0.62 + 0.38 * smooth(-0.75, 0.55, (y - t.h) / r)); set.forEach(([a, y, b, q], i) => ball(a, y, b, q, 9, 15, pink ? 760 : 420, light, c => set.some(([d, e, f, w], j) => j !== i && Math.hypot(c[0] - d, (c[1] - e) / 0.94, c[2] - f) < w * 0.93), (A, B, C) => set.some(([d, e, f, w], j) => j !== i && [A, B, C].every(v => Math.hypot(g.p[v * 3] - d, (g.p[v * 3 + 1] - e) / 0.94, g.p[v * 3 + 2] - f) < w * 0.88))));   // what lies inside another ball is not drawn: their surfaces come in to .895 at most
    }
  }

  // Out in the open or under a roof, and how much light of the street lamps gets there at night; in a house: whether its lamps are on. For the map of the ground (build.js, town() in shaders.js). posts: those of the blocks round about too
  const lamplit = H => hash01(Math.floor(H.rnd * 1e6), 5, 990) < 0.36;
  function sheltered(M, x, z, posts) {
    const t = tile(M, x, z); if (t === HOUSE) { const H = M.houses.find(h => within(h, x, z)); return [0, H && lamplit(H) ? 1 : 0]; } if (t === WELL) return [0, 0]; if (t === STATION) return [0, 0.6];
    let l = 0; for (const p of posts) { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < 200) l += 92 / Math.pow(d + 20.4, 1.5) * smooth(200, 90, d); } return [1, Math.min(1, l)];
  }
  BR.streets = { SIZE: { FLOOR, UP, DEPTH, OUT, IN, BREAST, DEEP, HATCH }, leaves, sheltered, lamplit: (M, x, z) => { const H = M.houses.find(h => within(h, x, z)); return !!H && lamplit(H); }, tub: (M, x, z) => { const q = tub(M, x, z); return q && q[1] < TUB ? { x: q[0].x, z: q[0].z, top: q[0].y + FULL } : null; }, plan, dress, ivy, creeper, frontage, frontOf, paved: (M, x, z) => tile(M, x, z) !== LAWN, height, stand, tread, shadow, ground, build, indoors: (M, x, z) => tile(M, x, z) === HOUSE || tile(M, x, z) === STATION };
}, true);
