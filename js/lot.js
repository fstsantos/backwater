/* What in the parking garage takes notice of whoever walks through it. Whole parts of a storey lie in the dark until somebody
   steps in: a relay clacks, the tubes stutter and stay on, and go out again a while after the last step. The barriers before the
   ramps go up, for want of cars, for anybody. A car under its sheet winks at whoever comes too close. And the lamp over a bay turns red as long as one stands in it. And now and then the light comes on somewhere
   further off where nobody is. Where all of it is and what it looks like is decided in garage.js */
'use strict';
BR.module(function (BR) {
  const { RISE, SIDE, CHUNK, Z, clamp, mod } = BR, STAY = 24;      // how many seconds the light stays on behind somebody

  BR.Lot = class {
    constructor(world) { this.world = world; this.booms = []; this.shapes = new Map(); this.eye = null; this.now = 0; this.wait = 50; }
    shape(k) { let g = this.shapes.get(k); if (!g) this.shapes.set(k, g = BR.geometry(BR.garage.piece(k))); return g; }
    cue(kind, x, z, more) { this.world.metro.cues.push(Object.assign({ kind, x, z }, more)); }

    // ---- light -----------------------------------------------------------------------------------
    // After a change from one level to another, through a door that shows what lies behind it: seen from over there all lamps were lit. What sleeps goes out a little later
    turn(t) { const lv = BR.getLevel(); if (this.lv !== undefined && this.lv !== lv) for (const c of this.world.chunks.values()) if (c.sensor && c.woke === undefined) { c.woke = t - 9; c.seen = t - STAY + 5 + Math.random() * 7; } this.lv = lv; }
    // How bright the lamps of a sleeping part burn right now, 0 to 1 (World.animate)
    level(c, t, p) {
      this.now = t;
      const X = c.cx * CHUNK, Q = c.cz * CHUNK, here = p.s === c.s && p.x > X - 1 && p.x < X + CHUNK + 1 && p.z > Q - 1 && p.z < Q + CHUNK + 1; if (here) c.seen = t; if (here && !c.slept) c.woke = t - 9; c.slept = true; if (here && c.woke === undefined) { c.woke = t; this.cue('relay', X + CHUNK / 2, Q + CHUNK / 2, { near: true }); } else if (c.woke !== undefined && !here && t - c.seen > STAY) { c.woke = undefined; if (p.s === c.s) this.cue('relay', X + CHUNK / 2, Q + CHUNK / 2); }
      if (c.woke === undefined) return 0; const u = t - c.woke - 0.22; if (this.world.calm) return clamp(u / 0.8, 0, 1); return u < 0 ? 0 : u < 0.07 ? 0.75 : u < 0.24 ? 0.05 : u < 0.31 ? 0.85 : u < 0.52 ? 0.12 : u < 0.60 ? 0.9 : u < 0.68 ? 0.45 : 1;
    }

    // ---- barriers --------------------------------------------------------------------------------
    arrive(c, list, X, Y, Q) {
      if (!list.length) return; const V = this.world.view, add = k => { const m = new THREE.Mesh(this.shape(k), V.surface); m.userData.toy = true; m.userData.reach = 60; V.stage.add(m); c.meshes.push(m); return m; };
      c.alarms = list.filter(t => t.kind === 'alarm').map(t => { const m = add('blink'); m.position.set(X + t.x, Y, Q + t.z); m.rotation.y = t.turn; m.userData.gone = true; return { m, x: X + t.x, z: Q + t.z, s: c.s, dx: Math.sin(t.turn), dz: Math.cos(t.turn), t: -1, rest: 0 }; });
      c.booms = list.filter(t => t.kind === 'boom').map(t => { const o = { x: X + t.x, z: Q + t.z, s: c.s, up: 0, arms: t.arms.map(([dx, dz]) => { const m = add('arm'); m.rotation.order = 'YZX'; m.position.set(X + t.x + dx * 0.10, Y + 0.93, Q + t.z + dz * 0.10); m.rotation.y = Math.atan2(-dz, dx); return m; }) }; for (const k of ['stop', 'go']) { const m = o[k] = add(k); m.position.set(o.x, Y + 1.13, o.z); m.rotation.y = t.turn; } o.go.userData.gone = true; return o; });
    }

    // ---- every frame -----------------------------------------------------------------------------
    move(dt, p) {
      const W = this.world; for (const c of W.chunks.values()) if (c.booms && !c.off) for (const o of c.booms) {
        const d = Math.hypot(o.x - p.x, o.z - p.z), want = d < (o.up ? 8 : 6) && Math.abs(p.y - o.s * RISE) < 3, was = o.up; o.up = clamp(o.up + (want ? dt / 1.3 : -dt / 1.9), 0, 1); if (was === o.up) continue; if (!was || was === 1) this.cue('boom', o.x, o.z); if (o.up === 0) this.cue('boom', o.x, o.z, { shut: true });
        const k = o.up * o.up * (3 - 2 * o.up); for (const m of o.arms) m.rotation.z = k * 1.45 + (o.up > 0.9 && want ? 0.02 * Math.sin((1 - o.up) * 40) : 0); o.go.userData.gone = o.up < 0.75; o.stop.userData.gone = !o.go.userData.gone;
      }
      // Two winks, as if somebody had found the key at last; then it minds nobody for a while
      for (const c of W.chunks.values()) if (c.alarms && !c.off) for (const o of c.alarms) {
        const x = p.x - o.x, z = p.z - o.z, l = Math.abs(x * o.dx + z * o.dz) - 2.2, w = Math.abs(x * o.dz - z * o.dx) - 0.95, near = Math.hypot(Math.max(0, l), Math.max(0, w)) < 0.75 && p.s === o.s && Math.abs(p.y - o.s * RISE) < 2; o.rest -= dt; if (near && o.t < 0 && o.rest <= 0) o.t = 0; if (near) o.rest = Math.max(o.rest, 14);
        if (o.t < 0) continue; o.t += dt; const lit = o.t < 1.7 && o.t % 0.85 < 0.45; if (o.m.userData.gone === lit) this.cue('wink', o.x, o.z, { off: !lit }); o.m.userData.gone = !lit; if (o.t > 1.7) { o.t = -1; o.m.userData.gone = true; }
      }
      if (!BR.getLevel() && (this.wait -= dt) < 0) {
        const far = c => Math.hypot((c.cx + 0.5) * CHUNK - p.x, (c.cz + 0.5) * CHUNK - p.z), list = p.room().theme === Z.GARAGE ? [...W.chunks.values()].filter(c => c.sensor && !c.off && c.s === p.s && c.woke === undefined && far(c) > 27 && far(c) < 80) : [];
        if (list.length) { const c = list[Math.floor(Math.random() * list.length)]; c.woke = this.now; c.seen = this.now - STAY + 8 + Math.random() * 9; this.cue('relay', (c.cx + 0.5) * CHUNK, (c.cz + 0.5) * CHUNK, { near: true }); this.wait = 90 + Math.random() * 150; } else this.wait = 10;
      }
      this.bay(p);
    }
    // Which bay somebody stands in, and its lamp
    bay(p) {
      const W = this.world; let at = null; if (!BR.getLevel() && p.room().theme === Z.GARAGE) { const bx = Math.floor(p.x / SIDE), bz = Math.floor(p.z / SIDE), G = BR.blockAt(bx, bz, p.s).garage; if (G) { const x = mod(p.x, SIDE), z = mod(p.z, SIDE), u = G.ax ? z : x, v = G.ax ? x : z, q = G.bays.find(q => !q.red && Math.abs(u - q.u) < 1.12 && (v - q.v) * q.sg > 0.4 && (v - q.v) * q.sg < 4.7); if (q) { const [a, y, b] = BR.garage.eye(q, G.r.lid), X = G.ax ? b : a, Z_ = G.ax ? a : b; at = [bx * SIDE + X, p.s * RISE + y, bz * SIDE + Z_, G.ax]; } } }
      if (!at) { if (this.eye) this.eye.visible = false; return; } if (!this.eye) { this.eye = new THREE.Mesh(this.shape('eye'), W.view.surface); W.view.scene.add(this.eye); } this.eye.visible = true; this.eye.position.set(at[0], at[1], at[2]); this.eye.rotation.y = at[3] ? Math.PI / 2 : 0;
    }
  };
}, false);
