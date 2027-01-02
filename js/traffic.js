/* The cars that drive past the bus terminal, out in the street of city.js: a few on either side, always at the same pace, from
   one viaduct to the other and round again. Nobody sits in them, as nobody sits in the buses */
'use strict';
BR.module(function (BR) {
  const { CHUNK, SIDE, Rng, hash, mod } = BR, B = BR.terminal, C = BR.city, PACE = 9.2, A0 = C.FROM + 19, A1 = C.TO - 19, LONG = A1 - A0, SEEN = 150;

  BR.Traffic = class {
    constructor(world) { this.world = world; this.shapes = new Map(); this.cars = []; this.at = ''; this.cues = []; }
    clear() { for (const c of this.cars) c.m.removeFromParent(); if (this.sky) this.sky.removeFromParent(); this.sky = null; this.cars = []; this.at = ''; this.cues.length = 0; }
    shape(key) { let g = this.shapes.get(key); if (!g) this.shapes.set(key, g = BR.geometry(key.startsWith('sky') ? C.sky(key === 'sky1') : C.single(key))); return g; }
    begin(t, z0) {
      this.clear(); this.at = t.i + ',' + Math.round(z0); const r = new Rng(t.h ^ 0x3c5f), view = this.world.view; this.sky = new THREE.Mesh(this.shape(t.night ? 'sky1' : 'sky0'), view.surface); this.sky.frustumCulled = false; this.sky.renderOrder = 0; view.stage.add(this.sky); for (const k of [-1, 1]) for (const [d, way] of [[7.85, k < 0 ? 1 : -1], [10.15, k < 0 ? -1 : 1]]) { const n = 2 + r.int(2), a = r.range(0, LONG); for (let i = 0; i < n; i++) { const m = new THREE.Mesh(this.shape([r.int(5), r.int(12), k, way, t.night ? 1 : 0].join()), view.surface); m.visible = false; view.stage.add(m); this.cars.push({ k, d, way, u: mod(a + i * LONG / n + r.range(-16, 16), LONG), z0, m, near: false }); } }
    }
    advance(dt, p) {
      if (BR.getLevel() !== 3) { if (this.cars.length) this.clear(); return; } const t = B.place(Math.floor(p.z / SIDE)).t; if (!t) { for (const c of this.cars) c.m.visible = false; if (this.sky) this.sky.visible = false; return; } const z0 = B.start(t, p.z); if (this.at !== t.i + ',' + Math.round(z0)) this.begin(t, z0); this.sky.visible = true; this.sky.position.z = p.z;
      const seen = this.world.all ? null : this.world.seen; for (const c of this.cars) { c.u = mod(c.u - c.way * PACE * dt, LONG); const z = z0 + A0 + c.u, x = (c.k < 0 ? B.X0 : B.X1) + c.k * c.d, far = Math.abs(z - p.z); c.m.position.set(x, 0, z); c.m.visible = far < SEEN && (!seen || [-1, 0, 1].some(e => seen.has((c.k < 0 ? 0 : 1) + ',' + (Math.floor(Math.min(Math.max(z, z0 + 1), z0 + B.LENGTH - 1) / CHUNK) + e) + ',0'))); const near = far < 15; if (near && !c.near && Math.abs(x - p.x) < 34) this.cues.push({ x, z: z - c.way * 6 }); c.near = near; }
    }
  };
});
