/* The television sets in the houses while one walks there: which of them are on and what they show, the picture on the glass, the light it
   throws into the room (shaped in furniture.js), and the hand that turns the channel. A set stays the way it was left as long as the maze
   is the same. */
'use strict';
BR.module(function (BR) {
  const { T, RISE } = BR, home = BR.home, SNOW = 1, WALK = 2, CARD = 3;      // channels: snow, with a planet behind it now and then; somebody walking down a yellow corridor; a test card that will not stand still. 0: off
  const NEXT = { 0: SNOW, [SNOW]: WALK, [WALK]: CARD, [CARD]: 0 }, SAID = { [SNOW]: ['Snow.', 'Snow. Something is behind it.', 'Snow, on every number.'], [WALK]: ['Somebody is walking there. It looks like where you came from.', 'The same corridor. Whoever films it does not stop.'], [CARD]: ['The programme will be continued shortly.', 'A test card. It has been on for years.'], 0: ['Off. It still crackles a little.', 'Off.'] };

  BR.Tubes = class {
    constructor(world) { this.world = world; this.kept = new Map(); this.count = 0; }
    clear() { if (this.maze !== BR.getSeed()) { this.maze = BR.getSeed(); this.kept.clear(); } }

    // A chunk has come. t: where the first tube is, all of them about it, seen from before the set, what it shows, its light
    hang(c, list, X, Y, Z) {
      const V = this.world.view; c.tubes = list.map(t => {
        const id = [c.cx, c.cz, c.s, Math.round(t.x * 20), Math.round(t.y * 20), Math.round(t.z * 20)].join(), o = { id, x: X + t.x, y: Y + t.y, z: Z + t.z, s: c.s, nx: Math.sin(t.turn), nz: Math.cos(t.turn), turn: t.turn, list: t.list, seed: t.seed, dark: t.dark, room: t.room, ch: this.kept.has(id) ? this.kept.get(id) : t.ch, c, parts: [] };
        const add = (geo, mat, order, turn, reach) => { const m = new THREE.Mesh(geo, mat); m.renderOrder = order; m.position.set(o.x, o.y, o.z); m.rotation.y = turn; Object.assign(m.userData, { toy: true, own: true, reach, deep: t.deep }); V.stage.add(m); c.meshes.push(m); o.parts.push(m); return m; };
        o.glass = add(this.glow(o), V.surface, 0, t.turn, 60); o.pic = add(this.picture(o), V.marks, 1, t.turn, 60); if (t.glow) add(BR.geometry(t.glow), V.marks, 1, 0, 32); this.show(o); return o;
      });
    }
    // The glass, lit from behind, and over it the picture, which the card works out (tube in markFS)
    glow(o) { const g = new BR.Geo(300); g.zone = BR.Z.MEADOW; g.mat(T.PAINT, [1, 1, 1], 2.4, 3); for (const e of o.list) home.glass(g, [e.x, e.y, e.z], e.w * 0.995, e.h * 0.995, e.b, 0.0022); return BR.geometry(g.done()); }
    picture(o) { const g = new BR.Geo(300); g.zone = BR.Z.MEADOW; o.list.forEach((e, i) => { g.mat(0, [(o.seed + i * 0.137) % 1, (o.ch || 1) / 10, o.dark ? 1 : 0], 0, 11); home.glass(g, [e.x, e.y, e.z], e.w * 0.995, e.h * 0.995, e.b, 0.0040); }); return BR.geometry(g.done()); }
    show(o) { for (const m of o.parts) m.userData.gone = !o.ch; }

    // The set one stands before
    reach(p) {
      if (BR.getLevel()) return null; let best = null, bd = 1.35; for (const c of this.world.chunks.values()) if (c.tubes && !c.off && c.s === p.s) for (const o of c.tubes) { const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz), up = o.y - p.y; if (d >= bd || up < 0 || up > 1.9 || dx * o.nx + dz * o.nz > -0.1 || (d > 0.5 && (dx * -Math.sin(p.yaw) + dz * -Math.cos(p.yaw)) / d < 0.5)) continue; bd = d; best = o; }
      return best;
    }
    label(o) { return o.ch ? 'Change the channel' : 'Switch it on'; }
    turn(o) {
      o.ch = NEXT[o.ch]; this.kept.set(o.id, o.ch); if (o.ch) { o.pic.geometry.dispose(); o.pic.geometry = this.picture(o); } this.show(o); const l = SAID[o.ch], say = l[this.count++ % l.length]; this.world.metro.cues.push({ kind: 'dial', x: o.x, z: o.z, off: !o.ch }); return say;
    }
    // For the ears (audio.js): the set that is heard best, how far it is, and whether a wall or a floor lies between
    heard(p) {
      if (BR.getLevel()) return null; let best = null, bv = 0; for (const c of this.world.chunks.values()) if (c.tubes && !c.off && c.s === p.s) for (const o of c.tubes) { if (!o.ch) continue; const d = Math.hypot(o.x - p.x, o.z - p.z), up = o.y - p.y; if (d > 12) continue; const [a, b, e, f] = o.room, X = p.x - o.c.cx * BR.CHUNK, Z = p.z - o.c.cz * BR.CHUNK, here = X > a - 0.4 && X < b + 0.4 && Z > e - 0.4 && Z < f + 0.4 && up > -0.8 && up < 2.2, v = (here ? 1 : 0.22) / (1 + d * d * 0.16) * Math.min(1, (12 - d) / 3) * (o.list.length > 1 ? 1.5 : 1); if (v > bv) { bv = v; best = { x: o.x, z: o.z, d, v, here, ch: o.ch }; } }
      return best;
    }
  };
});
