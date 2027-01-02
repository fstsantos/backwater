/* Streams chunks in and out around the player, and moves the things that move. */
'use strict';
BR.module(function (BR) {
  const { CHUNK, N, CELL, SUBM, ATLAS, FLOORS, RISE, PLACES, HALF, hash01, clamp } = BR, S = BR.shapes;
  const name = (cx, cz, s) => cx + ',' + cz + ',' + s, HOME = 30;      // HOME: from how far off one sees through the windows what stands in a house

  // The arrays go to the graphics card and are then let go of
  function geometry(m) {
    const g = new THREE.BufferGeometry(), gone = function () { this.array = null; }, add = (k, a, n, norm) => g.setAttribute(k, new THREE.BufferAttribute(a, n, norm).onUpload(gone));
    add('position', m.p, 3, false); add('normal', m.n, 4, true); add('uv', m.t, 2, false); add('aux', m.a, 4, false); add('span', m.s, 2, false); add('tint', m.c, 4, true); g.setIndex(new THREE.BufferAttribute(m.i, 1).onUpload(gone));
    g.userData.main = m.main; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(m.ball[0], m.ball[1], m.ball[2]), m.ball[3]); return g;
  }

  BR.geometry = geometry;

  // What a level keeps to itself: see World.swap
  const SIDE = ['level', 'radius', 'chunks', 'lit', 'list', 'listFor', 'names', 'pending', 'ready', 'part', 'own', 'turn', 'job', 'jobFor', 'here', 'seen', 'past', 'notes', 'notesFrom', 'seenFrom', 'stay', 'looks', 'looked', 'aheadFor', 'plans', 'sea', 'seaS', 'wide', 'wideS'];

  BR.World = class {
    constructor(view) {
      this.view = view; this.here = 0; this.chunks = new Map(); this.job = null; this.geo = new Map(); this.stats = { built: 0, ms: 0 }; this.lit = new Map(); this.list = []; this.listFor = ''; this.names = new Set(); this.radius = 3; this.pending = new Set(); this.ready = []; this.turn = 0; this.part = new Map();
      this.own = {}; this.level = 0; this.newly = 0; this.other = null; this.passage = new BR.Passage(this);
      this.trolleys = new BR.Trolleys(this); this.chairs = new BR.Chairs(this); this.swings = new BR.Swings(this); this.tubes = new BR.Tubes(this); this.tickets = new BR.Tickets(this); this.metro = new BR.Trains(this); this.buses = new BR.Buses(this); this.traffic = new BR.Traffic(this); this.lot = new BR.Lot(this); this.prints = new BR.Prints(this); this.crew = new BR.Crew(clamp((navigator.hardwareConcurrency || 4) - 2, 1, 4));
    }
    clear() { this.close(); this.prints.clear(); this.passage.clear(); this.trolleys.clear(); this.chairs.clear(); this.tickets.clear(); this.metro.clear(); this.buses.clear(); this.traffic.clear(); this.tubes.clear(); this.empty(); this.level = BR.getLevel(); this.crew.seed(BR.getSeed(), BR.getLevel()); }
    empty() { for (const c of this.chunks.values()) this.drop(c); this.chunks.clear(); this.lit.clear(); this.pending.clear(); this.part.clear(); this.ready = []; this.job = null; this.listFor = ''; this.turn++; this.own.gone = true; this.own = {}; }

    // ---- a second level beside the one we are in (passage.js) ------------------------------------
    // Everything that is kept about the chunks of a level lies either here or, for the other one, in `other`. swap() exchanges the two, within() does it for as long as something is asked
    open(level, radius) { const V = this.view; this.other = { level, radius, chunks: new Map(), lit: new Map(), list: [], listFor: '', names: new Set(), pending: new Set(), ready: [], part: new Map(), own: {}, turn: 0, job: null, jobFor: '', here: 0, seen: null, past: null, notes: null, notesFrom: '', seenFrom: '', stay: 0, looks: 0, looked: false, aheadFor: '', plans: [], sea: 0, seaS: 0, wide: -1e6, wideS: 0, carts: new Map(), seats: new Map(), stage: new THREE.Group(), atlas: V.spare }; V.spare = null; V.back.add(this.other.stage); }
    swap() { const o = this.other, V = this.view, T = this.trolleys, C = this.chairs; for (const k of SIDE) { const v = this[k]; this[k] = o[k]; o[k] = v; } [T.all, o.carts] = [o.carts, T.all]; [C.all, o.seats] = [o.seats, C.all]; [V.stage, o.stage] = [o.stage, V.stage]; [V.atlas, o.atlas] = [o.atlas, V.atlas]; BR.setLevel(this.level); }
    within(f) { this.swap(); try { return f(); } finally { this.swap(); } }
    // The other one takes the place of this one for good. newly: for so many pictures all of it is drawn, as it was through the opening, until the rays of look() have found what can be seen
    change() { const V = this.view; this.newly = 12; this.swap(); V.scene.add(V.stage); V.back.add(this.other.stage); V.bind(V.atlas); }
    close() { const o = this.other; if (!o) return; const l = BR.getLevel(); this.swap(); this.empty(); this.swap(); BR.setLevel(l); this.view.spare = o.atlas; this.view.back.remove(o.stage); this.view.annex = null; this.other = null; }

    drop(c) { this.trolleys.leave(c); this.chairs.leave(c); for (const m of c.meshes) { this.view.stage.remove(m); if (m.userData.own) m.geometry.dispose(); } this.view.atlas.ground(c.cx, c.cz, c.s, null, null); }
    get(cx, cz, s) { return this.chunks.get(name(cx, cz, s)); }

    // Baked light still in the textures need not be made again
    has(cx, cz, s) { const o = this.lit.get(this.view.atlas.spot(cx, cz, s).join()); return !!o && o.k === name(cx, cz, s); }
    keep(cx, cz, s, d) { this.view.atlas.light(cx, cz, s, d); this.lit.set(this.view.atlas.spot(cx, cz, s).join(), { k: name(cx, cz, s), d }); }

    finish(d) {
      const { stage: scene, surface, marks, glass } = this.view, meshes = [], X = d.cx * CHUNK, Y = d.s * RISE, Q = d.cz * CHUNK, L = BR.layout(d.cx, d.cz, d.s);
      if (d.light) this.keep(d.cx, d.cz, d.s, d.light); if (d.up) this.keep(d.cx, d.cz, d.s + 1, d.up); this.view.atlas.ground(d.cx, d.cz, d.s, d.bed, d.cells);
      const add = (geo, mat, order) => { if (L.block.metro) geo.boundingSphere.radius += 7; const m = new THREE.Mesh(geo, mat); m.position.set(X, Y, Q); m.renderOrder = order; m.userData.own = true; m.matrixAutoUpdate = false; m.updateMatrix(); m.matrixWorldAutoUpdate = false; m.matrixWorld.copy(m.matrix); scene.add(m); meshes.push(m); return m; };
      if (d.home) add(geometry(d.home), surface, 0).userData.home = true; if (d.deep) add(geometry(d.deep), surface, 0).userData.deep = true; if (d.street) add(geometry(d.street), surface, 0); if (d.words) add(geometry(d.words), marks, 1).userData.mark = true;      // street, words: what lies outside the bus terminal (city.js), by itself, so that it is left out as soon as one looks another way
      if (d.mesh.p.length) add(geometry(d.mesh), surface, 0).userData.heavy = d.mesh.i.length - d.mesh.main > 90000; if (d.marks) {                                        // the panes of the windows are the last of its triangles, drawn with a material of their own
        const { main, i } = d.marks, all = i.length, g = geometry(d.marks); if (main) { g.setDrawRange(0, main); add(g, marks, 1).userData.mark = true; }
        if (all > main) { const h = new THREE.BufferGeometry(); for (const k in g.attributes) h.setAttribute(k, g.attributes[k]); h.setIndex(g.index); h.boundingSphere = g.boundingSphere; h.setDrawRange(main, all - main); add(h, glass, 2).userData.mark = true; }
      }
      if (d.pits) {                                        // the pits of the flooded halls: a black lid for whoever stands above, and all that lies under it for whoever dives
        const { main, i } = d.pits, g = geometry(d.pits), h = new THREE.BufferGeometry(); for (const k in g.attributes) h.setAttribute(k, g.attributes[k]); h.setIndex(g.index); h.boundingSphere = g.boundingSphere; g.setDrawRange(0, main); h.setDrawRange(main, i.length - main); add(g, surface, 0).userData.pit = 1; add(h, surface, 0).userData.pit = 2;
      }
      const loose = (geo, mat, order) => { const m = new THREE.Mesh(geo, mat); m.renderOrder = order; m.userData.toy = true; scene.add(m); meshes.push(m); return m; };
      const toys = d.toys.filter(t => t.kind === 'ball' || t.kind === 'wheel').map(t => {
        const m = loose(this.shape(t.kind === 'wheel' ? (t.ringed ? 'wheel1' : 'wheel') : t.c + ',' + t.zone), surface, 0), o = { kind: t.kind, m, x: X + t.x, y: Y + t.y, z: Q + t.z, vx: 0, vy: 0, vz: 0, r: t.r || 1, ringed: t.c === 5, hit: (t.r || 1) * (t.c === 5 ? 1.7 : 1), s: d.s, seed: t.s || (t.x + t.z) * 1.7, afloat: t.afloat, tub: t.tub ? BR.tubAt(X + t.x, Q + t.z, d.s) : null, zone: t.zone, spin: 0.16 }; if (t.kind === 'ball') { m.scale.setScalar(t.r); if (!t.afloat) o.blot = loose(this.shape(t.zone === BR.Z.MEADOW ? 'sun' : 'blot'), marks, 1); } this.show(o); return o;
      });
      const pl = PLACES[L.rooms[0].theme]; this.chunks.set(name(d.cx, d.cz, d.s), { cx: d.cx, cz: d.cz, s: d.s, meshes, toys, L, water: d.water ? Y + (L.rooms.find(r => r.pool && r.k === 0) || { sea: pl.sea }).sea : null, flick: L.lamps.some(l => l.flick), sensor: L.lamps.some(l => l.sensor && l.on), level: 1, hatches: d.toys.filter(t => t.kind === 'hatch').map(t => ({ x: X + t.x, z: Q + t.z, nx: t.nx, nz: t.nz })) }); this.lot.arrive(this.get(d.cx, d.cz, d.s), d.toys.filter(t => t.kind === 'boom' || t.kind === 'alarm'), X, Y, Q); this.stats.built++; this.trolleys.arrive(this.get(d.cx, d.cz, d.s), d.toys.filter(t => t.kind === 'trolley')); this.chairs.arrive(this.get(d.cx, d.cz, d.s), d.toys.filter(t => t.kind === 'chair')); this.swings.hang(this.get(d.cx, d.cz, d.s), d.toys.filter(t => t.kind === 'swing'), X, Y, Q); this.tubes.hang(this.get(d.cx, d.cz, d.s), d.toys.filter(t => t.kind === 'tube'), X, Y, Q); this.tickets.hang(this.get(d.cx, d.cz, d.s), d.toys.filter(t => t.kind === 'board'), X, Y, Q); this.tickets.fans(this.get(d.cx, d.cz, d.s), d.toys.filter(t => t.kind === 'fan'), X, Y, Q); this.tickets.robots(this.get(d.cx, d.cz, d.s), d.toys.filter(t => t.kind === 'robot'), X, Y, Q); if (d.toys.length && (BR.getLevel() === 2 || d.toys.some(t => t.kind === 'steps' || t.kind === 'leaf'))) this.metro.arrive(this.get(d.cx, d.cz, d.s), d.toys, X, Y, Q); this.buses.arrive(this.get(d.cx, d.cz, d.s), d.toys.filter(t => t.kind === 'bus'), X, Y, Q); { const l = d.toys.filter(t => t.kind === 'glim'); if (l.length) this.get(d.cx, d.cz, d.s).glims = l.map(t => ({ x: X + t.x, y: Y + t.y, z: Q + t.z })); }
    }
    // Geometry shared by all toys of a kind
    // What moves in the offices, made while the picture is dark: the first fan or robot one ran past used to cost a frame or two
    prepare() { for (const k of ['fanhead', 'fanblades', 'chairframe', 'chairwheel', 'chaircastor', 'chairshade', 'robothead', 'roboteyes', 'robothead-', 'roboteyes-']) this.shape(k); if (BR.getLevel() === 2) this.metro.prepare(); if (BR.getLevel() === 3) this.buses.prepare(); }
    shape(k) {
      let g = this.geo.get(k); if (g) return g;
      if (k.startsWith('trolley')) { const [, part, n, ramp] = k.split(','); g = geometry(BR.garage.trolleys(part, +n, ramp === '1')); }
      else if (k.startsWith('hung')) { const [, look, part] = k.split(','); g = geometry(S.hung(look, part)); }
      else if (k.startsWith('fan') || k.startsWith('chair') || k.startsWith('robot')) g = geometry(BR.bureau.piece(k)); else if (k[0] === 'w') g = geometry(S.wheel(k === 'wheel1')); else if (k === 'blot') { const q = BR.INK.blob, m = new BR.Geo(8); m.mat(0, [0.05, 0.045, 0.04], 0); m.card([-0.5, 0, -0.5], [1, 0, 0], [0, 0, 1], [0, 1, 0], [q[0] / 2048, q[1] / 2048, (q[0] + q[2]) / 2048, (q[1] + q[3]) / 2048]); g = geometry(m.done()); }
      else if (k === 'sun') {                              // a disc in full shade with a narrow soft rim
        const q = BR.INK.blob, m = new BR.Geo(200), mid = [(q[0] + q[2] / 2) / 2048, (q[1] + q[3] / 2) / 2048], out = [(q[0] + 2) / 2048, mid[1]], P = (i, r) => [Math.cos(i / 28 * 6.283185307) * r, 0, Math.sin(i / 28 * 6.283185307) * r]; m.mat(0, [0.27, 0.29, 0.34], 0, 9);
        for (let i = 0; i < 28; i++) { m.quad([0, 0, 0], P(i, 0.44), P(i + 1, 0.44), [0, 0, 0], [0, 1, 0], [mid, mid, mid, mid]); m.quad(P(i, 0.44), P(i, 0.56), P(i + 1, 0.56), P(i + 1, 0.44), [0, 1, 0], [mid, out, out, mid]); } g = geometry(m.done());
      }
      else { const [c, z] = k.split(','); g = geometry(S.ball(+c, +z)); } this.geo.set(k, g); return g;
    }
    show(o) {
      o.m.position.set(o.x, o.y, o.z); if (!o.blot) return;
      const floor = o.floor === undefined ? o.y - o.r : o.floor, lift = Math.max(0, o.y - o.r - floor), b = o.blot, D = BR.SUN;
      if (o.zone === BR.Z.MEADOW && D) {                   // the sun: the shadow lies on the side away from it, longer than broad
        const h = o.r + lift, ax = D[0] / D[1], az = D[2] / D[1], X = o.x - ax * h, Q = o.z - az * h;
        if (!o.lie || Math.hypot(X - o.lie[3], Q - o.lie[4]) > 0.02) {   // it lies on the slope of the lawn; over a kerb or a doorstep, where the ground jumps, it stays level
          const e = 0.25, Y = o.s * RISE, at = (u, v) => BR.floorAt(X + u, Q + v, o.s), m = at(0, 0), q = [at(e, 0), at(-e, 0), at(0, e), at(0, -e)], even = Math.abs(q[0] + q[1] - 2 * m) < 0.05 && Math.abs(q[2] + q[3] - 2 * m) < 0.05 && Math.abs(Y + m - floor) < 0.3;
          o.lie = even ? [(q[0] - q[1]) / (2 * e), (q[2] - q[3]) / (2 * e), Y + m, X, Q] : [0, 0, floor, X, Q];
        }
        const [sx, sz, y] = o.lie, n = new THREE.Vector3(-sx, 1, -sz).normalize(); b.position.set(X, y + 0.009, Q); b.scale.set(o.r * 2, 1, o.r * 2 * Math.hypot(1, ax, az));
        b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(ax, az))); return;
      }
      // Lamps: a soft one all round, a little further out on the side that is darker. Where that is, is asked again when the ball has rolled on
      if (!o.dark || Math.hypot(o.x - o.dark[2], o.z - o.dark[3]) > 0.35) { const e = 0.7, l = [0, 0, 0], at = (u, v) => (this.lightAt(o.x + u, o.z + v, o.s, l) ? l[1] : null), q = [at(e, 0), at(-e, 0), at(0, e), at(0, -e)]; if (q.every(v => v !== null)) { const gx = q[1] - q[0], gz = q[3] - q[2], k = Math.hypot(gx, gz), m = (q[0] + q[1] + q[2] + q[3]) / 4 + 1e-3, w = Math.min(1, k / m * 5) / (k || 1); o.dark = [gx * w, gz * w, o.x, o.z]; } }
      const d = o.dark || [0, 0], k = Math.hypot(d[0], d[1]), h = 1 + lift * 1.5; b.position.set(o.x + d[0] * o.r * 0.38, floor + 0.009, o.z + d[1] * o.r * 0.38); b.rotation.y = k ? Math.atan2(d[0], d[1]) : 0; b.scale.set(o.r * 6 * h, 1, o.r * (6 + 0.9 * k) * h);
    }

    // Which chunks should exist for somebody at (x, z) on storey s, nearest first: the storey itself all around, and
    // the other storeys only where a tall hall or a stairwell opens onto them. Entries: [cx, cz, s, distance]
    wanted(x, z, s) {
      const R = this.radius, pcx = Math.floor(x / CHUNK), pcz = Math.floor(z / CHUNK), k = name(pcx, pcz, s) + R + (BR.mod(x, CHUNK) > CHUNK / 2) + (BR.mod(z, CHUNK) > CHUNK / 2); if (k === this.listFor) return this.list;
      const seen = new Map(), far = (cx, cz) => Math.hypot((cx + 0.5) * CHUNK - x, (cz + 0.5) * CHUNK - z);
      const put = (cx, cz, q, more) => { if (q < 0 || q >= FLOORS || Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) > R || BR.vacant(cx, cz, q)) return; const n = name(cx, cz, q), d = far(cx, cz) + more, o = seen.get(n); if (!o) seen.set(n, [cx, cz, q, d]); else if (d < o[3]) o[3] = d; };
      for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) put(pcx + a, pcz + b, s, 0);
      const B = BR.BLOCK;
      for (let bz = (pcz - R) >> 1; bz <= (pcz + R) >> 1; bz++) for (let bx = (pcx - R) >> 1; bx <= (pcx + R) >> 1; bx++) for (const r of BR.layout(bx * 2, bz * 2, s).rooms) {
        if (r.n < 2) continue;
        const X0 = bx * B + r.x0, X1 = bx * B + r.x1, Z0 = bz * B + r.z0, Z1 = bz * B + r.z1, near = Math.hypot(Math.max(X0 * CELL - x, 0, x - X1 * CELL), Math.max(Z0 * CELL - z, 0, z - Z1 * CELL));
        // The sea and the lawns are looked across from end to end: their walls stand at full height as far as anything is built, or one would see over them. The ceiling between them is painted (endless, sky)
        if (r.theme === BR.Z.SEA || r.theme === BR.Z.MEADOW) for (let q = r.s0; q < r.s0 + r.n; q++) if (q !== s) for (let cz = Math.floor(Z0 / N); cz * N <= Z1; cz++) for (let cx = Math.floor(X0 / N); cx * N <= X1; cx++) if (Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) <= R && !seen.has(name(cx, cz, q)) && this.walled(cx, cz, q, r.theme)) put(cx, cz, q, 40);
        if (r.decks) {                                     // the floors of a garage see one another only where a ramp comes up
          if (!r.ramp) continue; const [a, b, c, d] = r.ramp.ax ? [r.ramp.v, 3, r.ramp.v + 4, 13] : [3, r.ramp.v, 13, r.ramp.v + 4], x0 = (bx * B + a) * CELL, z0 = (bz * B + b) * CELL, x1 = (bx * B + c) * CELL, z1 = (bz * B + d) * CELL, gap = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)); if (gap > 32) continue;
          for (const q of [s - 1, s + 1]) if (q >= r.s0 && q < r.s0 + r.n) { for (let cz = bz * 2 - 1; cz < bz * 2 + 3; cz++) for (let cx = bx * 2 - 1; cx < bx * 2 + 3; cx++) put(cx, cz, q, 5); if (gap < 7) for (let e = -R; e <= R; e++) for (let f = -R; f <= R; f++) put(pcx + f, pcz + e, q, 14); }   // from the ramp itself one looks along the whole of the next floor
          if (gap < 1 && s + 2 < r.s0 + r.n) for (let cz = bz * 2 - 1; cz < bz * 2 + 3; cz++) for (let cx = bx * 2 - 1; cx < bx * 2 + 3; cx++) put(cx, cz, s + 2, 20);   // and from its top up the one beside it
          continue;
        }
        const metro = r.theme === BR.Z.METRO || r.theme === BR.Z.TERMINAL, span = metro ? 5 : r.well ? (near < 6 ? 2 : near < 16 ? 1 : 0) : near < 9 ? 5 : near < 22 ? 1 : 0; if (!span) continue;      // the halls of the metro are looked along from end to end: the opening over the platform had neither walls nor a ceiling from 22 metres on
          // from outside, a doorway shows little of what is above
        for (let q = r.s0; q < r.s0 + r.n; q++) {
          if (q === s || Math.abs(q - s) > span) continue;
          for (let cz = Math.floor((Z0 - 1) / N); cz <= Math.floor(Z1 / N); cz++) for (let cx = Math.floor((X0 - 1) / N); cx <= Math.floor(X1 / N); cx++) if (far(cx, cz) < (metro ? 130 : near < 9 && cx * N >= X0 && cz * N >= Z0 ? 104 : 68)) put(cx, cz, q, (metro && near > 22 ? 30 : 5) + 5 * Math.abs(q - s));      // 104: a wall belongs to the piece east or south of it, and from the opposite corner of a hall that one lies far off; its galleries had no back wall there
         
          if (Math.abs(q - s) === 1 && near < 1 && (r.well || r.steps)) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) put(pcx + a, pcz + b, q, 14);   // you may be about to climb there
        }
      }
      this.listFor = k; this.list = [...seen.values()].sort((a, b) => a[3] - b[3]); this.names = new Set(seen.keys()); return this.list;
    }

    // Does this chunk hold a wall of the sea (or of a lawn), or the end of the ceiling that meets one? A wall belongs to the cell east or
    // south of it. The ceiling is needed too: the sky of a neighbourhood next door is higher and would look over the wall
    walled(cx, cz, q, theme) {
      const sea = (x, z) => BR.roomAt(x, z, q).theme === theme;
      for (let z = cz * N; z <= cz * N + N; z++) for (let x = cx * N; x <= cx * N + N; x++) {
        if (z < cz * N + N && BR.edgeW(x, z, q) === 1 && (sea(x - 1, z) || (x < cx * N + N && sea(x, z)))) return true;
        if (x < cx * N + N && BR.edgeN(x, z, q) === 1 && (sea(x, z - 1) || (z < cz * N + N && sea(x, z)))) return true;
      }
      return false;
    }

    // How many chunks within r of (x, z) are not there yet
    missing(x, z, s, r) { const a = Math.floor(x / CHUNK), b = Math.floor(z / CHUNK); let n = 0; for (const [cx, cz, q] of this.wanted(x, z, s)) if (Math.max(Math.abs(cx - a), Math.abs(cz - b)) <= r && !this.get(cx, cz, q)) n++; return n; }

    // How far the chunks within r of (x, z) have come, all together: 0 to 1
    progress(x, z, s, r) { const a = Math.floor(x / CHUNK), b = Math.floor(z / CHUNK); let n = 0, f = 0; for (const [cx, cz, q] of this.wanted(x, z, s)) if (Math.max(Math.abs(cx - a), Math.abs(cz - b)) <= r) { n++; f += this.get(cx, cz, q) ? 1 : (this.part.get(name(cx, cz, q)) || 0) * 0.95; } return n ? f / n : 1; }

    // Hand out the nearest missing chunks, and take in finished ones until the time is up (none at all with a budget below 0). first: those within this many chunks before all others
    update(x, z, s, budget, first) {
      const R = this.radius, pcx = Math.floor(x / CHUNK), pcz = Math.floor(z / CHUNK), t0 = performance.now(), all = this.wanted(x, z, s), close = e => Math.max(Math.abs(e[0] - pcx), Math.abs(e[1] - pcz)) <= first, list = first === undefined ? all : [...all.filter(close), ...all.filter(e => !close(e))];
      for (const [k, c] of this.chunks) {
        const off = !this.names.has(k); if (off !== c.off) c.off = off;   // kept for a while in case you turn back
        if (!off) { c.idle = t0; continue; }
        if (Math.max(Math.abs(c.cx - pcx), Math.abs(c.cz - pcz)) > Math.min(R + 1, 4) || t0 - (c.idle || (c.idle = t0)) > 9000) { this.drop(c); this.chunks.delete(k); }
      }
      const need = e => ({ light: !this.has(e[0], e[1], e[2]), up: e[2] < FLOORS - 1 && !this.has(e[0], e[1], e[2] + 1) }), open = e => { const k = name(e[0], e[1], e[2]); return !this.chunks.has(k) && !this.pending.has(k); };
      for (const e of list) {
        if (!open(e)) continue; if (!this.crew.room) break; const k = name(e[0], e[1], e[2]), { own, ready, pending, part } = this; pending.add(k);      // the answer goes to the level that asked, whichever is in front by then
        this.crew.run(e[0], e[1], e[2], need(e), d => { if (!own.gone) ready.push(d); }, () => { if (!own.gone) pending.delete(k); }, f => { if (!own.gone) part.set(k, f); });
      }
      if (budget >= 0) do {
        const d = this.ready.shift();
        if (d) { const k = name(d.cx, d.cz, d.s); this.pending.delete(k); this.part.delete(k); if (this.names.has(k) && !this.chunks.has(k)) this.finish(d); continue; }
        if (this.crew.men.length) break;                    // nobody to help: do it here, a slice at a time
        if (!this.job) { const e = list.find(open); if (!e) break; this.job = BR.work(e[0], e[1], e[2], need(e)); this.jobFor = name(e[0], e[1], e[2]); }
        const r = this.job.next(); this.part.set(this.jobFor, r.done ? 1 : r.value); if (r.done) { this.job = null; this.ready.push(r.value); }
      } while (performance.now() - t0 < budget);
      if (first === undefined && performance.now() - t0 < 2) this.ahead(x, z, s);   // not while the game is loading
      this.stats.ms = performance.now() - t0;
    }

    // The plans of the blocks a little further on than anything is built, one new plan a frame at most. Whoever crosses into
    // new blocks would otherwise wait for a whole row of them at once, which shows as a jerk
    ahead(x, z, s) {
      const R = this.radius + 1, pcx = Math.floor(x / CHUNK), pcz = Math.floor(z / CHUNK), k = name(pcx, pcz, s) + R + this.turn;
      if (k !== this.aheadFor) {
        this.aheadFor = k; this.plans = [];
        for (let bz = (pcz - R) >> 1; bz <= (pcz + R) >> 1; bz++) for (let bx = (pcx - R) >> 1; bx <= (pcx + R) >> 1; bx++) for (let q = 0; q < FLOORS; q++) this.plans.push([bx, bz, q, Math.hypot(bx * 2 + 1 - pcx, bz * 2 + 1 - pcz) + Math.abs(q - s) * 1.5]);   // every storey: a stairwell or a great hall shows some of them
        this.plans.sort((a, b) => b[3] - a[3]);
      }
      for (const t = performance.now(); this.plans.length && performance.now() - t < 0.4;) { const e = this.plans.pop(); BR.blockAt(e[0], e[1], e[2]); }   // those known already take no time
    }

    // Heights of all water in view, the likeliest to be looked at first; that one gets the mirror
    waters(x, y, z, s) {
      const seen = new Map(), own = BR.roomAt(Math.floor(x / CELL), Math.floor(z / CELL), s), here = own.pool && !own.well ? own.s0 * RISE + own.sea : null;
      // What may lie on the horizon: the sea or a neighbourhood, if one is in it or sees some of it. How high the ceiling of the one hangs, where the lawns of the other lie, and on which storeys
      const looks = (c, theme) => !c.off && (own.theme === theme || ((c.s === s || c.s === s - 1) && !!this.seen && this.seen.has(name(c.cx, c.cz, c.s))));
      this.sea = this.seaS = this.wideS = 0; for (const c of this.chunks.values()) if (c.L.rooms[0].theme === BR.Z.SEA && looks(c, BR.Z.SEA)) { const r = c.L.rooms[0]; this.sea = (r.s0 + r.n - 1) * RISE + (r.n > 1 ? r.lid : r.ceil); this.seaS = r.s0; break; }
      this.wide = -1e6; for (const c of this.chunks.values()) if ((c.s === s || c.s === s - 1) && c.L.meadow && c.L.meadow.town && looks(c, BR.Z.MEADOW)) { this.wide = c.s * RISE; this.wideS = c.s; break; }
      // The wall with the eyes, if it stands near: the water before it is milky (waterFS)
      let wall = 1e9; this.view.U.uEye.value.set(1e6, 1e6, 1e6, 1e6); for (const c of this.chunks.values()) { const W = c.L.sea && c.L.sea.wall; if (!W || c.off) continue; const X = c.cx * CHUNK - c.L.ox * CELL, Q = c.cz * CHUNK - c.L.oz * CELL, b = W.along ? [X + W.lo, Q + W.mid - W.half, X + W.hi, Q + W.mid + W.half] : [X + W.mid - W.half, Q + W.lo, X + W.mid + W.half, Q + W.hi], d = Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3])); if (d < wall) { wall = d; this.view.U.uEye.value.set(...b); } }
      let near = 1e9; for (const c of this.chunks.values()) { const T = c.s === this.view.grass && c.L.meadow && c.L.meadow.tower; if (!T || T.c === undefined) continue; const X = c.cx * CHUNK - c.L.ox * CELL + T.x, Q = c.cz * CHUNK - c.L.oz * CELL + T.z, d = Math.hypot(X - x, Q - z); if (d >= near) continue; near = d; const at = (u, v) => [X + u * T.c - v * T.s, Q + u * T.s + v * T.c], lay = (V, a, b) => V.value.set(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])); lay(this.view.U.uStep, at(-3.48, -0.80), at(-1.35, 0.80)); lay(this.view.U.uChute, at(1.42, -4.28), at(2.78, -2.75)); }   // the climbing frame's lowest steps and the foot of its slide (tower() in dress.js): the lawn leaves them free
      for (const c of this.chunks.values()) if (c.water !== null && !c.off) { const dx = Math.max(c.cx * CHUNK - x, 0, x - (c.cx + 1) * CHUNK), dz = Math.max(c.cz * CHUNK - z, 0, z - (c.cz + 1) * CHUNK), k = Math.round(c.water * 100), d = (here !== null && Math.abs(c.water - here) < 0.01 ? -100 : 0) + Math.hypot(dx, dz) + Math.abs(c.water - y) * 1.5; if (d < 90 && (!seen.has(k) || d < seen.get(k)[1])) seen.set(k, [c.water, d]); }
      return [...seen.values()].sort((a, b) => a[1] - b[1]).slice(0, 3);
    }

    animate(t, dt, player) {
      // failing ballasts
      this.lot.turn(t); const f = this.view.atlas.flick, a = f.image.data; let dirty = false;
      for (const c of this.chunks.values()) if (c.flick) {
        const h = c.cx * 31 + c.cz * 17 + c.s * 53, seg = this.calm ? 1 : hash01(Math.floor(t * 0.9 + h * 0.37), h, 5); let v = 1;
        if (seg < 0.3) v = hash01(Math.floor(t * 8), h, 6) > 0.34 ? 1 : 0.3; else if (seg < 0.38) v = 0.04; else if (seg < 0.5) v = 0.93 + 0.07 * Math.sin(t * 40); if (c.sensor) v = this.lot.level(c, t, player);
        c.level = v; const [ax, az] = this.view.atlas.spot(c.cx, c.cz, c.s), i = (ax + az * ATLAS * 4) * 4, b = Math.round(v * 255); if (a[i] !== b) { a[i] = b; dirty = true; }
      }
      if (dirty) f.needsUpdate = true;
      for (const c of this.chunks.values()) if (!c.off) for (const o of c.toys) if (o.kind === 'wheel') { o.spin += (0.10 - o.spin) * Math.min(1, dt * 0.2); const d = Math.hypot(o.x - player.x, o.z - player.z); if (d < 2.1 && player.s === o.s) o.spin += Math.hypot(player.vx, player.vz) * dt * 0.35; o.m.rotation.y += o.spin * dt; } else this.roll(o, t, dt, player);
      this.lot.move(dt, player); this.prints.step(t, dt, player); this.trolleys.move(dt, player); this.chairs.move(dt, player); this.swings.move(dt, player); this.tickets.move(t, player); this.tickets.blow(dt, player); this.tickets.watch(dt, player);
    }
    // A ball: adrift on the water, or rolling where you kick it
    roll(o, t, dt, p) {
      const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz) || 0.01; if (d > 45) return; const Y = o.s * RISE, reach = 0.29 + o.r;
      if (d < reach && p.s === o.s && p.y < o.y + o.r && p.y + 1.8 > o.y - o.r) { const v = Math.max(0.8, (p.vx * dx + p.vz * dz) / d); o.vx += dx / d * v * (o.afloat ? 0.7 : 1.35); o.vz += dz / d * v * (o.afloat ? 0.7 : 1.35); o.x = p.x + dx / d * reach; o.z = p.z + dz / d * reach; if (!o.afloat) o.vy = Math.max(o.vy, v * 0.18); this.kicked = v; }
      if (o.tub) {                                           // in a paddling pool: it never leaves it, and rides the waves of whoever jumps in
        const q = o.tub, k = Math.exp(-dt * 0.9), room = 0.79 - o.r; let stir = 0; for (const r of p.ripples) if (r && Math.hypot(r[0] - q.x, r[1] - q.z) < 1) stir += r[3] * Math.exp(-Math.max(0, t % 3600 - r[2]) * 0.85); stir = Math.min(stir, 1.7);
        o.vx = (o.vx + Math.sin(t * 0.21 + o.seed * 3) * 0.02 * dt) * k; o.vz = (o.vz + Math.cos(t * 0.17 + o.seed * 5) * 0.02 * dt) * k; o.x += o.vx * dt; o.z += o.vz * dt; const ux = o.x - q.x, uz = o.z - q.z, l = Math.hypot(ux, uz); if (l > room) { const vn = (o.vx * ux + o.vz * uz) / l; if (vn > 0) { o.vx -= 1.5 * vn * ux / l; o.vz -= 1.5 * vn * uz / l; } o.x = q.x + ux / l * room; o.z = q.z + uz / l * room; }
        const h = q.top + o.r * 0.3 + stir * 0.018 * Math.sin(t * 7.3 + o.seed); o.y += (h - o.y) * (1 - Math.exp(-dt * 12)); o.m.rotation.set(Math.sin(t * 1.1 + o.seed) * (0.10 + stir * 0.25), o.seed + t * 0.05, Math.cos(t * 0.9 + o.seed) * (0.10 + stir * 0.25)); this.show(o); return;
      }
      const sea = BR.seaAt(o.x, o.z, o.s), wet = sea !== null; o.afloat = wet && o.y < Y + sea + o.r;
      if (o.afloat) { o.vx += Math.sin(t * 0.13 + o.seed * 3) * 0.02 * dt; o.vz += Math.cos(t * 0.11 + o.seed * 5) * 0.02 * dt; }
      const drag = Math.exp(-dt * (o.afloat ? 0.8 : o.zone === BR.Z.YELLOW || o.zone === BR.Z.MEADOW ? 0.75 : 0.35)); o.vx *= drag; o.vz *= drag; const sp = Math.hypot(o.vx, o.vz), n = Math.max(1, Math.ceil(sp * dt / 0.1));
      if (sp > 0.004) for (let i = 0; i < n; i++) {
        const nx = o.x + o.vx * dt / n, nz = o.z + o.vz * dt / n, q = BR.push(nx, nz, o.s, o.hit, o.y - o.r - Y, o.y + o.r - Y), fl = BR.floorAt(q[0], q[1], o.s), ex = q[0] - nx, ez = q[1] - nz, l = Math.hypot(ex, ez);
        if (l > 1e-5) { const vn = (o.vx * ex + o.vz * ez) / l; if (vn < 0) { o.vx -= 1.65 * vn * ex / l; o.vz -= 1.65 * vn * ez / l; } }
        if (fl === BR.VOID || fl > o.y - Y - o.r + 0.3) { o.vx *= -0.5; o.vz *= -0.5; break; } o.x = q[0]; o.z = q[1];
      }
      if (o.afloat) { const P = PLACES[o.zone], want = Y + sea + BR.swell(o.x, o.z, t % 3600) * P.swell - o.r * 0.12; o.y += (want - o.y) * (1 - Math.exp(-dt * 9)); o.vy = 0; o.m.rotation.set(Math.sin(t * 1.1 + o.seed) * 0.2, o.seed + t * 0.05, Math.cos(t * 0.9 + o.seed) * 0.2); }
      else {
        const fl = Y + BR.floorAt(o.x, o.z, o.s); o.vy -= 9.8 * dt; o.y += o.vy * dt; if (o.y - o.r < fl) { o.y = fl + o.r; o.vy = o.vy < -0.6 ? -o.vy * 0.55 : 0; } if (o.zone === BR.Z.MEADOW && o.vy === 0) { const e = 0.3, gx = BR.floorAt(o.x + e, o.z, o.s) - BR.floorAt(o.x - e, o.z, o.s), gz = BR.floorAt(o.x, o.z + e, o.s) - BR.floorAt(o.x, o.z - e, o.s); if (Math.hypot(gx, gz) > 0.06) { o.vx -= gx / (2 * e) * 5 * dt; o.vz -= gz / (2 * e) * 5 * dt; } }
        o.floor = fl; if (o.ringed) o.m.rotation.y += sp * dt * 1.6; else if (sp > 0.01) { const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(o.vz / sp, 0, -o.vx / sp), sp * dt / o.r); o.m.quaternion.premultiply(q); }
      }
      this.show(o);
    }

    // Brightness of the baked light at a point (for auto exposure, haze and the lamp hum)
    lightAt(x, z, s, out) {
      const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK), c = this.get(cx, cz, s), k0 = c && this.lit.get(this.view.atlas.spot(cx, cz, s).join()); if (!k0 || k0.k !== name(cx, cz, s)) return false;
      const u = BR.mod(x, CHUNK) / CELL, v = BR.mod(z, CHUNK) / CELL, ix = Math.min(N - 1, Math.floor(u)), iz = Math.min(N - 1, Math.floor(v)), q = f => clamp(Math.round(f * 7), 0, 7), k = ((iz * 8 + q(v - iz)) * N * 8 + ix * 8 + q(u - ix)) * 4, h = BR.unhalf, a = k0.d.t0, fl = h(a[k + 3]) * c.level;
      out[0] = h(a[k]) + fl; out[1] = h(a[k + 1]) + fl * 0.92; out[2] = h(a[k + 2]) + fl * 0.74; return true;
    }

    // Which way the camera looks, as an angle from +x towards +z
    way() { const y = this.view.camera.rotation.y; return Math.atan2(-Math.cos(y), -Math.sin(y)); }

    // Which chunks can be seen at all from here: rays over the plan of the maze, stopped by walls. A ray also carries on over
    // the plan of the next storey, up or down, from wherever the floor between them is open. A cell to spare all round
    look(cam) {
      const eye = clamp(Math.floor(cam.y / RISE), 0, FLOORS - 1), s0 = Math.min(eye, this.here), s1 = Math.max(eye, this.here), k = Math.round(cam.x / 0.2) + ',' + Math.round(cam.z / 0.2) + ',' + s0 + ',' + s1 + ',' + this.listFor + this.turn + ',' + Math.round(this.way() / 0.4);   // a swimmer's eyes are below the floor of the storey they are on, so both count
      if (k !== this.seenFrom) { this.seenFrom = k; this.stay = 0; } else if (++this.stay > 3) return;   // four looks from one spot show all there is to see
      const phase = (this.looks = (this.looks || 0) + 1) * 0.618034 % 1, R = this.radius, x0 = (Math.floor(cam.x / CHUNK) - R) * N, x1 = x0 + (2 * R + 1) * N, z0 = (Math.floor(cam.z / CHUNK) - R) * N, z1 = z0 + (2 * R + 1) * N, on = new Uint8Array(FLOORS), RAYS = 720, AHEAD = 520, WIDE = 2.8, way = this.way();   // most of them go where one looks, 160 degrees wide: behind one's back nothing is drawn, and there the last looks together are enough
      // The rays pass the same cells again and again, and those of the next look mostly the same ones: every answer is asked for once and kept
      // until one comes to another chunk or into another maze. hit: chunks reached, with a row to spare on each side
      const M = (2 * R + 1) * N + 1, K = 2 * R + 3, size = M * M * FLOORS, A = this.notes && this.notes.void.length === size ? this.notes : (this.notes = { void: new Uint8Array(size), west: new Uint8Array(size), north: new Uint8Array(size), done: new Uint8Array(size), hit: new Uint8Array(K * K * FLOORS) }), from = R + ',' + x0 + ',' + z0 + ',' + this.turn + ',' + BR.getSeed(); A.done.fill(0); A.hit.fill(0); if (this.notesFrom !== from) { this.notesFrom = from; A.void.fill(255); A.west.fill(255); A.north.fill(255); }
      const ask = (notes, get) => (x, z, q) => { const i = ((x - x0) * M + z - z0) * FLOORS + q, v = notes[i]; return v !== 255 ? v : (notes[i] = get(x, z, q)); }, voidAt = ask(A.void, BR.voidAt), edgeW = ask(A.west, BR.edgeW), edgeN = ask(A.north, BR.edgeN);
      const mark = (x, z, q) => { const id = ((x - x0) * M + z - z0) * FLOORS + q; if (A.done[id]) return; A.done[id] = 1; for (const a of [-1, 1]) for (const b of [-1, 1]) A.hit[((Math.floor((x + a - x0) / N) + 1) * K + Math.floor((z + b - z0) / N) + 1) * FLOORS + q] = 1; };
      for (let i = 0; i < RAYS; i++) {
        const px = (cam.x + (i & 1 ? 0.2 : -0.2)) / CELL, pz = (cam.z + (i & 2 ? 0.2 : -0.2)) / CELL;   // from four spots around the eyes, for the steps until the next look
        const t = i < AHEAD ? way + ((i + phase) / AHEAD - 0.5) * WIDE : way + WIDE / 2 + (i - AHEAD + phase) / (RAYS - AHEAD) * (6.283185307 - WIDE), dx = Math.cos(t), dz = Math.sin(t), ax = Math.abs(1 / dx), az = Math.abs(1 / dz), ux = dx > 0 ? 1 : -1, uz = dz > 0 ? 1 : -1; let x = Math.floor(px), z = Math.floor(pz), tx = (dx > 0 ? x + 1 - px : px - x) * ax, tz = (dz > 0 ? z + 1 - pz : pz - z) * az, lo = s0, hi = s1; on.fill(0); on[s0] = on[s1] = 1;
        for (;;) {
          while (hi < FLOORS - 1 && on[hi] && voidAt(x, z, hi + 1)) on[++hi] = 1; for (let q = lo + 1; q <= hi; q++) if (on[q - 1] && !on[q] && voidAt(x, z, q)) on[q] = 1;
          while (lo > 0 && on[lo] && voidAt(x, z, lo)) on[--lo] = 1; for (let q = hi - 1; q >= lo; q--) if (on[q + 1] && !on[q] && voidAt(x, z, q + 1)) on[q] = 1;
          let any = false; for (let q = lo; q <= hi; q++) if (on[q]) { any = true; mark(x, z, q); } if (!any) break;
          if (tx < tz) { const e = ux > 0 ? x + 1 : x; for (let q = lo; q <= hi; q++) if (on[q] && edgeW(e, z, q) === 1) on[q] = 0; x += ux; tx += ax; } else { const e = uz > 0 ? z + 1 : z; for (let q = lo; q <= hi; q++) if (on[q] && edgeN(x, e, q) === 1) on[q] = 0; z += uz; tz += az; }
          if (x < x0 || x >= x1 || z < z0 || z >= z1) break;
        }
      }
      const V = new Set(), cx0 = x0 / N - 1, cz0 = z0 / N - 1; for (let i = 0; i < A.hit.length; i++) if (A.hit[i]) { const c = Math.floor(i / FLOORS); V.add(name(cx0 + Math.floor(c / K), cz0 + c % K, i % FLOORS)); }
      this.past = [...(this.past || []).slice(-6), V]; this.seen = new Set(); for (const p of this.past) for (const k of p) this.seen.add(k);   // the last few looks together: each sends its rays a little differently, so that no narrow gap is missed for long
    }

    // Leave out what is too small or too far away to notice, for the picture itself or for the reflection in the water
    thin(cam, reflection, plane) {
      const far = reflection ? 7 : 26, near = reflection ? 0 : 11, toys = reflection ? 24 : 55;   // near: for chunks with very much that is fine, the flowers of the night pool
      if (reflection || !this.looked) this.look(cam); this.looked = reflection;   // the reflection comes first and is seen from the same spot: one look a frame does for both
      const deep = reflection ? Math.floor((plane + 2) / RISE) : 0;   // the storey the water lies on (as in waterVS): what is below that cannot be mirrored, though the ceiling down there ends a hand's breadth above the water
      const all = this.all || this.newly > 0, seen = q => all || this.seen.has(q), at = m => name(Math.floor(m.position.x / CHUNK), Math.floor(m.position.z / CHUNK), Math.floor(m.position.y / RISE)), beside = m => [-1, 1].some(a => [-1, 1].some(b => seen(name(Math.floor((m.position.x + a) / CHUNK), Math.floor((m.position.z + b) / CHUNK), Math.floor(m.position.y / RISE + 0.05)))));   // beside: a trolley that stands across the border of its chunk
      const dive = !reflection && this.view.camW > -1e5 && BR.roomAt(Math.floor(cam.x / CELL), Math.floor(cam.z / CELL), this.here).theme === BR.Z.FLOOD;   // a pit goes down through where the storeys below would be: for a diver there are none, nor their water
      if (!reflection && this.newly) this.newly--;
      if (!reflection) this.view.sole = dive ? this.here * RISE - 1 : -1e6;
      if (dive) {                                          // the nearest drowned lamp; every now and then it stutters
        const G = this.view.U.uGlim.value; let near = 60; G.w = 0; for (const c of this.chunks.values()) if (c.glims && c.s === this.here && !c.off) for (const o of c.glims) { const d = Math.hypot(o.x - cam.x, o.y - cam.y, o.z - cam.z); if (d < near) { near = d; G.set(o.x, o.y, o.z, 1); } }
        if (G.w && !this.calm) { const t = this.view.U.uTime.value, k = Math.floor(t * 0.7), n = hash01(k, 3, 91); G.w = n < 0.10 && hash01(Math.floor(t * 9), k, 92) < 0.45 ? 0.25 : 0.96 + 0.04 * Math.sin(t * 37); }
      }
      // The cellars, what stands in them and the tunnels are only drawn for eyes below the lawn (low), or before the doors of a cellar, from where one may look on into a tunnel (peek: on which storeys); what stands in the houses not for those below
      const peek = new Set(); if (!reflection) for (const c of this.chunks.values()) if (c.hatches.length && !c.off && c.hatches.some(h => (cam.x - h.x) * h.nx + (cam.z - h.z) * h.nz > -0.6 && Math.hypot(cam.x - h.x, cam.z - h.z) < 20)) peek.add(c.s);
      for (const c of this.chunks.values()) {
        const dx = Math.max(c.cx * CHUNK - cam.x, 0, cam.x - (c.cx + 1) * CHUNK), dz = Math.max(c.cz * CHUNK - cam.z, 0, cam.z - (c.cz + 1) * CHUNK), dy = Math.max(c.s * RISE - cam.y, 0, cam.y - (c.s + 1) * RISE), d = Math.hypot(dx, dy, dz), open = seen(name(c.cx, c.cz, c.s)), show = !c.off && !this.passage.hides(c) && !(dive && c.s < this.here) && !(reflection && (c.s < deep || d > (this.radius > 3 ? 74 : 44)));
        const low = cam.y < c.s * RISE - 0.1 && cam.y > c.s * RISE - 3, dug = !reflection && (low || peek.has(c.s));
        for (const m of c.meshes) { const u = m.userData; if (u.deep && !dug) { m.visible = false; continue; } if (u.toy) m.visible = show && (open || seen(at(m)) || (u.reach && beside(m))) && !u.gone && Math.hypot(m.position.x - cam.x, m.position.y - cam.y, m.position.z - cam.z) < (u.reach ? Math.min(u.reach, reflection ? (u.reach < 40 ? 7 : 24) : 1e3) : toys); else { m.visible = show && open && !(u.home && (reflection || d > HOME || low)) && !(u.deep && d > HOME) && !(u.mark && reflection && d > 20) && (!u.pit || (u.pit === 2) === (dive && c.s === this.here)); if (!u.mark && !u.pit) m.geometry.setDrawRange(0, d > (u.heavy ? near : far) ? m.geometry.userData.main : Infinity); } }
      }
    }
  };
});
