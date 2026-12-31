/* The trolleys of the parking garage. One that is walked into rolls away: swivelling wheels in front, fixed ones under the
   handle, so it is steered from behind and goes round in a curve when it is pushed from the side. It bumps into walls,
   columns, wheel stops and other trolleys, rolls down a ramp by itself, and stays where it was left as long as the maze is the
   same. garage.js says where they stand at first and what they look like.
   The wheelchairs of the public offices go by the same rules, but are another thing: see the end of the file. */
'use strict';
BR.module(function (BR) {
  const { CHUNK, RISE, SUBM, FLOORS, VOID, Z, clamp } = BR, NEST = BR.garage.NEST;
  const BODY = 0.28;                                       // radius of whoever pushes
  // half its width; from its middle to the handle (+z) and to the front (-z); its height; how it resists being turned, for each kilo; where its fixed and its swivelling wheels are, and how far to the side; what the wheels cost it, standing and for each m/s; how firmly the fixed ones hold; how soon a turn dies away; the round things it is made of when it meets others: from, to
  const TROLLEY = { HW: 0.25, HANDLE: 0.47, NOSE: 0.50, HIGH: 0.95, SPIN: 0.13, BACK: 0.33, FRONT: 0.38, WB: 0.2, WF: 0.15, drag: [0.42, 0.16], grip: 9, calm: 2.2, from: -0.25, to: 0.22 };
  const name = (cx, cz, s) => cx + ',' + cz + ',' + s;

  BR.Trolleys = class {
    constructor(world, size = TROLLEY) { this.world = world; this.size = size; this.all = new Map(); this.bumps = []; this.noise = null; this.under = {}; }
    clear() { this.all.clear(); this.bumps.length = 0; this.noise = null; }

    // A chunk has come: those that stand there at first, unless they are known already, and those that were pushed there
    arrive(c, list) {
      for (const t of list) if (!this.all.has(t.id)) this.all.set(t.id, { id: t.id, n: t.n, ext: (t.n - 1) * NEST / 2, x: c.cx * CHUNK + t.x, y: c.s * RISE, z: c.cz * CHUNK + t.z, a: t.a, tip: 0, s: c.s, vx: 0, vz: 0, w: 0, c: null, parts: [] });
      for (const o of this.all.values()) if (!o.c && o.s === c.s && Math.floor(o.x / CHUNK) === c.cx && Math.floor(o.z / CHUNK) === c.cz) {
        const { surface, marks, stage: scene } = this.world.view;
        for (const [k, mat, reach] of [['frame', surface, 120], ['wires', surface, 26], ['shade', marks, 45]]) { const m = new THREE.Mesh(this.world.shape(`trolley,${k},${o.n},0`), mat); m.renderOrder = mat === marks ? 1 : 0; m.rotation.order = 'YXZ'; m.userData.toy = true; m.userData.part = k; m.userData.reach = reach; m.userData.lift = mat === marks ? 0.007 : 0; scene.add(m); o.parts.push(m); }
        o.ramp = 0; this.enter(o, c); this.show(o);
      }
    }
    // The chunk goes, and its meshes with it; where they stood is kept
    leave(c) { for (const o of this.all.values()) if (o.c === c) { o.c = null; o.parts = []; o.vx = o.vz = o.w = 0; } }
    enter(o, c) { if (o.c) o.c.meshes = o.c.meshes.filter(m => !o.parts.includes(m)); o.c = c; c.meshes.push(...o.parts); }
    show(o) {
      const ramp = Math.abs(o.tip) > 0.03 ? 1 : 0; if (ramp !== o.ramp) { o.ramp = ramp; for (const m of o.parts) if (!m.userData.lift) m.geometry = this.world.shape(`trolley,${m.userData.part},${o.n},${ramp}`); }
      for (const m of o.parts) { m.position.set(o.x, o.y + m.userData.lift, o.z); m.rotation.set(o.tip, o.a, 0); }
    }

    move(dt, p) {
      this.noise = null; let loud = 0;
      for (const o of this.all.values()) {
        if (!o.c || o.c.off) continue; const far = Math.hypot(o.x - p.x, o.z - p.z), sp = Math.hypot(o.vx, o.vz) + Math.abs(o.w) * 0.4; if (far > 60 || (sp < 0.01 && Math.abs(o.tip) < 0.04 && far > 1.6 + o.ext + 6 * dt)) continue;
        const n = clamp(Math.ceil(Math.max(sp, Math.hypot(p.vx, p.vz)) * dt / 0.06), 1, 12); for (let i = 0; i < n; i++) this.step(o, dt / n, p); this.stop(o, p); this.show(o);
        const v = Math.hypot(o.vx, o.vz) + Math.abs(o.w) * 0.35, l = v / (1 + far * 0.15); if (v > 0.03 && l > loud) { loud = l; this.noise = { x: o.x, z: o.z, d: far, v, n: o.n, soft: [Z.YELLOW, Z.MEADOW].includes(BR.roomAt(Math.floor(o.x / BR.CELL), Math.floor(o.z / BR.CELL), o.s).theme) }; }
      }
    }

    // How deep somebody stands in it, and which way it has to go: [depth, direction x, z, from its middle to where they touch x, z, the same along its own axes]
    touch(o, p) {
      const { HW, HANDLE, NOSE, HIGH } = this.size; if (p.y > o.y + HIGH || p.y + 1.7 < o.y) return null; const sn = Math.sin(o.a), cs = Math.cos(o.a), dx = p.x - o.x, dz = p.z - o.z, u = dx * cs - dz * sn, v = dx * sn + dz * cs, b = HANDLE + o.ext, f = -NOSE - o.ext, cu = clamp(u, -HW, HW), cv = clamp(v, f, b);
      let eu = u - cu, ev = v - cv, d = Math.hypot(eu, ev), depth, qu = cu, qv = cv; if (d >= BODY) return null;
      if (d > 1e-5) { eu /= d; ev /= d; depth = BODY - d; } else { const q = [HW - u, HW + u, b - v, v - f], k = q.indexOf(Math.min(...q)); eu = [1, -1, 0, 0][k]; ev = [0, 0, 1, -1][k]; depth = BODY + q[k]; qu = [HW, -HW, u, u][k]; qv = [v, v, b, f][k]; }
      return [depth, -(eu * cs + ev * sn), -(ev * cs - eu * sn), qu * cs + qv * sn, qv * cs - qu * sn, qu, qv];
    }
    // Moves it out of something by `depth` along (nx, nz), at a point (rx, rz) from its middle; and takes away or gives it the speed `v` it must have there at least
    push(o, depth, nx, nz, rx, rz, v) {
      const { SPIN } = this.size, q = rz * nx - rx * nz, m = 1 + q * q / SPIN, k = depth / m; o.x += nx * k; o.z += nz * k; o.a += k * q / SPIN;
      const now = o.vx * nx + o.vz * nz + o.w * q, j = (v - now) / m; if (j > 0) { o.vx += nx * j; o.vz += nz * j; o.w = clamp(o.w + j * q / SPIN, -6, 6); } return now;
    }
    circles(o, fn) { const n = 2 + o.n, a = this.size.from - o.ext, b = this.size.to + o.ext, sn = Math.sin(o.a), cs = Math.cos(o.a); for (let i = 0; i < n; i++) { const v = a + (b - a) * i / (n - 1); fn(v * sn, v * cs); } }
    // The ground under its four wheels: how high in front and behind, and whether one of them would have to climb a step or go over an edge
    floor(o) {
      const sn = Math.sin(o.a), cs = Math.cos(o.a), at = (u, v) => BR.ground(o.x + u * cs + v * sn, o.z + v * cs - u * sn, o.y + 0.05, o.s, this.under).y, { BACK, FRONT, WB, WF } = this.size, b = BACK + o.ext, f = -FRONT - o.ext, w = [at(-WB, b), at(WB, b), at(-WF, f), at(WF, f)], slope = -Math.tan(o.tip), bad = w.some((y, i) => { const d = y - o.y - slope * (i < 2 ? b : f); return d > 0.10 || d < -0.25; });
      return { bad, back: (w[0] + w[1]) / 2, front: (w[2] + w[3]) / 2, len: b - f, b, f };
    }

    step(o, dt, p) {
      const W = this.world, { HW, HANDLE, HIGH, SPIN, drag: DRAG, grip, calm } = this.size, was = [o.x, o.z, o.a], before = this.floor(o), sn = Math.sin(o.a), cs = Math.cos(o.a), Y = o.s * RISE;   // (sn, cs) points to the handle, (cs, -sn) to its side
      // Along: the slope pulls, the wheels resist. Across: only the fixed wheels hold it, so it turns about them
      const pull = 9 * (before.front - before.back) / before.len; o.vx += sn * pull * dt; o.vz += cs * pull * dt;
      const on = BR.roomAt(Math.floor(o.x / BR.CELL), Math.floor(o.z / BR.CELL), o.s).theme, soft = on === Z.MEADOW ? 4 : on === Z.YELLOW ? 2.2 : 1; let along = o.vx * sn + o.vz * cs; const drag = Math.min(Math.abs(along), (DRAG[0] + DRAG[1] * Math.abs(along)) * soft * dt); o.vx -= sn * Math.sign(along) * drag; o.vz -= cs * Math.sign(along) * drag;
      { const rx = before.b * sn, rz = before.b * cs, nx = cs, nz = -sn, q = rz * nx - rx * nz, v = o.vx * nx + o.vz * nz + o.w * q, j = -v / (1 + q * q / SPIN) * (1 - Math.exp(-dt * grip)); o.vx += nx * j; o.vz += nz * j; o.w += j * q / SPIN; } o.w *= Math.exp(-dt * calm);
      o.x += o.vx * dt; o.z += o.vz * dt; o.a += o.w * dt;

      // Whoever walks into it. At the handle one holds it: it turns the way one goes and stays before one
      const t = this.touch(o, p); if (t) {
        const [depth, nx, nz, rx, rz, u, v] = t, go = Math.hypot(p.vx, p.vz), hit = Math.max(0, p.vx * nx + p.vz * nz), now = this.push(o, depth, nx, nz, rx, rz, hit); if (hit - now > 1.2 && !o.held) this.bumps.push([o.x, o.z, clamp((hit - now) / 9, 0.1, 0.4)]);
        if (v > HANDLE + o.ext - 0.03 && go > 0.5 && -(p.vx * sn + p.vz * cs) > 0.45 * go) { const turn = BR.mod(Math.atan2(-p.vx, -p.vz) - o.a + Math.PI, 2 * Math.PI) - Math.PI, e = 1 - Math.exp(-dt * 9); o.w += (clamp(turn * 5, -2.6, 2.6) - o.w) * e; const k = u * Math.min(1, dt * 4); o.x += cs * k; o.z -= sn * k; }
        o.held = 0.35;
      } else if (o.held > 0) o.held -= dt;

      // Other trolleys, as round things in a row
      for (const q of this.all.values()) if (q !== o && q.c && q.s === o.s && Math.hypot(q.x - o.x, q.z - o.z) < 1.2 + o.ext + q.ext) this.circles(o, (ax, az) => this.circles(q, (bx, bz) => {
        const dx = o.x + ax - q.x - bx, dz = o.z + az - q.z - bz, d = Math.hypot(dx, dz); if (d >= 2 * HW || d < 1e-5) return; const nx = dx / d, nz = dz / d, e = (2 * HW - d) / 2, vo = (o.vx * nx + o.vz * nz), vq = (q.vx * nx + q.vz * nz), m = (vo + vq) / 2;
        if (vq - vo > 0.5) this.bumps.push([o.x + ax, o.z + az, clamp((vq - vo) / 4, 0.12, 1)]); this.push(o, e, nx, nz, ax, az, vo < vq ? m : -1e9); this.push(q, e, -nx, -nz, bx, bz, vo < vq ? -m : -1e9);
      }));
      // Walls, columns, cars, wheel stops
      for (let i = 0; i < 2; i++) this.circles(o, (ax, az) => { const x = o.x + ax, z = o.z + az, q = BR.push(x, z, o.s, HW, o.y - Y + 0.02, o.y - Y + HIGH), ex = q[0] - x, ez = q[1] - z, l = Math.hypot(ex, ez); if (l < 1e-5) return; const v = this.push(o, l, ex / l, ez / l, ax, az, 0); if (v < -0.45) this.bumps.push([x, z, clamp(-v / 4, 0.12, 1)]); });
      // Not up a step, over an edge, or into a part of the maze that is not there yet
      const g = this.floor(o), cx = Math.floor(o.x / CHUNK), cz = Math.floor(o.z / CHUNK), home = cx === o.c.cx && cz === o.c.cz ? o.c : W.get(cx, cz, o.s); if ((g.bad && !before.bad) || !home) { const v = Math.hypot(o.vx, o.vz); if (v > 0.45) this.bumps.push([o.x, o.z, clamp(v / 4, 0.12, 1)]); [o.x, o.z, o.a] = was; o.vx *= -0.2; o.vz *= -0.2; o.w = 0; return; }
      if (!g.bad) { const e = 1 - Math.exp(-dt * 25), y = g.back + (g.front - g.back) * g.b / g.len; o.y += (y - o.y) * e; o.tip += (Math.atan2(g.front - g.back, g.len) - o.tip) * e; }
      // Up or down a ramp it comes to another storey, by the same rule as whoever pushes it (Player.settle)
      const hole = s => BR.subH(Math.floor(o.x / SUBM), Math.floor(o.z / SUBM), s) === VOID; let s = o.s; if (s < FLOORS - 1 && o.y > (s + 1) * RISE - 0.45 && hole(s + 1)) s++; else if (s > 0 && o.y < s * RISE - 0.5 && hole(s)) s--;
      const c = s === o.s ? home : W.get(cx, cz, s); if (c && c !== o.c) { o.s = s; this.enter(o, c); }
      if (Math.hypot(o.vx, o.vz) < 0.02 && Math.abs(pull) < 0.4) o.vx = o.vz = 0; if (Math.abs(o.w) < 0.02) o.w = 0;
    }
    // Where it cannot get out of the way, whoever pushes is stopped by it
    stop(o, p) {
      const t = this.touch(o, p); if (!t || t[0] < 0.004) return; const [d, nx, nz] = t, x = p.x - nx * d, z = p.z - nz * d, f = p.y - p.s * RISE, q = BR.push(x, z, p.s, 0.27, f + 0.12, f + 1.7); if (Math.abs(BR.ground(q[0], q[1], p.y, p.s, this.under).y - p.y) < 0.5) { p.x = q[0]; p.z = q[1]; }
      const v = p.vx * nx + p.vz * nz; if (v > 0) { p.vx -= nx * v; p.vz -= nz * v; }
    }
  };

  // The wheelchairs of the public offices. Two big wheels stand right under the seat and each turns by itself, so a push from the side spins one round on the spot; it is light,
  // rolls on for long, and pulls a little to one side, each its own way. The small wheels in front swing round to where it is going, and flutter when it is fast
  const CHAIR = { HW: 0.31, HANDLE: 0.40, NOSE: 0.50, HIGH: 0.93, SPIN: 0.085, BACK: 0.12, FRONT: 0.30, WB: 0.285, WF: 0.215, drag: [0.13, 0.115], grip: 12, calm: 1.1, from: -0.19, to: 0.10 }, WHEEL = 0.295;
  BR.Chairs = class extends BR.Trolleys {
    constructor(world) { super(world, CHAIR); }
    arrive(c, list) {
      for (const t of list) if (!this.all.has(t.id)) { const h = BR.hash01(Math.round(t.x * 50), Math.round(t.z * 50), 4720); this.all.set(t.id, { id: t.id, n: 1, ext: 0, x: c.cx * CHUNK + t.x, y: c.s * RISE, z: c.cz * CHUNK + t.z, a: t.a, tip: 0, s: c.s, vx: 0, vz: 0, w: 0, c: null, parts: [], lean: (h < 0.5 ? -1 : 1) * (0.05 + 0.13 * h), roll: [h * 6.28, h * 2.9], swing: [h * 2.4 - 1.2, 0.9 - h * 1.8], t: 0 }); }
      for (const o of this.all.values()) if (!o.c && o.s === c.s && Math.floor(o.x / CHUNK) === c.cx && Math.floor(o.z / CHUNK) === c.cz) {
        const { surface, marks, stage: scene } = this.world.view; for (const [k, side, reach] of [['frame', 0, 120], ['wheel', -1, 90], ['wheel', 1, 90], ['castor', -1, 40], ['castor', 1, 40], ['shade', 0, 45]]) { const m = new THREE.Mesh(this.world.shape('chair' + k), k === 'shade' ? marks : surface); m.renderOrder = k === 'shade' ? 1 : 0; m.rotation.order = 'YXZ'; Object.assign(m.userData, { toy: true, part: k, side, reach }); scene.add(m); o.parts.push(m); }
        this.enter(o, c); this.show(o);
      }
    }
    show(o) {
      const sn = Math.sin(o.a), cs = Math.cos(o.a);
      for (const m of o.parts) {
        const { part, side } = m.userData, i = side > 0 ? 1 : 0, u = part === 'wheel' ? side * CHAIR.WB : part === 'castor' ? side * CHAIR.WF : 0, v = part === 'wheel' ? CHAIR.BACK : part === 'castor' ? -CHAIR.FRONT : 0;
        m.position.set(o.x + u * cs + v * sn, o.y + (part === 'wheel' ? WHEEL : part === 'shade' ? 0.007 : 0), o.z + v * cs - u * sn); m.rotation.set(part === 'wheel' ? o.roll[i] : 0, part === 'castor' ? o.a + o.swing[i] : o.a, 0);
      }
    }
    step(o, dt, p) {
      const free = !(o.held > 0), sp = Math.hypot(o.vx, o.vz); if (free && sp > 0.12) o.w += o.lean * sp * 2.4 * dt; super.step(o, dt, p); o.t += dt;
      const sn = Math.sin(o.a), cs = Math.cos(o.a), along = o.vx * sn + o.vz * cs, across = o.vx * cs - o.vz * sn;
      for (const i of [0, 1]) {
        const k = i ? 1 : -1; o.roll[i] = BR.mod(o.roll[i] + (along - k * CHAIR.WB * o.w) / WHEEL * dt, Math.PI * 2);
        const x = across - CHAIR.FRONT * o.w, z = along - k * CHAIR.WF * o.w, v = Math.hypot(x, z); if (v < 0.02) continue; const to = Math.atan2(-x, -z) + (v > 1.7 ? 0.16 * Math.min(1, v - 1.7) * Math.sin(o.t * (31 + 5 * i)) : 0), d = BR.mod(to - o.swing[i] + Math.PI, Math.PI * 2) - Math.PI; o.swing[i] += d * (1 - Math.exp(-dt * v * 13));
      }
    }
  };
});
