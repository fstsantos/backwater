/* The public offices: a level of its own in which every storey, for ever, is one Brazilian government office after another.
   Every block of a storey is a sector with a code, a duty, counters with numbers, a machine that hands out tickets and
   screens that call them. The code tells where one is: the letter changes from west to east, the number from north to south.
   Which rooms there are is decided in layout.js like everywhere else; this file furnishes them (dress, lamps) and turns the
   furniture into polygons (build). What happens with the tickets is in tickets.js.
   Models stand on the floor at 0 with their front towards +z. A counter's front is the side of those who wait. */
'use strict';
BR.module(function (BR) {
  const { CELL, RISE, HALF, HIGH, SUBM, E, PASS, T, Z, Rng, hash, hash01, clamp, lerp, mod } = BR, N = BR.BLOCK, SIDE = BR.SIDE, S = BR.shapes, TAU = 6.283185307, ROW = 4 * CELL;
  const PITCH = 1.65, TOP = 0.75, SEATS = 1.62;            // from one counter to the next; how high its top is; the width of three seats in a row
  const WHITE = [0.92, 0.92, 0.90], BLACK = [0.045, 0.045, 0.05], STEEL = [0.74, 0.76, 0.77], GREY = [0.52, 0.53, 0.54], NAVY = [0.030, 0.042, 0.085], PALE = [0.90, 0.90, 0.87];

  // ---- sectors ----------------------------------------------------------------------------------
  const LETTERS = 'ABCDEFGHJKLMNPRSTUVXZ';
  const DUTY = ['PROTOCOLO GERAL', 'TRIAGEM', 'SEGUNDA VIA', 'CADASTRO', 'CERTIDÕES', 'TRIBUTOS', 'DÍVIDA ATIVA', 'RECURSOS', 'OUVIDORIA', 'ARQUIVO GERAL', 'HABILITAÇÃO', 'IDENTIFICAÇÃO', 'JUNTA MILITAR', 'PERÍCIA', 'ALVARÁS', 'TAXAS E MULTAS', 'AUTENTICAÇÃO', 'FIRMA E LETRA', 'PENDÊNCIAS', 'BIOMETRIA', 'HABITAÇÃO', 'VISTORIA', 'AGENDAMENTO', 'ACHADOS E PERDIDOS', 'INFORMAÇÕES', 'DESPACHO', 'REVISÃO', 'ENCAMINHAMENTOS', 'BAIXA DE DÉBITOS', 'RETIFICAÇÃO'];
  function sector(bx, bz, s) {
    const h = hash(bx * 8 + s, bz, BR.getSeed() + 5100);
    return { bx, bz, s, key: bx + ',' + bz + ',' + s, letter: LETTERS[mod(bx + 9, LETTERS.length)], code: LETTERS[mod(bx + 9, LETTERS.length)] + '-' + String(mod(bz + 47, 100)).padStart(2, '0'), duty: DUTY[h % DUTY.length], down: hash01(bx * 8 + s, bz, BR.getSeed() + 5101) < 0.08, h };   // down: its computers have failed, nobody is called there
  }

  // ---- what stands where ------------------------------------------------------------------------
  // Fluorescent lamps in rows, some of them dead
  function lamps(L, rng, r) {
    const c = BR.PLACES[Z.BUREAU].light, P = BR.OFFICE[r.style], ax = r.ax, lofty = r.n > 1 && r.last;
    BR.eachCell(L, r, (x, z) => {
      const h = L.cel[x + z * N], u = ax ? z : x, v = ax ? x : z; if (h === HIGH || (r.area > 2 && (u + (v >> 1)) % 2) || (r.style === 2 && r.area > 80 && (v & 3) === 2)) return;
      const cx = x % BR.N, cz = z % BR.N, on = rng.chance(r.light === 'dim' ? 0.4 : 0.94), flick = on && r.n === 1 && cx > 1 && cx < 6 && cz > 1 && cz < 6 && rng.chance(0.03) ? 1 : 0;   // flickering light must not reach a neighbouring chunk
      L.lamps.push({ room: r.id, kind: 'tray', x: (x + 0.5) * CELL, z: (z + 0.5) * CELL, y: h, ax, on: on ? 1 : 0, flick, buzz: flick ? Math.max(0.7, r.hum) : on && rng.chance(0.4) ? r.hum * rng.range(0.5, 1.1) : 0, hw: ax ? 0.17 : 0.62, hd: ax ? 0.62 : 0.17, show: 0.42, c, i: (h > 4 ? 2.5 : 1.75) * (r.area < 3 ? 0.6 : 1), reach: h > 4 ? 14 : 10.5, lofty });
    });
  }

  const AIM = [[0, 1], [1, 0], [0, -1], [-1, 0]], turnOf = n => Math.atan2(n[0], n[1]);
  // Rooms too small for counters: what goes on in them
  const useOf = (L, r) => { const q = hash01(L.bx * 37 + r.id, L.bz * 5 + L.s, BR.getSeed() + 5110); return Math.min(r.w, r.d) === 1 && Math.max(r.w, r.d) > 2 ? 'hallway' : q < 0.4 ? 'archive' : q < 0.72 ? 'desks' : 'seats'; };

  function open(L) {
    const own = L.rooms.filter(r => !r.well && r.k === 0), main = own.slice().sort((a, b) => b.area - a.area)[0] || null, O = L.bureau = { sector: sector(L.bx, L.bz, L.s), main, items: [], desks: [], boards: [], signs: [], hung: [], posters: [], blinds: [], floor: [], tall: [], full: [] };
    // What must stay free: stairwells and the floor before their doors
    for (const w of L.rooms) if (w.well) { const [x, z] = BR.doorstep(w); O.full.push({ x0: Math.min(w.x0, x) * CELL - 0.3, z0: Math.min(w.z0, z) * CELL - 0.3, x1: Math.max(w.x1, x + 1) * CELL + 0.3, z1: Math.max(w.z1, z + 1) * CELL + 0.3 }); }
    return O;
  }

  function dress(L, rng, r) {
    const kit = BR.kit, O = L.bureau || open(L), here = O.sector, at_ = r.style; if (r.cols) for (const p of kit.columns(L, r)) O.full.push({ x0: p.x - p.s - 0.1, x1: p.x + p.s + 0.1, z0: p.z - p.s - 0.1, z1: p.z + p.s + 0.1 });
    const X0 = r.x0 * CELL, X1 = r.x1 * CELL, Z0 = r.z0 * CELL, Z1 = r.z1 * CELL, doors = [];
    const clear = (b, m = 0) => b.x0 >= X0 + 0.24 && b.x1 <= X1 - 0.24 && b.z0 >= Z0 + 0.24 && b.z1 <= Z1 - 0.24 && O.full.every(q => b.x1 + m <= q.x0 || b.x0 - m >= q.x1 || b.z1 + m <= q.z0 || b.z0 - m >= q.z1);
    const box = (x, z, n, w, d) => (n[0] ? { x0: x - d / 2, x1: x + d / 2, z0: z - w / 2, z1: z + w / 2 } : { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
    // Puts a thing somewhere if there is room for it. n: which way its front looks; w, d: how much floor it takes; h: how high it stands in the way
    const put = (kind, x, z, n, w, d, h, o) => { const b = box(x, z, n, w, d); if (!clear(b, o && o.gap)) return null; const q = Object.assign({ kind, x, z, a: turnOf(n), n, seed: rng.f() }, o); O.items.push(q); O.full.push(b); if (h) kit.solid(L, Object.assign({}, b, { y1: h })); return q; };

    // ---- the doors, and what is written over them
    for (let z = r.z0; z < r.z1; z++) for (let x = r.x0; x < r.x1; x++) if (L.cell[x + z * N] === r.id && !L.cv[x + z * N]) for (let d = 0; d < 4; d++) {
      const t = kit.edge(L, x, z, d); if (!PASS[t] || t === E.OPEN) continue; const f = kit.face(d, x, z, 1), a = BR.acrossOf(L, x, z, d); doors.push(f); if (r.k === 0) O.full.push(f.rect(-1.25, 1.25, -0.3, 2.3));
      if (a.r.well) continue; const y = t === E.WIDE ? Math.min(2.5, Math.min(r.ceil, a.r.ceil) - 0.35) : 2.2, q = { f, y: y + 0.07, r: r.id, style: r.style };
      if (a.B !== L) { const o = sector(a.B.bx, a.B.bz, L.s); O.signs.push(Object.assign(q, { top: 'SETOR ' + o.code, sub: o.duty })); }
      else if (r.k === 0 && a.r.area <= 8) { const u = useOf(L, a.r); if (u !== 'hallway' && rng.chance(0.7)) O.signs.push(Object.assign(q, { top: { archive: 'ARQUIVO', desks: 'SALA ' + (L.s + 1) + String(a.r.id + 1).padStart(2, '0'), seats: 'ESPERA' }[u] })); }
    }
    if (r.steps) { const b = BR.flightBox(r).all; O.full.push({ x0: b.x0 * SUBM - 1.3, x1: b.x1 * SUBM + 1.3, z0: b.z0 * SUBM - 1.3, z1: b.z1 * SUBM + 1.3 }); }
    if (r.k > 0) return;

    // One place at a counter: the desk, who sits behind it and who sits before it, and its number. One can climb over it
    const desk = (x, z, n, o) => {
      const b = box(x, z, n, PITCH, 0.74); if (!clear(b) || !clear(box(x + n[0] * 0.95, z + n[1] * 0.95, n, PITCH, 0.9))) return false; O.full.push(b); const no = O.desks.length + 1;
      kit.solid(L, Object.assign({}, b, { y1: TOP - 0.14, perch: box(x, z, n, PITCH - 0.1, 0.64) })); L.walks.push(Object.assign({}, b, { y0: TOP, y1: TOP, dir: 0, kind: 'perch', perch: true, room: r.id, solid: true, t: 0.14, guard: false, on: 'tile' }));
      const closed = rng.chance(0.12); O.items.push({ kind: 'desk' + r.style, x, z, a: turnOf(n), n, seed: rng.f(), no, closed, sign: r.style, lid: r.ceil }); O.desks.push({ no, closed, x: x + n[0] * 0.95, z: z + n[1] * 0.95, dx: x, dz: z, n, room: r.id });
      const jig = () => rng.range(-0.12, 0.12); if (rng.chance(0.8)) { const c = put('chair' + r.style, x - n[1] * jig() + n[0] * (0.92 + jig()), z + n[0] * jig() + n[1] * (0.92 + jig()), [-n[0], -n[1]], 0.5, 0.5, 0); if (c) { c.a += rng.range(-0.5, 0.5); kit.round(L, c.x, c.z, 0.21, 0, 0.8); } }
      if (rng.chance(0.85)) { const c = put('swivel', x - n[0] * (0.80 + jig()), z - n[1] * (0.80 + jig()), n, 0.5, 0.5, 0); if (c) { c.a += rng.range(-1.2, 1.2); kit.round(L, c.x, c.z, 0.20, 0, 0.8); } }
      return true;
    };
    const seats = (x, z, n) => put('seats' + r.style, x, z, n, SEATS, 0.56, 0.8);
    const board = (x, z, y, n, wall) => { O.boards.push({ x, z, y, n, a: turnOf(n), wall, lid: r.ceil }); };

    const along = r.ax ? [0, 1] : [1, 0], over = r.ax ? [1, 0] : [0, 1], P = (u, v) => (r.ax ? [v, u] : [u, v]), back = v => [-v[0], -v[1]], u0 = r.ax ? r.z0 : r.x0, u1 = r.ax ? r.z1 : r.x1, v0 = r.ax ? r.x0 : r.z0, v1 = r.ax ? r.x1 : r.z1;
    const before = O.desks.length;

    if (r.area > 80) {                                     // a great hall: rows of counters one behind the other, with seats between them, and an aisle across in the middle
      const parts = [[u0 + 1.15, Math.min(7.45, u1 - 1.15)], [Math.max(8.55, u0 + 1.15), u1 - 1.15]].filter(q => q[1] - q[0] > 1.4); let counters = 0;
      for (let i = 0; i < 4; i++) {
        if (4 * i < v0 || 4 * i + 4 > v1) continue; const e = i * ROW, mid = e + ROW / 2, dice = rng.f(), use = !counters && i >= 1 || dice < 0.50 ? 'double' : dice < 0.78 ? 'single' : dice < 0.93 ? 'wait' : 'queue'; if (use !== 'wait' && use !== 'queue') counters++;
        const ones = [1, -1], side = rng.pick(ones), sides = use === 'double' ? ones : use === 'single' ? [side] : [];
        for (const [a, b] of parts) {
          const n = Math.floor((b - a) * CELL / PITCH), s0 = ((a + b) * CELL - n * PITCH) / 2, um = (a + b) * CELL / 2;
          for (const sg of sides) {
            const nn = sg > 0 ? over : back(over); let any = 0; for (let j = 0; j < n; j++) { const [x, z] = P(s0 + (j + 0.5) * PITCH, mid + sg * 1.5); if (desk(x, z, nn)) any++; }
            if (any) { const [x, z] = P(um, mid + sg * (r.style === 2 ? 1.5 : 0.95)); board(x, z, r.style === 2 ? 3.62 : r.ceil - 0.62, nn); }
          }
          if (use === 'single') for (let j = 0; j < Math.floor((b - a) * CELL / 1.2); j++) { const [x, z] = P(a * CELL + (j + 0.5) * 1.2, mid - side * 0.75), q = put('screen', x, z, side > 0 ? back(over) : over, 1.2, 0.08, 2.1); if (q) { O.tall.push(box(x, z, over, 1.2, 0.08)); if (rng.chance(0.16)) O.posters.push({ x: x - over[0] * side * 0.05, z: z - over[1] * side * 0.05, n: side > 0 ? back(over) : over, y: 1.45, id: poster(rng) }); } }
          if (use === 'wait') { const dir = rng.pick(ones), nn = dir > 0 ? along : back(along), k = Math.floor((b - a) * CELL / 1.5); for (let j = 0; j < k; j++) for (const v of [2.9, 4.65, 9.75, 11.5]) if (rng.chance(0.9)) { const [x, z] = P(a * CELL + (j + 0.6) * 1.5, e + v); seats(x, z, nn); } const [x, z] = P(dir > 0 ? b * CELL + 0.4 : a * CELL - 0.4, mid); board(x, z, r.ceil - (r.style === 2 ? 1.5 : 0.62), back(nn)); }
          if (use === 'queue') { const [x, z] = P(um, mid); queue(x, z); }
          if (use !== 'wait') for (const [v, nn] of [[e + 1.05, over], [e + ROW - 1.05, back(over)]]) for (let u = a * CELL + 0.9; u < b * CELL - 0.8; u += 1.95) if (rng.chance(0.86)) { const [x, z] = P(u, v); seats(x, z, nn); }
          if (use === 'single') for (let u = a * CELL + 0.9; u < b * CELL - 0.8; u += 1.95) if (rng.chance(0.5)) { const [x, z] = P(u, mid - side * 1.25); if (rng.chance(0.6)) seats(x, z, side > 0 ? back(over) : over); else put('shelf' + rng.int(3), x, z, side > 0 ? back(over) : over, 1.0, 0.42, 2.0); }
        }
        // Where a hall goes on in the next sector hangs a sign: whose sector begins there, on both of its sides
        for (const [u, d] of [[0, r.ax ? 2 : 0], [N, r.ax ? 3 : 1]]) { if (u ? u1 < N : u0 > 0) continue; const [cx, cz] = r.ax ? [4 * i + 1, u ? N - 1 : 0] : [u ? N - 1 : 0, 4 * i + 1]; if (L.cell[cx + cz * N] !== r.id || kit.edge(L, cx, cz, d) !== E.OPEN) continue; const f = kit.face(d, cx, cz, 1), a = BR.acrossOf(L, cx, cz, d), o = sector(a.B.bx, a.B.bz, L.s), [x, z] = f.at(-1.0, 0.25); O.hung.push({ x, z, n: [f.nx, f.nz], y: Math.min(r.ceil - 0.45, 3.0), lid: r.ceil, top: 'SETOR ' + o.code, sub: o.duty, back: 'SETOR ' + here.code, bsub: here.duty, w: 2.3 }); }
      }
      for (const d of r.ax ? [0, 1] : [2, 3]) for (const m of [4, 12]) { const c = d & 1 ? N - 1 : 0, [cx, cz] = r.ax ? [c, m] : [m, c]; if (cx < r.x0 || cx >= r.x1 || cz < r.z0 || cz >= r.z1 || L.cell[cx + cz * N] !== r.id || kit.edge(L, cx, cz, d) !== E.OPEN) continue; const f = kit.face(d, cx, cz, 1), a = BR.acrossOf(L, cx, cz, d), o = sector(a.B.bx, a.B.bz, L.s), [x, z] = f.at(0, 0.25); O.hung.push({ x, z, n: [f.nx, f.nz], y: Math.min(r.ceil - 0.45, 3.0), lid: r.ceil, top: 'SETOR ' + o.code, sub: o.duty, back: 'SETOR ' + here.code, bsub: here.duty, w: 2.3 }); }
    } else if (r.area >= 9 && Math.min(r.w, r.d) >= 3) {   // counters along one wall, and seats that look at them
      const list = kit.runs(L, r).filter(f => f.n >= 2 && kit.free(L, f)).sort((a, b) => b.n - a.n || a.d - b.d), f = list[0]; if (f) {
        const n = Math.min(12, Math.floor((f.len - 1.6) / PITCH)), nn = [f.nx, f.nz], deep = (f.d < 2 ? r.w : r.d) * CELL - 0.4; let any = 0; for (let j = 0; j < n; j++) { const [x, z] = f.at((j - (n - 1) / 2) * PITCH, 2.35); if (desk(x, z, nn)) any++; }
        kit.claim(L, f); if (any) { const [x, z] = f.at(0, 0.02); board(x, z, Math.min(r.ceil - 0.6, 2.62), nn, true); if (f.len > 14) for (const k of [-1, 1]) { const [x1_, z1_] = f.at(k * f.len * 0.33, 0.02); board(x1_, z1_, Math.min(r.ceil - 0.6, 2.62), nn, true); } }
        if (r.style > 0) for (let i = 0; i < f.n; i++) O.blinds.push({ f: kit.face(f.d, f.d < 2 ? f.x : f.x + i, f.d < 2 ? f.z + i : f.z, 1), low: r.style === 1 ? 0.05 : 1.2, high: Math.min(r.ceil - 0.18, 3.35), r: r.id });
        for (let o = 5.5; o < deep - 1.4; o += 1.5) for (let u = -f.len / 2 + 1.7; u <= f.len / 2 - 1.6; u += 1.95) if (Math.abs(u) > 0.8 || f.len < 9) if (rng.chance(0.85)) { const [x, z] = f.at(u, o); seats(x, z, back(nn)); }
      }
    } else {                                               // the small ones behind
      const use = useOf(L, r), walls = kit.runs(L, r).filter(f => kit.free(L, f));
      if (use === 'hallway') { const f = walls.filter(f => f.n > 1).sort((a, b) => b.n - a.n)[0]; if (f) for (let u = -f.len / 2 + 1.1; u < f.len / 2 - 0.9; u += 2.1) if (rng.chance(0.72)) { const [x, z] = f.at(u, 0.42); seats(x, z, [f.nx, f.nz]); } }
      else if (use === 'archive') { for (const f of walls) { const n = Math.floor((f.len - 0.1) / 1.02); for (let j = 0; j < n; j++) { const [x, z] = f.at((j - (n - 1) / 2) * 1.02, 0.28); put('shelf' + rng.int(3), x, z, [f.nx, f.nz], 1.0, 0.42, 2.0); } if (n > 0) kit.claim(L, f); } for (let i = r.area; i > 0; i--) { const x = lerp(X0 + 0.6, X1 - 0.6, rng.f()), z = lerp(Z0 + 0.6, Z1 - 0.6, rng.f()); put('boxes', x, z, AIM[rng.int(4)], 0.5, 0.45, 0.9, { gap: 0.75 }); } }
      else if (use === 'desks') { for (let i = r.area * 3; i > 0; i--) { const n = AIM[rng.int(4)], x = lerp(X0 + 1.1, X1 - 1.1, rng.f()), z = lerp(Z0 + 1.1, Z1 - 1.1, rng.f()); if (!clear(box(x, z, n, 2.4, 2.4))) continue; const q = put('lone', x, z, n, 1.4, 0.7, TOP); if (q) { const c = put('swivel', x - n[0] * 0.72, z - n[1] * 0.72, n, 0.5, 0.5, 0); if (c) { c.a += rng.range(-1.4, 1.4); kit.round(L, c.x, c.z, 0.2, 0, 0.8); } } } for (const f of walls) if (rng.chance(0.5)) { const [x, z] = f.at(rng.range(-0.3, 0.3) * f.len, 0.28); put('shelf' + rng.int(3), x, z, [f.nx, f.nz], 1.0, 0.42, 2.0); } }
      else for (const f of walls) for (let u = -f.len / 2 + 1.0; u < f.len / 2 - 0.8; u += 1.8) { const [x, z] = f.at(u, 0.42); seats(x, z, [f.nx, f.nz]); }
    }

    // A zigzag of posts and belts for a queue that has gone home, and the desk it led to
    function queue(x, z) { const o = P(0, 0), a = along, b = over; for (let k = 0; k < 4; k++) for (let j = 0; j < 4; j++) { const u = (j - 1.5) * 1.5 + (k & 1 ? 0.75 : -0.75), v = (k - 1.5) * 1.3, X = x + a[0] * u + b[0] * v, Q = z + a[1] * u + b[1] * v; const q = put('post', X, Q, r.ax ? [1, 0] : [0, 1], 0.3, 0.3, 0); if (q) { q.belt = j < 3; kit.round(L, X, Q, 0.06, 0, 1); if (j < 3) kit.solid(L, Object.assign(box(X + a[0] * 0.75, Q + a[1] * 0.75, r.ax ? [1, 0] : [0, 1], 1.4, 0.05), { y0: 0.4, y1: 0.95, rail: true })); } } return o; }

    // ---- the hall where one takes a ticket
    // Somewhere on the floor with room all round, as near as can be to one of the places asked for. gap: how much must be free on every side
    const spot = (w, d, gap, near, reach = 99) => { let best = null, bd = reach; const m = 0.3 + gap + Math.max(w, d) / 2; for (let z = Z0 + m; z <= Z1 - m; z += 0.6) for (let x = X0 + m; x <= X1 - m; x += 0.6) { const q = near.reduce((v, p) => Math.min(v, Math.hypot(p[0] - x, p[1] - z)), 1e9); if (q >= bd) continue; const n = AIM[0], b = box(x, z, n, w, d); if (!clear(b, gap)) continue; bd = q; best = [x, z]; } return best; };
    const middle = [(X0 + X1) / 2, (Z0 + Z1) / 2], ways = doors.length ? doors.map(f => f.at(0, 4.2)) : [middle];
    if (r === O.main) {
      if (O.desks.length === before) { let p = null; for (const g of [1.3, 0.9, 0.6]) if ((p = p || spot(PITCH, 2.4, g, [middle]))) break; if (p) for (const n of AIM) if (desk(p[0], p[1], n)) { board(p[0] - n[0] * 0.5, p[1] - n[1] * 0.5, Math.min(r.ceil - 0.6, 2.7), n); break; } }   // no wall and no row to put one at: a single counter in the middle
      const many = r.area > 80 ? 2 : 1; for (let i = 0; i < many; i++) { let p = null; for (const g of [1.1, 0.8, 0.5, 0.35]) if ((p = p || spot(0.5, 0.5, g, i ? [P((u0 + u1) / 2 * CELL, (v0 + v1) / 2 * CELL + ROW)] : ways))) break; if (!p) break; const to = [middle[0] - p[0], middle[1] - p[1]], n = i || !doors.length ? AIM[rng.int(4)] : (g => [-g.nx, -g.nz])(doors.slice().sort((a, b) => Math.hypot(a.at(0, 4.2)[0] - p[0], a.at(0, 4.2)[1] - p[1]) - Math.hypot(b.at(0, 4.2)[0] - p[0], b.at(0, 4.2)[1] - p[1]))[0]), look = n[0] || n[1] ? n : [Math.sign(to[0]) || 1, 0], robot = (here.h >>> 9) % 7 === 0;
        put(robot ? 'robot' : 'totem', p[0], p[1], look, 0.5, 0.5, 1.5, { lid: r.ceil, style: r.style }); (L.totems = L.totems || []).push({ x: p[0], z: p[1], n: look, down: here.down, robot }); }
      for (let i = r.area > 30 ? 2 : 1; i > 0; i--) { const p = spot(0.95, 0.5, 0.75, i > 1 ? [middle] : ways); if (p) { const n = AIM[rng.int(4)], q = put('guide', p[0], p[1], n, 0.95, 0.42, 2.1); if (q) { O.tall.push(box(p[0], p[1], n, 0.95, 0.42)); q.list = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => ({ to: [a, b], sec: sector(L.bx + a, L.bz + b, L.s) })); } } }
    }
    if (r.area >= 9) {
      const bare = kit.runs(L, r).filter(f => kit.free(L, f)).flatMap(f => Array.from({ length: f.n }, (_, i) => kit.face(f.d, f.d < 2 ? f.x : f.x + i, f.d < 2 ? f.z + i : f.z, 1)));
      const corner = Math.max(1, Math.round(r.area / 22)); for (let i = 0; i < corner; i++) { const p = spot(0.6, 0.6, 0.3, [[lerp(X0, X1, rng.f()), lerp(Z0, Z1, rng.f())]], 9); if (p) { const q = put('palm', p[0], p[1], AIM[0], 0.55, 0.55, 0); if (q) { q.a = rng.f() * TAU; kit.round(L, p[0], p[1], 0.27, 0, 0.7); } } }
      const sun = r.look >> 8 & 3; for (const f of bare) {   // windows on one side of a whole district, behind blinds; on the other walls whatever has been put up over the years
        if (!kit.free(L, f)) continue; const v = rng.f(), nn = [f.nx, f.nz], [x, z] = f.at(0);
        if (f.d === sun && r.style < 2) { kit.claim(L, f); O.blinds.push({ f, low: r.style === 1 ? 0.05 : 0.95, high: Math.min(r.ceil - 0.18, 3.35), r: r.id }); }
        else if (v < 0.16) { kit.claim(L, f); O.posters.push({ x, z, n: nn, y: 1.5, id: poster(rng) }); }
        else if (v < 0.24) { const q = put('mural', ...f.at(0, 0.3), nn, 1.9, 0.12, 0); if (q) { kit.claim(L, f); q.x = x; q.z = z; } }
        else if (v < 0.32) { kit.claim(L, f); O.items.push({ kind: 'fan', x, z, y: Math.min(2.35, r.ceil - 0.6), a: turnOf(nn), n: nn, seed: rng.f() }); }
        else if (v < 0.38) { if (put('cooler', ...f.at(rng.range(-0.8, 0.8), 0.5), nn, 0.4, 0.42, 1.2)) kit.claim(L, f); }
        else if (v < 0.44) { const [a, b] = f.at(0.2, 0.36), q = put('fire', a, b, nn, 0.3, 0.2, 0); if (q) { kit.claim(L, f); kit.round(L, a, b, 0.12, 0, 1.2); O.floor.push({ id: 'patch', x: a, z: b, n: nn, w: 0.95, h: 0.95, tint: [1.0, 0.75, 0.05] }, { id: 'patch', x: a, z: b, n: nn, w: 0.78, h: 0.78, tint: [0.95, 0.10, 0.45] }); } }
        else if (v < 0.52 && r.style !== 2) { for (let j = -1; j < 2; j++) put('shelf' + rng.int(3), ...f.at(j * 1.02, 0.5), nn, 1.0, 0.42, 2.0); kit.claim(L, f); }
      }
      // A blue band stuck to the floor, with an arrow, from the door towards the counters
      if (r.style === 1 && O.desks.length > before && doors.length) { const f = rng.pick(doors), [x, z] = f.at(0, 1.6); O.floor.push({ id: 'patch', x, z, n: [f.nx, f.nz], w: 1.25, h: 2.6, tint: [0.10, 0.20, 0.62] }, { id: 'arrow', x, z, n: [f.nx, f.nz], w: 0.62, h: 1.35, tint: over_([0.10, 0.20, 0.62], [0.98, 0.98, 1.0]) }); }
    }
    for (const b of O.blinds) if (b.r === r.id && !b.lit) { b.lit = true; kit.glow(L, r, b.f, 0, (b.low + b.high) / 2, { c: [1.0, 1.02, 1.05], i: 0.55, reach: 8, hw: 1.2, hd: 1.2 }); }
  }
  const POSTERS = ['contempt', 'first', 'smile_', 'copies', 'hours', 'forms', 'silence', 'queue'], poster = rng => POSTERS[rng.int(POSTERS.length)];
  // What the drawing on a coloured ground has to be multiplied by to come out in another colour: [r, g, b, gain]
  const over_ = (from, to) => { const k = to.map((v, i) => v / Math.max(from[i], 0.02)), g = clamp(Math.max(...k) / 1.2 - 1, 0, 7.9); return [...k.map(v => v / (1 + g)), g]; };

  // In Level 0 too there is a machine now and then, all alone against a wall, and it works. One is always near the start
  function stray(L) {
    if (BR.getLevel()) return; const home = !L.bx && !L.bz && L.s === BR.START, rng = new Rng(hash(L.bx * 8 + L.s, L.bz, BR.getSeed() + 5150)); if (!home && !rng.chance(0.07)) return;
    const kit = BR.kit, all = L.rooms.filter(r => r.theme === Z.YELLOW && !r.well && r.k === 0 && !r.dawn && !r.saturn && r.light !== 'black' && r.kind !== 'tunnel' && r.kind !== 'maze').flatMap(r => kit.runs(L, r).filter(f => kit.free(L, f)).map(f => ({ r, f })));
    for (let t = 0; t < 40 && all.length; t++) {
      const { r, f } = rng.pick(all), u = rng.range(-1, 1) * Math.max(0, f.len / 2 - 0.9), [x, z] = f.at(u, 0.42); if (L.solids.some(s => x > s.x0 - 0.9 && x < s.x1 + 0.9 && z > s.z0 - 0.9 && z < s.z1 + 0.9) || L.pillars.some(p => Math.hypot(p.x - x, p.z - z) < p.s + 1.2) || L.walks.some(w => x > w.x0 - 1 && x < w.x1 + 1 && z > w.z0 - 1 && z < w.z1 + 1) || L.props.some(p => Math.hypot(p.x - x, p.z - z) < 0.9)) continue;
      const n = [f.nx, f.nz]; (L.totems = L.totems || []).push({ x, z, n, stray: true, room: r.id }); kit.solid(L, { x0: x - 0.25, x1: x + 0.25, z0: z - 0.25, z1: z + 0.25, y1: 1.5 }); return;
    }
  }

  // Where to stand in a sector to see something of it: a free spot in its hall, and the way to look
  function stand(L) {
    const O = L.bureau, r = O && O.main; if (!r) return null; const C = CELL, free = [], X = L.bx * N, Q = L.bz * N;
    for (let z = r.z0 * C + 1.2; z < r.z1 * C - 1; z += 1.2) for (let x = r.x0 * C + 1.2; x < r.x1 * C - 1; x += 1.2) if (O.full.every(b => x < b.x0 - 0.5 || x > b.x1 + 0.5 || z < b.z0 - 0.5 || z > b.z1 + 0.5)) free.push([x, z]);
    const blocked = (x, z) => O.tall.some(b => x > b.x0 - 0.1 && x < b.x1 + 0.1 && z > b.z0 - 0.1 && z < b.z1 + 0.1); let best = null, top = -1e9; const rng = new Rng(L.bx * 31 + L.bz * 7 + L.s + 5);
    for (let k = 0; k < Math.min(free.length, 70); k++) {
      const [x, z] = free[rng.int(free.length)]; for (let i = 0; i < 16; i++) {
        const a = i / 16 * TAU + 0.18; let v = 0; for (const o of [-0.6, -0.3, 0, 0.3, 0.6]) { const sx = -Math.sin(a + o), sz = -Math.cos(a + o); let d = 0.4, gx = Math.floor(x / C), gz = Math.floor(z / C); for (; d < 40; d += 0.6) { const px = x + sx * d, pz = z + sz * d, hx = Math.floor(px / C), hz = Math.floor(pz / C); if ((hx !== gx && BR.edgeW(X + Math.max(gx, hx), Q + gz, L.s) === E.WALL) || (hz !== gz && BR.edgeN(X + hx, Q + Math.max(gz, hz), L.s) === E.WALL) || blocked(px, pz)) break; gx = hx; gz = hz; } v += Math.sqrt(d); }
        for (const q of O.items) { const dx = q.x - x, dz = q.z - z, f = -dx * Math.sin(a) - dz * Math.cos(a), s = Math.abs(dx * Math.cos(a) - dz * Math.sin(a)); if (f < 0.3 || s > f * 0.8 + 0.4) continue; if (f < 2.2) v -= /totem|robot|guide|shelf|screen/.test(q.kind) ? 6 : 1.4; else if (q.no && f < 16) v += 0.32; else if (f < 9 && /totem|robot/.test(q.kind)) v += 2.2; }
        for (const q of O.boards) { const dx = q.x - x, dz = q.z - z, f = -dx * Math.sin(a) - dz * Math.cos(a), s = Math.abs(dx * Math.cos(a) - dz * Math.sin(a)); if (f > 3 && f < 14 && s < f * 0.6 && q.n[0] * dx + q.n[1] * dz < 0) v += 1.4; }
        if (v > top) { top = v; best = { x: L.bx * SIDE + x, z: L.bz * SIDE + z, s: L.s, yaw: a }; }
      }
    }
    return best;
  }

  // ---- letters ----------------------------------------------------------------------------------
  // Everything written in the offices is set from the letters on the second sheet of drawings (paint.js): cells of 100 by 120
  // pixels, twenty to a row, 96 pixels to the em. WIDE: how far each one moves on, in thousandths of an em
  const WIDE = { ' ': 278, A: 722, B: 722, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 556, K: 722, L: 611, M: 833, N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611, U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611, Á: 722, À: 722, Â: 722, Ã: 722, Ç: 722, É: 667, Ê: 667, Í: 278, Ó: 778, Ô: 778, Õ: 778, Ú: 722, '.': 278, ',': 278, ':': 333, '-': 333, '/': 278, 'º': 365, 'ª': 370, '!': 333, '?': 611, '$': 556, '%': 889, '+': 584, '(': 333, ')': 333, '→': 1000, '←': 1000, '↑': 1000, '↓': 1000 };
  for (const c of '0123456789') WIDE[c] = 556; const ORDER = Object.keys(WIDE).filter(c => c !== ' ');
  const LETTER = BR.LETTER = { order: ORDER, wide: WIDE, at: i => [(i % 20) * 102 + 2, 2048 + 8 + Math.floor(i / 20) * 124], em: 96, left: 10, base: 92, w: 100, h: 120 }, index = new Map(ORDER.map((c, i) => [c, i]));
  const width = (s, h) => { let w = 0; for (const c of s) w += (WIDE[c] || 556) / 1000; return w * h / 0.716; };
  // s on the wall f, its capitals h high, standing on y. side: -1 begins at u, 0 has its middle there, 1 ends there; most: no wider than this. tint: as over_ gives it
  function write(m, f, s, u, y, h, o, tint, side = 0, most) {
    const w = width(s, h), k = most && w > most ? most / w : 1, hh = k < 0.72 ? h * k / 0.72 : h, sq = k < 0.72 ? 0.72 : k, em = hh / 0.716, all = w * hh / h * sq; let x = u - all * (side + 1) / 2; m.mat(0, tint.slice(0, 3), tint[3] || 0);
    for (const c of s) { const adv = (WIDE[c] || 556) / 1000 * em * sq, i = index.get(c); if (i !== undefined) { const [cx, cy] = LETTER.at(i), p = em / 96, x0 = x - 6 * p * sq, x1 = x + adv + 6 * p * sq, a = (cx + LETTER.left - 6) / 2048, b = (cx + LETTER.left + (WIDE[c] || 556) * 0.096 + 6) / 2048; m.card(f.p(x0, y - (LETTER.h - LETTER.base) * p, o), f.v(x1 - x0, 0, 0), [0, LETTER.h * p, 0], f.n, [a, (cy + LETTER.h) / 2048, b, cy / 2048]); } x += adv; }
  }

  // ---- models, made once ------------------------------------------------------------------------
  const mesh = q => { const n = []; for (let k = 0; k < q.p.length / 3; k++) n.push(q.n[k * 4] / 127, q.n[k * 4 + 1] / 127, q.n[k * 4 + 2] / 127); return { p: q.p, n, uv: q.t, sh: Array.from({ length: q.p.length / 3 }, (_, k) => q.c[k * 4 + 3] / 255), i: q.i }; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
  // A cushion, a shell, a board with round corners: a slab round c, w along u, h across it, t thick, its face towards n. e: 2 an ellipse, more: ever squarer
  // what: 'top' the face alone, 'both' faces, 'rim' the edge and, if the face alone was drawn before, the underside; nothing: all of it
  function pad(g, c, u, n, w, h, t, e = 4, K = 10, what = '') {
    n = unit(n); u = unit(u); const v = cross(n, u), q = x => Math.sign(x) * Math.pow(Math.abs(x), 2 / e), P = (i, o) => { const a = i / K * TAU, p = q(Math.cos(a)) * w / 2, r = q(Math.sin(a)) * h / 2; return [0, 1, 2].map(k => c[k] + u[k] * p + v[k] * r + n[k] * o); }, R = i => { const a = i / K * TAU; return unit([0, 1, 2].map(k => u[k] * Math.cos(a) / w + v[k] * Math.sin(a) / h)); }, uv = p => { const d = p.map((x, k) => x - c[k]); return [d[0] * u[0] + d[1] * u[1] + d[2] * u[2], d[0] * v[0] + d[1] * v[1] + d[2] * v[2]]; };
    for (const s of what === 'top' ? [1] : what === 'rim' ? [] : what === 'under' ? [-1] : [1, -1]) { const o = s * t / 2, C = c.map((x, k) => x + n[k] * o), N_ = n.map(x => x * s); for (let i = 0; i < K; i += 2) { const a = P(i, o), b = P(i + 1, o), d = P(i + 2, o); g.quad(C, a, b, d, N_, [uv(C), uv(a), uv(b), uv(d)]); } }
    if (!what || what === 'rim' || what === 'under') for (let i = 0; i < K; i++) { const a = R(i), b = R(i + 1); g.quad(P(i, -t / 2), P(i + 1, -t / 2), P(i + 1, t / 2), P(i, t / 2), [a, b, b, a], [[0, 0], [0.05, 0], [0.05, t], [0, t]]); }
  }
  // Many of them of one stuff: list of [c, u, n, w, h, t, e]. flat: they lie, and their undersides matter only from close by
  const pads = (part, layer, tint, flat, list) => { part(layer, tint, {}, g => { for (const [c, u, n, w, h, t, e] of list) pad(g, c, u, n, w, h, t, e, e > 6 ? 16 : 12, flat ? 'top' : 'both'); }); part(layer, tint, { fine: true }, g => { for (const [c, u, n, w, h, t, e] of list) pad(g, c, u, n, w, h, t, e, e > 6 ? 16 : 12, flat ? 'under' : 'rim'); }); };
  const X = [1, 0, 0], UP = [0, 1, 0], bothSides = (g, a, b, c, d, n) => { const uv = [[0, 0], [1, 0], [1, 1], [0, 1]]; g.quad(a, b, c, d, n, uv); g.quad(a, b, c, d, n.map(v => -v), uv); };
  const legs = (part, low, spread) => { part(T.PAINT, BLACK, {}, g => { g.box(0, low - 0.05, -0.02, SEATS - 0.16, 0.05, 0.06, 0, 't'); for (const x of [-0.56, 0.56]) { g.box(x, 0.03, -0.02, 0.055, low - 0.06, 0.055, 0, 'tb'); g.box(x, 0, 0, 0.06, 0.035, spread, 0, 'b'); } }); };
  const pc = part => {                                     // screen, keyboard and mouse for whoever sits behind; from the front one sees its back
    part(T.PAINT, BLACK, {}, g => { g.box(-0.34, TOP + 0.10, -0.06, 0.50, 0.31, 0.035); g.box(-0.34, TOP, -0.03, 0.05, 0.14, 0.03); g.box(-0.34, TOP, -0.05, 0.22, 0.012, 0.16); }); part(T.PAINT, [0.50, 0.70, 1.0], { glow: 2.0, mode: 3 }, g => g.quad([-0.57, TOP + 0.12, -0.079], [-0.11, TOP + 0.12, -0.079], [-0.11, TOP + 0.39, -0.079], [-0.57, TOP + 0.39, -0.079], [0, 0, -1], [[0, 0], [1, 0], [1, 1], [0, 1]]));
    part(T.PAINT, [0.10, 0.10, 0.11], { fine: true }, g => { g.box(-0.34, TOP, -0.24, 0.42, 0.018, 0.13); g.box(-0.05, TOP, -0.24, 0.05, 0.025, 0.09); });
  };
  const chair = (part, seat, shell, frame, wood) => {      // for those who have been called: two pads on a frame of one bent tube
    const lay = wood ? T.WOOD : T.PLUSH; pads(part, lay, seat, true, [[[0, 0.45, 0.02], X, [0, 1, 0.04], 0.45, 0.43, wood ? 0.018 : 0.06, wood ? 6 : 4]]); pads(part, wood ? T.WOOD : T.PAINT, shell, false, [[[0, 0.77, -0.22], X, [0, 0.16, 1], 0.43, wood ? 0.24 : 0.40, wood ? 0.016 : 0.04, 4.5]]);
    part(wood ? T.PAINT : frame, wood ? BLACK : STEEL, { fine: true }, g => { for (const k of [-1, 1]) g.tube([[k * 0.21, 0.88, -0.255], [k * 0.21, 0.62, -0.20], [k * 0.21, 0.44, -0.17], [k * 0.22, 0.42, 0.19], [k * 0.22, 0.36, 0.23], [k * 0.23, 0.05, 0.23], [k * 0.23, 0.014, 0.19], [k * 0.23, 0.014, -0.22]], 0.012, 6); g.tube([[-0.23, 0.014, -0.22], [0.23, 0.014, -0.22]], 0.012, 6); });
  };
  const goods = (part, dice) => {                          // on the boards of a shelf
    const r = new Rng(dice), tone = dice === 1 ? [[0.05, 0.20, 0.62], [0.06, 0.24, 0.68], [0.045, 0.17, 0.55]] : dice === 2 ? [[0.55, 0.38, 0.21], [0.60, 0.42, 0.24], [0.50, 0.34, 0.18]] : [[0.62, 0.60, 0.54], [0.42, 0.12, 0.09], [0.12, 0.22, 0.17], [0.55, 0.50, 0.36], [0.10, 0.11, 0.13]];
    for (const near of [false, true]) tone.forEach((t, i) => part(T.PAINT, t, { fine: near }, g => { const q = new Rng(dice * 7); for (let y = 0; y < 5; y++) { let x = -0.46; while (x < 0.40) { const w = dice === 3 ? 0.055 + 0.04 * q.f() : dice === 2 ? 0.30 + 0.05 * q.f() : 0.135, h = (dice === 3 ? 0.28 : 0.27) + 0.04 * q.f(), k = q.int(tone.length), gone = q.f() < 0.10; if (!gone && k === i && x + w < 0.47) { const y0 = 0.10 + y * 0.40, a = x + 0.003, b = x + w - 0.003, z = 0.165 + 0.03 * q.f(), U = [[a, y0], [b, y0], [b, y0 + h], [a, y0 + h]]; if (!near) g.quad([a, y0, z], [b, y0, z], [b, y0 + h, z], [a, y0 + h, z], [0, 0, 1], U); else { g.quad([a, y0 + h, z], [b, y0 + h, z], [b, y0 + h, -0.16], [a, y0 + h, -0.16], UP, U); g.quad([b, y0, z], [b, y0, -0.16], [b, y0 + h, -0.16], [b, y0 + h, z], X, U); g.quad([a, y0, z], [a, y0, -0.16], [a, y0 + h, -0.16], [a, y0 + h, z], [-1, 0, 0], U); } } x += w; } } })); return r;
  };
  const PINNED = (r => Array.from({ length: 9 }, (_, i) => [-0.72 + (i % 5) * 0.36 + (r.f() - 0.5) * 0.06, 1.05 + (i > 4 ? 0.52 : 0) + r.f() * 0.10]))(new Rng(5));   // the sheets on a notice board
  const MODELS = {
    seats0(part) { pads(part, T.PLUSH, [0.20, 0.25, 0.36], true, [-0.54, 0, 0.54].map(x => [[x, 0.44, 0.03], X, [0, 1, 0.03], 0.47, 0.43, 0.075, 3.4])); pads(part, T.PAINT, NAVY, false, [-0.54, 0, 0.54].map(x => [[x, 0.80, -0.235], X, [0, 0.17, 1], 0.43, 0.37, 0.05, 3.0])); part(T.PAINT, BLACK, { fine: true }, g => { for (const x of [-0.54, 0, 0.54]) g.tube([[x, 0.37, -0.10], [x, 0.44, -0.25], [x, 0.72, -0.275]], 0.024, 7); }); legs(part, 0.39, 0.56); },
    seats1(part) { pads(part, T.PLUSH, [0.055, 0.057, 0.063], true, [-0.54, 0, 0.54].map(x => [[x, 0.43, 0.03], X, [0, 1, 0.08], 0.52, 0.45, 0.022, 9])); pads(part, T.PLUSH, [0.055, 0.057, 0.063], false, [-0.54, 0, 0.54].map(x => [[x, 0.72, -0.24], X, [0, 0.24, 1], 0.52, 0.42, 0.020, 7])); part(T.PAINT, BLACK, { fine: true }, g => { for (const x of [-0.81, -0.27, 0.27, 0.81]) g.tube([[x, 0.40, 0.20], [x, 0.39, -0.14], [x, 0.60, -0.235], [x, 0.90, -0.30]], 0.013, 6); }); legs(part, 0.40, 0.60); },
    seats2(part) { part(T.WOOD, [0.80, 0.56, 0.38], {}, g => { for (let i = 0; i < 6; i++) g.box(0, 0.43 - Math.abs(i - 2.5) * 0.004, 0.22 - i * 0.082, SEATS, 0.024, 0.060, 0, 'b'); }); part(T.WOOD, [0.74, 0.51, 0.34], {}, g => { for (let i = 0; i < 4; i++) g.box(0, 0.56 + i * 0.088, -0.255 - i * 0.022, SEATS, 0.064, 0.022); }); part(T.PAINT, BLACK, {}, g => { for (const x of [-0.62, 0.62]) g.tube([[x, 0.012, 0.24], [x, 0.40, 0.22], [x, 0.415, -0.20], [x, 0.012, -0.25]], 0.018, 6); }); part(T.PAINT, BLACK, { fine: true }, g => { for (const x of [-0.62, 0.62]) g.tube([[x, 0.41, -0.20], [x, 0.56, -0.265], [x, 0.90, -0.350]], 0.016, 6); }); },
    chair0(part) { chair(part, [0.045, 0.05, 0.065], BLACK, T.METAL); }, chair1(part) { chair(part, NAVY, NAVY, T.METAL); part(T.PAINT, [0.50, 0.51, 0.52], { fine: true }, g => { for (const k of [-1, 1]) g.tube([[k * 0.25, 0.44, -0.18], [k * 0.27, 0.66, -0.16], [k * 0.27, 0.67, 0.12], [k * 0.25, 0.45, 0.18]], 0.018, 7); }); }, chair2(part) { chair(part, [0.95, 0.56, 0.28], [0.95, 0.56, 0.28], T.METAL, true); },
    swivel(part) { pads(part, T.PLUSH, [0.05, 0.055, 0.075], true, [[[0, 0.47, 0], X, UP, 0.48, 0.46, 0.08, 3.4]]); pads(part, T.PLUSH, [0.05, 0.055, 0.075], false, [[[0, 0.86, -0.23], X, [0, 0.10, 1], 0.43, 0.50, 0.06, 3.2]]); part(T.PAINT, BLACK, { fine: true }, g => { g.tube([[0, 0.08, 0], [0, 0.44, 0]], 0.028, 8); g.tube([[0, 0.42, -0.10], [0, 0.44, -0.28], [0, 0.66, -0.28]], 0.02, 6); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; g.tube([[0, 0.10, 0], [Math.cos(a) * 0.27, 0.065, Math.sin(a) * 0.27]], 0.018, 5); g.sphere(Math.cos(a) * 0.27, 0.03, Math.sin(a) * 0.27, 0.03, 6); } }); },
    desk0(part) {                                          // white, on curved sides, with a scalloped board between one and the next
      part(T.PAINT, [0.90, 0.89, 0.84], {}, g => { g.box(0, TOP - 0.03, 0, PITCH, 0.03, 0.74); g.box(0, 0.22, 0.06, PITCH - 0.08, 0.50, 0.02); for (const k of [-1, 1]) g.box(k * (PITCH / 2 - 0.03), 0, 0, 0.035, TOP - 0.03, 0.56); }); part(T.PAINT, [0.86, 0.85, 0.80], {}, g => pad(g, [PITCH / 2, TOP + 0.20, -0.02], [0, 0, 1], X, 0.72, 0.44, 0.03, 3.2, 12)); pc(part);
    },
    desk1(part) { part(T.PAINT, [0.80, 0.80, 0.76], {}, g => { g.box(0, 0.06, 0.26, PITCH, TOP - 0.09, 0.022); g.box(PITCH / 2, 0, -0.02, 0.04, TOP - 0.03, 0.58); }); part(T.PAINT, [0.93, 0.93, 0.90], {}, g => g.box(0, TOP - 0.035, 0, PITCH, 0.035, 0.76)); pc(part); part(T.PAINT, [0.13, 0.13, 0.14], {}, g => g.box(0.12, TOP, -0.10, 0.18, 0.41, 0.42)); part(T.PAINT, [0.32, 0.33, 0.34], { fine: true }, g => { for (let i = 0; i < 5; i++) g.box(0.12, TOP + 0.08 + i * 0.06, 0.112, 0.12, 0.022, 0.006); }); },
    desk2(part) { part(T.PAINT, [0.045, 0.20, 0.62], {}, g => { g.box(0, 0.06, 0.27, PITCH, TOP - 0.09, 0.025); g.box(PITCH / 2, 0, -0.02, 0.05, TOP - 0.03, 0.58); }); part(T.PAINT, [0.80, 0.84, 0.88], {}, g => g.box(0, TOP - 0.035, 0, PITCH, 0.035, 0.78)); pc(part);
      part(T.PAINT, BLACK, {}, g => { for (const [a, b] of [[[0.36, TOP, 0.24], [0.36, TOP + 0.98, 0.02]], [[0.80, TOP, 0.24], [0.80, TOP + 0.98, 0.02]], [[0.36, TOP + 0.98, 0.02], [0.80, TOP + 0.98, 0.02]], [[0.36, TOP + 0.02, 0.236], [0.80, TOP + 0.02, 0.236]]]) g.tube([a, b], 0.016, 5); }); part(T.PAINT, [0.70, 0.76, 0.78], {}, g => bothSides(g, [0.37, TOP + 0.03, 0.234], [0.79, TOP + 0.03, 0.234], [0.79, TOP + 0.97, 0.022], [0.37, TOP + 0.97, 0.022], unit([0, 0.22, 0.98]))); },
    lone(part) { part(T.WOOD, [0.62, 0.47, 0.34], {}, g => g.box(0, TOP - 0.03, 0, 1.4, 0.03, 0.7)); part(T.PAINT, [0.30, 0.31, 0.32], {}, g => { g.box(0, 0.25, 0.22, 1.25, 0.45, 0.018); for (const k of [-1, 1]) g.box(k * 0.66, 0, 0, 0.03, TOP - 0.03, 0.6); }); pc(part); part(T.PAINT, [0.86, 0.85, 0.80], { fine: true }, g => { g.box(0.36, TOP, 0.02, 0.21, 0.10, 0.30, 0.1); g.box(0.36, TOP + 0.10, 0.02, 0.21, 0.02, 0.30, -0.2); }); },
    // What lies on a counter, four ways
    things0(part) { part(T.PAINT, [0.88, 0.87, 0.82], { fine: true }, g => { g.box(0.42, TOP, -0.05, 0.21, 0.05, 0.30, 0.12); g.box(0.42, TOP + 0.05, -0.05, 0.21, 0.012, 0.30, -0.10); }); part(T.PAINT, [0.10, 0.10, 0.11], { fine: true }, g => { g.box(0.12, TOP, 0.10, 0.09, 0.02, 0.06); g.tube([[0.12, TOP + 0.02, 0.10], [0.12, TOP + 0.07, 0.10]], 0.012, 7); g.sphere(0.12, TOP + 0.085, 0.10, 0.02, 8); }); },
    things1(part) { part(T.PAINT, [0.05, 0.20, 0.60], { fine: true }, g => { for (let i = 0; i < 4; i++) g.box(0.22 + i * 0.13, TOP, -0.16, 0.12, 0.27, 0.32); }); part(T.PAINT, [0.86, 0.85, 0.80], { fine: true }, g => g.box(0.30, TOP, 0.18, 0.21, 0.015, 0.29, 0.3)); },
    things2(part) { part(T.PAINT, [0.70, 0.69, 0.62], { fine: true }, g => { g.box(0.44, TOP, -0.08, 0.20, 0.05, 0.22); g.tube([[0.37, TOP + 0.07, -0.16], [0.37, TOP + 0.085, -0.08], [0.37, TOP + 0.07, 0.0]], 0.02, 7); }); part(T.PAINT, [0.90, 0.90, 0.86], { fine: true }, g => { g.quad([0.10, TOP, 0.20], [0.30, TOP, 0.20], [0.30, TOP + 0.15, 0.14], [0.10, TOP + 0.15, 0.14], [0, 0.35, 0.94], [[0, 0], [1, 0], [1, 1], [0, 1]]); }); },
    things3(part) { part(T.PAINT, [0.22, 0.12, 0.07], { fine: true }, g => g.lathe(0.34, 0.02, [[0.04, TOP], [0.045, TOP + 0.09]], 12)); part(T.PAINT, [0.10, 0.30, 0.65], { fine: true }, g => { for (let i = 0; i < 4; i++) g.tube([[0.34 + 0.01 * i, TOP + 0.04, 0.02], [0.32 + 0.02 * i, TOP + 0.17, 0.01 * i]], 0.004, 4); }); part(T.PAINT, [0.92, 0.92, 0.88], { fine: true }, g => g.box(0.52, TOP, -0.02, 0.21, 0.09, 0.30)); },
    screen(part) { part(T.PAINT, [0.86, 0.87, 0.86], {}, g => g.box(0, 0.08, 0, 1.17, 2.02, 0.035)); part(T.METAL, [0.66, 0.68, 0.70], {}, g => { for (const k of [-1, 1]) g.box(k * 0.595, 0, 0, 0.03, 2.13, 0.05); g.box(0, 2.10, 0, 1.2, 0.03, 0.05); g.box(0, 0.05, 0, 1.2, 0.03, 0.05); }); },
    shelf0(part) { shelf(part); goods(part, 1); }, shelf1(part) { shelf(part); goods(part, 2); }, shelf2(part) { shelf(part); goods(part, 3); },
    boxes(part) { part(T.PAINT, [0.55, 0.38, 0.21], {}, g => { g.box(0, 0, 0, 0.46, 0.30, 0.34, 0.06, 'b'); g.box(0.02, 0.30, 0.01, 0.44, 0.29, 0.33, -0.10, 'b'); }); part(T.PAINT, [0.05, 0.20, 0.62], {}, g => g.box(-0.03, 0.59, 0, 0.36, 0.25, 0.14, 0.25, 'b')); part(T.PAINT, [0.70, 0.60, 0.42], { fine: true }, g => { g.box(0, 0.301, 0, 0.05, 0.002, 0.345, 0.06, 'b'); }); },
    totem(part) {                                          // the machine: a lit screen that leans back, one green button, a slot with a strip of paper hanging out
      part(T.PAINT, [0.90, 0.91, 0.91], {}, g => { g.box(0, 0.06, 0, 0.44, 1.02, 0.30); g.box(0, 0, 0, 0.50, 0.06, 0.40); }); part(T.PAINT, [0.05, 0.20, 0.62], {}, g => { g.box(0, 0.10, 0.152, 0.40, 0.34, 0.006); const a = [-0.23, 1.06, 0.19], b = [0.23, 1.06, 0.19], c = [0.23, 1.52, 0.02], d = [-0.23, 1.52, 0.02], n = unit([0, 0.35, 0.94]), o = p => [p[0], p[1] - 0.02, p[2] - 0.10], uv = [[0, 0], [1, 0], [1, 1], [0, 1]]; g.quad(a, b, c, d, n, uv); g.quad(o(a), o(b), o(c), o(d), n.map(v => -v), uv); g.quad(a, d, o(d), o(a), [-1, 0, 0], uv); g.quad(b, c, o(c), o(b), X, uv); g.quad(d, c, o(c), o(d), UP, uv); g.quad(a, b, o(b), o(a), [0, -1, 0], uv); });
      part(T.PAINT, [0.86, 0.94, 1.0], { glow: 3.0, mode: 3 }, g => { const P = (x, t) => [x, 1.06 + 0.46 * t + 0.0015, 0.19 - 0.17 * t + 0.004]; g.quad(P(-0.195, 0.10), P(0.195, 0.10), P(0.195, 0.92), P(-0.195, 0.92), unit([0, 0.35, 0.94]), [[0, 0], [1, 0], [1, 1], [0, 1]]); });
      part(T.PAINT, BLACK, {}, g => g.box(0, 0.80, 0.152, 0.20, 0.035, 0.006)); part(T.PAINT, [0.95, 0.94, 0.88], {}, g => bothSides(g, [-0.04, 0.70, 0.185], [0.04, 0.70, 0.185], [0.04, 0.815, 0.160], [-0.04, 0.815, 0.160], unit([0, 0.2, 1]))); part(T.PAINT, [0.12, 1.1, 0.32], { glow: 1.6, mode: 3 }, g => g.spin([0, 0.94, 0.15], [0, 0, 1], [[0, 0.042], [0.018, 0.042], [0.022, 0.030], [0.022, 0]], 18)); part(T.METAL, STEEL, { fine: true }, g => g.spin([0, 0.94, 0.15], [0, 0, 1], [[0, 0.056], [0.008, 0.054], [0.008, 0.042]], 20));
    },
    robot(part) {                                          // the same in the shape of a friend: a skirt on wheels, a screen on its belly, arms at its sides, a round head that looks at nobody
      part(T.PAINT, [0.94, 0.95, 0.96], {}, g => { g.lathe(0, 0, [[0.30, 0.07], [0.31, 0.16], [0.26, 0.40], [0.18, 0.70], [0.14, 0.95], [0.13, 1.30], [0.08, 1.42]], 26, { smooth: true }); g.lathe(0, 0, [[0.05, 1.40], [0.05, 1.50]], 14); g.sphere(0, 1.62, 0, 0.145, 18, 1.05); for (const k of [-1, 1]) { g.tube([[k * 0.16, 1.32, 0], [k * 0.27, 1.22, 0.02], [k * 0.31, 0.98, 0.08], [k * 0.29, 0.86, 0.16]], t => 0.048 - 0.014 * t, 10); g.sphere(k * 0.285, 0.84, 0.18, 0.05, 10); } }); part(T.PAINT, [0.04, 0.16, 0.72], { }, g => { g.lathe(0, 0, [[0.315, 0.10], [0.322, 0.13], [0.312, 0.17]], 28); for (const k of [-1, 1]) g.spin([k * 0.135, 1.63, 0], [k, 0, 0], [[0, 0.062], [0.02, 0.062], [0.028, 0.04], [0.028, 0]], 18); });
      part(T.PAINT, [0.03, 0.035, 0.05], {}, g => { pad(g, [0, 1.63, 0.118], X, [0, 0.05, 1], 0.19, 0.15, 0.06, 3.2, 18); }); part(T.PAINT, [0.45, 0.85, 1.27], { glow: 2.2, mode: 3 }, g => { for (const k of [-1, 1]) g.spin([k * 0.042, 1.645, 0.146], [0, 0.05, 0.999], [[0, 0.017], [0.004, 0.015], [0.004, 0]], 12); }); part(T.PAINT, [0.90, 0.91, 0.92], {}, g => pad(g, [0, 1.06, 0.215], X, [0, 0.25, 1], 0.46, 0.66, 0.05, 9, 18)); part(T.PAINT, [0.86, 0.94, 1.0], { glow: 3.0, mode: 3 }, g => pad(g, [0, 1.068, 0.238], X, [0, 0.25, 1], 0.40, 0.58, 0.012, 12, 18));
      part(T.PAINT, [0.95, 0.94, 0.88], {}, g => bothSides(g, [-0.04, 0.60, 0.30], [0.04, 0.60, 0.30], [0.04, 0.72, 0.262], [-0.04, 0.72, 0.262], unit([0, 0.2, 1])));
    },
    guide(part) { part(T.PAINT, [0.93, 0.93, 0.92], {}, g => g.box(0, 0.10, 0, 0.92, 2.0, 0.12)); part(T.METAL, STEEL, {}, g => { g.box(-0.47, 0, 0, 0.03, 2.16, 0.13); g.box(0.47, 0, 0, 0.03, 2.16, 0.13); g.box(0, 0, 0, 0.96, 0.05, 0.42); }); },
    palm(part) {
      part(T.PAINT, [0.70, 0.52, 0.36], {}, g => g.lathe(0, 0, [[0.17, 0], [0.24, 0.36], [0.26, 0.38], [0.265, 0.44], [0.22, 0.44], [0.21, 0.38]], 22)); part(T.STONE, [0.16, 0.11, 0.08], {}, g => g.disc([0, 0.385, 0], UP, 0.215, 16)); const r = new Rng(77), stems = Array.from({ length: 6 }, (_, i) => { const a = i / 6 * TAU + r.f() * 0.5, l = 0.05 + r.f() * 0.10, h = 0.85 + r.f() * 0.85; return [[Math.cos(a) * l * 0.5, 0.38, Math.sin(a) * l * 0.5], [Math.cos(a) * l, 0.38 + h * 0.55, Math.sin(a) * l], [Math.cos(a) * l * 2.4, 0.38 + h, Math.sin(a) * l * 2.4]]; });
      part(T.PLUSH, [0.24, 0.17, 0.09], {}, g => { for (const s of stems) g.tube(s, t => 0.017 - 0.006 * t, 5); });
      part(T.PLUSH, [0.10, 0.27, 0.075], {}, g => { for (const s of stems) { const c = s[2], out = Math.atan2(c[2], c[0]); for (let j = 0; j < 4; j++) { const a = out + (j - 1.5) * 1.25 + r.f() * 0.5, hub = [c[0] + Math.cos(a) * 0.16, c[1] + 0.05 + r.f() * 0.10 - j * 0.05, c[2] + Math.sin(a) * 0.16]; g.tube([c, hub], 0.005, 3); for (let k = 0; k < 7; k++) { const b = a + (k - 3) * 0.36, l = 0.30 * (1 - 0.045 * (k - 3) * (k - 3)) * (0.85 + r.f() * 0.3), d = [Math.cos(b), Math.sin(b)], w = 0.021, m = [hub[0] + d[0] * l * 0.55, hub[1] + 0.03, hub[2] + d[1] * l * 0.55], tip = [hub[0] + d[0] * l, hub[1] - 0.07 - 0.05 * Math.abs(k - 3) / 3, hub[2] + d[1] * l], q = (p, s_) => [p[0] - d[1] * w * s_, p[1], p[2] + d[0] * w * s_]; bothSides(g, hub, q(m, 1), tip, q(m, -1), unit([d[0] * 0.15, 1, d[1] * 0.15])); } } } });
    },
    fan(part) {                                            // on the wall, turned a little down, and quite still
      part(T.PAINT, BLACK, {}, g => { g.box(0, -0.10, 0.02, 0.10, 0.20, 0.04); g.tube([[0, 0, 0.03], [0, 0.03, 0.16], [0, 0, 0.24]], 0.016, 6); g.spin([0, 0, 0.19], unit([0, -0.2, 1]), [[0, 0], [0, 0.06], [0.10, 0.055], [0.12, 0]], 12); }); part(T.PAINT, [0.10, 0.10, 0.11], { fine: true }, g => { const n = unit([0, -0.2, 1]), c = o => [n[0] * o, n[1] * o, 0.30 + n[2] * o], v = cross(n, X); for (const [o, R] of [[0.0, 0.27], [-0.05, 0.20], [0.05, 0.20], [0.06, 0.10]]) { const p = []; for (let i = 0; i <= 24; i++) { const a = i / 24 * TAU, q = c(o); p.push([0, 1, 2].map(k => q[k] + (X[k] * Math.cos(a) + v[k] * Math.sin(a)) * R)); } g.tube(p, 0.004, 4); } for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, P = (o, R) => { const q = c(o); return [0, 1, 2].map(k => q[k] + (X[k] * Math.cos(a) + v[k] * Math.sin(a)) * R); }; g.tube([P(0.06, 0.05), P(0.05, 0.20), P(0, 0.27)], 0.0025, 3); } });
      part(T.PAINT, [0.45, 0.47, 0.49], {}, g => { const n = unit([0, -0.2, 1]), v = cross(n, X); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.4, d = [0, 1, 2].map(k => X[k] * Math.cos(a) + v[k] * Math.sin(a)), e = [0, 1, 2].map(k => -X[k] * Math.sin(a) + v[k] * Math.cos(a)), P = (r_, w, o) => [0, 1, 2].map(k => (k === 2 ? 0.30 : 0) + d[k] * r_ + e[k] * w + n[k] * o); bothSides(g, P(0.04, -0.03, 0.01), P(0.22, -0.08, 0.02), P(0.23, 0.06, -0.02), P(0.05, 0.03, -0.01), n); } });
    },
    cooler(part) { part(T.PAINT, [0.90, 0.90, 0.88], {}, g => g.box(0, 0.02, 0, 0.31, 0.95, 0.31)); part(T.PLUSH, [0.16, 0.42, 0.80], { mode: 4 }, g => g.lathe(0, 0, [[0.06, 0.97], [0.135, 1.04], [0.137, 1.12], [0.128, 1.14], [0.137, 1.17], [0.137, 1.30], [0.12, 1.36], [0, 1.37]], 20, { smooth: true })); part(T.PAINT, [0.10, 0.11, 0.12], { fine: true }, g => { g.box(0, 0.62, 0.156, 0.20, 0.17, 0.01); g.box(0, 0.60, 0.18, 0.20, 0.02, 0.06); }); for (const [x, c] of [[-0.05, [0.08, 0.25, 0.8]], [0.05, [0.8, 0.08, 0.06]]]) part(T.PAINT, c, { fine: true }, g => g.box(x, 0.76, 0.175, 0.03, 0.03, 0.04)); },
    fire(part) { part(T.PAINT, [0.72, 0.05, 0.035], {}, g => { g.lathe(0, 0, [[0.07, 0.62], [0.082, 0.65], [0.082, 1.06], [0.05, 1.13], [0.028, 1.15]], 16, { smooth: true }); }); part(T.PAINT, BLACK, { fine: true }, g => { g.box(0, 1.15, 0, 0.05, 0.05, 0.10); g.tube([[0.02, 1.17, 0], [0.11, 1.12, 0.02], [0.11, 0.85, 0.02]], 0.011, 6); g.box(0, 0.9, -0.12, 0.04, 0.10, 0.08); }); part(T.PAINT, [0.90, 0.88, 0.80], { fine: true }, g => g.lathe(0, 0, [[0.0835, 0.78], [0.0835, 0.96]], 16)); },
    post(part) { part(T.METAL, STEEL, {}, g => { g.lathe(0, 0, [[0.155, 0], [0.155, 0.02], [0.03, 0.045]], 20); g.lathe(0, 0, [[0.028, 0.03], [0.028, 0.96]], 12); }); part(T.PAINT, BLACK, {}, g => g.lathe(0, 0, [[0.034, 0.86], [0.034, 0.97], [0, 0.985]], 12)); },
    belt(part) { part(T.PAINT, [0.05, 0.20, 0.62], {}, g => { const at = i => { const t = i / 6; return [0.03 + 1.44 * t, 0.90 - 0.045 * Math.sin(Math.PI * t), 0]; }; for (let i = 0; i < 6; i++) { const a = at(i), b = at(i + 1); bothSides(g, [a[0], a[1] - 0.045, 0], [b[0], b[1] - 0.045, 0], b, a, [0, 0, 1]); } }); },
    mural(part) { part(T.METAL, [0.70, 0.72, 0.73], {}, g => { g.box(0, 0.95, 0.012, 1.84, 0.03, 0.03); g.box(0, 2.10, 0.012, 1.84, 0.03, 0.03); for (const k of [-1, 1]) g.box(k * 0.905, 0.95, 0.012, 0.03, 1.18, 0.03); }); part(T.PLUSH, [0.04, 0.42, 0.44], {}, g => g.box(0, 0.98, 0.006, 1.78, 1.12, 0.012)); part(T.PAINT, [0.88, 0.87, 0.82], {}, g => { for (const [x, y] of PINNED) g.box(x, y, 0.014, 0.21, 0.30, 0.003, 0); }); },
  };
  function shelf(part) { part(T.PAINT, [0.46, 0.47, 0.48], {}, g => { for (const a of [-0.485, 0.485]) for (const b of [-0.19, 0.19]) g.box(a, 0, b, 0.03, 2.08, 0.03, 0, 'tb'); for (let i = 0; i < 6; i++) g.box(0, 0.075 + i * 0.40, 0, 0.98, 0.022, 0.40); }); }
  const made = new Map();
  function model(k) { let q = made.get(k); if (q) return q; q = []; MODELS[k]((layer, tint, o, draw) => { const g = new BR.Geo(1200); draw(g); q.push(Object.assign({ layer, tint, mesh: mesh(g.done()) }, o)); }); made.set(k, q); return q; }
  function set(g, k, x, y, z, a, dim = 1) { for (const p of model(k)) { g.mat(p.layer, p.tint, p.glow && p.glow * dim, p.mode); g.fine = !!p.fine; g.put(p.mesh, x, y, z, a, 1); } g.fine = false; }

  // ---- polygons ---------------------------------------------------------------------------------
  // A long tray with two tubes behind a grid of blades, sunk into the ceiling
  S.LAMP.tray = (g, l, P, mode) => {
    const a = 0.62, b = 0.16, y = l.y - 0.012, R = (h, c, o) => (l.ax ? g.flat(l.x - c, l.z - h, l.x + c, l.z + h, y - o, -1) : g.flat(l.x - h, l.z - c, l.x + h, l.z + c, y - o, -1)); g.mat(T.PAINT, [0.80, 0.80, 0.78]); if (l.ax) g.block(l.x - b - 0.03, l.y - 0.02, l.z - a - 0.03, l.x + b + 0.03, l.y, l.z + a + 0.03, 't'); else g.block(l.x - a - 0.03, l.y - 0.02, l.z - b - 0.03, l.x + a + 0.03, l.y, l.z + b + 0.03, 't');
    g.mat(T.PAINT, l.on ? P.light : [0.30, 0.30, 0.29], l.on ? 6.6 : 0, mode); R(a, b, 0.011); g.fine = true; g.mat(T.PAINT, l.on ? [0.95, 0.96, 0.94] : [0.22, 0.22, 0.22], l.on ? 1.8 : 0, mode); for (let i = -6; i <= 6; i++) { const c = i * a / 6.5; if (l.ax) g.flat(l.x - b, l.z + c - 0.007, l.x + b, l.z + c + 0.007, y - 0.013, -1); else g.flat(l.x + c - 0.007, l.z - b, l.x + c + 0.007, l.z + b, y - 0.013, -1); } if (l.ax) g.flat(l.x - 0.012, l.z - a, l.x + 0.012, l.z + a, y - 0.014, -1); else g.flat(l.x - a, l.z - 0.012, l.x + a, l.z + 0.012, y - 0.014, -1); g.fine = false;
  };

  const mark = (m, id, a, u, v, n, tint, gain) => { const q = BR.INK[id]; m.mat(0, tint, gain); m.card(a, u, v, n, [q[0] / 2048, (q[1] + q[3]) / 2048, (q[0] + q[2]) / 2048, q[1] / 2048]); };   // see build.js
  // Like S.bar, but with a back, for what hangs in the open
  const slab = (g, f, u0, u1, y0, y1, o0, o1, skip) => { S.bar(g, f, u0, u1, y0, y1, o0, o1, skip); S.rect(g, S.frame(f.x, f.z, -f.nx, -f.nz), -u1, y0, -u0, y1, -o0); };
  const INKED = [0.06, 0.06, 0.065], RED = [0.62, 0.05, 0.03];
  // A machine wherever it stands: the thing itself, what is written on it, and high above it a sign that can be seen from afar
  function machine(g, m, o, ox, oz, lid, band) {
    const x = o.x - ox, z = o.z - oz, f = S.frame(x, z, o.n[0], o.n[1]), pale = over_([0.05, 0.20, 0.62], [0.95, 0.96, 1.0]); set(g, o.robot ? 'robot' : 'totem', x, 0, z, turnOf(o.n), o.stray ? 0.42 : 1); mark(m, 'blob', [x - 0.55, 0.006, z - 0.55], [1.1, 0, 0], [0, 0, 1.1], UP, [0.45, 0.45, 0.45], 0);
    const lean = o.robot ? (u, y) => f.p(u, 1.068 + y * 0.97, 0.247 - y * 0.25) : (u, y) => f.p(u, 1.30 + y * 0.94, 0.107 - y * 0.345), F = { p: (u, y, k) => lean(u, y).map((v, i) => v + f.n[i] * (k || 0)), v: f.v, n: f.n };   // on the leaning screen: letters whose feet stand nearer than their heads
    const say = (s, y, h, tint) => { const q = Object.assign({}, F, { p: (u, yy, k) => F.p(u, yy, k) }), w = width(s, h); let u = -w / 2; m.mat(0, tint.slice(0, 3), tint[3] || 0); for (const c of s) { const adv = (WIDE[c] || 556) / 1000 * h / 0.716, i = index.get(c); if (i !== undefined) { const p = h / 0.716 / 96, [cx, cy] = LETTER.at(i), a = q.p(u - 6 * p, y - 28 * p, 0.003), b = q.p(u + adv + 6 * p, y - 28 * p, 0.003), d = q.p(u - 6 * p, y + 92 * p, 0.003); m.card(a, b.map((v, k) => v - a[k]), d.map((v, k) => v - a[k]), f.n, [(cx + LETTER.left - 6) / 2048, (cy + LETTER.h) / 2048, (cx + LETTER.left + (WIDE[c] || 556) * 0.096 + 6) / 2048, cy / 2048]); } u += adv; } };
    if (o.down) { say('SISTEMA', 0.04, 0.036, RED); say('FORA DO AR', -0.03, 0.036, RED); } else { say('RETIRE AQUI', 0.075, 0.034, INKED); say('SUA', 0.022, 0.034, INKED); say('SENHA', -0.065, 0.066, [0.02, 0.10, 0.50]); if (!o.robot) say('↓', -0.150, 0.045, [0.02, 0.45, 0.12]); }
    if (!o.robot) write(m, f, 'SENHAS', 0, 0.245, 0.07, 0.157, pale, 0, 0.33);
    if (lid) { const y = Math.min(lid - 0.55, 2.45); g.mat(T.PAINT, band); g.box(x, y, z, 0.95, 0.36, 0.05, turnOf(o.n)); g.mat(T.METAL, STEEL); for (const k of [-0.38, 0.38]) { const p = f.p(k, 0, 0); g.box(p[0], y + 0.36, p[2], 0.012, lid - y - 0.36, 0.012, 0, 'tb'); } for (const k of [1, -1]) { const e = S.frame(x + f.nx * 0.025 * k, z + f.nz * 0.025 * k, f.nx * k, f.nz * k); write(m, e, 'SENHAS', 0, y + 0.105, 0.155, 0.004, over_(band, [0.95, 0.95, 0.93])); } }
  }

  function build(g, m, V, ox, oz, toys) {
    const K = V.block, O = K.bureau, side = SIDE / 2, own = (x, z) => x >= ox && z >= oz && x < ox + side && z < oz + side, tag = K.gx * 131 + K.gz * 17; g.zone = m.zone = Z.BUREAU; g.tall = 0; g.span = [-9, 30];
    const style = r => BR.OFFICE[r.style], main = O.main ? style(O.main) : BR.OFFICE[0];
    for (const q of O.items) {
      if (!own(q.x, q.z)) continue; const x = q.x - ox, z = q.z - oz, f = S.frame(x, z, q.n[0], q.n[1]), y = q.y || 0; if (q.kind === 'totem' || q.kind === 'robot') { machine(g, m, { x: q.x, z: q.z, n: q.n, robot: q.kind === 'robot', down: O.sector.down }, ox, oz, q.lid, BR.OFFICE[q.style].band); continue; }
      set(g, q.kind, x, y, z, q.a); if (!/fan|mural|fire|post/.test(q.kind)) { const w = q.no ? PITCH : /seats/.test(q.kind) ? SEATS + 0.2 : /chair|swivel/.test(q.kind) ? 0.75 : /shelf|guide|screen/.test(q.kind) ? 1.1 : 0.8, d = q.no ? 1.1 : /seats|shelf|guide/.test(q.kind) ? 0.95 : /screen/.test(q.kind) ? 0.4 : 0.75, k = /seats|chair|swivel/.test(q.kind) ? 0.62 : 0.5, a = f.p(-w / 2, 0.006, -d / 2); mark(m, q.no || /screen|shelf/.test(q.kind) ? 'patch' : 'blob', a, f.v(w, 0, 0), f.v(0, 0, d), UP, [k, k, k], 0); }
      if (q.kind === 'post' && q.belt) { const ax = q.n[0] ? 1 : 0; set(g, 'belt', x, 0, z, ax ? -Math.PI / 2 : 0); }
      if (q.kind === 'mural') { const l = new Rng(Math.floor(q.seed * 1e6)); for (const [u, y] of PINNED) mark(m, l.pick(['sheetA', 'sheetB', 'sheetC']), f.p(u - 0.085, y + 0.03, 0.022), f.v(0.17, 0, 0), [0, 0.24, 0], f.n, INKED, 0); }
      if (q.kind === 'guide') for (const k of [1, -1]) {   // both sides: where one is, and which way the four sectors round it lie
        const e = S.frame(x + f.nx * 0.061 * k, z + f.nz * 0.061 * k, f.nx * k, f.nz * k), band = main.band; g.mat(T.PAINT, band); S.rect(g, e, -0.455, 1.72, 0.455, 2.09, 0.003); S.rect(g, e, -0.455, 0.11, 0.455, 0.22, 0.003); const on = over_(band, [0.96, 0.96, 0.94]); write(m, e, 'SETOR ' + O.sector.code, 0, 1.90, 0.10, 0.008, on, 0, 0.82); write(m, e, O.sector.duty, 0, 1.785, 0.055, 0.008, on, 0, 0.82); write(m, e, 'VOCÊ ESTÁ AQUI', 0, 1.61, 0.042, 0.006, INKED);
        q.list.forEach((o, i) => { const r_ = o.to[0] * e.ux + o.to[1] * e.uz, ahead = -(o.to[0] * e.nx + o.to[1] * e.nz), h = 1.44 - i * 0.30, way = Math.abs(r_) > 0.5 ? (r_ > 0 ? '→' : '←') : ahead > 0 ? '↑' : '↓'; write(m, e, way, -0.35, h - 0.04, 0.085, 0.006, band.map(v => v * 0.9)); write(m, e, 'SETOR ' + o.sec.code, -0.24, h, 0.062, 0.006, INKED, -1, 0.66); write(m, e, o.sec.duty, -0.24, h - 0.075, 0.040, 0.006, [0.22, 0.22, 0.23], -1, 0.66); });
      }
      if (q.no) {                                          // the number of the counter, as it is done here, and what lies on it
        const no = String(q.no).padStart(2, '0'), st = BR.OFFICE[q.sign], id = Math.floor(q.seed * 1e6); set(g, 'things' + id % 4, x, 0, z, q.a);
        if (q.sign === 0) { const yb = q.lid - 0.98; g.mat(T.PAINT, WHITE); slab(g, f, -0.23, 0.23, yb, yb + 0.46, -0.05, -0.03); g.mat(T.PAINT, st.band); for (const [k, n] of [[-0.029, 1], [-0.051, -1]]) { const e = S.frame(x + f.nx * k, z + f.nz * k, f.nx * n, f.nz * n); S.rect(g, e, -0.23, yb, 0.23, yb + 0.11, 0.001); write(m, e, no, 0, yb + 0.19, 0.20, 0.004, INKED); write(m, e, 'GUICHÊ', 0, yb + 0.032, 0.05, 0.005, over_(st.band, [0.96, 0.95, 0.92])); } g.fine = true; g.mat(T.METAL, STEEL); for (const u of [-0.2, 0.2]) S.bar(g, f, u - 0.003, u + 0.003, yb + 0.46, q.lid, -0.043, -0.037, 'tb'); g.fine = false; }
        else if (q.sign === 1) { g.mat(T.METAL, STEEL); slab(g, f, 0.58, 0.61, TOP, TOP + 0.55, 0.16, 0.19); g.mat(T.PAINT, st.band); slab(g, f, 0.37, 0.80, TOP + 0.52, TOP + 0.94, 0.165, 0.185); for (const [k, n] of [[0.186, 1], [0.164, -1]]) { const e = S.frame(x + f.nx * k, z + f.nz * k, f.nx * n, f.nz * n); write(m, e, no, 0.585 * n, TOP + 0.645, 0.20, 0.003, over_(st.band, [1.0, 0.62, 0.05])); write(m, e, 'GUICHÊ', 0.585 * n, TOP + 0.565, 0.036, 0.003, over_(st.band, [0.95, 0.95, 0.95])); } }
        else { g.mat(T.PAINT, st.band); slab(g, f, -PITCH / 2, PITCH / 2, 2.62, 3.18, -0.06, 0.06); g.mat(T.PAINT, [1.0, 1.05, 1.08], 5.0); S.bar(g, f, -PITCH / 2, PITCH / 2, 2.585, 2.62, -0.035, 0.035, 'lrt'); g.mat(T.METAL, STEEL); g.fine = true; S.bar(g, f, PITCH / 2 - 0.012, PITCH / 2 + 0.012, 3.18, q.lid, -0.012, 0.012, 'tb'); g.fine = false; for (const n of [1, -1]) { const e = S.frame(x + f.nx * 0.06 * n, z + f.nz * 0.06 * n, f.nx * n, f.nz * n); g.mat(T.PAINT, WHITE); g.disc(e.p(0, 2.90, 0.004), e.n, 0.19, 20); write(m, e, no, 0, 2.82, 0.16, 0.009, [0.05, 0.18, 0.55], 0, 0.28); } }
        if (q.closed) { const e = S.frame(x + f.nx * 0.24, z + f.nz * 0.24, f.nx, f.nz); g.mat(T.PAINT, [0.90, 0.88, 0.80]); S.bar(g, e, -0.17, 0.17, TOP, TOP + 0.13, 0, 0.012); write(m, e, 'FECHADO', 0, TOP + 0.045, 0.045, 0.015, RED); }
      }
    }
    // Screens that call: the case and the empty picture. What stands on it changes, so it is no part of the building (tickets.js)
    for (const q of O.boards) {
      if (!own(q.x, q.z)) continue; const x = q.x - ox, z = q.z - oz, f = S.frame(x, z, q.n[0], q.n[1]), o = q.wall ? 0.10 : 0, W = 0.56, H = 0.33; g.mat(T.PAINT, BLACK); slab(g, f, -W - 0.03, W + 0.03, q.y - H - 0.03, q.y + H + 0.03, o - 0.03, o + 0.03); if (q.wall) S.bar(g, f, -0.12, 0.12, q.y - 0.12, q.y + 0.12, 0, o - 0.03); else { g.box(x, q.y + H, z, 0.045, q.lid - q.y - H, 0.045); }
      g.mat(T.PAINT, O.sector.down ? [0.10, 0.22, 0.85] : [0.93, 0.96, 1.0], O.sector.down ? 2.6 : 3.0, 3); S.rect(g, f, -W, q.y - H, W, q.y + H, o + 0.031); if (!O.sector.down) { g.mat(T.PAINT, [0.05, 0.16, 0.60], 2.9, 3); S.rect(g, f, -W, q.y + H - 0.13, W, q.y + H, o + 0.033); g.mat(T.PAINT, [0.80, 0.84, 0.90], 2.6, 3); S.rect(g, f, -W, q.y - H, W, q.y - H + 0.17, o + 0.033); }
      const p = f.p(0, 0, o + 0.040); toys.push({ kind: 'board', x: p[0], y: q.y, z: p[2], turn: q.a, sec: O.sector.key });
    }
    // Over the doors, and across the halls
    for (const q of O.signs) { if (!own(q.f.wx, q.f.wz)) continue; const f = S.frame(q.f.wx - ox, q.f.wz - oz, q.f.nx, q.f.nz), band = BR.OFFICE[q.style].band, h = q.sub ? 0.42 : 0.26, w = q.sub ? 1.05 : 0.62, on = over_(band, [0.96, 0.96, 0.94]); g.mat(T.PAINT, band); S.bar(g, f, -w, w, q.y, q.y + h, 0, 0.035); write(m, f, q.top, 0, q.y + (q.sub ? 0.19 : 0.075), q.sub ? 0.16 : 0.115, 0.039, on, 0, 2 * w - 0.16); if (q.sub) write(m, f, q.sub, 0, q.y + 0.065, 0.075, 0.039, on, 0, 2 * w - 0.16); }
    for (const q of O.hung) { if (!own(q.x, q.z)) continue; const x = q.x - ox, z = q.z - oz, f = S.frame(x, z, q.n[0], q.n[1]), w = q.w / 2, band = main.band, on = over_(band, [0.96, 0.96, 0.94]); g.mat(T.PAINT, band); slab(g, f, -w, w, q.y - 0.25, q.y + 0.25, -0.03, 0.03); g.fine = true; g.mat(T.METAL, STEEL); for (const u of [-w + 0.2, w - 0.2]) S.bar(g, f, u - 0.005, u + 0.005, q.y + 0.25, q.lid, -0.005, 0.005, 'tb'); g.fine = false; for (const [k, a, b] of [[1, q.top, q.sub], [-1, q.back, q.bsub]]) { const e = S.frame(x + f.nx * 0.03 * k, z + f.nz * 0.03 * k, f.nx * k, f.nz * k); write(m, e, a, 0, q.y - 0.02, 0.19, 0.004, on, 0, q.w - 0.2); write(m, e, b, 0, q.y - 0.17, 0.085, 0.004, on, 0, q.w - 0.2); } }
    for (const q of O.blinds) {                             // daylight behind white cloth, whatever hour it is; no two of them drawn down quite the same
      if (!own(q.f.wx, q.f.wz)) continue; const f = S.frame(q.f.wx - ox, q.f.wz - oz, q.f.nx, q.f.nz), w = 1.62, n = 3, id = tag + Math.round(q.f.wx * 7 + q.f.wz * 131); g.mat(T.PAINT, [1.0, 1.02, 1.04], 7.6, 3); S.rect(g, f, -w, q.low, w, q.high, 0.012); for (let i = 0; i < n; i++) { const a = -w + i * 2 * w / n, b = a + 2 * w / n, low = q.low + (hash01(i, id, 5160) < 0.25 ? 0.3 + 0.5 * hash01(i, id, 5161) : 0.03), t = 0.90 + 0.10 * hash01(i, id, 5162); g.mat(T.PAINT, [0.96 * t, 0.98 * t, 1.0 * t], 4.2, 3); S.rect(g, f, a + 0.02, low, b - 0.02, q.high, 0.030); g.mat(T.PAINT, [0.80, 0.80, 0.80]); S.bar(g, f, a + 0.02, b - 0.02, low - 0.02, low, 0.022, 0.040); }
      g.mat(T.PAINT, [0.74, 0.75, 0.75]); for (let i = 0; i <= n; i++) { const u = -w + i * 2 * w / n; S.bar(g, f, u - 0.025, u + 0.025, q.low, q.high, 0, 0.055, 'tb'); } S.bar(g, f, -w - 0.03, w + 0.03, q.high, q.high + 0.06, 0, 0.075); S.bar(g, f, -w - 0.03, w + 0.03, q.low - 0.05, q.low, 0, 0.08);
    }
    for (const q of O.posters) { if (!own(q.x, q.z)) continue; const f = S.frame(q.x - ox, q.z - oz, q.n[0], q.n[1]), i = BR.INK[q.id], w = i[4], h = i[5]; g.mat(T.PAINT, i[6] || [0.93, 0.92, 0.88]); S.bar(g, f, -w / 2 - 0.02, w / 2 + 0.02, q.y - h / 2 - 0.02, q.y + h / 2 + 0.02, 0, 0.006); mark(m, q.id, f.p(-w / 2, q.y - h / 2, 0.010), f.v(w, 0, 0), [0, h, 0], f.n, (i[7] || INKED).slice(0, 3), (i[7] || [])[3] || 0); }
    for (const q of O.floor) { if (!own(q.x, q.z)) continue; const f = S.frame(q.x - ox, q.z - oz, q.n[0], q.n[1]), a = f.p(-q.w / 2, 0.007, -q.h / 2); mark(m, q.id, a, f.v(q.w, 0, 0), f.v(0, 0, q.h), UP, q.tint.slice(0, 3), q.tint[3] || 0); }
    m.zone = 0;
  }
  // The lonely one of Level 0
  function lonely(g, m, V, ox, oz) { const K = V.block, side = SIDE / 2; for (const o of K.totems) if (o.stray && o.x >= ox && o.z >= oz && o.x < ox + side && o.z < oz + side) { g.zone = m.zone = Z.YELLOW; g.tall = 0; g.span = [-9, 30]; machine(g, m, o, ox, oz, 0, null); m.zone = 0; } }

  // What stands on a screen: the number called, where to go, and the three before it. Its middle at (0, y, 0), towards +z. mine: it is the one in your hand
  function call(y, q) {
    const m = new BR.Geo(1600), f = S.frame(0, 0, 0, 1); m.zone = Z.BUREAU; m.span = [-9, 30]; const blue = over_([0.05, 0.16, 0.60], [1, 1, 1]);
    if (!q) { write(m, f, 'SISTEMA FORA DO AR', 0, y + 0.03, 0.075, 0, over_([0.10, 0.22, 0.85], [1, 1, 1]), 0, 1.0); write(m, f, 'AGUARDE', 0, y - 0.10, 0.05, 0, over_([0.10, 0.22, 0.85], [1, 1, 1])); return m.done(); }
    write(m, f, 'SENHA', -0.24, y + 0.237, 0.055, 0.002, blue); write(m, f, 'GUICHÊ', 0.33, y + 0.237, 0.055, 0.002, blue); if (q.mine) mark(m, 'patch', [-0.55, y - 0.150, 0], [1.10, 0, 0], [0, 0.36, 0], [0, 0, 1], [1.05, 0.72, 0.04], 0);
    write(m, f, q.now, -0.24, y - 0.055, 0.170, 0.002, INKED, 0, 0.60); write(m, f, q.desk, 0.33, y - 0.055, 0.170, 0.002, [0.75, 0.04, 0.03], 0, 0.36);
    q.past.forEach((p, i) => write(m, f, p, -0.37 + i * 0.37, y - 0.268, 0.048, 0.002, [0.10, 0.12, 0.20], 0, 0.34)); return m.done();
  }

  // Triangles in every model, near and far (for the tests)
  const count = () => Object.keys(MODELS).map(k => [k, ...model(k).reduce((n, p) => { n[p.fine ? 1 : 0] += p.mesh.i.length / 3; return n; }, [0, 0])]);

  BR.bureau = { count, sector, dress, lamps, stray, stand, build, lonely, call, over: over_ };
}, true);
