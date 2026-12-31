/* Sheets of newspaper on the open platforms of the metro. A train pushes the air of the tunnel before it: when it comes in
   they stir, lift off, sail along with it and settle again somewhere else. The glass doors of the yellow stations keep the wind out */
'use strict';
BR.module(function (BR) {
  const { SIDE, Rng, hash, clamp, T, Z } = BR, M = BR.metro, { MID, TRACK, BODY } = M, FAR = 34;

  // One sheet, lying: a little curled along its length, printed on both sides
  function sheet() {
    const g = new BR.Geo(300), N = 6, W = 0.148, L = 0.205, y = t => 0.030 * t * t + 0.010 * Math.sin(t * 4.1 + 0.6) + 0.010, at = (u, t, o) => [u * W, y(t) + o, t * L]; g.zone = Z.METRO; g.span = [-9, 30];
    const slope = t => { const d = (y(t + 0.01) - y(t - 0.01)) / 0.02 / L, l = Math.hypot(1, d); return [0, 1 / l, -d / l]; }, patch = (u0, u1, t0, t1, o) => { const n = slope((t0 + t1) / 2), a = [at(u0, t0, o), at(u1, t0, o), at(u1, t1, o), at(u0, t1, o)]; g.quad(...a, o < 0 ? n.map(v => -v) : n, [[0, 0], [1, 0], [1, 1], [0, 1]]); };
    for (let i = 0; i < N; i++) { const a = i / N * 2 - 1, b = a + 2 / N; g.mat(T.PLUSH, [0.80, 0.79, 0.73], 0, 4); patch(-1, 1, a, b, 0.0006); g.mat(T.PLUSH, [1.27, 1.25, 1.15], 0, 4); patch(-1, 1, a, b, -0.0006); }      // the light comes through it: from below it is not as dark as a board would be
    for (const s of [1, -1]) { g.mat(T.PLUSH, [0.09, 0.09, 0.10], 0, 4); patch(-0.86, s > 0 ? 0.80 : 0.30, -0.90, -0.76, s * 0.0042); g.mat(T.PLUSH, [0.40, 0.40, 0.41], 0, 4); patch(s > 0 ? -0.86 : 0.05, s > 0 ? 0.10 : 0.86, -0.64, -0.36, s * 0.0042); patch(s > 0 ? -0.86 : 0.05, s > 0 ? 0.10 : 0.86, -0.34, -0.06, s * 0.0042); g.mat(T.PLUSH, [0.52, 0.51, 0.49], 0, 4); for (const [u0, u1, from] of [[-0.86, -0.32, s > 0 ? 0.06 : -0.64], [-0.26, 0.28, 0.06], [0.34, 0.86, s > 0 ? -0.64 : 0.06]]) for (let t = from; t < 0.9; t += 0.085) patch(u0, u1, t, t + 0.045, s * 0.0042); }
    return BR.geometry(g.done());
  }

  BR.Papers = class {
    constructor(trains) { this.trains = trains; this.list = []; this.at = null; this.geo = null; this.hush = 0; }
    rest() { for (const o of this.list) { o.m.removeFromParent(); o.blot.removeFromParent(); } this.list = []; this.at = null; }
    // Where they lie when somebody comes to a station: on the platforms, not far from the edge, clear of walls and posts
    lay(st, c) {
      this.rest(); this.at = st.i; if (st.style === 0) return; const W = this.trains.world, r = new Rng(hash(st.i * 7 + 3, 91, BR.getSeed())), n = 2 + r.int(3), g = {}; if (!this.geo) this.geo = sheet();
      for (let k = 0; k < 90 && this.list.length < n; k++) {
        const x = MID + (r.chance(0.5) ? 1 : -1) * (TRACK + (r.chance(0.5) ? 1 : -1) * (BODY + r.range(0.5, 2.8))), z = c + r.range(-58, 58); if ([[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].some(([a, b]) => Math.abs(BR.ground(x + a, z + b, 1, 0, g).y) > 0.02)) continue; const e = BR.push(x, z, 0, 0.35, 0.05, 1); if (Math.hypot(e[0] - x, e[1] - z) > 0.01) continue;
        const m = new THREE.Mesh(this.geo, W.view.surface), blot = new THREE.Mesh(W.shape('blot'), W.view.marks); m.rotation.order = 'YXZ'; blot.renderOrder = 1; for (const q of [m, blot]) { q.visible = false; W.view.stage.add(q); } this.list.push({ m, blot, x, z, y: 0, vx: 0, vy: 0, vz: 0, a: r.f() * 6.283, tip: 0, own: r.f() * 6.283, up: false });
      }
    }
    // The wind at a point: before a train the air is pushed along, beside it carried with it, behind it drawn after
    wind(x, z) { let w = 0; for (const t of this.trains.trains) { if (t.v < 1.5 || Math.abs(t.shown - z) > t.len / 2 + 45) continue; const s = (z - t.shown) * t.d, h = t.len / 2, k = s > h ? Math.exp((h - s) / 11) : s > -h ? 0.55 : 0.95 * Math.exp((s + h) / 9); w += t.d * t.v * k * Math.exp(-Math.max(0, Math.abs(x - t.x) - BODY) / 2.8); } return w; }
    step(dt, p) {
      const P = M.place(Math.floor(p.z / SIDE)); if (P.st && this.at !== P.st.i) this.lay(P.st, M.middle(P.st, p.z)); const W = this.trains.world, t = this.trains.t, g = {}; this.hush -= dt;
      for (const o of this.list) {
        const d = Math.hypot(o.x - p.x, o.z - p.z), on = d < FAR && p.s < 2; o.m.visible = o.blot.visible = on; if (!on && !o.up) { if (d > 90) continue; }
        const w = W.calm ? 0 : this.wind(o.x, o.z), k = Math.abs(w), gust = 0.75 + 0.5 * Math.sin(t * 2.3 + o.own) * Math.sin(t * 3.7 + o.own * 2), fly = k > 1.7, sway = Math.sin(t * 4.3 + o.own); if (fly && !o.up && d < 16 && this.hush < 0) { this.hush = 1.6; this.trains.cues.push({ kind: 'rustle', x: o.x, z: o.z }); }
        o.up = fly || o.y > 0.015; const r = Math.min(1, dt * (fly ? 2.6 : o.y > 0.015 ? 1.1 : 7)); o.vz += ((fly ? w * 0.55 * gust : 0) - o.vz) * r; o.vx += ((fly ? 0.16 * k * Math.sin(t * 1.9 + o.own * 3) : o.up ? 0.25 * sway : 0) - o.vx) * r; o.vy += ((fly ? 0.15 * k * (gust - 0.62) * 2.2 - 0.9 * o.y : -0.75 + 0.35 * sway) - o.vy) * Math.min(1, dt * 4);
        if (p.s === 0 && d < 0.42 && Math.abs(p.y) < 0.3 && Math.hypot(p.vx, p.vz) > 0.6) { o.vx = p.vx * 0.5; o.vz = p.vz * 0.5; }      // somebody walks over it
        o.y = clamp(o.y + o.vy * dt, 0, 1.5); if (Math.abs(o.vx) + Math.abs(o.vz) > 1e-3) { const e = BR.push(o.x + o.vx * dt, o.z + o.vz * dt, 0, 0.22, o.y + 0.02, o.y + 0.12), f = BR.ground(e[0], e[1], o.y + 0.3, 0, g).y; if (Math.abs(f) < 0.05) { o.x = e[0]; o.z = e[1]; } else { o.vx *= -0.4; if (Math.abs(BR.ground(o.x, e[1], o.y + 0.3, 0, g).y) < 0.05) o.z = e[1]; else o.vz *= -0.4; } }      // it never leaves the platform
        const air = clamp(o.y * 5, 0, 1); o.a += dt * air * (1.1 * Math.sin(o.own * 5) + 0.35 * o.vz); o.tip = air * 0.85 * Math.sin(t * 3.1 + o.own * 2); if (!on) continue; o.m.position.set(o.x, o.y + 0.001 + air * 0.05, o.z); o.m.rotation.set(o.tip + (o.y < 0.015 && k > 0.7 ? 0.05 * Math.abs(Math.sin(t * 13 + o.own)) : 0), o.a, air * 0.6 * Math.sin(t * 2.3 + o.own * 4)); o.blot.position.set(o.x, 0.009, o.z); { const q = 0.42 + o.y * 0.5; o.blot.scale.set(q, 1, q); } if (o.y > 0.7) o.blot.visible = false;
      }
    }
  };
}, false);
