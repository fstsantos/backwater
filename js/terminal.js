/* The bus terminal, a level of its own: great halls of platforms under a roof of steel tubes, one after the other along a road
   that comes back to where it began. Between two of them lies a yard where buses sleep. Across the middle of every hall
   runs a deck, a storey up, with stairs down to the platforms; on it stand the gates to other places of the maze. Which ones
   have a way to the terminal is drawn by lot for every maze, as it is for the stations of the metro.
   Like the metro it is laid out along z in the column of blocks 0, and goes on for ever in both directions.
   ring()  : the terminals of a maze, what they are called, and which gate leads where
   base()  : one storey of a block, as layout.js wants it;  dress() : lamps, what is in the way, what stands where
   Its polygons are in canopy.js, the ways in from the other levels in portals.js, the buses in bus.js and buses.js */
'use strict';
BR.module(function (BR) {
  const { CELL, SUB, SUBM, RISE, SLAB, FLOORS, START, VOID, HIGH, HALF, E, T, Z, Rng, hash, hash01, clamp, mod } = BR, N = BR.BLOCK, SIDE = BR.SIDE, M1 = N + 1, NS = N * SUB, TAU = 6.283185307, INF = 99, M = BR.metro;
  // Across, in metres from the west side: six lanes, each with its stop on the right hand of whoever drives; three platforms between them
  const HALL = 3, YARD = 2, X0 = 3.6, X1 = 54, ROAD = -0.16, LID = 5.3, LOW = 4.9, LENGTH = HALL * SIDE;      // how many blocks a hall and a yard are long; where the hall ends on both sides; how deep the road lies; the roof over the upper storey; the ceiling of the yard
  const PLATFORMS = [[9, 16.2], [25.2, 32.4], [41.4, 48.6]], LANES = [[7.45, -1], [17.75, 1], [23.65, -1], [33.95, 1], [39.85, -1], [50.15, 1]].map(([x, d], i) => ({ x, d, side: -d, p: i >> 1, i })), FENCES = [20.7, 36.9];
  const FROM = 10.8, TO = LENGTH - 10.8;                    // from where to where the platforms reach
  const COLUMNS = [18, 28.8, 39.6, 50.4, 77.4, 86.4, 95.4, 122.4, 133.2, 144, 154.8];     // where the columns stand on every platform: clear of the stairs
  const DECK = { z0: 20, z1: 28 }, CORE = { x0: 3, x1: 13, z0: 23, z1: 25 }, RUN = 3, WIDE = 3.0;      // the deck, and what stands in its middle, in cells of the hall; a flight of stairs: three cells long, so wide

  const NAMES = ['Saturno', 'Neblina', 'Vila Repetida', 'Jardim da Espera', 'Sem Saída', 'Domingo', 'Alto das Antenas', 'Ponto Final'];
  const SAY = ['a espera faz parte da viagem', 'o próximo é igual a este', 'você está quase lá', 'boa volta', 'todos os caminhos passam aqui', 'daqui se vai a qualquer lugar'];
  // Every kind of place there is, and what the signs call it
  const KINDS = { yellow: 'Nível 0', flood: 'Salões alagados', sea: 'O mar', cave: 'A caverna', mint: 'Banhos de menta', violet: 'Banhos violeta', night: 'Piscina noturna', white: 'Corredores brancos', meadow: 'O parquinho', garage: 'Estacionamento', street: 'O bairro', bureau: 'Repartições', metro: 'Metrô' };
  const ORANGE = [0.86, 0.27, 0.055], TINT = { yellow: [0.80, 0.70, 0.22], flood: [0.45, 0.66, 0.74], sea: [0.10, 0.42, 0.66], cave: [0.20, 0.44, 0.50], mint: [0.35, 0.72, 0.60], violet: [0.42, 0.34, 0.72], night: [0.088, 0.16, 0.34], white: [0.78, 0.78, 0.74], meadow: [0.30, 0.60, 0.20], garage: [0.50, 0.52, 0.50], street: [0.72, 0.44, 0.36], bureau: [0.62, 0.60, 0.52], metro: [0.93, 0.70, 0.088] };

  // ---- the ring --------------------------------------------------------------------------------
  let kept = null;
  function ring() { const seed = BR.getSeed(); if (!kept || kept.seed !== seed) kept = BR.asBuilding(() => plot(seed)); return kept; }
  // Is a block of the building of this kind?
  function isKind(kind, x, z, s) {
    if (kind === 'street') return BR.town(x, z, s); if (kind === 'garage') return !!BR.garageAt(x, z, s); if (kind === 'meadow') return BR.outsideAt(x, z, s) && !BR.aloft(x, z, s) && !BR.town(x, z, s); if (kind === 'sea' && s) return false; return BR.themeAt(x, z, s) === Z[kind.toUpperCase()] && !BR.garageAt(x, z, s) && !BR.town(x, z, s);
  }
  // A block may be all taken up by a hall that rises from the storey below it: are there rooms of its own in it, with a floor?
  function roomy(kind, x, z, s) { let n = 0; for (let j = 1; j < N; j += 2) for (let i = 1; i < N; i += 2) { const r = BR.roomAt(x * N + i, z * N + j, s); if (r.theme === Z[kind.toUpperCase()] && !r.well && !r.k && r.kind !== 'tunnel') n++; } return n > 7; }
  function plot(seed) {
    const r = new Rng(hash(7, 2027, seed)), names = NAMES.slice().sort((a, b) => hash(a.charCodeAt(0) * 31 + a.length, a.charCodeAt(2), seed) - hash(b.charCodeAt(0) * 31 + b.length, b.charCodeAt(2), seed)), n = 3, list = [], dark = r.int(2) + 1;
    for (let i = 0; i < n; i++) list.push({ i, name: names[i], at: i * (HALL + YARD), h: hash(i, 31, seed + 7100), night: i === dark, gates: [], say: SAY[hash(i, 5, seed + 7100) % SAY.length] });      // one of them, never the first, lies in the dark of a night
    // Where a gate could be: for every kind of place the nearest block of that kind round the start
    const all = [], far = q => Math.hypot(q.bx, q.bz) + Math.abs(q.s - START) * 1.5; for (const kind of Object.keys(KINDS)) {
      if (kind === 'metro') { const st = M.ring().list[0], e = hash(seed, 3, 7120); all.push({ kind, lv: 2, st: 0, end: e & 1, side: e & 2 ? 1 : -1, bx: 0, bz: st.at + (e & 1 ? 2 : 0), s: 0 }); continue; }
      if (kind === 'bureau') { let at = null; const taken = M.ring().list.filter(q => q.kind === 'bureau'); for (let d = 1; d < 7 && !at; d++) for (let b = -d; b <= d && !at; b++) for (let a = -d; a <= d && !at; a++) if (Math.max(Math.abs(a), Math.abs(b)) === d && !BR.tongue(a, b) && !taken.some(q => q.bx === a && q.bz === b && q.s === START)) at = [a, b]; if (at) all.push({ kind, lv: 1, bx: at[0], bz: at[1], s: START }); continue; }      // where they write in Portuguese, as here
      let best = null, bd = 1e9; for (let d = 0; d < 9; d++) { if (d - 1 > bd) break; for (let b = -d; b <= d; b++) for (let a = -d; a <= d; a++) { if (Math.max(Math.abs(a), Math.abs(b)) !== d || !a && !b) continue; for (let s = 0; s < FLOORS; s++) { const v = Math.hypot(a, b) + Math.abs(s - START) * 1.1 + hash01(a * 9 + s, b, seed + 7130) * 0.9 + (M.ring().list.some(q => q.kind !== 'bureau' && q.bx === a && q.bz === b && q.s === s) ? 2 : 0); if (v < bd && isKind(kind, a, b, s) && (kind === 'street' || kind === 'meadow' || roomy(kind, a, b, s))) { bd = v; best = [a, b, s]; } } } }
      if (best) all.push({ kind, lv: 0, bx: best[0], bz: best[1], s: best[2] });
    }
    // Not every maze has all of them: four to seven are drawn by lot, at least two of them in the building itself, one of these not far from where one wakes up
    const lot = all.map(q => ({ q, v: r.f() + (q.lv ? 0.12 : 0) })).sort((a, b) => a.v - b.v).map(e => e.q), m = 4 + r.int(4), near = lot.filter(q => !q.lv), pick = near.sort((a, b) => far(a) - far(b) + (lot.indexOf(a) - lot.indexOf(b)) * 0.5).slice(0, 1); for (const q of near.filter(q => !pick.includes(q)).slice(0, 1).concat(lot)) if (pick.length < m && !pick.includes(q)) pick.push(q);
    const gates = lot.filter(q => pick.includes(q)); gates.forEach((q, i) => { q.i = i; const t = list[i % n]; q.t = t.i; q.n = t.gates.length + 1; t.gates.push(q); });
    return { seed, list, gates, blocks: n * (HALL + YARD), length: n * (HALL + YARD) * SIDE };
  }
  // What lies in block bz of the road: terminal t and which of its blocks, or the yard behind it
  function place(bz) { const R = ring(), m = mod(bz, R.blocks), k = HALL + YARD, t = R.list[Math.floor(m / k)], j = m % k; return j < HALL ? { t, j } : { t: null, from: t, to: R.list[(t.i + 1) % R.list.length], k: j - HALL, j }; }
  // Where the hall of terminal t that lies nearest to z begins
  const start = (t, z = 0) => { const R = ring(), a = t.at * SIDE; return a + Math.round((z - a - LENGTH / 2) / R.length) * R.length; };
  // Where a gate stands, in the face of the core, and the doors at both ends of the deck for those who come from anywhere. In metres of the hall; n: the way it looks
  const gateAt = q => { const t = ring().list[q.t], c = (CORE.x0 + CORE.x1) / 2 * CELL + (q.n - (t.gates.length + 1) / 2) * 2 * CELL; return { x: c, z: CORE.z0 * CELL - HALF, nx: 0, nz: -1 }; };
  const sideAt = k => ({ x: k & 1 ? X1 - HALF : X0 + HALF, z: (k & 2 ? 26.5 : 21.5) * CELL, nx: k & 1 ? -1 : 1, nz: 0 });
  function anywhere(n) { const R = ring(), h = hash(n, 11, R.seed + 7140); return { t: h % R.list.length, side: (h >> 5) & 3 }; }

  // The five shops at the back of the block: two cells wide and one deep each. no: its trade, of the ten there are, dealt out so that two terminals hardly share one; shut: behind its shutter; door: on which side it is
  const SHOP = 24, dealt = new Map();
  function shops(t) {
    const k = BR.getSeed() + ',' + t.i; let o = dealt.get(k); if (o) return o; const R = ring(), all = Array.from({ length: 10 }, (_, i) => i).sort((a, b) => hash(a, 5, R.seed + 7200) - hash(b, 5, R.seed + 7200)), r = new Rng(t.h ^ 0x5b0b), n = t.night ? 3 : 1 + r.int(2), shut = new Set(); while (shut.size < n) shut.add(r.int(5));
    o = [0, 1, 2, 3, 4].map(i => ({ i, no: all[t.i < 2 ? t.i * 5 + i : [1, 6, 3, 8, 5][i]], shut: shut.has(i), door: r.chance(0.5) ? 1 : -1, x: (CORE.x0 + 1 + i * 2) * CELL })); dealt.set(k, o); if (dealt.size > 24) dealt.delete(dealt.keys().next().value); return o;
  }

  // ---- rooms -----------------------------------------------------------------------------------
  // key: what belongs together. In cells of the hall
  const VOLUMES = [{ key: 'hall', x0: 1, x1: 15, z0: 0, z1: 48, s0: 0, n: 2, lid: LID }, { key: 'deck', x0: 1, x1: 15, z0: DECK.z0, z1: DECK.z1, s0: 1, n: 1, lid: LID }], YARDS = [{ key: 'yard', x0: 1, x1: 15, z0: 0, z1: YARD * N, s0: 0, n: 1, lid: LOW }];
  function probe(x, bz, z, s) {
    if (z < 0) { bz--; z += N; } else if (z >= N) { bz++; z -= N; } if (x < 1 || x >= 15 || s > 1) return null; const P = place(bz); if (!P.t) return s ? null : { v: YARDS[0], P, cv: 0 }; const zl = z + P.j * N; if (!s) return { v: VOLUMES[0], P, cv: 0 }; if (zl < DECK.z0 || zl >= DECK.z1) return { v: VOLUMES[0], P, cv: 1 }; return zl >= CORE.z0 && zl < CORE.z1 && x >= CORE.x0 && x < CORE.x1 && (zl < SHOP || shops(P.t)[(x - CORE.x0) >> 1].shut) ? null : { v: VOLUMES[1], P, cv: 0 };
  }
  const between = (a, b) => (!a || !b ? E.WALL : E.OPEN);
  // How high the ground lies, x metres across and z along the hall (null: in the yard)
  const level = (x, z) => (z === null || z < FROM || z > TO ? ROAD : x < 4.5 || x > 53.1 || PLATFORMS.some(([a, b]) => x > a && x < b) ? 0 : ROAD);
  const roots = new Map();
  function base(bx, bz, s) {
    const L = { bx, bz, s, gx: bx * N, gz: bz * N, rooms: [], cell: new Uint8Array(N * N), cv: new Uint8Array(N * N), cel: new Float32Array(N * N).fill(3), ex: new Uint8Array(M1 * N).fill(E.WALL), ez: new Uint8Array(N * M1).fill(E.WALL), h: new Float32Array(NS * NS).fill(VOID), pit: new Uint8Array(NS * NS), walks: [], bars: [], wells: [], metro: null, terminal: null };
    const room = o => { const r = Object.assign({ id: L.rooms.length, n: 1, k: 0, s0: s, w: o.x1 - o.x0, d: o.z1 - o.z0, area: (o.x1 - o.x0) * (o.z1 - o.z0), big: false, rnd: 0.5, theme: Z.TERMINAL, pool: false, ax: 1, kind: 'terminal', light: 'normal', lid: 3, sea: -3, bed: 0, dry: true, vast: true, look: 0, gal: 0, hum: 0, lap: 0, style: 0, lang: 0, last: true, well: false, part: 'rock', shell: true, bare: true }, o); r.ceil = r.last ? r.lid : RISE; r.root = r; BR.line(r, null, s); L.rooms.push(r); return r; };
    room({ x0: 0, x1: N, z0: 0, z1: N, kind: 'tunnel', rock: true, light: 'black' }); if (bx || s > 1) return L;
    const P = place(bz), t = P.t, z0 = P.j * N; L.terminal = { P, t, z0: t ? z0 : 0 };
    (t ? VOLUMES : YARDS).forEach((v, i) => {
      if (s < v.s0 || s >= v.s0 + v.n || t && (v.z1 <= z0 || v.z0 >= z0 + N)) return; const k = s - v.s0, r = room({ x0: v.x0, x1: v.x1, z0: t ? Math.max(0, v.z0 - z0) : 0, z1: t ? Math.min(N, v.z1 - z0) : N, n: v.n, k, s0: v.s0, lid: v.lid, last: k === v.n - 1, part: v.key, rnd: hash01(bz, i, 7111), night: t ? t.night : true });
      const id = BR.getSeed() + ':' + bz + ',' + i; if (!roots.has(id)) { roots.set(id, r); if (roots.size > 200) roots.delete(roots.keys().next().value); } r.root = roots.get(id); for (let z = r.z0; z < r.z1; z++) for (let x = r.x0; x < r.x1; x++) L.cell[x + z * N] = r.id;
    });
    for (let z = 0; z <= N; z++) for (let x = 0; x <= N; x++) {
      const me = z < N && x < N ? probe(x, bz, z, s) : null; if (z < N) L.ex[x + z * M1] = between(x ? probe(x - 1, bz, z, s) : null, x < N ? probe(x, bz, z, s) : null); if (x < N) L.ez[x + z * N] = between(probe(x, bz, z - 1, s), probe(x, bz, z, s)); if (z === N || x === N) continue; const i = x + z * N;
      if (!me) { L.cell[i] = 0; continue; } const r = L.rooms[L.cell[i]], up = !s && t ? probe(x, bz, z, 1) : null; L.cv[i] = me.cv; L.cel[i] = r.last ? r.lid : up && up.cv ? HIGH : RISE - SLAB;
      for (let b = 0; b < SUB; b++) for (let a = 0; a < SUB; a++) L.h[x * SUB + a + (z * SUB + b) * NS] = me.cv ? VOID : s ? 0 : level((x * SUB + a + 0.5) * SUBM, t ? (z * SUB + b + 0.5) * SUBM + z0 * CELL : null);
    }
    if (t && P.j === 1 && s) for (let x = CORE.x0; x <= CORE.x1; x += 2) L.ex[x + (SHOP - N) * M1] = E.WALL;      // between one shop and the next
    if (t && P.j === 1) for (const q of flights()) {        // stone, as all stairs: two flights to every platform, away from the deck on either side
      const z = q.z0 - SIDE, r = L.rooms.find(r => r.part === 'hall'); if (!s) L.walks.push({ x0: q.x - WIDE / 2, x1: q.x + WIDE / 2, z0: z, z1: z + RUN * CELL, y0: 0, y1: RISE, dir: q.dir, kind: 'flight', own: true, room: r.id, t: 0.5, solid: true, bed: -0.2, guard: true, stone: true, on: 'stone' });
    }
    return L;
  }
  // The stairs: q.dir as in layout.js, the way they climb; z0: where they begin in the hall, in metres
  const flights = () => PLATFORMS.flatMap(([a, b], p) => [{ p, x: (a + b) / 2, z0: (DECK.z0 - RUN) * CELL, dir: 2 }, { p, x: (a + b) / 2, z0: DECK.z1 * CELL, dir: 3 }]);

  // ---- what stands where -----------------------------------------------------------------------
  // In metres of the hall; n: the way it looks; w, d, h: what one bumps into (w along its face)
  const known = new Map();
  function things(t) {
    const k = BR.getSeed() + ',' + t.i; let o = known.get(k); if (o) return o; o = []; const r = new Rng(t.h ^ 0x77a1), put = (kind, x, z, s, nx, nz, w, d, h, more) => { const q = Object.assign({ kind, x, z, s, n: [nx, nz], w, d, h, seed: r.f() }, more); o.push(q); return q; };
    const stairs = [(DECK.z0 - RUN) * CELL - 1.5, (DECK.z1 + RUN) * CELL + 1.5], open = z => z < stairs[0] || z > stairs[1];
    PLATFORMS.forEach(([a, b], p) => {
      const c = (a + b) / 2; COLUMNS.forEach((z, tag) => put('column', c, z, 0, 0, 1, 0.66, 0.66, 99, { p, tag: tag + 1 }));      // they carry the roof, or the deck
      for (const z of [18, 29.5, 41, 51.5, 121.5, 132, 143.5, 155]) { const k = r.int(6); put('seats', c, z + 2.6, 0, r.chance(0.5) ? 1 : -1, 0, 3.2, 0.62, 0.45); if (k < 3) put('bin', c + (r.chance(0.5) ? 0.9 : -0.9), z + 4.9, 0, 0, 1, 0.5, 0.42, 1.02); else if (k === 3) put('vend', c, z + 5.3, 0, 0, r.chance(0.5) ? 1 : -1, 0.94, 0.80, 1.9, { no: r.int(2) }); }
      for (const z of [26, 57, 117, 149]) for (const e of [-1, 1]) put('route', e < 0 ? a + 0.50 : b - 0.50, z + (e > 0 ? 3 : 0), 0, e, 0, 0.10, 1.05, 1.75, { lane: p * 2 + (e > 0 ? 1 : 0) });      // which buses stop here, in a frame of iron at the kerb
      for (const z of [34.5, 46, 127, 138]) put('screen', c, z, 0, 0, z < 86 ? 1 : -1, 0, 0, 0, { p, y: 2.50 }); for (const z of [23.4, 150.2]) put('ad', c, z, 0, 0, z < 86 ? 1 : -1, 1.30, 0.22, 2.3, { no: r.int(6) });
      put('snack', c - 0.2, [82, 90.5, 82][p], 0, p === 1 ? -1 : 1, 0, 3.4, 2.1, 2.6, { no: p }); for (const e of [-1.15, 0, 1.15]) put('stool', c - 0.2 + (p === 1 ? -1.42 : 1.42), [82, 90.5, 82][p] + e, 0, 0, 1, 0, 0, 0.74, { round: 0.17, no: p }); put('phone', c + (p === 1 ? 2.4 : -2.4), stairs[1] + 1.2, 0, 0, 1, 0.42, 0.42, 2.2);
    });
    for (const x of FENCES) put('fence', x, 0, 0, 1, 0, 0, 0, 1.25, { long: true });
    // Upstairs: benches in rows before the gates, the board with the departures, shops in the back of the core, what one needs while one waits
    const D0 = DECK.z0 * CELL, C0 = CORE.z0 * CELL, C1 = CORE.z1 * CELL, D1 = DECK.z1 * CELL, K0_ = CORE.x0 * CELL; for (const x of [19.4, 23.0, 34.6, 38.2]) put('seats', x, D0 + 3.4, 1, 0, 1, 3.2, 0.62, 0.45); put('board', 28.8, D0 + 2.2, 1, 0, 1, 0, 0, 0, { y: 2.9 }); put('board', 28.8, D1 - 2.2, 1, 0, -1, 0, 0, 0, { y: 2.9, back: true });
    for (const q of shops(t)) {
      put('shop', q.x, C1 + HALF, 1, 0, 1, 0, 0, 0, { no: q.no, shut: q.shut, door: q.door }); if (q.shut) continue; const W = BR.shops.TRADES[q.no]; put(W.use, q.x + q.door * W.at[0], C1 + HALF - W.at[1], 1, 0, 1, 0, 0, 0); for (const [u, d, nx, nz] of W.sit || []) put('perch', q.x + q.door * u, C1 + HALF - d, 1, nx * q.door, nz, 0, 0, 0);
    }
    for (const x of [14.6, 21.6, 36.0, 43.0]) put('table', x, C1 + 4.6, 1, 0, 1, 0.8, 0.8, 0.76, { round: 0.42 }); for (const [x, z] of [[17.4, D1 - 1.3], [40.2, D1 - 1.3], [22.9, D0 + 1.1], [34.7, D0 + 1.1]]) put('bin', x, z, 1, 0, z > 90 ? -1 : 1, 0.5, 0.42, 1.02);
    put('charge', X0 + 0.55, 24.0 * CELL, 1, 1, 0, 0.9, 0.62, 1.9); put('charge', X0 + 0.55, 24.0 * CELL + 1.15, 1, 1, 0, 0.9, 0.62, 1.9); put('toilets', X1 - HALF, 24.0 * CELL, 1, -1, 0, 0, 0, 0); put('firstaid', CORE.x0 * CELL - HALF, 24 * CELL, 1, -1, 0, 0, 0, 0); put('clock', 28.8, C0 - HALF, 1, 0, -1, 0, 0, 0); put('plan', CORE.x1 * CELL + HALF, 24 * CELL, 1, 1, 0, 0, 0, 0);
    put('info', 28.8, D0 + 6.4, 1, 0, -1, 0, 0, 1.02, { round: 1.14 }); for (const z of [81.6, 82.75]) put('atm', X0 + 0.55, z, 1, 1, 0, 0.9, 0.62, 1.98); put('lockers', X0 + 0.48, 91.5, 1, 1, 0, 3.0, 0.5, 1.9); put('fountain', X1 - 0.45, 82.2, 1, -1, 0, 0.5, 0.42, 1.0); put('cart', 33.4, D1 - 1.9, 1, 0, -1, 1.4, 0.86, 1.9); put('rocket', 24.3, D1 - 1.9, 1, 0, -1, 0, 0, 1.3, { round: 0.66 });
    for (const x of [18.1, 39.5]) put('table', x, C1 + 7.3, 1, 0, 1, 0.8, 0.8, 0.76, { round: 0.42 }); for (const i of [1, 3]) put('gum', K0_ + i * 2 * CELL, C1 + HALF + 0.16, 1, 0, 1, 0.62, 0.26, 1.18); PLATFORMS.forEach(([a, b], p) => { const c = (a + b) / 2; put('down', c, D0 + 0.35, 1, 0, 1, 0, 0, 0, { p }); put('down', c, D1 - 0.35, 1, 0, -1, 0, 0, 0, { p }); put('fountain', c, 96.45, 0, 0, 1, 0.5, 0.42, 1.0); });
    for (const k of [0, 1, 2, 3]) { const q = sideAt(k); put('staff', q.x, q.z, 1, q.nx, q.nz, 0, 0, 0, { side: k }); } for (const g of t.gates) { const q = gateAt(g); put('gate', q.x, q.z, 1, 0, -1, 0, 0, 0, { gate: g }); }
    const xs = t.gates.map(g => gateAt(g).x); let no = r.int(6); for (let x = 14.0; x < 45; x += 3.7) if (xs.every(v => Math.abs(v - x) > 2.5) && Math.abs(x - 20.9) > 1.5) put('poster', x, C0 - HALF, 1, 0, -1, 0, 0, 0, { no: no++ });
    for (const x of [7.6, 20.7, 36.9, 50.0]) for (const z of [D0 + 1.5, D1 - 1.5]) put('palm', x + (x < 28 ? 1.2 : -1.2), z, 1, 0, 1, 0, 0, 0.7, { round: 0.27 });
    known.set(k, o); if (known.size > 24) known.delete(known.keys().next().value); return o;
  }
  // Buses that sleep in the yard, on the strips that are platforms further on. In metres of the yard
  const beds = new Map();
  function parked(P) {
    const k = BR.getSeed() + ',' + P.from.i; let o = beds.get(k); if (o) return o; o = []; const r = new Rng(P.from.h ^ 0x1c31); for (const [a, b] of PLATFORMS) for (const e of [0, 1]) for (let z = 9 + r.f() * 4; z < YARD * SIDE - 13;) { const long = r.chance(0.35), l = long ? 18.4 : 12.2; if (z + l > YARD * SIDE - 6) break; if (r.chance(0.72)) o.push({ x: e ? b - 1.75 : a + 1.75, z: z + l / 2, l, kind: long ? 'long' : r.pick(['red', 'blue', 'green']), turn: r.chance(0.5) ? 1 : -1, no: r.int(1e6), awake: r.chance(0.16), open: r.chance(0.28) }); z += l + 2.2 + r.f() * 3; }
    beds.set(k, o); if (beds.size > 24) beds.delete(beds.keys().next().value); return o;
  }
  const footprint = q => { const a = q.n[0] ? q.d : q.w, b = q.n[0] ? q.w : q.d; return { x0: q.x - a / 2, x1: q.x + a / 2, z0: q.z - b / 2, z1: q.z + b / 2 }; };

  function dress(L) {
    const Q = L.terminal; if (!Q) return; const { P, t, z0 } = Q, s = L.s, off = t ? z0 * CELL : P.k * SIDE, hall = L.rooms.find(r => r.part === 'hall'), deck = L.rooms.find(r => r.part === 'deck'), yard = L.rooms.find(r => r.part === 'yard'), box = (x0, x1, a, b, y0, y1, o) => { if (b - off > 0 && a - off < SIDE) L.solids.push(Object.assign({ x0, x1, z0: Math.max(0, a - off), z1: Math.min(SIDE, b - off), y0, y1 }, o)); };
    const lamp = (r, x, z, y, o) => { if (r && z >= 0 && z < SIDE) L.lamps.push(Object.assign({ room: r.id, on: 1, flick: 0, buzz: 0, hw: 0.4, hd: 0.4, c: [1.0, 1.0, 0.97], i: 1, reach: 9, lofty: false, kind: 'none', x, z, y, ax: 1 }, o)); };
    if (!t) {
      for (const k of [14.4, 28.8, 43.2]) for (let z = 3.6 + (k === 28.8 ? 7.2 : 0); z < SIDE; z += 14.4) { const on = hash01(Math.round(k), L.bz * 64 + Math.round(z), BR.getSeed() + 7150) < 0.78; lamp(yard, k, z, LOW - 0.35, { i: on ? 1.25 : 0, on: on ? 1 : 0, reach: 14, hw: 0.15, hd: 0.6, c: [1.0, 0.66, 0.32], yard: true }); }
      for (const k of [-1, 1]) for (let z = 7.2; z < SIDE; z += 14.4) { const on = hash01(k + 5, L.bz * 64 + Math.round(z), BR.getSeed() + 7151) < 0.82; lamp(yard, k < 0 ? X0 + 0.35 : X1 - 0.35, z, 3.1, { i: on ? 0.62 : 0, on: on ? 1 : 0, reach: 10, hw: 0.1, hd: 0.25, c: [0.86, 0.95, 1.0], wall: k }); }      // and on the walls lamps in cages, a colder light
      for (const q of BR.terminal.clutter(P)) { const b = { x0: q.x - q.d / 2, x1: q.x + q.d / 2 }; box(b.x0, b.x1, q.z - q.w / 2, q.z + q.w / 2, -1, q.h); if (q.kind === 'bench' && q.z >= off && q.z < off + SIDE) lamp(yard, q.x - q.side * 0.4, q.z - off, 1.2, { i: 0.55, reach: 6, hw: 0.1, hd: 0.1, c: [1.0, 0.80, 0.50], yard: false }); }
      for (const x of FENCES) for (const [a, b] of [[0, 20], [26, YARD * SIDE - 26], [YARD * SIDE - 20, YARD * SIDE]]) box(x - 0.05, x + 0.05, a, b, -1, 1.1, { rail: true }); for (const [a, b] of PLATFORMS) for (let z = 7.2; z < YARD * SIDE; z += 14.4) box((a + b) / 2 - 0.35, (a + b) / 2 + 0.35, z - 0.35, z + 0.35, -1, 99); return;
    }
    const here = things(t).filter(q => q.s === s && q.z >= off && q.z < off + SIDE); Q.items = here.map(q => Object.assign({}, q, { z: q.z - off }));
    for (const q of Q.items) { if (q.round) { BR.kit.round(L, q.x, q.z, q.round, -1, q.h); continue; } if (q.w && q.d) { const b = footprint(q), o = Object.assign({ y0: -1, y1: q.h }, b); if (q.kind === 'seats') { o.hop = b; o.on = 'metal'; } L.solids.push(o); } if (q.kind === 'gate') (L.gates || (L.gates = [])).push({ inner: true, acc: q.gate.i, x: q.x, z: q.z, nx: 0, nz: -1, y: 0 }); }
    if (!s) for (const x of FENCES) for (const [a, b] of [[FROM, 74], [99, TO]]) box(x - 0.05, x + 0.05, a, b, -1, 1.10, { rail: true });      // a way across is only left under the deck
    if (s) {                                               // what keeps one from falling off the deck: open only where the stairs arrive
      const D0 = DECK.z0 * CELL, D1 = DECK.z1 * CELL, gaps = PLATFORMS.map(([a, b]) => [(a + b) / 2 - WIDE / 2, (a + b) / 2 + WIDE / 2]), e = [X0, ...gaps.flat(), X1]; for (let i = 0; i < e.length; i += 2) for (const z of [D0, D1]) box(e[i], e[i + 1], z - 0.12, z + 0.12, -0.5, 1.08, { rail: true });
    }
    if (s) for (const q of shops(t)) if (!q.shut) {        // in a shop: its front but for the door, the leaf that stands open, and what the trade has put there
      const V = BR.shops, z = CORE.z1 * CELL + HALF, [a, b] = V.doorway(q), at = (u0, u1, d0, d1, h) => box(q.x + u0, q.x + u1, z - d1, z - d0, -0.5, h); at(-CELL, a, -0.05, 0.12, 9); at(b, CELL, -0.05, 0.12, 9); at(q.door > 0 ? b - 0.06 : a, q.door > 0 ? b : a + 0.06, 0.10, b - a, 2.4); for (const [u0, u1, d0, d1, h] of V.solids(q)) at(u0, u1, d0, d1, h); const dim = V.TRADES[q.no].dim; for (const [u, d] of V.lampsOf(q)) lamp(deck, q.x + u, z - d - off, V.H - 0.05, { i: dim ? 0.30 : 0.60, reach: 7, hw: 0.47, hd: 0.15, c: dim ? [0.78, 0.55, 1.0] : [1.0, 1.0, 0.96] });
    }
    // Light: by day it falls through strips in the roof and in from both sides, where there is nothing but lawn; by night there are only the lamps
    const day = !t.night; if (hall && s) for (let z = 3.6; z < SIDE; z += 7.2) for (const x of [8.6, 18.7, 28.8, 38.9, 49.0]) { if (day) lamp(hall, x, z, LID - 0.1, { i: 1.25, reach: 19, hw: 4.6, hd: 0.7, lofty: true, c: [1.05, 1.0, 0.92], roof: true }); if (day ? (z + x) % 14.4 < 7.2 : true) lamp(hall, x + 3.6, z, LID - 1.55, { i: day ? 0.30 : 1.0, reach: 16, hw: 0.3, hd: 0.3, lofty: true, high: true }); }
    if (deck) for (let z = DECK.z0 * CELL + 1.8 - off; z < DECK.z1 * CELL - off; z += 3.6) for (let x = 7.2; x < 52; x += 7.2) { const in_ = z + off > CORE.z0 * CELL - 0.1 && z + off < CORE.z1 * CELL + 0.1 && x > CORE.x0 * CELL && x < CORE.x1 * CELL; if (!in_ && Math.round(z / 3.6) % 2) lamp(deck, x, z, 3.55, { i: day ? 0.55 : 0.95, reach: 11, hw: 0.9, hd: 0.15, hang: true }); }
    if (!s && hall) {
      for (let z = 1.8; z < SIDE; z += 3.6) if (day) for (const x of [X0 + 0.5, X1 - 0.5]) lamp(hall, x, z, 2.4, { i: 1.35, reach: 17, hw: 0.2, hd: 1.7, c: [1.03, 1.0, 0.95], side: true });
      for (let z = 1.8; z < SIDE; z += 3.6) { const a = z + off; if (a < DECK.z0 * CELL || a > DECK.z1 * CELL) continue; for (let x = 7.2; x < 52; x += 7.2) lamp(hall, x, z, RISE - SLAB - 0.55, { i: 0.62, reach: 10, hw: 0.12, hd: 0.12, spot: true }); }      // black and low under the deck, with lamps of its own
      if (t.night) for (const [a, b] of PLATFORMS) for (let z = 5.4; z < SIDE; z += 7.2) { const q = z + off; if (q > FROM && q < TO && (q < DECK.z0 * CELL || q > DECK.z1 * CELL)) for (const x of [a + 0.9, b - 0.9]) lamp(hall, x, z, 2.9, { i: 0.50, reach: 8, hw: 0.1, hd: 1.0, strip: true }); }
    }
  }

  function line(r) { r.walls = [[INF, T.STONE, [0.50, 0.50, 0.49]]]; r.floor = [T.STONE, [0.52, 0.52, 0.51]]; r.basin = [T.STONE, [0.46, 0.45, 0.43]]; r.top = [T.PAINT, [0.14, 0.145, 0.15]]; r.sill = r.walls[0].slice(1); r.under = r.walls[0].slice(1); r.base = null; r.band = ORANGE; }

  // For the way into the terminal by name: on the deck, at the rail, looking down on the platforms
  const overlook = () => { const t = ring().list[0]; return { x: 20.7, z: start(t) + DECK.z1 * CELL - 0.75, s: 1, yaw: Math.PI - 0.62, pitch: -0.16 }; };
  const titled = z => { const P = place(Math.floor(z / SIDE)); return P.t ? [`Terminal ${P.t.name}`, 'The bus terminal'] : [`${P.from.name} to ${P.to.name}`, 'The yard']; };
  BR.terminal = { ring, place, start, gateAt, sideAt, anywhere, base, dress, line, things, parked, flights, footprint, shops, overlook, titled, isKind, KINDS, TINT, ORANGE, HALL, YARD, X0, X1, ROAD, LID, LOW, LENGTH, PLATFORMS, LANES, FENCES, COLUMNS, FROM, TO, DECK, CORE, RUN, WIDE, say: SAY };
}, true);
