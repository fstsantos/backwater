/* Whoever comes out of the water leaves wet footprints: bare feet, at first with drops beside them, paler with every step, and
   after a minute or so they have dried. Rain does it too, for whoever comes into a house out of it */
'use strict';
BR.module(function (BR) {
  const { RISE, Rng, clamp } = BR, MANY = 56, SHADES = [0.60, 0.68, 0.76, 0.83, 0.89, 0.94, 0.975], DRY = { tile: 55, stone: 60, carpet: 95, wood: 65, rubber: 50 };      // how many there can be at once; how dark, from wet to nearly dry; seconds until one is gone
  // The right foot, its toes towards -z: [how far along, the inner edge, the outer edge], and the toes [across, along, radius]
  const SOLE = [[-0.122, -0.011, 0.012], [-0.112, -0.023, 0.025], [-0.090, -0.029, 0.032], [-0.066, -0.026, 0.033], [-0.040, -0.011, 0.034], [-0.010, 0.005, 0.037], [0.020, 0.001, 0.040], [0.045, -0.027, 0.043], [0.065, -0.040, 0.044], [0.085, -0.040, 0.040], [0.098, -0.030, 0.028], [0.104, -0.010, 0.010]], TOES = [[-0.030, 0.123, 0.0135], [-0.006, 0.129, 0.0095], [0.012, 0.125, 0.0085], [0.027, 0.117, 0.0080], [0.039, 0.106, 0.0072]];
  function shape(kind, dark) {
    const m = new BR.Geo(400), q = BR.INK.patch, c = [(q[0] + q[2] / 2) / 2048, (q[1] + q[3] / 2) / 2048], uv = [c, c, c, c], up = [0, 1, 0], t = [dark, dark, Math.min(1, dark * 1.015)]; m.mat(0, t, 0);
    const spot = (x, z, r, k = 1) => { const p = i => [x + Math.cos(i / 8 * 6.283185) * r, 0, z + Math.sin(i / 8 * 6.283185) * r * k]; for (let i = 0; i < 8; i += 2) m.quad([x, 0, z], p(i + 2), p(i + 1), p(i), up, uv); };
    if (kind === 'drops') { const r = new Rng(77); for (let i = 0; i < 9; i++) { const a = r.f() * 6.283, d = 0.06 + r.f() * 0.24; spot(Math.cos(a) * d, Math.sin(a) * d, 0.005 + 0.014 * r.f() * r.f(), 1); } return BR.geometry(m.done()); }
    const s = kind === 'left' ? -1 : 1; for (let i = 0; i + 1 < SOLE.length; i++) { const [a, l, r] = SOLE[i], [b, L, R] = SOLE[i + 1], o = [[s * l, 0, -a], [s * r, 0, -a], [s * R, 0, -b], [s * L, 0, -b]]; if (s < 0) o.reverse(); m.quad(...o, up, uv); } for (const [x, z, r] of TOES) spot(s * x, -z, r, 1.25); return BR.geometry(m.done());
  }

  BR.Prints = class {
    constructor(world) { this.world = world; this.list = []; this.next = 0; this.shapes = new Map(); this.soak = 0; this.drip = 0; this.side = 1; this.level = 0; }
    clear() { for (const o of this.list) { o.m.visible = false; o.born = -1e9; } }
    shape(kind, i) { const k = kind + i; let g = this.shapes.get(k); if (!g) this.shapes.set(k, g = shape(kind, SHADES[i])); return g; }
    put(kind, x, y, z, turn, wet, life, t, s) {
      let o = this.list[this.next]; if (!o) { const m = new THREE.Mesh(this.shape(kind, 0), this.world.view.marks); m.renderOrder = 1; this.world.view.stage.add(m); o = this.list[this.next] = { m }; } this.next = (this.next + 1) % MANY; if (o.m.parent !== this.world.view.stage) this.world.view.stage.add(o.m);
      Object.assign(o, { kind, wet, life, born: t, s, i: -1 }); o.m.position.set(x, y + 0.006, z); o.m.rotation.y = turn;
    }
    // One foot down. on: what one walks on
    foot(p, on, t) {
      const life = DRY[on], w = this.soak; this.side = -this.side; this.soak *= on === 'carpet' ? 0.88 : 0.925; if (!life || w < 0.08 || !p.onGround) return; const v = Math.hypot(p.vx, p.vz), a = v > 0.3 ? Math.atan2(-p.vx, -p.vz) : p.yaw, sn = Math.sin(a), cs = Math.cos(a), x = p.x + cs * 0.085 * this.side - sn * 0.12, z = p.z - sn * 0.085 * this.side - cs * 0.12, g = {};
      for (const [u, f] of [[0, 0], [0, 0.13], [0, -0.13], [0.05, 0], [-0.05, 0]]) if (Math.abs(BR.ground(x + cs * u - sn * f, z - sn * u - cs * f, p.y + 0.3, p.s, g).y - p.y) > 0.015) return;      // not half over an edge, nor on a step
      this.put(this.side > 0 ? 'right' : 'left', x, p.y, z, a + 0.10 * -this.side, w, life, t, p.s); if (this.drip > 0.3) this.put('drops', x + (Math.random() - 0.5) * 0.2, p.y, z + (Math.random() - 0.5) * 0.2, Math.random() * 6.283, this.drip, life * 0.8, t, p.s); this.drip *= 0.88;
    }
    step(t, dt, p) {
      const L = BR.getLevel(); if (L !== this.level) { this.level = L; this.clear(); } const sky = this.world.tickets.game && this.world.tickets.game.weather, out = p.room().theme === BR.Z.MEADOW && !p.indoors && !p.below;
      if (p.swim || p.wade > 0.45) this.soak = this.drip = 1; else if (p.wade > 0.015) { this.soak = Math.max(this.soak, 0.85); this.drip = Math.max(this.drip, p.wade * 1.2); } else if (out && sky && sky.wet > 0.35) this.soak = Math.max(this.soak, 0.6 * sky.wet); else { this.soak = Math.max(0, this.soak - dt * 0.012); this.drip = Math.max(0, this.drip - dt * 0.05); }
      if (this.soak > 0.08 && p.wade <= 0.015 && !out) for (const e of p.events) if (DRY[e[0]]) { this.foot(p, e[0], t); break; }
      for (const o of this.list) { const w = o.wet * (1 - (t - o.born) / o.life), on = w > 0.04 && Math.abs(o.s - p.s) < 2 && Math.hypot(o.m.position.x - p.x, o.m.position.z - p.z) < 26; o.m.visible = on; if (!on) continue; const i = clamp(Math.floor((1 - w) * SHADES.length), 0, SHADES.length - 1); if (i !== o.i) { o.i = i; o.m.geometry = this.shape(o.kind, i); } }
    }
  };
}, false);
