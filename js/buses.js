/* The buses at work: round and round the ring of terminals, each in its lane, from stop to stop. They wait for whoever stands
   in their way, open their doors at the platform, and take along who is on board. What they look like is in bus.js. In the
   terminal it is this that BR.rides asks what else is in the way of the player's legs */
'use strict';
BR.module(function (BR) {
  const { RISE, CHUNK, SIDE, Z, Rng, hash, hash01, clamp, mod } = BR, B = BR.terminal, M = BR.metro, V = BR.bus, { KIND, W, IN, OPEN, ROOF, TOP } = V, { LANES } = B;
  const LIFT = B.ROAD + V.FLOOR, TOWN = 6.2, FAST = 10.5, PULL = 0.85, BRAKE = 1.15, STAY = 17, SHUT = 1.1, SEEN = 118, GAP = 3.4, LENGTH = B.LENGTH;      // how high their floor lies; how fast they go in the halls and between them; seconds at a stop, how long the doors take; how far off they are drawn; what they leave between one another
  const STOPS = [37, 135.5];                                // where in a hall they stop: the middle of the bus, seen from the end they come from

  BR.Buses = class {
    constructor(world) { this.world = world; this.shapes = new Map(); this.words = new Map(); this.cues = []; this.buses = []; this.asleep = []; this.R = null; this.aboard = this.within = null; this.here = []; this.t = 0; this.sway = this.lift = this.lean = 0; }
    clear() { this.rest(); for (const g of this.words.values()) g.dispose(); this.words.clear(); }
    rest() { for (const t of this.buses) for (const q of t.parts || []) q.m.removeFromParent(); this.buses = []; this.R = null; this.aboard = null; this.safe = null; this.cues.length = 0; if (BR.rides === this) BR.rides = null; }
    shape(k) { let q = this.shapes.get(k); if (q) return q; const all = BR.geometry(V.piece(k)), few = new THREE.BufferGeometry(); for (const n in all.attributes) few.setAttribute(n, all.attributes[n]); few.setIndex(all.index); few.boundingSphere = all.boundingSphere; few.setDrawRange(0, all.userData.main); q = { all, few }; if (k.startsWith('in,')) q.few = BR.geometry(V.piece('infar,' + k.slice(3))); if (k.startsWith('indark,')) q.few = BR.geometry(V.piece('infardark,' + k.slice(7))); if (k === 'wheel') q.few = BR.geometry(V.piece('wheel,far')); this.shapes.set(k, q); return q; }
    shapes_() { const o = ['wheel', 'arm']; for (const k in KIND) { for (const w of ['out', 'in', 'panes', 'white', 'red', 'still']) o.push(`${w},${k}`); o.push(`indark,${k}`, `shutdark,${k}`, `ajardark,${k}`); for (const w of ['shut', 'ajar']) o.push(`${w},${k}`, `${w},${k},pane`); } for (const e of [-1, 1]) o.push(`wing,${e}`, `wing,${e},pane`); return o; }
    prepare() { for (const k of this.shapes_()) this.shape(k); }
    say(rows) { const k = JSON.stringify(rows); let g = this.words.get(k); if (!g) this.words.set(k, g = BR.geometry(M.text(rows))); return g; }
    // Those that sleep in the yard come with its floor. They are as whole as the others: one looks into them, and where a door has been left open one may get in. In most the lamps are off, and only the light of the yard falls through the panes
    arrive(c, list, X, Y, Q) {
      const { surface: s, glass, marks } = this.world.view; for (const q of list) {
        const t = { parked: true, x: X + q.x, shown: Q + q.z, z: Q + q.z, d: q.turn > 0 ? -1 : 1, kind: q.look, K: KIND[q.look], len: KIND[q.look].L * 2, no: q.no, state: 'stay', t: 5, v: 0, open: q.open ? 1 : 0, awake: q.awake, parts: [] }, add = (k, mat, order, reach, o) => { const g = this.shape(k), m = new THREE.Mesh(g.all, mat); m.renderOrder = order; m.userData.toy = true; m.userData.reach = reach; m.position.set(t.x, LIFT, t.shown); m.rotation.y = t.d < 0 ? 0 : Math.PI; this.world.view.stage.add(m); c.meshes.push(m); t.parts.push(Object.assign({ m, q: g }, o)); };
        const way = q.open ? 'ajar' : 'shut', door = `${way}${q.awake ? '' : 'dark'},${t.kind}`; add('still,' + t.kind, s, 0, 130, { near: 20 }); add((q.awake ? 'in,' : 'indark,') + t.kind, s, 0, 62, { near: 9 }); add('panes,' + t.kind, glass, 2, 130, { near: 99 }); add(door, s, 0, 90, { near: 20 }); add(`${way},${t.kind},pane`, glass, 2, 90, { near: 99 }); add(`ink,${t.kind},${(q.no % 4) * 1777 + 250}`, marks, 1, 44, { near: 99 }); this.asleep.push(t);
      }
    }

    // ---- the ring --------------------------------------------------------------------------------
    begin(p) {
      this.R = B.ring(); const L = this.R.length, r = new Rng(hash(21, 5, this.R.seed)), n = 3, here = B.place(Math.floor(p.z / SIDE)), z0 = B.start(here.t || here.to, p.z); this.buses = [];
      for (const l of LANES) { const deal = ['long', 'red', r.pick(['blue', 'green'])]; for (let j = 2; j; j--) { const n = r.int(j + 1); [deal[j], deal[n]] = [deal[n], deal[j]]; } const first = r.range(0, L / n); for (let i = 0; i < n; i++) { const kind = deal[i], K = KIND[kind], t = { d: l.d, lane: l.i, x: l.x, kind, K, len: K.L * 2, no: 100 + r.int(8800), line: i, slot: (i + l.i) % 2, z: mod(first + i * L / n + r.range(-30, 30), L), v: 0, state: 'run', t: 0, open: 0, spin: 0, parts: null, honk: 0, arm: 0, rung: false }; t.v = FAST * 0.6; this.buses.push(t); } }
      // whoever arrives finds one waiting, and another that is just coming in
      const near = LANES.map(l => this.buses.filter(t => t.lane === l.i)); for (const [i, k] of [[r.int(3), 0], [3 + r.int(3), 1]]) { const t = near[i][0]; t.z = mod(z0 + this.at(t) - t.d * (k ? 70 : 0), L); if (!k) { t.state = 'stay'; t.v = 0; t.t = 2; } } for (const l of near) for (let pass = 0; pass < 3; pass++) for (const a of l) for (const b of l) if (a !== b) { const g = mod(b.d * (b.z - a.z), L) - (a.len + b.len) / 2; if (g < GAP + 6 || g > L - 40) { const q = a.state === 'stay' ? b : a; q.z = mod(q.z - q.d * 60, L); } }
      for (const t of this.buses) t.to = this.ahead(t); BR.rides = this;
    }
    at(t) { return t.d < 0 ? LENGTH - STOPS[t.slot] : STOPS[t.slot]; }      // where in the hall
    stop(t, i) { return this.R.list[i].at * SIDE + this.at(t); }
    ahead(t) { let best = 0, bd = 1e9; this.R.list.forEach((q, i) => { const d = mod(t.d * (this.stop(t, i) - t.z), this.R.length); if ((d > 1 || t.state === 'stay') && d < bd) { bd = d; best = i; } }); return best; }
    image(t, z) { return t.z + Math.round((z - t.z) / this.R.length) * this.R.length; }
    line(t) { return B.lines(this.R.list[mod(t.to + (t.state === 'stay' ? 0 : -t.d), this.R.list.length)], t.lane)[t.line]; }
    // From the world to a bus and back: one that goes towards +z is turned round
    into(t, x, z) { const f = t.d < 0 ? 1 : -1; return [(x - t.x) * f, (z - t.shown) * f]; }
    room(t) { let r = 1e9; for (const o of this.buses) if (o !== t && o.lane === t.lane) r = Math.min(r, mod(t.d * (o.z - t.z), this.R.length) - (o.len + t.len) / 2 - GAP); return r; }
    blocked(t, p) { if (p.s !== 0 || this.aboard === t || Math.abs(p.x - t.x) > W + 0.55 || p.y > 2) return 1e9; const d = t.d * (p.z - t.shown) - t.len / 2; return d > -1 && d < 90 ? d - 2.2 : 1e9; }

    advance(dt, p) {
      if (BR.getLevel() !== 3) { if (this.R) this.rest(); return; } if (!this.R || this.R.seed !== BR.getSeed()) this.begin(p); BR.rides = this; dt = Math.min(dt, 0.1); this.t += dt; const L = this.R.length, dark = this.world.view.U.uPower.value < 0.3; let on = null;
      { const lost = p.room().rock || p.y < -2.5; if (!lost && p.onGround) this.safe = [p.x, p.y, p.z, p.s]; else if (lost && this.safe && Math.hypot(this.safe[0] - p.x, this.safe[2] - p.z) < 60) { [p.x, p.y, p.z, p.s] = this.safe; p.vx = p.vy = p.vz = 0; p.vault = null; } }
      for (const t of this.buses) t.shown = this.image(t, p.z);
      this.asleep = this.asleep.filter(t => t.parts[0].m.parent); this.here = this.asleep.filter(t => Math.abs(t.x - p.x) < 8 && Math.abs(t.shown - p.z) < 18); this.within = p.s === 0 && p.y > -0.3 && p.y < 2.2 && this.here.find(t => Math.abs(p.x - t.x) < W && Math.abs(p.z - t.shown) < t.K.L) || null;      // here: those that sleep close by, within: the one of them in which somebody stands
      for (const t of this.buses) {
        const [x, z] = this.into(t, p.x, p.z), over = p.s === 0 && Math.abs(x) < W && Math.abs(z) < t.K.L, inside = over && p.y > -0.3 && p.y < 2.2, above = over && p.y >= 2.2, dc = this.doorAt(t, z); if (inside) on = t; let s = 0;
        if (t.state === 'stay') {
          t.t += dt; const hold = p.s === 0 && p.y < 2.2 && x > IN - 0.42 && x < W + 0.34 && Math.abs(z - dc) < OPEN + 0.15; if (hold && t.t > STAY - 0.5) { if (t.t > STAY && t.open < 0.95) this.cue('reopen', t); t.t = STAY - 1.2; } if (above && t.t > STAY - 1) t.t = STAY - 1;
          const want = t.t > 0.7 && t.t < STAY ? 1 : 0; if (want && !t.opened) { t.opened = true; t.rung = false; this.cue('open', t); } if (!want && t.opened && t.t >= STAY) { t.opened = false; this.cue('close', t); } t.open = clamp(t.open + (want ? dt : -dt) / SHUT, 0, 1);
          if (t.t > STAY + SHUT + 0.9 && !t.open && !dark && this.room(t) > 5) { t.to = mod(t.to + t.d, this.R.list.length); t.state = 'run'; this.cue('leave', t); } t.v = 0;
        } else {
          const D = mod(t.d * (this.stop(t, t.to) - t.z), L), go = D > L - 1.5 ? 0 : D, hall = B.place(Math.floor((t.z + t.d * 12) / SIDE)).t || B.place(Math.floor(t.z / SIDE)).t, most = hall ? TOWN : FAST, free = Math.max(0, this.room(t)), w = this.blocked(t, p); let top = Math.min(Math.sqrt(2 * BRAKE * go) + 0.02, Math.sqrt(2 * BRAKE * free), t.v > most ? Math.max(most, t.v - BRAKE * dt) : most);
          if (w < 1e8) { const b = Math.sqrt(2 * 2.6 * Math.max(0, w)); if (b < top) { top = b; if (this.t - t.honk > 9) { t.honk = this.t; this.cue('horn', t); } } } if (dark) top = Math.min(top, 1.2); const was = t.v; t.v = t.v > top ? Math.max(top, t.v - 3.4 * dt) : Math.min(top, t.v + PULL * (1 - 0.5 * t.v / FAST) * dt); s = t.v * dt;
          if (go < 0.06 && t.v < 0.5) { s = go; t.v = 0; t.state = 'stay'; t.t = 0; this.cue('halt', t); } else s = Math.min(s, go || s); t.acc = (t.v - was) / Math.max(dt, 1e-3); t.z = mod(t.z + t.d * s, L); t.shown += t.d * s; if (inside || above) p.z += t.d * s;
        }
        t.spin += s / V.R; t.dip = (t.dip || 0) + ((t.state === 'stay' ? 0 : clamp(-(t.acc || 0), -1.2, 2) * 0.006) - (t.dip || 0)) * Math.min(1, dt * 3);
        if (inside) { const a = V.fit(t.K).gate, e = z - a; if (Math.abs(e) < 0.55 && x > V.AISLE[0]) { const v = (t.d < 0 ? p.vz : -p.vz) * 2.6, n = t.arm + v * dt; if (Math.floor(n / 2.0944) !== Math.floor(t.arm / 2.0944)) this.cues.push({ kind: 'arm', x: p.x, z: p.z }); t.arm = n; } else { const to = Math.round(t.arm / 2.0944) * 2.0944; t.arm += (to - t.arm) * Math.min(1, dt * 9); } }
      }
      this.aboard = on; const a = on && !this.world.calm ? Math.min(1, on.v / TOWN) : 0, idle = on && !this.world.calm ? 1 : 0; this.sway = a * (Math.sin(this.t * 1.7) * 0.0050 + Math.sin(this.t * 4.1 + 1) * 0.0026); this.lift = a * (Math.sin(this.t * 7.3) * 0.006 + Math.sin(this.t * 12.1) * 0.003) + idle * Math.sin(this.t * 41) * 0.0006; this.lean = 0; this.show(p); this.stand(dt, p);
    }
    cue(kind, t) { this.cues.push({ kind, x: t.x, z: t.shown, t }); }
    // The bell on a pole within reach: for whoever looks at the button itself, at the height it hangs at. There is a seat beside each of them, and sitting down comes first
    bell(p) {
      const t = this.aboard; if (!t || t.rung) return null; const f = t.d < 0 ? 1 : -1, c = Math.cos(p.pitch), v = [-Math.sin(p.yaw) * c, Math.sin(p.pitch), -Math.cos(p.yaw) * c], eye = p.y + 1.64 + (p.duck || 0), h = LIFT + 1.31 - eye; let best = null, bd = 0.984;
      for (const [x, z] of BR.cabin.rung(t.K)) { const X = t.x + x * f - p.x, Q = t.shown + z * f - p.z, d = Math.hypot(X, h, Q), k = (X * v[0] + h * v[1] + Q * v[2]) / d; if (Math.hypot(X, Q) < 1.15 && k > bd) { bd = k; best = { x: p.x + X, z: p.z + Q, t }; } } return best;
    }
    ring(t) { t.rung = true; const at = t.state === 'stay' ? 0 : 1, k = this.rings = (this.rings || 0) + 1; return at ? ['It stops at the next one. It would have anyway.', 'The sign lights up. Somebody in front has seen it. There is nobody in front.', 'Stop requested.', 'The bell rings at the other end of the bus as well.'][(k - 1) % 4] : 'The doors are open already.'; }
    doorAt(t, z) { let b = 0, bd = 1e9; for (const d of t.K.doors) if (Math.abs(d - z) < bd) { bd = Math.abs(d - z); b = d; } return b; }
    // Now and then the loudspeakers say something to whoever is in a hall. And in a bus between two of them a voice says where it goes
    stand(dt, p) {
      if (this.world.calm) return; const on = this.aboard; if (on && on.state === 'run') { const D = mod(on.d * (this.stop(on, on.to) - on.z), this.R.length); if (D < 190 && D > 60 && on.told !== on.to) { on.told = on.to; this.world.metro.cues.push({ kind: 'tell', x: on.x, z: p.z + 3 }); } return; }
      if (!B.place(Math.floor(p.z / SIDE)).t) return; this.call = (this.call === undefined ? 40 : this.call) - dt; if (this.call < 0) { this.call = 110 + 90 * hash01(Math.floor(this.t), 3, 83); const [a, b] = B.PLATFORMS[p.x < 20 ? 0 : p.x < 37 ? 1 : 2]; this.world.metro.cues.push({ kind: 'tell', x: (a + b) / 2, z: p.z + (p.yaw ? 9 : -9) }); }
    }
    // Is it dark round here: in the yard, or in the terminal where it is night
    dim(p) { const q = B.place(Math.floor(p.z / SIDE)).t; return !q || q.night; }

    // ---- what the player's legs ask ----------------------------------------------------------------
    push(nx, nz, s, r, y0) {
      if (!this.R || s !== 0) return [nx, nz];
      for (const list of [this.buses, this.here]) for (const t of list) {
        if (t.shown === undefined || Math.abs(nx - t.x) > W + r || Math.abs(nz - t.shown) > t.K.L + r || y0 > 2.5) continue; const f = t.d < 0 ? 1 : -1, K = t.K; let [x, z] = this.into(t, nx, nz); const dc = this.doorAt(t, z), w = OPEN - r, gap = t.state === 'stay' && t.open > 0.6 && x > 0 && Math.abs(z - dc) < OPEN - 0.02 && y0 > -0.6;
        if (Math.abs(x) < IN - 0.02 && Math.abs(z) < K.L - 0.15 && y0 > -0.4) {
          if (gap && x > IN - r) z = dc + clamp(z - dc, -w, w); else { const fold = K.joint && z > K.joint[0] && z < K.joint[1], lim = (fold ? 1.0 : IN) - r; for (let i = 0; i < 3; i++) { x = clamp(x, -lim, lim); z = clamp(z, -K.L + 0.42 + r, K.L - 0.62 - r); for (const [a, b, c, d] of V.fit(K).solid) { const l = x - a + r, q = b + r - x, m = z - c + r, n = d + r - z; if (l <= 0 || q <= 0 || m <= 0 || n <= 0) continue; const k = Math.min(a <= -IN ? 9 : l, b >= IN ? 9 : q, m, n); if (k === m) z = c - r; else if (k === n) z = d + r; else if (k === q) x = b + r; else x = a - r; } } }
        } else if (gap) z = dc + clamp(z - dc, -w, w); else { const px = W + r - Math.abs(x), pz = K.L + r - Math.abs(z); if (px < pz) x = (x < 0 ? -1 : 1) * (W + r); else z = (z < 0 ? -1 : 1) * (K.L + r); }
        nx = t.x + x * f; nz = t.shown + z * f;
      }
      return [nx, nz];
    }
    ground(x, z, y, out) {
      for (const list of [this.buses, this.here]) for (const t of list) { if (t.shown === undefined || Math.abs(x - t.x) > W || Math.abs(z - t.shown) > t.K.L) continue; const top = LIFT + V.EAVE + 0.30; if (y > 2.2) { if (top <= y + 0.55 && top > out.y) { out.y = top; out.w = null; out.edge = false; out.on = 'sheet'; } } else if (y > -0.75) { if (LIFT > out.y) { out.y = LIFT; out.w = null; out.edge = false; out.fly = false; } out.on = 'floor'; out.head = Math.min(out.head, LIFT + ROOF); } }
    }

    // ---- the picture -----------------------------------------------------------------------------
    build(t) {
      const S = this.world.view.stage, { surface: s, glass, marks } = this.world.view, K = t.K, add = (k, mat, order, o) => { const q = this.shape(k), m = new THREE.Mesh(q.all, mat); m.renderOrder = order; m.visible = false; S.add(m); t.parts.push(Object.assign({ m, q, x: 0, y: 0, z: 0 }, o)); return m; }; t.parts = [];
      add('out,' + t.kind, s, 0); add('in,' + t.kind, s, 0, { inner: true }); add('panes,' + t.kind, glass, 2); add('white,' + t.kind, s, 0); add('red,' + t.kind, s, 0); for (const z of K.wheels) for (const k of [-1, 1]) { const m = add('wheel', s, 0, { wheel: k, x: k * (W - 0.055), y: -V.FLOOR + V.R, z }); m.rotation.order = 'YXZ'; }
      // The doors: all of them as one while they are shut or open, and every leaf by itself only as long as it turns
      for (const w of ['shut', 'ajar']) { add(`${w},${t.kind}`, s, 0, { door: w }); add(`${w},${t.kind},pane`, glass, 2, { door: w }); } for (const d of K.doors) for (const e of [-1, 1]) for (const a of ['', ',pane']) add(`wing,${e}${a}`, a ? glass : s, a ? 2 : 0, { door: 'turns', wing: e, x: V.HINGE, z: d + e * OPEN });
      { const m = add('arm', s, 0, { arm: true, x: V.AISLE[0] + 0.02, y: 0.86, z: V.fit(K).gate, inner: true }); m.rotation.order = 'YXZ'; } { const key = `ink,${t.kind},${t.no}`; add(key, marks, 1, { close: 46 }); }
      { const r = new Rng(hash(t.no, 9, 7190)), seats = V.fit(K).seats; for (let i = 0, n = r.int(3); i < n; i++) { const [x, z] = r.pick(seats); add('left,' + r.int(BR.cabin.LEFT), s, 0, { inner: true, x, z, close: 24 }); } }      // what somebody has forgotten
      for (const [x, y, z, turn, which] of V.signs(K)) { const m = new THREE.Mesh(this.say([]), marks); m.renderOrder = 1; m.visible = false; S.add(m); t.parts.push({ m, led: which, x, y, z, turn, close: which === 4 ? 26 : 80 }); }
    }
    // What the boards say. The one inside takes turns: where it goes, where it has come from, and that somebody has rung
    told(t, which, l) {
      const A = [1.27, 0.66, 0.12, 7.9]; if (which === 1) return [[l.no, -0.98, 0, 0.15, A, -1, 0.66], [l.to, 1.00, 0.015, 0.125, A, 1, 1.22]]; if (which === 2) return [[l.no, 0, 0, 0.13, A]]; if (which === 3) return [[l.no, 0, 0, 0.065, A, 0, 0.9]];
      const k = Math.floor(this.t / 3.5) % 3; return t.rung ? [['Parada solicitada', 0, 0, 0.075, [1.27, 0.25, 0.10, 7.9], 0, 1.08]] : t.state === 'stay' ? [[k ? 'Terminal ' + BR.terminal.ring().list[t.to].name : 'Desembarque', 0, 0, 0.070, A, 0, 1.08]] : [[['Próxima parada', 'Terminal ' + BR.terminal.ring().list[t.to].name, l.no + ', sem fim'][k], 0, 0, 0.070, A, 0, 1.08]];
    }
    show(p) {
      const U = this.world.view.U, seen = this.world.seen, all = this.world.all || !seen; let best = null, bd = 60, lead = null, ld = 90; for (const t of this.buses) { const d = this.aboard === t ? -1 : Math.max(0, Math.abs(t.shown - p.z) - t.len / 2) + Math.abs(t.x - p.x) * 0.5; if (d < bd) { bd = d; best = t; } const f = Math.abs(t.shown + t.d * t.len / 2 - p.z) + Math.abs(t.x - p.x) * 1.2 - (this.aboard === t ? 60 : 0); if (f < ld) { ld = f; lead = t; } } if (best) U.uRide.value.set(best.x, best.shown, best.len / 2, 0.55 * U.uPower.value); else U.uRide.value.w = 0; if (lead) U.uLead.value.set(lead.shown + lead.d * (lead.len / 2 + 0.3), lead.d, this.dim(p) ? 0.95 : 0.22, lead.x); else U.uLead.value.z = 0;
for (const t of this.asleep) { const d = Math.hypot(Math.max(0, Math.abs(t.shown - p.z) - t.K.L), t.x - p.x); for (const q of t.parts) q.m.geometry = d < q.near ? q.q.all : q.q.few; }
      for (const t of this.buses) {
        const d = Math.max(0, Math.abs(t.shown - p.z) - t.K.L), near = d < SEEN; if (near && !t.parts) this.build(t); if (!t.parts) continue; const f = t.d < 0 ? 1 : -1, cx = Math.floor(t.x / CHUNK), on = near && (all || [-0.8, 0, 0.8].some(e => seen.has(cx + ',' + Math.floor((t.shown + e * t.K.L) / CHUNK) + ',0'))), turn = f > 0 ? 0 : Math.PI, dist = Math.hypot(d, t.x - p.x, (p.s * RISE - 0));
        const door = t.open < 0.001 ? 'shut' : t.open > 0.999 ? 'ajar' : 'turns', turned = t.open * t.open * (3 - 2 * t.open) * V.FOLD;
        for (const q of t.parts) {
          const m = q.m; m.visible = on && !(q.inner && dist > 62) && !(q.close && dist > q.close) && (!q.door || q.door === door); if (!m.visible) continue; m.position.set(t.x + q.x * f, LIFT + q.y, t.shown + q.z * f); if (q.led) { m.rotation.y = turn + q.turn; const l = this.line(t), k = q.led === 4 ? `${t.rung},${t.state},${t.to},${Math.floor(this.t / 3.5) % 3}` : l.no; if (q.text !== k) { q.text = k; m.geometry = this.say(this.told(t, q.led, l)); } continue; }
          if (q.wheel) m.rotation.set(-t.spin * q.wheel, turn + (q.wheel < 0 ? Math.PI : 0), 0); else if (q.arm) m.rotation.set(t.arm + Math.PI, turn, 0); else m.rotation.y = turn + (q.wing || 0) * turned; m.geometry = dist < (q.inner ? 9 : 22) ? q.q.all : q.q.few;
        }
      }
    }
    title(p) { const t = this.aboard; if (!t) return B.titled(p.z); const l = this.line(t); return [`Line ${l.no}`, `To ${l.to}`]; }
  };
}, false);
