/* The ways between the metro and what lies above it, without a cut. The two are levels of their own, each laid out as if there
   were nothing else; here they are joined, at the top of the stairs of a station or in a pair of doors. Near such a place the
   other level is built as well (World.open), and drawn in the same picture through a second pair of eyes that stands there as
   the player stands here (View.annex). Whoever steps over the line changes over to it, and what was in front is now what one
   sees behind oneself.
   A join knows the place twice: x, y, z outside, on the storey s of level lv, and mx, my, mz in the metro, on storey ms; and
   for each the way out of the metro, (nx, nz) and (mnx, mnz). `out` is how far one is before the line, towards the outside; `u`
   how far beside the middle.
   The stairs: in the street the line lies FLAT metres behind the front of the station, in the metro where the last escalator
   ends. Behind it there is nothing on either side, so both pictures simply go together.
   The doors: the line lies in the face of a wall that has another side, with other rooms. There the far picture is drawn first
   and the near one round it, with a pane in the opening that only fills the depth (the mask); the second pair of eyes sees
   nothing that lies between itself and the line. The leaves belong to the level outside and swing out of the metro. */
'use strict';
BR.module(function (BR) {
  const { CELL, CHUNK, RISE, SIDE, HALF, Z, clamp, mod } = BR, M = BR.metro, NEAR = 58, FAR = 78, GATE = 2.75, HEADS = 1.56;      // from how far away the other level is built, and from where on it is let go of; half the width of the opening; how far the ends of the escalators stand out of it (platforms.js, end)
  const DOOR = 0.905, HIGH = 2.24, BUILD = 21, DROP = 32, R = 0.27, WIDE = Math.PI * 0.53;                            // the same for a pair of doors, how high they are, how far the leaves turn

  BR.Passage = class {
    constructor(world) { this.world = world; this.view = world.view; this.at = this.last = this.next = null; this.ready = false; this.t = 0; this.idle = 0; this.todo = {}; this.lids = this.mask = null; this.gap = 0; BR.hatch = (...a) => this.hatch(...a); }
    clear() { this.leaf(0); this.at = this.last = this.next = null; this.t = 0; this.ready = false; this.gap = 0; this.view.annex = null; if (this.lids) for (const m of this.lids) m.visible = false; if (this.mask) this.mask.visible = false; }

    // ---- where -----------------------------------------------------------------------------------
    // How the two levels lie to each other at station st: q its entrance in the street, z0 where the station begins in the metro
    join(st, q, z0) { return { key: 'stairs' + st.i, st, in: 2, lv: 0, town: true, s: st.s, ms: st.up, x: st.bx * SIDE + q.x - q.nx * M.FLAT, z: st.bz * SIDE + q.z - q.nz * M.FLAT, y: st.s * RISE + M.FLOOR, nx: q.nx, nz: q.nz, turn: Math.atan2(q.nx, q.nz), mx: M.MID, my: st.up * RISE, mz: z0 + (40 + 3 * st.E) * CELL, mnx: 0, mnz: 1, w: GATE, lo: -0.7, hi: 3.4 }; }
    // And at a pair of doors: g the gate in block bx, bz on storey s of level lv, z the place in the metro nearest to which its other side is meant
    pair(g, lv, bx, bz, s, z) {
      if (g.to) return this.portal(g, lv, bx, bz, s, z);
      const k = g.kind === 'free' ? 0.40 : 0, q = g.any ? M.service(g.any) : null, st = q ? q.st : M.ring().list[g.st], z0 = M.middle(st, z) - 1.5 * SIDE, far = q ? (q.end ? 1 : -1) : 1, a = { key: [lv, bx, bz, s, g.x.toFixed(1), g.z.toFixed(1)].join(), in: 2, door: true, any: !!q, g, st, lv, s, ms: q ? 0 : st.up, x: bx * SIDE + g.x + g.nx * k, z: bz * SIDE + g.z + g.nz * k, y: s * RISE + (g.y || 0), nx: g.nx, nz: g.nz, mx: M.MID + (q ? q.side * M.SERVE : 0), my: q ? 0 : st.up * RISE, mz: z0 + (q ? (q.end ? 48 * CELL - M.PIER : M.PIER) : 40 * CELL - HALF), mnx: 0, mnz: far, w: DOOR, lo: 0, hi: HIGH };
      a.turn = Math.atan2(a.nx, a.nz) - Math.atan2(a.mnx, a.mnz); BR.inLevel(lv, () => { a.lawn = BR.themeAt(bx, bz, s) === Z.MEADOW; a.town = a.lawn && BR.town(bx, bz, s); }); return a;
    }
    // The same for a way to the bus terminal (portals.js). There all of them are on the upper storey
    portal(g, lv, bx, bz, s, z) {
      const k = g.kind === 'free' ? 0.40 : 0, q = BR.portals.inner(g, z), a = { key: ['bus', lv, bx, bz, s, g.x.toFixed(1), g.z.toFixed(1)].join(), in: 3, door: true, any: !!g.any, g, lv, s, ms: q.s, x: bx * SIDE + g.x + g.nx * k, z: bz * SIDE + g.z + g.nz * k, y: s * RISE + (g.y || 0), nx: g.nx, nz: g.nz, mx: q.x, my: q.s * RISE, mz: q.z, mnx: -q.nx, mnz: -q.nz, w: DOOR, lo: 0, hi: HIGH };
      a.turn = Math.atan2(a.nx, a.nz) - Math.atan2(a.mnx, a.mnz); BR.inLevel(lv, () => { a.lawn = BR.themeAt(bx, bz, s) === Z.MEADOW; a.town = a.lawn && BR.town(bx, bz, s); }); return a;
    }
    // In the terminal: the gate one stands before, or the door one has just come out of
    gate(p) {
      const was = this.at; if (was && was.any && was.in === 3 && Math.hypot(was.mx - p.x, was.mz - p.z) < DROP && p.s === was.ms) return was; if (p.s !== 1) return null; let best = null, bd = 13; const sx = -Math.sin(p.yaw), sz = -Math.cos(p.yaw);
      for (let bz = Math.floor((p.z - 14) / SIDE); bz <= Math.floor((p.z + 14) / SIDE); bz++) for (const g of BR.blockAt(0, bz, 1).gates || []) { const dx = g.x - p.x, dz = bz * SIDE + g.z - p.z, o = -(dx * g.nx + dz * g.nz), d = Math.hypot(dx, dz); if (o < -0.6 || d > 14) continue; const mine = was && was.in === 3 && was.g.acc === g.acc, v = d - 2.5 * (dx * sx + dz * sz) / (d || 1) - (mine ? 3.5 : 0); if (v < bd) { bd = v; best = g; } }
      if (!best) return null; if (was && was.in === 3 && was.g.acc === best.acc) return was; const q = BR.terminal.ring().gates[best.acc], g = BR.portals.outer(q); return g ? this.portal(g, q.lv, q.bx, q.bz, q.s, p.z) : null;
    }
    entrance(st) { return BR.inLevel(0, () => { const D = BR.blockAt(st.bx, st.bz, st.s).meadow; return D && D.station; }); }
    find(p) {
      const lv = BR.getLevel(), was = this.at; this.next = null; if (lv === 3) return this.gate(p); if (lv < 2) {
        const bx = Math.floor(p.x / SIDE), bz = Math.floor(p.z / SIDE); if (!lv) {
          let best = null, bd = was ? FAR : NEAR, far = 150; for (const st of M.ring().list) { if (!st.E || st.s !== p.s || Math.abs(st.bx - bx) > 3 || Math.abs(st.bz - bz) > 3) continue; const q = this.entrance(st); if (!q) continue; const d = Math.hypot(st.bx * SIDE + q.x - p.x, st.bz * SIDE + q.z - p.z); if (d < far) { far = d; this.next = this.join(st, q, 0); } if (d < bd) { bd = d; best = [st, q]; } }
          if (best && !(was && was.door && bd > 25)) { const d = this.doors(p, lv, bx, bz, Math.min(BUILD, bd - 8)); return d || (was && !was.door && was.st === best[0] ? was : this.join(...best, M.middle(best[0], 0) - 1.5 * SIDE)); }
        }
        return this.doors(p, lv, bx, bz, BUILD);
      }
      { const d = this.doors(p, 2, 0, Math.floor(p.z / SIDE), BUILD); if (d) return d; }
      if (was && was.in === 2 && was.any && Math.hypot(was.mx - p.x, was.mz - p.z) < DROP && p.s === was.ms) return was;
      const P = M.place(Math.floor(p.z / SIDE)), st = P.st, zl = mod(p.z, SIDE) + P.j * SIDE; if (!st || p.s < st.C || zl < (was ? 20 : 27) * CELL) return null; if (was && was.in === 2 && was.st === st && !was.any) return was; if (st.E) { const q = this.entrance(st); return q ? this.join(st, q, p.z - zl) : null; }
      const lo = st.kind === 'bureau' ? 1 : 0, g = BR.inLevel(lo, () => (BR.blockAt(st.bx, st.bz, st.s).gates || []).find(e => e.st === st.i && !e.to)); return g ? this.pair(g, lo, st.bx, st.bz, st.s, p.z) : null;
    }
    // The nearest pair of doors that leads down
    doors(p, lv, bx, bz, bd) {
      const was = this.at; let best = null; for (let z = Math.floor((p.z - DROP) / SIDE); z <= Math.floor((p.z + DROP) / SIDE); z++) for (let x = Math.floor((p.x - DROP) / SIDE); x <= Math.floor((p.x + DROP) / SIDE); x++) for (const g of BR.blockAt(x, z, p.s).gates || []) {
        if (g.kind === 'street' || lv === 2 && !g.to) continue; const mine = was && was.g === g, d = Math.hypot(x * SIDE + g.x - p.x, z * SIDE + g.z - p.z) - (mine ? DROP - BUILD : 0); if (d < bd) { bd = d; best = mine ? was : [g, lv, x, z, p.s, 0]; } }
      return best && best.length ? this.pair(...best) : best;
    }
    // From one level to the other: a point [x, y, z] of the level in front (or of the other, with back)
    map(x, y, z, back) {
      const a = this.at, outside = (BR.getLevel() !== a.in) !== !!back; if (outside) { const dx = x - a.x, dz = z - a.z, u = dx * a.nz - dz * a.nx, o = dx * a.nx + dz * a.nz; return [a.mx + u * a.mnz + o * a.mnx, y - a.y + a.my, a.mz - u * a.mnx + o * a.mnz]; }
      const dx = x - a.mx, dz = z - a.mz, u = dx * a.mnz - dz * a.mnx, o = dx * a.mnx + dz * a.mnz; return [a.x + u * a.nz + o * a.nx, y - a.my + a.y, a.z - u * a.nx + o * a.nz];
    }
    // How far somebody in front stands before the line, towards the outside
    out(p) { const a = this.at; return this.deep ? (p.x - a.mx) * a.mnx + (p.z - a.mz) * a.mnz : (p.x - a.x) * a.nx + (p.z - a.z) * a.nz; }
    beside(p) { const a = this.at; return this.deep ? (p.x - a.mx) * a.mnz - (p.z - a.mz) * a.mnx : (p.x - a.x) * a.nz - (p.z - a.z) * a.nx; }
    // On which side of the join one is: down in the metro, in the terminal, or outside
    get deep() { return !!this.at && BR.getLevel() === this.at.in; }
    get storey() { return this.deep ? this.at.ms : this.at.s; }

    // ---- every frame -----------------------------------------------------------------------------
    // Builds the other level, after the one in front has got what it needs
    load(p, budget) {
      const W = this.world, V = this.view; if (this.t++ % 6 === 0) { const a = this.find(p), l = this.last; if (a !== this.at) { this.leaf(0); this.gap = 0; this.ready = false; V.annex = null; this.idle = 0; if (a && W.other && !(l && l.key === a.key && (W.other.level !== a.in || Math.abs(l.mz - a.mz) < 0.5))) W.close(); if (a) this.last = a; this.at = a; } }
      if (!this.at) { if (W.other && ++this.idle > 240) W.close(); return; } if (!V.spare && !W.other) { V.spare = new BR.Atlas(V.renderer, true); return; } if (V.spare && V.spare.more()) return;
      const a = this.at, to = this.deep ? a.lv : a.in, down = !this.deep; if (W.other && W.other.level !== to) W.close(); if (!W.other) W.open(to, down || a.door && !a.lawn ? 3 : 4); if (to > 1 && !this.todo[to]) this.todo[to] = to > 2 ? W.buses.shapes_() : ['steps,0', 'steps,1', 'stair', ...W.metro.shapes_()]; { const l = this.todo[to]; if (l && l.length) (to > 2 ? W.buses : W.metro).shape(l.shift()); }      // the trains too, one shape with every frame, so that they are there downstairs
      let X, Q, s; if (a.door) [X, Q, s] = down ? [a.mx - a.mnx * 1.5, a.mz - a.mnz * 1.5, a.ms] : [a.x + a.nx * 1.5, a.z + a.nz * 1.5, a.s]; else { const [x, , z] = this.map(p.x, p.y, p.z); X = down ? M.MID : x; Q = down ? Math.min(z, a.mz) : z; s = down ? Math.max(a.st.C, Math.min(a.st.up, a.st.up - Math.floor(Math.max(0, a.mz - Q - 5.4) / 10.8))) : a.s; } W.within(() => { W.update(X, Q, s, Math.min(budget, 3)); this.ready = !W.missing(X, Q, s, down && !a.door ? 1 : 2); });
    }
    // After the player has moved: is it time to change over?
    step(p, game, dt = 0.03) {
      const a = this.at; if (!a) return false; if (a.door) this.swing(p, dt); if (!this.ready || Math.abs(this.beside(p)) > a.w + 0.6) return false; const o = this.out(p), up = this.deep; if (a.door) { if (this.gap < 0.3 || Math.abs(o) > 1.3 || Math.abs(this.beside(p)) > a.w || p.s !== this.storey || (up ? o < 0.001 : o > -0.001) || Math.abs(p.y - (up ? a.my : a.y)) > 1.6) return false; } else if (up ? !(o > 0.12 && o < 4 && Math.abs(p.y - a.my) < 1.5) : !(o < -0.12 && o > -4 && Math.abs(p.y - a.y) < 1.8)) return false;
      const W = this.world, V = this.view, [x, y, z] = this.map(p.x, p.y, p.z), dy = y - p.y, turn = up ? a.turn : -a.turn, c = Math.cos(turn), s = Math.sin(turn), spin = (vx, vz) => [vx * c + vz * s, -vx * s + vz * c];
      W.change(); p.x = x; p.y = y; p.z = z; p.s = up ? a.s : a.ms; p.yaw += turn; V.yaw += turn; [p.vx, p.vz] = spin(p.vx, p.vz); if (p.vault) { [p.vault.dx, p.vault.dz] = spin(p.vault.dx, p.vault.dz); p.vault.top += dy; } p.fell += dy; if (p.prevY !== undefined) p.prevY += dy; p.settle(); p.ground(p.x, p.z, p.here); W.metro.safe = W.buses.safe = null; V.shine = 0; W.metro.advance(0, p); W.buses.advance(0, p); game.over(); return true;      // advance: the bend of the tunnel and the light of the trains must not lie over the other level, not even for one picture
    }
    aim(cam) { this.look(cam); this.still(this.deep); }
    // The second pair of eyes, and which pieces of the other level it can see at all through the opening
    look(cam) {
      const W = this.world, V = this.view, a = this.at, o = W.other; this.shut(cam); if (this.mask) this.mask.visible = false; if (!a || !this.ready || !o || !o.stage) { V.annex = null; return; } const up = this.deep, [x, y, z] = this.map(cam.position.x, cam.position.y, cam.position.z), e = V.eye, turn = up ? a.turn : -a.turn, away = this.out(cam.position), side = up ? -away : away;      // side: how far before the opening, on this side of it
      if (a.door ? side < -0.4 || side > (up ? 24 : 26) || !up && !this.gap : up ? away < -48 : away < -1 || away > 50) { V.annex = null; return; } e.position.set(x, y, z); e.rotation.set(cam.rotation.x, cam.rotation.y + turn, cam.rotation.z); e.projectionMatrix.copy(cam.projectionMatrix); e.projectionMatrixInverse.copy(cam.projectionMatrixInverse); e.near = cam.near; e.far = cam.far; e.fov = cam.fov; e.aspect = cam.aspect;
      // Four planes through the eye and the edges of the opening. Right before it everything counts
      const y0 = up ? a.y : a.my, corner = (u, h) => (up ? [a.x + u * a.nz, y0 + h, a.z - u * a.nx] : [a.mx + u * a.mnz, y0 + h, a.mz - u * a.mnx]), C = [[-a.w, a.lo], [a.w, a.lo], [a.w, a.hi], [-a.w, a.hi]].map(q => corner(...q)), P = []; if (Math.abs(away) > (a.door ? 0.5 : 1.2)) for (let i = 0; i < 4; i++) { const p = C[i], q = C[(i + 1) % 4], m = C[(i + 2) % 4], A = [p[0] - x, p[1] - y, p[2] - z], B = [q[0] - x, q[1] - y, q[2] - z], n = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]], l = Math.hypot(...n) || 1, side = (m[0] - x) * n[0] + (m[1] - y) * n[1] + (m[2] - z) * n[2] < 0 ? -1 / l : 1 / l; P.push(n.map(v => v * side)); }
      const closed = a.door && !this.gap, sees = (X, Y, Z, r) => P.every(n => (X - x) * n[0] + (Y - y) * n[1] + (Z - z) * n[2] > -r); for (const c of o.chunks.values()) for (const m of c.meshes) { const u = m.userData, b = m.geometry.boundingSphere, g = m.position; m.visible = !c.off && !u.gone && !(up && !a.door && c.s < a.s) && !u.pit && !(closed && !u.leaf) && (b ? sees(g.x + (u.toy ? 0 : b.center.x), g.y + (u.toy ? 0 : b.center.y), g.z + (u.toy ? 0 : b.center.z), b.radius + (u.toy ? b.center.length() : 0) + 0.3) : true); if (m.visible && !u.mark && !u.toy) m.geometry.setDrawRange(0, Math.hypot(b.center.x + g.x - x, b.center.z + g.z - z) - b.radius > 14 ? m.geometry.userData.main : Infinity); }
      const sky = up && !closed && (a.door ? a.lawn : true); V.annex = { atlas: o.atlas, edge: o.radius * CHUNK - 3, wide: sky ? a.s * RISE : -1e6, wideS: sky ? a.s : 0, home: sky && a.town ? 2 : 0, grass: sky ? a.s : -1, first: null, only: null };
      // On the stairs: from below the street is drawn first and the station over it, and nothing of the street on this side of the line. The house behind the entrance hung through the ceiling of the hall, foundations, table and all. From above only as much of the station as the opening shows
      if (!a.door) { if (up) { V.annex.first = [0, 0, 1, 1]; if (Math.abs(away) > 0.12) this.cut(e, up); } else V.annex.only = this.bounds(cam, up); return; }
      this.pane(up, side); V.annex.first = this.bounds(cam, up); V.annex.mask = this.mask; V.annex.masked = this.mask.visible; if (Math.abs(away) > 0.12) this.cut(e, up);
    }
    // Nothing between the second pair of eyes and the line may be seen: that is the back of the wall, and whatever room lies behind it there. So its picture begins at the line, however slanting that lies to it (Lengyel's way with the near plane)
    cut(e, up) {
      const a = this.at, n = this.n_ || (this.n_ = new THREE.Vector3()), c = this.c_ || (this.c_ = new THREE.Vector3()), m = this.m_ || (this.m_ = new THREE.Matrix3()); e.updateMatrixWorld(); if (up) { n.set(a.nx, 0, a.nz); c.set(a.x - a.nx * 0.004, e.position.y, a.z - a.nz * 0.004); } else { n.set(-a.mnx, 0, -a.mnz); c.set(a.mx + a.mnx * 0.004, e.position.y, a.mz + a.mnz * 0.004); }
      c.applyMatrix4(e.matrixWorldInverse); n.applyMatrix3(m.setFromMatrix4(e.matrixWorldInverse)); const d = -n.dot(c); if (d > -0.02) return; const E = e.projectionMatrix.elements, qx = (Math.sign(n.x) + E[8]) / E[0], qy = (Math.sign(n.y) + E[9]) / E[5], qw = (1 + E[10]) / E[14], k = 2 / (n.x * qx + n.y * qy - n.z + d * qw); E[2] = n.x * k; E[6] = n.y * k; E[10] = n.z * k + 1; E[14] = d * k;
    }
    // The opening as a pane, and behind it a box in the thickness of the wall: they only fill the depth, so that of this level nothing is seen through it
    pane(up, side) {
      const a = this.at; if (!this.mask) {
        const D = -0.30, w = DOOR, h = HIGH, l = 0.003, v = [], q = (...p) => v.push(...p[0], ...p[1], ...p[2], ...p[0], ...p[2], ...p[3]); q([-w, l, 0], [w, l, 0], [w, h, 0], [-w, h, 0]); q([-w, l, D], [w, l, D], [w, h, D], [-w, h, D]); for (const x of [-w, w]) q([x, l, 0], [x, l, D], [x, h, D], [x, h, 0]); for (const y of [l, h]) q([-w, y, 0], [w, y, 0], [w, y, D], [-w, y, D]);
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3)); this.mask = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'void main() { gl_FragColor = vec4(1.); }', colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -12 })); this.mask.renderOrder = -9; this.mask.frustumCulled = false; this.view.scene.add(this.mask);
      }
      const f = 0.0025;                                     // a little before the wall: lying in one plane with it, at one station in ten it lost to it by the last digit of a coordinate, and one saw tiles where the doors stood open
      this.mask.visible = true; if (up) { this.mask.position.set(a.mx - a.mnx * f, a.my, a.mz - a.mnz * f); this.mask.rotation.y = Math.atan2(-a.mnx, -a.mnz); } else { this.mask.position.set(a.x + a.nx * f, a.y, a.z + a.nz * f); this.mask.rotation.y = Math.atan2(a.nx, a.nz); } this.mask.scale.z = a.any && up ? 0.7 : 1; if (side < -0.4) this.mask.visible = false;
    }
    // Which part of the picture the opening takes up: [x0, y0, x1, y1] from 0 to 1. Nothing if it lies outside, all of it from close by
    bounds(cam, up) {
      const a = this.at, v = this.v_ || (this.v_ = new THREE.Vector3()), B = [1, 1, 0, 0]; if (Math.abs(this.out(cam.position)) < 0.7) return [0, 0, 1, 1]; cam.updateMatrixWorld(); for (const u of [-a.w, a.w]) for (const h of [a.lo, a.hi]) { if (up) v.set(a.mx + u * a.mnz, a.my + h, a.mz - u * a.mnx); else v.set(a.x + u * a.nz, a.y + h, a.z - u * a.nx); v.applyMatrix4(cam.matrixWorldInverse); if (v.z > -0.06) return [0, 0, 1, 1]; v.applyMatrix4(cam.projectionMatrix); const x = v.x * 0.5 + 0.5, y = v.y * 0.5 + 0.5; B[0] = Math.min(B[0], x); B[1] = Math.min(B[1], y); B[2] = Math.max(B[2], x); B[3] = Math.max(B[3], y); }
      // Going down, the ends of the escalators stand out of the opening towards whoever comes: rails, skirting and the plate one steps on. Cut off at its edges they looked sawn through. The box they fill counts too, as much of it as lies before the eyes
      if (!up && !a.door) {
        const V = []; for (const u of [-a.w, a.w]) for (const h of [a.lo - 0.05, 1.08]) for (const o of [0, HEADS]) V.push(new THREE.Vector3(a.x + u * a.nz + o * a.nx, a.y + h, a.z - u * a.nx + o * a.nz).applyMatrix4(cam.matrixWorldInverse));
        const put = q => { const p = q.clone().applyMatrix4(cam.projectionMatrix), x = p.x * 0.5 + 0.5, y = p.y * 0.5 + 0.5; B[0] = Math.min(B[0], x); B[1] = Math.min(B[1], y); B[2] = Math.max(B[2], x); B[3] = Math.max(B[3], y); }, NEAR = -0.06;
        for (let i = 0; i < 8; i++) { if (V[i].z < NEAR) put(V[i]); for (const b of [1, 2, 4]) if (!(i & b)) { const p = V[i], q = V[i | b]; if ((p.z < NEAR) !== (q.z < NEAR)) put(p.clone().lerp(q, (NEAR - p.z) / (q.z - p.z))); } }
      }
      return B.map((q, i) => clamp(q + (i < 2 ? -0.004 : 0.004), 0, 1));
    }

    // ---- the leaves ------------------------------------------------------------------------------
    // They open by themselves for whoever comes near, on either side, as soon as there is something to see behind them
    swing(p, dt) {
      const o = Math.abs(this.out(p)), u = Math.abs(this.beside(p)), v = Math.hypot(p.vx, p.vz), near = p.s === this.storey && o < 2.3 + v * 0.35 && u < 2.0 + o * 0.35, want = this.ready && (near || this.gap > 0.02 && p.s === this.storey && o < 3.6 && u < 3.2) ? 1 : 0, was = this.gap;
      this.gap = clamp(was + (want ? dt / 0.75 : -dt / 1.15), 0, 1); if (!was && this.gap || was === 1 && this.gap < 1) this.world.metro.cues.push({ kind: 'door', x: p.x, z: p.z }); if (this.gap || was) { const k = this.gap; this.leaf(k * k * (3 - 2 * k)); }
    }
    // Does the pair of doors at (x, z) open by itself? Then nobody needs to be asked for
    opens(x, z) { const a = this.at, up = this.deep; return !!a && a.door && this.ready && Math.hypot(x - (up ? a.mx : a.x), z - (up ? a.mz : a.z)) < 1.5; }
    // k: how far open. The leaves in the metro are never seen while the others are
    leaf(k) {
      const a = this.at, W = this.world; if (!a || !a.door) return; const up = this.deep, all = [W.chunks, W.other ? W.other.chunks : null]; if (up) all.reverse(); all.forEach((list, i) => { if (list) for (const c of list.values()) if (c.metro && c.metro.leaves) for (const q of c.metro.leaves) { if (i ? Math.hypot(q.x - a.mx, q.z - a.mz) > 1.5 || c.s !== a.ms : Math.hypot(q.x - a.x, q.z - a.z) > 1.5 || c.s !== a.s) continue; if (!i) q.m.rotation.y = q.turn + q.k * k * WIDE; } });
    }
    // In the metro they are only there as long as nothing can be seen through the opening
    still(up) { const a = this.at, W = this.world, list = up ? W.chunks : W.other && W.other.chunks, shown = up && !!this.view.annex; if (list) for (const c of list.values()) if (c.metro && c.metro.leaves) for (const q of c.metro.leaves) q.m.userData.gone = up ? shown && !!a && a.door && c.s === a.ms && Math.hypot(q.x - a.mx, q.z - a.mz) < 1.5 : !!a && a.door && c.s === a.ms && Math.hypot(q.x - a.mx, q.z - a.mz) < 1.5; }
    // Whoever walks through an open pair of doors walks through a wall: for a body in the opening it is not there, only its two sides are (BR.push)
    hatch(nx, nz, s, r) {
      const a = this.at; if (!a || !a.door || !this.ready || this.gap < 0.45 || Math.abs(r - R) > 1e-6 || BR.getLevel() !== this.world.level || s !== this.storey) return null; const up = this.deep, q = { x: nx, z: nz }, o = this.out(q), d = up ? -o : o, u = this.beside(q), lim = a.w - 0.06 - r; if (d > r + 0.02 || d < -1.2 || Math.abs(u) > a.w || Math.abs(u) > lim + 0.04 && d > 0.12) return null;
      const U = clamp(u, -lim, lim), O = (up ? -1 : 1) * Math.max(d, -0.32); return up ? [a.mx + U * a.mnz + O * a.mnx, a.mz - U * a.mnx + O * a.mnz] : [a.x + U * a.nz + O * a.nx, a.z - U * a.nx + O * a.nz];
    }

    // Until the other level is there, the opening is dark from the street and bright from below
    shut(cam) {
      if (!this.lids) this.lids = ['dark', 'bright'].map(k => { const m = new THREE.Mesh(BR.geometry(M.piece('lid,' + k)), this.view.surface); m.visible = false; this.view.scene.add(m); return m; }); const a = this.at, lv = BR.getLevel(), [dark, bright] = this.lids; dark.visible = bright.visible = false; const st = a && !a.door ? a.st : null, open = this.ready && !!this.world.other, n = this.next;
      if (lv === 2) { const P = M.place(Math.floor(cam.position.z / SIDE)), s = P.st; if (s && s.E && !(open && st === s)) { bright.visible = true; bright.position.set(M.MID, s.up * RISE, cam.position.z - mod(cam.position.z, SIDE) - P.j * SIDE + (40 + 3 * s.E) * CELL + 0.02); } } else if (n && !lv && !(open && n.st === st)) { dark.visible = true; dark.position.set(n.x, n.y, n.z); dark.rotation.y = n.turn; }
    }
    // Is a piece of the building in the way of the stairs? What lies under the street, where the tube goes down
    hides(c) { const a = this.at; if (!a || a.door || !this.ready || BR.getLevel() || c.s >= a.s) return false; const x = a.x - a.nx * 16, z = a.z - a.nz * 16; return Math.abs((c.cx + 0.5) * CHUNK - x) < CHUNK && Math.abs((c.cz + 0.5) * CHUNK - z) < CHUNK; }
    // The street outside, for the weather, as long as it can be seen from down here
    get outdoors() { const a = this.at; return a && a.town && this.ready && this.deep ? a : null; }
  };
}, false);
