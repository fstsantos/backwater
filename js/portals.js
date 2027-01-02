/* The ways between the bus terminal and the rest of the maze. Each maze has a few of them, in some of the levels only: which,
   and where, is drawn by lot in terminal.js (ring). In rooms they are a pair of doors in a wall, in the water with a landing
   and steps before them; out in the grass they stand by themselves under a roof of their own, with a black pillar beside them.
   Here and there, in places of the same kinds, another door leads to one of the doors for the staff at the ends of the deck.
   They lie in L.gates like those of the metro (gates.js), told from them by `to`; passage.js opens them */
'use strict';
BR.module(function (BR) {
  const { CELL, SUB, RISE, HALF, VOID, T, Z, Rng, hash, hash01, clamp, lerp } = BR, N = BR.BLOCK, NS = N * SUB, SIDE = BR.SIDE, S = BR.shapes, M = BR.metro, B = BR.terminal, TAU = 6.283185307, UV = [[0, 0], [1, 0], [1, 1], [0, 1]], UP = [0, 1, 0];
  const { write, unit } = BR.bureau.tools, over = BR.bureau.over, WHITE = [0.95, 0.95, 0.93], STEEL = [0.62, 0.64, 0.66], FRAME = [0.16, 0.17, 0.18];
  const TO = 3, put = (L, g) => { (L.gates || (L.gates = [])).push(g); return g; }, luck = (L, k) => hash01(L.bx * 17 + L.s * 3 + k, L.bz, BR.getSeed() + 7300);
  const kindAt = L => { const lv = BR.getLevel(); return lv === 1 ? 'bureau' : lv === 2 ? 'metro' : B.isKind('street', L.bx, L.bz, L.s) ? 'street' : B.isKind('garage', L.bx, L.bz, L.s) ? 'garage' : B.isKind('meadow', L.bx, L.bz, L.s) ? 'meadow' : Object.keys(Z).find(k => Z[k] === BR.themeAt(L.bx, L.bz, L.s)).toLowerCase(); };
  // What a block has: { acc } the gate of that number, { any } a door to one of the staff's
  function due(L) {
    const lv = BR.getLevel(), R = B.ring(), o = []; if (lv > 1) return o; for (const q of R.gates) if (q.lv === lv && q.bx === L.bx && q.bz === L.bz && q.s === L.s) o.push({ to: TO, acc: q.i, h: hash(q.i, 3, R.seed + 7310) });
    if (!o.length && (L.bx || L.bz) && luck(L, 1) < (lv ? 0.05 : 0.07) && (!lv || !BR.tongue(L.bx, L.bz))) { const k = kindAt(L); if (R.gates.some(q => q.kind === k)) o.push({ to: TO, any: 1 + Math.floor(luck(L, 2) * 1e6), h: hash(L.bx * 5 + L.s, L.bz, R.seed + 7320) }); } return o;
  }

  // ---- in a wall -------------------------------------------------------------------------------
  const hit = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
  // The floor in a rectangle: its one height, or null where it has several, or none
  function even(L, r, b) { let h = null; for (let z = Math.floor(b.z0 / BR.SUBM + 0.02); z <= Math.floor(b.z1 / BR.SUBM - 0.02); z++) for (let x = Math.floor(b.x0 / BR.SUBM + 0.02); x <= Math.floor(b.x1 / BR.SUBM - 0.02); x++) { if (x < 0 || z < 0 || x >= NS || z >= NS || L.cell[(x >> 2) + (z >> 2) * N] !== r.id) return null; const v = L.h[x + z * NS]; if (v === VOID || h !== null && Math.abs(v - h) > 0.01) return null; h = v; } return h; }
  function wall(L, rooms, q) {
    const kit = BR.kit; for (const [wet, any] of [[false, false], [true, false], [false, true], [true, true]]) {
      const r = new Rng(q.h), o = []; for (const room of rooms) for (const f of kit.runs(L, room)) for (let i = 0; i < f.n; i++) {
        const e = kit.face(f.d, f.d < 2 ? f.x : f.x + i, f.d < 2 ? f.z + i : f.z, 1); if (!any && !kit.free(L, e)) continue; const near = e.rect(-1.45, 1.45, 0.02, 1.75), h = even(L, room, near); if (h === null || (h < -0.01) !== wet) continue; const foot = room.theme === Z.SEA ? room.sea - 0.95 : Math.max(h, room.sea - 1.75), n = Math.max(1, Math.round(-foot / 0.165)), land = 1.25, b = wet ? e.rect(-1.45, 1.45, 0.02, land + n * 0.3 + 0.9) : near; if (wet && even(L, room, e.rect(-1.45, 1.45, 0.02, land + n * 0.3)) === null) continue;
        if (L.solids.some(s => hit(s, b) && s.y1 > 0.2) || L.pillars.some(p => p.x + p.s > b.x0 && p.x - p.s < b.x1 && p.z + p.s > b.z0 && p.z - p.s < b.z1) || L.walks.some(w => hit(w, b))) continue; o.push({ e, room, h, foot, n, land, v: r.f() + (f.n > 2 && i && i < f.n - 1 ? -0.6 : 0) });
      }
      if (!o.length) continue; const { e, room, h, foot, n, land } = o.sort((a, b) => a.v - b.v)[0]; kit.claim(L, e); kit.glow(L, room, e, 0, 2.4, { i: 0.45, reach: 7, c: [1.0, 0.97, 0.90] });
      if (wet) { const step = (o0, o1, y0, y1, kind) => L.walks.push(Object.assign(e.rect(-1.35, 1.35, o0, o1), { y0, y1, dir: e.d ^ 1, kind, room: room.id, solid: true, t: 0.4, guard: false, stone: true, bed: h })); step(0, land, 0, 0, 'land'); step(land, land + n * 0.3, foot, 0, 'steps'); }
      return put(L, Object.assign({}, q, { kind: 'wall', x: e.wx, z: e.wz, nx: e.nx, nz: e.nz, y: 0 }));
    }
    return null;
  }
  // No wall for it: then the doors stand in the middle of the largest room, back to back with nothing
  function alone(L, rooms, q) {
    const r = new Rng(q.h ^ 5); for (const gap of [1.5, 0.8, 0.3]) for (let t = 0; t < 500; t++) { const R = rooms[Math.floor(t / 500 * rooms.length)], x = r.range(R.x0 * CELL + 2, R.x1 * CELL - 2), z = r.range(R.z0 * CELL + 2, R.z1 * CELL - 2), nx = r.int(2) ? 1 : -1, b = { x0: x - 1.2 - gap, x1: x + 1.2 + gap, z0: z - 1.3 - gap / 2, z1: z + 1.3 + gap / 2 }; if (even(L, R, b) !== 0 || L.solids.some(s => hit(s, b)) || L.pillars.some(p => Math.abs(p.x - x) < 1.6 + gap && Math.abs(p.z - z) < 1.8) || L.walks.some(s => hit(s, b))) continue; L.solids.push({ x0: x - 0.42, x1: x + 0.42, z0: z - 1.25, z1: z + 1.25, y0: -1, y1: 3 }); return put(L, Object.assign({}, q, { kind: 'free', x, z, nx, nz: 0, y: 0, indoors: true })); }
    // nothing but water everywhere: on a block of stone that rises out of it, with steps before the doors
    for (let t = 0; t < 900; t++) { const R = rooms[Math.floor(t / 900 * rooms.length)], x = r.range(R.x0 * CELL + 2.5, R.x1 * CELL - 2.5), z = r.range(R.z0 * CELL + 2.5, R.z1 * CELL - 2.5), nx = r.int(2) ? 1 : -1, n = 9, run = 1.9 + n * 0.3, b = { x0: Math.min(x - nx * 0.5, x + nx * run), x1: Math.max(x - nx * 0.5, x + nx * run), z0: z - 1.4, z1: z + 1.4 }, h = even(L, R, b); if (h === null || h > -0.01 || L.solids.some(s => hit(s, b)) || L.pillars.some(p => p.x + p.s > b.x0 && p.x - p.s < b.x1 && p.z + p.s > b.z0 && p.z - p.s < b.z1) || L.walks.some(s => hit(s, b))) continue;
      const foot = R.theme === Z.SEA ? R.sea - 0.95 : Math.max(h, R.sea - 1.75), k = Math.max(1, Math.round(-foot / 0.165)), step = (a, c, y0, y1, kind) => L.walks.push({ x0: Math.min(x + nx * a, x + nx * c), x1: Math.max(x + nx * a, x + nx * c), z0: z - 1.35, z1: z + 1.35, y0, y1, dir: nx > 0 ? 1 : 0, kind, room: R.id, solid: true, t: 0.4, guard: false, stone: true, bed: h }); step(-0.45, 1.9, 0, 0, 'land'); step(1.9, 1.9 + k * 0.3, foot, 0, 'steps'); L.solids.push({ x0: x - 0.42, x1: x + 0.42, z0: z - 1.25, z1: z + 1.25, y0: -1, y1: 3 }); return put(L, Object.assign({}, q, { kind: 'free', x, z, nx, nz: 0, y: 0, indoors: true })); }
    return null;
  }
  // Called for every block when all else has its place
  function place(L) {
    const lv = BR.getLevel(); if (lv === 2) { const K = L.metro, st = K && K.st; if (!st || L.s) return; for (const q of B.ring().gates) if (q.lv === 2 && q.st === st.i && q.bz === L.bz) { const z = (q.end ? 48 * CELL - M.PIER : M.PIER) - K.z0 * CELL; put(L, { to: TO, acc: q.i, kind: 'service', x: M.MID + q.side * M.SERVE, z, nx: 0, nz: q.end ? -1 : 1, y: 0 }); } return; }
    for (const q of due(L)) { if (L.gates && L.gates.some(g => g.to === TO)) return; const kind = kindAt(L); if (kind === 'street' || kind === 'meadow') return; const fit = L.rooms.filter(r => !r.well && !r.saturn && r.kind !== 'tunnel' && r.k === 0 && (lv ? r.area > 12 : r.theme === Z[kind.toUpperCase()])), rooms = (fit.length ? fit : L.rooms.filter(r => !r.well && !r.saturn && r.kind !== 'tunnel')).sort((a, b) => b.area - a.area); if (!rooms.length) return; wall(L, rooms.slice(0, 2), q) || wall(L, rooms, q) || alone(L, rooms, q); }
  }
  // In the grass: what gates.js asks for when it looks for room among the trees
  const lawn = L => due(L).map(q => ({ to: q.to, acc: q.acc, any: q.any }));

  // The same between the houses. gap(x, z): how much grass there is round a point, y(x, z): how high it lies
  function green(L, D, gap, y) {
    for (const q of due(L)) { const r = new Rng(q.h ^ 3); let best = null, top = 2.0; for (let t = 0; t < 500; t++) { const x = r.range(6, SIDE - 6), z = r.range(6, SIDE - 6), g = Math.min(3.6, gap(x, z)) + (Math.abs(x - SIDE / 2) + Math.abs(z - SIDE / 2)) * -0.004; if (g > top) { top = g; best = [x, z]; } } if (!best) continue;
      const [cx, cz] = best, free = (a, b) => { let d = 1; while (d < 12 && gap(cx + a * d, cz + b * d) > 0.3) d++; return d; }, [nx, nz] = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(v => [v, free(...v)]).sort((a, b) => a[1] - b[1])[0][0], h = clamp(y(cx, cz), 0.05, 0.6), x = cx - nx * 1.5, z = cz - nz * 1.5; D.flat.push([cx, cz, 2.5, h]); const g = put(L, { to: q.to, acc: q.acc, any: q.any, kind: 'free', x, z, nx, nz, y: h }), b = nx ? [0.42, 1.25] : [1.25, 0.42]; L.solids.push({ x0: x - b[0], x1: x + b[0], z0: z - b[1], z1: z + b[1], y0: -2, y1: h + 3 }); rails(L, g); }
  }

  // ---- where one comes out ---------------------------------------------------------------------
  const facing = (nx, nz) => Math.atan2(-nx, -nz);
  // The gate outside that belongs to a gate in the terminal, in the block it says; asked for in its own level
  const outer = q => BR.inLevel(q.lv, () => (BR.blockAt(q.bx, q.bz, q.s).gates || []).find(g => g.to === TO && g.acc === q.i) || null);
  function outside(i) { const q = B.ring().gates[i], g = outer(q); if (!g) return null; const k = g.kind === 'free' ? 1.6 : 1.25; return { x: q.bx * SIDE + g.x + g.nx * k, z: q.bz * SIDE + g.z + g.nz * k, s: q.s, yaw: facing(g.nx, g.nz) }; }
  // In the terminal, z: near which point of the road; the place of a gate in metres, and which way one looks who comes out of it
  function inner(g, z = 0) { const R = B.ring(), a = g.any ? B.anywhere(g.any) : null, t = R.list[a ? a.t : R.gates[g.acc].t], p = a ? B.sideAt(a.side) : B.gateAt(R.gates[g.acc]); return { x: p.x, z: B.start(t, z) + p.z, s: 1, nx: p.nx, nz: p.nz }; }
  function entry(g) { const p = inner(g); return { x: p.x + p.nx * 1.25, z: p.z + p.nz * 1.25, s: 1, yaw: facing(p.nx, p.nz) }; }

  // ---- polygons --------------------------------------------------------------------------------
  // A bus from the front, r high to either side of its middle
  function busicon(g, f, u, y, r, o, c, back, k = 0) { const m = k ? 3 : 0, R = (a, b, p, q, d, t) => { g.mat(T.PAINT, t, k, m); S.rect(g, f, u + a * r, y + p * r, u + b * r, y + q * r, o + d); }; R(-0.78, 0.78, -0.72, 0.92, 0, c); R(-0.64, 0.64, 0.02, 0.62, 0.0015, back); R(-0.46, 0.46, 0.72, 0.83, 0.0015, back); for (const e of [-1, 1]) { R(e * 0.66 - 0.16, e * 0.66 + 0.06, -0.98, -0.72, 0, c); g.mat(T.PAINT, back, k, m); g.disc(f.p(u + e * 0.48 * r, y - 0.36 * r, o + 0.0015), f.n, 0.13 * r, 10); } }
  // Two leaves of grey steel in a frame, a sign over them. The leaves are those of the metro and hang on hinges of their own (passage.js)
  function doors(g, m, f, band, ink, rows, toys, service, glow) {
    g.mat(T.PAINT, FRAME); for (const k of [-1, 1]) S.bar(g, f, k * 0.98 - 0.07, k * 0.98 + 0.07, 0, 2.34, 0, 0.12); S.bar(g, f, -1.05, 1.05, 2.24, 2.36, 0, 0.12); if (toys) for (const k of [-1, 1]) { const p = f.p(k * 0.91, 0, 0.05); toys.push({ kind: 'leaf', x: p[0], y: p[1], z: p[2], turn: Math.atan2(f.nx, f.nz), k, service: !!service }); }
    const w = service ? 1.0 : 1.55; if (glow) B.lit(g, f, -w, w, 2.47, 2.97, 0.087, band, 1.25); else { g.mat(T.PAINT, band); S.bar(g, f, -w, w, 2.47, 2.97, 0, 0.09); } g.mat(T.PAINT, [0.07, 0.07, 0.075]); S.bar(g, f, -w, w, 2.40, 2.44, 0, 0.095); busicon(g, f, -w + 0.26, 2.72, 0.17, 0.094, ink, band, glow ? 1.25 : 0); const I = over(band, ink); write(m, f, rows[0], -w + 0.55, rows[1] ? 2.72 : 2.655, rows[1] ? 0.155 : 0.17, 0.099, I, -1, 2 * w - 0.7); if (rows[1]) write(m, f, rows[1], -w + 0.55, 2.565, 0.085, 0.099, I, -1, 2 * w - 0.7);
  }
  // What hangs in the terminal: a gate, or without one the door for the staff
  function face(o, f, q) { if (!q) { doors(o.g, o.m, f, [0.40, 0.41, 0.41], WHITE, ['Serviço'], o.toys, true, true); return; } const c = B.TINT[q.kind], dark = 0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2] > 0.42 ? [0.05, 0.05, 0.06] : WHITE; doors(o.g, o.m, f, c, dark, [B.KINDS[q.kind], `Portão ${q.n}`], o.toys, false, true); }
  const label = q => { const R = B.ring(); return q.any ? null : ['Terminal ' + R.list[R.gates[q.acc].t].name, 'Ônibus']; };
  function build(g, m, V, ox, oz, toys) {
    const L = V.block, half = SIDE / 2, zone = g.zone; for (const q of L.gates) {
      if (q.to !== TO || q.kind === 'service' || q.x < ox || q.z < oz || q.x >= ox + half || q.z >= oz + half) continue; const f = S.frame(q.x - ox, q.z - oz, q.nx, q.nz), y = q.y, up = e => ({ p: (u, h, o) => e.p(u, h + y, o), v: e.v, n: e.n, nx: e.nx, nz: e.nz, ux: e.ux, uz: e.uz, x: e.x, z: e.z }), theme = () => V.rooms[V.cell[clamp(Math.floor((f.x + q.nx * 0.4) / CELL), 0, 7) + clamp(Math.floor((f.z + q.nz * 0.4) / CELL), 0, 7) * 8]].theme, name = label(q) || ['Ônibus'], band = q.any ? [0.40, 0.41, 0.41] : B.ORANGE; g.tall = 0; g.span = [-9, 30];
      if (q.kind === 'wall') { g.zone = m.zone = theme(); doors(g, m, f, band, WHITE, name, toys, !!q.any, true); continue; }
      g.zone = m.zone = q.indoors ? theme() : Z.MEADOW; const e = 0.40; g.mat(T.STONE, [0.60, 0.60, 0.585]); g.box(f.x, y - 0.4, f.z, q.nx ? 2 * e : 2.44, 3.42, q.nx ? 2.44 : 2 * e); const F = up(S.frame(f.x + f.nx * e, f.z + f.nz * e, f.nx, f.nz)); doors(g, m, F, band, WHITE, name, toys, !!q.any, q.indoors); if (!q.indoors) shelter(g, m, F, q);
    } g.zone = zone; m.zone = 0;
  }
  // Out of doors: a round roof of cloudy sheet on ribs of steel, rails on both sides, and the black pillar with the bus on it
  const DEEP = 3.0, HALF_ = 1.42;
  function shelter(g, m, f, q) {
    const H = 2.55, R = 1.62, a0 = Math.asin(HALF_ / R), arc = i => { const a = lerp(-a0, a0, i / 10); return [Math.sin(a) * R, H + 0.62 - R + Math.cos(a) * R, Math.sin(a), Math.cos(a)]; }; for (let i = 0; i < 10; i++) { const p = arc(i), n = arc(i + 1); for (const s of [1, -1]) { g.mat(T.PLUSH, s > 0 ? [0.80, 0.82, 0.82] : [0.66, 0.69, 0.70], 0, 4); const o = s > 0 ? 0.012 : 0; g.quad(f.p(p[0], p[1] + o, 0.10), f.p(n[0], n[1] + o, 0.10), f.p(n[0], n[1] + o, DEEP), f.p(p[0], p[1] + o, DEEP), [f.v(p[2] * s, p[3] * s, 0), f.v(n[2] * s, n[3] * s, 0), f.v(n[2] * s, n[3] * s, 0), f.v(p[2] * s, p[3] * s, 0)], UV); } }
    g.mat(T.PAINT, [0.20, 0.215, 0.225]); for (const o of [0.14, 1.05, 2.0, DEEP - 0.03]) { g.tube(Array.from({ length: 11 }, (_, i) => { const p = arc(i); return f.p(p[0], p[1] - 0.03, o); }), 0.030, 6); for (const k of [-1, 1]) g.tube([f.p(k * HALF_, -0.3, o), f.p(k * HALF_, arc(0)[1], o)], 0.034, 7); } for (const k of [-1, 1]) for (const h of [0.35, 0.62, 0.90]) g.tube([f.p(k * HALF_, h, 0.14), f.p(k * HALF_, h, DEEP - 0.03)], h > 0.8 ? 0.024 : 0.014, 6); g.mat(T.STONE, [0.55, 0.55, 0.535]); S.bar(g, f, -HALF_ - 0.12, HALF_ + 0.12, -0.5, 0.012, 0, DEEP + 0.12, 'b');
    if (q.any) return; const w = 0.30, d = 0.12, top = 4.2, c = -2.15, INK = [0.030, 0.026, 0.024], b = S.frame(f.x, f.z, -f.nx, -f.nz), y0 = f.p(0, 0, 0)[1], back = { p: (u, y, o) => { const p = b.p(u, y + y0, o); return p; }, v: b.v, n: b.n, nx: b.nx, nz: b.nz, ux: b.ux, uz: b.uz, x: b.x, z: b.z };
    for (const [e, k] of [[f, 1], [back, -1]]) { const u = c * k, O = k > 0 ? 1.0 : -1.0; g.mat(T.PAINT, INK); S.bar(g, e, u - w, u + w, -0.3, top, O - d, O + d); busicon(g, e, u, top - 0.40, 0.20, O + d + 0.004, WHITE, INK); g.mat(T.PAINT, B.ORANGE); S.rect(g, e, u - 0.20, top - 0.86, u + 0.20, top - 0.70, O + d + 0.004); const F = { p: (v, y, o) => e.p(u - y, 0.75 + v, o + O), v: (v, y, o) => e.v(-y, v, o), n: e.n, up: e.v(-1, 0, 0) }; write(m, F, label(q)[0], 0, -0.09, 0.24, d + 0.006, over(INK, WHITE), -1, 2.3); }
  }
  // What one bumps into before such a door on a lawn: the rails, and the pillar. f: frame of the door
  function rails(L, q) { const f = S.frame(q.x + q.nx * 0.40, q.z + q.nz * 0.40, q.nx, q.nz), box = (u0, u1, o0, o1, h) => { const a = f.p(u0, 0, o0), b = f.p(u1, 0, o1); L.solids.push({ x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), z0: Math.min(a[2], b[2]), z1: Math.max(a[2], b[2]), y0: -2, y1: q.y + h, rail: h < 2 }); }; for (const k of [-1, 1]) box(Math.min(k * 1.38, k * 1.46), Math.max(k * 1.38, k * 1.46), 0.05, DEEP, 1.0); if (!q.any) box(-2.45, -1.85, 0.88, 1.12, 4.2); }
  // Is this door for the staff, at one end of a platform of the metro, one that leads here?
  const taken = (st, end, side) => B.ring().gates.find(q => q.lv === 2 && q.st === st && !!q.end === !!end && q.side === side) || null;
  BR.portals = { TO, place, lawn, green, build, face, outer, outside, inner, entry, rails, taken, doors, label, busicon };
}, true);
