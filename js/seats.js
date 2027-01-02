/* Sitting down: on the seats of the trains, in the stations and in the waiting halls of the offices. E for whoever stands still before one;
   any step gets one up again. In a train the seat goes along, and so does whoever sits on it. And on the swings: forward swings one higher,
   back slows it down, Space lets go, and one flies on the way the swing went. And down the slides of the playground, through the tubes too */
'use strict';
BR.module(function (BR) {
  const { RISE, clamp } = BR, SIDE = BR.SIDE, M = BR.metro, HEAD = -0.47, IN = 0.55, OUT = 0.40, ease = t => t * t * (3 - 2 * t), CAR = M.CAR;      // HEAD: how much lower the eyes are than of somebody who stands; how long it takes, in seconds

  // All the seats round somebody, each as [x, z, the way it looks, what it sounds like, the train it is in]
  function around(p, trains, f) {
    const at = (x, z, nx, nz, on, t, lax) => { if (Math.abs(x - p.x) < 1.6 && Math.abs(z - p.z) < 1.6) f({ x, z, nx, nz, on, t, lax, lx: t ? x - t.x : x, lz: t ? z - t.shown : z }); };
    if (BR.getLevel() === 2) {
      const t = trains.aboard; if (t) { const j = Math.round((p.z - t.shown) / CAR); for (const c of [j - 1, j, j + 1]) { if (Math.abs(c) > (t.K.cars - 1) / 2) continue; for (const [a, b] of M.benches(t.K)) { const n = Math.round((b - a) / 0.47), w = (b - a) / n; for (let i = 0; i < n; i++) for (const k of [-1, 1]) at(t.x + k * 1.05, t.shown + c * CAR + a + (i + 0.5) * w, -k, 0, 'rubber', t); } } return; }
      const P = M.place(Math.floor(p.z / SIDE)), st = P.st; if (!st) return; const z0 = M.middle(st, p.z) - 1.5 * SIDE;
      for (const q of M.things(st)) { if (q.s !== p.s || !/bench|seats/.test(q.kind) || Math.abs(z0 + q.z - p.z) > 3) continue; const [nx, nz] = q.n, P_ = (u, o) => [q.x + nz * u + nx * o, z0 + q.z - nx * u + nz * o]; if (q.kind === 'bench') for (const u of [-0.56, 0, 0.56]) at(...P_(u, 0.17), nx, nz, 'metal'); else for (const k of [-1, 1]) for (const u of [-0.9, -0.3, 0.3, 0.9]) at(...P_(u, k * 0.22), nx * k, nz * k, 'rubber'); }
    } else if (BR.getLevel() === 3) {                      // in a bus, on the platforms and up on the deck of the terminal
      const B = BR.terminal, q = trains.world.buses.aboard || trains.world.buses.within; if (q) { const f_ = q.d < 0 ? 1 : -1; for (const [x, z] of BR.bus.fit(q.K).seats.concat(BR.bus.fit(q.K).bench)) at(q.x + x * f_, q.shown + (z - 0.02) * f_, 0, -f_, 'rubber', q, true); return; }
      const t = B.place(Math.floor(p.z / SIDE)).t; if (!t) return; const z0 = B.start(t, p.z); for (const o of B.things(t)) { if (o.kind === 'perch' && o.s === p.s) { at(o.x, z0 + o.z, o.n[0], o.n[1], 'rubber'); continue; } if (o.kind !== 'seats' || o.s !== p.s || Math.abs(z0 + o.z - p.z) > 4) continue; const [nx, nz] = o.n; for (const k of [-1, 1]) for (const u of [-1.2, -0.72, -0.24, 0.24, 0.72, 1.2]) at(o.x + nz * u + nx * k * 0.18, z0 + o.z - nx * u + nz * k * 0.18, nx * k, nz * k, 'rubber'); }
    } else if (BR.getLevel() === 1) {
      for (let bz = Math.floor((p.z - 1.6) / SIDE); bz <= Math.floor((p.z + 1.6) / SIDE); bz++) for (let bx = Math.floor((p.x - 1.6) / SIDE); bx <= Math.floor((p.x + 1.6) / SIDE); bx++) {
        const O = BR.blockAt(bx, bz, p.s).bureau; for (const q of O && O.items || []) { const X = bx * SIDE + q.x, Z = bz * SIDE + q.z; if (Math.abs(X - p.x) > 2.6 || Math.abs(Z - p.z) > 2.6 || !/^(seats|chair)\d/.test(q.kind)) continue; const nx = Math.sin(q.a), nz = Math.cos(q.a), wood = q.kind[5] > 1; for (const u of q.kind[0] === 'c' ? [0] : [-0.54, 0, 0.54]) at(X + nz * u + nx * 0.03, Z - nx * u + nz * 0.03, nx, nz, wood ? 'wood' : 'rubber'); }
      }
    }
  }
  // The swings within reach that hang nearly still. One sits down on them from the side one comes from
  function hung(p, world, f) {
    for (const c of world.chunks.values()) if (c.swings && c.s === p.s && !c.off) for (const o of c.swings) { if (Math.abs(o.th) > 0.35 || Math.hypot(o.x - p.x, o.z - p.z) > 1.7) continue; const high = o.y - o.len - p.y; if (high < 0.15 || high > 0.85) continue; const sn = Math.sin(o.turn), cs = Math.cos(o.turn), k = (p.x - o.x) * sn + (p.z - o.z) * cs > 0 ? 1 : -1; f({ x: o.x + sn * o.len * Math.sin(o.th), z: o.z + cs * o.len * Math.sin(o.th), nx: sn * k, nz: cs * k, on: 'rubber', swing: o, k }); }
  }
  // The sofas and chairs in the houses
  function couches(p, f) {
    const bx = Math.floor(p.x / SIDE), bz = Math.floor(p.z / SIDE), Q = BR.town(bx, bz, p.s) && BR.blockAt(bx, bz, p.s).meadow, X = p.x - bx * SIDE, Z = p.z - bz * SIDE, h = Q && Q.houses && Q.houses.find(h => X > h.x0 && X < h.x1 && Z > h.z0 && Z < h.z1); if (!h) return;
    const F = BR.streets.frontOf(h, 0, 0), y0 = p.y - p.s * RISE; BR.home.seats(h, (u, v, y, fu, fv, on) => { if (Math.abs(y - y0) > 0.3) return; const a = F.p(u, 0, -v), n = F.v(fu, 0, -fv); if (Math.abs(a[0] - X) < 1.6 && Math.abs(a[2] - Z) < 1.6) f({ x: bx * SIDE + a[0], z: bz * SIDE + a[2], nx: n[0], nz: n[2], on }); });
  }
  const loose = (p, world, f) => { hung(p, world, f); couches(p, f); };
  // The seat somebody means who has stopped and looks at it
  function find(p, trains) {
    if (p.seat || !p.onGround || p.swim || p.vault || Math.hypot(p.vx, p.vz) > 0.35 || BR.getLevel() && Math.abs(p.y - p.s * RISE) > 0.2) return null; let best = null, bd = 9; const sx = -Math.sin(p.yaw), sz = -Math.cos(p.yaw);
    if (!BR.getLevel()) mouths(p, q => { const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 1e-3; if (d < 1.05 && (sx * q.nx + sz * q.nz > 0.2 || (dx * sx + dz * sz) / d > 0.6) && d < bd) { bd = d; best = q; } }); if (best) return best;
    (BR.getLevel() ? around : loose)(p, BR.getLevel() ? trains : trains.world, q => { const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 1e-3, k = (dx * sx + dz * sz) / d; if (q.lax ? d > 1.35 || k < 0.25 && d > 0.45 || dx * q.nx + dz * q.nz > 0.55 : d > 1.15 || k < 0.5 || dx * q.nx + dz * q.nz > 0.15) return; const v = d - 0.5 * k; if (v < bd) { bd = v; best = q; } });      // not from behind its back
    return best;
  }
  const where = q => (q.t ? [q.t.x + q.lx, q.t.shown + q.lz] : [q.x, q.z]);
  function sit(p, q) { const [x, z] = where(q), turn = BR.mod(Math.atan2(-q.nx, -q.nz) - p.yaw + Math.PI, 2 * Math.PI) - Math.PI; p.seat = { q, t: 0, e: 0, go: [x - p.x, z - p.z, turn, HEAD - p.duck, -0.03 - p.pitch], age: 0, up: false }; p.vx = p.vy = p.vz = 0; if (q.swing) q.swing.rider = p; }
  // Up: a step forward if there is room, else back to where one stood
  function rise(p) {
    const s = p.seat; if (!s || s.up || s.q.slide) return; if (s.q.swing) { jump(p); return; } const y = p.y - p.s * RISE, a = p.x + s.q.nx * 0.62, b = p.z + s.q.nz * 0.62, e = BR.push(a, b, p.s, 0.27, y + 0.12, y + 1.7), free = Math.hypot(e[0] - a, e[1] - b) < 0.05; s.up = true; s.t = s.e = 0; s.go = [free ? s.q.nx * 0.62 : -s.back[0], free ? s.q.nz * 0.62 : -s.back[1], 0, -p.duck, 0]; p.events.push([s.q.on, 0.3]);
  }
  // On a swing: where the eyes are for the angle it hangs at. The body leans with the ropes, the view a little less
  const STILL = { s: -99, x: 0, z: 0 };
  function hold(p, o, k) { const sn = Math.sin(o.turn), cs = Math.cos(o.turn), l = o.len - 0.70, a = l * Math.sin(o.th); return [o.x + sn * a, o.y - l * Math.cos(o.th) - 1.64 - HEAD, o.z + cs * a]; }
  function swing(p, dt, f, off) {
    const s = p.seat, o = s.q.swing, W = p.world, calm = W.calm, T = W.swings; s.age += dt; s.t = Math.min(1, s.t + dt / IN); const e = ease(s.t), was = s.e, d = e - was; s.e = e; p.vx = p.vy = p.vz = 0; p.stuck = false; p.onGround = true; p.stride = 0; for (const n of ['dip', 'tilt', 'bobY', 'bobX']) p[n] = (p[n] || 0) * Math.exp(-dt * 8);
    if (s.t < 1) { const q = Math.exp(-dt * 7); o.th *= q; o.w *= q; const at = hold(p, o, s.q.k), part = Math.min(1, d / Math.max(1e-6, 1 - was)); p.x += (at[0] - p.x) * part; p.y += (at[1] - p.y) * part; p.z += (at[2] - p.z) * part; p.yaw += s.go[2] * d; p.duck += s.go[3] * d; p.pitch += s.go[4] * d; if (was < 0.8 && e >= 0.8) p.events.push([s.q.on, 0.4]); return; }
    if (off && s.age > 0.8) { jump(p); return; } if (Math.hypot(p.x - o.x, p.z - o.z) > o.len + 0.6) { let_(p); return; }
    // legs forward and back: a push along with the way it goes already
    if (f > 0) o.w += (Math.abs(o.w) < 0.06 && Math.abs(o.th) < 0.06 ? s.q.k * 0.9 : Math.sign(o.w) * 0.52 * Math.min(1, f)) * dt; else if (f < 0) o.w *= Math.exp(-dt * 1.3);
    const n = clamp(Math.ceil(dt / 0.008), 1, 12); for (let i = 0; i < n; i++) T.step(o, dt / n, STILL, 0); o.stir = 45; [p.x, p.y, p.z] = hold(p, o, s.q.k); p.nod = s.q.k * o.th * (calm ? 0.15 : 0.55);
  }
  const let_ = p => { const o = p.seat.q.swing; o.rider = null; o.touched = 0.6; p.seat = null; p.balked = true; };
  // Letting go: on with the speed of the seat, and up a little
  function jump(p) {
    const s = p.seat, o = s.q.swing, v = o.w * o.len, sn = Math.sin(o.turn), cs = Math.cos(o.turn), c = Math.cos(o.th); p.vx = 1.3 * sn * v * c + s.q.nx * 1.1; p.vz = 1.3 * cs * v * c + s.q.nz * 1.1; p.vy = Math.max(0, v * Math.sin(o.th)) + 2.3; const g = p.ground(p.x, p.z).y; p.y = Math.max(p.y, g + 0.02); p.onGround = false; p.fell = p.y; p.air = 9; o.w *= 0.55; p.events.push([s.q.on, 0.3]); let_(p);
  }
  // ---- the slides of the playground tower: the lines S.tower draws (shapes.js), as the eyes of whoever goes down take them. T: the tower of a block, in metres of the block
  const known = new WeakMap(), TAU = 2 * Math.PI;
  function slides(T) {
    let o = known.get(T); if (o) return o; o = []; const at = (u, y, v) => [T.x + u * T.c - v * T.s, y, T.z + u * T.s + v * T.c], add = (deck, pts, tube) => { const run = [0]; for (let i = 1; i < pts.length; i++) run.push(run[i - 1] + Math.hypot(...[0, 1, 2].map(k => pts[i][k] - pts[i - 1][k]))); o.push({ deck, pts, run, tube }); }, on = (pts, n, step, fall) => { const [a, b] = [pts[pts.length - 2], pts[pts.length - 1]], l = Math.hypot(b[0] - a[0], b[2] - a[2]); for (let i = 1; i <= n; i++) pts.push([b[0] + (b[0] - a[0]) / l * i * step, b[1] - fall * i, b[2] + (b[2] - a[2]) / l * i * step]); };
    for (const [u, v, R, y1, a0, turns, sg, deck] of [[3.05, 1.45, 1.0, T.high + 0.42, -Math.PI / 2 - 0.35, 1.55, 1, T.high], [-0.65, 1.95, 0.98, T.low + 0.42, -Math.PI / 2 + 0.2, 0.86, -1, T.low]]) { const n = Math.round(turns * 40), pts = []; for (let i = 0; i <= n; i++) { const k = i / n, a = a0 + sg * k * turns * TAU; pts.push(at(u + Math.cos(a) * R, y1 - (y1 - (T.y + 0.42)) * k + 0.07, v + Math.sin(a) * R)); } on(pts, 7, 0.3, 0.008); add(deck, pts, true); }
    { const pts = []; for (let i = 0; i <= 24; i++) { const k = i / 24 * 1.17, q = Math.min(k, 1); pts.push(at(2.1, T.y + 0.15 + (T.high - T.y - 0.15) * (1 - q) + 0.70, -0.95 - 2.65 * k)); } on(pts, 2, 0.3, 0.02); add(T.high, pts, false); }
    known.set(T, o); return o;
  }
  function mouths(p, f) {
    const bx = Math.floor(p.x / SIDE), bz = Math.floor(p.z / SIDE), M_ = BR.blockAt(bx, bz, p.s).meadow, T = M_ && M_.tower; if (!T || T.c === undefined) return;
    for (const q of slides(T)) { if (Math.abs(p.y - p.s * RISE - q.deck) > 0.25) continue; const [a, , b] = q.pts[0], [c, , d] = q.pts[2], l = Math.hypot(c - a, d - b); f({ x: bx * SIDE + a, z: bz * SIDE + b, nx: (c - a) / l, nz: (d - b) / l, on: 'sheet', slide: q, off: [bx * SIDE, p.s * RISE, bz * SIDE] }); }
  }
  function glide(p, dt) {
    const s = p.seat, q = s.q, { pts, run, tube } = q.slide, end = run[run.length - 1], calm = p.world.calm, put = m => { let i = 1; while (i < run.length - 1 && run[i] < m) i++; const k = clamp((m - run[i - 1]) / (run[i] - run[i - 1]), 0, 1), a = pts[i - 1], b = pts[i], c = pts[Math.min(pts.length - 1, i + 1)], mix = (u, v) => u + (v - u) * k; return { at: [0, 1, 2].map(j => q.off[j] + mix(a[j], b[j])), way: Math.atan2(-mix(b[0] - a[0], c[0] - b[0]), -mix(b[2] - a[2], c[2] - b[2])), fall: (a[1] - b[1]) / (run[i] - run[i - 1]) }; }, turn = v => BR.mod(v + Math.PI, TAU) - Math.PI;
    p.vx = p.vy = p.vz = 0; p.stuck = false; p.onGround = true; p.stride = 0; for (const n of ['dip', 'bobY', 'bobX']) p[n] = (p[n] || 0) * Math.exp(-dt * 8); const low = tube ? -1.02 : HEAD;
    if (s.t < 1) { const was = s.e; s.t = Math.min(1, s.t + dt / 0.65); s.e = ease(s.t); const part = Math.min(1, (s.e - was) / Math.max(1e-6, 1 - was)), g = put(0); p.duck += (low - p.duck) * part; const Y = g.at[1] - 1.64 - p.duck; p.x += (g.at[0] - p.x) * part; p.y += (Y - p.y) * part; p.z += (g.at[2] - p.z) * part; p.yaw += turn(g.way - p.yaw) * part; p.pitch += (-0.12 - p.pitch) * part; s.way = g.way; s.m = 0; s.v = 0.5; if (s.t >= 1) p.events.push([q.on, 0.35]); return; }
    const g0 = put(s.m); s.v = clamp(s.v + (9.8 * g0.fall * 0.95 + 0.25 - 0.13 * s.v * s.v) * dt, 0.4, 5.5); const was = s.m; s.m = Math.min(end, s.m + s.v * dt); const g = put(s.m), d = turn(g.way - s.way); s.way = g.way; p.yaw += d; [p.x, , p.z] = g.at; p.y = g.at[1] - 1.64 - p.duck; p.tilt += ((calm ? 0 : clamp(d / Math.max(dt, 1e-3) * s.v / 9.8 * 0.30, -0.16, 0.16)) - p.tilt) * (1 - Math.exp(-dt * 5)); if (tube && Math.floor(s.m / 1.45) !== Math.floor(was / 1.45) && s.m < end - 1.2) { p.events.push(['rubber', 0.22]); p.dip = -0.012; }      // over the joints of the tube
    if (s.m >= end) { const y = p.ground(p.x, p.z).y; p.duck = Math.min(0, p.y + 1.64 + p.duck - y - 1.64); p.y = y; p.vx = -Math.sin(g.way) * s.v * 0.8; p.vz = -Math.cos(g.way) * s.v * 0.8; p.seat = null; p.events.push([p.footing(), 0.9]); }
  }
  // Instead of a step of the legs (Player.update), as long as one sits. The train has moved whoever is in it already
  function rest(p, dt, wants, f, off) {
    if (p.seat.q.slide) { glide(p, dt); return; } if (p.seat.q.swing) { swing(p, dt, f, off); return; } const s = p.seat; if (!s.back) s.back = [s.go[0], s.go[1]]; s.age += dt; s.t = Math.min(1, s.t + dt / (s.up ? OUT : IN)); const e = ease(s.t), d = e - s.e, was = s.e; s.e = e; p.x += s.go[0] * d; p.z += s.go[1] * d; p.yaw += s.go[2] * d; p.duck += s.go[3] * d; p.pitch = clamp(p.pitch + s.go[4] * d, -1.5, 1.5);
    p.vx = p.vy = p.vz = 0; p.stuck = false; p.onGround = true; p.stride = 0; for (const k of ['dip', 'tilt', 'bobY', 'bobX']) p[k] = (p[k] || 0) * Math.exp(-dt * 8); if (!s.up && was < 0.8 && e >= 0.8) p.events.push([s.q.on, 0.4]);
    if (s.up) { if (s.t >= 1) { p.seat = null; p.balked = true; p.duck = 0; } return; }
    if (s.t >= 1) { const [x, z] = where(s.q); if (Math.hypot(x - p.x, z - p.z) > 0.9) { p.seat = null; return; } p.x = x; p.z = z; if (wants) rise(p); }      // moved away by something else than the train: one no longer sits
  }
  BR.seats = { find, sit, rise, rest, around, couches };
});
