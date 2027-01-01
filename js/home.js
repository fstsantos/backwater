/* What has been left behind in the houses of the neighbourhood and in their cellars: old sofas, television sets that nobody has switched
   off and that receive nothing but snow, beds, boxes, a kitchen, a bicycle without its wheel. Here it is decided what stands where in a
   house; streets.js asks for it, because it is in the way of the legs. furniture.js gives it its shape, tubes.js sees to the sets.
   Plan of a house: u along its front, v from the front to the back, see streets.js. A thing looks towards (sin a, -cos a) in it */
'use strict';
BR.module(function (BR) {
  const { Rng, clamp, lerp } = BR, H_ = BR.streets, { DEPTH, OUT, IN, BREAST, DEEP, HATCH } = H_.SIZE;
  const B = 0.25;                                          // how thick the walls of a cellar are
  const way = a => [Math.sin(a), -Math.cos(a)], SIDES = [Math.PI / 2, -Math.PI / 2, Math.PI, 0];      // how something looks that stands with its back to the wall on side 0 (least u), 1 (most u), 2 (least v), 3 (most v)

  // ---- what stands where -----------------------------------------------------------------------
  // The floor a thing takes up: [u0, u1, v0, v1]
  const ground = q => q.box || (q.box = reach(q)), reach = q => { const [s, c] = way(q.a), turned = Math.abs(s) > Math.abs(c), hu = (turned ? q.d : q.w) / 2, hv = (turned ? q.w : q.d) / 2; return [q.u - hu, q.u + hu, q.v - hv, q.v + hv]; };
  const meet = (a, b, m = 0) => a[0] < b[1] + m && a[1] > b[0] - m && a[2] < b[3] + m && a[3] > b[2] - m;

  // The rooms of a house, each with its ways in, its windows and the floor that has to stay free: no. u0 to v1: from wall to wall
  function rooms(H, P) {
    const { W, D, stairs: st, hearth: he } = P, all = [];
    P.floors.forEach((fl, k) => { const leaves = H_.leaves(H, P, fl); fl.list.forEach((q, i) => {
      const R = { k, i, y: fl.y, lid: fl.ceil, tiled: !!q.tiled, u0: q.u0 + (q.u0 === -W ? OUT : IN / 2), u1: q.u1 - (q.u1 === W ? OUT : IN / 2), v0: q.v0 + (q.v0 === 0 ? OUT : IN / 2), v1: q.v1 - (q.v1 === D ? OUT : IN / 2), ways: [], wins: [], no: [], things: [], hung: [], goals: [] };
      for (const w of fl.walls) for (const o of w.ops) { const c = (o.a + o.b) / 2, side = w.along ? (c < q.u0 || c > q.u1 ? -1 : Math.abs(w.c - q.v0) < 0.2 ? 2 : Math.abs(w.c - q.v1) < 0.2 ? 3 : -1) : c < q.v0 || c > q.v1 ? -1 : Math.abs(w.c - q.u0) < 0.2 ? 0 : Math.abs(w.c - q.u1) < 0.2 ? 1 : -1; if (side >= 0) (o.win ? R.wins : R.ways).push({ side, a: o.a, b: o.b, y0: o.y0 - fl.y, y1: o.y1 - fl.y, main: o.main }); }
      const strip = (side, a, b, deep) => (side < 2 ? [side ? R.u1 - deep : R.u0, side ? R.u1 : R.u0 + deep, a, b] : [a, b, side > 2 ? R.v1 - deep : R.v0, side > 2 ? R.v1 : R.v0 + deep]); R.strip = strip;
      for (const o of R.ways) { const c = (o.a + o.b) / 2; R.no.push(strip(o.side, o.a - 0.12, o.b + 0.12, 1.0)); R.goals.push(o.side < 2 ? [o.side ? R.u1 - 0.45 : R.u0 + 0.45, c] : [c, o.side > 2 ? R.v1 - 0.45 : R.v0 + 0.45]); if (o.main) { const h = H.door - 0.5 * (H.flip ? -1 : 1); R.no.push([h - 0.42, h + 0.42, R.v0, R.v0 + 1.15]); } }
      for (const l of leaves) { const a = Math.min(l.h, l.h + l.d * 1.02), b = Math.max(l.h, l.h + l.d * 1.02), c0 = l.w.c + (l.k > 0 ? 0 : -0.50), c1 = l.w.c + (l.k > 0 ? 0.50 : 0), box = l.w.along ? [a, b, c0, c1] : [c0, c1, a, b]; if (meet(box, [R.u0, R.u1, R.v0, R.v1])) R.no.push(box); }
      if (st && k === 0 && q.v0 === 0) {                   // the stairs climb along the back of the front room
        R.v1 = st.v0 - 0.05; const lo = Math.min(st.from, st.to), hi = Math.max(st.from, st.to), mid = (st.from + st.to) / 2; R.back = [Math.min(mid, st.to), Math.max(mid, st.to)]; const foot = st.from - st.m * 0.6; R.no = R.no.filter(b => b[2] < R.v1); R.no.push([Math.min(st.from, st.from - st.m * 1.5), Math.max(st.from, st.from - st.m * 1.5), R.v1 - 0.95, R.v1]); R.goals = R.goals.filter(g => g[1] < R.v1); R.goals.push([foot, R.v1 - 0.35]);
        for (const o of R.ways) if (o.side === 3) { const c = (o.a + o.b) / 2; R.no.push([c - 0.6, c + 0.6, R.v1 - 0.95, R.v1]); R.goals.push([c, R.v1 - 0.35]); } R.ways = R.ways.filter(o => o.side !== 3); R.under = [lo, hi];
      }
      if (st && k === 1 && q.v0 > 0 && q.v1 < D && q.u1 - q.u0 > 2 * W - 0.1) R.landing = true;
      { const a = he.v, b = he.v + he.s * (DEEP + (k ? 0.02 : 0.40)); if (he.u > R.u0 && he.u < R.u1 && (a + b) / 2 > R.v0 && (a + b) / 2 < R.v1 + 0.05) { R.hearth = [he.u - BREAST - 0.12, he.u + BREAST + 0.12, Math.min(a, b), Math.max(a, b)]; R.no.push(R.hearth); if (!k) R.no.push([he.u - 0.5, he.u + 0.5, Math.min(b, b + he.s * 0.6), Math.max(b, b + he.s * 0.6)]); } }
      all.push(R);
    }); });
    return all;
  }

  // Things that help to fill a room. r: the dice
  const fits = (R, b, m = 0.05) => b[0] > R.u0 - 0.001 && b[1] < R.u1 + 0.001 && b[2] > R.v0 - 0.001 && b[3] < R.v1 + 0.001 && !R.no.some(o => meet(b, o)) && !R.things.some(q => !q.flat && meet(b, ground(q), m));
  const put = (R, q, sure) => { q.box = null; if (!sure && !fits(R, ground(q))) return null; q.y = (q.y || 0) + R.y; R.things.push(q); return q; };
  // Every place with its back to a wall where something w wide, d deep and h high has room, in front of no window unless it is low
  function walls(R, w, d, h, sides = [0, 1, 2, 3]) {       // h: up to where; the curtains of a window hang a hand's breadth past it
    const o = []; for (const side of sides) {
      const band = side < 2 ? [side ? R.u1 - d - 0.1 : R.u0, side ? R.u1 : R.u0 + d + 0.1, R.v0, R.v1] : [R.u0, R.u1, side > 2 ? R.v1 - d - 0.1 : R.v0, side > 2 ? R.v1 : R.v0 + d + 0.1], full = R.no.filter(b => meet(b, band)), more = R.things.filter(q => !q.flat && meet(ground(q), band, 0.05)).map(ground); if (full.some(b => side < 2 ? b[2] <= R.v0 && b[3] >= R.v1 : b[0] <= R.u0 && b[1] >= R.u1)) continue;      // what is in the way along this wall
      const [lo, hi] = side < 2 ? [R.v0, R.v1] : side === 3 && R.back ? [Math.max(R.u0, R.back[0]), Math.min(R.u1, R.back[1])] : [R.u0, R.u1];
      for (let c = lo + w / 2 + 0.05; c <= hi - w / 2 - 0.05 + 1e-6; c += 0.2) { const g = d / 2 + 0.03, q = { a: SIDES[side], w, d, h, side, c, u: side === 0 ? R.u0 + g : side === 1 ? R.u1 - g : c, v: side === 2 ? R.v0 + g : side === 3 ? R.v1 - g : c }; if (h > 0.84 && R.wins.some(e => e.side === side && e.a < c + w / 2 + 0.26 && e.b > c - w / 2 - 0.26)) continue; const b = ground(q); if (b[0] > R.u0 - 0.001 && b[1] < R.u1 + 0.001 && b[2] > R.v0 - 0.001 && b[3] < R.v1 + 0.001 && !full.some(e => meet(b, e)) && !more.some(e => meet(b, e, 0.05))) o.push(q); }
    } return o;
  }
  // A corner is the best place for what nobody needs any more
  const corner = (R, q) => { const e = q.side < 2 ? Math.min(q.c - R.v0, R.v1 - q.c) : Math.min(q.c - R.u0, R.u1 - q.c); return -e; };
  const against = (R, r, kind, w, d, h, more, how) => { const l = walls(R, w, d, more && more.tall || h, more && more.sides); if (!l.length) return null; const q = how ? l.map(e => [e, how(e) + r.f() * 0.5]).sort((a, b) => b[1] - a[1])[0][0] : r.pick(l); return put(R, Object.assign(q, { kind, s: r.int(1e9) }, more), true); };
  // Can one still get from every way in to every other? What was put there last goes, until one can
  function open(R) {
    const G = 0.2, n = Math.ceil((R.u1 - R.u0) / G), m = Math.ceil((R.v1 - R.v0) / G), at = (u, v) => clamp(Math.floor((u - R.u0) / G), 0, n - 1) + clamp(Math.floor((v - R.v0) / G), 0, m - 1) * n;
    for (;;) {
      const shut = new Uint8Array(n * m), solid = R.things.filter(q => !q.flat && !q.free).map(ground); if (R.hearth) solid.push(R.hearth); for (const b of R.solid || []) solid.push(b);
      for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const u = R.u0 + (i + 0.5) * G, v = R.v0 + (j + 0.5) * G; if (u < R.u0 + 0.28 || u > R.u1 - 0.28 || v < R.v0 + 0.28 || v > R.v1 - (R.under ? 0 : 0.28)) shut[i + j * n] = 1; }
      for (const b of solid) for (let j = Math.max(0, Math.floor((b[2] - 0.33 - R.v0) / G)); j < m && R.v0 + (j + 0.5) * G < b[3] + 0.33; j++) for (let i = Math.max(0, Math.floor((b[0] - 0.33 - R.u0) / G)); i < n && R.u0 + (i + 0.5) * G < b[1] + 0.33; i++) { const u = R.u0 + (i + 0.5) * G, v = R.v0 + (j + 0.5) * G, x = Math.max(b[0] - u, 0, u - b[1]), y = Math.max(b[2] - v, 0, v - b[3]); if (x * x + y * y < 0.109) shut[i + j * n] = 1; }
      const go = R.goals.map(g => at(g[0], g[1])), q = [], seen = new Uint8Array(n * m); if (!go.length) return; q.push(go[0]); seen[go[0]] = 1;
      while (q.length) { const c = q.pop(), i = c % n; for (const [d, ok] of [[1, i < n - 1], [-1, i > 0], [n, c + n < n * m], [-n, c >= n]]) if (ok && !seen[c + d] && !shut[c + d]) { seen[c + d] = 1; q.push(c + d); } }
      const last = R.things.length - 1; if (go.every(g => seen[g]) || last < 0) return; let i = last; while (i > 0 && (R.things[i].flat || R.things[i].free)) i--; R.things.splice(i, 1);
    }
  }

  // ---- kinds of rooms
  const SETS = [{ w: 1.00, d: 0.50, h: 0.82 }, { w: 0.58, d: 0.44, h: 0.95 }, { w: 1.05, d: 0.48, h: 0.98 }];      // a wooden cabinet, a small one on whatever there was, one of the last with a tube, on a bench with a recorder
  const tv = (R, r, at, more) => Object.assign(at, { kind: 'tv', s: r.int(1e9), on: r.chance(0.74) ? r.weighted([[1, 6], [2, 2], [3, 2]]) : 0 }, more);
  const couch = n => ({ w: n * 0.60 + 0.36, d: 0.90, h: 0.86, n });
  // A television set against a wall, and across from it something to sit on; between them a rug and a low table
  function watch(R, r, more = {}) {
    const t = more.t === undefined ? r.weighted([[0, 4], [1, 4], [2, 3]]) : more.t, k = SETS[t], far = q => { const [a, b] = way(q.a); return a > 0.5 ? R.u1 - q.u : a < -0.5 ? q.u - R.u0 : b > 0.5 ? R.v1 - q.v : q.v - R.v0; }, l = walls(R, k.w, k.d, k.h).filter(q => far(q) > 2.5); if (!l.length) return null;
    for (let i = 0; i < 9; i++) {
      const at = Object.assign({}, r.pick(l)), [fu, fv] = way(at.a), n = more.n || (far(at) > 2.9 && r.chance(0.55) ? 3 : 2), c = couch(n), to = at.a + Math.PI, most = Math.min(3.1, far(at) - 0.5), s = lerp(Math.min(1.95, most), most, r.f()), off = r.range(-0.22, 0.22), q = Object.assign({ kind: 'couch', a: to, u: at.u + fu * s - fv * off, v: at.v + fv * s + fu * off, t: r.int(5), s: r.int(1e9) }, c); if (!fits(R, ground(q))) continue;
      const set = put(R, tv(R, r, at, { t }), true); put(R, q, true); set.seen = q;
      const mid = k.d / 2 + (s - c.d / 2 - k.d / 2) / 2; if (r.chance(0.6)) put(R, { kind: 'rug', flat: true, a: at.a, u: at.u + fu * (mid + 0.25), v: at.v + fv * (mid + 0.25), w: r.range(1.7, 2.2), d: Math.min(1.5, s - 0.5), h: 0.01, t: r.int(3), s: r.int(1e9) }, true);
      if (s > 2.35 && r.chance(0.7)) put(R, { kind: 'low', a: to, u: at.u + fu * (s - 1.02), v: at.v + fv * (s - 1.02), w: 0.92, d: 0.46, h: 0.38, t: r.int(3), s: r.int(1e9) });
      if (r.chance(0.55)) { const e = r.chance(0.5) ? 1 : -1, x = (c.w / 2 + 0.75) * e, a1 = at.a - e * Math.PI / 2, arm = Object.assign({ kind: 'couch', a: a1, u: at.u + fu * (s - 0.9) - fv * x, v: at.v + fv * (s - 0.9) + fu * x, t: r.chance(0.5) ? q.t : r.int(5), s: r.int(1e9) }, couch(1)); put(R, arm); }
      if (r.chance(0.55)) { const e = r.chance(0.5) ? 1 : -1, x = (c.w / 2 + 0.26) * e; put(R, { kind: 'lamp', a: to, u: q.u - fv * x + fu * 0.16, v: q.v + fu * x + fv * 0.16, w: 0.36, d: 0.36, h: 1.5, s: r.int(1e9) }); }
      return set;
    } return null;
  }
  const clutter = (R, r, n) => { for (let i = 0; i < n; i++) { const k = r.weighted([['cartons', 5], ['plant', 2], ['shelf', 2], ['clock', 1], ['phone', 2], ['stool', 1], ['roll', 1], ['papers', 2]]);
    if (k === 'cartons') against(R, r, k, r.range(0.8, 1.15), 0.62, 0.95, {}, q => corner(R, q)); else if (k === 'plant') against(R, r, k, 0.42, 0.42, 1.1, {}, q => corner(R, q)); else if (k === 'shelf') against(R, r, k, 0.90, 0.30, 1.75); else if (k === 'clock') against(R, r, k, 0.44, 0.28, 1.95); else if (k === 'phone') against(R, r, k, 0.34, 0.30, 0.15, { free: true }); else if (k === 'stool') against(R, r, k, 0.42, 0.42, 0.46, { t: r.int(2) }); else if (k === 'roll') against(R, r, k, 2.0, 0.30, 0.28); else { const u = r.range(R.u0 + 0.8, R.u1 - 0.8), v = r.range(R.v0 + 0.8, R.v1 - 0.8), q = { kind: k, flat: true, a: 0, u, v, w: 1.3, d: 1.3, h: 0.01, s: r.int(1e9) }; if (!R.hearth || !meet(ground(q), R.hearth)) put(R, q, true); } } };
  const hang = (R, r, n) => {                              // on the walls: pictures, one of them askew
    for (let i = 0; i < n; i++) { const w = r.range(0.34, 0.62), h = w * r.range(0.68, 0.84), l = []; for (let side = 0; side < (R.back ? 3 : 4); side++) { const [lo, hi] = side < 2 ? [R.v0, R.v1] : [R.u0, R.u1]; for (let c = lo + w / 2 + 0.3; c < hi - w / 2 - 0.3; c += 0.25) { const b = R.strip(side, c - w / 2 - 0.12, c + w / 2 + 0.12, 0.3); if (R.wins.concat(R.ways).some(e => e.side === side && e.a < c + w / 2 + 0.2 && e.b > c - w / 2 - 0.2) || R.hung.some(e => e.side === side && Math.abs(e.c - c) < (e.w + w) / 2 + 0.15) || R.things.some(q => !q.flat && q.h > 1.2 && meet(b, ground(q))) || (R.hearth && meet(b, R.hearth)) || R.no.some(e => e[3] - e[2] < 1.1 && e[1] - e[0] < 1.1 && meet(b, e))) continue; l.push([side, c]); } }
      if (!l.length) return; const [side, c] = r.pick(l); R.hung.push({ kind: 'picture', side, c, w, h, y: 1.52 + r.range(-0.08, 0.10), tilt: r.chance(0.45) ? r.range(-0.16, 0.16) : r.range(-0.015, 0.015), t: r.int(5), s: r.int(1e9) }); }
  };
  const curtains = (R, r, chance) => { const t = r.int(4); for (const o of R.wins) if (r.chance(chance)) R.hung.push({ kind: 'curtain', side: o.side, c: (o.a + o.b) / 2, w: o.b - o.a, h: o.y1 - o.y0, y: o.y0, t, s: r.int(1e9) }); };

  const ROOM = {
    living(R, r) { const set = watch(R, r); if (!set) against(R, r, 'couch', couch(2).w, 0.90, 0.86, { n: 2, t: r.int(5) }); if (r.chance(0.5)) against(R, r, 'shelf', 0.90, 0.30, 1.75); clutter(R, r, 1 + r.int(3)); curtains(R, r, 0.85); hang(R, r, 1 + r.int(2)); },
    // One thing alone in an empty room
    lone(R, r) { const c = [(R.u0 + R.u1) / 2 + r.range(-0.5, 0.5), (R.v0 + R.v1) / 2 + r.range(-0.3, 0.3)], k = r.int(4), a = r.pick(SIDES); if (k === 0) put(R, Object.assign({ kind: 'couch', a, u: c[0], v: c[1], t: r.int(5), s: r.int(1e9) }, couch(1))); else if (k === 1) against(R, r, 'tv', SETS[1].w, SETS[1].d, 0.5, { t: 1, floor: true, on: r.pick([1, 1, 2, 3]) }); else if (k === 2) put(R, { kind: 'chair', a, u: c[0], v: c[1], w: 0.44, d: 0.46, h: 0.9, t: r.int(3), s: r.int(1e9) }); else against(R, r, 'cartons', 0.9, 0.62, 0.95, {}, q => corner(R, q)); if (r.chance(0.4)) hang(R, r, 1); if (r.chance(0.3)) curtains(R, r, 0.5); },
    dining(R, r) { const w = r.range(1.25, 1.5), d = 0.80, u = (R.u0 + R.u1) / 2 + r.range(-0.15, 0.15), v = (R.v0 + R.v1) / 2 + r.range(-0.1, 0.1), t = r.int(3), along = R.u1 - R.u0 > R.v1 - R.v0, q = put(R, { kind: 'table', a: along ? 0 : Math.PI / 2, u, v, w, d, h: 0.74, t, s: r.int(1e9) }); if (q) for (const [x, z, a] of [[-0.3, 0.69, Math.PI], [0.34, 0.69, Math.PI], [-0.32, -0.69, 0], [0.30, -0.69, 0]]) if (r.chance(0.8)) { const [fu, fv] = way(q.a), down = r.chance(0.16), g = z + (z > 0 ? 1 : -1) * r.range(0, 0.18); put(R, { kind: 'chair', a: q.a + a, u: u - fv * x + fu * g, v: v + fu * x + fv * g, w: 0.44, d: 0.46, h: 0.9, t, down, s: r.int(1e9) }); }
      if (r.chance(0.6)) against(R, r, 'chest', 0.95, 0.45, 0.82, { t: r.int(3) }); clutter(R, r, 1); curtains(R, r, 0.7); hang(R, r, 1 + r.int(2)); },
    bed(R, r) { const big = r.chance(0.55), w = big ? 1.45 : 0.98, d = 2.02, f = r.chance(0.3); if (f) against(R, r, 'mattress', w, 1.92, 0.20, { t: r.int(3), walk: true, free: true }); else against(R, r, 'bed', w, d, 0.62, { tall: 1.05, t: r.int(3), cover: r.int(4) }, q => (q.side === 2 ? -0.4 : 0));
      const b = R.things.find(q => q.kind === 'bed'); if (b && r.chance(0.7)) { const [fu, fv] = way(b.a), e = r.chance(0.5) ? 1 : -1, x = (w / 2 + 0.30) * e; put(R, { kind: 'stand', a: b.a, u: b.u - fv * x - fu * (d / 2 - 0.22), v: b.v + fu * x - fv * (d / 2 - 0.22), w: 0.44, d: 0.38, h: 0.52, s: r.int(1e9) }); }
      if (r.chance(0.75)) against(R, r, 'wardrobe', 1.05, 0.56, 1.95, { t: r.int(3) }); if (r.chance(0.6)) against(R, r, 'chest', 0.95, 0.45, 0.82, { t: r.int(3) }); if (r.chance(0.20)) against(R, r, 'tv', SETS[1].w, SETS[1].d, 0.5, { t: 1, floor: true, on: r.pick([0, 1, 1, 2]) }); if (r.chance(0.5)) clutter(R, r, 1); curtains(R, r, 0.8); hang(R, r, r.int(3)); },
    child(R, r) { if (r.chance(0.6)) against(R, r, 'bed', 0.90, 1.72, 0.55, { tall: 1.05, t: 1, cover: 4 }); else against(R, r, 'mattress', 0.90, 1.70, 0.18, { t: r.int(3), walk: true, free: true }); against(R, r, 'chest', 0.80, 0.42, 0.72, { t: 2 }); put(R, { kind: 'blocks', flat: true, a: 0, u: (R.u0 + R.u1) / 2 + r.range(-0.6, 0.6), v: (R.v0 + R.v1) / 2 + r.range(-0.4, 0.4), w: 0.9, d: 0.9, h: 0.3, s: r.int(1e9) }, true); if (r.chance(0.6)) against(R, r, 'horse', 0.40, 0.95, 0.75, {}, q => corner(R, q)); R.stars = r.int(1e9) + 1; curtains(R, r, 0.9); hang(R, r, 1); },
    store(R, r) { for (let i = 0, n = 2 + r.int(3); i < n; i++) against(R, r, 'cartons', r.range(0.8, 1.2), 0.62, 0.95, {}, q => corner(R, q)); if (r.chance(0.6)) put(R, Object.assign({ kind: 'sheet', a: r.pick(SIDES), u: (R.u0 + R.u1) / 2, v: (R.v0 + R.v1) / 2, s: r.int(1e9) }, r.chance(0.5) ? couch(1) : couch(2))); if (r.chance(0.5)) against(R, r, 'roll', 2.0, 0.30, 0.28); if (r.chance(0.5)) against(R, r, 'sets', 1.15, 0.52, 1.0, { on: 0 }); clutter(R, r, 1); hang(R, r, r.int(2)); },
    // The kitchen, where the traces of one that was taken out lie in the other houses (streets.js)
    kitchen(R, r, H, P) {
      const all = r.chance(0.72), W = P.W, right = P.floors[0].list.find(q => q.tiled).u1 === W, o = R.wins.find(e => e.side === (right ? 1 : 0)) || { a: 1.3, b: 2.6 }, dice = new Rng(Math.floor(H.rnd * 1e9) + 911); dice.pick([0, 1, 2, 3]); const flip = dice.chance(0.5), gaps = [[R.v0 + 0.02, o.a - 0.02], [o.b + 0.02, R.v1 - 0.02]], [cook, cold] = flip ? [gaps[1], gaps[0]] : gaps, e = (cook[0] + cook[1]) / 2, side = right ? 1 : 0, wall = (kind, a, b, d, h, more) => { const q = Object.assign({ kind, side, c: (a + b) / 2, a: SIDES[side], w: b - a, d, h, v: (a + b) / 2, u: right ? R.u1 - d / 2 - 0.004 : R.u0 + d / 2 + 0.004, s: r.int(1e9) }, more); return fits(R, ground(q), 0) ? put(R, q, true) : null; }, t = r.int(4);
      const run = (a, b, more) => { while (b - a > 0.45) { if (wall('counter', a, b, 0.58, 0.90, Object.assign({ t }, more, more && more.sink !== undefined ? { sink: more.sink - (a + b) / 2 } : {}))) return; b -= 0.15; } }, mid = (o.a + o.b) / 2; R.cook = true;
      if (all || r.chance(0.5)) wall('stove', e - 0.30, e + 0.30, 0.60, 0.92, {}); if (all) { const one = flip ? [R.v0 + 0.02, e - 0.31] : [e + 0.31, R.v1 - 0.02], two = flip ? [e + 0.31, R.v1 - 0.02] : [R.v0 + 0.02, e - 0.31]; run(...one, { sink: mid }); run(...two); if (cold[1] - cold[0] > 0.7) R.hung.push({ kind: 'cupboard', side, c: (cold[0] + 0.06 + cold[1] - 0.04) / 2, w: cold[1] - cold[0] - 0.10, h: 0.66, y: 1.46, t, s: r.int(1e9) }); }
      const u = right ? P.floors[0].list.find(q => q.tiled).u0 + 0.55 : P.floors[0].list.find(q => q.tiled).u1 - 0.55; if (Math.abs(u - H.door) > 1.1 && (all || r.chance(0.6))) put(R, { kind: 'fridge', a: Math.PI, u, v: R.v0 + 0.42, w: 0.66, d: 0.66, h: 1.55, s: r.int(1e9) });
      if (r.chance(0.7)) { const c = (R.u0 + R.u1) / 2 + (right ? -0.35 : 0.35), v = (R.v0 + R.v1) / 2 + r.range(-0.2, 0.3), q = put(R, { kind: 'table', a: 0, u: c, v, w: 0.78, d: 0.78, h: 0.74, t: 3, s: r.int(1e9) }); if (q) for (const z of [0.69, -0.69]) if (r.chance(0.75)) put(R, { kind: 'chair', a: z > 0 ? Math.PI : 0, u: c + r.range(-0.1, 0.1), v: v - z, w: 0.44, d: 0.46, h: 0.9, t: 3, down: r.chance(0.2), s: r.int(1e9) }); }
    },
    bath(R, r, H, P) {
      const { W, D } = P, m = H.flip ? -1 : 1, q = P.floors[1].list.find(e => e.tiled), mid = q.v0, n = m > 0 ? q.u0 : q.u1, out = m > 0 ? -Math.PI / 2 : Math.PI / 2; if (r.chance(0.8)) put(R, { kind: 'tub', a: out, u: m * (W - OUT - 0.385), v: (mid + D) / 2, w: 1.68, d: 0.74, h: 0.58, curtain: r.chance(0.6), s: r.int(1e9) }); if (r.chance(0.75)) put(R, { kind: 'basin', a: Math.PI, u: m * Math.min(3.85, W - 0.95), v: mid + IN / 2 + 0.24, w: 0.54, d: 0.46, h: 0.84, s: r.int(1e9) });
      const wc = D - OUT - 0.62; if (r.chance(0.75) && !R.ways.some(o => o.side === (m > 0 ? 0 : 1) && wc > o.a - 0.35 && wc < o.b + 0.35)) put(R, { kind: 'toilet', a: m > 0 ? Math.PI / 2 : -Math.PI / 2, u: n + m * (IN / 2 + 0.355), v: wc, w: 0.44, d: 0.68, h: 0.78, s: r.int(1e9) });
    },
  };

  // The cellar: somebody has made himself at home in front of a set down there; or washed, or built something; and what nobody wanted upstairs stands along the walls
  function below(H, P, r) {
    const { W, D } = P, c = H.cellar.u, he = P.hearth, pv = he.v + he.s * DEEP / 2, R = { cellar: true, k: -1, y: -DEPTH, lid: -0.20, u0: B - W, u1: W - B, v0: B, v1: D - B, ways: [], wins: [], no: [], things: [], hung: [], goals: [[c, D - B - 0.45]] };
    R.strip = (side, a, b, deep) => (side < 2 ? [side ? R.u1 - deep : R.u0, side ? R.u1 : R.u0 + deep, a, b] : [a, b, side > 2 ? R.v1 - deep : R.v0, side > 2 ? R.v1 : R.v0 + deep]); R.solid = [[he.u - 0.5, he.u + 0.5, pv - 0.3, pv + 0.3], [B - W, B - W + 0.42, D * 0.2, D * 0.2 + 2.2], ...[-1, 1].map(k => [k * W / 3 - 0.06, k * W / 3 + 0.06, D / 2 - 0.06, D / 2 + 0.06])]; for (const b of R.solid) R.no.push(b.map((v, i) => v + (i & 1 ? 0.10 : -0.10))); R.no.push([B - W, B - W + 0.95, D * 0.2 + 0.3, D * 0.2 + 1.9], [c - HATCH - 0.15, c + HATCH + 0.15, D - B - 1.5, D], [R.u1 - 0.42, R.u1, R.v0, R.v0 + 0.3]); R.goals.push([B - W + 1.0, D * 0.2 + 1.1]);
    const mode = r.weighted([['den', 9], ['wall', 2], ['none', 4]]);
    if (mode === 'den') watch(R, r, { t: r.pick([0, 1, 1, 2]) }); else if (mode === 'wall') { const q = against(R, r, 'sets', 1.75, 0.55, 1.45, { on: 1 }, e => Math.abs(way(e.a)[1])); if (q) { const [fu, fv] = way(q.a); put(R, { kind: 'chair', a: q.a + Math.PI, u: q.u + fu * 1.9, v: q.v + fv * 1.9, w: 0.44, d: 0.46, h: 0.9, t: r.int(3), s: r.int(1e9) }); } }
    for (const q of R.things) if (q.kind === 'tv' && !q.on) q.on = 1;      // down here it is always on
    if (r.chance(0.7)) against(R, r, 'boiler', 0.62, 0.62, 1.70, {}, q => corner(R, q)); if (r.chance(0.55)) { const a = against(R, r, 'washer', 0.66, 0.66, 1.05); if (a && r.chance(0.6)) { const [fu, fv] = way(a.a), e = r.chance(0.5) ? 1 : -1; put(R, { kind: 'dryer', a: a.a, u: a.u - fv * 0.70 * e, v: a.v + fu * 0.70 * e, w: 0.66, d: 0.66, h: 1.05, s: r.int(1e9) }); } }
    if (r.chance(0.5)) against(R, r, 'bench', 1.55, 0.58, 0.90); if (r.chance(0.5)) against(R, r, 'bicycle', 1.65, 0.50, 0.95); if (r.chance(0.35)) against(R, r, 'upright', 1.35, 0.42, 1.70); for (let i = 0, n = 1 + r.int(3); i < n; i++) against(R, r, 'cartons', r.range(0.8, 1.2), 0.62, 0.95, {}, q => corner(R, q)); if (r.chance(0.5)) against(R, r, 'cans', 0.70, 0.40, 0.40); if (r.chance(0.35)) against(R, r, 'roll', 2.0, 0.30, 0.28); if (r.chance(0.35)) against(R, r, 'ladder', 0.50, 0.40, 1.70); if (r.chance(0.4)) put(R, Object.assign({ kind: 'sheet', a: r.pick(SIDES), u: r.range(R.u0 + 1, R.u1 - 1), v: r.range(R.v0 + 1, R.v1 - 1), s: r.int(1e9) }, couch(1)));
    R.bulbs = r.chance(0.45) ? r.int(1e9) + 1 : 0; R.damp = r.int(1e9); return R;
  }

  const known = new WeakMap();
  // Everything in one house: a list of rooms, each with what stands in it (things) and hangs on its walls (hung)
  function inside(H) {
    let o = known.get(H); if (o) return o; const P = H_.plan(H), r = new Rng(Math.floor(H.rnd * 1e9) + 4001), full = r.f(), much = full < 0.34 ? 0.97 : full < 0.86 ? 0.66 : 0.16; o = rooms(H, P); let child = false;
    for (const R of o) {
      const d = new Rng(Math.floor(H.rnd * 1e9) + 4100 + R.k * 50 + R.i), yes = d.chance(R.k === 0 && R.v0 < 0.5 && !R.tiled ? Math.min(1, much + 0.25) : much), size = (R.u1 - R.u0) * (R.v1 - R.v0);
      if (R.landing) { if (d.chance(0.6)) R.hung.length = 0; continue; } if (R.tiled) { if (yes) ROOM[R.k ? 'bath' : 'kitchen'](R, d, H, P); }
      else if (!yes) { if (d.chance(0.55)) ROOM.lone(R, d); }
      else if (R.k === 0 && R.v0 < 0.5) ROOM.living(R, d); else if (R.k === 0) ROOM[d.weighted([['dining', 4], ['bed', P.stairs ? 1 : 5], ['store', 3], ['living', size > 11 ? 2 : 0]])](R, d); else { const k = !child && d.chance(0.4) ? 'child' : d.weighted([['bed', 6], ['store', 2]]); child = child || k === 'child'; ROOM[k](R, d); }
      open(R); for (const q of R.hung) if (q.kind === 'curtain') { const b = R.strip(q.side, q.c - q.w / 2 - 0.3, q.c + q.w / 2 + 0.3, 0.14); q.short = R.things.some(e => !e.flat && e.h > 0.3 && meet(b, ground(e))); }      // no longer than to the sill where something stands below
    }
    if (H.cellar) { const R = below(H, P, new Rng(Math.floor(H.rnd * 1e9) + 4900)); open(R); o.push(R); }
    for (const R of o) for (const q of R.things) q.room = R; known.set(H, o); return o;
  }

  // What of it is in the way. box, walk: as in solids() in streets.js
  function solids(H, box, walk) { for (const R of inside(H)) for (const q of R.things) { if (q.flat) continue; const [a, b, c, d] = ground(q); if (q.walk) walk(a + 0.04, b - 0.04, c + 0.04, d - 0.04, { y0: q.y + q.h, y1: q.y + q.h, dir: 0, t: 0.1, on: 'carpet' }); else if (!q.free) { const e = q.kind === 'bicycle' ? 0.12 : 0.03; box(a + e, b - e, c + e, d - e, q.y - 0.05, q.y + q.h); } } }
  // The places one can sit on, in the plan: f(u, v, y, towards u, v, what it sounds like)
  function seats(H, f) { for (const R of inside(H)) for (const q of R.things) { if (q.kind !== 'couch' && !(q.kind === 'chair' && !q.down)) continue; const [fu, fv] = way(q.a), z = q.kind === 'couch' ? q.d / 2 - 0.34 : 0.04; for (let i = 0; i < (q.n || 1); i++) { const x = ((q.n || 1) - 1) / 2 * -0.60 + i * 0.60; f(q.u - fv * x + fu * z, q.v + fu * x + fv * z, q.y, fu, fv, q.kind === 'couch' ? 'carpet' : 'wood', q); } } }

  BR.home = { inside, solids, seats, ground, way, SIDES, SETS };
}, true);
