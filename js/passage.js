/* The stairs between a street and the metro, without a cut. The two are levels of their own, each laid out as if there were
   nothing else; here they are joined at the top of the stairs of a station. Near such a place the other level is built as well
   (World.open), and drawn in the same picture through a second pair of eyes that stands there as the player stands here
   (View.annex). Whoever steps over the line changes over to it, and what was in front is now what one sees behind oneself.
   The line: in the street it lies FLAT metres behind the front of the station, in the metro where the last escalator ends. `out`
   is how far one is before it, towards the street; `u` how far beside the middle */
'use strict';
BR.module(function (BR) {
  const { CELL, CHUNK, RISE, SIDE, clamp, mod } = BR, M = BR.metro, NEAR = 58, FAR = 78, GATE = 2.75;      // from how far away the other level is built, and from where on it is let go of; half the width of the opening

  BR.Passage = class {
    constructor(world) { this.world = world; this.view = world.view; this.at = this.last = this.next = null; this.ready = false; this.t = 0; this.idle = 0; this.todo = null; this.lids = null; }
    clear() { this.at = this.last = this.next = null; this.t = 0; this.ready = false; this.view.annex = null; if (this.lids) for (const m of this.lids) m.visible = false; }

    // ---- where -----------------------------------------------------------------------------------
    // How the two levels lie to each other at station st: q its entrance in the street, z0 where the station begins in the metro
    join(st, q, z0) { return { st, x: st.bx * SIDE + q.x - q.nx * M.FLAT, z: st.bz * SIDE + q.z - q.nz * M.FLAT, y: st.s * RISE + M.FLOOR, nx: q.nx, nz: q.nz, turn: Math.atan2(q.nx, q.nz), my: st.up * RISE, mz: z0 + (40 + 3 * st.E) * CELL }; }
    entrance(st) { return BR.inLevel(0, () => { const D = BR.blockAt(st.bx, st.bz, st.s).meadow; return D && D.station; }); }
    find(p) {
      const lv = BR.getLevel(); this.next = null; if (lv === 0) {
        let best = null, bd = this.at ? FAR : NEAR, far = 150; const bx = Math.floor(p.x / SIDE), bz = Math.floor(p.z / SIDE); for (const st of M.ring().list) { if (!st.E || st.s !== p.s || Math.abs(st.bx - bx) > 3 || Math.abs(st.bz - bz) > 3) continue; const q = this.entrance(st); if (!q) continue; const d = Math.hypot(st.bx * SIDE + q.x - p.x, st.bz * SIDE + q.z - p.z); if (d < far) { far = d; this.next = this.join(st, q, 0); } if (d < bd) { bd = d; best = [st, q]; } }
        return best && (this.at && this.at.st === best[0] ? this.at : this.join(...best, M.middle(best[0], 0) - 1.5 * SIDE));
      }
      if (lv === 2) { const P = M.place(Math.floor(p.z / SIDE)), st = P.st, zl = mod(p.z, SIDE) + P.j * SIDE; if (!st || !st.E || p.s < st.C || zl < (this.at ? 20 : 27) * CELL) return null; const q = this.entrance(st); return q ? (this.at && this.at.st === st ? this.at : this.join(st, q, p.z - zl)) : null; }
      return null;
    }
    // From one level to the other: a point [x, y, z] of the level in front (or of the other, with back)
    map(x, y, z, back) {
      const a = this.at, street = (BR.getLevel() === 0) !== !!back; if (street) { const dx = x - a.x, dz = z - a.z; return [M.MID + dx * a.nz - dz * a.nx, y - a.y + a.my, a.mz + dx * a.nx + dz * a.nz]; }
      const u = x - M.MID, o = z - a.mz; return [a.x + u * a.nz + o * a.nx, y - a.my + a.y, a.z - u * a.nx + o * a.nz];
    }
    // How far somebody in front stands before the line, towards the street
    out(p) { const a = this.at; return BR.getLevel() ? p.z - a.mz : (p.x - a.x) * a.nx + (p.z - a.z) * a.nz; }
    beside(p) { const a = this.at; return BR.getLevel() ? p.x - M.MID : (p.x - a.x) * a.nz - (p.z - a.z) * a.nx; }

    // ---- every frame -----------------------------------------------------------------------------
    // Builds the other level, after the one in front has got what it needs
    load(p, budget) {
      const W = this.world, V = this.view; if (this.t++ % 6 === 0) { const a = this.find(p), l = this.last; if (a !== this.at) { this.ready = false; V.annex = null; this.idle = 0; if (a && W.other && !(l && l.st === a.st && (W.other.level === 0 || Math.abs(l.mz - a.mz) < 0.5))) W.close(); if (a) this.last = a; this.at = a; } }
      if (!this.at) { if (W.other && ++this.idle > 240) W.close(); return; } if (!V.spare && !W.other) { V.spare = new BR.Atlas(V.renderer, true); return; } if (V.spare && V.spare.more()) return;
      const lv = BR.getLevel(), to = lv ? 0 : 2; if (W.other && W.other.level !== to) W.close(); if (!W.other) W.open(to, to ? 3 : 4); if (to && !this.todo) this.todo = ['steps,0', 'steps,1', 'stair', ...W.metro.shapes_()]; if (this.todo && this.todo.length) W.metro.shape(this.todo.shift());      // the trains too, one shape with every frame, so that they are there downstairs
      const [x, , z] = this.map(p.x, p.y, p.z), a = this.at, X = to ? M.MID : x, Q = to ? Math.min(z, a.mz) : z, s = to ? Math.max(a.st.C, Math.min(a.st.up, a.st.up - Math.floor(Math.max(0, a.mz - Q - 5.4) / 10.8))) : a.st.s; W.within(() => { W.update(X, Q, s, Math.min(budget, 3)); this.ready = !W.missing(X, Q, s, to ? 1 : 2); });
    }
    // After the player has moved: is it time to change over?
    step(p, game) {
      const a = this.at; if (!a || !this.ready || Math.abs(this.beside(p)) > GATE + 0.6) return false; const o = this.out(p), lv = BR.getLevel(); if (lv ? !(o > 0.12 && o < 4 && Math.abs(p.y - a.my) < 1.5) : !(o < -0.12 && o > -4 && Math.abs(p.y - a.y) < 1.8)) return false;
      const W = this.world, V = this.view, [x, y, z] = this.map(p.x, p.y, p.z), dy = y - p.y, turn = lv ? a.turn : -a.turn, c = Math.cos(turn), s = Math.sin(turn), spin = (vx, vz) => [vx * c + vz * s, -vx * s + vz * c];
      W.change(); p.x = x; p.y = y; p.z = z; p.s = lv ? a.st.s : a.st.up; p.yaw += turn; V.yaw += turn; [p.vx, p.vz] = spin(p.vx, p.vz); if (p.vault) { [p.vault.dx, p.vault.dz] = spin(p.vault.dx, p.vault.dz); p.vault.top += dy; } p.fell += dy; if (p.prevY !== undefined) p.prevY += dy; p.settle(); p.ground(p.x, p.z, p.here); W.metro.safe = null; game.over(); return true;
    }
    // The second pair of eyes, and which pieces of the other level it can see at all through the opening
    aim(cam) {
      const W = this.world, V = this.view, a = this.at, o = W.other; this.shut(cam); if (!a || !this.ready || !o || !o.stage) { V.annex = null; return; } const lv = BR.getLevel(), [x, y, z] = this.map(cam.position.x, cam.position.y, cam.position.z), e = V.eye, turn = lv ? a.turn : -a.turn, away = this.out(cam.position);
      if (lv ? away < -48 : away < -1 || away > 50) { V.annex = null; return; } e.position.set(x, y, z); e.rotation.set(cam.rotation.x, cam.rotation.y + turn, cam.rotation.z); e.projectionMatrix.copy(cam.projectionMatrix); e.projectionMatrixInverse.copy(cam.projectionMatrixInverse); e.near = cam.near; e.far = cam.far; e.fov = cam.fov; e.aspect = cam.aspect;
      // Four planes through the eye and the edges of the opening. Right before it everything counts
      const y0 = lv ? a.y : a.my, corner = (u, h) => (lv ? [a.x + u * a.nz, y0 + h, a.z - u * a.nx] : [M.MID + u, y0 + h, a.mz]), C = [[-GATE, -0.7], [GATE, -0.7], [GATE, 3.4], [-GATE, 3.4]].map(q => corner(...q)), P = []; if (Math.abs(away) > 1.2) for (let i = 0; i < 4; i++) { const p = C[i], q = C[(i + 1) % 4], m = C[(i + 2) % 4], A = [p[0] - x, p[1] - y, p[2] - z], B = [q[0] - x, q[1] - y, q[2] - z], n = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]], l = Math.hypot(...n) || 1, side = (m[0] - x) * n[0] + (m[1] - y) * n[1] + (m[2] - z) * n[2] < 0 ? -1 / l : 1 / l; P.push(n.map(v => v * side)); }
      const sees = (X, Y, Z, r) => P.every(n => (X - x) * n[0] + (Y - y) * n[1] + (Z - z) * n[2] > -r); for (const c of o.chunks.values()) for (const m of c.meshes) { const u = m.userData, b = m.geometry.boundingSphere, g = m.position; m.visible = !c.off && !(lv && c.s < a.st.s) && !u.pit && (b ? sees(g.x + (u.toy ? 0 : b.center.x), g.y + (u.toy ? 0 : b.center.y), g.z + (u.toy ? 0 : b.center.z), b.radius + (u.toy ? b.center.length() : 0) + 0.3) : true); if (m.visible && !u.mark && !u.toy) m.geometry.setDrawRange(0, Math.hypot(b.center.x + g.x - x, b.center.z + g.z - z) - b.radius > 14 ? m.geometry.userData.main : Infinity); }
      V.annex = { atlas: o.atlas, edge: o.radius * CHUNK - 3, wide: lv ? a.st.s * RISE : -1e6, wideS: lv ? a.st.s : 0, home: lv ? 2 : 0, grass: lv ? a.st.s : -1 };
    }
    // Until the other level is there, the opening is dark from the street and bright from below
    shut(cam) {
      if (!this.lids) this.lids = ['dark', 'bright'].map(k => { const m = new THREE.Mesh(BR.geometry(M.piece('lid,' + k)), this.view.surface); m.visible = false; this.view.scene.add(m); return m; }); const a = this.at, lv = BR.getLevel(), [dark, bright] = this.lids; dark.visible = bright.visible = false; const st = a ? a.st : null, open = this.ready && !!this.world.other, n = this.next;
      if (lv === 2) { const P = M.place(Math.floor(cam.position.z / SIDE)), s = P.st; if (s && s.E && !(open && st === s)) { bright.visible = true; bright.position.set(M.MID, s.up * RISE, cam.position.z - mod(cam.position.z, SIDE) - P.j * SIDE + (40 + 3 * s.E) * CELL + 0.02); } } else if (n && !lv && !(open && n.st === st)) { dark.visible = true; dark.position.set(n.x, n.y, n.z); dark.rotation.y = n.turn; }
    }
    // Is a piece of the building in the way of the stairs? What lies under the street, where the tube goes down
    hides(c) { const a = this.at; if (!a || !this.ready || BR.getLevel() || c.s >= a.st.s) return false; const x = a.x - a.nx * 16, z = a.z - a.nz * 16; return Math.abs((c.cx + 0.5) * CHUNK - x) < CHUNK && Math.abs((c.cz + 0.5) * CHUNK - z) < CHUNK; }
    // The street outside, for the weather, as long as it can be seen from down here
    get outdoors() { const a = this.at; return a && this.ready && BR.getLevel() === 2 ? a : null; }
  };
}, false);
