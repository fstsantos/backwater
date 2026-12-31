/* The metro, a level of its own: one line of stations that comes back to where it began. Every station lies under a point of
   the building above (a street, a parking garage, a playground, a hall of the public offices), all of them round the start,
   and is reached from there and from nowhere else.
   The line is laid out straight, along z, in the column of blocks 0, and goes on for ever in both directions: after the last
   station comes the first one again, and whoever stays on the train gets back to where they got on.
   ring()  : the stations of a maze: what they are called, which point of the building they belong to, how they look
   base()  : one storey of a block, as layout.js wants it
   dress() : lamps, what is in the way and what stands where
   build() : polygons. What moves (trains, doors, steps, lifts) is in carriage.js and trains.js */
'use strict';
BR.module(function (BR) {
  const { CELL, SUB, SUBM, RISE, SLAB, FLOORS, START, VOID, HIGH, HALF, E, T, Z, Rng, hash, hash01, clamp, lerp, smooth, mod } = BR, N = BR.BLOCK, SIDE = BR.SIDE, M1 = N + 1, NS = N * SUB, S = BR.shapes, TAU = 6.283185307, INF = 99, W1 = [1, 1, 1];
  // Measures the trains share: u is the distance from the middle of the station, x = MID - u for the line towards +z and MID + u for the one towards -z
  const MID = SIDE / 2, TRACK = 9.0, HALFCAR = 1.45, PIT = -1.2, DOOR = 4.8, CAR = 14.4, EDGE = 7.2, LIP = 7.46, WALL = 11.9, LANE = 1.5, STEP = 1.0, SPEED = 0.62;

  // ---- the line --------------------------------------------------------------------------------
  // Yellow: deep, glass doors along the platform. Blue: old, low and broad, open platforms on both sides of the trains. Green: a vault, lit from below
  const LOOK = BR.METRO = [
    { key: 'yellow', band: [0.93, 0.70, 0.045], ink: [0.05, 0.05, 0.055], wall: [T.STONE, [0.80, 0.745, 0.665]], floor: [T.DECK, [0.80, 0.82, 0.85]], top: [T.STONE, [0.70, 0.655, 0.59]], loud: [T.TILE, [0.10, 0.17, 0.34]], steel: [0.10, 0.10, 0.11], glow: [0.98, 1.0, 1.02] },
    { key: 'blue', band: [0.088, 0.19, 0.60], ink: [0.95, 0.96, 1.0], wall: [T.STONE, [0.62, 0.60, 0.565]], floor: [T.DECK, [0.50, 0.485, 0.47]], top: [T.PAINT, [0.40, 0.405, 0.41]], loud: [T.TILE, [0.16, 0.30, 0.52]], steel: [0.16, 0.17, 0.18], glow: [0.92, 1.0, 1.04] },
    { key: 'green', band: [0.088, 0.335, 0.165], ink: [0.95, 0.98, 0.95], wall: [T.STONE, [0.68, 0.66, 0.62]], floor: [T.DECK, [0.60, 0.575, 0.535]], top: [T.PAINT, [0.36, 0.52, 0.34]], loud: [T.TILE, [0.33, 0.245, 0.36]], steel: [0.13, 0.14, 0.13], glow: [1.0, 1.0, 0.94] },
  ];
  // What the stations are called, by what lies above them
  const NAMES = {
    street: ['Jardim Saturno', 'Vila Neblina', 'Rua Sem Saída', 'Vila Repetida', 'Alto das Telhas', 'Jardim da Espera', 'Vila Domingo', 'Bela Cerca', 'Jardim das Antenas', 'Vila Vazia'],
    garage: ['Subsolo', 'Vagas', 'Shopping Eco', 'Rampa', 'Piso Vermelho', 'Carrinhos'],
    meadow: ['Parque Infantil', 'Gangorra', 'Praça do Balanço', 'Gramado', 'Escorregador', 'Céu Pintado'],
    bureau: ['Repartições', 'Segunda Via', 'Protocolo', 'Senha Central', 'Guichê Único', 'Firma Reconhecida'],
  };
  let kept = null;
  function ring() { const seed = BR.getSeed(); if (!kept || kept.seed !== seed) kept = BR.asBuilding(() => plot(seed)); return kept; }
  // Which kind of place a block is that a station could belong to
  function kindAt(x, z, s) { if (BR.garageAt(x, z, s)) return 'garage'; if (BR.town(x, z, s)) return 'street'; return BR.outsideAt(x, z, s) && !BR.aloft(x, z, s) ? 'meadow' : null; }
  function plot(seed) {
    const rng = new Rng(hash(4, 1974, seed)), list = [], n = 8 + rng.int(5), far = (x, z, d) => list.every(q => Math.max(Math.abs(q.bx - x), Math.abs(q.bz - z)) >= d), put = (kind, bx, bz, s) => list.push({ kind, bx, bz, s, near: list.length === 0, h: hash(bx * 8 + s, bz, seed + 6100) });
    // One of each kind near the start: the street above it, the garage beside it, the playground next door, the offices of the first sector
    { const o = []; for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) if (BR.town(x, z, START + 1)) o.push([x, z, Math.hypot(x, z) + rng.f()]); o.sort((a, b) => a[2] - b[2]); if (o.length) put('street', o[0][0], o[0][1], START + 1); }
    { const G = BR.garageIn(0, 0); if (G) { const o = []; for (let z = G.z0; z < G.z1; z++) for (let x = G.x0; x < G.x1; x++) o.push([x, z, ((x - G.x0 + z - G.z0) & 1 ? 0 : 5) + rng.f()]); o.sort((a, b) => a[2] - b[2]); put('garage', o[0][0], o[0][1], clamp(START, G.s0, G.s0 + G.n - 1)); } }
    for (const [x, z] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) if (kindAt(x, z, START) === 'meadow') { put('meadow', x, z, START); break; }
    const desk = (x, z) => { for (let d = 0; d < 5; d++) for (let b = -d; b <= d; b++) for (let a = -d; a <= d; a++) if (Math.max(Math.abs(a), Math.abs(b)) === d && !BR.tongue(x + a, z + b) && (x + a || z + b)) return [x + a, z + b]; return [x, z]; };   // where they write in Portuguese, as in the whole metro
    { const [x, z] = desk(0, 0); put('bureau', x, z, START); }
    for (let t = 0; t < 4000 && list.length < n; t++) {
      const a = rng.f() * TAU, r = 3 + rng.f() * (4 + t * 0.004), x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r), s = rng.int(FLOORS - 1), k = rng.chance(0.012) ? 'bureau' : kindAt(x, z, s), have = list.filter(q => q.kind === k).length; if (!k || have > Math.ceil(n / 3) || !far(x, z, 2)) continue;
      if (k === 'bureau') { const [p, q] = desk(x, z); if (far(p, q, 2)) put(k, p, q, s); } else put(k, x, z, s);
    }
    // In a circle: in the order in which they lie round the start
    for (const q of list) q.way = Math.atan2(q.bz + 0.01, q.bx + 0.02); list.sort((a, b) => a.way - b.way); const home = list.findIndex(q => q.near), all = home > 0 ? list.slice(home).concat(list.slice(0, home)) : list, bag = {}, turn = rng.int(2); let at = 0;
    all.forEach((q, i) => {
      const r = new Rng(q.h), names = bag[q.kind] || (bag[q.kind] = NAMES[q.kind].slice().sort((a, b) => hash(a.length * 31 + a.charCodeAt(1), a.charCodeAt(0), seed) - hash(b.length * 31 + b.charCodeAt(1), b.charCodeAt(0), seed)));
      q.i = i; q.name = names.shift() || `Estação ${i + 1}`; q.style = i === 0 ? 0 : [0, 1, 2, 0, 2, 1][(i + turn * 3) % 6]; q.at = at; at += 5 + r.int(4);      // at: the first of its three blocks; between two stations lie two to five of tunnel
      q.C = q.style === 0 ? (i === 0 ? 3 : 3 + r.int(2)) : q.style === 1 ? 1 : 2; q.E = q.kind === 'street' ? (q.C < 4 && r.chance(0.5) ? 2 : 1) : 0; q.up = q.C + q.E; q.no = 1 + i;
      q.lanes = q.style === 0 ? (i === 0 || r.chance(0.5) ? 5 : 4) : 3; q.dead = r.chance(0.35) ? r.int(q.lanes) : -1; q.long = 1 + r.int(5);      // dead: one of the escalators stands still
    });
    // Somewhere further along they save electricity: most of the lamps are out. Never where one gets in first, nor at the next stop
    if (all.length > 4) { const k = 2 + hash(seed, 6120, 3) % (all.length - 3); all[k].dim = true; const j = k + (all.length >> 1); if (all.length > 9 && j < all.length - 1) all[j].dim = true; }
    return { seed, list: all, blocks: at, length: at * SIDE };
  }
  // What lies in block bz of the line: station st and which of its three blocks, or the tunnel after st
  function place(bz) {
    const R = ring(), m = mod(bz, R.blocks); let q = R.list[0]; for (const o of R.list) if (o.at <= m) q = o; const j = m - q.at; return j < 3 ? { st: q, j, lap: Math.floor(bz / R.blocks) } : { st: null, from: q, to: R.list[(q.i + 1) % R.list.length], k: j - 3, lap: Math.floor(bz / R.blocks) };
  }
  // The middle of station st nearest to z, in metres
  const middle = (st, z = 0) => { const R = ring(), c = (st.at + 1.5) * SIDE; return c + Math.round((z - c) / R.length) * R.length; };

  // ---- rooms -----------------------------------------------------------------------------------
  // In cells of the station, z from 0 to 48. key: what belongs together; shell: walls and ceiling are drawn here and not by build.js
  const FOOT = 17;                                         // where the long escalators begin; they climb 5.4 m on 10.8, one storey on three cells
  const tops = new Map();
  function volumes(st) {
    let v = tops.get(st); if (v) return v; const C = st.C, wide = st.style === 1, x0 = wide ? 3 : 4, x1 = 16 - x0, top = FOOT + 3 * C, o = (key, x0, x1, z0, z1, s0, n, more) => Object.assign({ key, x0, x1, z0, z1, s0, n, lid: 3.6 }, more);
    v = [
      o('hall', x0, x1, 0, 16, 0, 1, { shell: !wide, lid: wide ? 4.0 : 5.2 }), o('hall', x0, x1, 32, 48, 0, 1, { shell: !wide, lid: wide ? 4.0 : 5.2 }), o('well', x0, x1, 16, 32, 0, C + 1, { lid: st.style ? 4.0 : 4.6 }),
      o('gal', x0 - 2, x0, 14, 32, C, 1), o('gal', x1, x1 + 2, 14, 32, C, 1), o('gal', x0, x1, 14, 16, C, 1), o('front', x0 - 2, x1 + 2, 32, 40, C, 1),
    ];
    if (st.E) v.push(o('exit', 6, 10, 40, 42 + 3 * st.E, C, st.E + 1, { shell: true, lid: 4.6 }));
    v.top = top; tops.set(st, v); if (tops.size > 60) tops.delete(tops.keys().next().value); return v;
  }
  const TUNNEL = [{ key: 'tunnel', x0: 4, x1: 7, z0: 0, z1: 16, s0: 0, n: 1, lid: 3.4, shell: true }, { key: 'tunnel', x0: 9, x1: 12, z0: 0, z1: 16, s0: 0, n: 1, lid: 3.4, shell: true }];
  // Open to the storey below?
  function hole(st, v, x, z, s) {
    if (s <= v.s0) return 0; if (v.key === 'exit') return z < 40 + 3 * (s - v.s0) ? 1 : 0; if (s < st.C) return 1; const top = FOOT + 3 * st.C; if (z < top) return 1;
    return st.style === 1 && (x < 6 || x > 9) && x !== 3 && x !== 12 && z > 21 && z < 30 ? 1 : 0;      // from the hall of the blue ones one looks down on the trains
  }
  function probe(x, bz, z, s) {
    if (z < 0) { bz--; z += N; } else if (z >= N) { bz++; z -= N; } if (x < 0 || x >= N) return null; const P = place(bz), zl = P.st ? z + P.j * N : z;
    for (const v of P.st ? volumes(P.st) : TUNNEL) if (x >= v.x0 && x < v.x1 && zl >= v.z0 && zl < v.z1 && s >= v.s0 && s < v.s0 + v.n) return { v, P, z: zl, cv: P.st ? hole(P.st, v, x, zl, s) : 0 }; return null;
  }
  // What stands between two cells
  function between(a, b, x, along) {                      // x: the cell, for an edge across the line; along: the edge runs along the line
    if (!a || !b) return E.WALL; const p = a.v.key, q = b.v.key, pair = p + ' ' + q, st = a.P.st || b.P.st;
    if (p === 'tunnel' || q === 'tunnel') { if (p === q) return E.OPEN; return !along && (x === 5 || x === 10) ? E.OPEN : E.WALL; }
    if (p === 'hall' && q === 'hall' && along && x === 8 && st.style === 0) return doorway(a.z) ? E.OPEN : E.WALL;      // the two halves of a yellow station are tubes with a wall between them
    if (/exit/.test(pair) && p !== q) return !along && a.z === 39 ? E.OPEN : E.WALL;
    if (!a.cv === !b.cv) return E.OPEN; if (p === 'exit') return E.OPEN; if (!along && b.z === FOOT + 3 * st.C && x > 5 && x < 10) return E.OPEN;   // where the escalators arrive
    return E.RAIL;
  }
  const doorway = z => (z > 3 && z < 6) || (z > 9 && z < 12) || (z > 35 && z < 38) || (z > 41 && z < 44);

  const roots = new Map();
  function base(bx, bz, s) {
    const L = { bx, bz, s, gx: bx * N, gz: bz * N, rooms: [], cell: new Uint8Array(N * N), cv: new Uint8Array(N * N), cel: new Float32Array(N * N).fill(3), ex: new Uint8Array(M1 * N).fill(E.WALL), ez: new Uint8Array(N * M1).fill(E.WALL), h: new Float32Array(NS * NS).fill(VOID), pit: new Uint8Array(NS * NS), walks: [], bars: [], wells: [], metro: null, solids0: [] };
    const room = o => { const r = Object.assign({ id: L.rooms.length, n: 1, k: 0, s0: s, w: o.x1 - o.x0, d: o.z1 - o.z0, area: (o.x1 - o.x0) * (o.z1 - o.z0), big: false, rnd: 0.5, theme: Z.METRO, pool: false, ax: 1, kind: 'metro', light: 'normal', lid: 3, sea: s ? -0.1 : -1.5, bed: 0, dry: true, vast: true, look: 0, gal: 0, hum: 0, lap: 0, style: 0, lang: 0, last: true, well: false, part: 'rock' }, o); r.ceil = r.last ? r.lid : RISE; r.root = r; BR.line(r, null, s); L.rooms.push(r); return r; };
    room({ x0: 0, x1: N, z0: 0, z1: N, kind: 'tunnel', rock: true, light: 'black' }); if (bx) return L;
    const P = place(bz), st = P.st, z0 = st ? P.j * N : 0, list = st ? volumes(st) : TUNNEL, of = [L.rooms[0]]; L.metro = { P, st, z0 };
    list.forEach((v, i) => {
      if (s < v.s0 || s >= v.s0 + v.n || v.z1 <= z0 || v.z0 >= z0 + N) return; const k = s - v.s0, r = room({ x0: v.x0, x1: v.x1, z0: Math.max(0, v.z0 - z0), z1: Math.min(N, v.z1 - z0), n: v.n, k, s0: v.s0, lid: v.lid, last: k === v.n - 1, shell: !!v.shell, part: v.key, style: st ? st.style : (P.from.style), hum: hash01(bz, i, 6110) < 0.5 ? 0 : 0.5, rnd: hash01(bz, i, 6111) });
      const id = BR.getSeed() + ':' + bz + ',' + i; if (!roots.has(id)) { roots.set(id, r); if (roots.size > 300) roots.delete(roots.keys().next().value); } r.root = roots.get(id); for (let z = r.z0; z < r.z1; z++) for (let x = r.x0; x < r.x1; x++) L.cell[x + z * N] = r.id;
    });
    for (let z = 0; z <= N; z++) for (let x = 0; x <= N; x++) {
      const me = z < N && x < N ? probe(x, bz, z, s) : null; if (z < N) L.ex[x + z * M1] = between(x ? probe(x - 1, bz, z, s) : null, x < N ? probe(x, bz, z, s) : null, x, true); if (x < N) L.ez[x + z * N] = between(probe(x, bz, z - 1, s), probe(x, bz, z, s), x, false);
      if (!me) continue; const i = x + z * N, r = L.rooms[L.cell[i]], up = s < FLOORS - 1 ? probe(x, bz, z, s + 1) : null; L.cv[i] = me.cv; L.cel[i] = r.last ? r.lid : up && up.cv ? HIGH : RISE - SLAB;
      const pit = !s && (me.v.key === 'tunnel' || x === 5 || x === 10 || (st && st.style !== 1 && (x === 4 || x === 11))); for (let b = 0; b < SUB; b++) for (let a = 0; a < SUB; a++) L.h[x * SUB + a + (z * SUB + b) * NS] = me.cv ? VOID : pit ? PIT : 0;
    }
    if (st) stairs(L, st, z0, s);
    if (!s) track(L, st, z0);
    return L;
  }
  // The lanes of a bank of escalators: where their middles are, which way they run (1 up, -1 down, 0 stands still, null: steps that never moved)
  function lanes(st, exit) {
    const n = exit ? 3 : st.lanes, o = []; for (let i = 0; i < n; i++) o.push({ x: MID + (i - (n - 1) / 2) * LANE, run: n === 5 ? [1, 1, 1, -1, -1][i] : n === 4 ? [1, 1, -1, -1][i] : [1, null, -1][i] }); if (!exit && st.dead >= 0 && o[st.dead].run) o[st.dead].run = 0; return o;
  }
  // One storey of every bank, in cells of the station: { z: where it starts, s, exit, foot, head }
  function flights(st) { const o = []; for (let k = 0; k < st.C; k++) o.push({ z: FOOT + 3 * k, s: k, exit: false, foot: !k, head: k === st.C - 1 }); for (let k = 0; k < st.E; k++) o.push({ z: 40 + 3 * k, s: st.C + k, exit: true, foot: !k, head: k === st.E - 1 }); return o; }
  function stairs(L, st, z0, s) {
    for (const f of flights(st)) {
      if (f.s !== s || f.z < z0 || f.z >= z0 + N) continue; const a = (f.z - z0) * CELL, r = L.rooms.find(r => r.part === (f.exit ? 'exit' : 'well')), l = lanes(st, f.exit), put = (x0, x1, more) => L.walks.push(Object.assign({ x0, x1, z0: a, z1: a + 3 * CELL, y0: 0, y1: RISE, dir: 2, kind: 'lane', room: r.id, t: 0.62, solid: f.foot, guard: true, on: 'metal' }, more));
      for (const q of l) put(q.x - LANE / 2, q.x + LANE / 2, { run: q.run || 0 });
      const rail = x => { for (let i = 0; i < 12; i++) { const y = (i + 1) * RISE / 12; L.bars.push({ x0: x - 0.14, x1: x + 0.14, z0: a + i * 0.9, z1: a + (i + 1) * 0.9, y0: f.foot ? -99 : y - 1.1, y1: y + 0.94, rail: true }); } if (f.foot) L.bars.push({ x0: x - 0.14, x1: x + 0.14, z0: a - 1.0, z1: a, y0: -1, y1: 0.98, rail: true }); };
      for (const q of l) rail(q.x - LANE / 2); rail(l[l.length - 1].x + LANE / 2);
      if (f.exit) for (const k of [-1, 1]) L.bars.push({ x0: k < 0 ? 6 * CELL : MID + 2.4, x1: k < 0 ? MID - 2.4 : 10 * CELL, z0: a, z1: a + 3 * CELL, y0: -99, y1: 99 });
    }
    for (const f of flights(st)) if (f.head && f.s + 1 === s && f.z + 3 > z0 && f.z + 3 <= z0 + N) {      // the ends of the rails on the floor above, and what closes the rest of the way there
      const a = (f.z + 3 - z0) * CELL, l = lanes(st, f.exit), w = l.length * LANE / 2; for (let i = 0; i <= l.length; i++) { const x = MID - w + i * LANE; L.bars.push({ x0: x - 0.14, x1: x + 0.14, z0: a, z1: a + 1.0, y0: -1, y1: 0.98, rail: true }); }
      if (f.exit) for (const k of [-1, 1]) for (const [u, z, d] of [[2.4, a - 3 * CELL, 3 * CELL], [3.6, a, 2 * CELL]]) L.bars.push({ x0: k < 0 ? 5 * CELL : MID + u, x1: k < 0 ? MID - u : 11 * CELL, z0: z, z1: z + d, y0: -99, y1: 99 });      // beside the tube and its last landing there is only earth
      if (!f.exit) for (const [x0, x1] of [[6 * CELL, MID - w], [MID + w, 10 * CELL]]) L.bars.push({ x0, x1, z0: a - 0.06, z1: a + 0.06, y0: -0.3, y1: 0.98, rail: true });
    }
  }
  // The edge of the platform that reaches out to the trains; one can climb onto it from the track. In a tunnel there is only a narrow way beside the rails
  function track(L, st, z0) {
    const box = (u0, u1, k, z0, z1) => ({ x0: k < 0 ? MID - u1 : MID + u0, x1: k < 0 ? MID - u0 : MID + u1, z0, z1 });
    for (const k of [-1, 1]) {
      const wall = st ? (st.style === 1 ? 0 : WALL) : TRACK + 2.0; if (wall) L.bars.push(Object.assign(box(wall, 14.4, k, 0, SIDE), { y0: -99, y1: 99 })); if (!st) { L.bars.push(Object.assign(box(0, TRACK - 2.0, k, 0, SIDE), { y0: -99, y1: 99 })); continue; }
      const lip = (u0, u1, p0, p1) => { const r = L.rooms.find(r => r.part !== 'rock'); for (let z = 0; z < N; z += 4) { const c = z * CELL, d = c + 4 * CELL; L.walks.push(Object.assign(box(u0, u1, k, c, d), { y0: 0, y1: 0, dir: 0, kind: 'lip', perch: true, room: r.id, t: 0.25, solid: false, guard: false, on: 'tile' })); L.bars.push(Object.assign(box(Math.min(u0, u1), Math.max(u0, u1), k, c, d), { y0: -1.3, y1: -0.16, perch: box(p0, p1, k, c, d) })); } };
      lip(EDGE - 0.02, LIP, EDGE - 0.8, LIP); if (st.style === 0) for (let i = -19; i <= 19; i++) { const c = 24 * CELL + i * DOOR - z0 * CELL, door = Math.abs(i) <= 16, a = c + (door ? 0.72 : -DOOR / 2), b = c + DOOR + (Math.abs(i + 1) <= 16 && i + 1 <= 16 ? -0.72 : -DOOR / 2); if (b > 0 && a < SIDE) L.solids0.push(Object.assign(box(EDGE - 0.04, EDGE + 0.08, k, Math.max(0, a), Math.min(SIDE, b)), { y0: -1, y1: 2.9 })); } if (st.style === 1) lip(2 * TRACK - LIP, 2 * TRACK - EDGE + 0.02, 2 * TRACK - LIP, 2 * TRACK - EDGE + 0.8);
    }
  }

  // What the rooms are lined with
  function line(r) {
    const O = LOOK[r.style], hall = r.part === 'front' || r.part === 'gal'; r.band = O.band; r.bare = r.part === 'exit'; r.basin = [T.STONE, [0.20, 0.19, 0.18]]; r.sill = [T.PAINT, [0.55, 0.55, 0.54]]; r.floor = O.floor; r.top = r.part === 'well' ? (r.style ? O.top : [T.PANEL, [0.92, 0.90, 0.86]]) : hall ? [T.PAINT, [0.52, 0.52, 0.50]] : O.top;
    r.walls = r.part === 'tunnel' || r.rock ? [[INF, T.STONE, [0.42, 0.40, 0.37]]] : hall ? [[0.14, T.PAINT, [0.16, 0.16, 0.17]], [2.5, ...O.loud], [INF, ...O.wall]] : r.style === 1 && (r.part === 'hall' || r.part === 'well' && !r.k) ? [[0.14, T.PAINT, [0.16, 0.16, 0.17]], [2.38, ...O.loud], [2.46, T.PAINT, [0.86, 0.87, 0.88]], [INF, ...O.wall]] : [[INF, ...O.wall]]; r.under = r.walls[0].slice(1); r.base = null;
  }

  BR.metro = { ring, place, middle, base, line, lanes, flights, volumes, doorway, LOOK, MID, TRACK, HALFCAR, PIT, DOOR, CAR, EDGE, LIP, WALL, LANE, STEP, SPEED, FOOT };
}, true);
