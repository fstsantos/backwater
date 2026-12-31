/* The seats of the swings, in the gardens of the neighbourhood and on the playground: pendulums. One that is walked into is
   carried along, slips off and swings out, and creaks each time it turns back. The first time somebody comes near, one of
   them is still moving, as if whoever sat there had just left. Afterwards a breeze keeps them from ever hanging quite still,
   and in the rain it blows harder. The frames they hang from belong to the building. */
'use strict';
BR.module(function (BR) {
  const { RISE, clamp } = BR, HALF = 0.44, THICK = 0.36, HIGH = 0.80, MOST = 1.15;   // how far from the middle of the seat, along the bar, a body still meets it; half the seat and half a body across; the angle at which it slips off; how far it can swing out at most

  BR.Swings = class {
    constructor(world) { this.world = world; this.creaks = []; this.t = 0; }
    hang(c, list, X, Y, Z) {
      c.swings = list.map(t => {
        const o = { x: X + t.x, y: Y + t.y, z: Z + t.z, s: c.s, turn: t.turn, len: t.len, th: t.tilt, w: 0, nudge: t.nudge, free: false, loose: false, side: 0, stir: 0, own: BR.hash01(Math.round((X + t.x) * 10), Math.round((Z + t.z) * 10), 4711) * 6.28, parts: [] };
        for (const [part, reach] of [['seat', 120], ['ropes', 26]]) { const m = new THREE.Mesh(this.world.shape(`hung,${t.look},${part}`), this.world.view.surface); m.rotation.order = 'YXZ'; m.position.set(o.x, o.y, o.z); m.userData.toy = true; m.userData.reach = reach; this.world.view.stage.add(m); c.meshes.push(m); o.parts.push(m); }
        this.show(o); return o;
      });
    }
    show(o) { for (const m of o.parts) m.rotation.set(-o.th, o.turn, 0); }

    move(dt, p) {
      this.t += dt; const rain = this.world.view.U.uWx.value.x, blow = this.world.calm ? 0 : 0.028 + 0.045 * rain;
      for (const c of this.world.chunks.values()) if (c.swings && !c.off) for (const o of c.swings) {
        if (o.rider) { if (o.rider === p && p.seat && p.seat.q.swing === o) { this.show(o); continue; } o.rider = null; }      // somebody sits on it (seats.js)
        const far = Math.hypot(o.x - p.x, o.z - p.z); if (far > 40) continue;
        if (!o.loose) { if (far > 11 || p.s !== o.s || Math.abs(p.y - o.y) > 4) continue; o.loose = true; o.stir = 45; if (o.nudge) o.w = o.nudge; }
        if (!blow && o.th === 0 && o.w === 0 && far > o.len + 0.5) continue; if (o.stir > 0) o.stir -= dt;
        const f = Math.sqrt(9.8 / o.len) * this.t; o.wind = blow * (Math.sin(f * 0.93 + o.own) + Math.sin(f * 1.06 + o.own * 1.7));   // near its own time, so that it swells and dies away again
        const n = clamp(Math.ceil(dt / 0.008), 1, 12); for (let i = 0; i < n; i++) this.step(o, dt / n, p, far); this.show(o);
      }
    }
    // th: the angle from hanging straight, towards the side `across`; w: how fast it grows
    step(o, dt, p, far) {
      if (o.touched > 0) o.touched -= dt; const was = o.w; o.w += (-9.8 / o.len * Math.sin(o.th) - 0.11 * o.w - 0.10 * o.w * Math.abs(o.w) + o.wind) * dt; o.th += o.w * dt;
      if (was * o.w < 0 && Math.abs(o.th) > (o.stir > 0 ? 0.05 : 0.09) && far < 24) this.creaks.push([o.x, o.z, Math.abs(o.th), o.th > 0 ? 1 : 0, o.len > 1.6 ? 1 : 0]);
      if (!o.wind && Math.abs(o.th) < 0.003 && Math.abs(o.w) < 0.006) o.th = o.w = 0;

      const sn = Math.sin(o.turn), cs = Math.cos(o.turn), dx = p.x - o.x, dz = p.z - o.z, along = dx * cs - dz * sn, b = dx * sn + dz * cs, seat = o.len * Math.sin(o.th), high = o.y - o.len * Math.cos(o.th), gap = seat - b;
      if (p.s !== o.s || Math.abs(along) > HALF || high < p.y + 0.05 || high > p.y + 1.55 || Math.abs(gap) > THICK + 0.12) { o.side = 0; o.free = false; return; }
      if (o.free || Math.abs(gap) >= THICK) return; if (!o.side) o.side = gap >= 0 ? 1 : -1;
      const to = (b + o.side * THICK) / o.len; if (Math.abs(to) > Math.sin(HIGH)) { o.free = true; return; }   // too high to be carried further: it slips past
      const th = Math.asin(to), v = (p.vx * sn + p.vz * cs) / o.len, hit = o.side * (v - o.w); if (hit > 0) { if (hit > 0.7 && !(o.touched > 0)) this.creaks.push([o.x, o.z, 0.10, 1, o.len > 1.6 ? 1 : 0]); const cap = Math.sqrt(Math.max(0, 19.6 / o.len * (Math.cos(th) - Math.cos(MOST)))); o.w = clamp(v + o.side * Math.min(hit * 0.15, 0.3), -cap, cap); } o.th += clamp(th - o.th, -8 * dt, 8 * dt); o.touched = 0.4; o.stir = 45;
    }
  };
});
