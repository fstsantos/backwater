/* The stations of the metro: the first half says what stands where in them (dress, for the lamps and for whoever bumps into
   it), the second draws them. Everything lies the same on both sides of the middle of the station, so most of it is drawn
   once for each half, with u the distance from the middle. Where the rooms are is decided in metro.js. */
'use strict';
BR.module(function (BR) {
  const { CELL, RISE, SLAB, HALF, T, Z, Rng, hash, hash01, clamp, lerp } = BR, N = BR.BLOCK, SIDE = BR.SIDE, S = BR.shapes, M = BR.metro, { MID, TRACK, HALFCAR, PIT, DOOR, CAR, EDGE, LIP, WALL, LANE, LOOK, FOOT } = M, TAU = 6.283185307, HALL = 48 * CELL;
  const { write, width, pad, bend, flat, slab, mark, unit } = BR.bureau.tools, over = BR.bureau.over;
  const STEEL = [0.74, 0.76, 0.77], DARK = [0.045, 0.045, 0.05], WHITE = [0.92, 0.92, 0.90], WARN = [0.93, 0.66, 0.04], UV = [[0, 0], [1, 0], [1, 1], [0, 1]], UP = [0, 1, 0];
  const PAINTED = [[0.62, 0.115, 0.06], [0.088, 0.16, 0.50], [0.80, 0.30, 0.05]];   // the sides of the escalators

  // ---- what stands where -----------------------------------------------------------------------
  // x from the west side of the block, z from the north end of the station, in metres; n: the way it looks. w, d, h: what one bumps into
  const kept = new Map();
  function things(st) {
    const k = BR.getSeed() + ',' + st.i; let o = kept.get(k); if (o) return o; o = []; const C = st.C, r = new Rng(st.h ^ 0x5bd1), wide = st.style === 1, x0 = wide ? 3 : 4, put = (kind, x, z, s, nx, nz, w, d, h, more) => o.push(Object.assign({ kind, x, z, s, n: [nx, nz], w, d, h, seed: r.f() }, more));
    // On the platform
    for (const k of [-1, 1]) for (const c of [2, 7.5, 13.5, 34, 39.5, 45]) {
      if (st.style === 0) { if (M.doorway(Math.floor(c)) || M.doorway(Math.floor(c + 0.6))) continue; put('bench', MID + k * 0.62, c * CELL, 0, k, 0, 1.7, 0.55, 0.45); put('bin', MID + k * 0.50, c * CELL + 1.7, 0, k, 0, 0.5, 0.36, 1.1); }
      else if (st.style === 2) { if (k > 0) { put('seats', MID, c * CELL, 0, 0, 1, 2.4, 0.9, 0.45); put('bin', MID, c * CELL + 2.6, 0, 0, 1, 0.5, 0.5, 1.0); } }
      else { put('bench', MID + k * (2 * TRACK + 0.82 - 1.55), c * CELL, 0, -k, 0, 1.7, 0.55, 0.45); if (k > 0) put('bin', MID, c * CELL + 1.2, 0, 0, 1, 0.5, 0.5, 1.0); }
    }
    // A lift behind the escalators, on the platform and right above it, and one more on the way out. They never come
    for (const s of [0, C]) put('lift', MID, 14.35 * CELL, s, 0, 1, 2.3, 2.2, 99, { no: s ? 2 : 1, face: 1.1 });
    put('lift', MID - 8.9, 40 * CELL - HALF, C, 0, -1, 0, 0, 0, { no: 3, face: 0.02, flat: true });
    // Upstairs: the turnstiles right across the hall, somebody's booth, a machine, the plan of the line
    const G = 34.5 * CELL, n = 8; for (let i = 0; i <= n; i++) put('gate', MID + (i - n / 2) * 0.92, G, C, 0, -1, 0.28, 1.25, 1.02, { no: i, last: i === n });
    const half = n * 0.92 / 2 + 0.14, reach = MID - (x0 - 2) * CELL - HALF; for (const k of [-1, 1]) put('fence', MID + k * (half + reach) / 2, G, C, 0, 1, reach - half, 0.12, 1.05, { long: reach - half });
    put('booth', MID - 13.6 - (wide ? 3.4 : 0), 37.4 * CELL, C, 1, 0, 4.6, 2.4, 99); put('vend', MID + 11.0, 40 * CELL - HALF - 0.36, C, 0, -1, 0.9, 0.62, 1.9); put('vend', MID + 12.2, 40 * CELL - HALF - 0.36, C, 0, -1, 0.9, 0.62, 1.9);
    for (const k of [-1, 1]) for (const c of [33, 37]) put('column', MID + k * 7.2, c * CELL, C, 0, 1, 0, 0, 0, { r: 0.42 });
    for (const k of [-1, 1]) for (const c of [6.5, 12.5, 35.5, 43]) put('screen', MID + k * (wide ? 5.2 : 4.6), c * CELL, 0, 0, c < 24 ? 1 : -1, 0, 0, 0, { d: k < 0 ? 1 : -1, y: st.style === 0 ? 2.75 : 2.7 });
    for (const [x, z, nx, nz] of [[MID - 4.4, 40 * CELL - HALF, 0, -1], [MID + 6.6, 40 * CELL - HALF, 0, -1]]) if (st.E || Math.abs(x - MID) > 5) put('plan', x, z, C, nx, nz, 0, 0, 0);
    for (const k of [-1, 1]) { const X = MID + k * ((x0 === 3 ? 18 : 14.4) + 2 * CELL - HALF); for (const [i, c] of [16.2, 20, 24, 28, 33.2].entries()) put('advert', X, c * CELL, C, -k, 0, 0, 0, 0, { no: (i + (k > 0 ? 3 : 0) + st.i) % AD.length }); put('clock', X, 36.4 * CELL, C, -k, 0, 0, 0, 0); put('fire', X, 31.4 * CELL, C, -k, 0, 0, 0, 0); }
    if (st.style !== 0) for (const k of [-1, 1]) for (const c of [1.5, 9, 38, 46]) put('name', MID + k * (wide ? 18 - HALF : WALL), c * CELL, 0, -k, 0, 0, 0, 0);
    if (wide) for (const c of [2, 5, 8, 11, 34, 37, 40, 43, 46]) for (const k of [-1, 1]) put('column', MID + k * 4.6, c * CELL + 1.8, 0, 0, 1, 0, 0, 0, { r: 0.55 });
    kept.set(k, o); if (kept.size > 40) kept.delete(kept.keys().next().value); return o;
  }
  // The box a thing takes up on the floor
  const footprint = q => { const a = q.n[0] ? q.d : q.w, b = q.n[0] ? q.w : q.d; return { x0: q.x - a / 2, x1: q.x + a / 2, z0: q.z - b / 2, z1: q.z + b / 2 }; };

  // What the walls upstairs try to sell: [colour of the paper, of the letters, lines]
  const AD = [[[0.93, 0.80, 0.10], [0.05, 0.05, 0.05], ['Cuidado', 'com o vão', 'entre o trem', 'e o resto']], [[0.62, 0.10, 0.09], [1.27, 1.2, 1.1, 1.8], ['Você já', 'esteve nesta', 'estação']], [[0.88, 0.88, 0.85], [0.06, 0.16, 0.50], ['Próxima parada:', 'a mesma']], [[0.10, 0.20, 0.42], [1.1, 1.2, 1.27, 2.6], ['Saturno', 'cada vez', 'mais perto']], [[0.86, 0.50, 0.12], [0.05, 0.05, 0.05], ['Elevador', 'em breve']], [[0.13, 0.33, 0.20], [1.2, 1.27, 1.1, 2.4], ['Não segure', 'as portas.', 'Elas lembram.']], [[0.90, 0.89, 0.86], [0.55, 0.06, 0.05], ['Perdeu algo?', 'Nós também.']]];

  function dress(L, rng) {
    const Q = L.metro; if (!Q) return; const { st, z0 } = Q, s = L.s, off = z0 * CELL, room = part => L.rooms.find(r => r.part === part);
    const lamp = (r, x, z, y, o) => r && L.lamps.push(Object.assign({ room: r.id, on: 1, flick: 0, buzz: 0, hw: 0.6, hd: 0.6, c: LOOK[r.style].glow, i: 1, reach: 9, lofty: false, kind: 'none', x, z, y, ax: 1 }, o));
    if (!st) { for (const k of [-1, 1]) for (let z = 3.6; z < SIDE; z += 7.2) lamp(k < 0 ? L.rooms[1] : L.rooms[2], MID + k * (TRACK + 1.75), z, 1.6, { i: 0.62, reach: 8, hw: 0.1, hd: 0.3, c: [1.0, 0.93, 0.80], tunnel: k }); return; }
    for (const q of L.solids0) L.solids.push(q);
    const here = things(st).filter(q => q.s === s && q.z >= off && q.z < off + SIDE); Q.items = here.map(q => Object.assign({}, q, { z: q.z - off }));
    for (const q of Q.items) {
      if (q.kind === 'column') { const r = L.rooms[L.cell[Math.floor(q.x / CELL) + Math.floor(q.z / CELL) * N]]; L.pillars.push({ x: q.x, z: q.z, s: q.r, round: 1, room: r.id }); continue; }
      if (q.w && q.d) { const b = footprint(q), o = Object.assign({ y0: -1, y1: q.h }, b); if (/bench|seats/.test(q.kind)) { o.hop = b; o.on = 'metal'; } L.solids.push(o); }
    }
    if (!st.E && s === st.C && z0 === 32) L.gates = [{ st: st.i, kind: 'wall', x: MID, z: 8 * CELL - HALF, nx: 0, nz: -1, y: 0 }];
    const hall = room('hall'), well = room('well'), exit = room('exit');
    if (!s && hall) for (const k of [-1, 1]) for (let z = 1.8; z < SIDE; z += CELL) {
      if (st.style === 0) lamp(hall, MID + k * 3.9, z, 4.05, { i: 0.92, reach: 9, hw: 0.3, hd: 1.2, row: k });
      else if (st.style === 2) lamp(hall, MID + k * 4.6, z, 4.6, { i: 0.80, reach: 10, hw: 0.4, hd: 0.8, row: k }); else { lamp(hall, MID + k * 2.6, z, 3.75, { i: 0.62, hw: 0.15, hd: 1.0, row: k }); if (Math.round(z / CELL) % 2) lamp(hall, MID + k * 14.6, z, 3.75, { i: 0.62, hw: 0.15, hd: 1.0, row: k }); }
    }
    if (well) {
      if (well.last) for (let z = 1.8 + CELL; z < SIDE; z += 2 * CELL) for (const x of [6, 10, 14, 18].flatMap((u, i) => (st.style === 1 || i < 3 ? [MID - u + 2.4, MID + u - 2.4] : []))) lamp(well, x, z, well.lid - 0.35, { i: 1.05, reach: 15, lofty: true, hw: 0.2, hd: 1.2, hang: true });
      if (!s) for (const k of [-1, 1]) for (let z = 1.8; z < SIDE; z += CELL) lamp(well, MID + k * (st.style === 1 ? 5.6 : 6.3), z, st.style === 0 ? 3.15 : 3.9, { i: 0.55, reach: 8, hw: 0.1, hd: 1.2, strip: k });
      if (s && !well.last) for (const k of [-1, 1]) for (let z = 5.4; z < SIDE; z += 2 * CELL) lamp(well, MID + k * (14.4 - HALF - 0.25), z, 3.4, { i: 0.7, reach: 11, hw: 0.1, hd: 0.8, side: k });
    }
    for (const r of L.rooms) if (r.part === 'gal' || r.part === 'front') for (let z = r.z0; z < r.z1; z++) for (let x = r.x0; x < r.x1; x += 2) if (z % 2 === 1) lamp(r, (x + 1) * CELL, (z + 0.5) * CELL, (st.style === 2 ? 3.02 : r.lid - 0.12), { i: 0.95, reach: 10, hw: 0.9, hd: 0.15, hang: true, ax: 0, buzz: rng.chance(0.3) ? r.hum : 0 });
    if (exit) { for (let z = exit.z0; z < exit.z1; z++) for (const k of [-1, 1]) lamp(exit, MID + k * 1.9, (z + 0.5) * CELL, 3.3, { i: 0.62, reach: 8, hw: 0.1, hd: 0.8, tube: true, lofty: exit.last }); if (exit.last) for (const u of [-1.6, 1.6]) lamp(exit, MID + u, (exit.z1 - 2) * CELL + 2.2, 2.4, { i: 1.5, reach: 13, hw: 1.4, hd: 0.8, c: [1.0, 1.0, 0.97], lofty: true, day: true }); }
  }

  // ---- polygons --------------------------------------------------------------------------------
  // Half of the station as one stands in it. sg: 1 on the side of the track towards -z, -1 on the other
  function half(ox) { const sg = ox ? 1 : -1, c = ox ? 0 : SIDE / 2; return { sg, x: u => c + sg * u, p: (u, y, z) => [c + sg * u, y, z], n: (u, y, z) => [sg * u, y, z || 0] }; }
  // A strip of shell along z over a line of points [u, y] with their normals
  function skin(g, H, line, z0, z1, step = 3.6) { let len = 0; for (let i = 0; i + 1 < line.length; i++) { const a = line[i], b = line[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let z = z0; z < z1 - 0.01; z += step) { const e = Math.min(z1, z + step); g.quad(H.p(a[0], a[1], z), H.p(b[0], b[1], z), H.p(b[0], b[1], e), H.p(a[0], a[1], e), [H.n(...a[2]), H.n(...b[2]), H.n(...b[2]), H.n(...a[2])], [[z, len], [z, len + l], [e, len + l], [e, len]]); } len += l; } }
  // Half an ellipse from u0 to u1, springing at y, high as h: points with normals that look inwards
  function bow(u0, u1, y, h, n = 14) { const c = (u0 + u1) / 2, w = (u1 - u0) / 2, o = []; for (let i = 0; i <= n; i++) { const a = Math.PI * (1 - i / n), x = Math.cos(a), q = Math.sin(a), nn = unit([-x / w, -q / h, 0]); o.push([c + x * w, y + q * h, nn]); } return o; }
  const upright = (u, y0, y1, n) => [[u, y0, [n, 0, 0]], [u, y1, [n, 0, 0]]];
  // The outline of each hall from the middle outwards, above the floor: the parts of the shell that stand upright, and the vault
  const VAULT = { 0: bow(0.30, WALL, 1.5, 3.7, 18), 2: (() => { const o = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI / 2, x = Math.sin(a), q = Math.cos(a); o.push([x * WALL, 2.5 + 2.75 * q, unit([-x / WALL, -q / 2.75, 0])]); } return o; })() };
  const TUBE = (() => { const w = 2.05, o = [[TRACK - w, PIT, [1, 0, 0]], [TRACK - w, 1.3, [1, 0, 0]]]; for (let i = 1; i < 12; i++) { const a = Math.PI * (1 - i / 12); o.push([TRACK + Math.cos(a) * w, 1.3 + Math.sin(a) * 2.0, [-Math.cos(a), -Math.sin(a), 0]]); } o.push([TRACK + w, 1.3, [-1, 0, 0]], [TRACK + w, PIT, [-1, 0, 0]]); return o; })();
  const heightAt = (line, u) => { for (let i = 0; i + 1 < line.length; i++) { const a = line[i], b = line[i + 1]; if (u >= a[0] - 1e-6 && u <= b[0] + 1e-6 && b[0] > a[0]) return lerp(a[1], b[1], (u - a[0]) / (b[0] - a[0])); } return line[line.length - 1][1]; };
  // An upright wall across the line at z, looking towards n: everything between two outlines. low(u), high(u): from where to where it goes
  function across(g, H, z, n, cuts, low, high) { for (let i = 0; i + 1 < cuts.length; i++) { const a = cuts[i], b = cuts[i + 1], e = 1e-4, l0 = low(a + e), l1 = low(b - e), h0 = high(a + e), h1 = high(b - e); if (h0 - l0 < 0.004 && h1 - l1 < 0.004) continue; g.quad(H.p(a, l0, z), H.p(b, l1, z), H.p(b, h1, z), H.p(a, h0, z), [0, 0, n], [[a, l0], [b, l1], [b, h1], [a, h0]]); } }

  // The bed of the track in one half, from z0 to z1
  function bed(g, H, z0, z1, part = 28.8) {                 // part: nothing longer than this in one piece, for the curves
    const box = (u0, u1, y0, y1, a, b, skip) => { const n = Math.max(1, Math.round((b - a) / part)); for (let i = 0; i < n; i++) g.block(Math.min(H.x(u0), H.x(u1)), y0, a + (b - a) * i / n, Math.max(H.x(u0), H.x(u1)), y1, a + (b - a) * (i + 1) / n, skip); };
    g.mat(T.STONE, [0.26, 0.245, 0.23]); box(TRACK - 1.15, TRACK - 0.42, PIT, PIT + 0.10, z0, z1, 'bns'); box(TRACK + 0.42, TRACK + 1.15, PIT, PIT + 0.10, z0, z1, 'bns');
    for (const k of [-1, 1]) { const u = TRACK + k * 0.80; g.mat(T.PAINT, [0.17, 0.105, 0.065]); box(u - 0.065, u + 0.065, PIT + 0.10, PIT + 0.115, z0, z1, 'bns'); box(u - 0.014, u + 0.014, PIT + 0.10, PIT + 0.225, z0, z1, 'bns'); g.mat(T.METAL, [0.62, 0.62, 0.60]); box(u - 0.034, u + 0.034, PIT + 0.225, PIT + 0.262, z0, z1, 'ns'); }
    g.fine = true; g.mat(T.PAINT, [0.10, 0.095, 0.09]); for (let z = z0 + 0.3; z < z1; z += 0.6) for (const k of [-1, 1]) box(TRACK + k * 0.80 - 0.13, TRACK + k * 0.80 + 0.13, PIT + 0.10, PIT + 0.135, z - 0.09, z + 0.09, 'b'); g.fine = false;
    g.mat(T.PAINT, [0.55, 0.53, 0.48]); box(TRACK + 1.52, TRACK + 1.68, PIT + 0.30, PIT + 0.42, z0, z1, 'ns'); g.mat(T.PAINT, [0.09, 0.09, 0.09]); for (let z = z0 + 1.2; z < z1; z += 2.4) box(TRACK + 1.57, TRACK + 1.63, PIT, PIT + 0.30, z - 0.05, z + 0.05, 'tb');      // the third rail under its cover
  }

  // Between two stations: a tube of concrete rings with a lamp every few metres and cables along the wall
  function tunnel(g, m, V, H, oz) {
    const len = SIDE / 2; g.tall = 0; g.span = [PIT, 3.3]; g.mat(T.STONE, [0.47, 0.445, 0.41]); skin(g, H, TUBE, 0, len, 1.2);
    g.mat(T.PAINT, [0.055, 0.052, 0.05]); for (let z = 0; z < len - 0.1; z += 1.2) for (let i = 0; i + 1 < TUBE.length; i++) { const a = TUBE[i], b = TUBE[i + 1], q = (p, e) => H.p(p[0] + p[2][0] * 0.006, p[1] + p[2][1] * 0.006, z + e); g.fine = z % 2.4 > 1; g.quad(q(a, -0.012), q(b, -0.012), q(b, 0.012), q(a, 0.012), H.n(...a[2]), UV); } g.fine = false;
    bed(g, H, 0, len, 3.6);
    for (const [y, r, c] of [[0.42, 0.035, 0.05], [0.56, 0.028, 0.11], [0.68, 0.034, 0.045], [0.80, 0.020, 0.16]]) { g.mat(T.PAINT, [c, c, c * 1.05]); g.tube(Array.from({ length: 9 }, (_, i) => H.p(TRACK + 1.94, y, i * len / 8)), r, 5); } g.fine = true; g.mat(T.METAL, [0.4, 0.4, 0.4]); for (let z = 0.9; z < len; z += 1.8) { const x = H.x(TRACK + 1.99); g.box(x, 0.34, z, 0.10, 0.56, 0.05); } g.fine = false;
    for (let z = 3.6; z < len; z += 7.2) { const x = H.x(TRACK + 1.88); g.mat(T.PAINT, [0.20, 0.20, 0.20]); g.box(x, 1.50, z, 0.14, 0.16, 0.66); g.mat(T.PAINT, [1.0, 0.90, 0.72], 5.5); const q = H.x(TRACK + 1.80); g.quad([q, 1.52, z - 0.30], [q, 1.52, z + 0.30], [q, 1.64, z + 0.30], [q, 1.64, z - 0.30], H.n(-1, 0, 0), UV); }
  }

  const band = (g, f, u0, u1, y0, y1, o, c) => { g.mat(T.PAINT, c); S.bar(g, f, u0, u1, y0, y1, 0, o); };
  // Our own sign: a ring that two arrows chase round
  function sign(g, f, u, y, r, o, c) {
    g.mat(T.PAINT, c); const P = (a, q) => f.p(u + Math.cos(a) * q, y + Math.sin(a) * q, o); for (const [a0, a1] of [[0.55, 2.75], [3.69, 5.89]]) { const n = 9; for (let i = 0; i < n; i++) { const a = lerp(a0, a1, i / n), b = lerp(a0, a1, (i + 1) / n); g.quad(P(a, r * 0.70), P(b, r * 0.70), P(b, r), P(a, r), f.n, UV); } const t = a1 + 0.36, tip = P(a1 + 0.52, r * 0.85); g.quad(P(a1, r * 0.50), tip, P(a1, r * 1.20), P(a1, r * 0.85), f.n, UV); if (t < 0) return; }
    g.quad(f.p(u - r * 0.34, y - r * 0.10, o), f.p(u + r * 0.34, y - r * 0.10, o), f.p(u + r * 0.34, y + r * 0.10, o), f.p(u - r * 0.34, y + r * 0.10, o), f.n, UV);
  }

  function build(g, m, V, ox, oz, toys) {
    const K = V.block, { P, st, z0 } = K.metro, H = half(ox), s = V.s, len = SIDE / 2; g.zone = m.zone = Z.METRO; g.tall = 0; g.fine = false; m.tall = 0;
    if (!st) { if (!s) tunnel(g, m, V, H, z0 * CELL + oz); return; }
    const at = z0 * CELL + oz, o = { g, m, V, K, st, H, ox, oz, at, s, len, toys, O: LOOK[st.style] };        // at: how far from the north end of the station this piece begins
    if (!s) platform(o); if (s === st.C) concourse(o); if (s < st.C) shaft(o); escalators(o); slats(o); if (st.E && s >= st.C) exit(o);
    for (const q of K.metro.items || []) if (q.x >= ox && q.x < ox + len && q.z >= oz && q.z < oz + len && THING[q.kind]) { g.tall = 0; g.span = [-9, 30]; THING[q.kind](o, q, q.x - ox, q.z - oz, S.frame(q.x - ox, q.z - oz, q.n[0], q.n[1])); }
    fittings(o); g.tall = 0; g.fine = false; m.zone = 0;
  }

  // The platform and its hall
  function platform(o) {
    const { g, H, st, len, at, O } = o, y = 16 * CELL, end = 32 * CELL, inHall = at < y - 1 || at >= end - 1, wide = st.style === 1; g.span = [0, inHall ? (wide ? 4.0 : 5.2) : 30];
    bed(g, H, 0, len);
    // the lip that reaches out towards the train, and the face of the platform under it
    const lip = (u0, u1) => { const a = Math.min(H.x(u0), H.x(u1)), b = Math.max(H.x(u0), H.x(u1)); g.mat(T.STONE, [0.62, 0.61, 0.59]); g.block(a, -0.16, 0, b, 0, len, 'ns'); }; lip(EDGE - 0.01, LIP); if (wide) lip(2 * TRACK - LIP, 2 * TRACK - EDGE + 0.01);
    if (st.style > 0) for (const u of wide ? [EDGE - 0.55, 2 * TRACK - EDGE + 0.55] : [EDGE - 0.55]) { const a = H.x(u); g.mat(T.PAINT, WARN); g.flat(a - 0.125, 0, a + 0.125, len, 0.006, 1); g.fine = true; g.mat(T.PAINT, WARN.map(v => v * 0.72)); for (let z = 0.06; z < len; z += 0.12) for (const d of [-0.075, 0, 0.075]) g.flat(a + d - 0.017, z - 0.017, a + d + 0.017, z + 0.017, 0.0095, 1); g.fine = false; }
    if (inHall && !wide) {
      const line = VAULT[st.style]; g.span = [0, 5.2]; g.mat(...O.top); if (st.style === 0) g.mat(T.STONE, [0.62, 0.575, 0.51]); skin(g, H, line, 0, len, 1.8); g.mat(...O.wall); skin(g, H, upright(WALL, PIT, line[line.length - 1][1], -1), 0, len); if (st.style === 0) spine(o, line);
      g.fine = true; g.mat(T.PAINT, [0.10, 0.095, 0.09]); for (let z = 0; z < len; z += 3.6) for (let i = 0; i + 1 < line.length; i++) { const a = line[i], b = line[i + 1], q = (p, e) => H.p(p[0] + p[2][0] * 0.005, p[1] + p[2][1] * 0.005, z + e); g.quad(q(a, -0.008), q(b, -0.008), q(b, 0.008), q(a, 0.008), H.n(...a[2]), UV); } g.fine = false;
      // where the hall ends: towards the escalators, and round the mouths of the tunnels
      const cuts = [...new Set([0, 0.30, ...line.map(p => p[0]), WALL, 14.4])].sort((a, b) => a - b), top = u => (u < 0.30 && st.style === 0 ? 0 : u > WALL ? PIT : heightAt(line, u)); g.mat(...O.wall);
      if (Math.abs(at + len - y) < 1) { g.span = [0, 30]; across(g, H, len, 1, cuts, top, () => RISE + 0.02); } if (Math.abs(at - end) < 1) { g.span = [0, 30]; across(g, H, 0, -1, cuts, top, () => RISE + 0.02); }
    }
    if (st.style === 2 && inHall) {
      for (let z = 1.8; z < len; z += 3.6) { const p = z - 1.72, q = z + 1.72, u = WALL - 0.07; g.mat(T.PAINT, [0.40, 0.41, 0.40]); g.block(Math.min(H.x(u), H.x(WALL)), 0.10, p - 0.04, Math.max(H.x(u), H.x(WALL)), 1.42, q + 0.04, ''); g.mat(T.PAINT, [0.92, 0.95, 0.90], 0.85, 3); g.wall(0, H.x(u - 0.003), -H.sg, 0.16, 1.36, p, q); g.fine = true; g.mat(T.PAINT, [0.35, 0.36, 0.35]); for (const e of [-0.57, 0.57]) g.wall(0, H.x(u - 0.005), -H.sg, 0.16, 1.36, z + e - 0.012, z + e + 0.012); g.fine = false; }
      for (let z = 3.6; z < len; z += 7.2) { const y = 4.15, box = (u0, u1, y0, y1, a, b) => g.block(Math.min(H.x(u0), H.x(u1)), y0, z + a, Math.max(H.x(u0), H.x(u1)), y1, z + b); g.mat(T.PAINT, [0.045, 0.05, 0.048]); box(0, 9.6, y, y + 0.08, -0.12, -0.05); box(0, 9.6, y, y + 0.08, 0.05, 0.12); box(0, 9.3, y + 0.36, y + 0.43, -0.04, 0.04); g.fine = true; for (let u = 0.3; u < 9.2; u += 0.6) { g.tube([H.p(u, y + 0.06, z - 0.085), H.p(u + 0.3, y + 0.38, z)], 0.012, 4); g.tube([H.p(u + 0.3, y + 0.38, z), H.p(u + 0.6, y + 0.06, z + 0.085)], 0.012, 4); } g.fine = false; for (const u of [1.4, 3.0, 6.1]) { const c = H.p(u, y - 0.12, z); g.mat(T.PAINT, [0.05, 0.05, 0.05]); g.lathe(c[0], c[2], [[0.085, y - 0.20], [0.085, y - 0.04], [0.03, y]], 12); g.mat(T.PAINT, [1.0, 0.97, 0.88], 7.0, 3); g.disc([c[0], y - 0.198, c[2]], [0, -1, 0], 0.078, 12); } }
    }
    if (st.style > 0) for (let i = -16; i <= 16; i++) { const z = HALL / 2 + i * DOOR - at; if (z < 0.01 || z > len - 0.01) continue; for (const u of wide ? [EDGE - 1.35, 2 * TRACK - EDGE + 1.35] : [EDGE - 1.35]) { const x = H.x(u), k = u > TRACK ? -H.sg : H.sg, tone = st.style === 1 ? [0.13, 0.20, 0.42] : [0.62, 0.20, 0.10]; g.mat(T.PAINT, tone); g.flat(x - 0.55, z - 0.62, x + 0.55, z + 0.62, 0.0055, 1); g.fine = true; g.mat(T.PAINT, [0.88, 0.88, 0.85]); g.ring([x, 0.0075, z], UP, 0.20, 0.235, 18); g.quad([x - k * 0.13, 0.008, z - 0.05], [x + k * 0.03, 0.008, z - 0.05], [x + k * 0.03, 0.008, z + 0.05], [x - k * 0.13, 0.008, z + 0.05], UP, UV); g.quad([x + k * 0.03, 0.008, z - 0.11], [x + k * 0.15, 0.008, z], [x + k * 0.03, 0.008, z + 0.11], [x + k * 0.03, 0.008, z], UP, UV); g.fine = false; } }
    const mouth = (z, n) => { const low = u => (u > TRACK - 2.05 && u < TRACK + 2.05 ? heightAt(TUBE.slice(1, -1), u) : u > EDGE && u < 2 * TRACK - EDGE ? PIT : wide ? 0 : u > EDGE ? PIT : 0), line = VAULT[st.style], high = u => (wide ? 4.0 : u < 0.30 && st.style === 0 ? 0 : u > WALL ? 0 : heightAt(line, u)), cuts = [...new Set([0, 0.30, EDGE, 2 * TRACK - EDGE, wide ? 17.8 : WALL, ...TUBE.map(p => p[0]), ...(wide ? [] : line.map(p => p[0]))])].filter(u => u <= (wide ? 17.8 : WALL)).sort((a, b) => a - b); g.mat(...O.wall); g.span = [0, 5]; across(g, H, z, n, cuts, u => Math.min(low(u), high(u)), high); };
    if (at < 1) mouth(0, 1); if (at + len > HALL - 1) mouth(len, -1);
    if (st.style === 0) screen(o);
  }
  // The wall down the middle of a yellow station, between its two tubes, with a passage here and there
  function spine(o, line) {
    const { g, H, st, len, at, O } = o; g.mat(...O.wall); const z1 = at < 16 * CELL ? 14 * CELL : HALL, open = z => M.doorway(Math.floor((at + z) / CELL)); let a = null;
    for (let i = 0; i <= 8; i++) { const z = i * CELL, solid = i < 8 && !open(z + 0.1); if (solid && a === null) a = z; if (!solid && a !== null) { g.span = [0, 5.2]; g.mat(T.STONE, [0.62, 0.575, 0.51]); skin(g, H, upright(0.30, 0, line[0][1], 1), a, z); a = null; } }
    for (let i = 0; i < 8; i++) if (open(i * CELL + 0.1)) { const z = i * CELL, first = !open(z - 0.1), last = !open(z + CELL + 0.1), x0 = H.x(0), x1 = H.x(0.62), box = (y0, y1, p, q, skip) => g.block(Math.min(x0, x1), y0, p, Math.max(x0, x1), y1, q, skip); g.mat(T.STONE, [0.50, 0.47, 0.43]); box(2.50, 3.05, z - (first ? 0.24 : 0), z + CELL + (last ? 0.24 : 0), ''); if (first) box(0, 2.50, z - 0.24, z + 0.10, 'tb'); if (last) box(0, 2.50, z + CELL - 0.10, z + CELL + 0.24, 'tb'); }
    // the band of signs along it, over a rail one can lean against
    const f = z => S.frame(H.x(0.30), z, H.sg, 0); for (let i = 0; i < 4; i++) { const z = 3.6 + i * 7.2; if ([-3.3, -1, 1, 3.3].some(e => open(z + e))) continue; const F = f(z), y = 2.02, lean = 0.34; g.mat(T.PAINT, O.band); S.bar(g, F, -3.3, 3.3, y, y + 0.62, lean - 0.20, lean - 0.12); g.mat(T.PAINT, [0.10, 0.10, 0.10]); S.bar(g, F, -3.3, 3.3, y - 0.05, y, lean - 0.20, lean - 0.115); const e = S.frame(H.x(0.30 + lean - 0.12), z, H.sg, 0); sign(g, e, -2.95, y + 0.31, 0.17, 0.004, O.ink); write(o.m, e, st.name, -2.65, y + 0.24, 0.20, 0.006, over(O.band, O.ink), -1, 3.4); write(o.m, e, H.sg * (i % 2 ? 1 : -1) > 0 ? '→' : '←', 1.20, y + 0.16, 0.28, 0.006, over(O.band, O.ink), 0); write(o.m, e, 'Saída', 1.62, y + 0.22, 0.24, 0.006, over(O.band, O.ink), -1); }
    g.mat(T.METAL, STEEL); g.span = [0, 5.2]; for (let i = 0; i < 8; i++) if (!open(i * CELL + 0.1)) g.tube([H.p(0.44, 0.92, i * CELL), H.p(0.44, 0.92, (i + 1) * CELL)], 0.026, 7);
  }
  // Glass doors along the edge of the platform. The leaves that move are toys (trains.js); between them stand fixed panes
  const HEAD = 2.18, TOPS = 2.74;
  function screen(o) {
    const { g, m, H, st, len, at, O } = o, u = EDGE + 0.02, d = 0.07, box = (y0, y1, a, b, e = d, skip = '') => g.block(H.x(u) - e, y0, a, H.x(u) + e, y1, b, skip), c = HALL / 2; g.span = [0, 30];
    g.mat(T.PAINT, [0.055, 0.057, 0.062]); box(HEAD, TOPS, 0, len, 0.11, 'ns'); g.mat(T.PAINT, O.band); box(TOPS, TOPS + 0.20, 0, len, 0.20, 'ns'); g.mat(T.PAINT, [0.60, 0.05, 0.32]); for (const k of [-1, 1]) { const x = H.x(u) + k * 0.113; g.wall(0, x, k, HEAD + 0.055, HEAD + 0.085, 0, len); }
    g.mat(T.PAINT, [0.09, 0.092, 0.098]); box(0, 0.10, 0, len, d, 'ns');
    { const n = v => Math.round((at + v * DOOR - c) / DOOR), all = [0, 1, 2, 3, 4, 5].filter(v => Math.abs(n(v)) <= 16); if (all.length) o.toys.push({ kind: 'psd', x: H.x(u), z: 0, sg: H.sg, from: all[0], to: all[all.length - 1] }); }
    for (let i = -18; i <= 18; i++) {
      const z = c + i * DOOR - at; if (z < -DOOR || z > len + DOOR) continue; const door = Math.abs(i) <= 16, put = (a, b, y0, y1, e) => { a = Math.max(a, 0); b = Math.min(b, len); if (b > a) box(y0, y1, a, b, e, 'tb'); }; g.mat(T.PAINT, [0.07, 0.072, 0.078]);
      if (door) { put(z - 0.78, z - 0.68, 0.10, HEAD, 0.085); put(z + 0.68, z + 0.78, 0.10, HEAD, 0.085); } put(z + DOOR / 2 - 0.035, z + DOOR / 2 + 0.035, 0.10, HEAD, 0.05);
      if (door && z > -0.01 && z < len - 0.01) { const f = S.frame(H.x(u) - H.sg * 0.112, z, -H.sg, 0); write(m, f, String(((i + 16) % 33) + 1), 0, HEAD + 0.24, 0.13, 0.004, [1.27, 1.27, 1.2, 7.9], 0); g.mat(T.PAINT, WARN); g.flat(H.x(EDGE - 0.72) - 0.16, z - 0.70, H.x(EDGE - 0.72) + 0.16, z + 0.70, 0.006, 1); g.fine = true; g.mat(T.PAINT, WARN.map(v => v * 0.72)); for (let a = -0.64; a < 0.66; a += 0.128) for (const e of [-0.10, -0.033, 0.033, 0.10]) g.flat(H.x(EDGE - 0.72) + e - 0.02, z + a - 0.02, H.x(EDGE - 0.72) + e + 0.02, z + a + 0.02, 0.0095, 1); g.fine = false; }
      const pane = (a, b) => { a = Math.max(a, 0); b = Math.min(b, len); if (b - a < 0.02) return; m.fine = true; m.mat(0, [0.4, 0.5, 0.5], 0, 13); m.quad([H.x(u), 0.10, a], [H.x(u), 0.10, b], [H.x(u), HEAD, b], [H.x(u), HEAD, a], H.n(-1, 0, 0), [[a, 0], [b, 0], [b, 2], [a, 2]]); m.fine = false; g.mat(T.PAINT, O.band); g.wall(0, H.x(u - 0.004), -H.sg, 1.00, 1.09, a, b); }; if (door) { pane(z + 0.78, z + DOOR / 2 - 0.035); pane(z - DOOR / 2 + 0.035, z - 0.78); } else pane(z - DOOR / 2 + 0.035, z + DOOR / 2 - 0.035);
    }
  }
  // ---- the way up -------------------------------------------------------------------------------
  // Something that climbs with the stairs: from z0 to z1 along the slope of one storey, a and b its lower and upper edge over the line of the steps
  function sheet(g, x, k, a, b, z0, z1, at) { const y = z => (z - at) / 2; g.quad([x, y(z0) + a, z0], [x, y(z1) + a, z1], [x, y(z1) + b, z1], [x, y(z0) + b, z0], [k, 0, 0], [[z0, y(z0) + a], [z1, y(z1) + a], [z1, y(z1) + b], [z0, y(z0) + b]]); }
  function slope(g, x0, x1, o, z0, z1, at, up) { const y = z => (z - at) / 2 + o, n = unit([0, 1, -0.5]).map(v => v * up); g.quad([x0, y(z0), z0], [x1, y(z0), z0], [x1, y(z1), z1], [x0, y(z1), z1], n, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]); }
  function escalators(o) {
    const { g, st, ox, len, at, s, toys } = o, RUN = 3 * CELL, tone = PAINTED[st.h % 3], W = 0.12; g.tall = 1; g.span = [-9, 40];
    for (const f of M.flights(st)) {
      if (f.s !== s) continue; const a = f.z * CELL - at, l = M.lanes(st, f.exit), w = l.length * LANE / 2, mid = a + RUN / 2; if (mid < 0 || mid >= len) continue; const e0 = f.foot ? a : a, e1 = a + RUN;
      l.forEach((q, i) => {
        const x = q.x - ox; if (x < 0 || x >= len) return; toys.push({ kind: q.run === null ? 'stair' : 'steps', x, y: 0, z: a, run: q.run || 0, foot: f.foot }); g.mat(T.PAINT, [0.05, 0.05, 0.055]); slope(g, x - STEP_ / 2, x + STEP_ / 2, -0.30, e0, e1, a, 1); g.mat(T.METAL, [0.60, 0.61, 0.62]); for (const k of [-1, 1]) sheet(g, x + k * STEP_ / 2, -k, -0.30, 0.16, e0, e1, a);
      });
      for (let i = 0; i <= l.length; i++) {
        const x = MID - w + i * LANE - ox; if (x < -0.2 || x >= len - 0.2 && !(ox && i === l.length)) continue; const outL = !i, outR = i === l.length, L = outL ? 0.13 : LANE - STEP_, half_ = (LANE - STEP_) / 2, x0 = outL ? x - 0.16 : x - half_, x1 = outR ? x + 0.16 : x + half_;
        g.mat(T.METAL, [0.66, 0.67, 0.68]); slope(g, x0, x1, 0.16, e0, e1, a, 1);                          // the flat top of the skirting between two of them
        const B = 0.055, rails = (z0, z1) => { g.mat(T.METAL, [0.58, 0.59, 0.60]); sheet(g, x - B, -1, 0.16, 0.86, z0, z1, a); sheet(g, x + B, 1, 0.16, 0.86, z0, z1, a); g.mat(T.PAINT, [0.10, 0.10, 0.105]); slope(g, x - B - 0.012, x + B + 0.012, 0.86, z0, z1, a, 1); g.mat(T.PLUSH, [0.030, 0.030, 0.033], 0, 4); g.tube([[x, (z0 - a) / 2 + 0.945, z0], [x, (z1 - a) / 2 + 0.945, z1]], 0.042, 8); }; rails(e0, e1);
        g.fine = true; g.mat(T.PAINT, [0.20, 0.20, 0.21]); for (let z = e0 + 0.9; z < e1; z += 1.8) for (const k of [-1, 1]) sheet(g, x + k * (B + 0.002), k, 0.16, 0.86, z - 0.004, z + 0.004, a); g.fine = false;
        const end = (z, y, k) => {                          // where the rail runs out level and turns back into the floor. k: 1 at the head, -1 at the foot
          const zz = z + k * 1.05, r = 0.36; g.mat(T.METAL, [0.58, 0.59, 0.60]); for (const q of [-1, 1]) g.quad([x + q * B, y - 0.02, z], [x + q * B, y - 0.02, zz], [x + q * B, y + 0.86, zz], [x + q * B, y + 0.86, z], [q, 0, 0], UV); for (const q of [-1, 1]) for (let i = 0; i < 6; i++) { const c = i / 6 * Math.PI, d = (i + 1) / 6 * Math.PI, P = t => [x + q * B, y + 0.42 + Math.cos(t) * 0.44, zz + k * Math.sin(t) * r]; g.quad([x + q * B, y + 0.42, zz], P(c), P(d), P(d), [q, 0, 0], UV); }
          g.mat(T.PLUSH, [0.030, 0.030, 0.033], 0, 4); const path = [[x, y + 0.945, z], [x, y + 0.945, zz]]; for (let i = 1; i <= 8; i++) { const t = i / 8 * Math.PI; path.push([x, y + 0.42 + Math.cos(t) * 0.525, zz + k * Math.sin(t) * (r + 0.085)]); } g.tube(path, 0.042, 8);
          g.mat(T.METAL, [0.66, 0.67, 0.68]); g.block(x0, y - 0.02, Math.min(z, zz), x1, y + 0.16, Math.max(z, zz), 'b'); };
        if (f.foot) end(a, 0, -1); if (f.head) { const t = g.tall; g.tall = 1; end(e1, RISE, 1); g.tall = t; }
        if (outL || outR) {                                  // the broad painted side of the whole bank, and under the first storey a wall down to the floor
          const k = outL ? -1 : 1, X = outL ? x0 : x1; if (f.exit) { g.mat(T.METAL, [0.55, 0.56, 0.57]); sheet(g, X, k, -0.62, 0.16, e0, e1, a); continue; } g.mat(T.PAINT, tone); sheet(g, X, k, -0.72, 0.16, e0, e1, a); g.mat(T.PAINT, tone.map(v => v * 0.72)); for (let z = e0 + 1.8; z < e1; z += 1.8) { g.fine = true; sheet(g, X + k * 0.002, k, -0.72, 0.16, z - 0.006, z + 0.006, a); g.fine = false; }
          if (f.foot) { g.mat(T.PAINT, [0.40, 0.40, 0.39]); g.quad([X, 0, a], [X, 0, e1], [X, RISE - 0.72, e1], [X, 0, a + 1.44], [k, 0, 0], [[a, 0], [e1, 0], [e1, RISE], [a + 1.4, 0]]); g.mat(T.PAINT, tone); g.block(Math.min(X, X - k * 0.05), 0, a - 1.1, Math.max(X, X - k * 0.05), 0.16, a, 'b'); }
        }
      }
      const x0 = Math.max(0, MID - w - 0.16 - ox), x1 = Math.min(len, MID + w + 0.16 - ox); if (x1 - x0 < 0.1) continue;
      g.mat(T.PAINT, [0.33, 0.33, 0.33]); slope(g, x0, x1, -0.72, f.foot ? a + 1.44 : a, e1, a, -1); if (f.foot && !f.exit) { g.mat(T.PAINT, [0.40, 0.40, 0.39]); g.wall(1, e1, 1, 0, RISE - 0.72, x0, x1); }
      const plate = (z, y, k) => { const p = Math.min(z, z + k * 1.25), q = Math.max(z, z + k * 1.25); g.mat(T.METAL, [0.50, 0.51, 0.52]); g.block(x0, y - 0.03, p, x1, y + 0.008, q, 'b'); g.fine = true; g.mat(T.PAINT, [0.10, 0.10, 0.10]); for (let i = 1; i < 10; i++) g.flat(x0, p + i * 0.125 - 0.006, x1, p + i * 0.125 + 0.006, y + 0.0095, 1); g.mat(T.PAINT, WARN); for (const l_ of l) { const x = l_.x - ox; if (x > 0 && x < len) g.flat(x - STEP_ / 2, z - (k > 0 ? 0 : 0.05), x + STEP_ / 2, z + (k > 0 ? 0.05 : 0), y + 0.0100, 1); } g.fine = false; };
      if (f.foot) plate(a, 0, -1); if (f.head) plate(e1, RISE, 1);
      if (f.head) for (const q of l) { const x = q.x - ox; if (x > 0 && x < len && q.run !== null) lightOf(o, x, RISE + 0.35, e1 + 0.9, q.run); }
    }
  }
  const STEP_ = M.STEP;
  function lightOf() {}

  // ---- the well over the platforms -------------------------------------------------------------
  function shaft(o) {
    const { g, m, H, st, at, s, len, O } = o; if (at < 16 * CELL - 1 || at >= 32 * CELL - 1) return; const X = 14.4 - HALF; g.tall = 1; g.span = [-9, 40];
    if (s) { const f = S.frame(H.x(X), len / 2, -H.sg, 0); g.mat(T.PAINT, O.band); S.bar(g, f, -len / 2, len / 2, -0.42, -0.02, 0, 0.05, 'lr'); }                    // the edge of every storey, though most have no floor
    if (st.C > 2 && s && s < st.C && o.oz === 0) { g.mat(...O.wall); const z = 13.4; g.block(Math.min(H.x(0), H.x(X)), 1.2, z - 0.45, Math.max(H.x(0), H.x(X)), 2.1, z + 0.45, 'we'); }      // a beam from wall to wall that keeps the earth apart
  }

  // ---- upstairs --------------------------------------------------------------------------------
  function concourse(o) {
    const { g, m, H, st, at, len, O, ox, oz } = o, lid = 3.6, W = (st.style === 1 ? 17.8 : 14.4) + 2 * CELL; g.tall = 0; g.span = [0, 30];
    if (at >= 32 * CELL - 1 && at < 40 * CELL - 1) {       // the broad sign over the turnstiles, from wall to wall
      const z = 34.5 * CELL - at + 0.1; if (z > 0 && z < len) { const f = S.frame(H.x(0), z, 0, -1), b = S.frame(H.x(0), z, 0, 1), u0 = 0, u1 = 9.6; for (const [F, k] of [[f, -H.sg], [b, H.sg]]) { g.mat(T.PAINT, O.band); S.bar(g, F, Math.min(0, k * u1), Math.max(0, k * u1), 2.42, 2.92, 0, 0.06, k > 0 ? 'l' : 'r'); }
        write(m, S.frame(H.x(4.4), z, 0, -1), H.sg > 0 ? 'Embarque ↑' : 'Embarque ↑', 0, 2.55, 0.24, 0.064, over(O.band, O.ink)); write(m, S.frame(H.x(4.4), z, 0, 1), 'Saída ↑', 0, 2.55, 0.24, 0.064, over(O.band, O.ink)); g.mat(T.PAINT, [0.10, 0.10, 0.10]); for (const u of [1.2, 8.4]) g.box(H.x(u), 2.92, z, 0.05, lid - 2.92, 0.05, 0, 'tb'); }
    }
  }

  // Deep slats of sheet steel under the ceiling of the hall upstairs in the green stations, as wide apart as a hand is long
  function slats(o) {
    const { g, V, st, s } = o; if (st.style !== 2 || s !== st.C) return; g.tall = 0; for (let cz = 0; cz < 8; cz++) for (let cx = 0; cx < 8; cx++) { const r = V.rooms[V.cell[cx + cz * 8]]; if (r.rock || !(r.part === 'front' || r.part === 'gal')) continue; const x = cx * CELL, z = cz * CELL; g.span = [0, 3.6]; for (let i = 0; i < 6; i++) { const q = x + (i + 0.5) * 0.6; g.mat(T.PAINT, [0.62, 0.50, 0.15]); g.block(q - 0.022, 3.06, z, q + 0.022, 3.42, z + CELL, 'ns'); } }
  }

  // ---- out of the ground -----------------------------------------------------------------------
  // A tube with three lanes in it, and daylight at its upper end
  const PIPE = (() => { const o = [[2.42, -0.6, [-1, 0, 0]], [2.55, 0.7, [-0.98, 0.05, 0]]]; for (let i = 0; i <= 9; i++) { const a = i / 9 * Math.PI / 2; o.push([Math.cos(a) * 2.6, 0.95 + Math.sin(a) * 2.15, unit([-Math.cos(a), -Math.sin(a), 0])]); } return o; })();
  function exit(o) {
    const { g, m, H, st, at, s, len, O, ox } = o, z0 = 40 * CELL - at, z1 = z0 + 3 * CELL * st.E, zz = 48 * CELL - at, end = (42 + 3 * st.E) * CELL - at, k = s - st.C, Y = -k * RISE; if (zz < 1 || z0 >= len) return; g.span = [-9, 40]; g.tall = 1;
    const y = z => clamp((z - z0) / 2, 0, st.E * RISE) + Y, a0 = Math.max(z0 + 3 * CELL * k, 0), a1 = k < st.E ? a0 + 3 * CELL : end;
    if (k < st.E) {
      if (H.sg) { g.mat(T.PAINT, [0.66, 0.70, 0.68]); const rows = 12, dz = (a1 - a0) / rows; for (let i = 0; i < rows; i++) { const p = a0 + i * dz, q = p + dz; for (let j = 0; j + 1 < PIPE.length; j++) { const A = PIPE[j], B = PIPE[j + 1]; g.quad(H.p(A[0], y(p) + A[1], p), H.p(B[0], y(p) + B[1], p), H.p(B[0], y(q) + B[1], q), H.p(A[0], y(q) + A[1], q), [H.n(...A[2]), H.n(...B[2]), H.n(...B[2]), H.n(...A[2])], [[p, j * 0.3], [p, j * 0.3 + 0.3], [q, j * 0.3 + 0.3], [q, j * 0.3]]); } }
        g.mat(T.PAINT, [0.30, 0.32, 0.31]); for (let i = 0; i <= rows; i += 2) { const p = a0 + i * dz; for (let j = 0; j + 1 < PIPE.length; j++) { const A = PIPE[j], B = PIPE[j + 1], q = (v, e, d) => H.p(v[0] + v[2][0] * d, y(p) + v[1] + v[2][1] * d + e * 0.5, p + e); g.quad(q(A, -0.04, 0.03), q(B, -0.04, 0.03), q(B, 0.04, 0.03), q(A, 0.04, 0.03), [H.n(...A[2]), H.n(...B[2]), H.n(...B[2]), H.n(...A[2])], UV); } } }
      if (!k) { g.tall = 0; g.span = [0, 4.6]; g.mat(...O.wall); const line = PIPE.slice(2).reverse(), cuts = [...line.map(p => p[0]), 7.2, 14.4 + 2 * CELL].sort((a, b) => a - b); across(g, H, z0 - HALF + 0.01, -1, [0, ...cuts.slice(1), 25.2].filter(u => u <= (st.style === 1 ? 25.0 : 21.6)), u => (u < 2.6 ? heightAt(line, u) : 0), () => 3.6); g.mat(T.PAINT, [0.30, 0.32, 0.31]); for (let j = 0; j + 1 < PIPE.length; j++) { const A = PIPE[j], B = PIPE[j + 1]; g.quad(H.p(A[0], A[1], z0 - HALF), H.p(B[0], B[1], z0 - HALF), H.p(B[0], B[1], z0 + 0.05), H.p(A[0], A[1], z0 + 0.05), [H.n(...A[2]), H.n(...B[2]), H.n(...B[2]), H.n(...A[2])], UV); } }
    }                                                      // where the last escalator ends the street begins (passage.js): from there on all belongs to gates.js
  }
  function fittings(o) {
    const { g, V, st, O, s, ox } = o; g.tall = 0; for (const l of V.lamps) {
      const x = l.x, z = l.z, y = l.y, glow = (x0, x1, z0, z1, y_, k = 6.8) => { g.mat(T.PAINT, O.glow, k); g.flat(x0, z0, x1, z1, y_, -1); }; g.span = [0, 40];
      if (l.day) continue; if (l.row && st.style === 0) {                                // a tray along the vault with lamps on both sides of it, as long as the platform
        g.mat(T.PAINT, [0.62, 0.63, 0.63]); g.block(x - 0.19, y + 0.02, z - 1.8, x + 0.19, y + 0.10, z + 1.8, 'ns'); for (const k of [-1, 1]) { g.mat(T.PAINT, [0.80, 0.80, 0.79]); g.block(x + k * 0.42 - 0.15, y - 0.03, z - 0.95, x + k * 0.42 + 0.15, y + 0.06, z + 0.95); glow(x + k * 0.42 - 0.125, x + k * 0.42 + 0.125, z - 0.92, z + 0.92, y - 0.035); }
        g.mat(T.PAINT, [0.10, 0.10, 0.10]); for (const k of [-0.15, 0.15]) g.box(x + k, y + 0.10, z, 0.018, 1.0, 0.018, 0, 'tb');
      } else if (l.row) { g.mat(T.PAINT, [0.12, 0.12, 0.12]); g.block(x - 0.10, y, z - 1.25, x + 0.10, y + 0.09, z + 1.25); glow(x - 0.075, x + 0.075, z - 1.2, z + 1.2, y - 0.004, 7.2); if (st.style === 2) for (const k of [-0.9, 0.9]) g.box(x, y + 0.09, z + k, 0.02, 0.8, 0.02, 0, 'tb'); }
      else if (l.strip) { if (st.style === 0) { g.mat(T.PAINT, [0.10, 0.10, 0.10]); const u = o.H.x(EDGE - 0.24); g.block(u - 0.07, 2.76, z - 1.75, u + 0.07, 2.86, z + 1.75); glow(u - 0.055, u + 0.055, z - 1.7, z + 1.7, 2.755, 6.8); } }
      else if (l.side) { const k = -l.side; g.mat(T.PAINT, [0.14, 0.14, 0.15]); g.block(x - 0.10, y - 0.05, z - 1.0, x + 0.16 * -k * 0 + 0.10, y + 0.14, z + 1.0); g.mat(T.PAINT, O.glow, 6.8); g.wall(0, x + k * 0.103, k, y - 0.02, y + 0.10, z - 0.95, z + 0.95); g.flat(x - 0.08, z - 0.95, x + 0.08, z + 0.95, y - 0.054, -1); }
      else if (l.tube) { const Y = y - 0; g.mat(T.PAINT, O.glow, 6.4); const top = clamp((z - (40 * CELL - o.at)) / 2, 0, st.E * RISE) - (s - st.C) * RISE; if (s - st.C < st.E && top >= -0.1 && top < RISE) g.quad([x - 0.05, top + 2.32, z - 0.8], [x + 0.05, top + 2.32, z - 0.8], [x + 0.05, top + 3.12, z + 0.8], [x - 0.05, top + 3.12, z + 0.8], unit([0, -1, 0.5]), UV); }
      else if (l.hang) { const a = l.ax ? 0.09 : 1.25, b = l.ax ? 1.25 : 0.09; g.mat(T.PAINT, [0.30, 0.30, 0.30]); g.block(x - a - 0.03, y, z - b - 0.03, x + a + 0.03, y + 0.09, z + b + 0.03); glow(x - a, x + a, z - b, z + b, y - 0.004, 7.2); g.mat(T.PAINT, [0.20, 0.20, 0.20]); for (const k of [-0.8, 0.8]) g.box(x + (l.ax ? 0 : k), y + 0.09, z + (l.ax ? k : 0), 0.015, 0.30, 0.015, 0, 'tb'); }
    }
  }
  const THING = {
    // Three seats of folded steel that hang from the wall
    bench({ g }, q, x, z, f) { g.mat(T.METAL, STEEL); for (const u of [-0.56, 0, 0.56]) { const P = (a, y, o) => f.p(u + a, y, o); g.tube([P(-0.24, 0.62, 0.40), P(-0.24, 0.62, 0.08), P(-0.24, 0.90, 0.02)], 0.014, 6); g.tube([P(0.24, 0.62, 0.40), P(0.24, 0.62, 0.08), P(0.24, 0.90, 0.02)], 0.014, 6); for (const [a, b] of [[[0.44, 0.03], [0.45, 0.42]], [[0.45, 0.03], [0.80, -0.03]]]) for (const k of [1, -1]) { const n = k > 0 ? (a[0] === 0.44 ? [0, 1, 0] : f.n) : a[0] === 0.44 ? [0, -1, 0] : f.n.map(v => -v); g.quad(P(-0.22, a[0], a[1]), P(0.22, a[0], a[1]), P(0.22, b[0], b[1]), P(-0.22, b[0], b[1]), n, [[0, 0], [0.4, 0], [0.4, 0.4], [0, 0.4]]); } } g.mat(T.METAL, [0.5, 0.51, 0.52]); S.bar(g, f, -0.85, 0.85, 0.36, 0.42, -0.26, 0.10); },
    seats({ g }, q, x, z, f) { g.mat(T.PLUSH, [0.62, 0.56, 0.20], 0, 4); for (const k of [-1, 1]) for (const u of [-0.9, -0.3, 0.3, 0.9]) { const c = f.p(u, 0.44, k * 0.24), b = f.p(u, 0.72, k * 0.05); pad(g, c, f.v(1, 0, 0), UP, 0.50, 0.42, 0.045, 4, 12); pad(g, b, f.v(1, 0, 0), f.n.map(v => v * k), 0.50, 0.40, 0.04, 4, 12); } g.mat(T.PAINT, [0.10, 0.10, 0.10]); S.bar(g, f, -1.2, 1.2, 0.34, 0.41, -0.05, 0.05); for (const u of [-0.8, 0.8]) S.bar(g, f, u - 0.05, u + 0.05, 0, 0.34, -0.05, 0.05); },
    bin({ g, m }, q, x, z, f) { { const b = S.frame(x, z, -f.nx, -f.nz); g.mat(T.PAINT, [0.06, 0.062, 0.066]); S.rect(g, b, -0.22, 0.42, 0.22, 0.96, 0.12); g.mat(T.METAL, STEEL); S.rect(g, b, -0.25, 0.96, 0.25, 1.04, 0.14); g.mat(T.PAINT, [0.10, 0.10, 0.10]); if (!q.n[0]) g.box(x, 0, z, 0.10, 0.42, 0.10, 0, 'tb'); } g.mat(T.PAINT, [0.06, 0.062, 0.066]); S.bar(g, f, -0.22, 0.22, 0.42, 0.96, -0.12, 0.20); g.mat(T.METAL, STEEL); S.bar(g, f, -0.25, 0.25, 0.96, 1.04, -0.14, 0.23); g.mat(T.PAINT, [0.86, 0.86, 0.84]); S.rect(g, f, -0.15, 0.55, 0.15, 0.86, 0.203); write(m, f, 'Não', 0, 0.74, 0.050, 0.206, [0.05, 0.05, 0.05], 0); write(m, f, 'reciclável', 0, 0.65, 0.045, 0.206, [0.05, 0.05, 0.05], 0, 0.27); },
    lift(o, q, x, z, f) {
      const { g, m, O, toys } = o, d = q.face, lid = o.s === o.st.C ? 3.6 : 4.4; if (!q.flat) { g.mat(T.PAINT, [0.46, 0.47, 0.48]); g.block(x - 1.15, 0, z - 1.1, x + 1.15, lid, z + 1.1, 'tb'); g.fine = true; g.mat(T.PAINT, [0.22, 0.22, 0.23]); for (const y of [1.2, 2.4]) for (const k of [-1, 1]) g.wall(0, x + k * 1.153, k, y - 0.006, y + 0.006, z - 1.1, z + 1.1); g.fine = false; const no = Math.floor(q.seed * 97); THING.poster(o, no, S.frame(x, z - 1.1, 0, -1)); for (const k of [-1, 1]) THING.poster(o, no + 2 + k, S.frame(x + k * 1.15, z, k, 0)); }
      g.mat(T.METAL, [0.62, 0.63, 0.64]); S.bar(g, f, -0.72, -0.56, 0, 2.28, d - 0.02, d + 0.045); S.bar(g, f, 0.56, 0.72, 0, 2.28, d - 0.02, d + 0.045); S.bar(g, f, -0.56, 0.56, 2.10, 2.28, d - 0.02, d + 0.045); g.mat(T.METAL, [0.70, 0.71, 0.72]); S.rect(g, f, -0.56, 0, -0.004, 2.10, d + 0.004); S.rect(g, f, 0.004, 0, 0.56, 2.10, d + 0.004); g.mat(T.PAINT, [0.02, 0.02, 0.02]); S.rect(g, f, -0.004, 0, 0.004, 2.10, d + 0.003);
      g.mat(T.PAINT, [0.02, 0.02, 0.022]); S.bar(g, f, -0.20, 0.20, 2.34, 2.52, d - 0.02, d + 0.05); g.mat(T.METAL, STEEL); S.bar(g, f, 0.84, 0.96, 0.98, 1.24, d - 0.02, d + 0.018); g.mat(T.PAINT, [0.02, 0.10, 0.42]); S.bar(g, f, 0.80, 1.02, 1.46, 1.68, d - 0.02, d + 0.012); wheelchair(g, f, 0.91, 1.57, 0.085, d + 0.0145);
      const c = f.p(0, 0, d); toys.push({ kind: 'lift', x: c[0], z: c[2], nx: q.n[0], nz: q.n[1], no: q.no, top: o.st.C }); write(m, f, 'Elevador', 0, 2.62, 0.10, d + 0.004, q.flat ? over(O.loud[1], WHITE) : over([0.46, 0.47, 0.48], WHITE), 0);
    },
    column() {},
    fence({ g }, q, x, z, f) { const w = q.long / 2; g.mat(T.METAL, STEEL); g.tube([f.p(-w, 1.02, 0), f.p(w, 1.02, 0)], 0.024, 7); g.tube([f.p(-w, 0.14, 0), f.p(w, 0.14, 0)], 0.018, 6); const n = Math.round(q.long / 1.5); for (let i = 0; i <= n; i++) { const p = f.p(-w + q.long * i / n, 0, 0); g.box(p[0], 0, p[2], 0.045, 1.02, 0.045, 0, 'tb'); } },
    // A turnstile: the box on its left; the arms are toys
    gate({ g, m, O, toys }, q, x, z, f) { g.mat(T.METAL, [0.64, 0.65, 0.66]); g.box(x, 0, z, 0.27, 1.0, 1.22, 0, 'b'); g.mat(T.PAINT, [0.05, 0.05, 0.055]); g.box(x, 0, z, 0.29, 0.07, 1.26, 0, 'b'); g.mat(T.METAL, [0.72, 0.73, 0.74]); g.box(x, 1.0, z, 0.29, 0.035, 1.26); for (const k of [1, -1]) { const e = S.frame(x, z + (k > 0 ? -1 : 1) * 0.612, 0, k > 0 ? -1 : 1); g.mat(T.PAINT, [0.015, 0.015, 0.017]); S.rect(g, e, -0.075, 0.56, 0.075, 0.90, 0.002); g.mat(T.PAINT, k > 0 ? [0.10, 0.95, 0.20] : [1.0, 0.05, 0.02], 3.2, 3); if (k > 0) { S.rect(g, e, -0.012, 0.72, 0.012, 0.86, 0.004); g.quad(e.p(-0.045, 0.74, 0.004), e.p(0.045, 0.74, 0.004), e.p(0, 0.66, 0.004), e.p(0, 0.66, 0.004), e.n, UV); } else S.rect(g, e, -0.045, 0.745, 0.045, 0.775, 0.004); write(m, e, String(q.no + 1).padStart(2, '0'), 0, 0.42, 0.055, 0.004, [0.10, 0.10, 0.12], 0); } g.mat(T.PAINT, WARN); g.quad([x - 0.07, 1.037, z - 0.40], [x, 1.037, z - 0.47], [x + 0.07, 1.037, z - 0.40], [x, 1.037, z - 0.33], UP, UV); if (!q.last) toys.push({ kind: 'arm', x: x + 0.14, z, id: q.no }); },
  };
  Object.assign(THING, {
    // A screen that hangs from the ceiling and says when the next train comes; the letters are a toy
    screen(o, q, x, z, f) { const { g, toys, st } = o, y = q.y, b = S.frame(x, z, -f.nx, -f.nz), up = st.style === 0 ? 5.0 : st.style === 1 ? 4.0 : 4.9; g.mat(T.PAINT, [0.06, 0.062, 0.068]); S.bar(g, f, -0.62, 0.62, y - 0.24, y + 0.28, -0.05, 0.05); S.bar(g, b, -0.62, 0.62, y - 0.24, y + 0.28, 0, 0.05); for (const e of [f, b]) { g.mat(T.PAINT, [0.010, 0.022, 0.075], 1.1, 3); S.rect(g, e, -0.58, y - 0.20, 0.58, y + 0.24, 0.052); g.mat(T.PAINT, o.O.band, 1.6, 3); S.rect(g, e, -0.58, y - 0.03 + 0.015, 0.58, y - 0.03 + 0.021, 0.0525); const p = e.p(0, y, 0.0545); toys.push({ kind: 'nextup', x: p[0], y: p[1], z: p[2], turn: Math.atan2(e.nx, e.nz), st: st.i, d: q.d }); } g.mat(T.PAINT, [0.10, 0.10, 0.10]); for (const u of [-0.4, 0.4]) { const p = f.p(u, 0, 0); g.box(p[0], y + 0.28, p[2], 0.028, up - y - 0.28, 0.028, 0, 'tb'); } },
    // The line as it is: a ring with all its stations, and which one this is
    plan({ g, m, st, O }, q, x, z, f) {
      const w = 1.25, y0 = 0.85, y1 = 2.75, cy = 1.72, R = 0.52, all = M.ring().list, n = all.length; g.mat(T.METAL, STEEL); S.bar(g, f, -w - 0.04, w + 0.04, y0 - 0.04, y1 + 0.04, 0, 0.035); g.mat(T.PAINT, [0.92, 0.92, 0.89]); S.rect(g, f, -w, y0, w, y1, 0.037); g.mat(T.PAINT, O.band); S.rect(g, f, -w, y1 - 0.24, w, y1, 0.039); write(m, f, 'Linha circular', -w + 0.12, y1 - 0.165, 0.10, 0.042, over(O.band, O.ink), -1);
      const P = (a, r, o) => f.p(Math.sin(a) * r, cy - 0.10 + Math.cos(a) * r, o); g.mat(T.PAINT, [0.86, 0.60, 0.03]); for (let i = 0; i < 48; i++) { const a = i / 48 * TAU, b = (i + 1) / 48 * TAU; g.quad(P(a, R - 0.022, 0.039), P(b, R - 0.022, 0.039), P(b, R + 0.022, 0.039), P(a, R + 0.022, 0.039), f.n, UV); }
      all.forEach((s, i) => { const a = i / n * TAU, me = s.i === st.i, c = P(a, R, 0.041); g.mat(T.PAINT, me ? [0.75, 0.05, 0.03] : [0.05, 0.05, 0.05]); g.disc(c, f.n, me ? 0.050 : 0.036, 14); g.mat(T.PAINT, [0.95, 0.95, 0.93]); g.disc(P(a, R, 0.0425), f.n, me ? 0.026 : 0.022, 12); const u = Math.sin(a), up = Math.cos(a), r = R + 0.085; write(m, f, s.name, u * r, cy - 0.10 + up * r - 0.022 + (Math.abs(u) < 0.25 ? up * 0.035 : 0), 0.046, 0.042, me ? [0.75, 0.05, 0.03] : [0.05, 0.05, 0.05], Math.abs(u) < 0.12 ? 0 : u > 0 ? -1 : 1, 0.62); });
      write(m, f, 'Você está aqui', 0, cy - 0.10, 0.052, 0.042, [0.75, 0.05, 0.03]); write(m, f, 'e estará de novo', 0, cy - 0.20, 0.040, 0.042, [0.25, 0.25, 0.25]);
    },
    // The same, narrower, for the back and the sides of a lift
    poster({ g, m }, no, f) { const [paper, ink, lines] = AD[no % AD.length], w = 0.62; g.mat(T.METAL, [0.55, 0.56, 0.57]); S.bar(g, f, -w - 0.04, w + 0.04, 0.70, 2.38, 0, 0.035); g.mat(T.PAINT, paper); S.rect(g, f, -w, 0.74, w, 2.34, 0.037); lines.forEach((s, i) => write(m, f, s, -w + 0.09, 2.05 - i * 0.19, 0.11, 0.040, ink.length > 3 ? ink : over(paper, ink), -1, 2 * w - 0.16)); g.mat(T.PAINT, ink.length > 3 ? [0.9, 0.9, 0.86] : ink); S.rect(g, f, -w + 0.09, 0.86, w - 0.09, 0.875, 0.039); M.sign(g, f, w - 0.20, 1.02, 0.10, 0.040, ink.length > 3 ? [0.9, 0.9, 0.86] : ink); },
    advert({ g, m }, q, x, z, f) { const [paper, ink, lines] = AD[q.no], w = 1.35, y0 = 0.75, y1 = 2.25; g.mat(T.METAL, [0.55, 0.56, 0.57]); S.bar(g, f, -w - 0.05, w + 0.05, y0 - 0.05, y1 + 0.05, 0, 0.05); g.mat(T.PAINT, paper); S.rect(g, f, -w, y0, w, y1, 0.052); lines.forEach((s, i) => write(m, f, s, -w + 0.16, y1 - 0.38 - i * 0.29, i || lines.length < 3 ? 0.17 : 0.20, 0.055, ink.length > 3 ? ink : over(paper, ink), -1, 2 * w - 0.3)); if (q.no === 3) { const c = f.p(0.82, 1.18, 0.054); g.mat(T.PAINT, [0.92, 0.72, 0.36]); g.disc(c, f.n, 0.24, 26); for (const s of [1, -1]) for (let i = 0; i < 20; i++) { const a = i / 20 * TAU, b = (i + 1) / 20 * TAU, p = (t, r) => f.p(0.82 + Math.cos(t) * r * 0.94 - Math.sin(t) * r * 0.12, 1.18 + Math.cos(t) * r * 0.30 + Math.sin(t) * r * 0.22, 0.055); if (s > 0) { if (Math.sin((a + b) / 2) > 0 && Math.abs(Math.cos((a + b) / 2)) < 0.55) continue; g.mat(T.PAINT, [0.95, 0.86, 0.62]); g.quad(p(a, 0.38), p(b, 0.38), p(b, 0.50), p(a, 0.50), f.n, UV); } } } },
    clock({ g }, q, x, z, f) { const c = f.p(0, 2.95, 0.10), n = f.n; g.mat(T.PAINT, [0.05, 0.05, 0.055]); g.spin(f.p(0, 2.95, 0), n, [[0, 0.30], [0.10, 0.30], [0.10, 0.275], [0.092, 0.27]], 30); g.mat(T.PAINT, [0.94, 0.94, 0.90], 0.9, 3); g.disc(f.p(0, 2.95, 0.092), n, 0.272, 30); g.mat(T.PAINT, [0.03, 0.03, 0.03]); const h = (a, l, w, o) => { const s = Math.sin(a), k = Math.cos(a), P = (r, e) => f.p(s * r + k * e, 2.95 + k * r - s * e, o); g.quad(P(-0.04, -w), P(l, -w), P(l, w), P(-0.04, w), n, UV); }; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, s = Math.sin(a), k = Math.cos(a), P = (r, e) => f.p(s * r + k * e, 2.95 + k * r - s * e, 0.094); g.quad(P(0.21, -0.009), P(0.25, -0.009), P(0.25, 0.009), P(0.21, 0.009), n, UV); } const at = q.seed * 720; h(at / 720 * TAU, 0.135, 0.013, 0.096); h(at / 60 * TAU, 0.205, 0.009, 0.098); if (c) return; },
    fire(o, q, x, z, f) { const { g } = o; g.mat(T.PAINT, [0.70, 0.04, 0.03]); S.bar(g, f, -0.30, 0.30, 0.30, 1.85, 0, 0.16); g.mat(T.PAINT, [0.012, 0.012, 0.013]); S.rect(g, f, -0.25, 0.36, 0.25, 1.45, 0.162); g.mat(T.PLUSH, [0.80, 0.05, 0.03], 0, 4); const c = f.p(0, 0, 0.13); g.lathe(c[0], c[2], [[0.001, 0.42], [0.075, 0.42], [0.085, 0.46], [0.085, 0.98], [0.060, 1.07], [0.028, 1.12], [0.028, 1.17], [0.001, 1.17]], 18, { smooth: true }); g.mat(T.PAINT, [0.04, 0.04, 0.04]); S.bar(g, f, -0.02, 0.10, 1.16, 1.20, 0.12, 0.16); g.mat(T.PAINT, [0.95, 0.95, 0.93]); S.rect(g, f, -0.25, 1.52, 0.25, 1.78, 0.163); write(o.m, f, 'Incêndio', 0, 1.62, 0.075, 0.166, [0.75, 0.05, 0.03], 0, 0.44); },
    // The name of the station on the wall across the track, between lit panels
    name({ g, m, st, O }, q, x, z, f) { g.mat(T.PAINT, O.band); S.bar(g, f, -2.2, 2.2, 1.55, 2.05, 0, 0.06); M.sign(g, f, -1.92, 1.80, 0.16, 0.063, O.ink); write(m, f, st.name, -1.60, 1.70, 0.20, 0.064, over(O.band, O.ink), -1, 3.6); },
    // A booth where somebody sold tickets once: a counter behind glass, its blind half down, a stool, a sign
    booth(o, q, x, z, f) {
      const { g, m, O } = o, w = 2.3, d = 1.2, lid = 3.6, F = S.frame(f.p(0, 0, d)[0], f.p(0, 0, d)[2], f.nx, f.nz), slabs = (u0, u1, y0, y1) => S.bar(g, F, u0, u1, y0, y1, -0.10, 0); g.mat(...O.loud); slabs(-w, w, 0, 0.98); g.mat(T.PAINT, [0.60, 0.61, 0.60]); slabs(-w, w, 2.35, lid); for (const u of [-w, -0.78, 0.74, w - 0.10]) slabs(u, u + 0.10, 0.98, 2.35); g.mat(T.METAL, STEEL); S.bar(g, F, -w, w, 0.98, 1.02, -0.36, 0.14);
      for (const k of [-1, 1]) { const e = S.frame(f.p(k * w, 0, 0)[0], f.p(k * w, 0, 0)[2], f.ux * k, f.uz * k); g.mat(...O.loud); S.rect(g, e, -d, 0, d, 2.5, 0); g.mat(T.PAINT, [0.60, 0.61, 0.60]); S.rect(g, e, -d, 2.5, d, lid, 0); } const B = S.frame(f.p(0, 0, -d)[0], f.p(0, 0, -d)[2], -f.nx, -f.nz); g.mat(T.PAINT, [0.60, 0.61, 0.60]); S.rect(g, B, -w, 0, w, lid, 0); { const e = S.frame(f.p(0, 0, -d + 0.02)[0], f.p(0, 0, -d + 0.02)[2], f.nx, f.nz); g.mat(T.PAINT, [0.30, 0.30, 0.29]); S.rect(g, e, -w, 0.98, w, 2.4, 0); }
      for (const [i, u] of [-1.49, 0.03, 1.52].entries()) { m.fine = true; m.mat(0, [0.4, 0.5, 0.5], 0, 13); m.quad(F.p(u - 0.70, 1.02, -0.05), F.p(u + 0.70, 1.02, -0.05), F.p(u + 0.70, 2.35, -0.05), F.p(u - 0.70, 2.35, -0.05), F.n, [[0, 0], [1.4, 0], [1.4, 1.3], [0, 1.3]]); m.fine = false; const low = [1.06, 1.75, 1.40][(i + Math.floor(q.seed * 3)) % 3]; g.mat(T.PAINT, [0.72, 0.71, 0.66]); for (let y = 2.32; y > low; y -= 0.055) { g.fine = Math.round(y / 0.055) % 2 === 0; S.rect(g, F, u - 0.68, y - 0.050, u + 0.68, y, -0.085); } g.fine = false; }
      g.mat(T.PAINT, O.band); S.bar(g, F, -w, w, 2.50, 2.98, 0, 0.06); write(m, F, 'Bilheteria', -0.0, 2.62, 0.24, 0.064, over(O.band, O.ink)); g.mat(T.PAINT, [0.92, 0.92, 0.88]); S.rect(g, F, -0.26, 1.32, 0.32, 1.62, -0.042); write(m, F, 'Volto já', 0.03, 1.44, 0.085, -0.039, [0.05, 0.05, 0.30], 0, 0.5);
    },
    vend(o, q, x, z, f) { const { g, m, O } = o; g.mat(T.PAINT, [0.60, 0.62, 0.63]); S.bar(g, f, -0.42, 0.42, 0, 1.85, -0.30, 0.28); g.mat(T.PAINT, O.band); S.bar(g, f, -0.42, 0.42, 1.60, 1.85, 0.28, 0.30); write(m, f, 'Bilhetes', 0, 1.68, 0.095, 0.303, over(O.band, O.ink), 0, 0.72); g.mat(T.PAINT, [0.03, 0.10, 0.26], 1.5, 3); S.rect(g, f, -0.26, 1.10, 0.26, 1.48, 0.283); write(m, f, 'Fora de serviço', 0, 1.27, 0.045, 0.286, [1.2, 1.25, 1.27, 3.2], 0, 0.48); g.mat(T.PAINT, [0.05, 0.05, 0.055]); S.rect(g, f, -0.26, 0.92, 0.06, 1.03, 0.283); S.rect(g, f, 0.14, 0.86, 0.30, 1.04, 0.283); S.rect(g, f, -0.22, 0.40, 0.22, 0.58, 0.283); g.mat(T.METAL, STEEL); g.fine = true; for (let i = 0; i < 12; i++) S.bar(g, f, 0.155 + (i % 3) * 0.045, 0.190 + (i % 3) * 0.045, 0.885 + Math.floor(i / 3) * 0.038, 0.912 + Math.floor(i / 3) * 0.038, 0.283, 0.289); g.fine = false; },
  });
  // The sign for whoever comes in a wheelchair, of flat strokes
  function wheelchair(g, f, u, y, r, o) { g.mat(T.PAINT, [0.95, 0.96, 0.98]); const st = (a, b, w) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * w / 2, ny = dx / l * w / 2, P = (p, k) => f.p(u + (p[0] + nx * k) * r, y + (p[1] + ny * k) * r, o); g.quad(P(a, -1), P(b, -1), P(b, 1), P(a, 1), f.n, UV); }; st([-0.18, 0.62], [-0.10, 0.05], 0.20); st([-0.14, 0.05], [0.38, 0.05], 0.18); st([0.32, 0.08], [0.56, -0.62], 0.18); st([0.50, -0.58], [0.76, -0.50], 0.14); st([-0.12, 0.34], [0.26, 0.34], 0.14); const C = f.p(u - 0.24 * r, y + 0.88 * r, o); g.disc(C, f.n, 0.15 * r, 10); for (let i = 0; i < 11; i++) { const a = 1.9 + i * 0.36, b = a + 0.36, c = [-0.02, -0.28], R = 0.52; st([c[0] + Math.cos(a) * R, c[1] + Math.sin(a) * R], [c[0] + Math.cos(b) * R, c[1] + Math.sin(b) * R], 0.13); } }

  Object.assign(M, { dress, build, things, sign, AD, wheelchair, HEAD, PIPE });
}, true);
