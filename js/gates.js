/* The ways between the metro and the rest of the building. Every station has one: in a neighbourhood a proper entrance with
   stairs that go down into the dark, elsewhere a pair of doors in a wall, or by themselves on the lawn. Here and there stands
   another door that leads to anywhere in the metro. L.gates of a block says where they are; trains.js takes one through */
'use strict';
BR.module(function (BR) {
  const { CELL, RISE, HALF, T, Z, E, Rng, hash, hash01, clamp, lerp } = BR, N = BR.BLOCK, SIDE = BR.SIDE, S = BR.shapes, M = BR.metro, U = 1.8, UV = [[0, 0], [1, 0], [1, 1], [0, 1]], UP = [0, 1, 0];
  const { write, width, pad, bend, mark, unit } = BR.bureau.tools, over = BR.bureau.over, STEEL = [0.74, 0.76, 0.77], WHITE = [0.95, 0.95, 0.93];
  const FLOOR = 0.15, FLAT = 3.9, DEEP = 10.8, WIDE = 7.2;     // an entrance: its floor, how far in the stairs begin, how deep the whole building is and how wide

  // The station that has its way out in a block, or null
  const own = (bx, bz, s, level) => M.ring().list.find(q => q.bx === bx && q.bz === bz && q.s === s && (q.kind === 'bureau' ? 1 : 0) === level) || null;
  const luck = (L, k) => hash01(L.bx * 13 + L.s * 5 + k, L.bz, BR.getSeed() + 6200);
  const put = (L, g) => { (L.gates || (L.gates = [])).push(g); return g; };

  // ---- in the streets --------------------------------------------------------------------------
  // rows: the sides of the streets as [front, first tile behind the pavement, runs along x?]; free: is there room; fill, block: puts tiles on the map, keeps others from building there
  function street(L, D, rows, { free, fill, block }) {
    const st = own(L.bx, L.bz, L.s, 0); if (!st || st.kind !== 'street') return; const w = WIDE / U, all = [];
    for (const [d, kerb] of rows) for (let a = 3; a < 32 - w - 2; a++) {
      const v = d < 2, sg = d & 1 ? -1 : 1, box = (p, q, u0, u1) => { const c0 = kerb + (sg > 0 ? p : -q), c1 = kerb + (sg > 0 ? q : -p); return v ? [c0, u0, c1, u1] : [u0, c0, u1, c1]; }; if (!free(...box(0, 8, a - 1, a + w + 1))) continue; const under = box(1, 13, a - 1, a + w + 1).map(e => e * U), tower = D.wells.some(q => q.x0 < under[2] && q.x1 > under[0] && q.z0 < under[3] && q.z1 > under[1]);
      all.push({ d, v, sg, a, box, tower, q: Math.abs(a + w / 2 - 16) + hash01(a, d * 7 + kerb, st.h) * 2 });
    }
    if (!all.length) return; all.sort((p, q) => (p.tower - q.tower) * 100 + p.q - q.q); const o = all[0], [x0, z0, x1, z1] = o.box(1, 7, o.a, o.a + w).map(e => e * U), front = { x: o.v ? (o.d ? x1 : x0) : (x0 + x1) / 2, z: o.v ? (z0 + z1) / 2 : o.d === 3 ? z1 : z0 }, nx = [-1, 1, 0, 0][o.d], nz = [0, 0, -1, 1][o.d];
    fill(...o.box(1, 7, o.a, o.a + w), 8); fill(...o.box(0, 1, o.a, o.a + w), 5); block(...o.box(0, 13, o.a - 1, o.a + w + 1)); D.station = { x0, z0, x1, z1, d: o.d, st: st.i, x: front.x, z: front.z, nx, nz };      // behind it, where the tube still lies close under the lawn, there may be no cellar
    const f = S.frame(front.x, front.z, nx, nz), solid = (u0, u1, v0, v1, y0, y1, more) => { const a = f.p(u0, 0, -v0), b = f.p(u1, 0, -v1); L.solids.push(Object.assign({ x0: Math.min(a[0], b[0]), z0: Math.min(a[2], b[2]), x1: Math.max(a[0], b[0]), z1: Math.max(a[2], b[2]), y0, y1 }, more)); }, H = WIDE / 2; for (const k of [-1, 1]) solid(Math.min(k * H, k * (H - 0.35)), Math.max(k * H, k * (H - 0.35)), 0, DEEP, -4, 4.4);
    solid(-3.95, -3.25, -1.15, -0.87, -1, 5); solid(-H, H, FLAT + 2.2, DEEP, -4, 4.4); for (const k of [-1, 1]) solid(Math.min(k * 2.42, k * H), Math.max(k * 2.42, k * H), FLAT - 0.02, DEEP, -4, 4.4); for (const u of [-2.25, -0.75, 0.75, 2.25]) solid(u - 0.14, u + 0.14, FLAT - 1.0, FLAT + 2.2, -4, 1.1, { rail: true }); solid(H - 1.75, H - 0.35, 0.10, 0.22, -1, 2.6);
    const p = f.p(0, 0, 1.4), m = [f.p(-2.42, 0, -FLAT - 0.6), f.p(2.42, 0, -DEEP)]; put(L, { st: st.i, kind: 'street', x: p[0], z: p[2], nx, nz, y: 0, mouth: { x0: Math.min(m[0][0], m[1][0]), x1: Math.max(m[0][0], m[1][0]), z0: Math.min(m[0][2], m[1][2]), z1: Math.max(m[0][2], m[1][2]) } });
  }
  // How high the floor lies in there: level, and then the first metres of the stairs, which belong to the metro already
  function height(D, x, z) { const Q = D.station, v = -((x - Q.x) * Q.nx + (z - Q.z) * Q.nz); return FLOOR - Math.max(0, v - FLAT) / 2; }
  const within = (D, x, z) => !!D.station && x >= D.station.x0 && x <= D.station.x1 && z >= D.station.z0 && z <= D.station.z1;

  // ---- in walls and on lawns -------------------------------------------------------------------
  // A free piece of wall for a pair of doors, in one of the rooms
  function wall(L, rooms, dice, any) {                     // any: even where something hangs already
    const kit = BR.kit, r = new Rng(dice), o = [], hit = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
    for (const q of rooms) for (const f of kit.runs(L, q)) for (let i = 0; i < f.n; i++) { const e = kit.face(f.d, f.d < 2 ? f.x : f.x + i, f.d < 2 ? f.z + i : f.z, 1), b = e.rect(-1.45, 1.45, 0.02, 1.9); if (!any && !kit.free(L, e) || L.solids.some(s => hit(s, b) && s.y1 > 0.2) || L.pillars.some(p => p.x + p.s > b.x0 && p.x - p.s < b.x1 && p.z + p.s > b.z0 && p.z - p.s < b.z1) || L.walks.some(w => hit(w, b))) continue; o.push([e, r.f() + (f.n > 2 && i && i < f.n - 1 ? -0.6 : 0)]); }
    if (!o.length) return null; o.sort((a, b) => a[1] - b[1]); const f = o[0][0]; kit.claim(L, f); kit.glow(L, rooms.find(q => L.cell[f.x + f.z * N] === q.id) || rooms[0], f, 0, 2.4, { i: 0.5, reach: 7, c: [1.0, 0.98, 0.92] }); return f;
  }
  // No wall for it at all: then the doors stand by themselves in the middle of the largest room
  function alone(L, rooms, st) {
    const r = new Rng(st.h); for (const gap of [1.5, 0.9, 0.5]) for (let t = 0; t < 400; t++) { const q = rooms[Math.min(rooms.length - 1, Math.floor(t / 120))], x = r.range(q.x0 * CELL + 2, q.x1 * CELL - 2), z = r.range(q.z0 * CELL + 2, q.z1 * CELL - 2), i = Math.floor(x / CELL) + Math.floor(z / CELL) * N, nx = r.int(2) ? 1 : -1; if (L.cell[i] !== q.id || L.cv[i]) continue; const b = { x0: x - 1 - gap, x1: x + 1 + gap, z0: z - 1.3 - gap / 2, z1: z + 1.3 + gap / 2 }; if (L.solids.some(s => s.x0 < b.x1 && s.x1 > b.x0 && s.z0 < b.z1 && s.z1 > b.z0) || L.pillars.some(p => Math.abs(p.x - x) < 1.6 + gap && Math.abs(p.z - z) < 1.8) || L.walks.some(s => s.x0 < b.x1 && s.x1 > b.x0 && s.z0 < b.z1 && s.z1 > b.z0)) continue; put(L, { st: st.i, kind: 'free', x, z, nx, nz: 0, y: 0, indoors: true }); L.solids.push({ x0: x - 0.42, x1: x + 0.42, z0: z - 1.25, z1: z + 1.25, y0: -1, y1: 3 }); return; }
  }
  function inWall(L) {
    const lv = BR.getLevel(), st = own(L.bx, L.bz, L.s, lv), fit = L.rooms.filter(r => !r.well && (lv ? r.k === 0 && r.area > 12 : r.theme === Z.GARAGE)), rooms = (fit.length ? fit : L.rooms.filter(r => !r.well)).sort((a, b) => (a.k - b.k) * 1000 + b.area - a.area); if (!rooms.length) return;
    if (st) { const f = wall(L, rooms.slice(0, 1), st.h) || wall(L, rooms, st.h) || wall(L, rooms, st.h, true); if (!f) alone(L, rooms, st); if (f) put(L, { st: st.i, kind: 'wall', x: f.wx, z: f.wz, nx: f.nx, nz: f.nz, y: 0, lid: rooms[0].lid }); }
    if ((lv ? BR.tongue(L.bx, L.bz) === 0 && luck(L, 1) < 0.045 : luck(L, 1) < 0.16)) { const f = wall(L, rooms, hash(L.bx, L.bz, 77 + L.s)); if (f) put(L, { any: 1 + Math.floor(luck(L, 2) * 1e6), kind: 'wall', x: f.wx, z: f.wz, nx: f.nx, nz: f.nz, y: 0, lid: rooms[0].lid }); }
  }
  // By themselves in the grass. ok(x, z): is there room; y(x, z): how high the lawn is
  function lawn(L, D, ok, y) {
    const st = own(L.bx, L.bz, L.s, 0), any = luck(L, 3) < (D.town ? 0.22 : 0.40), r = new Rng(hash(L.bx * 3 + L.s, L.bz, BR.getSeed() + 6210));
    for (const q of [st && st.kind === 'meadow' ? { st: st.i } : null, any ? { any: 1 + Math.floor(luck(L, 4) * 1e6) } : null, ...BR.portals.lawn(L)]) {
      if (!q) continue; let best = null; for (let t = 0; t < 160 && !best; t++) { const x = r.range(7, SIDE - 7), z = r.range(7, SIDE - 7); if (ok(x, z) && (!L.gates || L.gates.every(g => Math.hypot(g.x - x, g.z - z) > 9))) best = [x, z]; } if (!best) continue;
      const [x, z] = best, h = y(x, z), c = SIDE / 2, ax = Math.abs(x - c) > Math.abs(z - c), nx = ax ? (x > c ? -1 : 1) : 0, nz = ax ? 0 : z > c ? -1 : 1; D.flat.push([x + (q.to ? nx * 1.2 : 0), z + (q.to ? nz * 1.2 : 0), q.to ? 3.4 : 2.4, h]); put(L, Object.assign(q, { kind: 'free', x, z, nx, nz, y: h })); const b = nx ? [0.42, 1.25] : [1.25, 0.42]; L.solids.push({ x0: x - b[0], x1: x + b[0], z0: z - b[1], z1: z + b[1], y0: -2, y1: h + 3 }); if (q.to) BR.portals.rails(L, q); if (q.st !== undefined) { const f = S.frame(x, z, nx, nz), p = f.p(-1.95, 0, 0.1); BR.kit.round(L, p[0], p[2], 0.34, -2, h + 4); }
    }
  }

  // ---- where one comes out ---------------------------------------------------------------------
  const facing = (nx, nz) => Math.atan2(-nx, -nz);
  function outside(st) { const L = BR.blockAt(st.bx, st.bz, st.s), g = (L.gates || []).find(q => q.st === st.i); if (!g) return BR.game.wake(st.kind); const k = g.kind === 'street' ? 0.6 : 1.25; return { x: st.bx * SIDE + g.x + g.nx * k, z: st.bz * SIDE + g.z + g.nz * k, s: st.s, yaw: facing(g.nx, g.nz) }; }
  // Before the entrance of a station in a street, looking at it: the first of them that one sees well, with no tower close by
  function before() {
    const all = M.ring().list, streets = all.filter(q => q.kind === 'street'); let best = null, top = 0; if (!streets.length) { const at = outside(all[0]); return at && Object.assign(at, { yaw: at.yaw + Math.PI }); }
    for (const st of streets) {
      const L = BR.blockAt(st.bx, st.bz, st.s), g = (L.gates || []).find(q => q.st === st.i); if (!g) continue; const W = L.meadow.wells, x0 = g.x - g.nx * 1.4, z0 = g.z - g.nz * 1.4, blocked = (x, z) => x < 1 || z < 1 || x > SIDE - 1 || z > SIDE - 1 || W.some(w => x > w.x0 - 2.4 && x < w.x1 + 2.4 && z > w.z0 - 2.4 && z < w.z1 + 2.4) || L.solids.some(q => x > q.x0 - 0.4 && x < q.x1 + 0.4 && z > q.z0 - 0.4 && z < q.z1 + 0.4);
      for (const turn of [0.35, -0.35, 0.15, -0.15, 0.6, -0.6]) { const c = Math.cos(turn), s = Math.sin(turn), dx = g.nx * c - g.nz * s, dz = g.nx * s + g.nz * c; let d = 1.5; while (d < 9.5 && !blocked(x0 + dx * (d + 0.5), z0 + dz * (d + 0.5))) d += 0.5; if (d > top + 0.6) { top = d; best = { x: st.bx * SIDE + x0 + dx * d, z: st.bz * SIDE + z0 + dz * d, s: st.s, yaw: Math.atan2(dx, dz), pitch: 0.05 }; } }
      if (top > 7) break;
    }
    return best || outside(streets[0]);
  }
  // Inside: at the top of the stairs, or before the doors
  function entry(st) { const z0 = M.middle(st, 0) - 1.5 * SIDE; return st.E ? { x: M.MID - M.LANE, z: z0 + (40 + 3 * st.E) * CELL - 0.5, s: st.up, yaw: 0, pitch: -0.12 } : { x: M.MID, z: z0 + 40 * CELL - HALF - 1.3, s: st.C, yaw: 0 }; }
  // Where one of the doors to anywhere leads: a door for the staff at one end of a platform. They hang there in every station, in a flat pier of their own
  const SERVE = 4.2, PIER = 0.25;
  function service(n) { const R = M.ring(), r = new Rng(hash(n, 9, R.seed)); const q = { st: r.pick(R.list), end: r.int(2), side: r.chance(0.5) ? 1 : -1 }; if (BR.portals.taken(q.st.i, q.end, q.side)) q.side = -q.side; return q; }      // one of them may lead to the buses (portals.js)
  function anywhere(n) { const q = service(n), z0 = M.middle(q.st, 0) - 1.5 * SIDE; return { x: M.MID + q.side * SERVE, z: q.end ? z0 + 48 * CELL - PIER - 1.25 : z0 + PIER + 1.25, s: 0, yaw: q.end ? 0 : Math.PI }; }

  // ---- polygons --------------------------------------------------------------------------------
  const NAVY = [0.088, 0.11, 0.16], LEAF = [0.33, 0.38, 0.42];
  // Two leaves of grey steel with a pane in each, in a frame, and the sign over them. o: how far before the wall they stand
  // The leaves themselves turn (passage.js): each is a toy with its hinge at (0, 0, 0)
  function doors(g, m, f, name, band, ink, service, toys) {
    g.mat(T.PAINT, [0.16, 0.17, 0.18]); for (const k of [-1, 1]) S.bar(g, f, k * 0.98 - 0.07, k * 0.98 + 0.07, 0, 2.34, 0, 0.12); S.bar(g, f, -1.05, 1.05, 2.24, 2.36, 0, 0.12); if (toys) for (const k of [-1, 1]) { const p = f.p(k * 0.91, 0, 0.05); toys.push({ kind: 'leaf', x: p[0], y: p[1], z: p[2], turn: Math.atan2(f.nx, f.nz), k, service: !!service }); }
    const w = service ? 1.0 : 1.55; const day = g.zone === Z.MEADOW, k = day ? 0 : 1.3; if (day) { g.mat(T.PAINT, band); S.bar(g, f, -w, w, 2.46, 2.98, 0, 0.09); } else M.lit(g, f, -w, w, 2.47, 2.97, 0.087, band, k); g.mat(T.PAINT, [0.07, 0.07, 0.075]); S.bar(g, f, -w, w, 2.40, 2.44, 0, 0.095); M.sign(g, f, -w + 0.26, 2.72, 0.17, 0.094, ink, k); write(m, f, service ? 'Metrô' : name, -w + 0.55, service ? 2.66 : 2.71, service ? 0.17 : 0.155, 0.096, over(band, ink), -1, 2 * w - 0.7); if (!service) write(m, f, 'Metrô', -w + 0.55, 2.56, 0.085, 0.096, over(band, ink), -1);
  }
  // One leaf, hung at its edge: k 1 the right one, which reaches from 0 to the left, -1 the other. Its outer face lies at z = 0. Steel round a narrow pane, a bar to push on one side, a handle to pull on the other
  function leaf(g, k, service) {
    g.zone = Z.METRO; g.span = [0, 3]; const a = k > 0 ? -0.904 : 0, b = k > 0 ? 0 : 0.904, c = (a + b) / 2, d = 0.05, tone = service ? [0.46, 0.47, 0.46] : LEAF; g.mat(T.PAINT, tone); g.block(a, 0.012, -d, b, 2.236, 0);
    for (const [z, n] of [[0, 1], [-d, -1]]) {
      const f = S.frame(0, z, 0, n), e = n, C = c * e, A = Math.min(a * e, b * e), B = Math.max(a * e, b * e), edge = k > 0 ? a * e : b * e, q = Math.sign(C - edge); g.mat(T.METAL, [0.60, 0.61, 0.62]); S.bar(g, f, A + 0.02, B - 0.02, 0.03, 0.27, 0, 0.003); g.fine = true; g.mat(T.PAINT, [0.16, 0.17, 0.18]); for (const u of [A + 0.05, B - 0.05]) for (const y of [0.055, 0.245]) g.disc(f.p(u, y, 0.0035), f.n, 0.006, 6); g.fine = false;
      if (!service) { g.mat(T.PAINT, [0.020, 0.024, 0.028]); S.rect(g, f, C - 0.15, 1.18, C + 0.15, 1.98, 0.002); g.mat(T.PAINT, [0.13, 0.14, 0.15]); S.trim(g, f, [[C - 0.17, 1.16], [C + 0.17, 1.16], [C + 0.17, 2.00], [C - 0.17, 2.00]], 0.04, 0.012, true, 0); g.fine = true; g.mat(T.PAINT, [0.10, 0.11, 0.12]); for (let i = 1; i < 6; i++) S.rect(g, f, C - 0.15 + i * 0.05 - 0.0012, 1.18, C - 0.15 + i * 0.05 + 0.0012, 1.98, 0.003); for (let i = 1; i < 16; i++) S.rect(g, f, C - 0.15, 1.18 + i * 0.05 - 0.0012, C + 0.15, 1.18 + i * 0.05 + 0.0012, 0.003); g.fine = false; }
      if (n > 0) { const h = edge + q * 0.075; g.mat(T.METAL, STEEL); S.bar(g, f, h - 0.028, h + 0.028, 0.86, 1.22, 0, 0.004); g.tube([f.p(h, 0.90, 0.004), f.p(h, 0.90, 0.055), f.p(h, 1.18, 0.055), f.p(h, 1.18, 0.004)], 0.011, 8); if (service) { g.mat(T.PAINT, [0.02, 0.02, 0.022]); g.disc(f.p(h, 0.80, 0.003), f.n, 0.013, 10); } }
      else { g.mat(T.PAINT, [0.10, 0.105, 0.11]); for (const u of [A + 0.08, B - 0.08]) S.bar(g, f, u - 0.035, u + 0.035, 0.96, 1.08, 0, 0.045); g.mat(T.METAL, STEEL); g.tube([f.p(A + 0.08, 1.02, 0.062), f.p(B - 0.08, 1.02, 0.062)], 0.017, 8); }
    }
    g.fine = true; g.mat(T.METAL, STEEL); for (const y of [0.22, 1.10, 1.98]) g.tube([[0, y - 0.05, 0.004], [0, y + 0.05, 0.004]], 0.010, 7); g.fine = false;
  }
  // The black pillar with the name of the station, as in front of every one of them
  function pillar(g, m, f, name, band, green) {
    const w = 0.34, d = 0.14, H = 4.5, b = S.frame(f.x, f.z, -f.nx, -f.nz); g.mat(T.PAINT, [0.030, 0.026, 0.024]); S.bar(g, f, -w, w, 0, H, -d, d); S.bar(g, b, -w, w, 0, H, -d, d); g.mat(T.METAL, [0.42, 0.42, 0.42]); S.bar(g, f, -w - 0.03, w + 0.03, 0, 0.07, -d - 0.03, d + 0.03); S.bar(g, b, -w - 0.03, w + 0.03, 0, 0.07, -d - 0.03, d + 0.03);
    for (const e of [f, b]) {
      M.sign(g, e, 0, H - 0.46, 0.27, d + 0.004, WHITE); g.mat(T.PAINT, WHITE, 0, 9); S.rect(g, e, -0.27, H - 0.90, 0.27, H - 0.86, d + 0.004); g.mat(T.PAINT, band, 0, 9); S.bar(g, e, -0.22, 0.22, H - 1.24, H - 1.05, d, d + 0.018); S.bar(g, e, -0.22, 0.22, H - 1.46, H - 1.27, d, d + 0.018); g.mat(T.PAINT, green, 0, 9); S.bar(g, e, -0.22, 0.22, H - 1.80, H - 1.61, d, d + 0.018); S.bar(g, e, -0.22, 0.22, H - 2.02, H - 1.83, d, d + 0.018);
      const F = { p: (u, y, o) => e.p(-y, 0.95 + u, o), v: (u, y, o) => e.v(-y, u, o), n: e.n, up: e.v(-1, 0, 0) }; write(m, F, name, 0, -0.10, 0.27, d + 0.006, over([0.030, 0.026, 0.024], WHITE), -1, H - 2.15 - 0.95); g.mat(T.PAINT, [0.02, 0.13, 0.52], 0, 9); S.bar(g, e, -0.24, 0.24, 0.32, 0.80, d, d + 0.012); M.wheelchair(g, e, 0.02, 0.57, 0.185, d + 0.016);
    }
  }
  // A proper entrance: a box of concrete open to the street, its name on a yellow band over the opening, lamps under a dark ceiling and three lanes of stairs that go down
  function entrance(g, m, Q, ox, oz, toys) {
    const st = M.ring().list[Q.st], O = M.LOOK[0], f = S.frame(Q.x - ox, Q.z - oz, Q.nx, Q.nz), H = WIDE / 2, T_ = 0.35, D = DEEP, P = (u, y, v) => f.p(u, y, -v), CON = [0.66, 0.655, 0.60], n = (u, y, v) => f.v(u, y, -v), keep = g.zone;
    const wallU = (u, k, v0, v1, y0, y1, uv = 1) => g.quad(P(u, y0, v0), P(u, y0, v1), P(u, y1, v1), P(u, y1, v0), n(k, 0, 0), [[v0, y0], [v1, y0], [v1, y1], [v0, y1]]), wallV = (v, k, u0, u1, y0, y1) => g.quad(P(u0, y0, v), P(u1, y0, v), P(u1, y1, v), P(u0, y1, v), n(0, 0, k), [[u0, y0], [u1, y0], [u1, y1], [u0, y1]]), lid = (u0, u1, v0, v1, y, up, y1 = y) => g.quad(P(u0, y, v0), P(u1, y, v0), P(u1, y1, v1), P(u0, y1, v1), unit([0, up, 0]), [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
    // outside: three sides, the roof, the deep lintel with its band
    g.zone = Z.MEADOW; g.tall = 0; g.span = [0, 30]; g.mat(T.STONE, CON); for (const k of [-1, 1]) wallU(k * H, k, 0, D, -0.3, 4.25); wallV(D, 1, -H, H, -0.10, 4.25); lid(-H, H, 0, D, 4.25, 1); wallV(0, -1, -H, H, 3.42, 4.25); for (const k of [-1, 1]) wallV(0, -1, Math.min(k * H, k * (H - T_)), Math.max(k * H, k * (H - T_)), -0.1, 3.42); g.mat(T.TILE, [0.10, 0.19, 0.36]); for (const k of [-1, 1]) wallU(k * (H + 0.004), k, 0.35, D - 0.35, 0.10, 1.30);
    g.mat(T.PAINT, O.band, 0, 9); S.bar(g, f, -H, H, 2.76, 3.46, -T_, 0.07); g.mat(T.PAINT, [0.055, 0.055, 0.06]); S.bar(g, f, -H, H, 3.34, 3.375, 0.05, 0.075); S.bar(g, f, -H, H, 2.62, 2.76, -T_, 0.03); g.mat(T.PAINT, [0.02, 0.13, 0.52]); S.bar(g, f, -3.30, -2.94, 2.86, 3.24, 0.06, 0.078); M.wheelchair(g, f, -3.11, 3.05, 0.145, 0.081); write(m, f, 'Estação ' + st.name, -2.78, 2.93, 0.27, 0.073, over(O.band, O.ink), -1, 6.0);
    { const e = f.p(-3.6, 0, 1.01); pillar(g, m, S.frame(e[0], e[2], f.nx, f.nz), st.name, O.band, [0.05, 0.36, 0.18]); }
    g.mat(T.PAINT, [0.90, 0.91, 0.90]); for (let i = 0; i < 9; i++) { const u = H - T_ - 0.10 - i * 0.155; g.tube([P(u, 0.12, 0.16), P(u, 2.60, 0.16)], 0.014, 5); } for (const y of [0.30, 1.35, 2.45]) g.tube([P(H - T_, y, 0.16), P(H - T_ - 1.36, y, 0.16)], 0.016, 5);      // the gate, folded to one side
    // inside: a vestibule, lit by its lamps. In its back wall is the mouth of the tube that goes down (platforms.js), and from there on all belongs to the metro
    g.zone = Z.METRO; g.span = [-3, 12]; const LID = 3.40, U_ = H - T_; for (const k of [-1, 1]) { g.mat(T.TILE, [0.10, 0.17, 0.34]); wallU(k * U_, -k, 0, FLAT, FLOOR, 1.6); g.mat(T.STONE, [0.60, 0.59, 0.55]); wallU(k * U_, -k, 0, FLAT, 1.6, LID); } g.mat(T.DECK, [0.80, 0.82, 0.85]); lid(-U_, U_, 0, FLAT, FLOOR, 1); g.mat(T.PAINT, [0.10, 0.10, 0.105]); lid(-U_, U_, 0, FLAT + 0.3, LID, -1);
    { const L_ = M.PIPE, rim = 0.03; g.mat(T.STONE, [0.62, 0.61, 0.57]); for (const k of [-1, 1]) { const top = L_.slice(1).map(p => [p[0] + p[2][0] * rim, p[1] + p[2][1] * rim]); for (let i = 0; i + 1 < top.length; i++) { const [a, y0] = top[i], [b, y1] = top[i + 1]; g.quad(P(k * a, y0 + FLOOR, FLAT), P(k * U_, y0 + FLOOR, FLAT), P(k * U_, y1 + FLOOR, FLAT), P(k * b, y1 + FLOOR, FLAT), f.n, [[a, y0], [U_, y0], [U_, y1], [b, y1]]); } g.quad(P(k * 2.42, FLOOR, FLAT), P(k * U_, FLOOR, FLAT), P(k * U_, top[0][1] + FLOOR, FLAT), P(k * top[0][0], top[0][1] + FLOOR, FLAT), f.n, UV); } const y1 = L_[L_.length - 1][1] + FLOOR - rim; wallV(FLAT, -1, -U_, U_, y1, LID); }
    g.mat(T.DECK, [0.55, 0.54, 0.52]); g.quad(P(-H, 0, 0), P(H, 0, 0), P(H, FLOOR, 0), P(-H, FLOOR, 0), f.n, UV); for (const v of [0.9, 2.3]) for (const u of [-2.1, 0, 2.1]) { g.mat(T.PAINT, [0.95, 1.0, 0.98], 5.5, 3); lid(u - 0.75, u + 0.75, v - 0.045, v + 0.045, LID - 0.05, -1); g.mat(T.PAINT, [0.20, 0.20, 0.20]); lid(u - 0.80, u + 0.80, v - 0.09, v + 0.09, LID - 0.045, -1); }
    { const e = P(0, 0, 3.2), F = S.frame(e[0], e[2], f.nx, f.nz); g.mat(T.PAINT, O.band); S.bar(g, F, -2.6, 2.6, 2.62, 3.02, -0.03, 0.03); S.rect(g, S.frame(e[0], e[2], -f.nx, -f.nz), -2.6, 2.62, 2.6, 3.02, 0.03); write(m, F, 'Metrô ↓', 0, 2.72, 0.20, 0.034, over(O.band, O.ink)); write(m, S.frame(e[0], e[2], -f.nx, -f.nz), 'Saída ↑', 0, 2.72, 0.20, 0.034, over(O.band, O.ink)); }
    if (M.THING) { const e = P(-U_, 0, 2.0), q = n(1, 0, 0); M.THING.plan({ g, m, st, O }, { n: [q[0], q[2]] }, e[0], e[2], S.frame(e[0], e[2], q[0], q[2])); }
    outside_(g, m, st, { P, n, H, D, f }); g.zone = keep;
  }
  // What the box has on its other sides: a coping, the joints of the boards it was cast in, louvres, an advertisement that shines, and at the back a door for whoever looks after it, the rain pipes, ivy at one corner
  function outside_(g, m, st, { P, n, H, D, f }) {
    const at = (u, v, a, b) => { const p = P(u, 0, v), q = n(a, 0, b); return S.frame(p[0], p[2], q[0], q[2]); }, B = (u0, u1, y0, y1, v0, v1, no) => { const a = P(u0, 0, v0), b = P(u1, 0, v1); g.block(Math.min(a[0], b[0]), y0, Math.min(a[2], b[2]), Math.max(a[0], b[0]), y1, Math.max(a[2], b[2]), no); }, STEEL = [0.50, 0.52, 0.53], INK = [0.045, 0.046, 0.05];
    g.zone = Z.MEADOW; g.tall = 0; g.span = [0, 30]; g.mat(T.PAINT, [0.27, 0.29, 0.30]); for (const [a, b, c, d] of [[-H - 0.06, H + 0.06, -0.06, 0.24], [-H - 0.06, H + 0.06, D - 0.24, D + 0.06], [-H - 0.06, -H + 0.24, 0.24, D - 0.24], [H - 0.24, H + 0.06, 0.24, D - 0.24]]) B(a, b, 4.17, 4.31, c, d);
    g.fine = true; g.mat(T.STONE, [0.36, 0.355, 0.325]); const back = at(0, D, 0, 1), L = [at(-H, 0, -1, 0), at(H, 0, 1, 0)], along = (e, v) => (Math.abs(e.ux) > 0.5 ? (P(0, 0, v)[0] - P(0, 0, 0)[0]) * e.ux : (P(0, 0, v)[2] - P(0, 0, 0)[2]) * e.uz);
    const line = (e, u, y0, y1) => S.rect(g, e, u - 0.006, y0, u + 0.006, y1, 0.0015), lying = (e, a, b, y) => S.rect(g, e, Math.min(a, b), y - 0.006, Math.max(a, b), y + 0.006, 0.0015);
    for (const e of L) { for (let v = 1.8; v < D - 0.5; v += 1.8) line(e, along(e, v), 1.32, 4.17); lying(e, along(e, 0), along(e, D), 2.76); } for (const u of [-1.8, 0, 1.8]) line(back, u, 0, 4.17); for (const y of [1.36, 2.76]) lying(back, -H, H, y);
    g.mat(T.PAINT, [0.16, 0.155, 0.14]); for (const e of L) for (let v = 0.9; v < D; v += 1.8) for (const d of [-0.45, 0.45]) for (const y of [1.72, 2.40, 3.12, 3.82]) g.disc(e.p(along(e, v + d), y, 0.002), e.n, 0.020, 6); for (const u of [-2.7, -0.9, 0.9, 2.7]) for (const d of [-0.45, 0.45]) for (const y of [0.45, 1.0, 1.72, 2.40, 3.12, 3.82]) g.disc(back.p(u + d, y, 0.002), back.n, 0.020, 6); g.fine = false;
    const louvre = (e, u, y, w, h, k) => { g.mat(T.PAINT, [0.020, 0.021, 0.023]); S.rect(g, e, u - w, y - h, u + w, y + h, 0.004); g.mat(T.PAINT, STEEL); for (const [a, b, c, d] of [[-w - 0.05, w + 0.05, h, h + 0.05], [-w - 0.05, w + 0.05, -h - 0.05, -h], [-w - 0.05, -w, -h, h], [w, w + 0.05, -h, h]]) S.bar(g, e, u + a, u + b, y + c, y + d, 0, 0.045); for (let i = 0; i < k; i++) { const y0 = y - h + (i + 0.15) * 2 * h / k, y1 = y0 + 1.25 * h / k; g.quad(e.p(u - w, y0, 0.040), e.p(u + w, y0, 0.040), e.p(u + w, y1, 0.008), e.p(u - w, y1, 0.008), unit([e.nx, 0.9, e.nz]), [[-w, y0], [w, y0], [w, y1], [-w, y1]], [1, 1, 0.45, 0.45]); } };
    for (const e of L) louvre(e, along(e, 8.1), 3.42, 0.95, 0.30, 7); if (M.THING) L.forEach((e, i) => { const c = along(e, 3.3), F = Object.assign({}, e, { p: (u, y, o) => e.p(u + c, y + 0.92, o) }); M.THING.advert({ g, m }, { no: (st.i * 2 + i * 3) % M.AD.length }, 0, 0, F); });
    // the back: a steel door with a grating in it, a lamp behind wire, the box of the electricity works, two rain pipes
    { const u = -1.55, w = 0.50, h = 2.08; g.mat(T.PAINT, [0.23, 0.27, 0.27]); S.rect(g, back, u - w, 0.03, u + w, h, 0.006); g.mat(T.PAINT, STEEL); for (const [a, b, c, d] of [[-w - 0.07, -w, 0, h + 0.07], [w, w + 0.07, 0, h + 0.07], [-w, w, h, h + 0.07]]) S.bar(g, back, u + a, u + b, c, d, 0, 0.05); louvre(back, u, 0.48, 0.30, 0.18, 6); g.fine = true; g.mat(T.PAINT, [0.70, 0.71, 0.72]); S.bar(g, back, u + 0.36, u + 0.42, 0.98, 1.18, 0.006, 0.014); g.tube([back.p(u + 0.39, 1.12, 0.014), back.p(u + 0.39, 1.12, 0.052), back.p(u + 0.27, 1.12, 0.056)], 0.009, 8); g.mat(T.PAINT, INK); g.disc(back.p(u + 0.39, 1.03, 0.0148), back.n, 0.008, 8); g.mat(T.PAINT, [0.42, 0.44, 0.45]); for (const y of [0.30, 1.05, 1.80]) S.bar(g, back, u - w - 0.015, u - w + 0.015, y, y + 0.11, 0.006, 0.062); g.fine = false;
      const c = back.p(u, h + 0.34, 0); g.mat(T.PLUSH, [0.10, 0.105, 0.11], 0, 4); g.spin(c, back.n, [[0, 0.115], [0.03, 0.115], [0.04, 0.10], [0.04, 0.085]], 18); g.mat(T.PAINT, [0.90, 0.89, 0.80], 0, 7); g.spin(c, back.n, [[0.04, 0.085], [0.085, 0.074], [0.115, 0.045], [0.125, 0]], 18); g.fine = true; g.mat(T.PAINT, INK); for (const a of [0, 1.047, 2.094]) g.tube([-1, -0.72, 0, 0.72, 1].map(t => back.p(u + Math.cos(a) * t * 0.095, h + 0.34 + Math.sin(a) * t * 0.095, 0.04 + 0.097 * Math.sqrt(1 - t * t * 0.98))), 0.004, 5); g.fine = false;
      const q = 1.05; g.mat(T.PAINT, [0.52, 0.54, 0.53]); S.bar(g, back, q - 0.36, q + 0.36, 0.55, 1.62, 0, 0.20); g.fine = true; g.mat(T.PAINT, [0.30, 0.31, 0.31]); S.rect(g, back, q - 0.002, 0.57, q + 0.002, 1.60, 0.2012); for (const k of [-1, 1]) for (let i = 0; i < 5; i++) S.rect(g, back, q + k * 0.18 - 0.09, 0.64 + i * 0.026, q + k * 0.18 + 0.09, 0.650 + i * 0.026, 0.2012); g.mat(T.PAINT, [0.90, 0.68, 0.03]); const Q = [[0, 0.075], [0.075, -0.050], [-0.075, -0.050]].map(p => back.p(q - 0.18 + p[0], 1.34 + p[1], 0.2014)); g.quad(Q[0], Q[1], Q[2], Q[2], back.n, [[0, 0], [1, 0], [1, 1], [1, 1]]); g.mat(T.PAINT, INK); for (const R of [[[0.012, 0.045], [0.022, 0.045], [-0.004, 0.004], [-0.018, 0.004]], [[-0.012, 0.010], [0.018, 0.010], [0.006, 0.000], [-0.012, 0.004]], [[0.018, 0.010], [0.006, 0.006], [-0.010, -0.034], [-0.010, -0.034]]]) g.quad(...R.map(p => back.p(q - 0.18 + p[0], 1.34 + p[1], 0.2018)), back.n, [[0, 0], [1, 0], [1, 1], [0, 1]]); g.fine = false; g.mat(T.PAINT, [0.42, 0.43, 0.44]); for (const k of [-0.2, -0.1]) g.tube([back.p(q + k, 0.56, 0.10), back.p(q + k, -0.25, 0.10)], 0.022, 8); }
    for (const k of [-1, 1]) { const u = k * (H - 0.30); g.mat(T.PAINT, [0.46, 0.48, 0.49]); S.bar(g, back, u - 0.11, u + 0.11, 3.84, 4.06, 0, 0.17); g.tube([back.p(u, 3.86, 0.085), back.p(u, 0.26, 0.085), back.p(u, 0.12, 0.13), back.p(u, 0.06, 0.24)], 0.045, 10); g.fine = true; for (const y of [0.55, 1.8, 3.1]) { S.bar(g, back, u - 0.075, u + 0.075, y, y + 0.03, 0, 0.055); g.tube([back.p(u, y, 0.085), back.p(u, y + 0.03, 0.085)], 0.051, 10); } g.fine = false; }
    // on the roof, for whoever looks down on it: a box that blows, two cowls and a mast
    g.mat(T.PAINT, [0.55, 0.57, 0.58]); B(-0.9, 0.9, 4.25, 5.05, 5.4, 6.7, 'b'); for (const [a, b, y] of [[0, 1, 0], [0, -1, 0]]) louvre(at(0, b > 0 ? 6.7 : 5.4, a, b), 0, 4.65, 0.70, 0.27, 6); for (const [u, v] of [[-2.3, 7.8], [2.3, 7.8]]) { const c = P(u, 0, v); g.mat(T.PAINT, STEEL); g.lathe(c[0], c[2], [[0.17, 4.25], [0.17, 4.66], [0.30, 4.68], [0.27, 4.80], [0.13, 4.90], [0, 4.92]], 14); } { const c = P(2.6, 0, 1.3); g.mat(T.PAINT, [0.70, 0.71, 0.72]); g.tube([[c[0], 4.25, c[2]], [c[0], 6.2, c[2]]], 0.018, 6); }
    // a camera at the corner over the pavement
    { const e = L[1], u = along(e, 0.45), c = e.p(u, 3.86, 0.16); g.mat(T.PLUSH, [0.74, 0.75, 0.75], 0, 4); g.tube([e.p(u, 4.02, 0), e.p(u, 4.02, 0.16), c], 0.014, 6); const F = P(H + 0.16, 3.82, 0.10), A = P(H + 0.16, 3.88, 0.50); g.tube([A, F], 0.042, 10); g.mat(T.PAINT, INK); g.disc(F, unit([F[0] - A[0], F[1] - A[1], F[2] - A[2]]), 0.041, 12); }
    if (BR.streets && BR.streets.ivy && st.h % 5 < 3) { const s = st.h & 4 ? 1 : -1, id = st.h % 997; for (const [e, tu, tv, wide, high] of [[at(s * H, D, 0, 1), -s, 0, 1.6 + (st.h % 7) * 0.12, 2.9], [at(s * H, D, s, 0), 0, -1, 2.6 + (st.h % 11) * 0.12, 3.2]]) { const t = n(tu, 0, tv); BR.streets.ivy(g, e, e.ux * t[0] + e.uz * t[2] > 0 ? 1 : -1, wide, high, id, 0, () => 3.75); } }
    g.tall = 0; g.fine = false;
  }
  function gates(g, m, V, ox, oz, toys) {
    const L = V.block, half = SIDE / 2, zone = g.zone; for (const q of L.gates) {
      if (q.kind === 'street' || q.to || q.inner || q.x < ox || q.z < oz || q.x >= ox + half || q.z >= oz + half) continue; const st = q.st === undefined ? null : M.ring().list[q.st], O = M.LOOK[st ? st.style : 0], f = S.frame(q.x - ox, q.z - oz, q.nx, q.nz), y = q.y, up = e => ({ p: (u, h, o) => e.p(u, h + y, o), v: e.v, n: e.n, nx: e.nx, nz: e.nz, ux: e.ux, uz: e.uz, x: e.x, z: e.z }); g.tall = 0; g.span = [-9, 30];
      if (q.kind === 'wall') { g.zone = m.zone = V.rooms[V.cell[clamp(Math.floor((q.x - ox + q.nx * 0.4) / CELL), 0, 7) + clamp(Math.floor((q.z - oz + q.nz * 0.4) / CELL), 0, 7) * 8]].theme; doors(g, m, f, st ? st.name : '', st ? O.band : [0.40, 0.41, 0.41], st ? O.ink : WHITE, !st, toys); continue; }
      g.zone = m.zone = q.indoors ? V.rooms[V.cell[clamp(Math.floor(f.x / CELL), 0, 7) + clamp(Math.floor(f.z / CELL), 0, 7) * 8]].theme : Z.MEADOW; const half_ = 0.40; g.mat(T.STONE, [0.64, 0.63, 0.60]); g.box(f.x, y - 0.4, f.z, q.nx ? 2 * half_ : 2.44, 3.42, q.nx ? 2.44 : 2 * half_); const F = S.frame(f.x + f.nx * half_, f.z + f.nz * half_, f.nx, f.nz); doors(g, m, up(F), st ? st.name : '', st ? O.band : [0.40, 0.41, 0.41], st ? O.ink : WHITE, !st, toys); if (st && !q.indoors) { const p = f.p(-1.95, 0, 0.1), e = S.frame(p[0], p[2], f.nx, f.nz); pillar(g, m, up(e), st.name, O.band, [0.05, 0.36, 0.18]); }
    } g.zone = zone; m.zone = 0;
  }
  Object.assign(M, { FLAT, FLOOR, street, height, within, inWall, lawn, outside, before, entry, anywhere, service, SERVE, PIER, gates, entrance, doors, leaf });
}, true);
