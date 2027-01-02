/* First-person body: walking, climbing stone steps, jumping, going over parapets, falling, wading, swimming, diving, and
   hauling yourself out of the water. y is the absolute height of the feet; s the storey they are on. */
'use strict';
BR.module(function (BR) {
  const { CELL, SUBM, RISE, START, FLOORS, VOID, HALF, PLACES, E, GAP, Z, clamp, lerp } = BR, N = BR.BLOCK, SIDE = BR.SIDE, R = 0.27, EYE = 1.64, OVER = 0.92;   // OVER: how high the feet go to clear a parapet

  // Where a round thing of radius r may stand: pushed out of walls, columns and whatever else is in the way.
  // y0, y1: the heights it takes up, from the storey's floor
  const out = [0, 0];
  // What stone the stairs in the halls have beside them: the posts at foot and head of a flight, as S.flight draws them, and the parapets of the landings (S.guard, build.js), by storey: [x0, z0, x1, z1, how low, how high]
  const POST = 0.15, posts = L => {
    if (L.posts) return L.posts; const o = L.posts = [], add = (K, up) => { for (const w of K.walks) { if (w.kind !== 'flight' || !K.rooms[w.room] || K.rooms[w.room].theme === BR.Z.CAVE) continue; const along = w.dir < 2, neg = w.dir & 1, a0 = along ? w.x0 : w.z0, a1 = along ? w.x1 : w.z1, c0 = along ? w.z0 : w.x0, c1 = along ? w.z1 : w.x1; for (const head of up ? [true] : [false, true]) { const y = (head ? w.y1 : w.y0) - (up ? RISE : 0); if (up && y < -0.6) continue; const a = head === !neg ? a1 : a0; for (const m of [c0 + 0.08, c1 - 0.08]) { const [x, z] = along ? [a, m] : [m, a]; o.push([x - POST, z - POST, x + POST, z + POST, y - 0.4, y + 1.2]); } } } };
    add(L, false); if (L.s > 0) add(BR.blockAt(L.bx, L.bz, L.s - 1), true);
    for (const r of L.rooms) if (r.steps && r.k > 0) { const q = r.steps, along = q.side < 2, F = BR.flightBox(r), near = q.side === 0 || q.side === 2, t = 0.16; for (const [b, end] of [[F.high, q.dir ? 0 : 1]].concat(r.last ? [] : [[F.low, q.dir ? 1 : 0]])) { const x0 = b.x0 * SUBM, x1 = b.x1 * SUBM, z0 = b.z0 * SUBM, z1 = b.z1 * SUBM; for (const e of along ? [[near ? x1 - t : x0, z0, near ? x1 : x0 + t, z1], [x0, end ? z1 - t : z0, x1, end ? z1 : z0 + t]] : [[x0, near ? z1 - t : z0, x1, near ? z1 : z0 + t], [end ? x1 - t : x0, z0, end ? x1 : x0 + t, z1]]) o.push([...e, -0.2, 1.04]); } } return o;
  };
  BR.push = function (nx, nz, s, r, y0, y1) {
    const way = BR.hatch && BR.hatch(nx, nz, s, r); if (way) { out[0] = way[0]; out[1] = way[1]; return out; }      // in an open pair of doors that leads to another level (passage.js)
    const box = (ax, az, bx, bz) => {
      const cx = clamp(nx, ax, bx), cz = clamp(nz, az, bz), dx = nx - cx, dz = nz - cz, d2 = dx * dx + dz * dz; if (d2 >= r * r) return;
      if (d2 > 1e-9) { const d = Math.sqrt(d2); nx = cx + dx / d * r; nz = cz + dz / d * r; }
      else { const l = nx - ax, q = bx - nx, t = nz - az, b = bz - nz, m = Math.min(l, q, t, b); if (m === l) nx = ax - r; else if (m === q) nx = bx + r; else if (m === t) nz = az - r; else nz = bz + r; }
    };
    const gx = Math.floor(nx / CELL), gz = Math.floor(nz / CELL);
    const wall = (t, axis, line, a) => {                   // the solid parts of one edge of the maze
      if (!t || (t === E.RAIL && y0 > 0.95)) return; const h = t === E.RAIL ? 0.17 : HALF, g = t === E.HOLE || t === E.RAIL ? null : GAP[t], e = t === E.RAIL ? 0 : HALF, put = (p, q) => { if (q > p) { if (axis) box(p, line - h, q, line + h); else box(line - h, p, line + h, q); } };
      if (!g) put(a - e, a + CELL + e); else { if (g[0] > 0) put(a - e, a + g[0]); if (g[1] < CELL) put(a + g[1], a + CELL + e); }
    };
    for (let it = 0; it < 2; it++) {
      for (let k = -1; k < 2; k++) for (let i = 0; i < 2; i++) { wall(BR.edgeW(gx + i, gz + k, s), 0, (gx + i) * CELL, (gz + k) * CELL); wall(BR.edgeN(gx + k, gz + i, s), 1, (gz + i) * CELL, (gx + k) * CELL); }
      const M = r + 1.1, bx0 = Math.floor((nx - M) / SIDE), bx1 = Math.floor((nx + M) / SIDE), bz0 = Math.floor((nz - M) / SIDE), bz1 = Math.floor((nz + M) / SIDE), cell = v => clamp(Math.floor(v / CELL), 0, N - 1);   // a column on the border between two blocks belongs to one of them but stands in both
      for (let bz = bz0; bz <= bz1; bz++) for (let bx = bx0; bx <= bx1; bx++) {
        const L = BR.blockAt(bx, bz, s), ox = bx * SIDE, oz = bz * SIDE; for (const q of posts(L)) if (y0 < q[5] - 0.02 && y1 > q[4] && nx > ox + q[0] - r && nx < ox + q[2] + r && nz > oz + q[1] - r && nz < oz + q[3] + r) box(ox + q[0], oz + q[1], ox + q[2], oz + q[3]);
        const x0 = cell(nx - r - ox), x1 = cell(nx + r - ox), z0 = cell(nz - r - oz), z1 = cell(nz + r - oz), seen = [];
        for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const list = L.hits[x + z * N]; if (list) for (const h of list) {
          if (seen.includes(h) || y0 >= h.y1 - 0.02 || y1 <= h.y0) continue; seen.push(h);
          if (h.hollow) {                                    // a ring: kept out of it from outside, and from inside in it, where only the shins touch it. The lower the feet, the nearer, so that one who comes down on it slides off
            const cx = ox + (h.x0 + h.x1) / 2, cz = oz + (h.z0 + h.z1) / 2, dx = nx - cx, dz = nz - cz, d = Math.hypot(dx, dz), k = clamp((h.y1 - y0) * 5, 0, 1), m = d < h.hollow + 0.09 ? Math.min(d, h.hollow - r * 0.45 * k) : Math.max(d, (h.x1 - h.x0) / 2 + r * k); if (d > 1e-4) { nx = cx + dx / d * m; nz = cz + dz / d * m; } continue;
          }
          if (h.round) { const cx = ox + (h.x0 + h.x1) / 2, cz = oz + (h.z0 + h.z1) / 2, m = (h.x1 - h.x0) / 2 + r, dx = nx - cx, dz = nz - cz, d = Math.hypot(dx, dz); if (d < m) { if (d < 1e-4) nx = cx + m; else { nx = cx + dx / d * m; nz = cz + dz / d * m; } } } else box(ox + h.x0, oz + h.z0, ox + h.x1, oz + h.z1);
        } }
      }
    }
    if (BR.rides) [nx, nz] = BR.rides.push(nx, nz, s, r, y0, y1);   // the trains of the metro, and what else moves there
    out[0] = nx; out[1] = nz; return out;
  };

  BR.Player = class {
    constructor(world) {
      this.world = world; this.x = this.z = 3.5 * CELL; this.s = START; this.y = START * RISE; this.here = {}; this.there = {}; this.fell = 0; this.vx = this.vz = this.vy = 0; this.yaw = 0; this.pitch = 0;
      this.keys = new Set(); this.move = [0, 0]; this.look = [0, 0]; this.stride = 0; this.bob = 0; this.walked = 0; this.dip = 0;
      this.swim = false; this.under = false; this.wade = 0; this.onGround = true; this.tub = null; this.duck = 0; this.hold = this.stuck = false; this.ripples = []; this.ripI = 0; this.events = []; this.tilt = 0; this.rise = 0; this.air = 0; this.vault = null; this.balked = false;
    }
    down(...c) { return c.some(k => this.keys.has(k)); }
    room() { return BR.roomAt(Math.floor(this.x / CELL), Math.floor(this.z / CELL), this.s); }
    ground(x, z, q) { return BR.ground(x, z, this.y, this.s, q || this.there); }
    // Whoever drops off the side of a stone staircase comes down hard against it, nearer than anybody can walk up to it, and would
    // look inside. They are moved over until there is room for a body between, unless something else is in the way. The same beside
    // whatever else stands up from the floor higher than a step: the side of a pit, a plinth
    aside(dt, fits) {
      if (this.vy <= 0 || this.swim) {
        let sx = 0, sz = 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (this.ground(this.x + a * 0.2, this.z + b * 0.2).y - this.y > 0.5) { sx -= a; sz -= b; }
        if (sx || sz) { const x = this.x + sx * dt * 1.6, z = this.z + sz * dt * 1.6, [a, b] = BR.push(x, z, this.s, R, this.y - this.s * RISE + 0.12, this.y - this.s * RISE + 1.7); if (Math.hypot(a - x, b - z) < 0.02 && fits(x, z)) { this.x = x; this.z = z; } }
      }
      const near = {}; for (const [a, b] of [[-R, -R], [R, -R], [-R, R], [R, R]]) near[Math.floor((this.x + a) / SIDE) + ',' + Math.floor((this.z + b) / SIDE)] = 1;
      for (const k in near) {
        const [bx, bz] = k.split(',').map(Number), X = this.x - bx * SIDE, Q = this.z - bz * SIDE;
        for (const w of BR.blockAt(bx, bz, this.s).walks) {
          if (!w.solid || X < w.x0 - R || X > w.x1 + R || Q < w.z0 - R || Q > w.z1 + R) continue; const px = clamp(X, w.x0, w.x1), pz = clamp(Q, w.z0, w.z1), dx = X - px, dz = Q - pz, d = Math.hypot(dx, dz); if (d < 1e-4 || d >= R || this.s * RISE + BR.climb(w, px, pz) - this.y < 0.5) continue;
          const go = Math.min(R - d, dt * 1.6), x = this.x + dx / d * go, z = this.z + dz / d * go, [a, b] = BR.push(x, z, this.s, R, this.y - this.s * RISE + 0.12, this.y - this.s * RISE + 1.7); if (Math.hypot(a - x, b - z) < 0.02 && fits(x, z)) { this.x = x; this.z = z; }
        }
      }
    }
    // How far ahead the nearest parapet is that you could go over in the direction (dx, dz): a gallery's, a staircase's, the
    // rail of a platform, a bench, a chair, and for whoever runs a counter too. 0: none within reach, or no room above it or behind it. this.wide: how much further than that one has to get
    // Does one of the stone parapets along the flights of the halls run between (x0, z0) and (x1, z1), at the height of the body? Low down on a flight the step beside it is no hindrance, and one walked right through
    flank(x0, z0, x1, z1) {
      const bx = Math.floor(x1 / SIDE), bz = Math.floor(z1 / SIDE), ox = bx * SIDE, oz = bz * SIDE, i = Math.min(N - 1, Math.floor((x1 - ox) / CELL)) + Math.min(N - 1, Math.floor((z1 - oz) / CELL)) * N; for (let s = this.s; s >= Math.max(0, this.s - 1); s--) {
        const L = BR.blockAt(bx, bz, s), bin = L.bins[i]; if (bin) for (const w of bin) {
          if (w.kind !== 'flight' || L.rooms[w.room].theme === Z.CAVE) continue; const along = w.dir < 2, a = along ? x1 - ox : z1 - oz, a0 = along ? w.x0 : w.z0, a1 = along ? w.x1 : w.z1; if (a < a0 || a > a1) continue; const t = (a - a0) / (a1 - a0), y = s * RISE + lerp(w.y0, w.y1, w.dir & 1 ? 1 - t : t); if (this.y + 0.12 > y + 1.0 || !w.solid && this.y + 1.6 < y - 0.42) continue;
          const p = along ? z0 - oz : x0 - ox, q = along ? z1 - oz : x1 - ox; const c0 = along ? w.z0 : w.x0, c1 = along ? w.z1 : w.x1; for (const [c, out] of [[c0, -1], [c0 + 0.16, 1], [c1 - 0.16, -1], [c1, 1]]) if ((p - c) * out > 0 && (q - c) * out < 0) return true;
        }
      } return false;
    }
    rail(dx, dz) {
      const s = this.s, foot = this.y - s * RISE, q = {}, hw = this.here, fast = Math.hypot(this.vx, this.vz) > 3.4; this.wide = 0.5; this.over = this.onto = null; let gx = Math.floor(this.x / CELL), gz = Math.floor(this.z / CELL);
      for (let d = 0.2; d < 0.95; d += 0.1) {
        const x = this.x + dx * d, z = this.z + dz * d, cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), t = cx !== gx ? BR.edgeW(Math.max(cx, gx), gz, s) : 0, u = cz !== gz ? BR.edgeN(cx, Math.max(cz, gz), s) : 0; gx = cx; gz = cz;
        for (const e of [t, u]) if (e && e !== E.RAIL && !BR.PASS[e]) return 0;
        let hit = t === E.RAIL || u === E.RAIL, thing = null;
        if (!hit) { const bx = Math.floor(x / SIDE), bz = Math.floor(z / SIDE), ox = x - bx * SIDE, oz = z - bz * SIDE, list = BR.blockAt(bx, bz, s).hits[Math.min(N - 1, Math.floor(ox / CELL)) + Math.min(N - 1, Math.floor(oz / CELL)) * N]; thing = list && list.find(h => (h.rail || fast && h.perch && h.hop) && ox > h.x0 && ox < h.x1 && oz > h.z0 && oz < h.z1 && foot + 0.12 < h.y1 && foot + 1.2 > h.y0); hit = !!thing; if (thing && thing.hop) return this.clears(thing, dx, dz, bx * SIDE, bz * SIDE) ? d : 0; }
        if (!hit && hw.edge) hit = hw.y - BR.ground(x, z, this.y, s, q).y > 0.75; if (!hit) hit = this.flank(this.x + dx * (d - 0.1), this.z + dz * (d - 0.1), x, z);
        if (hit) return BR.ground(this.x + dx * (d + 0.4), this.z + dz * (d + 0.4), this.y + OVER, s, q).head > this.y + OVER + 1.7 ? d : 0;
      }
      return 0;
    }
    // Can one get over a piece of furniture in one go? It is as deep as `hop` says, the whole of it, and behind it must be room for a body, at once or a little further on, with no wall on the way
    clears(h, dx, dz, X, Z) {
      const s = this.s, b = h.hop, far = (p, d, lo, hi) => (Math.abs(d) < 1e-6 ? 1e9 : Math.max((lo - p) / d, (hi - p) / d)), out_ = Math.min(far(this.x - X, dx, b.x0, b.x1), far(this.z - Z, dz, b.z0, b.z1)); if (!(out_ > 0 && out_ < 2.2)) return false;
      const high = this.y - s * RISE + OVER, free = (l, r, y0, y1) => { const x = this.x + dx * l, z = this.z + dz * l, o = BR.push(x, z, s, r, y0, y1); return Math.hypot(o[0] - x, o[1] - z) < 0.04; };
      for (const more of [0.04, 0.22, 0.45, 0.75]) {
        const l = out_ + R + more, g = BR.ground(this.x + dx * l, this.z + dz * l, this.y + 0.1, s, {}).y, f = g - s * RISE; if (Math.abs(g - this.y) > 0.6 || !free(l, R, f + 0.12, f + 1.7)) continue;
        let way = true; for (let u = 0.3; u < l; u += 0.3) if (!free(u, 0.16, high + 0.02, high + 1.5)) way = false; if (!way) break; this.wide = l; this.over = h.on || 'stone'; return true;
      }
      for (const more of [0.24, 0.42, 0.60]) {             // no room behind it, as with a chair at a counter: over the chair and onto the counter then
        const l = out_ + more, x = this.x + dx * l, z = this.z + dz * l, q = BR.ground(x, z, this.y + 1.1, s, {}), top = q.y - s * RISE; if (!(q.w && q.w.perch) || q.y - this.y < 0.2 || q.y - this.y > 1.2) continue;
        if ([0.25, 0.5, 0.75, 1].every(k => free(l * k, 0.12, top + 0.15, top + 1.1))) { this.onto = { x, z, y: q.y, on: q.on, roof: q.w.roof }; break; }
      }
      return false;
    }
    // Something one can climb onto, in the direction (dx, dz) and within reach: where one comes to stand on it and how high that is, or null.
    // Whoever is held up, by a wall beside it perhaps, gets hold of it to the left and right of where they go as well
    perch(dx, dz) {
      const s = this.s, foot = this.y - s * RISE, q = {};
      for (const turn of this.stuck ? [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05] : [0]) {
        const c = Math.cos(turn), e = Math.sin(turn), ax = dx * c - dz * e, az = dx * e + dz * c;
        for (let d = 0.2; d < 0.75; d += 0.1) {
          const x = this.x + ax * d, z = this.z + az * d, bx = Math.floor(x / SIDE), bz = Math.floor(z / SIDE), ox = x - bx * SIDE, oz = z - bz * SIDE, list = BR.blockAt(bx, bz, s).hits[Math.min(N - 1, Math.floor(ox / CELL)) + Math.min(N - 1, Math.floor(oz / CELL)) * N], h = list && list.find(h => h.perch && ox > h.perch.x0 && ox < h.perch.x1 && oz > h.perch.z0 && oz < h.perch.z1 && foot + 0.12 < h.y1); if (!h) continue;
          const w = h.perch, in_ = (v, a, b) => { const m = Math.min(0.26, (b - a) / 2); return clamp(v, a + m, b - m); }, X = bx * SIDE + in_(ox + ax * 0.45, w.x0, w.x1), Q = bz * SIDE + in_(oz + az * 0.45, w.z0, w.z1); BR.ground(X, Q, this.y + 1.1, s, q);
          const top = q.y - s * RISE, free = [0.25, 0.5, 0.75, 1].every(k => { const u = lerp(this.x, X, k), v = lerp(this.z, Q, k), o = BR.push(u, v, s, 0.12, top + 0.15, top + 1.1); return Math.hypot(o[0] - u, o[1] - v) < 0.02; });   // no wall in between
          if (free && q.w && q.w.perch && q.y - this.y > 0.2 && q.y - this.y < 1.6) return { x: X, z: Q, y: q.y, on: q.on, roof: q.w.roof }; break;
        }
      }
      return null;
    }
    climb(q) { const dx = q.x - this.x, dz = q.z - this.z, l = Math.hypot(dx, dz) || 0.01; this.vault = { dx: dx / l, dz: dz / l, v: clamp(l * 2.8, 1.2, 2.6), left: l, top: q.y + 0.03, t: 0, up: true, on: q.on, roof: q.roof }; this.events.push([q.on, 0.5]); this.onGround = false; this.air = 9; }
    // Height of the water where you are (still, without its swell), or far below when there is none under you. tub: it is that of a paddling pool
    sea(floor) { const v = BR.seaAt(this.x, this.z, this.s); this.tub = v === null && this.y > this.s * RISE - 0.6 ? BR.tubAt(this.x, this.z, this.s) : null; const top = v !== null ? this.s * RISE + v : this.tub ? this.tub.top : -1e6; return floor < top ? top : -1e6; }
    // How high the swell lifts it right now
    lift(x, z, t) { const r = BR.roomAt(Math.floor(x / CELL), Math.floor(z / CELL), this.s); return BR.swell(x, z, t % 3600) * PLACES[r.theme].swell; }

    // Keep the storey in step with the feet: up through a stair opening, down through any hole
    settle() {
      const sub = q => BR.subH(Math.floor(this.x / SUBM), Math.floor(this.z / SUBM), q);
      if (this.s < FLOORS - 1 && this.y > (this.s + 1) * RISE - 0.45 && sub(this.s + 1) === VOID) this.s++;
      while (this.s > 0 && this.y < this.s * RISE - 0.5 && sub(this.s) === VOID) this.s--;
    }
    ripple(t, a) { this.ripples[this.ripI++ % 10] = [this.x, this.z, t % 3600, a]; }

    update(dt, t) {
      const f = (this.down('KeyW', 'ArrowUp') ? 1 : 0) - (this.down('KeyS', 'ArrowDown') ? 1 : 0) + this.move[1], s = (this.down('KeyD', 'ArrowRight') ? 1 : 0) - (this.down('KeyA', 'ArrowLeft') ? 1 : 0) + this.move[0];
      if (this.seat) { BR.seats.rest(this, dt, f || s || this.down('Space'), f, this.down('Space')); return; } if (this.nod) { this.nod *= Math.exp(-dt * 6); if (Math.abs(this.nod) < 1e-3) this.nod = 0; }
      const l = Math.max(1, Math.hypot(f, s)), shift = this.down('ShiftLeft', 'ShiftRight'), run = BR.Player.auto ? !shift : shift || Math.hypot(...this.move) > 0.95, brisk = run && Math.hypot(f, s) > 0.55, dive = this.down('KeyC'), up = this.down('Space');
      this.settle(); let here = this.ground(this.x, this.z, this.here), sea = this.sea(here.y);
      const ground = here.y, depth = sea - ground, wasSwim = this.swim;
      this.swim = depth > 0 && ground + EYE < sea + 0.17 && this.y < sea - 0.6; this.wade = depth > 0 && this.y < sea ? Math.min(depth, sea - this.y) : 0;
      let speed = run ? 4.7 : 2.55; if (this.swim) speed = run ? 2.3 : 1.7; else speed *= (1 - 0.5 * clamp(this.wade / 1.3, 0, 1)) * (1 + 0.5 * this.duck);

      const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), mx = (-sn * f + cs * s) / l * speed, mz = (-cs * f - sn * s) / l * speed;
      // Off you go: from the floor, from any step of a staircase, or a moment after the edge. Walking against a parapet: over it
      const low = this.y - ground; this.air = this.onGround || this.swim ? 0 : (this.air || 0) + dt; if (!up) this.balked = false; if (!f && !s) this.hold = false;
      if (up && !this.swim && !this.vault && !this.hauling && this.wade < 0.3 && ((this.onGround && low < 0.45 && low > -0.3) || (!this.onGround && this.air < 0.13 && this.vy <= 0))) {
        const go = Math.hypot(mx, mz), over = go > 0.1 && !this.balked ? this.rail(mx / go, mz / go) : 0, onto = !over && go > 0.1 && !this.balked ? this.onto || this.perch(mx / go, mz / go) : null; this.hold = false;
        if (over) { this.vault = { dx: mx / go, dz: mz / go, v: Math.max(2.8, Math.hypot(this.vx, this.vz)), left: this.over ? this.wide : over + 0.5, top: Math.max(ground, this.y) + OVER, t: 0 }; this.events.push([this.over || 'stone', 0.5]); }
        else if (onto) this.climb(onto);
        else { if (low < 0) { this.y = ground; this.dip += low; } this.vy = 3.1; this.y += 0.01; }
        this.onGround = false; this.air = 9;
      } else if (up && !this.onGround && !this.swim && !this.vault && !this.balked && this.wade < 0.3) { const go = Math.hypot(mx, mz), onto = go > 0.1 ? this.perch(mx / go, mz / go) : null; if (onto) this.climb(onto); }   // jumped too early: one gets hold of it in the air
      const leap = this.vault; if (leap) { this.vx = leap.dx * leap.v; this.vz = leap.dz * leap.v; leap.t += dt; }

      const k = leap ? 0 : 1 - Math.exp(-dt * (this.swim ? 2.6 : this.onGround ? 11 : 3)); this.vx += (mx - this.vx) * k; this.vz += (mz - this.vz) * k;

      // Move one axis at a time so ledges can be slid along; water lets you haul yourself out onto a deck
      const haul = this.wade > 0.25 || this.hauling, deck = this.s * RISE + 0.02, ledge = {}; let hauling = false, top = 0;
      const fits = (x, z) => { const q = this.ground(x, z); return q.head > this.y + 1.7 && q.y - this.y <= 0.5; };
      // (px, pz) is a point one body radius ahead: stairs and open landings have parapets, and flights have undersides
      const ok = (x, z, px, pz) => { if (!fits(x, z) || !leap && this.flank(this.x, this.z, px, pz)) return false; const q = this.ground(px, pz); if (this.hold && here.w && here.w.perch && this.y - q.y > 0.45) return false;   // just climbed up, the key still down: one does not run off the other side
        return q.head > this.y + 1.7 && !(here.edge && this.y - here.y < (leap ? 0.6 : 1) && here.y - q.y > 0.75 && !(this.wade > 0 && here.w && (here.w.dir < 2) === (px !== x))); };   // off the foot of a flight into deep water is fine
      // Something solid ahead that rises out of the water no higher than the floor of this storey: up you go, and then onto it
      const grab = (px, pz) => { if (!haul || this.flank(this.x, this.z, px, pz)) return; BR.ground(px, pz, deck, this.s, ledge); if (ledge.y > this.y - 0.02 && ledge.y > here.y + 0.45 && ledge.y <= deck && ledge.head > ledge.y + 1.7) { hauling = true; top = ledge.y; } };
      const n = Math.max(1, Math.ceil(Math.hypot(this.vx, this.vz) * dt / 0.12)), ox = this.x, oz = this.z, foot = this.y - this.s * RISE;
      for (let i = 0; i < n; i++) {
        const [a, b] = BR.push(this.x + this.vx * dt / n, this.z + this.vz * dt / n, this.s, R, foot + 0.12, foot + 1.7), da = Math.sign(a - this.x) * R, db = Math.sign(b - this.z) * R;
        if (Math.abs(mx) > 0.4) grab(a + Math.sign(mx) * R, this.z); if (ok(a, this.z, a + da, this.z)) this.x = a; else if (!hauling) this.vx = 0;
        if (Math.abs(mz) > 0.4) grab(this.x, b + Math.sign(mz) * R); if (ok(this.x, b, this.x, b + db)) this.z = b; else if (!hauling) this.vz = 0;
        here = this.ground(this.x, this.z, this.here);
      }
      const belt = here.w && here.w.run && this.onGround && !leap ? here.w.run * BR.metro.SPEED * 0.894 * Math.min(1, this.world.view.U.uPower.value) * dt : 0; if (belt) { const w = here.w, x = this.x + belt * (w.dx || 0), z = this.z + belt * (w.dz === undefined ? 1 : w.dz), q = this.ground(x, z); if (Math.abs(q.y - this.y) < 0.5) { this.x = x; this.z = z; this.y = q.y; } }   // on an escalator
      this.hauling = hauling; if (!hauling && !leap) this.aside(dt, fits); const moved = Math.hypot(this.x - ox, this.z - oz); this.walked += moved; this.stuck = moved < 0.6 * Math.hypot(mx, mz) * dt;

      this.settle(); here = this.ground(this.x, this.z, this.here); const g = here.y; sea = this.sea(g); const heave = sea > -1e5 ? this.lift(this.x, this.z, t) : 0;
      if (!this.onGround && !this.swim && this.vy > 0 && this.y < g && g - this.y < 0.3) this.y = g + 0.002;   // jumping up a staircase: the steps rise with you
      if (this.vy > 0 && here.head > this.y + 1 && this.y + 1.72 > here.head) { this.y = Math.max(g, here.head - 1.72); this.vy = 0; }   // mind your head
      if (leap) {                                            // hands on the coping, legs over, and down on the other side
        if (!leap.up && g > leap.top - OVER && g < leap.top) leap.top = g + OVER; this.y += clamp((leap.top + 0.06 - this.y) * 9, 0, leap.up ? 3.1 : 3.8) * dt; if (this.y > leap.top) this.y = leap.top; this.vy = 0; this.onGround = false; this.dip += (-0.2 - this.dip) * (1 - Math.exp(-dt * 16));
        leap.left -= (this.x - ox) * leap.dx + (this.z - oz) * leap.dz; if (leap.left <= (leap.up ? 0.03 : 0) || leap.t > (leap.up ? 1.4 : 1.1)) { this.balked = leap.left > 0.1; this.vault = null; if (leap.up) { this.vx = this.vz = 0; if (!this.balked) { this.hold = true; this.events.push([leap.on, 0.9]); } } }
      } else if (hauling && g < top - 0.02) { this.y = Math.min(top, this.y + 2.3 * dt); this.vy = 0; this.onGround = false; }
      else if (this.swim && g < sea) {
        const eye = this.y + EYE, surf = sea + heave + 0.19 + Math.sin(t * 1.7) * 0.02; let want;
        if (dive) want = -1.5; else if (up) want = 1.5; else want = clamp((surf - eye) * 2.6, -0.9, 0.85);
        if (this.under && f) want += Math.sin(this.pitch) * f * 1.5;
        if (eye > surf && want > 0) want = 0;
        this.vy += (want - this.vy) * (1 - Math.exp(-dt * 4)); this.y += this.vy * dt; if (this.y < g) { this.y = g; this.vy = 0; } this.onGround = false;
      } else if (this.y < g - 0.001) {                       // stepping or hauling up
        this.y = Math.min(g, this.y + dt * (g - this.y > 0.6 ? 2.4 : 3.4)); this.vy = 0; this.onGround = true;
      } else if (this.y > g + 0.001) {
        const drop = this.y - g;
        if (this.onGround && drop < 0.45) this.y = Math.max(g, this.y - dt * 3.2);
        else { if (this.onGround) this.fell = this.y; this.onGround = false; this.vy = Math.max(-24, this.vy - 9.8 * dt * (this.y < sea ? 0.35 : 1)); if (this.y < sea) this.vy *= Math.exp(-dt * 3); this.y += this.vy * dt; if (this.y <= g) { this.land(-this.vy); this.y = g; this.vy = 0; this.onGround = true; } }
      } else {
        this.onGround = true; this.vy = 0;
      }
      if (this.tub && g < sea) {                             // a paddling pool: in with a jump, or down from its rim, and out again
        if (this.y < sea && this.prevY >= sea) { const p = clamp(-this.vy / 2.2, 0.35, 1.4); this.events.push(['paddle', p]); this.ripple(t, 1.5 * p); this.ripple(t + 0.10, 1.1 * p); } else if (this.y >= sea && this.prevY < sea) { this.events.push(['emerge', 0.28]); this.ripple(t, 0.8); }
      } else if (!this.onGround && this.y < sea && g < sea && this.prevY >= sea && this.vy < -1) { this.events.push(['splash', clamp(-this.vy / 5, 0.3, 1.8)]); for (let i = 0; i < (this.vy < -6 ? 4 : 2); i++) this.ripple(t + i * 0.12, 1.6); }
      if (this.prevWade > 0.25 && this.wade === 0) this.events.push(['emerge', 0.6]);
      if (!wasSwim && this.swim) this.events.push(['swim', 0.7]);
      this.prevY = this.y; this.prevWade = this.wade;

      // Footfalls
      const sp = moved / Math.max(dt, 1e-4), len = this.swim ? 1.5 : brisk ? 1.15 : 0.78; this.stride += moved;
      if (this.stride > len && (this.onGround || this.swim)) { this.stride = 0; this.events.push([this.swim ? 'swim' : this.wade > 0.08 ? 'wade' : this.footing(), brisk ? 1 : 0.6, this.wade]); if (this.wade > 0.02) this.ripple(t, this.swim ? 0.9 : 0.7); }
      const amp = this.swim ? 0 : clamp(sp / 4, 0, 1); this.bob += dt * sp * Math.PI / len; this.dip += (0 - this.dip) * (1 - Math.exp(-dt * 7));
      this.bobY = (Math.abs(Math.sin(this.bob)) - 0.5) * 0.05 * amp; this.bobX = Math.sin(this.bob) * 0.018 * amp;
      this.tilt += (-s * 0.012 * Math.min(1, sp / 2) - this.tilt) * (1 - Math.exp(-dt * 6));
      // On the roof of a car one has to keep one's head down
      { const q = this.vault || this.here.w, low = q && q.roof ? Math.min(0, this.s * RISE + q.roof - EYE - this.y) : 0; this.duck += (low - this.duck) * (1 - Math.exp(-dt * (low < this.duck ? 14 : 3.5))); }
      this.pitch = clamp(this.pitch, -1.5, 1.5);
    }
    footing() { const h = this.here.on; if (h) return h; const th = this.room(); return th.theme === Z.MEADOW ? 'grass' : th.theme === Z.WELL || th.theme === Z.GARAGE ? 'stone' : th.floor[0] === BR.T.CARPET ? 'carpet' : 'tile'; }
    land(v) { if (v > 1.5) { this.dip = -Math.min(0.22, v * 0.035); if (this.wade <= 0) this.events.push([this.footing(), clamp(0.55 + v * 0.07, 0.75, 1.4)]); } if (v > 6) this.dip = -0.75; }

    place(cam, t) {
      const idle = Math.sin(t * 0.9) * 0.006, x = this.x + Math.cos(this.yaw) * (this.bobX || 0), z = this.z - Math.sin(this.yaw) * (this.bobX || 0), still = this.sea(this.here.y === undefined ? this.y : this.here.y), sea = still > -1e5 ? still + this.lift(x, z, t) : -1e6;
      let ey = this.y + EYE + this.duck + (this.bobY || 0) + this.dip + idle;
      if (Math.abs(ey - sea) < 0.10) ey = sea + (ey > sea ? 0.10 : -0.10);   // never let the near plane straddle the surface
      cam.position.set(x, ey, z); cam.rotation.set(clamp(this.pitch + (this.nod || 0), -1.55, 1.55), this.yaw, this.tilt + Math.sin(t * 0.37) * 0.0025); const ride = BR.rides; if (ride && ride.aboard) { cam.position.x += ride.sway * 1.6; cam.position.y += ride.lift; cam.rotation.z += ride.sway + (ride.lean || 0) * Math.cos(this.yaw); } this.under = ey < sea; this.surface = still;
    }
  };
});
