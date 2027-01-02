/* What stands in the rooms: lamps, columns, stone steps, drawings, windows, toys, the walkways of the sea and the
   playground. Works on one storey of a block at a time and only decides what goes where; build.js gives it a shape.
   Everything is in metres from the block's corner, heights from the storey's floor. */
'use strict';
BR.module(function (BR) {
  const { CELL, SUB, RISE, SLAB, VOID, HIGH, HALF, START, E, PASS, GAP, Z, PLACES, Rng, hash, hash01, noise, clamp, lerp, smooth, mod } = BR;
  const N = BR.BLOCK, NS = N * SUB, M1 = N + 1, SIDE = BR.SIDE, C = BR.N;
  const each = BR.eachCell;

  // The sheet of drawings: x, y, width, height in pixels of a 2048 square, then the size on the wall in metres
  BR.INK = {
    smile: [0, 0, 512, 512, 1.35, 1.35], tired: [512, 0, 512, 256, 1.05, 0.52], they: [1024, 0, 512, 256, 1.25, 0.62], stay: [1536, 0, 512, 256, 1.6, 0.8],
    ever: [512, 256, 512, 256, 1.3, 0.65], wakeA: [1024, 256, 512, 256, 1.35, 0.67], wakeB: [1536, 256, 512, 256, 1.35, 0.67],
    girl: [0, 512, 256, 512, 0.62, 1.24], eyeA: [256, 512, 256, 192, 0.52, 0.39], eyeB: [512, 512, 256, 192, 0.46, 0.34], eyeC: [256, 704, 256, 192, 0.4, 0.3], eyeD: [512, 704, 256, 192, 0.3, 0.22],
    noteA: [768, 512, 512, 256, 1.0, 0.5], noteB: [1280, 512, 512, 256, 1.0, 0.5], tally: [1792, 512, 256, 256, 0.62, 0.62],
    big: [768, 768, 512, 384, 1.95, 1.46], wink: [1280, 768, 384, 288, 1.9, 1.42], open: [1664, 768, 384, 288, 2.3, 1.72],
    scrawl: [0, 1024, 512, 512, 1.6, 1.6], blob: [512, 1024, 256, 256, 1, 1], patch: [768, 1152, 256, 256, 1, 1], arch: [1024, 1152, 256, 256, 1, 1], drip: [1280, 1056, 384, 512, 1.4, 1.9], smudge: [1664, 1056, 384, 384, 2, 2],
    saturn: [0, 1600, 512, 320, 1.25, 0.78], inlayGlobe: [512, 1600, 500, 320, 2.0, 1.28], inlayRing: [1024, 1600, 500, 320, 2.0, 1.28], motif: [1536, 1600, 128, 80, 0.15, 0.094],
    asmBoot: [1664, 1440, 384, 240, 1.05, 0.656], asmPaint: [1664, 1680, 384, 240, 1.05, 0.656], asmScan: [512, 1408, 384, 192, 1.05, 0.525], asmRoom: [896, 1408, 384, 192, 1.05, 0.525],
    asmHalt: [0, 1920, 512, 128, 1.4, 0.35], asmPrint: [512, 1920, 512, 128, 1.4, 0.35], asmKey: [1024, 1920, 512, 128, 1.4, 0.35], asmTime: [1536, 1920, 512, 128, 1.4, 0.35], asmWake: [256, 896, 512, 128, 1.4, 0.35],
    shops: [512, 1280, 256, 64, 1.24, 0.31], limit: [512, 1344, 256, 64, 2.0, 0.5], arrow: [1536, 1696, 128, 224, 0.85, 1.9], parked: [0, 1536, 512, 64, 2.3, 0.29],
    // The public offices have a sheet of their own, right below the first: from 2048 down. First the letters (BR.LETTER in bureau.js), then what hangs on the walls: here also the colour of the paper and of the ink, and its gain
contempt: [0, 2680, 336, 420, 0.56, 0.70, [0.92, 0.91, 0.87], [0.62, 0.05, 0.04, 0]], first: [341, 2680, 336, 420, 0.56, 0.70, [0.06, 0.20, 0.62], [1.27, 0.55, 0.17, 7.0]], smile_: [682, 2680, 336, 420, 0.56, 0.70, [0.98, 0.74, 0.08], [0.06, 0.06, 0.05, 0]], copies: [1023, 2680, 336, 420, 0.42, 0.525], hours: [1364, 2680, 336, 420, 0.50, 0.625, [0.93, 0.92, 0.88], [0.05, 0.14, 0.45, 0]], forms: [1705, 2680, 336, 420, 0.50, 0.625], silence: [0, 3100, 336, 420, 0.50, 0.625, [0.90, 0.92, 0.90], [0.03, 0.30, 0.16, 0]], queue: [341, 3100, 336, 420, 0.50, 0.625],   // in Portuguese
    contemptRu: [682, 3100, 336, 420, 0.56, 0.70, [0.92, 0.91, 0.87], [0.62, 0.05, 0.04, 0]], firstRu: [1023, 3100, 336, 420, 0.56, 0.70, [0.06, 0.20, 0.62], [1.27, 0.55, 0.17, 7.0]], smile_Ru: [1364, 3100, 336, 420, 0.56, 0.70, [0.98, 0.74, 0.08], [0.06, 0.06, 0.05, 0]], copiesRu: [1705, 3100, 336, 420, 0.42, 0.525], hoursRu: [0, 3520, 336, 420, 0.50, 0.625, [0.93, 0.92, 0.88], [0.05, 0.14, 0.45, 0]], formsRu: [341, 3520, 336, 420, 0.50, 0.625], silenceRu: [682, 3520, 336, 420, 0.50, 0.625, [0.90, 0.92, 0.90], [0.03, 0.30, 0.16, 0]], queueRu: [1023, 3520, 336, 420, 0.50, 0.625],   // and the same in Russian
    sheetA: [0, 3944, 104, 146, 0.17, 0.24], sheetB: [112, 3944, 104, 146, 0.17, 0.24], sheetC: [224, 3944, 104, 146, 0.17, 0.24],
  };

  // ---- walls seen from inside ------------------------------------------------------------------
  // Directions: 0 west, 1 east, 2 north, 3 south
  const DX = [-1, 1, 0, 0], DZ = [0, 0, -1, 1], NX = [1, -1, 0, 0], NZ = [0, 0, 1, -1];
  const edge = (L, x, z, d) => (d === 0 ? L.ex[x + z * M1] : d === 1 ? L.ex[x + 1 + z * M1] : d === 2 ? L.ez[x + z * N] : L.ez[x + (z + 1) * N]);
  function across(L, x, z, d) {
    let a = x + DX[d], b = z + DZ[d], B = L; if (a < 0 || b < 0 || a >= N || b >= N) { B = L.near(d); a = mod(a, N); b = mod(b, N); }
    return { B, x: a, z: b, r: B.rooms[B.cell[a + b * N]], cv: B.cv[a + b * N] };
  }
  BR.edgeOf = edge; BR.acrossOf = across;
  // Floor right behind the wall on side d of a cell, or null where there is none
  const level = (B, x, z, d) => { const h = B.h[x * SUB + (d === 0 ? 0 : d === 1 ? 3 : 1) + (z * SUB + (d === 2 ? 0 : d === 3 ? 3 : 1)) * NS]; return h === VOID ? null : h; };
  // The face of n cells of wall: its middle (wx, wz), the way it looks (nx, nz) and the way you read along it (ux, uz)
  function face(d, x, z, n) {
    const f = { d, x, z, n, nx: NX[d], nz: NZ[d], ux: NZ[d], uz: -NX[d], len: n * CELL - 2 * HALF, wx: d === 0 ? x * CELL + HALF : d === 1 ? (x + 1) * CELL - HALF : (x + n / 2) * CELL, wz: d === 2 ? z * CELL + HALF : d === 3 ? (z + 1) * CELL - HALF : (z + n / 2) * CELL };
    f.at = (u, o) => [f.wx + f.ux * u + f.nx * (o || 0), f.wz + f.uz * u + f.nz * (o || 0)];
    f.rect = (u0, u1, o0, o1) => { const a = f.at(u0, o0), b = f.at(u1, o1); return { x0: Math.min(a[0], b[0]), z0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), z1: Math.max(a[1], b[1]) }; };
    return f;
  }
  // Stretches of unbroken wall in a room
  function runs(L, r, high) {
    const out = [];
    for (let d = 0; d < 4; d++) {
      const v = d < 2, p0 = v ? r.x0 : r.z0, p1 = v ? r.x1 : r.z1, q0 = v ? r.z0 : r.x0, q1 = v ? r.z1 : r.x1;
      for (let p = p0; p < p1; p++) {
        let q = q0, n = 0;
        for (; q <= q1; q++) {
          const x = v ? p : q, z = v ? q : p, i = x + z * N;
          if (q < q1 && L.cell[i] === r.id && (high || !L.cv[i]) && edge(L, x, z, d) === E.WALL) { n++; continue; }
          if (n) { out.push(face(d, v ? p : q - n, v ? q - n : p, n)); n = 0; }
        }
      }
    }
    return out;
  }
  const cellsOf = f => Array.from({ length: f.n }, (_, i) => (f.d < 2 ? [f.x, f.z + i] : [f.x + i, f.z]));
  const wallKey = (x, z, d) => x + z * N + d * N * N;
  const claim = (L, f) => { for (const [x, z] of cellsOf(f)) L.busy.add(wallKey(x, z, f.d)); };
  const free = (L, f) => cellsOf(f).every(([x, z]) => !L.busy.has(wallKey(x, z, f.d)));
  const singles = (L, r, high) => runs(L, r, high).flatMap(f => cellsOf(f).map(([x, z]) => face(f.d, x, z, 1)));

  const ink = (L, id, f, u, y, k, o, look) => { const q = BR.INK[id], [x, z] = f.at(u, 0.004 + (o || 0)); L.inks.push(Object.assign({ id, x, z, y, nx: f.nx, nz: f.nz, w: q[4] * (k || 1), h: q[5] * (k || 1) }, look)); };
  const solid = (L, o) => L.solids.push(Object.assign({ y0: -99, y1: 99 }, o));
  const HEAD = 1.5;                                        // size of the marble head in the sea (1: its skull is 5.5 m long)
  const round = (L, x, z, r, y0, y1) => solid(L, { x0: x - r, z0: z - r, x1: x + r, z1: z + r, round: true, y0, y1 });

  // Vaults over a wide room stand side by side: lines between them, in cells, across the room's long axis
  function baysOf(r) { const a = r.ax ? r.x0 : r.z0, w = r.ax ? r.w : r.d, k = Math.max(1, Math.round(w / 3.4)), out = [a]; for (let i = 1; i < k; i++) out.push(a + Math.round(w * i / k)); out.push(a + w); return out; }

  // ---- lamps -----------------------------------------------------------------------------------
  function lamps(L, rng, r) {
    if (r.decks) return BR.garage.lamps(L, rng, r); if (r.theme === Z.BUREAU) { if (r.light !== 'black') BR.bureau.lamps(L, rng, r); return; } const P = PLACES[r.theme], lofty = r.n > 1 && r.last; if (r.light === 'black') return;
    const add = o => L.lamps.push(Object.assign({ room: r.id, on: 1, flick: 0, buzz: 0, hw: 0.6, hd: 0.6, c: P.light, i: 1, reach: lofty ? 14 : 9, lofty, kind: 'panel' }, o));
    const hum = k => (rng.chance(0.5) ? r.hum * rng.range(0.6, 1.3) * (k || 1) : 0);   // many lamps make no sound at all
    const ceilings = fn => each(L, r, (x, z) => { const h = L.cel[x + z * N]; if (h !== HIGH) fn(x, z, h, (x + 0.5) * CELL, (z + 0.5) * CELL); });
    if (r.theme === Z.YELLOW) {
      const k = r.light === 'dark' ? 0.05 : r.light === 'dim' ? 0.3 : r.dawn ? 0.5 : lofty ? 0.92 : r.big ? 0.8 : 0.68, ph = Math.floor(r.rnd * 16), w = r.ax ? r.w : r.d;
      ceilings((x, z, h, X, Q) => {
        const cx = x % C, cz = z % C, inner = r.n === 1 && cx > 1 && cx < 6 && cz > 1 && cz < 6;        // flickering light must not reach a neighbouring chunk
        const lane = r.kind === 'nave' && r.light !== 'dark' && (w > 5 ? (r.ax ? x - r.x0 : z - r.z0) % 3 === 1 : (r.ax ? x - r.x0 : z - r.z0) === w >> 1);
        const lone = r.light === 'dark' && (x + (ph & 3)) % 4 === 1 && (z + (ph >> 2)) % 4 === 1;     // islands of light, so nobody is lost in pitch black
        const on = lane || lone || rng.chance(k), fl = on && inner && !lane && (r.light === 'flicker' ? rng.chance(0.6) : rng.chance(0.03));
        if (on) add({ x: X, z: Q, y: h, flick: fl ? 1 : 0, i: lofty ? 1.15 : 1.02, buzz: fl ? Math.max(0.7, r.hum) : hum() });
        else if (r.light === 'dark' && rng.chance(0.4)) add({ x: X, z: Q, y: h, on: 0 });
        else if (rng.chance(0.15)) L.trims.push({ kind: 'vent', x: X + (rng.int(3) - 1) * 1.2, z: Q + (rng.int(3) - 1) * 1.2, y: h, room: r.id });
      });
    } else if (r.theme === Z.FLOOD) {
      ceilings((x, z, h, X, Q) => {
        if (r.last && r.area > 24 && !lofty && rng.chance(0.05)) { const a = rng.chance(0.5); L.lids.set(x + z * N, { w: a ? 1.35 : 0.75, d: a ? 0.75 : 1.35, h: 0.75 }); return; }
        if (rng.chance(r.light === 'dim' ? 0.35 : 0.985)) add({ x: X, z: Q, y: h, i: lofty ? 1.25 : 1.12, buzz: hum(0.8) });
      });
    } else if (r.theme === Z.SEA) { if (r.last) ceilings((x, z, h, X, Q) => add({ x: X, z: Q, y: h, i: 1.0, reach: 15, buzz: 0 })); else ceilings((x, z, h, X, Q) => add({ x: X, z: Q, y: h })); }
    else if (r.theme === Z.CAVE) {
      if (r.sky && r.last) {                               // daylight falls through the opening
        const s = r.sky; for (let v = s.v0 + 1.8; v < s.v1; v += 3.6) { for (let n = 0; n < s.cs.length; n++) { const u = BR.skyLine(s, n, v), w = BR.skyWidth(s, v), X = s.ax ? u : v, Q = s.ax ? v : u; add({ kind: 'sky', x: X, z: Q, y: r.ceil + 0.9, hw: s.ax ? w * 0.7 : 1.2, hd: s.ax ? 1.2 : w * 0.7, i: 0.5 + w * 0.62, reach: lofty ? 17 : 11, c: [0.94, 1.0, 1.04] }); } }
      }
      ceilings((x, z, h, X, Q) => { if ((!r.last || !r.sky) && (r.area < 3 || (x + z) % 2 === 0)) add({ kind: 'spot', x: X, z: Q, y: h, hw: 0.16, hd: 0.16, i: 0.5, c: [0.80, 0.95, 1.0], buzz: hum(0.5) }); });
    } else if (r.theme === Z.MINT) ceilings((x, z, h, X, Q) => { if (rng.chance(r.light === 'dim' ? 0.4 : 0.95)) { const gold = rng.chance(0.3); add({ kind: 'spot', x: X, z: Q, y: h, hw: 0.17, hd: 0.17, i: gold ? 0.62 : 0.55, gold, wide: true, c: gold ? [1.0, 0.76, 0.42] : P.light, buzz: hum(0.5) }); } });
    else if (r.theme === Z.VIOLET) ceilings((x, z, h, X, Q) => { const c = r.ax ? x : z, b = r.bays.findIndex(v => v > c), m = (r.bays[b - 1] + r.bays[b]) / 2 - 0.5; if ((r.ax ? z : x) % 2 === 0 && Math.abs(c - m) < 0.6 && (r.last || (x + z) % 2)) add({ kind: rng.chance(0.10 * BR.saturnPull(L.bx, L.bz, L.s)) ? 'saturn' : 'pendant', x: X, z: Q, y: h, hw: 0.22, hd: 0.22, i: 0.42, reach: lofty ? 13 : 8, c: [1.0, 0.94, 1.0], buzz: hum(0.6) }); });
    else if (r.theme === Z.NIGHT) ceilings((x, z, h, X, Q) => { if ((r.ax ? z : x) % 2 === 0 || r.area < 3) add({ kind: 'dome', x: X, z: Q, y: h, hw: 0.3, hd: 0.3, i: 0.34, reach: lofty ? 12 : 8, c: [0.92, 0.95, 0.86], buzz: hum(0.6) }); });
    else if (r.theme === Z.WHITE) ceilings((x, z, h, X, Q) => add({ kind: 'none', x: X, z: Q, y: h, hw: 0.8, hd: 0.8, i: r.light === 'dim' ? 0.16 : 0.36, c: [0.94, 0.98, 1.0] }));
  }
  // Light without a fitting of its own, in front of windows and lit doors
  const glow = (L, r, f, u, y, o) => { const [x, z] = f.at(u, 0.45); L.lamps.push(Object.assign({ room: r.id, on: 1, flick: 0, buzz: 0, hw: 0.5, hd: 0.5, kind: 'none', x, z, y, i: 0.6, reach: 8, c: [1, 1, 1], lofty: false }, o)); };

  // ---- columns ---------------------------------------------------------------------------------
  // On every second line of the maze, counted from the block's corner, so they line up from room to room, from storey to
  // storey, and across the borders of the great halls
  function columns(L, r, kind) {
    const { every, s, ex = every, ez = every } = r.cols, fl = r.steps ? BR.flightBox(r).all : null, out = [];
    const own = (x, z) => x >= 0 && z >= 0 && x < N && z < N && L.cell[x + z * N] === r.id;
    for (let z = r.z0; z < r.z1; z += 1) for (let x = r.x0; x < r.x1; x += 1) {
      if (x % ex || z % ez || !own(x, z)) continue;
      const w = x === 0 ? L.ex[z * M1] === E.OPEN && r.vast : own(x - 1, z), n = z === 0 ? L.ez[x] === E.OPEN && r.vast : own(x, z - 1); if (!w || !n) continue;
      let ok;
      if (x > 0 && z > 0) ok = own(x - 1, z - 1);
      else if (x > 0) ok = L.ez[x - 1] === E.OPEN && own(x - 1, 0); else if (z > 0) ok = L.ex[(z - 1) * M1] === E.OPEN && own(0, z - 1);
      else ok = BR.borderAt(L.bx - 1, L.bz, 1, L.s)[N - 1] === E.OPEN && BR.borderAt(L.bx, L.bz - 1, 0, L.s)[N - 1] === E.OPEN;
      if (!ok) continue;
      const X = x * CELL, Q = z * CELL, m = s + 0.35; if (fl && X + m > fl.x0 * BR.SUBM && X - m < fl.x1 * BR.SUBM && Q + m > fl.z0 * BR.SUBM && Q - m < fl.z1 * BR.SUBM) continue;
      if (r.kind === 'meadow') continue;
      const p = { x: X, z: Q, s, round: !!r.cols.round, room: r.id, kind: kind || 'plain', gx: x, gz: z }; L.pillars.push(p); out.push(p);
    }
    return out;
  }
  // A side of a square column, as if it were a wall
  const pillarFace = (p, d) => { const f = { d, nx: -NX[d], nz: -NZ[d], n: 1, len: 2 * p.s }; f.ux = f.nz; f.uz = -f.nx; f.wx = p.x + f.nx * p.s; f.wz = p.z + f.nz * p.s; f.at = (u, o) => [f.wx + f.ux * u + f.nx * (o || 0), f.wz + f.uz * u + f.nz * (o || 0)]; return f; };

  // ---- stone steps -----------------------------------------------------------------------------
  // Wherever a doorway is higher than the floor behind it, stone steps lead down from it, usually into the water
  function steps(L) {
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const i = x + z * N, r = L.rooms[L.cell[i]]; if (L.cv[i] || r.well) continue;
      for (let d = 0; d < 4; d++) {
        const t = edge(L, x, z, d); if (!PASS[t]) continue;
        const o = across(L, x, z, d); if (o.r === r || (r.vast && o.r.vast && t === E.OPEN)) continue;
        const a = level(L, x, z, d), b = o.r.well ? 0 : level(o.B, o.x, o.z, d ^ 1); if (a === null || b === null || a > b - 0.4) continue;
        const f = face(d, x, z, 1), g = GAP[t], w = (g[1] - g[0]) / 2 + (r.theme === Z.CAVE ? 0.45 : 0.28), sea = r.theme === Z.SEA, land = sea ? 1.0 : 0.12, foot = Math.max(a, r.sea - (sea ? 0.95 : 1.75)), n = Math.max(1, Math.round((b - foot) / 0.165));
        if (r.theme === Z.CAVE && !r.dry && broad(L, r, f, d, x, z, a, b)) continue;
        const put = (o0, o1, y0, y1, dir, kind) => L.walks.push(Object.assign(f.rect(-w, w, o0, o1), { y0, y1, dir, kind, room: r.id, solid: true, t: 0.4, guard: false, stone: true, bed: a }));
        put(-HALF, land, b, b, d ^ 1, 'land'); if (!(sea && L.trunk && L.trunk(x, z))) put(land, land + n * 0.3, foot, b, d ^ 1, 'steps');
      }
    }
  }

  // In the cavern the way out of the water is a broad flight, as wide as the wall beside the door allows. Returns false
  // where there is no room for one
  function broad(L, r, f, d, x, z, a, b) {
    const ux = Math.round(f.ux), uz = Math.round(f.uz), deep = d < 2 ? r.w : r.d; if (deep < 3) return false;
    const wall = k => { const p = x + ux * k, q = z + uz * k; return p >= r.x0 && p < r.x1 && q >= r.z0 && q < r.z1 && L.cell[p + q * N] === r.id && !L.cv[p + q * N] && edge(L, p, q, d) === E.WALL; };
    let lo = wall(-1) ? -4.6 : -1.45, hi = wall(1) ? 4.6 : 1.45; if (hi - lo < 4) return false;
    const n = Math.max(3, Math.round((b - Math.max(a, r.sea - 1.75)) / 0.165)), tread = 0.40, land = 1.35, foot = Math.max(a, r.sea - 1.75), out = land + n * tread, box = () => f.rect(lo, hi, 0, out + 0.5);
    if (Math.min(r.w, r.d) >= 3 && r.area >= 9) for (let q = r.z0 + 1; q < r.z1; q++) for (let p = r.x0 + 1; p < r.x1; p++) if (p % 2 === 0 && q % 2 === 0) {   // keep clear of the columns
      const u = (p * CELL - f.wx) * f.ux + (q * CELL - f.wz) * f.uz, o = (p * CELL - f.wx) * f.nx + (q * CELL - f.wz) * f.nz; if (o < -1 || o > out + 1) continue; if (u > 0 && u - 1.05 < hi) hi = Math.max(1.45, u - 1.05); if (u <= 0 && u + 1.05 > lo) lo = Math.min(-1.45, u + 1.05); if (Math.abs(u) < 2.4) return false;
    }
    if (hi - lo < 4) return false; const s = r.steps ? BR.flightBox(r).all : null, B = box(); if (s && B.x1 > s.x0 * BR.SUBM - 1 && B.x0 < s.x1 * BR.SUBM + 1 && B.z1 > s.z0 * BR.SUBM - 1 && B.z0 < s.z1 * BR.SUBM + 1) return false;
    let low = a; for (let q = Math.floor(B.z0 / BR.SUBM); q <= Math.floor(B.z1 / BR.SUBM); q++) for (let p = Math.floor(B.x0 / BR.SUBM); p <= Math.floor(B.x1 / BR.SUBM); p++) { if (p < 0 || q < 0 || p >= NS || q >= NS || L.cell[(p >> 2) + (q >> 2) * N] !== r.id) return false; const h = L.h[p + q * NS]; if (h !== VOID) low = Math.min(low, h); }
    const put = (o0, o1, y0, y1, kind) => L.walks.push(Object.assign(f.rect(lo, hi, o0, o1), { y0, y1, dir: d ^ 1, kind, room: r.id, solid: true, t: 0.4, guard: false, stone: true, bed: low })), g = GAP[edge(L, x, z, d)], w = (g[1] - g[0]) / 2 + 0.2;
    L.walks.push(Object.assign(f.rect(-w, w, -HALF, 0), { y0: b, y1: b, dir: d ^ 1, kind: 'land', room: r.id, solid: true, t: 0.4, guard: false, stone: true, bed: a }));
    put(0, land, b, b, 'land'); put(land, out, foot, b, 'steps'); return true;
  }

  // A stepped island of stone that rises out of the water under the skylight, from one end or from both
  function island(L, rng, r) {
    const s = r.sky, ax = s.ax, a0 = (ax ? r.z0 : r.x0) * CELL, a1 = (ax ? r.z1 : r.x1) * CELL, top = 1.32, half = 1.9; if (a1 - a0 < 4.5 * CELL || (ax ? r.w : r.d) < 3) return;
    const inside = q => q.x0 >= r.x0 * CELL + 1 && q.x1 <= r.x1 * CELL - 1 && q.z0 >= r.z0 * CELL + 1 && q.z1 <= r.z1 * CELL - 1, meet = (p, q, m) => p.x1 + m > q.x0 && p.x0 - m < q.x1 && p.z1 + m > q.z0 && p.z0 - m < q.z1, rect = (c, u, v) => (ax ? { x0: c - half, x1: c + half, z0: u, z1: v } : { x0: u, x1: v, z0: c - half, z1: c + half });
    const fl = r.steps ? BR.flightBox(r).all : null, F = fl && { x0: fl.x0 * BR.SUBM, x1: fl.x1 * BR.SUBM, z0: fl.z0 * BR.SUBM, z1: fl.z1 * BR.SUBM };
    for (const both of [true, false]) for (const c of s.cs) for (let i = 0; i < 5; i++) {
      const n = 21, run = n * 0.36, plat = 2.6, len = both ? 2 * run + plat : run + plat, u = lerp(a0 + 1.4, a1 - 1.4 - len, [0.5, 0.25, 0.75, 0.05, 0.95][i]), all = rect(c, u, u + len); if (!inside(all) || (F && meet(all, F, 1.2)) || L.walks.some(w => w.room === r.id && meet(all, w, 1.0)) || L.pillars.some(p => p.room === r.id && meet(all, { x0: p.x - p.s, x1: p.x + p.s, z0: p.z - p.s, z1: p.z + p.s }, 0.5))) continue;
      let low = 0, ok = true; for (let q = Math.floor(all.z0 / BR.SUBM); q <= Math.floor(all.z1 / BR.SUBM); q++) for (let p = Math.floor(all.x0 / BR.SUBM); p <= Math.floor(all.x1 / BR.SUBM); p++) { if (L.cell[(p >> 2) + (q >> 2) * N] !== r.id) ok = false; const h = L.h[p + q * NS]; if (h !== VOID) low = Math.min(low, h); }
      for (let q = Math.floor(all.z0 / CELL); q <= Math.floor(all.z1 / CELL); q++) for (let p = Math.floor(all.x0 / CELL); p <= Math.floor(all.x1 / CELL); p++) { if (p * CELL > all.x0 - 0.3 && L.ex[p + q * M1] !== E.OPEN) ok = false; if (q * CELL > all.z0 - 0.3 && L.ez[p + q * N] !== E.OPEN) ok = false; }   // no walls across it
      if (!ok || low > -0.5) continue;
      const foot = Math.max(low, top - n * 0.172), put = (p, q, y0, y1, dir, kind) => L.walks.push(Object.assign(rect(c, p, q), { y0, y1, dir, kind, room: r.id, solid: true, t: 0.4, guard: false, stone: true, bed: low })), k = ax ? 2 : 0;
      put(u, u + run, foot, top, k, 'steps'); put(u + run, u + run + plat, top, top, k, 'land'); if (both) put(u + run + plat, u + len, foot, top, k + 1, 'steps'); r.isle = all; return;
    }
  }

  // ---- drawings --------------------------------------------------------------------------------
  // The writing on the wall: [drawing, along the wall, height, size]
  const MURAL = [['smile', -1.25, 1.42, 1], ['tired', -0.05, 1.86, 1], ['they', 1.08, 1.8, 1.1], ['stay', -0.75, 0.68, 1], ['girl', 0.48, 1.06, 1], ['ever', 1.45, 1.04, 1.1], ['eyeA', 0.62, 2.44, 1.15], ['eyeD', 0.2, 2.56, 1], ['eyeC', 1.12, 2.62, 0.9], ['eyeD', 1.14, 2.32, 0.9], ['eyeD', 0.96, 2.1, 0.8],
    ['eyeB', 1.02, 0.62, 1], ['eyeC', 1.62, 0.5, 1], ['noteA', -0.1, 2.24, 0.9], ['noteB', -2.0, 1.5, 0.75], ['noteB', 0.55, 1.5, 0.62], ['noteA', 0.5, 0.46, 0.9], ['noteA', -1.35, 2.3, 0.7], ['tally', 2.15, 1.75, 1], ['noteB', 2.2, 0.8, 0.8], ['eyeA', -2.3, 0.72, 0.9]];
  // The big figures lose their hold when they are met twice in a minute: they are drawn at most once in a block, and only in some. Where the walk begins there may be two, well apart
  const FIGURES = ['smile', 'they', 'ever', 'girl', 'stay', 'tired'], SMALL = [['tally', 1.5, 1.1], ['eyeB', 1.62, 1.3], ['noteB', 1.5, 1.0], ['eyeC', 1.3, 1.3], ['noteA', 1.35, 1.0]];
  const mayWrite = (L, near, f) => (near ? !L.wrote || (L.wrote.length < 2 && f && L.wrote.every(p => Math.hypot(p[0] - f.x * CELL, p[1] - f.z * CELL) > 22)) : !L.wrote && new Rng(BR.hash(L.bx * 13 + L.s, L.bz, BR.getSeed() + 641)).f() < 0.45);
  const once = (L, what) => { const s = L.once = L.once || new Set(); if (s.has(what)) return { inks: [] }; s.add(what); return L; };   // where to draw something that may come only once in a block
  function mural(L, rng, f, loose) {                       // loose: by another hand, never twice the same
    const half = f.len / 2, wide = half > 2.6;
    if (wide) { const shift = (half - 2.6) * rng.range(-0.8, 0.8); for (const [id, u, y, k] of MURAL) if (rng.chance(loose ? 0.55 : 0.93)) { const q = loose ? rng.range(0.85, 1.3) : 1; ink(loose && L.wrote && FIGURES.includes(id) ? { inks: [] } : L, id, f, clamp(u + shift + (loose ? rng.range(-0.35, 0.35) : 0), -half + 0.7, half - 0.7), loose ? clamp(y + rng.range(-0.15, 0.3), 0.55, 2.6) : y, k * q); } return shift; }
    const set = rng.pick([[['they', 0, 1.75, 1.2], ['noteA', -0.2, 1.15, 1], ['eyeB', 0.9, 2.2, 1]], [['smile', 0, 1.45, 1.15], ['tired', 0.95, 2.0, 0.8]], [['girl', -0.4, 1.35, 1.25], ['stay', 0.55, 0.75, 0.9]], [['eyeA', -0.6, 1.9, 1.2], ['eyeB', 0.3, 1.55, 1.3], ['eyeC', -0.2, 1.2, 1.2], ['eyeD', 0.8, 2.1, 1.3], ['eyeC', 0.95, 1.1, 1.1]], [['tally', -0.7, 1.55, 1.1], ['noteB', 0.35, 1.7, 1.1], ['ever', 0.3, 1.0, 0.9]], [['wakeA', 0, 1.7, 1], ['wakeB', 0.1, 1.15, 0.95]]]);
    for (const [id, u, y, k] of set) ink(L, id, f, clamp(u, -half + 0.6, half - 0.6), y, k); return 0;
  }
  const ball = (L, x, z, c, rad, y) => L.props.push({ kind: 'ball', x, z, y, c, r: rad });

  // ---- one room each ---------------------------------------------------------------------------
  const DRESS = {
    [Z.GARAGE](L, rng, r) { BR.garage.dress(L, rng, r); },
    [Z.BUREAU](L, rng, r) { BR.bureau.dress(L, rng, r); },
    [Z.YELLOW](L, rng, r) {
      if (r.cols) columns(L, r);
      if (r.k > 0 || r.light === 'black') return;
      const near = r.dawn || (Math.abs(L.bx) + Math.abs(L.bz) === 0 && L.s === START), list = runs(L, r).filter(f => free(L, f)), long = list.filter(f => f.n > 1);
      if (rng.chance(near ? 0.7 : r.area > 20 ? 0.2 : 0.09) && list.length && !r.dawn) {
        const f = rng.pick(long.length ? long : list), may = mayWrite(L, near, f), s = mural(may ? L : { inks: [] }, rng, f); claim(L, f);
        if (rng.chance(0.75) && may) { const a = f.at(s - 1.15, 0.55), b = f.at(s - 0.35, 0.5); ball(L, a[0], a[1], 0, 0.2, 0.2); ball(L, b[0], b[1], 1, 0.125, 0.125); }
        if (may) (L.wrote = L.wrote || []).push([f.x * CELL, f.z * CELL]); else { const q = new Rng(BR.hash(f.x + L.bx * 16, f.z + L.bz * 16, BR.getSeed() + 642 + L.s)); if (q.chance(0.45)) { const [id, y, k] = q.pick(SMALL); ink(L, id, f, q.range(-0.5, 0.5) * Math.max(0, f.len - 1.6), y, k); } }
      }
      if (r.n > 1 && r.area > 40) {                                                         // the great halls have been written on from end to end, over the years
        const more = 1 + rng.int(3); for (let i = 0; i < more; i++) { const w = long.filter(f => free(L, f)); if (!w.length) break; const f = rng.pick(w); if (!mayWrite(L, false)) L.wrote = L.wrote || []; mural(L, rng, f, true); L.wrote = L.wrote || []; claim(L, f); }
      }
      for (const f of list) if (free(L, f) && rng.chance(r.n > 1 ? 0.12 : 0.03)) { ink(L, rng.pick(['eyeA', 'eyeB', 'noteA', 'noteB', 'tally', 'they', 'eyeC', 'wakeA', 'tired', 'ever']), f, rng.range(-0.8, 0.8), rng.range(1.0, 2.0), 1); }
      if (r.area > 8 && list.length && rng.chance(near ? 0.5 : 0.045)) {                     // somebody left a bear behind
        const f = rng.pick(list), u = rng.pick([-1, 1]) * (f.len / 2 - 0.75), [x, z] = f.at(u, 0.52); L.props.push({ kind: 'bear', x, z, y: 0, r: Math.atan2(f.nx, f.nz) + (u > 0 ? -0.45 : 0.45), k: 1 }); round(L, x, z, 0.42, 0, 1.2);
      }
      if (rng.chance(r.area > 20 ? 0.18 : 0.05)) { const x = (r.x0 + rng.range(0.4, r.w - 0.4)) * CELL, z = (r.z0 + rng.range(0.4, r.d - 0.4)) * CELL, b = 0.13 + rng.f() * 0.08; if (clearOf(L, r, x, z, 0.5)) ball(L, x, z, rng.chance(0.12 * BR.saturnPull(L.bx, L.bz, L.s)) ? 5 : rng.int(5), b, b); }
    },
    [Z.FLOOD](L, rng, r) {
      const cols = r.cols ? columns(L, r) : []; if (r.k > 0) return;
      for (const p of cols) {
        const q = rng.f(), d = rng.int(4), f = pillarFace(p, d);
        if (q < 0.035) { p.face = d; continue; }                                             // something is trying to get out
        if (q < 0.10) { const to = once(L, 'wake'); [['wakeA', 0.02, 2.0, 1], ['wakeB', -0.12, 1.42, 1], ['wakeA', 0.1, 0.92, 0.95], ['wakeB', -0.1, 0.42, 1.08]].forEach(([id, u, y, k]) => ink(to, id, f, u, y, k)); }
        else if (q < 0.15) { const to = once(L, 'big'); ink(to, 'big', f, 0, 1.55, 0.95); ink(to, 'tally', f, rng.range(-0.3, 0.3), 0.55, 1); } else if (q < 0.18) ink(once(L, 'scrawl'), 'scrawl', f, 0, 1.55, 1);
        else if (q < 0.205) { const to = once(L, 'they'); ink(to, 'eyeA', f, -0.4, 1.9, 1.3); ink(to, 'eyeC', f, 0.35, 1.4, 1.5); ink(to, 'they', f, 0, 0.8, 1); }
        if (rng.chance(0.045)) { const g = pillarFace(p, d ^ 1), [x, z] = g.at(rng.range(-0.4, 0.4), 0.02); L.trims.push({ kind: 'exit', x, z, y: 1.95, nx: g.nx, nz: g.nz, room: r.id }); }
      }
      if (r.light !== 'black') each(L, r, (x, z) => { if (rng.chance(0.06)) afloat(L, rng, r, x, z); });
    },
    [Z.SEA](L, rng, r) { if (r.k === 0) sea(L, rng, r); },
    [Z.CAVE](L, rng, r) {
      if (Math.min(r.w, r.d) >= 3 && r.area >= 9) { r.cols = { every: 2, s: 0.8, round: true }; columns(L, r, 'mushroom'); }
      if (r.k === 0 && !r.dry && r.sky) island(L, rng, r);
      if (r.k === 0 && !r.dry && rng.chance(0.25)) each(L, r, (x, z) => { if (rng.chance(0.02)) afloat(L, rng, r, x, z); });
    },
    [Z.MINT](L, rng, r) {
      if (r.cols) columns(L, r, 'mosaic');
      { const own = new Rng(hash(L.bx * 31 + r.id, L.bz, BR.getSeed() + 4520 + L.s)); if (r.last) each(L, r, (x, z) => { if ((x * 2 + z) % 5 === 0 && own.chance(0.6)) { const X = (x + 1) * CELL - 0.55, Q = (z + 0.5) * CELL; if (L.pillars.every(p => Math.hypot(p.x - X, p.z - Q) > 1)) L.trims.push({ kind: 'alarm', x: X, z: Q, y: r.ceil, nx: 0, nz: 1, room: r.id }); } }); }
      if (r.k > 0) return;
      if (r.light !== 'black') {                           // one side is a wall of luminous glass
        const list = runs(L, r), best = [0, 1, 2, 3].map(d => [d, list.filter(f => f.d === d).reduce((n, f) => n + f.n, 0)]).sort((a, b) => b[1] - a[1])[0];
        if (best[1]) for (const f of singles(L, r)) if (f.d === best[0] && !L.busy.has(wallKey(f.x, f.z, f.d))) { const [x, z] = f.at(0); L.trims.push({ kind: 'glass', x, z, nx: f.nx, nz: f.nz, room: r.id }); claim(L, f); glow(L, r, f, 0, 1.9, { c: [1.0, 0.93, 0.91], i: r.light === 'dim' ? 1.1 : 2.6, reach: 17 }); }
      }
      if (r.dry) return;
      for (const f of runs(L, r)) {                        // the walls bulge here and there
        if (!free(L, f) || r.w < 3 || r.d < 3 || !rng.chance(0.4)) continue;
        const rad = Math.min(1.5, f.len / 2 - 0.3), u = (f.len / 2 - rad) * rng.range(-0.8, 0.8), [x, z] = f.at(u, -0.55); L.props.push({ kind: 'bulge', x, z, r: rad, room: r.id, nx: f.nx, nz: f.nz });
        for (let i = -4; i < 4; i++) { const m = (i + 0.5) * rad / 4, o = Math.sqrt(rad * rad - m * m) - 0.55; if (o > 0.02) solid(L, f.rect(u + i * rad / 4, u + (i + 1) * rad / 4, 0, o)); }
        for (const k of [-0.55, 0.5]) { const a = k + Math.atan2(f.nz, f.nx); L.trims.push({ kind: 'grip', x: x + Math.cos(a) * (rad + 0.05), z: z + Math.sin(a) * (rad + 0.05), y: 1.15, nx: Math.cos(a), nz: Math.sin(a), tilt: k > 0 ? 0.32 : -0.32 }); }
        claim(L, f);
      }
      hoop(L, rng, r);
      each(L, r, (x, z) => { if (rng.chance(0.02)) afloat(L, rng, r, x, z); });
      // In some of the walls that are still bare a glass door to a stairwell; never two within four bays
      const own = new Rng(hash(L.bx * 31 + r.id, L.bz, BR.getSeed() + 4530 + L.s)), put = []; if (r.area > 5 && r.light !== 'black') for (const f of singles(L, r)) {
        if (!own.chance(0.24) || !free(L, f) || put.some(q => q.d === f.d && Math.abs(q.x - f.x) + Math.abs(q.z - f.z) < 5) || L.trims.some(t => t.kind !== 'alarm' && Math.hypot(t.x - f.at(0)[0], t.z - f.at(0)[1]) < 1.7) || L.pillars.some(p => Math.hypot(p.x - f.at(0, 0.9)[0], p.z - f.at(0, 0.9)[1]) < 1.1)) continue;
        const [x, z] = f.at(0); put.push(f); L.trims.push({ kind: 'hatch', x, z, nx: f.nx, nz: f.nz, room: r.id }); claim(L, f); solid(L, Object.assign(f.rect(-0.88, 0.88, 0, 0.24), { y1: 0.10 })); glow(L, r, f, 0, 1.5, { c: [1.0, 0.74, 0.62], i: 0.5, reach: 5 });
      }
    },
    [Z.VIOLET](L, rng, r) {
      if (r.bays.length > 2) {                             // tiled piers under the lines where two vaults meet
        const fl = r.steps ? BR.flightBox(r).all : null; for (let i = 1; i + 1 < r.bays.length; i++) for (let k = (r.ax ? r.z0 : r.x0) + 2; k < (r.ax ? r.z1 : r.x1) - 1; k += 2) {
          const x = r.ax ? r.bays[i] : k, z = r.ax ? k : r.bays[i], X = x * CELL, Q = z * CELL, s = 0.36; if (L.cell[x + z * N] !== r.id || L.cell[x - 1 + (z - 1) * N] !== r.id || (fl && X + s + 0.3 > fl.x0 * BR.SUBM && X - s - 0.3 < fl.x1 * BR.SUBM && Q + s + 0.3 > fl.z0 * BR.SUBM && Q - s - 0.3 < fl.z1 * BR.SUBM)) continue; L.pillars.push({ x: X, z: Q, s, round: false, room: r.id, kind: 'pier' });
        }
      }
      // Under every rib a tiled pier on the side walls, from the string course over the doors up to the vault; and down into the water where nothing hangs there
      const along = f => (r.ax ? f.d < 2 : f.d > 1), pier = (f, y0, y1, w, d, cap) => { const [x, z] = f.at(0); L.trims.push({ kind: 'pier', x, z, nx: f.nx, nz: f.nz, y0, y1, w, d, cap, room: r.id }); };
      for (const f of singles(L, r, true)) if (along(f)) pier(f, r.k ? 0 : 2.275, r.last ? r.ceil - 1.17 : RISE, 0.32, 0.09, r.last);
      if (r.k > 0 && !r.last) return; const own = new Rng(hash(L.bx * 31 + r.id, L.bz, BR.getSeed() + 4500 + L.s)); let told = false; const low0 = r.last ? r.ceil - 1.85 : 2.45, hung = {}, hang = t => { hung[t.sign] = (hung[t.sign] || 0) + 1; if (hung[t.sign] <= ({ rules: 3, dive: 3 }[t.sign] || 1)) L.trims.push(t); };   // one poster and one board to a room, and not a notice beside every door
      const vault = c => { const b = r.bays.findIndex(v => v * CELL > c); if (b < 1) return 0; const p = r.bays[b - 1] * CELL, q = r.bays[b] * CELL, t = (c - (p + q) / 2) / ((q - p) / 2); return r.ceil - 1.05 + 1.05 * Math.sqrt(Math.max(0, 1 - t * t)); };   // must match vault in build.js
      for (const f of singles(L, r, true)) {               // tall round-headed windows, cyan on one side and magenta on the other
        const side = r.ax ? f.d < 2 : f.d > 1, cyan = f.d === 0 || f.d === 2, end = !side && Math.min(r.w, r.d) < 7, mid = r.ax ? f.at(0)[0] : f.at(0)[1], tall = !side && r.k === 0 && (!r.last || Math.min(vault(mid - 1.35), vault(mid + 1.35)) > low0 + 0.40 + 0.72 + 0.10), y0 = low0 + (tall ? 0.40 : 0), c = end ? [0.86, 0.90, 1.0] : cyan ? [0.10, 0.62, 1.0] : [1.0, 0.16, 0.86]; const low = !L.cv[f.x + f.z * N];
        for (const u of [-0.8, 0.8]) { const [x, z] = f.at(u), k = smooth(0.25, 0.75, f.d < 2 ? (z / CELL - r.z0) / r.d : (x / CELL - r.x0) / r.w); L.trims.push({ kind: 'lunette', x, z, y: y0, w: 1.0, h: 0.72, nx: f.nx, nz: f.nz, c: end ? [lerp(0.12, 1.0, k), lerp(0.70, 0.26, k), 1.0] : c, room: r.id }); }
        glow(L, r, f, 0, y0 + 0.3, { c: end ? [0.66, 0.66, 1.0] : cyan ? [0.14, 0.70, 1.25] : [0.98, 0.30, 1.02], i: end ? 0.34 : 0.95, reach: 8.5, lofty: r.n > 1 && r.last });
        if (r.k > 0 || !low || L.busy.has(wallKey(f.x, f.z, f.d))) continue; const thing = (kind, u, y) => { const [x, z] = f.at(u); L.trims.push({ kind, x, z, y, nx: f.nx, nz: f.nz, room: r.id }); };
        if (tall) thing('course', 0, 2.715);
        // a pair of doors, with a poster and a board between them and the windows where there is room
        const q = rng.f() * (end ? 0.62 : 1.25); if (q < 0.45) { for (const u of [-0.72, 0.72]) { const [x, z] = f.at(u); L.trims.push({ kind: 'door', x, z, y: r.bed, nx: f.nx, nz: f.nz, room: r.id }); } if (tall) [[-0.8, 'poster'], [0.8, 'baths']].forEach(([u, sign]) => { const [x, z] = f.at(u); hang({ kind: 'plate', x, z, y: 2.31, nx: f.nx, nz: f.nz, sign, w: 1.05, h: 0.38 }); }); glow(L, r, f, 0, 1.2, { c: [1.0, 0.93, 0.80], i: 0.32, reach: 6 }); L.busy.add(wallKey(f.x, f.z, f.d)); thing('switch', 0, 1.20); }
        else if (side) pier(f, r.bed, 2.225, 0.40, 0.13);
        if (q >= 0.7) { if (!told && own.chance(0.4)) { told = true; thing('clock', side ? 0.86 : 0, 1.72); } else if (own.chance(0.3)) thing('conduit', own.pick([-1.45, 1.45]), 0); }
        const s = f.at(0); if (q < 0.45) hang({ kind: 'plate', x: s[0], z: s[1], y: 1.55, nx: f.nx, nz: f.nz, sign: rng.pick(['rules', 'dive']), w: 0.34, h: 0.42 }); else if (q < 0.7) { const u = rng.range(-0.7, 0.7), p = f.at(side ? (u < 0 ? -0.86 : 0.86) : u); hang({ kind: 'plate', x: p[0], z: p[1], y: 1.85, nx: f.nx, nz: f.nz, sign: rng.pick(['poster', 'baths', 'rules']), w: 1.05, h: 0.4 }); }
      }
      if (r.k === 0 && !r.dry) hoop(L, rng, r);
    },
    [Z.NIGHT](L, rng, r) {
      if (r.cols) columns(L, r); if (r.k > 0) return;
      const list = runs(L, r), best = [0, 1, 2, 3].map(d => [d, list.filter(f => f.d === d).reduce((n, f) => n + f.n, 0)]).sort((a, b) => b[1] - a[1])[0];
      if (best[1] >= 2) for (const f of singles(L, r)) if (f.d === best[0] && !L.busy.has(wallKey(f.x, f.z, f.d))) {   // one side is all windows, with flowers on the sill
        const [x, z] = f.at(0); L.trims.push({ kind: 'bay', x, z, y: 0, nx: f.nx, nz: f.nz, room: r.id, red: rng.chance(0.75), seed: rng.int(1e6) }); claim(L, f); glow(L, r, f, 0, 1.9, { c: [0.62, 0.86, 1.15], i: 0.95, reach: 9 }); for (const u of [-1.8, 1.8]) { const q = f.rect(u - 0.36, u + 0.36, 0, 0.52); solid(L, q); } solid(L, Object.assign(f.rect(-1.44, 1.44, 0, 0.36), { y1: 0.96 }));
      }
      if (best[1] >= 2) for (const f of singles(L, r)) {   // the sun gets in at a slant and lies on the walls next to the windows
        const b = best[0], away = [f.x - r.x0, r.x1 - 1 - f.x, f.z - r.z0, r.z1 - 1 - f.z][b]; if (f.d >> 1 === b >> 1 || away > 1 || L.busy.has(wallKey(f.x, f.z, f.d))) continue; const s = Math.sign(f.ux * NX[b] + f.uz * NZ[b]), [x, z] = f.at(0); L.trims.push({ kind: 'sunlit', x, z, y: 0, nx: f.nx, nz: f.nz, s, room: r.id }); glow(L, r, f, 0, 1.5, { c: [0.70, 0.92, 1.15], i: 0.5, reach: 5 }); L.busy.add(wallKey(f.x, f.z, f.d)); break;
      }
      const end = singles(L, r).filter(f => f.d >> 1 !== best[0] >> 1 && !L.busy.has(wallKey(f.x, f.z, f.d)));
      if (end.length && r.area > 6) { const f = rng.pick(end), [x, z] = f.at(0); L.trims.push({ kind: 'plate', x, z, y: 1.75, nx: f.nx, nz: f.nz, sign: 'pool', w: 1.5, h: 0.42, lit: 0.5 }); }
      if (!r.dry) hoop(L, rng, r);
    },
    [Z.WHITE](L, rng, r) {
      if (r.cols) columns(L, r, 'white'); if (r.k > 0 && !r.last) return;
      const list = runs(L, r, true);
      if (r.k === 0 && Math.max(r.w, r.d) >= 3) for (const f of list) {                        // the far end of a corridor looks out on the clouds
        const end = f.d < 2 ? r.w : r.d; if (end < 3 || f.n > 3 || f.n < 1 || !free(L, f) || !rng.chance(0.9) || L.cv[f.x + f.z * N]) continue;
        const mid = cellsOf(f)[f.n >> 1]; const q = face(f.d, mid[0], mid[1], 1), w = 2.55, [x, z] = q.at(0); L.trims.push({ kind: 'skylight', x, z, y: 1.0, w, h: 2.25, nx: f.nx, nz: f.nz, room: r.id }); claim(L, q); solid(L, Object.assign(q.rect(-w / 2 - 0.2, w / 2 + 0.2, 0, 0.16), { y1: 1.02 }));
        glow(L, r, q, 0, 2.2, { c: [0.92, 1.0, 1.12], i: 1.25, reach: 18 });
      }
      each(L, r, (x, z) => { if (L.cv[x + z * N]) return; for (let d = 0; d < 4; d++) { const t = edge(L, x, z, d); if (t === E.DOOR || t === E.ARCH || t === E.PORTAL) { const f = face(d, x, z, 1), [a, b] = f.at(0); L.trims.push({ kind: 'flank', x: a, z: b, nx: f.nx, nz: f.nz, room: r.id, on: runs_(L, r, f) }); } } });
      const narrow = Math.min(r.w, r.d) <= 2, sunny = narrow ? (r.w >= r.d ? 2 : 0) + rng.int(2) : -1;                   // in a corridor the sun comes in on one side, bay after bay   // pilasters and cornice beside the doors, so the rhythm never breaks
      for (const f of singles(L, r)) {
        if (L.busy.has(wallKey(f.x, f.z, f.d))) continue; const [x, z] = f.at(0); L.trims.push({ kind: 'panels', x, z, y: r.bed, nx: f.nx, nz: f.nz, room: r.id, on: runs_(L, r, f), sun: narrow ? f.d === sunny && rng.chance(0.78) : rng.chance(0.36), knob: rng.chance(0.5), ringed: rng.chance(0.10 * BR.saturnPull(L.bx, L.bz, L.s)) });
        // Candles hang between two bays. Where the wall ends at the next corner there is no such place: then on the other side of the bay, or on its pilaster (until 2026-12-27 they hung inside the wall round the corner). In a corridor, as in the film, between all of them
        if ((f.x + f.z) % 2 === 0 || r.area < 4 || narrow) { const on = runs_(L, r, f), u = on[1] ? 1.8 - HALF * 0.2 : narrow ? 1.36 : on[0] ? HALF * 0.2 - 1.8 : 1.36, [a, b] = f.at(u, u === 1.36 ? 0.075 : 0); L.trims.push({ kind: 'sconce', x: a, z: b, y: 2.05, nx: f.nx, nz: f.nz }); L.lamps.push({ room: r.id, kind: 'none', on: 1, flick: 0, buzz: 0, x: a + f.nx * 0.35, z: b + f.nz * 0.35, y: 2.2, hw: 0.1, hd: 0.1, c: [1.0, 0.83, 0.56], i: narrow ? 0.5 : 0.72, reach: 4.6, lofty: false }); }
      }
    },
    [Z.MEADOW](L, rng, r) { if (!r.town) meadow(L, rng, r); else if (r.k === 0) BR.streets.dress(L, rng, r); },
  };

  // Is there room for something of radius q on the dry floor here?
  function clearOf(L, r, x, z, q) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL); if (cx < 0 || cz < 0 || cx >= N || cz >= N || L.cell[cx + cz * N] !== r.id || L.cv[cx + cz * N]) return false;
    const u = x - cx * CELL, v = z - cz * CELL; if (Math.min(u, v, CELL - u, CELL - v) < q + HALF) return false;
    if (L.walks.some(w => x > w.x0 - q && x < w.x1 + q && z > w.z0 - q && z < w.z1 + q)) return false;
    return !L.pillars.some(p => Math.hypot(p.x - x, p.z - z) < p.s * 1.42 + q) && !L.solids.some(s => x > s.x0 - q && x < s.x1 + q && z > s.z0 - q && z < s.z1 + q);
  }
  BR.clearOf = clearOf;
  function afloat(L, rng, r, x, z) { const X = (x + rng.range(0.25, 0.75)) * CELL, Q = (z + rng.range(0.25, 0.75)) * CELL; if (L.h[Math.floor(X / BR.SUBM) + Math.floor(Q / BR.SUBM) * NS] < r.sea - 0.3) L.props.push({ kind: 'ball', afloat: true, x: X, z: Q, y: r.sea, c: rng.chance(0.09 * BR.saturnPull(L.bx, L.bz, L.s)) ? 5 : rng.int(5), r: 0.17, s: rng.f() * 6 }); }
  // A chrome hoop to hold on to, beside stone steps that lead out of the water
  function hoop(L, rng, r) {
    const w = L.walks.filter(q => q.kind === 'steps' && q.room === r.id); if (!w.length || r.area < 4) return;
    const q = rng.pick(w), along = q.dir < 2; for (const side of [0, 1]) L.trims.push({ kind: 'hoop', x: along ? (q.dir ? q.x0 + 0.5 : q.x1 - 0.5) : side ? q.x1 + 0.05 : q.x0 - 0.05, z: along ? (side ? q.z1 + 0.05 : q.z0 - 0.05) : (q.dir === 3 ? q.z0 + 0.5 : q.z1 - 0.5), y: q.y1, along, dir: q.dir, foot: q.bed });
  }

  // ---- the stairwell ---------------------------------------------------------------------------
  function well(L, rng, r) {
    const along = r.flip ? -1 : 1, e = r.ax ? [(r.x0 + 0.5) * CELL, (r.flip ? r.z1 : r.z0) * CELL] : [(r.flip ? r.x1 : r.x0) * CELL, (r.z0 + 0.5) * CELL], at = u => (r.ax ? [e[0], e[1] + u * along] : [e[0] + u * along, e[1]]);
    const [x, z] = at(0.9), [bx, bz] = at(2 * CELL - HALF), nx = r.ax ? 0 : -along, nz = r.ax ? -along : 0, c = [1.0, 0.90, 0.72], o = { room: r.id, on: 1, flick: 0, c, reach: 9, lofty: false };
    L.lamps.push(Object.assign({ kind: 'disc', x, z, y: r.last ? r.ceil : RISE - SLAB, hw: 0.3, hd: 0.3, i: 0.72, buzz: r.hum }, o));
    if (!r.last) L.lamps.push(Object.assign({ kind: 'bulk', x: bx + nx * 0.06, z: bz + nz * 0.06, y: 4.55, hw: 0.2, hd: 0.2, nx, nz, i: 0.8, buzz: 0 }, o));
  }

  // What the years have left on the walls of a stairwell, so that no storey is quite like the one below: hands along the wall, water
  // that has come through from the pools next door, now and then a drawing. Everything at its height above the steps there
  function wear(L, rng, r) {
    const walls = singles(L, r, true).filter(f => !L.busy.has(wallKey(f.x, f.z, f.d))); if (!walls.length) return;
    const [dx, dz] = BR.doorstep(r), out = BR.roomAt(L.bx * N + dx, L.bz * N + dz, L.s).theme, wet = out !== Z.YELLOW && out !== Z.MEADOW, put = [];
    const lay = (id, u0, y0, y1, k, tint) => { for (let t = 0; t < 8; t++) { const f = rng.pick(walls), e = Math.min(u0, 1.6 - BR.INK[id][4] * k / 2), u = rng.range(-e, e), [x, z] = f.at(u, 0.5), w = L.walks.find(w => w.kind === 'well' && x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1), y = (w ? BR.climb(w, x, z) : 0) + rng.range(y0, y1), q = BR.INK[id], h = q[5] * k; if (y + h / 2 > RISE - 0.5 || put.some(o => Math.hypot(o[0] - x, o[1] - z) < (o[3] + q[4] * k) / 2 && Math.abs(o[2] - y) < 1)) continue; put.push([x, z, y, q[4] * k]); ink(L, id, f, u, y, k, 0, { tint }); return; } };
    if (wet) for (let i = 2 + rng.int(3); i > 0; i--) lay('drip', 1.0, 1.6, 2.6, rng.range(1.0, 1.7), [0.26, 0.34, 0.29]);
    // the drawings on the far wall of the landing half way up, beside the lamp: that is where one looks while climbing
    const far = walls.find(f => f.d === (r.ax ? (r.flip ? 2 : 3) : r.flip ? 0 : 1));
    if (far && !r.last && rng.chance(0.45)) { const id = rng.pick(['eyeA', 'eyeB', 'eyeC', 'tally', 'they', 'stay', 'wakeB', 'girl', 'saturn']), q = BR.INK[id], k = Math.min(rng.range(0.85, 1.1), 1.28 / q[4]), w = q[4] * k / 2; ink(L, id, far, rng.range(0.28 + w, 1.58 - w) * (rng.chance(0.5) ? 1 : -1), RISE / 2 + rng.range(1.35, 1.7), k, 0, { tint: [0.09, 0.08, 0.075] }); }
    for (let i = 1 + rng.int(3); i > 0; i--) lay('smudge', 1.1, 0.95, 1.4, rng.range(0.45, 0.95), [0.40, 0.36, 0.31]);
  }

  // A passage so narrow and dark that it swallows the light: the cell is solid but for a channel towards each opening
  function tunnel(L, rng, r) {
    each(L, r, (x, z) => {
      const open = [0, 1, 2, 3].map(d => PASS[edge(L, x, z, d)]), X = x * CELL, Q = z * CELL, a = 1.05, b = 2.55; L.trims.push({ kind: 'tunnel', x: X + 1.8, z: Q + 1.8, open, room: r.id });
      for (const [u, v] of [[0, 0], [b, 0], [0, b], [b, b]]) solid(L, { x0: X + u, z0: Q + v, x1: X + u + a, z1: Q + v + a });
      if (!open[0]) solid(L, { x0: X, x1: X + a, z0: Q + a, z1: Q + b }); if (!open[1]) solid(L, { x0: X + b, x1: X + CELL, z0: Q + a, z1: Q + b }); if (!open[2]) solid(L, { x0: X + a, x1: X + b, z0: Q, z1: Q + a }); if (!open[3]) solid(L, { x0: X + a, x1: X + b, z0: Q + b, z1: Q + CELL });
    });
  }

  // ---- the opening in the roof of the cavern ---------------------------------------------------
  // It winds along the hall, wide between the columns and narrow beside them. Negative inside, metres to the edge outside
  BR.skyWidth = (s, v) => { const t = 0.5 - 0.5 * Math.cos(v / 7.2 * 6.28319), e = Math.min(v - s.v0, s.v1 - v); return (0.5 + 1.75 * t * Math.sqrt(t)) * s.k * smooth(0, 2.2, e); };
  BR.skyLine = (s, k, v) => s.cs[k] + s.a * Math.sin(v * s.f + s.p + k * 2.1);
  BR.skyGap = function (r, x, z) {
    const s = r.sky; if (!s) return 9; const u = s.ax ? x : z, v = s.ax ? z : x; if (v < s.v0 - 1 || v > s.v1 + 1) return 9;
    const w = BR.skyWidth(s, v); let d = 99; for (let k = 0; k < s.cs.length; k++) d = Math.min(d, Math.abs(u - BR.skyLine(s, k, v))); return clamp((d - w) * 0.86 + (w <= 0.02 ? 0.3 : 0), -9, 9);
  };
  function skyOf(r) {
    if (r.theme !== Z.CAVE || r.well || r.area < 4 || r.light === 'black') return null;
    const ax = r.d >= r.w ? 1 : 0, w = ax ? r.w : r.d, m = ax ? (r.x0 + r.x1) / 2 : (r.z0 + r.z1) / 2, big = w >= 3, c = big ? (2 * Math.floor(m / 2) + 1) * CELL : m * CELL, k = big ? 1 : 0.42, lo = (ax ? r.x0 : r.z0) * CELL + 2, hi = (ax ? r.x1 : r.z1) * CELL - 2, cs = [clamp(c, lo, hi)]; if (big) for (const q of [-2, -1, 1, 2]) if (c + q * 4 * CELL > lo + 1.6 && c + q * 4 * CELL < hi - 1.6) cs.push(c + q * 4 * CELL);
    return { ax, cs, v0: (ax ? r.z0 : r.x0) * CELL + (big ? 2.4 : 1.2), v1: (ax ? r.z1 : r.x1) * CELL - (big ? 2.4 : 1.2), a: big ? 0.85 : 0.2, f: 6.28319 / 14.4, p: r.rnd * 6.28, k };
  }

  // ---- the sea ---------------------------------------------------------------------------------
  // Laid out once for the whole sea, in world metres: two walkways that cross; on the longest arm the walkway goes down
  // stone steps, runs on under water, and passes through a gap in a tiled wall with an eye on either side
  function seaPlan(T) {
    if (T.plan) return T.plan;
    const X = (T.x + 0.5) * CELL, Q = (T.z + 0.5) * CELL, bx = Math.floor(T.x / N), bz = Math.floor(T.z / N), rng = new Rng(hash(T.x, T.z, 977)), ours = (a, b) => { const D = BR.region(a, b, 0); return D.i === T.D.i && D.j === T.D.j; };
    const arms = [0, 1, 2, 3].map(d => { let k = 0; while (k < 9 && ours(bx + DX[d] * (k + 1), bz + DZ[d] * (k + 1))) k++; const end = d === 0 ? (bx - k) * SIDE : d === 1 ? (bx + k + 1) * SIDE : d === 2 ? (bz - k) * SIDE : (bz + k + 1) * SIDE; return { d, len: Math.abs(end - (d < 2 ? X : Q)) - HALF }; });
    const long = arms.slice().sort((a, b) => b.len - a.len)[0], P = T.plan = { X, Q, arms, ways: [], wall: null };
    const at = (d, t, o) => [X + DX[d] * t + (d > 1 ? o : 0), Q + DZ[d] * t + (d < 2 ? o : 0)];
    // a piece of walkway from t0 to t1 metres along arm d, from height y0 to y1
    const way = (d, t0, t1, y0, y1, kind, w) => { const [a, b] = at(d, t0, -w), [e, g] = at(d, t1, w), up = y1 > y0; P.ways.push({ x0: Math.min(a, e), z0: Math.min(b, g), x1: Math.max(a, e), z1: Math.max(b, g), y0: Math.min(y0, y1), y1: Math.max(y0, y1), dir: up === (d === 1 || d === 3) ? (d < 2 ? 0 : 2) : d < 2 ? 1 : 3, kind, d }); };
    for (const { d, len } of arms) {
      if (d !== long.d || len < 47) { way(d, 0.6, len, 0, 0, 'way', 0.6); continue; }
      const a = clamp(len - 38, 9, 13), S = 3.2, w0 = a + S + clamp(len - a - S - 25, 9, 19), w1 = w0 + 8, low = -1.52;
      way(d, 0.6, a, 0, 0, 'way', 0.6); way(d, a, a + S, 0, low, 'dip', 0.75); way(d, a + S, w0 + 2.4, low, low, 'sunk', 0.8);
      way(d, w1 - 1.6, w1 + 3, low, low, 'sunk', 0.8); way(d, w1 + 3, w1 + 3 + S, low, 0, 'dip', 0.75); way(d, w1 + 3 + S, len, 0, 0, 'way', 0.6);
      P.wall = { d, w0, w1, half: 25, top: 1.62, ph: rng.f() * 6.28, sg: d === 1 || d === 3 ? 1 : -1 };
    }
    // the head stands off the crossing, on the side with the most open water, and looks at it
    const s = [arms[1].len > arms[0].len ? 1 : -1, arms[3].len > arms[2].len ? 1 : -1], hx = X + s[0] * 6.8, hz = Q + s[1] * 7.7; P.head = { x: hx, z: hz, r: Math.atan2(X - hx, Q + s[1] * 2.5 - hz) };
    const far = (a, b) => Math.hypot(a - hx, b - hz) > 7 * HEAD; P.balls = []; for (let i = 0; i < 9; i++) { const a = X + rng.range(-40, 40), b = Q + rng.range(-40, 40); if (far(a, b) && Math.abs(a - X) > 2 && Math.abs(b - Q) > 2) P.balls.push([a, b, rng.pick([1, 1, 1, 0, 2, 3, 5])]); }
    return P;
  }
  // Middle and half width of the gap, k metres into the wall
  BR.canyon = (w, k) => [0.62 * Math.sin(k * 0.95 + w.ph) - 0.62 * Math.sin(w.ph), 1.18 + 0.16 * Math.sin(k * 1.7 + 1)];
  function sea(L, rng, r) {
    const T = BR.trunks(L.bx, L.bz), P = seaPlan(T), ox = L.bx * SIDE, oz = L.bz * SIDE, inside = (x, z) => x >= ox && z >= oz && x < ox + SIDE && z < oz + SIDE;
    L.trunk = (x, z) => L.gx + x === T.x || L.gz + z === T.z; L.sea = { ways: [], wall: null };
    const add = (w, x0, z0, x1, z1, y0, y1) => { const q = { x0: x0 - ox, z0: z0 - oz, x1: x1 - ox, z1: z1 - oz, y0, y1, dir: w.dir, kind: w.kind, room: r.id, solid: true, guard: false, t: 0.5, stone: w.kind === 'dip', bed: -14, along: w.d < 2 }; L.walks.push(q); };
    const side = C * CELL;
    P.ways.concat([{ x0: P.X - 0.6, z0: P.Q - 0.6, x1: P.X + 0.6, z1: P.Q + 0.6, y0: 0, y1: 0, dir: 0, kind: 'cross', d: 0 }]).forEach(w => {   // cut at the borders of the chunks
      for (let cz = 0; cz < 2; cz++) for (let cx = 0; cx < 2; cx++) {
        const x0 = Math.max(w.x0, ox + cx * side), x1 = Math.min(w.x1, ox + (cx + 1) * side), z0 = Math.max(w.z0, oz + cz * side), z1 = Math.min(w.z1, oz + (cz + 1) * side); if (x1 - x0 < 0.01 || z1 - z0 < 0.01) continue;
        const h = (x, z) => BR.climb(w, x, z); let y0 = w.y0, y1 = w.y1; if (y0 !== y1) { const a = h(x0, z0), b = h(x1, z1); y0 = Math.min(a, b); y1 = Math.max(a, b); } add(w, x0, z0, x1, z1, y0, y1);
      }
    });
    if (P.wall) {                                          // the wall, a cell's width at a time; around the gap in thin slices, because it winds
      const w = P.wall, base = w.d < 2 ? P.X : P.Q, cross = w.d < 2 ? P.Q : P.X, along = w.d < 2, t0 = base + w.sg * w.w0, t1 = base + w.sg * w.w1, lo = Math.min(t0, t1), hi = Math.max(t0, t1), rect = (a0, a1, c0, c1) => (along ? { x0: a0 - ox, x1: a1 - ox, z0: c0 - oz, z1: c1 - oz } : { x0: c0 - ox, x1: c1 - ox, z0: a0 - oz, z1: a1 - oz });
      const meet = q => q.x1 > 0 && q.z1 > 0 && q.x0 < SIDE && q.z0 < SIDE; const yb = [-99, w.top];
      if (meet(rect(lo, hi, cross - w.half, cross + w.half))) L.sea.wall = { along, lo: lo - (along ? ox : oz), hi: hi - (along ? ox : oz), mid: cross - (along ? oz : ox), half: w.half, top: w.top, ph: w.ph, sg: w.sg };
      for (const s of [-1, 1]) { const q = rect(lo, hi, s < 0 ? cross - w.half : cross + 2.6, s < 0 ? cross - 2.6 : cross + w.half); if (meet(q)) solid(L, Object.assign(q, { y0: yb[0], y1: yb[1] })); }
      for (let k = 0; k < 8; k += 0.4) { const [c, h] = BR.canyon(w, k + 0.2), a = t0 + w.sg * k, b = t0 + w.sg * (k + 0.4); for (const q of [rect(Math.min(a, b), Math.max(a, b), cross - 2.6, cross + c - h), rect(Math.min(a, b), Math.max(a, b), cross + c + h, cross + 2.6)]) if (meet(q)) solid(L, Object.assign(q, { y0: yb[0], y1: yb[1] })); }
      const d = w.d ^ 1, f = { nx: DX[w.d] * -1, nz: DZ[w.d] * -1 }; f.ux = f.nz; f.uz = -f.nx; const px = along ? t0 : cross, pz = along ? cross : t0; f.at = (u, o) => [px - ox + f.ux * u + f.nx * (o || 0), pz - oz + f.uz * u + f.nz * (o || 0)];
      for (const [id, u] of [['wink', -3.4], ['open', 3.5]]) { const [x, z] = f.at(u); if (x >= 0 && z >= 0 && x < SIDE && z < SIDE) ink(L, id, f, u, 0.32, 1); }
    }
    if (inside(P.head.x, P.head.z)) { L.props.push({ kind: 'head', x: P.head.x - ox, z: P.head.z - oz, y: -0.9, r: P.head.r, k: HEAD }); }
    round(L, P.head.x - ox - 0.8 * HEAD * Math.sin(P.head.r), P.head.z - oz - 0.8 * HEAD * Math.cos(P.head.r), 3.24 * HEAD, -99, 3.6 * HEAD);   // about the middle of the skull: the back of the head reaches much further than the nose
    for (const [x, z, c] of P.balls) if (inside(x, z)) L.props.push({ kind: 'ball', afloat: true, x: x - ox, z: z - oz, y: r.sea, c, r: 0.2, s: rng.f() * 6 });
  }

  // ---- the playground --------------------------------------------------------------------------
  // Height of the grass. Flat along the walls, where the doors are, and on the hilltop that carries the tower
  const wellGap = (M, x, z) => { let d = 99; for (const w of M.wells) d = Math.min(d, Math.hypot(Math.max(w.x0 - x, 0, x - w.x1), Math.max(w.z0 - z, 0, z - w.z1))); return d; };   // metres to the nearest stairwell
  BR.hill = function (M, x, z) {
    if (!M) return 0; if (M.town) return BR.streets.height(M, x, z); const e = Math.min(x, z, SIDE - x, SIDE - z); if (e < 2.4) return 0;
    let h = 0; for (const b of M.bumps) { const dx = x - b[0], dz = z - b[1], q = (dx * dx + dz * dz) / (b[2] * b[2]); if (q < 1) { const w = 1 - q; h += b[3] * w * w * (1 + 0.5 * q); } }
    h += (Math.sin(x * 0.31 + M.p) + Math.sin(z * 0.37 - M.p) + Math.sin((x + z) * 0.21)) * 0.07 + 0.15; h = Math.max(0, h); if (h > 1.2) h = 1.2 + 1.1 * (1 - Math.exp((1.2 - h) / 1.1));                  // the sky is painted on a ceiling: nobody may put their head through it
    // The tower and the merry-go-round stand on rises of their own, the lawn round them lies lower and the other hills keep away: one looks up at them, against the sky (video2 055s)
    const low = M.tower ? 0.04 + 0.52 * (0.5 + 0.5 * Math.sin(x * 0.46 + M.p) * Math.cos(z * 0.51 - M.p * 1.7)) ** 1.5 : 0;   // still in gentle waves
    if (M.tower) for (const [q, r0, r1, r2, r3, top] of [[M.tower, 5.3, 11, 12, 19, 0.68], [M.wheel, 2.2, 6, 6.5, 12, 0.55]]) { const d = Math.hypot(x - q.x, z - q.z); if (d < r3) h = lerp(Math.min(h, low + (top - low) * (1 - smooth(r0, r1, d))), h, smooth(r2, r3, d)); }
    h *= smooth(1.4, 6.5, wellGap(M, x, z));                 // level with the door of a stairwell, or you would look out from under the grass
    for (const f of M.flat) { const d = Math.hypot(x - f[0], z - f[1]); if (d < f[2] + 2.5) h = lerp(f[3], h, smooth(f[2], f[2] + 2.5, d)); }
    return h * smooth(2.4, 8, e);
  };
  function meadow(L, rng, r) {
    const M = L.meadow = { p: rng.f() * 6, bumps: [], flat: [], wells: L.rooms.filter(q => q.well).map(q => ({ x0: q.x0 * CELL, z0: q.z0 * CELL, x1: q.x1 * CELL, z1: q.z1 * CELL, behind: !BR.stands(q) })), tower: null, wheel: null }, c = SIDE / 2; let a = rng.f() * 6.28, R = 7, tx, tz, wx, wz; const far = (x, z, q) => x > q && z > q && x < SIDE - q && z < SIDE - q;
    for (let i = 0; i < 72; i++) {                         // the first spot where neither the tower nor the merry-go-round is in the way of a stairwell
      tx = c + Math.cos(a) * R; tz = c + Math.sin(a) * R; wx = c + Math.cos(a + 1.9) * (R + 2.5); wz = c + Math.sin(a + 1.9) * (R + 2.5);
      if (wellGap(M, tx, tz) > 7.8 && wellGap(M, wx, wz) > 5.8) break; a += 0.35; if (i % 18 === 17) R += 3;
    }
    M.bumps.push([tx, tz, 13, 0.85]); for (let i = 0; i < 9; i++) { const x = rng.range(9, SIDE - 9), z = rng.range(9, SIDE - 9); M.bumps.push([x, z, rng.range(7, 13), rng.range(0.8, 2.3)]); }
    M.flat.push([tx, tz, 4.2, 0.68], [wx, wz, 2.2, 0.55]);
    M.tower = { x: tx, z: tz, y: 0.68, turn: rng.int(4) }; M.wheel = { x: wx, z: wz, y: 0.55 };
    round(L, wx, wz, 1.75, -9, 1.6); L.props.push({ kind: 'wheel', x: wx, z: wz, y: 0.55, r: 0, ringed: rng.chance(0.4) });
    tower(L, M, r); M.lone = []; lone(L, M, far);
    for (let z = 0; z < N; z++) for (const [x, d] of [[0, 0], [N - 1, 1]]) if (PASS[edge(L, x, z, d)]) glow(L, r, face(d, x, z, 1), 0, 2.4, { c: [1.0, 1.0, 0.96], i: 2.6, reach: 11 });      // daylight reaches a little way into the doors
    for (let x = 0; x < N; x++) for (const [z, d] of [[0, 2], [N - 1, 3]]) if (PASS[edge(L, x, z, d)]) glow(L, r, face(d, x, z, 1), 0, 2.4, { c: [1.0, 1.0, 0.96], i: 2.6, reach: 11 });
    BR.metro.lawn(L, M, (x, z) => far(x, z, 7) && Math.hypot(x - tx, z - tz) > 13 && Math.hypot(x - wx, z - wz) > 8 && wellGap(M, x, z) > 5 && M.lone.every(q => Math.hypot(x - q.x, z - q.z) > 7), (x, z) => BR.hill(M, x, z));
    for (let i = 0; i < 5; i++) { const x = rng.range(8, SIDE - 8), z = rng.range(8, SIDE - 8); if (Math.hypot(x - tx, z - tz) > 6 && Math.hypot(x - wx, z - wz) > 3 && wellGap(M, x, z) > 1 && M.lone.every(q => Math.hypot(x - q.x, z - q.z) > 3.2)) ball(L, x, z, i % 5, 0.22, 0.22 + BR.hill(M, x, z)); }
  }
  // One to three things to play on that stand by themselves in the rest of the lawn, where nothing disturbs the view of the tower. Drawn by S.lone
  function lone(L, M, far) {
    const q = new Rng(BR.hash(L.bx * 7 + L.s, L.bz, BR.getSeed() + 4401)), kinds = ['dome', 'swings', 'seesaw', 'tyres', 'saturn'], left = kinds.map((k, i) => [k, [3, 3, 3, 2, 1.3][i]]);
    for (let n = q.weighted([[1, 25], [2, 50], [3, 25]]); n > 0; n--) for (let t = 0; t < 40; t++) {
      const x = q.range(11, SIDE - 11), z = q.range(11, SIDE - 11); if (!far(x, z, 11) || Math.hypot(x - M.tower.x, z - M.tower.z) < 15 || Math.hypot(x - M.wheel.x, z - M.wheel.z) < 10 || wellGap(M, x, z) < 7 || M.lone.some(o => Math.hypot(x - o.x, z - o.z) < 11)) continue;
      const kind = q.weighted(left), i = left.findIndex(o => o[0] === kind), y = BR.hill(M, x, z), p = { kind, x, y, z, turn: q.f() * 6.283, seed: q.int(1e6), n: 5 + q.int(3), dark: [], feet: [] }, c = Math.cos(p.turn), s = Math.sin(p.turn); left.splice(i, 1);
      const at = (a, b) => [x + a * c - b * s, z + a * s + b * c], stop = (a, b, r, h) => { const o = at(a, b); round(L, o[0], o[1], r, -9, y + h); }, dark = (a, b, h, r, k) => p.dark.push([...at(a, b), y + h, r, k]), foot = (a, b, w) => p.feet.push([...at(a, b), w]);   // what one runs into; what keeps the sun off: how high, how wide, how much; where it touches the ground
      if (kind === 'dome') { stop(0, 0, 1.95, 2.2); dark(0, 0, 1.2, 1.75, 0.55); for (let k = 0; k < 10; k++) foot(Math.cos(k / 10 * 6.283) * 1.96, Math.sin(k / 10 * 6.283) * 1.96, 0.34); }
      else if (kind === 'swings') { for (const a of [-2.04, 2.04]) for (const b of [-0.92, 0.92]) { stop(a, b, 0.07, 2); foot(a, b, 0.36); } const luck = k => BR.hash01(k, p.seed, 4400); p.over = luck(4) < 0.6 ? (luck(3) < 0.5 ? 0 : 1) : -1; p.hang = [0, 1].map(i => (luck(5 + i) - 0.5) * 0.06); for (const i of [0, 1]) { const a = i ? 0.85 : -0.85; if (i === p.over) stop(a, 0, 0.26, 1.9); dark(a, 0, 0.5, 0.36, 0.85); } for (let a = -2; a < 2.1; a += 0.5) dark(a, 0, 2.25, 0.36, 0.45); }
      else if (kind === 'seesaw') { for (let a = -1.6; a < 1.7; a += 0.4) { stop(a, 0, 0.2, 1.3); dark(a, 0, 0.55, 0.38, 0.85); } foot(0, 0, 0.9); }
      else if (kind === 'tyres') for (let k = 0; k < p.n; k++) { const a = (k - (p.n - 1) / 2) * 0.8; stop(a, 0, 0.42, 0.62); dark(a, 0, 0.35, 0.55, 0.85); foot(a, -0.45, 0.5); foot(a, 0.45, 0.5); }
      else { stop(0, 0, 0.80, 1.5); dark(0, 0, 0.8, 0.62, 0.95); foot(0, 0, 0.8); }
      M.flat.push([x, z, kind === 'swings' || kind === 'tyres' ? 3.2 : 2.4, y]); M.lone.push(p); break;
    }
  }
  BR.kit = { edge, face, glow, solid, round, ball, wellGap, tower, runs, claim, free, columns };   // for streets.js, garage.js and bureau.js
  // Two platforms with stone stairs up to them. Local axes: u along the stairs, v across, turned in quarters
  function tower(L, M, r) {
    const T = M.tower, k = T.turn, c = [1, 0, -1, 0][k], s = [0, 1, 0, -1][k], at = (u, v) => [T.x + u * c - v * s, T.z + u * s + v * c], rect = (u0, u1, v0, v1) => { const a = at(u0, v0), b = at(u1, v1); return { x0: Math.min(a[0], b[0]), z0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), z1: Math.max(a[1], b[1]) }; };
    T.c = c; T.s = s; T.low = T.y + 1.15; T.high = T.y + 1.75;
    const dir = [0, 2, 1, 3][k], back = dir ^ 1, put = (q, y0, y1, d, o) => L.walks.push(Object.assign(q, { y0, y1, dir: d, kind: 'toy', room: r.id, solid: false, t: 0.14, guard: false, on: 'tile' }, o));
    put(rect(-3.3, -1.35, -0.6, 0.6), T.y - 0.05, T.low, dir, { kind: 'steps', solid: true, stone: true, bed: T.y - 0.6, guard: true });                // up to the small tower, between railings
    put(rect(-1.35, 0.15, -0.75, 0.75), T.low, T.low, dir, { guard: true }); put(rect(0.15, 1.15, -0.5, 0.5), T.low, T.high, dir, { kind: 'steps', solid: true, stone: true, bed: T.y - 0.6, guard: true }); put(rect(1.15, 3.05, -0.95, 0.95), T.high, T.high, dir, { guard: true });
    // the railings beside the steps, as high as they are drawn (S.tower in shapes.js): one can jump over them, not walk through
    for (const [u0, u1, ya, yb, v] of [[-3.24, -1.40, T.y + 0.08, T.low, 0.565], [0.18, 1.12, T.low + 0.05, T.high, 0.465]]) for (const k of [-1, 1]) for (let i = 0, n = 6; i < n; i++) { const a = u0 + (u1 - u0) * i / n, b = u0 + (u1 - u0) * (i + 1) / n, y = ya + (yb - ya) * i / n; solid(L, Object.assign(rect(a, b, k * v - 0.055, k * v + 0.055), { y0: y - 0.3, y1: y + 0.78, rail: true })); }
    put(rect(1.65, 2.55, -3.6, -0.95), T.y + 0.15, T.high, [2, 1, 3, 0][k], { on: 'tile' });                                                       // the orange slide, straight down
    for (const [u, v, q] of [[-1.3, -0.7, 0.07], [-1.3, 0.7, 0.07], [0.1, -0.7, 0.07], [0.1, 0.7, 0.07], [1.2, -0.9, 0.08], [1.2, 0.9, 0.08], [3.0, -0.9, 0.08], [3.0, 0.9, 0.08]]) { const p = at(u, v); round(L, p[0], p[1], q, -9, 9); }
    // the winding tubes, the same line as in S.tower: solid all the way down
    for (const [u, v, R, y1, a0, turns, sg] of [[3.05, 1.45, 1.0, T.high + 0.42, -Math.PI / 2 - 0.35, 1.55, 1], [-0.65, 1.95, 0.98, T.low + 0.42, -Math.PI / 2 + 0.2, 0.86, -1]]) {
      const n = Math.round(turns * 14), way = i => { const f = i / n, a = a0 + sg * f * turns * 6.28319; return at(u + Math.cos(a) * R, v + Math.sin(a) * R); }; for (let i = 0; i <= n; i++) { const p = way(i), y = y1 - (y1 - (T.y + 0.42)) * i / n; round(L, p[0], p[1], 0.40, y - 0.42, y + 0.42); }
      const p = way(n), q = way(n - 1), l = Math.hypot(p[0] - q[0], p[1] - q[1]); for (let i = 1; i < 4; i++) round(L, p[0] + (p[0] - q[0]) / l * i * 0.33, p[1] + (p[1] - q[1]) / l * i * 0.33, 0.40, T.y - 0.1, T.y + 0.84);
    }
  }

  // Does the wall of a cell go on in the next one, to the low and to the high side? For mouldings that must not break
  function runs_(L, r, f) { return [-1, 1].map(k => { const x = f.x + Math.round(f.ux) * k, z = f.z + Math.round(f.uz) * k; if (x < 0 || z < 0 || x >= N || z >= N || L.cell[x + z * N] !== r.id || edge(L, x, z, f.d) === E.OPEN) return false; const s = Math.round(f.ux) * k, t = Math.round(f.uz) * k; return edge(L, f.x, f.z, s > 0 ? 1 : s < 0 ? 0 : t > 0 ? 3 : 2) === E.OPEN; }); }

  // ---- Saturn ----------------------------------------------------------------------------------
  // The one window. Nothing lights the room but what is outside
  function window_(L, r, S) {
    const f = face(S.d, S.cell[0], S.cell[1], 3), [x, z] = f.at(0); claim(L, f); L.trims.push({ kind: 'space', x, z, y: 0.34, w: 7.0, h: 2.38, nx: f.nx, nz: f.nz, room: r.id }); solid(L, Object.assign(f.rect(-3.75, 3.75, 0, 0.36), { y1: 0.36 }));
    for (const u of [-2.3, 0, 2.3]) glow(L, r, f, u, 1.55, { c: [1.0, 0.77, 0.44], i: 1.9, reach: 15, hw: 1.0, hd: 1.0 });
  }

  // It has left traces all over the building, from a sign among the wallpaper's own to inlaid mosaics, and more of them
  // the nearer you come to the window
  const seedOf = () => BR.getSeed();
  BR.saturnPull = function (bx, bz, s) { const S = BR.saturn(); return S ? clamp(1.7 - Math.hypot(S.bx - bx, S.bz - bz) * 0.28 - (S.s === s ? 0 : 0.35), 0.45, 1.7) : 0; };
  function traces(L, rng, r) {
    if ((r.k > 0 && !r.decks) || r.saturn || r.kind === 'tunnel') return; const k = BR.saturnPull(L.bx, L.bz, L.s), walls = singles(L, r).filter(f => !L.busy.has(wallKey(f.x, f.z, f.d))), at = () => rng.pick(walls), lit = r.light !== 'black', gold = { tint: [1.0, 0.62, 0.16] }, pale = { tint: [0.98, 0.86, 0.58] }, inlay = (f, u, y, q, a, b) => { ink(L, 'inlayGlobe', f, u, y, q, 0, a); ink(L, 'inlayRing', f, u, y, q, 0.001, b); L.busy.add(wallKey(f.x, f.z, f.d)); };
    if (!walls.length && r.theme !== Z.CAVE && r.theme !== Z.VIOLET) return;
    if (r.theme === Z.YELLOW) {
      if (lit && rng.chance(0.55 * k)) for (let i = 1 + rng.int(3); i > 0; i--) ink(L, 'motif', at(), rng.range(-1.4, 1.4), rng.range(0.9, 2.2), 1, 0, { tint: [0.74, 0.68, 0.50] });   // hardly there: a ringed one among the paper's lozenges
      if (rng.chance(0.075 * k)) { const f = at(); ink(L, 'saturn', f, rng.range(-0.7, 0.7), rng.range(1.2, 1.9), rng.range(0.6, 1.15)); L.busy.add(wallKey(f.x, f.z, f.d)); }
    } else if (r.theme === Z.FLOOD) { const cols = L.pillars.filter(p => p.room === r.id && p.face === undefined); if (cols.length && rng.chance(0.5 * k)) { const f = pillarFace(rng.pick(cols), rng.int(4)); if (rng.chance(0.5)) ink(L, 'saturn', f, 0, 1.45, 1.3); else inlay(f, 0, 1.55, 0.85, { tint: [0.95, 0.62, 0.20] }, { tint: [0.30, 0.42, 0.50] }); } }
    else if (r.decks) { if (rng.chance(0.22 * k)) { const f = at(); ink(L, 'saturn', f, rng.range(-0.6, 0.6), rng.range(1.75, 2.0), rng.range(0.6, 0.95), 0, { tint: [0.10, 0.10, 0.11] }); L.busy.add(wallKey(f.x, f.z, f.d)); } }
    else if (r.theme === Z.MINT) { if (r.area > 6 && rng.chance(0.45 * k)) inlay(at(), 0, 1.65, 1.15, gold, { tint: [0.30, 0.60, 0.52] }); }
    else if (r.theme === Z.NIGHT) { if (r.area > 4 && rng.chance(0.5 * k)) { const f = at(); inlay(f, 0, 1.7, 1.2, { tint: [1.25, 0.86, 0.34], gain: 2.6 }, { tint: [1.1, 1.05, 0.9], gain: 1.8 }); } }
    else if (r.theme === Z.CAVE) { if (r.isle) { const q = r.isle, X = (q.x0 + q.x1) / 2, Q = (q.z0 + q.z1) / 2, w = L.walks.find(w => w.room === r.id && w.kind === 'land' && w.x0 >= q.x0 - 0.01 && w.x1 <= q.x1 + 0.01 && w.z0 >= q.z0 - 0.01 && w.z1 <= q.z1 + 0.01); if (w) L.inks.push({ id: 'saturn', flat: true, turn: r.sky.ax, x: (w.x0 + w.x1) / 2, z: (w.z0 + w.z1) / 2, y: w.y1, w: 2.2, h: 1.38, tint: [0.42, 0.42, 0.40] }); } }   // cut into the stone where the light falls
  }

  // ---- somebody who thought in machine code ----------------------------------------------------
  // Notes in 16-bit assembly on a few walls of Level 0, one listing to a wall, clear of everything else drawn there
  const CODE = Object.keys(BR.INK).filter(k => k.startsWith('asm'));
  function code(L, rng, r) {
    if (r.theme !== Z.YELLOW || r.k > 0 || r.saturn || r.light === 'black' || !rng.chance(!L.bx && !L.bz && L.s === START ? 0.22 : r.area > 20 ? 0.2 : 0.07)) return;
    const walls = singles(L, r).filter(f => !L.busy.has(wallKey(f.x, f.z, f.d)));
    for (let i = r.area > 40 ? 2 : 1; i > 0 && walls.length; i--) for (let t = 0; t < 6; t++) {
      const f = rng.pick(walls), id = rng.pick(CODE), k = rng.range(1.15, 1.5), u = rng.range(-0.75, 0.75), y = rng.range(1.25, 1.85), [x, z] = f.at(u), q = BR.INK[id];
      if (L.inks.some(o => o.id === id || (!o.flat && Math.hypot(o.x - x, o.z - z) < (o.w + q[4] * k) / 2 + 0.05 && Math.abs(o.y - y) < (o.h + q[5] * k) / 2 + 0.05))) continue;
      ink(L, id, f, u, y, k); L.busy.add(wallKey(f.x, f.z, f.d)); break;
    }
  }

  // ---- all rooms of a storey -------------------------------------------------------------------
  BR.dress = function (L, rng) {
    if (BR.getLevel() > 1) { L.busy = new Set(); L.lids = new Map(); L.trunk = null; L.saturn = null; for (const r of L.rooms) r.bays = null; if (BR.getLevel() > 2) BR.terminal.dress(L); else { BR.metro.dress(L, rng); BR.portals.place(L); } return; }
    L.busy = new Set(); L.lids = new Map(); L.trunk = null; const S = BR.saturn(); L.saturn = S && S.bx === L.bx && S.bz === L.bz && S.s === L.s ? S : null; if (L.saturn) { const r = L.rooms[S.room]; r.saturn = true; r.light = 'black'; r.hum = 0; }
    for (const r of L.rooms) { r.sky = skyOf(r); r.bays = r.theme === Z.VIOLET ? baysOf(r) : null; }
    for (const r of L.rooms) if (r.well) { well(L, rng, r); wear(L, new Rng(hash(L.bx * 31 + r.id, L.bz, seedOf() + 1810 + L.s)), r); } else if (r.kind === 'tunnel') tunnel(L, rng, r); else if (r.theme === Z.SEA && r.k === 0) L.trunk = (x, z) => { const T = BR.trunks(L.bx, L.bz); return L.gx + x === T.x || L.gz + z === T.z; };
    steps(L);
    for (const r of L.rooms) if (!r.well && r.kind !== 'tunnel') { lamps(L, rng, r); DRESS[r.theme](L, rng, r); traces(L, new Rng(hash(L.bx * 31 + r.id, L.bz, seedOf() + 1610 + L.s)), r); code(L, new Rng(hash(L.bx * 31 + r.id, L.bz, seedOf() + 1710 + L.s)), r); if (r.saturn) window_(L, r, L.saturn); }
    BR.left.place(L); BR.bureau.stray(L);                                    // last of all, so that nothing else changes its place
    if (BR.getLevel() || L.rooms[0].theme === Z.GARAGE) BR.metro.inWall(L); BR.portals.place(L);
  };
}, true);
