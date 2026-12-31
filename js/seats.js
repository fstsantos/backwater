/* Sitting down: on the seats of the trains, in the stations and in the waiting halls of the offices. E for whoever stands still before one;
   any step gets one up again. In a train the seat goes along, and so does whoever sits on it */
'use strict';
BR.module(function (BR) {
  const { RISE, clamp } = BR, SIDE = BR.SIDE, M = BR.metro, HEAD = -0.47, IN = 0.55, OUT = 0.40, ease = t => t * t * (3 - 2 * t), CAR = M.CAR;      // HEAD: how much lower the eyes are than of somebody who stands; how long it takes, in seconds

  // All the seats round somebody, each as [x, z, the way it looks, what it sounds like, the train it is in]
  function around(p, trains, f) {
    const at = (x, z, nx, nz, on, t) => { if (Math.abs(x - p.x) < 1.6 && Math.abs(z - p.z) < 1.6) f({ x, z, nx, nz, on, t, lx: t ? x - t.x : x, lz: t ? z - t.shown : z }); };
    if (BR.getLevel() === 2) {
      const t = trains.aboard; if (t) { const j = Math.round((p.z - t.shown) / CAR); for (const c of [j - 1, j, j + 1]) { if (Math.abs(c) > (t.K.cars - 1) / 2) continue; for (const [a, b] of M.benches(t.K)) { const n = Math.round((b - a) / 0.47), w = (b - a) / n; for (let i = 0; i < n; i++) for (const k of [-1, 1]) at(t.x + k * 1.05, t.shown + c * CAR + a + (i + 0.5) * w, -k, 0, 'rubber', t); } } return; }
      const P = M.place(Math.floor(p.z / SIDE)), st = P.st; if (!st) return; const z0 = M.middle(st, p.z) - 1.5 * SIDE;
      for (const q of M.things(st)) { if (q.s !== p.s || !/bench|seats/.test(q.kind) || Math.abs(z0 + q.z - p.z) > 3) continue; const [nx, nz] = q.n, P_ = (u, o) => [q.x + nz * u + nx * o, z0 + q.z - nx * u + nz * o]; if (q.kind === 'bench') for (const u of [-0.56, 0, 0.56]) at(...P_(u, 0.17), nx, nz, 'metal'); else for (const k of [-1, 1]) for (const u of [-0.9, -0.3, 0.3, 0.9]) at(...P_(u, k * 0.22), nx * k, nz * k, 'rubber'); }
    } else if (BR.getLevel() === 1) {
      for (let bz = Math.floor((p.z - 1.6) / SIDE); bz <= Math.floor((p.z + 1.6) / SIDE); bz++) for (let bx = Math.floor((p.x - 1.6) / SIDE); bx <= Math.floor((p.x + 1.6) / SIDE); bx++) {
        const O = BR.blockAt(bx, bz, p.s).bureau; for (const q of O && O.items || []) { const X = bx * SIDE + q.x, Z = bz * SIDE + q.z; if (Math.abs(X - p.x) > 2.6 || Math.abs(Z - p.z) > 2.6 || !/^(seats|chair)\d/.test(q.kind)) continue; const nx = Math.sin(q.a), nz = Math.cos(q.a), wood = q.kind[5] > 1; for (const u of q.kind[0] === 'c' ? [0] : [-0.54, 0, 0.54]) at(X + nz * u + nx * 0.03, Z - nx * u + nz * 0.03, nx, nz, wood ? 'wood' : 'rubber'); }
      }
    }
  }
  // The seat somebody means who has stopped and looks at it
  function find(p, trains) {
    if (p.seat || !p.onGround || p.swim || p.vault || Math.hypot(p.vx, p.vz) > 0.35 || Math.abs(p.y - p.s * RISE) > 0.2) return null; let best = null, bd = 9; const sx = -Math.sin(p.yaw), sz = -Math.cos(p.yaw);
    around(p, trains, q => { const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 1e-3, k = (dx * sx + dz * sz) / d; if (d > 1.15 || k < 0.5 || dx * q.nx + dz * q.nz > 0.15) return; const v = d - 0.5 * k; if (v < bd) { bd = v; best = q; } });      // not from behind its back
    return best;
  }
  const where = q => (q.t ? [q.t.x + q.lx, q.t.shown + q.lz] : [q.x, q.z]);
  function sit(p, q) { const [x, z] = where(q), turn = BR.mod(Math.atan2(-q.nx, -q.nz) - p.yaw + Math.PI, 2 * Math.PI) - Math.PI; p.seat = { q, t: 0, e: 0, go: [x - p.x, z - p.z, turn, HEAD - p.duck, -0.03 - p.pitch], age: 0, up: false }; p.vx = p.vy = p.vz = 0; }
  // Up: a step forward if there is room, else back to where one stood
  function rise(p) {
    const s = p.seat; if (!s || s.up) return; const y = p.y - p.s * RISE, a = p.x + s.q.nx * 0.62, b = p.z + s.q.nz * 0.62, e = BR.push(a, b, p.s, 0.27, y + 0.12, y + 1.7), free = Math.hypot(e[0] - a, e[1] - b) < 0.05; s.up = true; s.t = s.e = 0; s.go = [free ? s.q.nx * 0.62 : -s.back[0], free ? s.q.nz * 0.62 : -s.back[1], 0, -p.duck, 0]; p.events.push([s.q.on, 0.3]);
  }
  // Instead of a step of the legs (Player.update), as long as one sits. The train has moved whoever is in it already
  function rest(p, dt, wants) {
    const s = p.seat; if (!s.back) s.back = [s.go[0], s.go[1]]; s.age += dt; s.t = Math.min(1, s.t + dt / (s.up ? OUT : IN)); const e = ease(s.t), d = e - s.e, was = s.e; s.e = e; p.x += s.go[0] * d; p.z += s.go[1] * d; p.yaw += s.go[2] * d; p.duck += s.go[3] * d; p.pitch = clamp(p.pitch + s.go[4] * d, -1.5, 1.5);
    p.vx = p.vy = p.vz = 0; p.stuck = false; p.onGround = true; p.stride = 0; for (const k of ['dip', 'tilt', 'bobY', 'bobX']) p[k] = (p[k] || 0) * Math.exp(-dt * 8); if (!s.up && was < 0.8 && e >= 0.8) p.events.push([s.q.on, 0.4]);
    if (s.up) { if (s.t >= 1) { p.seat = null; p.balked = true; p.duck = 0; } return; }
    if (s.t >= 1) { const [x, z] = where(s.q); if (Math.hypot(x - p.x, z - p.z) > 0.9) { p.seat = null; return; } p.x = x; p.z = z; if (wants) rise(p); }      // moved away by something else than the train: one no longer sits
  }
  BR.seats = { find, sit, rise, rest, around };
});
