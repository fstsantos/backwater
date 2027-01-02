/* Endless maze generator, eight storeys deep. Pure function of (seed, position): any part can be produced in any order.
   region(): districts of a few dozen rooms, each entirely Level 0 or entirely one of the seven kinds of flooded place
   plan()  : one 16x16-cell block through all storeys: which rooms exist, how many floors tall they are, galleries, stairs
   base()  : one storey of a block in detail: inner walls, the floors under water, flights of stairs
   border(): the wall between two blocks
   full()  : base() + borders + everything that stands in the rooms (dress.js)
   layout(): the 8x8-cell window of a storey that one streamed chunk needs
   Heights are always relative to the storey's own floor. */
'use strict';
BR.module(function (BR) {
  const { CELL, SUB, SUBM, FLOORS, RISE, START, VOID, HALF, SLAB, HIGH, Rng, hash, hash01, noise, clamp, Z, PLACES } = BR;
  const C = BR.N, N = C * 2, NS = N * SUB, M1 = N + 1, SIDE = N * CELL;   // in this file N is the block size
  const BIG = 80;                                        // cells above which a room counts as enormous

  // Edge types: what stands on the line between two cells. West edges are ex[x + z * (N + 1)], north edges ez[x + z * N]
  const E = BR.E = { OPEN: 0, WALL: 1, DOOR: 2, WIDE: 3, HALF_A: 4, HALF_B: 5, ARCH: 6, HOLE: 7, BEAM: 8, PORTAL: 9, RAIL: 10, LEAP: 11, TUNNEL: 12 };
  BR.GAP = [[0, 3.6], null, [1.1, 2.5], [0.6, 3.0], [1.8, 3.6], [0, 1.8], [0.75, 2.85], [1.45, 2.15], [HALF, 3.4], [0.9, 2.7], [0, 3.6], [1.1, 2.5], [1.05, 2.55]];
  BR.PASS = [1, 0, 1, 1, 1, 1, 1, 0, 1, 1, 0, 0, 1];      // can the maze rely on walking through it?
  const PASS = BR.PASS;

  let seed = 1, level = 0; const caches = [];              // level: 0 the building, 1 the public offices (bureau.js), which have no end either and nothing else in them, 2 the metro (metro.js), which is one line that comes back to where it began, 3 the bus terminal (terminal.js), which does so too
  const cache = max => { const all = [new Map(), new Map(), new Map(), new Map()]; caches.push(...all); return { get: k => all[level].get(k), set: (k, v) => { const m = all[level]; m.set(k, v); if (m.size > max) m.delete(m.keys().next().value); return v; } }; };      // what is known of each level is kept apart, so that two of them can be asked about in turn
  const planCache = cache(220), baseCache = cache(900), borderCache = cache(2600), fullCache = cache(700), shineCache = cache(400), viewCache = cache(1200), regionCache = cache(4000), miscCache = cache(900);
  const key = (x, z, s) => (x * 73856093 + z) * 8 + s;   // unique for any realistic walk
  BR.setSeed = function (v, l) { if (seed !== v >>> 0) { seed = v >>> 0; for (const m of caches) m.clear(); } level = l || 0; };
  BR.getSeed = () => seed; BR.getLevel = () => level;
  BR.setLevel = n => { level = n; }; BR.inLevel = (n, f) => { const l = level; level = n; try { return f(); } finally { level = l; } }; BR.asBuilding = f => BR.inLevel(0, f);   // asks something about another level

  // ---- districts -------------------------------------------------------------------------------
  // Jittered sites on a checkerboard, alternately Level 0 and flooded. Each block belongs to the nearest site, so a
  // district covers about seven blocks of a storey (some thirty rooms) and two worlds meet only along its rim. SPACING
  // is the distance between district centres, in blocks. Floors 1-3, 4-6 and 7-8 each have their own map. You wake up in
  // the middle of a Level 0 district, with a different flooded world on each of its four sides and the sea right below.
  const SPACING = 2.6, zone = s => (s < 3 ? 0 : s < 6 ? 1 : 2);
  const WORLDS = [[Z.CAVE, Z.NIGHT, Z.FLOOD], [Z.FLOOD, Z.WHITE, Z.MINT, Z.VIOLET], [Z.CAVE, Z.NIGHT, Z.WHITE, Z.VIOLET]];
  function region(bx, bz, s) {
    const g = zone(s), k = key(bx, bz, g); let r = regionCache.get(k); if (r) return r;
    const i0 = Math.round(bx / SPACING), j0 = Math.round(bz / SPACING); let bd = 1e9;
    for (let j = j0 - 2; j <= j0 + 2; j++) for (let i = i0 - 2; i <= i0 + 2; i++) {
      const w = i || j ? 0.6 : 0, px = (i + (hash01(i, j, seed + 41 + g * 5) - 0.5) * w) * SPACING, pz = (j + (hash01(i, j, seed + 42 + g * 5) - 0.5) * w) * SPACING, d = Math.hypot(px - bx, pz - bz);
      if (d < bd) { bd = d; r = { i, j, g, px, pz, pool: ((i + j + g) & 1) === 0 }; }
    }
    if (r.pool) {                                          // four worlds take turns, so neighbours always differ
      const o = g === 1 ? 1 : 0, u = (r.i + r.j - o) / 2, v = (r.i - r.j - o) / 2, q = (u & 1) * 2 + (v & 1), turn = hash(g, 7, seed), W = WORLDS[g];
      r.world = g === 0 ? (q === 0 ? Z.SEA : W[(q - 1 + turn) % 3]) : W[(q + turn) % 4];
    }
    return regionCache.set(k, r);
  }
  BR.region = region;

  // In the public offices some sectors write in Portuguese (0) and others in Russian (1), in patches of about three blocks that take turns like the squares of a chessboard. It is the same on
  // all storeys, since a hall can be several of them high, and no hall goes on into a sector with the other language (onward): never are both written in one hall. One begins in Portuguese
  const PATCH = 1.7;
  function tongue(bx, bz) {
    const k = 't' + bx + ',' + bz, old = miscCache.get(k); if (old !== undefined) return old; const i0 = Math.round(bx / PATCH), j0 = Math.round(bz / PATCH); let bd = 1e9, out = 0;
    for (let j = j0 - 2; j <= j0 + 2; j++) for (let i = i0 - 2; i <= i0 + 2; i++) { const w = i || j ? 0.5 : 0, d = Math.hypot((i + (hash01(i, j, seed + 5201) - 0.5) * w) * PATCH - bx, (j + (hash01(i, j, seed + 5202) - 0.5) * w) * PATCH - bz); if (d < bd) { bd = d; out = (i + j) & 1; } }
    return miscCache.set(k, out);
  }
  BR.tongue = tongue;

  // Now and then a whole district of one storey is a neighbourhood under the painted sky, open from end to end (streets.js).
  // One is always right above the district you wake up in. It is two storeys high, with nothing but air in the upper one
  const settled = (D, s) => (!D.i && !D.j && zone(s) === zone(START) ? s === START + 1 : s + 1 < FLOORS && zone(s + 1) === zone(s) && hash01(D.i * 3 + s, D.j, seed + 88) < 0.13);
  function town(bx, bz, s) { if (level) return false; const D = region(bx, bz, s); return !D.pool && settled(D, s) && !(s > 0 && zone(s - 1) === zone(s) && settled(D, s - 1)); }
  const aloft = (bx, bz, s) => s > 0 && zone(s - 1) === zone(s) && town(bx, bz, s - 1);
  BR.town = town; BR.aloft = aloft;

  // Here and there the parking garage of a shopping centre takes the place of whatever else would be there (garage.js): two or three
  // blocks by two, on four to six storeys right above one another, joined by ramps. There is at most one in every square of LOT
  // blocks, with a block between two of them at least, and never where there is a sea or a neighbourhood. One is always near the
  // start, and one of its floors is the one you wake up on. ax: which way its lanes run, 0 along x, 1 along z
  const LOT = 8, lotCache = cache(400);
  function lotIn(i, j) {
    const k = i * 100003 + j, old = lotCache.get(k); if (old !== undefined) return old; const home = !i && !j, rng = new Rng(hash(i, j, seed + 4100)); let out = null;
    if (home || rng.chance(0.75)) for (let t = 0; t < (home ? 600 : 12) && !out; t++) {
      const w = rng.chance(0.4) ? 3 : 2, d = w < 3 && rng.chance(0.4) ? 3 : 2, n = home && t > 300 ? 3 : 4 + rng.int(3), x0 = i * LOT - 4 + rng.int(LOT - w), z0 = j * LOT - 4 + rng.int(LOT - d), s0 = home ? clamp(START - rng.int(n), 0, FLOORS - n) : rng.int(FLOORS - n + 1);
      if (home && x0 < 2 && x0 + w > -1 && z0 < 2 && z0 + d > -1) continue; let ok = true;
      for (let s = s0; s < s0 + n && ok; s++) for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) if (town(x, z, s) || aloft(x, z, s) || (s < 2 && region(x, z, s).world === Z.SEA)) ok = false;
      if (ok) out = { id: i * 4096 + j, x0, z0, x1: x0 + w, z1: z0 + d, s0, n, ax: rng.int(2) };
    }
    return lotCache.set(k, out);
  }
  const lotAt = (bx, bz) => { if (level) return null; const G = lotIn(Math.floor((bx + 4) / LOT), Math.floor((bz + 4) / LOT)); return G && bx >= G.x0 && bx < G.x1 && bz >= G.z0 && bz < G.z1 ? G : null; };
  const garage = (bx, bz, s) => { const G = lotAt(bx, bz); return G && s >= G.s0 && s < G.s0 + G.n ? G : null; };
  BR.garageAt = garage; BR.garageIn = lotIn;
  // The ramps of a block, in every second one of a garage. They lie side by side in the middle, two cells wide and ten long, in the
  // place of one lane with its bays, and climb in turn one way and the other: whoever comes up one has only to turn round for the
  // next. Clear of a stairwell and its door. u runs along the lanes, v across them, in cells
  const rampFits = (v, ax, w) => { if (!w) return true; const [x, z] = doorstep(w), q = { x0: Math.min(w.x0, x), z0: Math.min(w.z0, z), x1: Math.max(w.x1, x + 1), z1: Math.max(w.z1, z + 1) }; return !hits(q, ax ? { x0: v - 1, x1: v + 5, z0: 2, z1: 14 } : { x0: 2, x1: 14, z0: v - 1, z1: v + 5 }); };
  // The ramp that climbs from slice k of such a room to the next: where it lies, which way it goes (dir as in L.walks), and h0 to h1, the part of the floor above it that is left out
  BR.rampOf = (r, k) => { const q = r.ramp, odd = k & 1, v0 = q.v + (odd ? 2 : 0); return { u0: 3, u1: 13, v0, v1: v0 + 2, up: odd ? -1 : 1, dir: (q.ax ? 2 : 0) + odd, h0: odd ? 3 : 4, h1: odd ? 12 : 13 }; };

  // A few blocks of Level 0 are not rooms at all but a playground under a painted sky. One is always next door to the start
  function outside(bx, bz, s) {
    if (level) return false; if (town(bx, bz, s) || aloft(bx, bz, s)) return true; if (garage(bx, bz, s)) return false;
    if ((!bx && !bz && s === START) || region(bx, bz, s).pool) return false;
    if (s === START && Math.abs(bx) + Math.abs(bz) === 1) {
      let d = miscCache.get('home'); if (d === undefined) { const o = hash(3, 5, seed) % 4; d = miscCache.set('home', [0, 1, 2, 3].map(i => (i + o) % 4).find(i => !region([1, 0, -1, 0][i], [0, 1, 0, -1][i], s).pool) ?? -1); }
      return d >= 0 && bx === [1, 0, -1, 0][d] && bz === [0, 1, 0, -1][d];
    }
    return hash01(bx, bz, seed + 77 + s) < 0.055;
  }
  const themeAt = (bx, bz, s) => { if (level) return [0, Z.BUREAU, Z.METRO, Z.TERMINAL][level]; if (garage(bx, bz, s)) return Z.GARAGE; const D = region(bx, bz, s); return !D.pool ? (outside(bx, bz, s) ? Z.MEADOW : Z.YELLOW) : D.world === Z.SEA && s === 2 ? Z.FLOOD : D.world; };
  BR.themeAt = themeAt; BR.outsideAt = (x, z, s) => outside(x, z, s);
  const dead = (bx, bz, s) => (s === 1 && themeAt(bx, bz, 1) === Z.SEA) || aloft(bx, bz, s);   // nothing but air above the sea, and above a neighbourhood

  // ---- one room --------------------------------------------------------------------------------
  // How many floors high rooms want to be: [enormous, large]
  const TALL = {
    [Z.YELLOW]: [[[1, 6], [2, 1.4], [3, 1.4], [4, 0.8], [5, 0.8]], [[1, 9], [2, 1], [3, 0.7]]], [Z.FLOOD]: [[[1, 10], [2, 1], [3, 1]], [[1, 9], [2, 1]]], [Z.SEA]: [[[2, 1]], [[2, 1]]],
    [Z.CAVE]: [[[2, 4], [3, 2.4], [4, 1], [5, 1.4]], [[1, 1], [2, 4], [3, 2]]], [Z.MINT]: [[[1, 5], [2, 1.5]], [[1, 6], [2, 1]]], [Z.VIOLET]: [[[1, 2], [2, 3], [3, 1.4]], [[1, 4], [2, 3]]],
    [Z.NIGHT]: [[[1, 5], [2, 1], [3, 0.7]], [[1, 6], [2, 1]]], [Z.WHITE]: [[[1, 2], [2, 2], [3, 1]], [[1, 5], [2, 2]]], [Z.MEADOW]: [[[1, 1]], [[1, 1]]], [Z.BUREAU]: [[[1, 9], [2, 1]], [[1, 14], [2, 1]]],
  };

  function makeRoom(bx, bz, s, rng, r, n, theme) {
    const w = r.x1 - r.x0, d = r.z1 - r.z0, area = w * d, min = Math.min(w, d), max = Math.max(w, d), D = region(bx, bz, s), P = PLACES[theme], big = area > BIG;
    const gx = bx * N + (r.x0 + r.x1) / 2 + s * 61.7, gz = bz * N + (r.z0 + r.z1) / 2 - s * 47.3;
    Object.assign(r, { w, d, area, big, n, k: 0, s0: s, root: r, rnd: rng.f(), theme, pool: P.deep < 0, ax: d >= w ? 1 : 0, kind: 'plain', light: 'normal', ceil: P.ceil, sea: P.sea, bed: 0, dry: false, vast: big && n === 1 && theme === Z.FLOOD || theme === Z.SEA || theme === Z.GARAGE || big && n === 1 && theme === Z.BUREAU || theme === Z.MEADOW && town(bx, bz, s), look: hash(D.i, D.j, seed + 24 + s) });
    const mood = noise(gx / 13, gz / 13, seed + 31) + rng.range(-0.1, 0.1) + BR.FLOOR[s].gloom;

    // Sound: about half of the building is dead quiet. Elsewhere the lamps hum, some rooms far louder than others.
    const still = noise(gx / 12, gz / 12, seed + 51) + rng.range(-0.12, 0.12);
    r.hum = still < 0.56 ? 0 : rng.weighted([[0.25, 3], [0.6, 3], [1.2, 2], [2.2, 1]]);
    r.lap = still < 0.5 ? 0 : rng.weighted([[0.4, 3], [1, 2]]);

    if (theme === Z.YELLOW) {
      r.light = mood > 0.88 ? 'dark' : mood > 0.8 ? 'dim' : n === 1 && !big && rng.chance(0.08) ? 'flicker' : 'normal';
      if (r.dawn) r.kind = 'nave';
      else if (n > 1) r.kind = rng.weighted([['columns', 3], ['void', 1]]);
      else if (min === 1 && max >= 2 && max <= 6) { if (rng.chance(0.55)) { r.kind = 'tunnel'; r.light = 'black'; r.ceil = 2.2; r.hum = 0; } }
      else if (area >= 9 && min >= 3) r.kind = rng.weighted([['nave', max >= 5 ? 3.2 : 0], ['columns', big ? 3.4 : 2.2], ['stubs', 3.2], ['maze', area < 30 ? 1 : 0]]);
      if (r.kind === 'columns') r.cols = { every: 2, s: 0.45 };
    } else if (r.pool) {
      r.light = mood > 0.9 ? 'dim' : 'normal'; r.kind = 'pool';
      if (area <= 8 && theme !== Z.SEA) { r.dry = rng.chance(0.18); if ((theme === Z.FLOOD && rng.chance(0.5)) || rng.chance(0.1)) { r.light = 'black'; r.hum = 0; } }
      if (theme === Z.FLOOD && area >= 12 && min >= 3) r.cols = { every: 2, s: 1.05 };
      else if (theme === Z.MINT && area >= 9 && min >= 3) r.cols = { every: 2, s: 0.62, round: 1 };
      else if (theme === Z.WHITE && min >= 5) r.cols = { every: 2, s: 0.34, round: 1 };
      else if (theme === Z.NIGHT && min >= 5) r.cols = { every: 2, s: 0.5 };
      if (theme === Z.CAVE && n > 1) r.kind = 'cavern';
      if (theme === Z.VIOLET && n > 1) r.ceil = 4.9;
      if (theme === Z.CAVE && n === 1) r.ceil = min >= 3 ? 4.2 : 3.4;
    } else if (theme === Z.MEADOW) { r.kind = 'meadow'; r.town = r.vast; r.hum = 0; r.lap = 0; }
    else if (theme === Z.GARAGE) { r.kind = 'garage'; r.lap = 0; r.cols = { every: 2, ex: r.lot.ax ? 4 : 2, ez: r.lot.ax ? 2 : 4, s: 0.3 }; }
    else if (theme === Z.BUREAU) {                         // each district has a style of its own, and one direction in which the rows of its great halls run
      r.kind = 'bureau'; r.lap = 0; r.lang = tongue(bx, bz); r.style = r.look % 12 > 8 ? 3 : r.look % 3; r.ceil = BR.OFFICE[r.style].ceil; { const D0 = region(0, 0, s); r.night = (r.look >> 13 & 7) === 0 && (D.i !== D0.i || D.j !== D0.j); } r.light = r.night || mood > 0.9 ? 'dim' : 'normal';   // night: a district after hours, never the one where one arrives
      if (big) r.ax = r.look >> 5 & 1; if (r.style > 1 && n === 1 && area < 9) r.ceil = 3.2;
      if (big) r.cols = { every: 4, s: r.style === 3 ? 0.38 : 0.24, round: r.style === 2 ? 1 : 0 };
      r.loud = area >= 16 && r.rnd < 0.6;
    }
    r.lid = r.ceil;                                        // ceiling height on its top floor
    if (n > 1 && theme !== Z.SEA && theme !== Z.MEADOW && theme !== Z.GARAGE) tall(r, rng, big); else r.gal = 0;
    BR.line(r, rng, s);
  }

  // Galleries (bit 1 west, 2 east, 4 north, 8 south) and the staircase of a room that is several floors high.
  // The flights stand one cell in from a galleried wall and climb the same way on every floor.
  function tall(r, rng, big) {
    r.gal = big ? rng.weighted([[15, 3], [3, 2], [12, 2]]) : rng.weighted([[15, 1.5], [3, 1.5], [12, 1.5], [1, 1], [2, 1], [4, 1], [8, 1]]);
    const sides = []; if (r.w >= 3 && r.d >= 6) sides.push(0, 1); if (r.d >= 3 && r.w >= 6) sides.push(2, 3);
    if (!sides.length || !rng.chance(big ? 0.95 : 0.8)) return;
    const side = rng.pick(sides), len = side < 2 ? r.d : r.w;
    r.steps = { side, row: 1 + rng.int(len - 5), dir: rng.int(2), wide: big || Math.min(r.w, r.d) > 4 ? 3 : 2 }; r.gal |= 1 << side;
  }

  // ---- a block through all its storeys ---------------------------------------------------------
  const hits = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
  // Lines that touch the given rectangles without crossing any: [vertical?, position]
  function cutsFor(list, x0, z0, x1, z1) {
    const out = [];
    for (const r of list) for (const [v, c] of [[1, r.x0], [1, r.x1], [0, r.z0], [0, r.z1]]) {
      if (c <= (v ? x0 : z0) || c >= (v ? x1 : z1) || list.some(q => (v ? q.x0 < c && q.x1 > c : q.z0 < c && q.z1 > c))) continue;
      out.push([v, c]);
    }
    return out;
  }
  const inside = (list, x0, z0, x1, z1) => list.filter(r => r.x0 >= x0 && r.x1 <= x1 && r.z0 >= z0 && r.z1 <= z1);
  // Can straight cuts still take these rectangles apart? (needed before a room may reach up into the next storey)
  function separable(list, x0, z0, x1, z1) {
    if (list.length < 2) return true;
    const c = cutsFor(list, x0, z0, x1, z1); if (!c.length) return false; const [v, p] = c[0];
    return v ? separable(inside(list, x0, z0, p, z1), x0, z0, p, z1) && separable(inside(list, p, z0, x1, z1), p, z0, x1, z1)
      : separable(inside(list, x0, z0, x1, p), x0, z0, x1, p) && separable(inside(list, x0, p, x1, z1), x0, p, x1, z1);
  }

  // A closed stone stairwell, one cell by two, running through several floors. Its doors are all at the same end. The one
  // beside the start reaches every floor; a few stand in the open sea like towers.
  function placeWell(bx, bz, rng, dawn, sea) {
    const home = !bx && !bz;
    for (let t = 0; t < (home ? 900 : 1); t++) {
      if (!home && !rng.chance(0.72)) return null;
      const ax = rng.int(2), flip = rng.int(2), at = !home && rng.chance(0.6) ? (flip ? 0 : N - 2) : flip ? rng.int(N - 2) : 1 + rng.int(N - 2), across = !home && rng.chance(0.6) ? rng.pick([0, N - 1]) : 2 + rng.int(N - 4);
      const s0 = home ? 0 : sea ? (rng.chance(0.35) ? 0 : 2) : rng.chance(0.4) ? 0 : rng.int(5), s1 = home ? FLOORS - 1 : Math.min(FLOORS - 1, rng.chance(0.4) ? FLOORS - 1 : s0 + 2 + rng.int(5));
      const q = ax ? { x0: across, x1: across + 1, z0: at, z1: at + 2 } : { x0: at, x1: at + 2, z0: across, z1: across + 1 };
      if (home) { const g = Math.hypot((q.x0 + q.x1) / 2 - 3.5, (q.z0 + q.z1) / 2 - 3.5); if (g < 3 || g > 8 || dawn && (hits(q, dawn) || !separable([q, dawn], 0, 0, N, N))) continue; }
      const well = Object.assign(q, { bx, bz, s0, n: s1 - s0 + 1, k: 0, ax, flip, well: true, w: q.x1 - q.x0, d: q.z1 - q.z0, area: 2, big: false, rnd: rng.f(), theme: Z.WELL, pool: false, kind: 'well', light: 'normal', ceil: 2.9, lid: 2.9, bed: 0, sea: -0.1, dry: true, vast: false, gal: 0, lap: 0, hum: rng.weighted([[0, 3], [0.5, 2], [1.2, 1]]) });
      well.root = well; BR.line(well, rng, s0); return well;
    }
    return null;
  }
  // Cell in front of a stairwell's door, and the edge between them: [cell x, cell z, west edge?, edge x, edge z]
  const doorstep = w => (w.ax ? [w.x0, w.flip ? w.z1 : w.z0 - 1, 0, w.x0, w.flip ? w.z1 : w.z0] : [w.flip ? w.x1 : w.x0 - 1, w.z0, 1, w.flip ? w.x1 : w.x0, w.z0]);
  BR.doorstep = doorstep;
  // Does a stairwell stand out in the open on this storey: its door on a lawn, or a lawn on two sides of it at least? (else it lies behind the painted sky, which goes on over it)
  BR.stands = r => {
    if (r.stands !== undefined) return r.stands; const s = r.s0 + r.k, X = r.bx * N, Q = r.bz * N, lawn = (x, z) => { const q = BR.roomAt(X + x, Q + z, s); return q.theme === Z.MEADOW; }, d = doorstep(r); if (lawn(d[0], d[1])) return (r.stands = true);
    let n = 0; for (const x of [r.x0 - 1, r.x1]) { let all = true; for (let z = r.z0; z < r.z1; z++) all = all && lawn(x, z); if (all) n++; } for (const z of [r.z0 - 1, r.z1]) { let all = true; for (let x = r.x0; x < r.x1; x++) all = all && lawn(x, z); if (all) n++; } return (r.stands = n > 1);
  };

  function plan(bx, bz) {
    const k0 = key(bx, bz, 0); let P = planCache.get(k0); if (P) return P; if (level > 1) return planCache.set(k0, { bx, bz, st: [], well: null });
    const rng = new Rng(hash(bx, bz, seed)), home = !bx && !bz, st = [], sea = themeAt(bx, bz, 0) === Z.SEA;
    // You wake up in a long room of aligned openings
    const dawn = home && !level ? (rng.int(2) ? { x0: 2, x1: 5, z0: 1, z1: 11 } : { x0: 1, x1: 11, z0: 2, z1: 5 }) : null, lot = lotAt(bx, bz); let well = placeWell(bx, bz, rng, dawn, sea), ramp = null;
    if (well && aloft(bx, bz, well.s0)) { well.s0--; well.n++; }   // one that would begin in the sky of a neighbourhood, and hang there, comes down to the street
    if (lot && !((bx - lot.x0 + bz - lot.z0) & 1)) { const near = well && well.s0 < lot.s0 + lot.n && well.s0 + well.n > lot.s0 ? well : null, first = hash(bx, bz, seed + 4101) & 1 ? 8 : 4, v = [first, 12 - first].find(q => rampFits(q, lot.ax, near)); if (v === undefined) well = null; ramp = { v: v || first, ax: lot.ax }; }   // a stairwell in the way of both places is left out
    P = { bx, bz, st, well };
    const tallRooms = [], fixed = s => { const o = tallRooms.filter(t => t.s0 < s && t.s0 + t.n > s); if (well && s >= well.s0 && s < well.s0 + well.n) o.push(well); if (dawn && s === START) o.push(dawn); return o; };

    for (let s = 0; s < FLOORS; s++) {
      const S = { rooms: [], lines: [], isles: [], cell: new Uint8Array(N * N), cv: new Uint8Array(N * N) }, res = fixed(s), fresh = [], theme = themeAt(bx, bz, s); st.push(S);
      const leaf = (x0, z0, x1, z1, from) => {
        const old = from && from !== dawn, r = old ? Object.assign({}, from, { id: S.rooms.length, k: s - from.s0, root: from }) : { id: S.rooms.length, x0, z0, x1, z1, dawn: from === dawn && !!dawn };
        S.rooms.push(r); if (!old) fresh.push(r); for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) S.cell[x + z * N] = r.id; return r;
      };
      const cutAt = (x0, z0, x1, z1, vert, cut, fa, fb) => {
        if (vert) { fa(x0, z0, x0 + cut, z1); fb(x0 + cut, z0, x1, z1); S.lines.push([0, x0 + cut, z0, z1]); }
        else { fa(x0, z0, x1, z0 + cut); fb(x0, z0 + cut, x1, z1); S.lines.push([1, z0 + cut, x0, x1]); }
      };
      // Room sizes. By count: about 30% small (up to 8 cells, 100 m2), most of them large, a few enormous (over 1000 m2)
      const small = (x0, z0, x1, z1) => {                  // break a patch into little rooms and corridors
        const w = x1 - x0, d = z1 - z0; if ((w * d <= 8 && Math.max(w, d) <= 6) || (w * d <= 18 && rng.chance(Math.min(w, d) > 1 ? 0.55 : 0.3))) return leaf(x0, z0, x1, z1);   // or leave a long corridor
        const vert = w > d || (w === d && rng.chance(0.5)), len = vert ? w : d; cutAt(x0, z0, x1, z1, vert, 1 + rng.int(len - 1), small, small);
      };
      const split = (x0, z0, x1, z1) => {
        const w = x1 - x0, d = z1 - z0, a = w * d, long = Math.max(w, d), short = Math.min(w, d);
        if (a <= 10 || short < 3) return small(x0, z0, x1, z1);
        if (a <= 64 && long <= 11) return rng.chance(a < 20 ? 0.05 : 0.01) ? small(x0, z0, x1, z1) : leaf(x0, z0, x1, z1);
        const vert = w > d * 1.25 ? true : d > w * 1.25 ? false : rng.chance(0.5), len = vert ? w : d;
        const cut = rng.chance(0.075) ? (rng.chance(0.5) ? 2 : len - 2) : clamp(Math.round(len * rng.range(0.38, 0.62)), 3, len - 3);
        cutAt(x0, z0, x1, z1, vert, cut, split, split);
      };
      const around = (x0, z0, x1, z1) => {                 // split a patch that already holds stairwells or rooms from below
        const has = inside(res, x0, z0, x1, z1); if (!has.length) return split(x0, z0, x1, z1);
        const h = has[0]; if (has.length === 1 && h.x0 === x0 && h.x1 === x1 && h.z0 === z0 && h.z1 === z1) return leaf(x0, z0, x1, z1, h);
        const [v, c] = rng.weighted(cutsFor(has, x0, z0, x1, z1).map(q => [q, Math.min(q[1] - (q[0] ? x0 : z0), (q[0] ? x1 : z1) - q[1]) < 3 ? 1 : 12]));
        cutAt(x0, z0, x1, z1, v, c - (v ? x0 : z0), around, around);
      };
      // One room as large as the block, perhaps with a stairwell standing in it like an island
      const whole = from => { leaf(0, 0, N, N, from); for (const o of res) if (o !== from) S.isles.push(leaf(o.x0, o.z0, o.x1, o.z1, o)); };
      const full0 = res.find(r => r.area === N * N), alone = res.every(r => r.well);
      const form = theme === Z.SEA || theme === Z.MEADOW || theme === Z.GARAGE ? 'giant' : home && s === START ? 'mixed' : rng.weighted(theme === Z.FLOOD ? [['mixed', 24], ['giant', 36], ['mostly', 40]] : theme === Z.CAVE ? [['mixed', 26], ['giant', 26], ['mostly', 48]] : theme === Z.VIOLET || theme === Z.WHITE ? [['mixed', 62], ['giant', 8], ['mostly', 30]] : theme === Z.BUREAU ? [['mixed', 34], ['giant', 26], ['mostly', 40]] : [['mixed', 40], ['giant', 17], ['mostly', 43]]);
      let done = false;
      if (full0) { whole(full0); done = true; }
      else if (form === 'giant' && alone) { whole(null); done = true; }
      else if (form !== 'mixed') for (let i = 0; i < 12 && !done; i++) {          // one enormous room beside a strip of others
        const vert = rng.int(2), near = rng.chance(0.5), cut = near ? 4 + rng.int(3) : 10 + rng.int(3), a = near ? cut : 0, b = near ? N : cut, hall = vert ? { x0: a, x1: b, z0: 0, z1: N } : { x0: 0, x1: N, z0: a, z1: b };
        if (res.some(r => hits(r, hall))) continue;
        cutAt(0, 0, N, N, vert, cut, near ? around : leaf, near ? leaf : around); done = true;
      }
      if (!done) around(0, 0, N, N);

      for (const r of fresh) {
        const w = r.x1 - r.x0, d = r.z1 - r.z0, big = w * d > BIG, all = w * d === N * N; let n = 1;
        if (theme === Z.GARAGE) { n = lot.s0 + lot.n - s; Object.assign(r, { decks: true, lot, ramp }); }      // one room through all its storeys, each with its own ceiling
        else if (w * d >= 9 && Math.min(w, d) >= 3 && !r.dawn) {
          const open = theme === Z.MEADOW && town(bx, bz, s), want = Math.max(open ? 2 : 1, rng.weighted(TALL[theme][big ? 0 : 1]));
          for (let q = s + 1; n < want && q < FLOORS; q++, n++) {
            if ((outside(bx, bz, q) && !open) || garage(bx, bz, q)) break;
            if (!big && themeAt(bx, bz, q) !== theme) break;                              // only the enormous halls join two worlds
            const f = fixed(q); if (all ? !f.every(o => o.well) : f.some(o => hits(o, r)) || !separable(f.concat(r), 0, 0, N, N)) break;
          }
        }
        makeRoom(bx, bz, s, rng, r, n, theme); if (n > 1) tallRooms.push(r);
        if (r.dawn) { r.light = 'normal'; r.hum = 0.5; }                                  // a calm, lit place to wake up in
      }
      // Height of the walls in this storey: a room that goes on above has no ceiling here
      for (const r of S.rooms) { r.last = r.k === r.n - 1; r.ceil = r.last || r.decks ? r.lid : RISE; if (r.decks && r.k) BR.line(r, null, s); }
      galleries(S);
    }
    return planCache.set(k0, P);
  }
  BR.wellOf = (bx, bz) => plan(bx, bz).well;

  // Which cells of a storey have a floor (cv: 0 floor, 1 open to below, 2 stairwell). Galleries are extended until the
  // storey is in one piece and more than half of each block border can be walked, which guarantees a way across. Over the
  // sea there is no storey, only a balcony wherever a stairwell comes by.
  function galleries(S) {
    const own = (r, x, z) => S.cell[x + z * N] === r.id, slices = S.rooms.filter(r => r.k > 0 && !r.well);
    const each = (r, fn) => { for (let z = r.z0; z < r.z1; z++) for (let x = r.x0; x < r.x1; x++) if (own(r, x, z)) fn(x, z, x + z * N); };
    for (const r of S.rooms) if (r.well) each(r, (x, z, i) => { S.cv[i] = 2; });
    if (!slices.length) return;
    if (slices[0].theme === Z.SEA || slices[0].theme === Z.MEADOW) {
      each(slices[0], (x, z, i) => { S.cv[i] = 1; });
      for (const w of S.rooms) if (w.well) { const [x, z] = doorstep(w); if (x >= 0 && z >= 0 && x < N && z < N) S.cv[x + z * N] = 0; }
      return;
    }
    if (slices[0].decks) {                                 // a floor from wall to wall, but for the way up from below
      const r = slices[0], q = r.ramp && BR.rampOf(r, r.k - 1); if (q) each(r, (x, z, i) => { const [u, v] = r.ramp.ax ? [z, x] : [x, z]; if (u >= q.h0 && u < q.h1 && v >= q.v0 && v < q.v1) S.cv[i] = 1; }); return;
    }
    const lay = () => { for (const r of slices) each(r, (x, z, i) => { S.cv[i] = (r.gal & 1 && x === r.x0) || (r.gal & 2 && x === r.x1 - 1) || (r.gal & 4 && z === r.z0) || (r.gal & 8 && z === r.z1 - 1) ? 0 : 1; }); for (const w of S.isles) { const [x, z] = doorstep(w); if (x >= 0 && z >= 0 && x < N && z < N && S.cv[x + z * N] === 1) S.cv[x + z * N] = 0; } };
    lay();
    for (const [bit, side, at] of [[1, r => r.x0 === 0, i => i * N], [2, r => r.x1 === N, i => N - 1 + i * N], [4, r => r.z0 === 0, i => i], [8, r => r.z1 === N, i => i + (N - 1) * N]]) {
      let free = 0; for (let i = 0; i < N; i++) if (!S.cv[at(i)]) free++;
      if (free <= N / 2) { for (const r of slices) if (side(r)) r.gal |= bit; lay(); }
    }
    const pieces = () => { const seen = new Uint8Array(N * N), first = S.cv.indexOf(0), stack = [first]; seen[first] = 1; let left = S.cv.reduce((n, v) => n + (v ? 0 : 1), -1); while (stack.length) { const i = stack.pop(), x = i % N; for (const [j, ok] of [[i - 1, x > 0], [i + 1, x < N - 1], [i - N, i >= N], [i + N, i < N * N - N]]) if (ok && !S.cv[j] && !seen[j]) { seen[j] = 1; left--; stack.push(j); } } return left; };
    if (pieces() > 0) { for (const r of slices) r.gal = 15; lay(); }
    // a stairwell standing alone in a hall gets a bridge to the nearest gallery
    if (S.isles.length && pieces() > 0) for (const w of S.isles) { let [x, z] = doorstep(w); const dx = w.ax ? 0 : w.flip ? 1 : -1, dz = w.ax ? (w.flip ? 1 : -1) : 0; while (x >= 0 && z >= 0 && x < N && z < N && !(S.cv[x + z * N] === 2)) { S.cv[x + z * N] = 0; x += dx; z += dz; } }
  }

  // Where the flights of a tall room are, in floor samples: the 16-long strip, split 3 landing + 10 stairs + 3 landing.
  // From a flooded floor the lowest flight starts further out, under water.
  function flightBox(r) {
    const q = r.steps, along = q.side < 2, a = ((along ? r.z0 : r.x0) + q.row) * SUB, c = q.side === 0 ? (r.x0 + 1) * SUB : q.side === 1 ? (r.x1 - 1) * SUB - q.wide : q.side === 2 ? (r.z0 + 1) * SUB : (r.z1 - 1) * SUB - q.wide;
    const box = (u, v) => (along ? { x0: c, x1: c + q.wide, z0: a + u, z1: a + v } : { x0: a + u, x1: a + v, z0: c, z1: c + q.wide }), wet = r.k === 0 && r.root.bed < -0.5;
    return { all: box(0, 16), run: wet ? (q.dir ? box(3, 16) : box(0, 13)) : box(3, 13), low: q.dir ? box(13, 16) : box(0, 3), high: q.dir ? box(0, 3) : box(13, 16), dir: (along ? 2 : 0) + q.dir };
  }
  BR.flightBox = flightBox;

  // Great halls and the sea run on from block to block, and so does a neighbourhood, but not into one that lies a storey lower or higher
  const onward = (a, b) => a.vast && b.vast && a.theme === b.theme && (a.theme !== Z.MEADOW || a.s0 === b.s0) && a.style === b.style && a.lang === b.lang;
  // Does this great hall simply go on in the next block? (side: 0 west, 1 east, 2 north, 3 south; i: row or column)
  function runsOn(L, r, side, i) {
    if (!r.vast || [r.x0 > 0, r.x1 < N, r.z0 > 0, r.z1 < N][side]) return false;
    const bx = L.bx + [-1, 1, 0, 0][side], bz = L.bz + [0, 0, -1, 1][side]; if (themeAt(bx, bz, L.s) !== r.theme) return false;
    const S = plan(bx, bz).st[L.s], q = S.rooms[S.cell[side === 0 ? N - 1 + i * N : side === 1 ? i * N : side === 2 ? i + (N - 1) * N : i]]; return onward(q, r);
  }

  // ---- floors under water ----------------------------------------------------------------------
  // limit: how far down a floor may go before it meets the ceiling below
  function bed(L, rng, r, limit) {
    const P = PLACES[r.theme]; if (!P.deep || r.dry) { r.root.bed = r.bed = 0; return; }
    const floor = y => Math.max(y, -(limit - 0.1)), y = floor(P.deep); r.root.bed = r.bed = y;
    const set = (sx, sz, v, pit) => { const i = sx + sz * NS; L.h[i] = v; L.pit[i] = pit; };
    each(L, r, (x, z) => { for (let b = 0; b < SUB; b++) for (let a = 0; a < SUB; a++) set(x * SUB + a, z * SUB + b, y, r.theme === Z.SEA ? 1 : 0); });
    if (r.theme === Z.FLOOD && r.cols) {
      // Between the pillars the shelf breaks off: 1 waist-deep to over your head, 2 a pit with no bottom in sight
      const gap = (u, v) => { const n = noise((L.gx / 2 + u) * 0.42, (L.gz / 2 + v) * 0.42, seed + 88 + L.s), h = hash01(L.gx / 2 + u, L.gz / 2 + v, seed + 89 + L.s); return n + (h - 0.5) * 0.34 > 0.565 ? 2 : n < 0.36 && h > 0.25 ? 1 : 0; };
      const mid = floor(-2.35), pit = floor(-3.2), lv = [y, mid, pit], stairs_ = r.steps ? flightBox(r).all : null;
      // How deep a pit really is, in metres, on any storey: it goes down past the rooms below, which lie somewhere else. L.h only says how far one sees into it from above, down to a black lid
      const chasm = (u, v) => 17 + Math.floor(clamp((noise((L.gx / 2 + u) * 0.31, (L.gz / 2 + v) * 0.31, seed + 90 + L.s) - 0.2) * 1.7, 0, 0.99) * 10);
      for (let v = r.z0 >> 1; v < (r.z1 + 1) >> 1; v++) for (let u = r.x0 >> 1; u < (r.x1 + 1) >> 1; u++) {
        const g = gap(u, v); if (!g) continue; const join = [gap(u - 1, v) === g, gap(u + 1, v) === g, gap(u, v - 1) === g, gap(u, v + 1) === g];
        for (let b = 0; b < 8; b++) for (let a = 0; a < 8; a++) {
          const sx = u * 8 + a, sz = v * 8 + b, cx = sx >> 2, cz = sz >> 2;
          if (cx < r.x0 || cz < r.z0 || cx >= r.x1 || cz >= r.z1 || L.cell[cx + cz * N] !== r.id) continue;
          if ((cx === r.x0 && !runsOn(L, r, 0, cz)) || (cx === r.x1 - 1 && !runsOn(L, r, 1, cz)) || (cz === r.z0 && !runsOn(L, r, 2, cx)) || (cz === r.z1 - 1 && !runsOn(L, r, 3, cx))) continue;   // keep a shelf along the walls
          const ea = Math.min(a, 7 - a), eb = Math.min(b, 7 - b), w = a < 4 ? 0 : 1, n = b < 4 ? 2 : 3;
          if ((ea < 1 && !join[w]) || (eb < 1 && !join[n]) || (ea < 2 && eb < 2)) continue;
          if (stairs_ && hits({ x0: sx, x1: sx + 1, z0: sz, z1: sz + 1 }, stairs_)) continue;   // a staircase of stone stands on the shelf, not over a pit
          set(sx, sz, lv[g], g === 2 ? chasm(u, v) : 0);
        }
      }
      // Stubs and corners less than three tiles wide would look like blots of ink in the water: there it is shelf, and the brink runs straight.
      // Beyond the edge of the block nothing is known yet, so there it counts as pit
      { const deep = (x, z) => x < 0 || z < 0 || x >= NS || z >= NS || L.pit[x + z * NS] > 0, whole = (x, z) => { for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (!deep(x + a, z + b)) return false; return true; }, thin = [];
        for (let z = r.z0 * SUB; z < r.z1 * SUB; z++) for (let x = r.x0 * SUB; x < r.x1 * SUB; x++) if (L.pit[x + z * NS] > 0 && L.cell[(x >> 2) + (z >> 2) * N] === r.id) { let ok = false; for (let b = -1; b <= 1 && !ok; b++) for (let a = -1; a <= 1 && !ok; a++) ok = whole(x + a, z + b); if (!ok) thin.push([x, z]); }
        for (const [x, z] of thin) set(x, z, y, 0); }
    } else if (r.theme === Z.CAVE && r.kind === 'cavern' && limit > 1.9) {                // deep water under the skylight
      const deep = floor(-3.4), w = r.ax ? r.w : r.d, m = Math.max(2, Math.round(w * 0.24)) * SUB, q = r.steps;
      each(L, r, (x, z) => { for (let b = 0; b < SUB; b++) for (let a = 0; a < SUB; a++) {
        const sx = x * SUB + a, sz = z * SUB + b, u = r.ax ? sx - r.x0 * SUB : sz - r.z0 * SUB, v = r.ax ? sz - r.z0 * SUB : sx - r.x0 * SUB, W = w * SUB, D = (r.ax ? r.d : r.w) * SUB;
        if (u >= m && u < W - m && v >= 5 && v < D - 5 && !(q && hits({ x0: sx, x1: sx + 1, z0: sz, z1: sz + 1 }, flightBox(r).all))) set(sx, sz, deep, 0);
      } });
    }
  }

  // ---- walls -----------------------------------------------------------------------------------
  const each = (L, r, fn) => { for (let z = r.z0; z < r.z1; z++) for (let x = r.x0; x < r.x1; x++) if (L.cell[x + z * N] === r.id) fn(x, z); };
  BR.eachCell = each;

  // Doors between Level 0 and the water are rare. The border between two blocks of different worlds stays shut when there
  // is a way around it through the two blocks beside them, counting only borders that rank higher (same world, or a larger
  // random number). Whatever is shut can be bypassed that way, step by step, so nothing gets cut off.
  function shut(bx, bz, axis, s) {
    const world = (x, z) => { const G = garage(x, z, s); if (G) return -2e9 - G.id; const D = region(x, z, s); return D.pool ? D.i * 4096 + D.j : -1e9; };
    const rank = (x, z, ax) => { const a = ax ? x : x - 1, b = ax ? z - 1 : z; return dead(a, b, s) || dead(x, z, s) ? -1 : world(a, b) === world(x, z) ? 2 : hash01(x * 2 + ax, z, seed + 61 + s); };
    const own = rank(bx, bz, axis); if (own === 2) return false; if (own < 0) return true;
    const over = (...e) => e.every(([x, z, ax]) => rank(x, z, ax) > own);
    return axis ? over([bx + 1, bz, 1], [bx + 1, bz, 0], [bx + 1, bz - 1, 0]) || over([bx - 1, bz, 1], [bx, bz, 0], [bx, bz - 1, 0])
      : over([bx, bz + 1, 0], [bx, bz + 1, 1], [bx - 1, bz + 1, 1]) || over([bx, bz - 1, 0], [bx, bz, 1], [bx - 1, bz, 1]);
  }

  const KINDS = { [Z.YELLOW]: [[E.PORTAL, 6], [E.DOOR, 2.2], [E.WIDE, 1.6]], [Z.FLOOD]: [[E.DOOR, 3], [E.WIDE, 3]], [Z.SEA]: [[E.DOOR, 1]], [Z.CAVE]: [[E.ARCH, 1]], [Z.MINT]: [[E.WIDE, 3], [E.ARCH, 1.4]], [Z.VIOLET]: [[E.ARCH, 3], [E.DOOR, 2]], [Z.NIGHT]: [[E.WIDE, 2], [E.DOOR, 2]], [Z.WHITE]: [[E.ARCH, 3], [E.DOOR, 1.4]], [Z.MEADOW]: [[E.TUNNEL, 1]], [Z.GARAGE]: [[E.DOOR, 1]], [Z.BUREAU]: [[E.WIDE, 5], [E.DOOR, 2]] };
  function opening(A, B, rng) {
    if (A.kind === 'tunnel' || B.kind === 'tunnel' || A.theme === Z.MEADOW || B.theme === Z.MEADOW) return E.TUNNEL;
    if (A.theme !== B.theme) return E.DOOR;
    const k = rng.weighted(KINDS[A.theme]); return k === E.PORTAL && A.ceil !== B.ceil ? E.WIDE : k;
  }

  // Decide the openings along a shared line. If any part of it has floor on both sides, at least one passable gap is
  // guaranteed (unless the line may stay shut), which is what keeps the whole infinite maze connected.
  function connect(edges, rng, closed) {
    const groups = [];
    for (const e of edges) {
      const g = groups[groups.length - 1];
      if (g && g[0].a === e.a && g[0].b === e.b) g.push(e); else groups.push([e]);
      e.set(E.WALL);
    }
    const fit = groups.filter(g => g.some(e => e.ok)), same = fit.filter(g => g[0].a.theme === g[0].b.theme), must = closed || !fit.length ? null : rng.pick(same.length ? same : fit);
    for (const g of groups) {
      const A = g[0].a, B = g[0].b, yy = A.theme === Z.YELLOW && B.theme === Z.YELLOW, alike = A.theme === B.theme, ok = g.filter(e => e.ok), used = new Set(), hole = A.kind === 'tunnel' || B.kind === 'tunnel';
      if (A.well || B.well) continue;
      const wild = A.theme === Z.MEADOW || B.theme === Z.MEADOW;
      if (ok.length && (g === must || rng.chance(alike ? 0.62 : wild ? 0.3 : 0.03))) {
        if (yy && !hole && A.n + B.n === 2 && A.ceil === B.ceil && !A.dawn && !B.dawn && rng.chance(0.3)) {        // no wall to speak of, only pieces of one
          for (const e of g) e.set(rng.weighted([[E.OPEN, 5], [E.HALF_A, 1], [E.HALF_B, 1], [E.WALL, 2.4], [E.PORTAL, 1]]));
          rng.pick(g).set(E.OPEN);
          continue;
        }
        let n = 1 + (alike && !hole && ok.length > 2 && rng.chance(0.45) ? 1 : 0) + (alike && !hole && ok.length > 4 && rng.chance(0.5) ? 1 : 0);
        const kind = opening(A, B, rng);
        while (n-- > 0) { const e = rng.pick(ok); if (!used.has(e)) { used.add(e); e.set(kind); } }
      }
      if (hole) continue;
      if (wild) { if (A.theme !== B.theme && (A.town || B.town)) for (const e of g) if (!e.ok && e.ledge) { if (rng.chance(0.10)) e.set(E.HOLE); else if (rng.chance(0.04)) e.set(E.LEAP); } continue; }   // small windows high up in the painted sky, and now and then a door
      const pw = yy ? 0.055 : alike ? (A.theme === Z.FLOOD ? 0.05 : 0.02) : 0;             // square holes through the wall
      for (const e of g) if (!used.has(e) && rng.chance(e.ok ? pw : A.theme === Z.SEA || B.theme === Z.SEA ? 0.16 : 0.22)) e.set(E.HOLE);   // and many looking out over the tall halls
      if (A.theme === Z.SEA || B.theme === Z.SEA) for (const e of g) if (!e.ok && e.ledge && rng.chance(0.07)) e.set(E.LEAP);               // a doorway five metres above the water
    }
  }

  function interior(L, rng, r) {
    const X = (x, z, t) => { L.ex[x + z * M1] = t; }, H = (x, z, t) => { L.ez[x + z * N] = t; }, own = (x, z) => x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1 && L.cell[x + z * N] === r.id;
    if (r.n > 1) {                                         // parapets along the galleries, open where the stairs land
      if (r.k === 0 || r.well) return;
      each(L, r, (x, z) => { const i = x + z * N; if (own(x - 1, z) && L.cv[i] !== L.cv[i - 1]) X(x, z, E.RAIL); if (own(x, z - 1) && L.cv[i] !== L.cv[i - N]) H(x, z, E.RAIL); });
      if (r.ramp) { const q = BR.rampOf(r, r.k - 1), u = q.up > 0 ? q.h1 : q.h0; for (let v = q.v0; v < q.v1; v++) if (r.ramp.ax) H(v, u, E.OPEN); else X(u, v, E.OPEN); }
      if (r.steps) {
        const q = r.steps, open = row => { if (q.side < 2) X(q.side ? r.x1 - 1 : r.x0 + 1, r.z0 + row, E.OPEN); else H(r.x0 + row, q.side === 3 ? r.z1 - 1 : r.z0 + 1, E.OPEN); };
        open(q.dir ? q.row : q.row + 3); if (!r.last) open(q.dir ? q.row + 3 : q.row);
      }
      return;
    }
    if (r.kind === 'nave') {                               // walls one behind the other, all open in the same place
      const along = r.ax, w = along ? r.w : r.d, len = along ? r.d : r.w, c = along ? r.x0 : r.z0, a = along ? r.z0 : r.x0, lanes = []; for (let i = w > 5 ? 1 : w >> 1; i < w; i += 3) lanes.push(i);
      for (let u = 1; u < len; u++) {
        const skip = !r.dawn && rng.chance(0.12);
        for (let v = 0; v < w; v++) { const t = lanes.includes(v) ? E.PORTAL : skip ? E.OPEN : rng.chance(r.dawn ? 0.06 : 0.14) ? rng.pick([E.OPEN, E.PORTAL]) : E.WALL; if (along) { if (own(c + v, a + u) && own(c + v, a + u - 1)) H(c + v, a + u, t); } else if (own(a + u, c + v) && own(a + u - 1, c + v)) X(a + u, c + v, t); }
      }
      joinUp(L, rng, r, [E.PORTAL]);
    } else if (r.kind === 'stubs') {                       // an open floor with stretches of wall left standing
      for (let i = Math.max(2, Math.round(r.area / 6.5)); i > 0; i--) {
        const vert = rng.chance(0.5), n = 1 + rng.int(3), t0 = rng.weighted([[E.WALL, 6], [E.HALF_A, 1], [E.HALF_B, 1]]); let x = r.x0 + rng.int(r.w), z = r.z0 + rng.int(r.d);
        for (let k = 0; k < n; k++) { if (own(x, z) && (vert ? own(x - 1, z) : own(x, z - 1))) (vert ? X : H)(x, z, n > 1 ? E.WALL : t0); if (vert) z++; else x++; }
      }
      joinUp(L, rng, r, [E.OPEN, E.PORTAL]);
    } else if (r.kind === 'maze') {
      each(L, r, (x, z) => { for (const [f, ok] of [[X, own(x - 1, z)], [H, own(x, z - 1)]]) if (ok) f(x, z, rng.chance(0.34) ? rng.pick([E.OPEN, E.OPEN, E.HALF_A, E.HALF_B, E.PORTAL]) : E.WALL); });
      joinUp(L, rng, r, [E.OPEN, E.OPEN, E.PORTAL]);
    } else if (r.theme === Z.CAVE && r.kind === 'pool' && r.area > 2) {
      each(L, r, (x, z) => { for (const [f, ok] of [[X, own(x - 1, z)], [H, own(x, z - 1)]]) if (ok) f(x, z, rng.chance(r.w > 1 && r.d > 1 ? 0.6 : 0.4) ? E.ARCH : E.OPEN); });
    }
  }

  // Knock through walls until every cell of the room is reachable
  function joinUp(L, rng, r, types) {
    const seen = new Uint8Array(N * N), stack = [[r.x0, r.z0]]; seen[r.x0 + r.z0 * N] = 1;
    let left = r.area - 1;
    for (;;) {
      while (stack.length) {
        const [x, z] = stack.pop();
        const go = (nx, nz, t) => { if (PASS[t] && !seen[nx + nz * N]) { seen[nx + nz * N] = 1; left--; stack.push([nx, nz]); } };
        if (x > r.x0) go(x - 1, z, L.ex[x + z * M1]);
        if (x < r.x1 - 1) go(x + 1, z, L.ex[x + 1 + z * M1]);
        if (z > r.z0) go(x, z - 1, L.ez[x + z * N]);
        if (z < r.z1 - 1) go(x, z + 1, L.ez[x + (z + 1) * N]);
      }
      if (left <= 0) return;
      const cand = [];
      for (let z = r.z0; z < r.z1; z++) for (let x = r.x0; x < r.x1; x++) {
        const s = seen[x + z * N];
        if (x > r.x0 && seen[x - 1 + z * N] !== s) cand.push([L.ex, x + z * M1, s ? [x - 1, z] : [x, z]]);
        if (z > r.z0 && seen[x + (z - 1) * N] !== s) cand.push([L.ez, x + z * N, s ? [x, z - 1] : [x, z]]);
      }
      const [arr, i, c] = rng.pick(cand);
      arr[i] = rng.pick(types); seen[c[0] + c[1] * N] = 1; left--; stack.push(c);
    }
  }

  // The same for a whole storey of the block: galleries and stairwells can cut off rooms the dividing lines alone would join
  function joinStorey(L, rng) {
    const seen = new Uint8Array(N * N), first = L.cv.indexOf(0); if (first < 0) return; const stack = [first]; seen[first] = 1;
    const near = i => { const x = i % N, z = (i / N) | 0; return [[i - 1, x > 0, L.ex, x + z * M1], [i + 1, x < N - 1, L.ex, x + 1 + z * M1], [i - N, z > 0, L.ez, i], [i + N, z < N - 1, L.ez, i + N]]; };
    for (;;) {
      while (stack.length) for (const [j, ok, arr, e] of near(stack.pop())) if (ok && !L.cv[j] && !seen[j] && PASS[arr[e]]) { seen[j] = 1; stack.push(j); }
      const cand = []; for (let i = 0; i < N * N; i++) if (seen[i]) for (const [j, ok, arr, e] of near(i)) if (ok && !L.cv[j] && !seen[j]) cand.push([j, arr, e, i]);
      if (!cand.length) return;
      const best = cand.filter(c => L.rooms[L.cell[c[3]]].kind !== 'tunnel' && L.rooms[L.cell[c[0]]].kind !== 'tunnel'), [j, arr, e, i] = rng.pick(best.length ? best : cand), a = L.rooms[L.cell[i]], b = L.rooms[L.cell[j]];
      arr[e] = a === b ? E.OPEN : opening(a, b, rng); seen[j] = 1; stack.push(j);
    }
  }

  // ---- stairs between the storeys --------------------------------------------------------------
  // Everything you can stand on besides the floors: { x0, z0, x1, z1 } in metres, from height y0 to y1 climbing towards
  // dir (0 +x, 1 -x, 2 +z, 3 -z). solid: down to the ground; t: thickness if not; guard: has parapets, you cannot fall off by mistake
  const fill = (arr, b, v) => { for (let z = b.z0; z < b.z1; z++) for (let x = b.x0; x < b.x1; x++) arr[x + z * NS] = v; };
  const metres = b => ({ x0: b.x0 * SUBM, z0: b.z0 * SUBM, x1: b.x1 * SUBM, z1: b.z1 * SUBM });
  function stairs(L, r) {
    const put = (b, y0, y1, dir, kind, o) => L.walks.push(Object.assign(metres(b), { y0, y1, dir, kind, room: r.id, t: 0.42, solid: false, guard: true, stone: true }, o));
    if (r.well) {                                          // landing (2 samples), five of stairs, half landing (1), and back up the other lane
      const box = (u, v, c, e) => { const lo = r.flip ? 8 - v : u, hi = r.flip ? 8 - u : v; return r.ax ? { x0: r.x0 * SUB + c, x1: r.x0 * SUB + e, z0: r.z0 * SUB + lo, z1: r.z0 * SUB + hi } : { x0: r.x0 * SUB + lo, x1: r.x0 * SUB + hi, z0: r.z0 * SUB + c, z1: r.z0 * SUB + e }; };
      const d = r.ax ? 2 : 0;
      if (r.k > 0) fill(L.h, box(2, 8, 0, 4), VOID);
      if (!r.last) { put(box(2, 7, 0, 2), 0, RISE / 2, d + r.flip, 'well', { solid: r.k === 0 }); put(box(7, 8, 0, 4), RISE / 2, RISE / 2, d, 'half'); put(box(2, 7, 2, 4), RISE / 2, RISE, d + 1 - r.flip, 'well'); }
      // The parapets between the two lanes, in short stretches that climb with the stairs; above them the well is open
      for (const o of [r.last ? null : 0, r.k > 0 ? -RISE : null]) if (o !== null) for (let u = 2; u < 7; u += 0.5) for (const back of [0, 1]) {
        const m = metres(box(u, u + 0.5, 2, 2)), t = (u - 1.75) / 5, y = o + RISE / 2 * (back ? 2 - t : t); L.bars.push(Object.assign(r.ax ? { x0: m.x0 - 0.13, z0: m.z0, x1: m.x0 + 0.13, z1: m.z1 } : { x0: m.x0, z0: m.z0 - 0.13, x1: m.x1, z1: m.z0 + 0.13 }, { y0: !back && r.k === 0 && !o ? -99 : y - 0.56, y1: y + 0.8, rail: true }));
      }
      const [x, z, west, ex, ez] = doorstep(r);
      if (x >= 0 && z >= 0 && x < N && z < N && !L.cv[x + z * N]) { if (west) L.ex[ex + ez * M1] = E.DOOR; else L.ez[ex + ez * N] = E.DOOR; }
      L.wells.push({ x0: r.x0 * CELL, x1: r.x1 * CELL, z0: r.z0 * CELL, z1: r.z1 * CELL, ax: r.ax, flip: r.flip, last: r.last, k: r.k, room: r.id });
      return;
    }
    if (r.ramp && !r.last) {                               // in two halves, one to a chunk, with a parapet on both sides
      const q = BR.rampOf(r, r.k), ax = r.ramp.ax, box = (u0, u1, v0, v1) => (ax ? { x0: v0, x1: v1, z0: u0, z1: u1 } : { x0: u0, x1: u1, z0: v0, z1: v1 }), at = u => RISE * (q.up > 0 ? u - q.u0 : q.u1 - u) / (q.u1 - q.u0);
      for (const [a, b] of [[q.u0, 8], [8, q.u1]]) { const m = box(a * SUB, b * SUB, q.v0 * SUB, q.v1 * SUB), y = [at(a), at(b)]; put(m, Math.min(...y), Math.max(...y), q.dir, 'ramp', { solid: true }); }
      for (let u = q.u0; u < q.u1; u += 0.25) for (const [a, b] of [[q.v0, q.v0 + 0.2 / CELL], [q.v1 - 0.2 / CELL, q.v1]]) { const m = box(u * CELL, (u + 0.25) * CELL, a * CELL, b * CELL), y = Math.max(at(u), at(u + 0.25)); L.bars.push(Object.assign(m, { y0: -99, y1: y + 0.9, rail: true })); }
    }
    if (!r.steps) return;
    const b = flightBox(r);
    if (r.k > 0) fill(L.h, b.high, 0);
    if (!r.last) { if (r.k > 0) fill(L.h, b.low, 0); put(b.run, r.k === 0 ? r.bed : 0, RISE, b.dir, 'flight', { solid: r.k === 0 }); }
  }

  // ---- one storey ------------------------------------------------------------------------------
  function base(bx, bz, s) {
    const k = key(bx, bz, s); let L = baseCache.get(k); if (L) return L; if (level > 1) return baseCache.set(k, (level > 2 ? BR.terminal : BR.metro).base(bx, bz, s));
    const P = plan(bx, bz), S = P.st[s], above = P.st[s + 1], below = P.st[s - 1], rng = new Rng(hash(bx, bz, seed + 300 + s));
    L = {
      bx, bz, s, gx: bx * N, gz: bz * N, rooms: S.rooms, cell: S.cell, cv: S.cv, cel: new Float32Array(N * N),
      ex: new Uint8Array(M1 * N), ez: new Uint8Array(N * M1), h: new Float32Array(NS * NS), pit: new Uint8Array(NS * NS), walks: [], bars: [], wells: [],
    };
    for (let i = 0; i < N * N; i++) {
      const r = L.rooms[L.cell[i]]; L.cel[i] = r.last ? r.ceil : r.decks ? (above.cv[i] === 1 ? HIGH : r.ceil) : r.well || above.cv[i] ? HIGH : RISE - SLAB;
      if (L.cv[i] === 1) for (let b = 0; b < SUB; b++) for (let a = 0; a < SUB; a++) L.h[(i % N) * SUB + a + (((i / N) | 0) * SUB + b) * NS] = VOID;
    }
    for (const r of L.rooms) {
      if (r.k === 0 && !r.well) { let lid = 0; if (below) each(L, r, (x, z) => { lid = Math.max(lid, below.rooms[below.cell[x + z * N]].ceil); }); bed(L, rng, r, below ? RISE - lid : 99); }
      else if (!r.well) r.bed = r.root.bed;
      interior(L, rng, r);
    }
    for (const [axis, at, a, b] of S.lines) {
      const list = [];
      for (let i = a; i < b; i++) {
        const idx = axis ? i + at * N : at + i * N, prev = axis ? idx - N : idx - 1, arr = axis ? L.ez : L.ex, e = axis ? idx : at + i * M1;
        list.push({ a: L.rooms[L.cell[prev]], b: L.rooms[L.cell[idx]], ok: !L.cv[prev] && !L.cv[idx], set: t => { arr[e] = t; } });
      }
      connect(list, rng);
    }
    for (const r of S.isles) {                             // walls around a stairwell that stands in the middle of a hall
      for (let z = r.z0; z < r.z1; z++) { if (r.x0 > 0) L.ex[r.x0 + z * M1] = E.WALL; if (r.x1 < N) L.ex[r.x1 + z * M1] = E.WALL; }
      for (let x = r.x0; x < r.x1; x++) { if (r.z0 > 0) L.ez[x + r.z0 * N] = E.WALL; if (r.z1 < N) L.ez[x + r.z1 * N] = E.WALL; }
    }
    for (const r of L.rooms) stairs(L, r);
    joinStorey(L, rng);
    return baseCache.set(k, L);
  }

  // ---- between blocks --------------------------------------------------------------------------
  // The two walkways that cross each sea from wall to wall, as world cells: { x: column of the one along z, z: row of the
  // one along x }. In the sea below the start they pass the door of the stone tower.
  function trunks(bx, bz) {
    const D = region(bx, bz, 0), k = 'sea' + D.i + ',' + D.j; let t = miscCache.get(k); if (t) return t;
    const cx = Math.round(D.px), cz = Math.round(D.pz), r = new Rng(hash(D.i, D.j, seed + 701)); let x = 5 + r.int(6), z = 5 + r.int(6);
    const w = plan(cx, cz).well; if (w && w.s0 === 0) { const [a, b] = doorstep(w), away = (v, lo) => clamp(v + (v < 8 ? 5 : -5), lo, N - 1 - lo); if (w.ax) { z = b; x = away(w.x0, 2); } else { x = a; z = away(w.z0, 2); } }
    return miscCache.set(k, { x: cx * N + x, z: cz * N + z, cx, cz, turn: r.int(4), D });
  }
  BR.trunks = trunks;

  function border(bx, bz, axis, s) {                       // the N edges between a block and its west (0) or north (1) neighbour
    const k = key(bx, bz, s) * 2 + axis; let out = borderCache.get(k); if (out) return out;
    const ax = axis ? bx : bx - 1, az = axis ? bz - 1 : bz, A = base(ax, az, s), B = base(bx, bz, s), list = []; out = new Uint8Array(N);
    let wide = false; const sea = s === 0 && (themeAt(ax, az, 0) === Z.SEA) !== (themeAt(bx, bz, 0) === Z.SEA), T = sea ? trunks(themeAt(bx, bz, 0) === Z.SEA ? bx : ax, themeAt(bx, bz, 0) === Z.SEA ? bz : az) : null;
    for (let i = 0; i < N; i++) {
      const p = axis ? i + (N - 1) * N : N - 1 + i * N, q = axis ? i : i * N, a = A.rooms[A.cell[p]], b = B.rooms[B.cell[q]];
      if (onward(a, b)) { out[i] = !A.cv[p] !== !B.cv[q] && A.cv[p] !== 2 && B.cv[q] !== 2 ? E.RAIL : E.OPEN; wide = true; continue; }     // a balcony may end just there: it keeps its parapet
      list.push({ a, b, ok: !A.cv[p] && !B.cv[q], ledge: !A.cv[p] !== !B.cv[q] && A.cv[p] !== 2 && B.cv[q] !== 2, trunk: T && (axis ? A.gx + i === T.x : A.gz + i === T.z), i, set: t => { out[i] = t; } });
    }
    const rng = new Rng(hash(bx, bz, seed + 101 + axis + s * 7)), gate = list.find(e => e.trunk && e.ok && !e.a.well && !e.b.well);
    connect(list, rng, wide || !!gate || shut(bx, bz, axis, s)); if (gate) gate.set(E.DOOR);       // a walkway always ends at a door
    return borderCache.set(k, out);
  }

  // ---- all of it -------------------------------------------------------------------------------
  BR.borderAt = border;
  function full(bx, bz, s) {
    const k = key(bx, bz, s); let L = fullCache.get(k); if (L) return L;
    const B = base(bx, bz, s);
    L = Object.assign({}, B, { ex: B.ex.slice(), ez: B.ez.slice(), h: B.h, walks: B.walks.slice(), lamps: [], pillars: [], trims: [], inks: [], props: [], solids: [], meadow: null, sea: null });
    if (level < 2) { const w = border(bx, bz, 0, s), n = border(bx, bz, 1, s), e = border(bx + 1, bz, 0, s), o = border(bx, bz + 1, 1, s);
    for (let i = 0; i < N; i++) { L.ex[i * M1] = w[i]; L.ex[N + i * M1] = e[i]; L.ez[i] = n[i]; L.ez[i + N * N] = o[i]; } }
    L.near = side => base(bx + [-1, 1, 0, 0][side], bz + [0, 0, -1, 1][side], s);
    BR.dress(L, new Rng(hash(bx, bz, seed + 500 + s)));
    // what can be walked on and what is in the way, by cell
    const bin = list => { const o = new Array(N * N).fill(null); for (const q of list) if (q.x1 > 0 && q.z1 > 0 && q.x0 < SIDE && q.z0 < SIDE) for (let z = Math.max(0, Math.floor(q.z0 / CELL)); z <= Math.min(N - 1, Math.floor(q.z1 / CELL)); z++) for (let x = Math.max(0, Math.floor(q.x0 / CELL)); x <= Math.min(N - 1, Math.floor(q.x1 / CELL)); x++) (o[x + z * N] || (o[x + z * N] = [])).push(q); return o; };
    L.bins = bin(L.walks);
    L.hits = bin(L.solids.concat(L.pillars.map(q => ({ x0: q.x - q.s, z0: q.z - q.s, x1: q.x + q.s, z1: q.z + q.s, y0: -99, y1: 99, round: q.round })), L.bars));
    return fullCache.set(k, L);
  }

  // Everything that shines into a storey: its own lamps, and those under the roof of the tall halls
  function shine(bx, bz, s) {
    const k = key(bx, bz, s); let out = shineCache.get(k); if (out) return out;
    const B = full(bx, bz, s); out = B.lamps.slice();
    for (const r of B.rooms) if (r.n > 1 && !r.well && !r.decks) for (let q = r.s0; q < r.s0 + r.n; q++) {
      if (q === s || (q > s ? q < r.s0 + r.n - 1 : true)) continue;
      const O = full(bx, bz, q), near = O.lamps.filter(l => l.on && l.lofty && O.rooms[l.room].root === r.root), y = (q - s) * RISE, sum = new Map();   // from this far below, two by two lamps are as good as one
      for (const l of near) { const c = Math.floor(l.x / CELL / 2) + Math.floor(l.z / CELL / 2) * 64, g = sum.get(c); if (g) { g.x += l.x * l.i; g.z += l.z * l.i; g.i += l.i; } else sum.set(c, Object.assign({}, l, { x: l.x * l.i, z: l.z * l.i, y: l.y + y, hw: 1.8, hd: 1.8, room: r.id, far: q - s })); }
      for (const g of sum.values()) { g.x /= g.i; g.z /= g.i; out.push(g); }
    }
    return shineCache.set(k, out);
  }

  // ---- Saturn ----------------------------------------------------------------------------------
  // In the whole maze a single window looks out on Saturn. It is in a dark room of Level 0, a few blocks from where you
  // wake up, on any floor: three cells of blank wall with open floor before them. Found from the bare plan of the rooms, so
  // that dress.js can ask for it while it furnishes a block
  let found = null; const INX = [1, -1, 0, 0], INZ = [0, 0, 1, -1];
  function saturnIn(bx, bz, s, late) {
    const L = base(bx, bz, s), out = [];
    for (const r of L.rooms) {
      if (r.n !== 1 || r.well || r.theme !== Z.YELLOW || r.dawn || r.light === 'black' || r.walls[0][1] !== BR.T.PAPER || !(r.kind === 'plain' || (late && (r.kind === 'columns' || r.kind === 'stubs')))) continue;
      for (let d = 0; d < 4; d++) {
        const v = d < 2, deep = v ? r.w : r.d, line = [r.x0, r.x1, r.z0, r.z1][d]; if (deep < 2 || line === 0 || line === N) continue;
        const cell = (u, k) => (v ? [d ? r.x1 - 1 - k : r.x0 + k, u] : [u, d === 3 ? r.z1 - 1 - k : r.z0 + k]), side = (x, z, e) => (e === 0 ? L.ex[x + z * M1] : e === 1 ? L.ex[x + 1 + z * M1] : e === 2 ? L.ez[x + z * N] : L.ez[x + (z + 1) * N]);
        for (let u = v ? r.z0 : r.x0; u + 3 <= (v ? r.z1 : r.x1); u++) {
          let ok = true; for (let a = 0; a < 3 && ok; a++) for (let k = 0; k < Math.min(deep, 3) && ok; k++) { const [x, z] = cell(u + a, k), i = x + z * N; if (L.cell[i] !== r.id || L.cv[i]) ok = false; else if (k === 0 && side(x, z, d) !== E.WALL) ok = false; else if (a && side(x, z, v ? 2 : 0) !== E.OPEN) ok = false; else if (k && side(x, z, d) !== E.OPEN) ok = false; }
          if (ok) out.push({ seed, bx, bz, s, room: r.id, d, cell: cell(u, 0), x: ((v ? line : u + 1.5) + bx * N) * CELL + INX[d] * HALF, z: ((v ? u + 1.5 : line) + bz * N) * CELL + INZ[d] * HALF, nx: INX[d], nz: INZ[d], deep });
        }
      }
    }
    return out;
  }
  BR.saturn = function () {
    if (level) return null;                                // it cannot be seen from the public offices
    if (found && found.seed === seed) return found; const rng = new Rng(hash(6, 1610, seed));
    for (let t = 0; t < 3000; t++) { const a = rng.f() * 6.28319, far = 2.1 + rng.f() * 2.3 + t * 0.01, bx = Math.round(Math.cos(a) * far), bz = Math.round(Math.sin(a) * far), s = rng.int(FLOORS); if ((!bx && !bz) || themeAt(bx, bz, s) !== Z.YELLOW) continue; const q = saturnIn(bx, bz, s, t > 60), wide = q.filter(o => o.deep >= 3); if (t < 200 && !wide.length) continue; if (q.length) return (found = rng.pick(wide.length ? wide : q)); }
    return null;
  };

  // ---- the part of a block one chunk draws -----------------------------------------------------
  // Cell data is cut to the chunk (edges with one extra row and column). Things that can straddle a border go to the
  // chunk holding their centre, and may stick out of it.
  BR.layout = function (cx, cz, s) {
    const k = key(cx, cz, s); let V = viewCache.get(k); if (V) return V;
    const bx = cx >> 1, bz = cz >> 1, ox = (cx - bx * 2) * C, oz = (cz - bz * 2) * C, B = full(bx, bz, s), X = ox * CELL, Q = oz * CELL, side = C * CELL;
    const cut = (src, Type, w, h, sw, m) => { const o = new Type(w * h); for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) o[x + z * w] = src[ox * m + x + (oz * m + z) * sw]; return o; };
    const own = (x, z, m) => x >= X - (m || 0) && x < X + side + (m || 0) && z >= Q - (m || 0) && z < Q + side + (m || 0);
    const at = (list, m) => list.filter(o => own(o.x, o.z, m)).map(o => Object.assign({}, o, { x: o.x - X, z: o.z - Q }));
    const rect = list => list.filter(o => own((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2)).map(o => Object.assign({}, o, { x0: o.x0 - X, x1: o.x1 - X, z0: o.z0 - Q, z1: o.z1 - Q }));
    V = {
      cx, cz, s, gx: cx * C, gz: cz * C, bx, bz, ox, oz, rooms: B.rooms, block: B, cell: cut(B.cell, Uint8Array, C, C, N, 1), cv: cut(B.cv, Uint8Array, C, C, N, 1), cel: cut(B.cel, Float32Array, C, C, N, 1),
      ex: cut(B.ex, Uint8Array, C + 1, C, M1, 1), ez: cut(B.ez, Uint8Array, C, C + 1, N, 1), h: cut(B.h, Float32Array, C * SUB, C * SUB, NS, SUB), pit: cut(B.pit, Uint8Array, C * SUB, C * SUB, NS, SUB),
      walks: rect(B.walks), wells: rect(B.wells), pillars: at(B.pillars), lamps: at(B.lamps), trims: at(B.trims), inks: at(B.inks), props: at(B.props), solids: rect(B.solids), meadow: B.meadow, sea: B.sea,
    };
    return viewCache.set(k, V);
  };
  // Lamps for the light bake, in the chunk's own metres, with m metres of margin
  BR.shineAt = function (cx, cz, s) { const bx = cx >> 1, bz = cz >> 1, X = (cx - bx * 2) * C * CELL, Q = (cz - bz * 2) * C * CELL, side = C * CELL; return shine(bx, bz, s).filter(o => o.x >= X && o.x < X + side && o.z >= Q && o.z < Q + side).map(o => Object.assign({}, o, { x: o.x - X, z: o.z - Q })); };

  // ---- global queries --------------------------------------------------------------------------
  // s is always the storey, 0 at the bottom. Heights are relative to that storey unless a name says otherwise.
  const div = g => Math.floor(g / N);
  const cellQ = (get, pick) => (gx, gz, s) => { const bx = div(gx), bz = div(gz), L = get(bx, bz, s); return pick(L, gx - bx * N, gz - bz * N); };
  BR.edgeW = cellQ(full, (L, x, z) => L.ex[x + z * M1]); BR.edgeN = cellQ(full, (L, x, z) => L.ez[x + z * N]);
  BR.roomAt = cellQ(base, (L, x, z) => L.rooms[L.cell[x + z * N]]);
  BR.voidAt = cellQ(base, (L, x, z) => L.cv[x + z * N]);   // 0 floor, 1 open to the storey below, 2 stairwell
  BR.ceilAt = cellQ(base, (L, x, z) => L.cel[x + z * N]);  // HIGH when open to the storey above
  BR.blockAt = (bx, bz, s) => full(bx, bz, s);
  const subQ = k => (sx, sz, s) => { const bx = Math.floor(sx / NS), bz = Math.floor(sz / NS); return base(bx, bz, s)[k][sx - bx * NS + (sz - bz * NS) * NS]; };
  BR.subH = subQ('h'); BR.subPit = subQ('pit');            // pit: 1 a bottom painted black, more than that: a pit so many metres deep, whatever h says
  // Water level at a point, relative to the storey, or null where it is dry
  BR.seaAt = function (x, z, s) {
    const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL), r = BR.roomAt(gx, gz, s); if (r.k > 0 || r.bed >= r.sea) return null;
    return BR.subH(Math.floor(x / SUBM), Math.floor(z / SUBM), s) < r.sea ? r.sea : null;
  };
  // The paddling pool in a garden that a point lies in, or null: its middle and the absolute level of its water
  BR.tubAt = function (x, z, s) { const bx = Math.floor(x / SIDE), bz = Math.floor(z / SIDE), M = full(bx, bz, s).meadow, q = M && M.town ? BR.streets.tub(M, x - bx * SIDE, z - bz * SIDE) : null; return q && { x: q.x + bx * SIDE, z: q.z + bz * SIDE, top: s * RISE + q.top }; };
  const climb = (q, x, z) => { if (q.y0 === q.y1) return q.y0; let t = q.dir < 2 ? (x - q.x0) / (q.x1 - q.x0) : (z - q.z0) / (q.z1 - q.z0); if (q.dir & 1) t = 1 - t; return q.y0 + (q.y1 - q.y0) * clamp(t, 0, 1); };
  BR.climb = climb;
  // Height of the bare floor at a point, without stairs and walkways
  BR.floorAt = function (x, z, s) {
    const sx = Math.floor(x / SUBM), sz = Math.floor(z / SUBM), h = BR.subH(sx, sz, s); if (h !== 0) return h;
    const bx = Math.floor(x / SIDE), bz = Math.floor(z / SIDE); return themeAt(bx, bz, s) === Z.MEADOW ? BR.hill(full(bx, bz, s).meadow, x - bx * SIDE, z - bz * SIDE) : 0;
  };
  // What is under and over somebody in storey s with their feet at absolute height y: out.y surface to stand on, out.head
  // underside of whatever is above, out.edge true on stairs and landings that have parapets, out.on what is underfoot
  BR.ground = function (x, z, y, s, out) {
    const bx = Math.floor(x / SIDE), bz = Math.floor(z / SIDE), lx = x - bx * SIDE, lz = z - bz * SIDE, cx = Math.min(N - 1, Math.floor(lx / CELL)), cz = Math.min(N - 1, Math.floor(lz / CELL)), i = Math.min(NS - 1, Math.floor(lx / SUBM)) + Math.min(NS - 1, Math.floor(lz / SUBM)) * NS;
    out.y = -1e9; out.head = 1e9; out.edge = false; out.fly = false; out.on = null; out.w = null; out.belt = null;
    for (let q = s; q >= 0; q--) {
      const L = full(bx, bz, q), Y = q * RISE, bin = L.bins[cx + cz * N];
      if (bin) for (const w of bin) {
        if (lx < w.x0 || lx > w.x1 || lz < w.z0 || lz > w.z1 || w.perch && y < Y - 0.5) continue; const fy = Y + climb(w, lx, lz);
        if (fy <= y + 0.55) { if (fy > out.y) { out.y = fy; out.edge = w.guard; out.fly = true; out.w = w; out.on = w.stone ? 'stone' : w.on || 'tile'; } } else out.head = Math.min(out.head, w.solid ? -1e9 : fy - w.t);
      }
      const h = L.pit[i] > 1 ? -L.pit[i] : L.h[i];
      if (h !== VOID) { const T = L.meadow && L.meadow.town, fl = Y + h + (T ? BR.streets.stand(L.meadow, lx, lz, y - Y, Y, out) : L.meadow && h === 0 ? BR.hill(L.meadow, lx, lz) : 0); if (fl > out.y) { out.y = fl; out.fly = false; out.w = out.belt; out.edge = L.cv[cx + cz * N] > 0; out.on = T ? BR.streets.tread(L.meadow, lx, lz, y - Y) : null; } break; }
      if (out.y > -1e8) break;
    }
    if (BR.rides && y < 5) BR.rides.ground(x, z, y, out);    // on board a train of the metro
    return out;
  };

  // The nearest place of a kind to the start, for the menu: a cell with floor well inside such a room
  BR.findPlace = function (theme) {
    for (let d = 0; d < 9; d++) for (const s of [START, 0, 2, 5, 6, 7, 4, 1]) for (let bz = -d; bz <= d; bz++) for (let bx = -d; bx <= d; bx++) {
      if (Math.max(Math.abs(bx), Math.abs(bz)) !== d || themeAt(bx, bz, s) !== theme || (theme === Z.MEADOW && town(bx, bz, s))) continue;
      const L = full(bx, bz, s), r = L.rooms.filter(q => q.theme === theme && (q.decks ? q.ramp && !q.last : q.k === 0) && q.light !== 'black').sort((a, b) => b.area - a.area)[0]; if (!r || (r.area < 24 && theme !== Z.WELL)) continue;
      return { bx, bz, s, room: r, block: L };
    }
    return null;
  };
  // The middle of a street in the neighbourhood nearest to the start
  BR.findStreet = function () {
    for (let d = 0; d < 9; d++) for (const s of [START + 1, START, START + 2, START - 1, 1, 6, 0, 7]) for (let bz = -d; bz <= d; bz++) for (let bx = -d; bx <= d; bx++) {
      if (Math.max(Math.abs(bx), Math.abs(bz)) !== d || !town(bx, bz, s)) continue; const M = full(bx, bz, s).meadow; if (!M || !M.lines.length) continue;
      const l = M.lines.slice().sort((a, b) => Math.hypot(a[0] - SIDE / 2, a[1] - SIDE / 2) - Math.hypot(b[0] - SIDE / 2, b[1] - SIDE / 2))[0]; return { x: bx * SIDE + l[0] + 0.4, z: bz * SIDE + l[1] + 0.4, s };
    }
    return null;
  };
  // In the metro and round the terminal most of the plan is solid ground: chunks of it need not be built
  BR.vacant = (cx, cz, s) => { if (level < 2) return false; if (cx < 0 || cx > 1) return true; const V = BR.layout(cx, cz, s); return V.cell.every(i => V.rooms[i].rock); };
  BR.NS = C * SUB; BR.BLOCK = N; BR.SIDE = SIDE;          // per chunk, for everyone else; cells and metres per block
}, true);
