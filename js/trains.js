/* The metro while one is in it: trains that go round the line, stop at every station and take along whoever is on board; the
   glass doors of the platforms, the steps of the escalators, turnstiles, lifts that never come, the screens; and the ways
   between the metro and the rest of the building. Where everything stands is decided in metro.js and platforms.js, what it
   looks like in carriage.js. BR.rides, while there is a metro, is asked by the player's legs what else is in their way */
'use strict';
BR.module(function (BR) {
  const { RISE, SIDE, CELL, CHUNK, FLOORS, Rng, hash, hash01, clamp, lerp, mod } = BR, M = BR.metro, { MID, TRACK, DOOR, CAR, EDGE, KIND, OPEN, IN, BODY, ROOF } = M;
  const FAST = 18.5, PULL = 1.05, BRAKE = 1.05, STAY = 13, SHUT = 1.5, SEEN = 118, AISLE = 0.93, NOSE = 0.62;      // metres a second, how hard they pull and brake, seconds at a platform, how long the doors take; how far off a train is drawn; half the way between the seats; what the driver's place takes of the first and last car
  const three = v => String(v).padStart(2, '0');

  // Things one can try, and what comes of it, a little different every time. o: how far before their middle the hand is
  const USES = {
    snacks: { ask: 'Buy something', o: 0.40, cues: ['coin', 'press'], said: ['It keeps the coin.', 'A spiral turns. Nothing falls.', 'Something falls. The tray is empty.', 'Exact change only. It does not say how much.', 'Sold out, says the display. The shelves are full.'] },
    vend: { ask: 'Try the machine', o: 0.32, cues: ['press'], said: ['Out of service.', 'It asks where you want to go. All the names on the list are this one.', 'Out of service since the opening.', 'One ticket, to the place where you are. Out of service.'] },
    kiosk: { ask: 'Ring the bell', o: 1.02, cues: ['bell'], said: ['Nobody comes.', 'The chair turns a little. Nobody comes.', 'Somebody will be with you in a moment. Nobody has said so.', 'Nobody comes. The coffee is still warm.'] },
    player: { ask: 'Leave a coin', o: 0.45, cues: ['coin', 'pluck'], said: ['A few notes come out of the amplifier. Nobody plays them.', 'The tune goes on where it had stopped.', 'It sounds like the song from the radio next door.', 'The same few notes, once more from the beginning.'] },
  };
  // The same in the bus terminal: a machine with drinks, a kiosk, the machines that fill up a card, the telephone
  const AWAITING = {
    vend: { ask: 'Buy a drink', o: 0.42, cues: ['coin', 'press'], said: ['It keeps the coin.', 'A can falls. It is empty, and has never been opened.', 'The water of yesterday is sold out. So is that of tomorrow.', 'It hums a little louder. Nothing falls.'] },
    snack: { ask: 'Ring the bell', o: 1.15, cues: ['bell'], said: ['Nobody comes. The coffee is still warm.', 'Nobody comes. Somebody has wiped the counter.', 'The radio behind the counter was on. Now it is not.', 'Nobody comes. Your order is number 88.'] },
    charge: { ask: 'Charge the card', o: 0.40, cues: ['press', 'slip'], said: ['You have no card. It has been charged.', 'Balance: 0,00. Valid for one journey, to here.', 'Please do not take the card away. You have no card.', 'Out of paper, says the slip it prints.'] },
    info: { ask: 'Ring the bell', o: 1.05, cues: ['bell'], said: ['Nobody comes. The screen says: ask again.', 'The chair is still warm.', 'A leaflet: how to leave the terminal. It is blank inside.', 'Somebody has written down your question already, and no answer.'] },
    atm: { ask: 'Take out some money', o: 0.40, cues: ['press', 'slip'], said: ['There is nothing in your account. It offers it to you anyway.', 'A slip: you have been here before, at this minute.', 'The bank is closed. This machine does not know.', 'It counts something for a long time, and then closes.'] },
    lockers: { ask: 'Try a locker', o: 0.35, cues: ['press'], said: ['It is locked. Something in it moves over a little.', 'The one that is open is yours. You have never had a teddy bear.', 'Your number is on none of them.', 'Somebody has paid for all of them, for ever.'] },
    cart: { ask: 'Take some popcorn', o: 0.55, cues: ['rustle'], said: ['It is warm. It tastes of nothing at all.', 'The paper bag says: thank you for waiting.', 'There is as much of it as before.'] },
    rocket: { ask: 'Insert a coin', o: 0.70, cues: ['coin', 'press'], said: ['It hums, and stays where it is.', 'For a moment the floor is a long way down.', 'You have arrived.', 'Out of order, says the light. It means you.'] },
    fountain: { ask: 'Drink', o: 0.30, cues: ['press'], said: ['A little water. It is warm.', 'It tastes of swimming pool.', 'Nothing. Then, when you let go, a little water.'] },
    gum: { ask: 'Insert a coin', o: 0.20, cues: ['coin', 'press'], said: ['A capsule. In it is a smaller capsule.', 'It is the blue one. You have three of them by now.', 'A ring of plastic, like that of Saturn.'] },
    // and in the shops
    keys: { ask: 'Ask for a key', o: 0, cues: ['press'], said: ['The machine turns for a moment by itself. The key is still warm.', 'It fits. You do not know what.', 'Every hook has a number. Yours is the empty one.', 'This key opens a yellow door. There is no lock in it.'] },
    two: { ask: 'Buy something', o: 0, cues: ['coin', 'press'], said: ['Everything is two. You have one.', 'You have bought a ball. It was yours already.', 'One of them costs nothing. It is not for sale.', 'The drawer opens. There is a button in it.'] },
    glasses: { ask: 'Try on a pair', o: 0, cues: ['press'], said: ['Everything is a little sharper. There is still nobody.', 'With these the lamps hum less.', 'Somebody has engraved your name in them.', 'Now the letters on the wall say something else. Then they do not.'] },
    mend: { ask: 'Ask about the repair', o: 0, cues: ['bell'], said: ['It will be ready on Sunday.', 'It works now. It did not when you had it.', 'The clock has been mended. It is the time that is wrong.', 'They found nothing wrong with it. They kept it.'] },
    lottery: { ask: 'Check a ticket', o: 0, cues: ['press', 'slip'], said: ['07 07 07 07 07 07. It has been paid out already.', 'You have won a second ticket.', 'This draw was yesterday. So is the next one.', 'One number right. All the numbers are the same.'] },
    pills: { ask: 'Ring the bell', o: 0, cues: ['bell'], said: ['Nobody comes. You feel a little better.', 'To be taken three times, all at once.', 'The box is empty. So are the side effects.', 'The scales say you have been here longer than you think.'] },
    flowers: { ask: 'Smell a flower', o: 0, cues: ['rustle'], said: ['Paper.', 'Paper, and a little dust.', 'For a moment, a garden. Then paper.', 'It has written on it, very small: turn back.'] },
    papers: { ask: 'Read the paper', o: 0, cues: ['rustle'], said: ['The front page is about this terminal. Nothing has happened in it.', 'The crossword has been filled in. Every word is the same.', 'The weather: ceiling, with lamps.', 'The date is tomorrow’s. The news is old.'] },
    barber: { ask: 'Look in the mirror', o: 0, cues: ['press'], said: ['The bulbs are warm. The chair behind you has turned a little.', 'It shows the shop, and not you.', 'You could do with a haircut. You had one yesterday, it says.', 'Somebody has written on the glass from the other side.'] },
    arcade: { ask: 'Insert a coin', o: 0, cues: ['coin', 'press'], said: ['You are a small square in a yellow corridor. Game over.', 'High score: you. Then you, then you.', 'The machine plays against itself and lets you watch.', 'Level 0. There is no level 1.'] },
    phone: { ask: 'Pick up the phone', o: 0.35, cues: ['hook'], said: ['There is no dialling tone.', 'A voice reads out departures. None of them is today.', 'The line is engaged. It is this telephone.'] },
  };
  BR.Trains = class {
    constructor(world) { this.world = world; this.trains = []; this.R = null; this.t = 0; this.cues = []; this.near = null; this.leaving = null; this.calls = new Map(); this.sway = 0; this.aboard = null; this.passed = -1; this.next = 0; this.words = new Map(); this.shapes = new Map(); this.papers = new BR.Papers(this); this.used = {}; }
    get game() { return this.world.tickets.game; }
    clear() { this.rest(); for (const g of this.words.values()) g.dispose(); this.words.clear(); if (this.named !== BR.getSeed()) { this.named = BR.getSeed(); for (const [k, q] of this.shapes) if (/^in(k)?,/.test(k)) { q.all.dispose(); q.few.dispose(); this.shapes.delete(k); } } }      // the cars carry a plan of the line, and every maze has its own
    rest() { for (const t of this.trains) for (const u of t.units || []) for (const p of u.parts) p.m.removeFromParent(); for (const t of this.trains) for (const o of t.lost || []) if (o.m) { o.m.removeFromParent(); if (o.blot) o.blot.removeFromParent(); } this.papers.rest(); this.trains = []; this.R = null; this.aboard = null; BR.rides = null; this.near = null; this.sway = 0; this.safe = null; }

    // ---- shapes, made once ---------------------------------------------------------------------
    // All of it, and what is left of it from further away
    shape(k) { let q = this.shapes.get(k); if (q) return q; const all = BR.geometry(M.piece(k)), few = new THREE.BufferGeometry(); for (const n in all.attributes) few.setAttribute(n, all.attributes[n]); few.setIndex(all.index); all.boundingSphere.radius += 5; few.boundingSphere = all.boundingSphere; few.setDrawRange(0, all.userData.main); q = { all, few }; if (k.startsWith('in,')) { q.few = BR.geometry(M.piece('infar,' + k.slice(3))); q.few.boundingSphere.radius += 5; } this.shapes.set(k, q); return q; }
    shapes_() { const o = []; for (const k in KIND) { for (const w of ['out', 'in', 'ink', 'panes', 'front', 'white', 'red', 'cab', 'film']) o.push(`${w},${k}`); for (const a of [-1, 1]) for (const b of [-1, 1]) o.push(`leaves,${k},${a},${b}`); if (!KIND[k].long) o.push('between,' + k); } return o; }
    prepare() { for (const k of [...this.shapes_(), 'steps,0', 'steps,1', 'stair', 'arm']) this.shape(k); }

    // ---- what comes with a piece of the station ------------------------------------------------
    arrive(c, list, X, Y, Q) {
      const W = this.world, S = W.view.stage, add = (geo, mat, order, reach) => { const m = new THREE.Mesh(geo, mat); m.renderOrder = order; m.userData.toy = true; m.userData.reach = reach; S.add(m); c.meshes.push(m); return m; }, surface = W.view.surface, glass = W.view.glass; if (!list.length) return; const r = c.metro = { steps: [], doors: [], arms: [], lifts: [], boards: [], leaves: [], signals: [], drops: [], phones: [] };
      for (const t of list) {
        const x = X + t.x, z = Q + t.z;
        if (t.kind === 'steps') { const m = add(this.shape('steps,' + (t.foot ? 1 : 0) + (t.n ? ',' + t.n : '')).all, surface, 0, 95), a = t.turn || 0; m.position.set(x, Y + t.y, z); m.rotation.y = a; r.steps.push({ m, x, y: Y + t.y, z, run: t.run, dx: Math.sin(a), dz: Math.cos(a) }); }
        else if (t.kind === 'stair') { const m = add(this.shape('stair' + (t.n ? ',0,' + t.n : '')).all, surface, 0, 95); m.position.set(x, Y + t.y, z); m.rotation.y = t.turn || 0; }
        else if (t.kind === 'psd') for (const e of [-1, 1]) { const m = add(this.row(e, t.sg, t.from, t.to, false), surface, 0, 110), g = add(this.row(e, t.sg, t.from, t.to, true), glass, 2, 80); for (const o of [m, g]) { o.position.set(x, Y, z); r.doors.push({ m: o, z, e, sg: t.sg }); } }
        else if (t.kind === 'drop') { const m = add(this.shape('drop').all, surface, 0, 26); m.position.set(x, Y + t.top, z); r.drops.push({ m, x, z, y: Y, top: t.top, low: t.low, at: t.at, was: 9 }); }
        else if (t.kind === 'phone') r.phones.push({ x, z, s: c.s, id: t.id });
        else if (t.kind === 'signal') { const m = add(this.shape('signal,' + (t.red ? 'red' : 'green')).all, surface, 0, 110); m.position.set(x, Y + t.y, z); m.rotation.y = t.turn; m.userData.gone = t.red; r.signals.push({ m, z, d: t.d, red: t.red }); }
        else if (t.kind === 'leaf') { const m = add(this.shape(`leaf,${t.k},${t.service ? 1 : 0}`).all, surface, 0, 60); m.position.set(x, Y + t.y, z); m.rotation.y = t.turn; m.userData.leaf = true; r.leaves.push({ m, k: t.k, turn: t.turn, x, z }); }
        else if (t.kind === 'arm') { const m = add(this.shape('arm').all, surface, 0, 45); m.rotation.order = 'ZYX'; m.position.set(x, Y + 0.86, z); r.arms.push({ m, x, z, a: 0, v: 0 }); }
        else if (t.kind === 'lift') { const m = add(this.say([]), W.view.marks, 1, 30); m.position.set(x + t.nx * 0.053, Y + 2.375, z + t.nz * 0.053); m.rotation.y = Math.atan2(t.nx, t.nz); const lit = add(this.say([]), W.view.marks, 1, 30); lit.position.set(x + t.nz * 0.90 + t.nx * 0.0325, Y + 1.15, z - t.nx * 0.90 + t.nz * 0.0325); lit.rotation.y = m.rotation.y; r.lifts.push({ m, lit, x, z, nx: t.nx, nz: t.nz, s: c.s, no: t.no, top: t.top, id: Math.round(x) + ',' + Math.round(z) + ',' + c.s, text: null }); }
        else if (t.kind === 'nextup') { const m = add(this.say([]), W.view.marks, 1, 42); m.position.set(x, Y + t.y, z); m.rotation.y = t.turn; r.boards.push({ m, st: t.st, d: t.d, text: null }); }
      }
    }
    // The leaves of all glass doors along a piece of platform that slide the same way
    row(e, side, from, to, glass) {
      const k = ['row', e, side, from, to, glass ? 1 : 0].join(); let q = this.shapes.get(k); if (q) return q.all; const one = M.piece(glass ? `screenpane,${e}` : `screen,${e},${side}`), n = to - from + 1, V = one.p.length / 3, o = { p: new Float32Array(V * 3 * n), n: new Int8Array(V * 4 * n), t: new Float32Array(V * 2 * n), a: new Uint8Array(V * 4 * n), s: new Float32Array(V * 2 * n), c: new Uint8Array(V * 4 * n), i: new Uint32Array(one.i.length * n), main: 0, ball: [0, 1.1, (from + to) / 2 * DOOR, n * DOOR / 2 + 1.5] };
      for (let i = 0; i < n; i++) { o.p.set(one.p, i * V * 3); for (let v = 0; v < V; v++) o.p[(i * V + v) * 3 + 2] += (from + i) * DOOR; o.n.set(one.n, i * V * 4); o.t.set(one.t, i * V * 2); o.a.set(one.a, i * V * 4); o.s.set(one.s, i * V * 2); o.c.set(one.c, i * V * 4); for (let j = 0; j < one.i.length; j++) o.i[i * one.i.length + j] = one.i[j] + i * V; } o.main = o.i.length; q = { all: BR.geometry(o) }; this.shapes.set(k, q); return q.all;
    }
    say(rows) { const k = JSON.stringify(rows); let g = this.words.get(k); if (!g) { if (this.words.size > 900) for (const [n, o] of this.words) if (!o.used) { o.dispose(); this.words.delete(n); } g = BR.geometry(M.text(rows)); this.words.set(k, g); } return g; }

    // ---- the line ------------------------------------------------------------------------------
    begin(p) {
      this.R = M.ring(); const L = this.R.length, n = Math.max(3, Math.round(L / 430)), order = ['long', 'blue', 'long', 'green'], here = M.place(Math.floor(p.z / SIDE)), st = here.st || here.to, c = M.middle(st, p.z); this.trains = []; this.passed = -1;
      // One is just coming in when somebody arrives, one towards the other side a little later
      for (const d of [1, -1]) for (let i = 0; i < n; i++) { const kind = order[(i + (d > 0 ? 0 : 1) + (this.R.seed & 1)) % 4], K = KIND[kind], t = { d, kind, K, x: MID - d * TRACK, len: K.cars * CAR, z: mod(c - d * ((d > 0 ? 235 : 520) + i * L / n), L), v: FAST, state: 'run', t: 0, open: 0, to: 0, sides: [0, 0], ends: [], units: null, honk: 0, no: 101 + i * 7 + (d > 0 ? 0 : 3) }; t.to = this.ahead(t); this.trains.push(t); }
      { const r = new Rng(hash(5, 17, this.R.seed)), free = this.trains.slice(), take = () => free.splice(r.int(free.length), 1)[0]; for (const what of ['ball', 'can', 'umbrella', 'paper', 'can', 'paper']) { const t = free.length ? take() : r.pick(this.trains), k = r.chance(0.5) ? 1 : -1, z = (r.int(t.K.cars) - (t.K.cars - 1) / 2) * CAR; (t.lost || (t.lost = [])).push(what === 'paper' ? { what, x: k * 1.06, y: 0.446, z: z + 1.45 + r.f() * 1.6, turn: r.f() * 6 } : what === 'umbrella' ? { what, x: k * 0.775, y: 0.004, z: z + 3.40, turn: k > 0 ? 0 : Math.PI } : { what, x: r.range(-0.5, 0.5), z: z + r.range(-4, 4), r: what === 'ball' ? 0.17 : 0.0335, y: 0, v: 0, vx: 0, roll: 0 }); } }      // forgotten things: one ball in the whole ring
      BR.rides = this;
    }
    // What can roll does so while the train pulls or brakes, and when somebody walks into it
    tumble(t, dt, p, inside) {
      for (const o of t.lost) {
        if (!o.r) continue; const pull = -t.d * (t.acc || 0) * (o.what === 'ball' ? 0.62 : 0.55), drag = o.what === 'ball' ? 0.16 : 0.24, z = t.shown + o.z; if (Math.abs(o.v) < 0.02 && Math.abs(pull) < drag) o.v = 0; else { o.v += pull * dt; const s = Math.sign(o.v), n = Math.abs(o.v) - drag * dt; o.v = n > 0 ? s * n : 0; } o.vx *= Math.exp(-dt * 1.8);
        if (inside) { const dx = t.x + o.x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), near = o.r + 0.26; if (d < near && d > 1e-3) { const w = Math.hypot(p.vx, p.vz) * 1.05 + 0.25; o.v = dz / d * w; o.vx = dx / d * w * 0.7; o.z += dz / d * (near - d); if (!o.hit || this.t - o.hit > 0.4) this.cues.push({ kind: 'nudge', x: t.x + o.x, z, soft: o.what === 'ball' }); o.hit = this.t; } }
        o.z += o.v * dt; o.x += o.vx * dt; const X = 0.82 - o.r; if (Math.abs(o.x) > X) { o.x = Math.sign(o.x) * X; o.vx *= -0.4; } const end = t.K.long ? t.len / 2 - 0.9 : CAR / 2 - 0.36, c = t.K.long ? 0 : Math.round(o.z / CAR) * CAR, e = o.z - c; if (Math.abs(e) > end - o.r) { o.z = c + Math.sign(e) * (end - o.r); if (Math.abs(o.v) > 0.35 && inside) this.cues.push({ kind: 'nudge', x: t.x + o.x, z: t.shown + o.z, soft: o.what === 'ball' }); o.v *= -0.35; } o.roll += o.v * dt / o.r;
      }
    }
    centre(i) { return (this.R.list[i].at + 1.5) * SIDE; }
    ahead(t) { let best = 0, bd = 1e9; this.R.list.forEach((q, i) => { const d = mod(t.d * (this.centre(i) - t.z), this.R.length); if (d > 1 && d < bd) { bd = d; best = i; } }); return best; }
    // Where a train is, seen from somebody at z: the line repeats itself
    image(t, z) { return t.z + Math.round((z - t.z) / this.R.length) * this.R.length; }

    // Before anybody moves: the trains go on, and take along who is in them
    advance(dt, p) {
      if (BR.getLevel() !== 2) { if (this.R) this.rest(); this.world.view.U.uBend.value.set(0, 0, 1, 0); this.world.view.U.uRide.value.w = this.world.view.U.uLead.value.z = 0; this.stand(dt, p); this.fade(dt); return; } if (!this.R || this.R.seed !== BR.getSeed()) this.begin(p); dt = Math.min(dt, 0.1); this.t += dt;
      { const lost = p.room().rock || p.y < -2.5; if (!lost && p.onGround) this.safe = [p.x, p.y, p.z, p.s]; else if (lost && this.safe && Math.hypot(this.safe[0] - p.x, this.safe[2] - p.z) < 60) { [p.x, p.y, p.z, p.s] = this.safe; p.vx = p.vy = p.vz = 0; p.vault = null; } }      // whoever has squeezed into the earth between two walls, as a wild jump from a gallery now and then does, stands where they stood before
      const L = this.R.length, power = this.game && this.game.power < 0.3; let on = null;
      for (const t of this.trains) {
        const zi = this.image(t, p.z), inside = p.s === 0 && Math.abs(p.x - t.x) < BODY && Math.abs(p.z - zi) < t.len / 2 && p.y > -0.4 && p.y < 2.4, above = p.s === 0 && Math.abs(p.x - t.x) < BODY && Math.abs(p.z - zi) < t.len / 2 && p.y >= 2.4; if (inside) on = t; t.shown = zi;
        if (t.state === 'stay') {
          t.t += dt; const lz = p.z - zi, dc = this.doorAt(lz), hold = p.s === 0 && Math.abs(lz) < t.len / 2 && Math.abs(lz - dc) < OPEN + 0.15 && Math.abs(p.x - t.x) > IN - 0.24 && Math.abs(p.x - t.x) < BODY + 0.30 && t.open > 0.05;      // hold: somebody stands right in the doorway
          if (hold && t.t > STAY - 0.5) { if (t.t > STAY && t.open < 0.95) this.cue('reopen', t); t.t = STAY - 1.2; }
          if (above && t.t > STAY - 1) t.t = STAY - 1; const want = t.t > 0.8 && t.t < STAY ? 1 : 0; if (want && !t.opened) { t.opened = true; this.cue('open', t); } if (!want && t.opened && t.t >= STAY) { t.opened = false; this.cue('close', t); }
          t.open = clamp(t.open + (want ? dt : -dt) / SHUT, 0, 1); if (t.t > STAY + SHUT + 1.3 && t.open === 0 && !power && this.room(t) > 30) { t.state = 'run'; t.to = mod(t.to + t.d, this.R.list.length); this.cue('leave', t); }
          t.v = 0;
        } else {
          const D = mod(t.d * (this.centre(t.to) - t.z), L), go = D > L - 2 ? 0 : D; let top = Math.min(FAST, Math.sqrt(2 * BRAKE * go) + 0.02, Math.sqrt(2 * BRAKE * Math.max(0, this.room(t)))), pull = PULL; const w = this.blocked(t, p, zi); if (w < 1e8) { const b = Math.sqrt(2 * 2.2 * Math.max(0, w)); if (b < top) { top = b; if (t.v > 2 && this.t - t.honk > 14) { t.honk = this.t; this.cue('horn', t); } } } if (power) top = Math.min(top, 1.5);
          const was = t.v; t.v = t.v > top ? Math.max(top, t.v - 2.4 * dt) : Math.min(top, t.v + pull * dt); let s = t.v * dt; if (go < 0.06 && t.v < 0.5) { s = go; t.v = 0; t.state = 'stay'; t.t = 0; const q = this.R.list[t.to]; t.sides = q.style === 1 ? [1, 1] : t.d > 0 ? [0, 1] : [1, 0]; } else s = Math.min(s, go || s);      // the platform lies towards the middle of the station; in the blue ones there is one on either side
          if (inside && !this.world.calm) { if (go < 170 && go > 60 && t.told !== t.to) { t.told = t.to; this.cues.push({ kind: 'tell', x: t.x, z: p.z + 3 }); } }
          t.acc = (t.v - was) / Math.max(dt, 1e-3); t.z = mod(t.z + t.d * s, L); t.shown = zi + t.d * s; if (inside) p.z += t.d * s; else if (above) p.z += t.d * s;
        }
        if (t.lost && t.units) this.tumble(t, dt, p, inside);
        // the doors between the short cars open for whoever comes near
        if (!t.K.long) for (let j = 1; j < t.K.cars; j++) { const z = t.shown + (j - t.K.cars / 2) * CAR, want = inside && Math.abs(p.z - z) < 1.75 ? 1 : 0, o = t.ends[j] || 0, n = clamp(o + (want ? dt : -dt) / 0.45, 0, 1); if (want && o === 0) this.cues.push({ kind: 'slide', x: t.x, z, d: 0 }); t.ends[j] = n; }
      }
      if (on !== this.aboard) this.aboard = on; const a = on && !this.world.calm ? Math.min(1, on.v / FAST) : 0; this.sway = a * (Math.sin(this.t * 2.1) * 0.0042 + Math.sin(this.t * 5.3 + 1) * 0.0022 + Math.sin(this.t * 13.7) * 0.0010 * a); this.lift = a * Math.sin(this.t * 11.3) * 0.004;
      this.curve(p, on); if (this.fade(dt)) return; this.show(p); this.stand(dt, p); this.exits(p);
    }
    // The curve of the tunnel nearest to the player: always the same way round, so that the line comes back to its beginning. It is only seen (surfVS); everything goes on in a straight line
    curve(p, on) {
      const P = M.place(Math.floor(p.z / SIDE)), L = this.R, back = P.st && mod(p.z, SIDE) + P.j * SIDE < 1.5 * SIDE, st = P.st ? (back ? L.list[mod(P.st.i - 1, L.list.length)] : P.st) : P.from, nx = L.list[(st.i + 1) % L.list.length], n = mod(nx.at - st.at, L.blocks) - 3, z0 = p.z - (P.st ? mod(p.z, SIDE) + P.j * SIDE : mod(p.z, SIDE) + P.k * SIDE), a = P.st ? (back ? z0 - n * SIDE : z0 + 3 * SIDE) : z0, A = a + 16, B = a + n * SIDE - 16, r = Math.min(46, (B - A) / 3), k = 1 / 140 / r, c = (s, e) => { const f = v => (v > 0 ? (e ? v * v / 2 : v * v * v / 6) : 0); return k * (f(s - A) - f(s - A - r) - f(s - B + r) + f(s - B)); }, U = this.world.view.U; U.uBend.value.set(A - p.z, B - p.z, r, k); U.uBow.value.set(c(p.z, false), c(p.z, true), p.z);
      const at = p.z - A < 0 || p.z > B ? 0 : Math.min(1, (p.z - A) / r, (B - p.z) / r); this.lean = (this.lean || 0) + ((on ? at * on.v * on.v / 18.5 / 18.5 * 0.012 : 0) - (this.lean || 0)) * 0.05;
    }
    fade(dt) { const q = this.leaving; if (!q) return false; q.t -= dt; if (q.t > 0) return false; this.leaving = null; if (this.game) this.game.sink = false; q.go(); return true; }
    cue(kind, t) { this.cues.push({ kind, x: t.x, z: t.shown === undefined ? t.z : t.shown, t }); }
    // Free line before a train, up to the end of the one in front
    room(t) { let r = 1e9; for (const o of this.trains) if (o !== t && o.d === t.d) r = Math.min(r, mod(t.d * (o.z - t.z), this.R.length) - (o.len + t.len) / 2 - 14); return r; }
    // Somebody on the track in front of it: how many metres are left
    blocked(t, p, zi) { if (p.s !== 0 || p.y > -0.3 || Math.abs(p.x - t.x) > 1.9) return 1e9; const d = t.d * (p.z - zi) - t.len / 2; return d > -1 && d < 220 ? d - 3.2 : 1e9; }
    doorAt(lz) { return Math.round(lz / DOOR) * DOOR; }      // all trains have an odd number of cars and three doors to a car: one of them is right in the middle
    // How far the glass doors on one side of station st stand open. k: 0 towards +z, 1 towards -z
    screens(i, k) { let o = 0; for (const t of this.trains) if (t.state === 'stay' && t.to === i && (t.d > 0 ? 0 : 1) === k) o = Math.max(o, t.open); return o; }

    // ---- what the player's legs ask ------------------------------------------------------------
    push(nx, nz, s, r, y0, y1) {
      if (!this.R || s !== 0) return [nx, nz];
      for (const t of this.trains) {
        const zi = t.shown === undefined ? t.z : t.shown; let x = nx - t.x, z = nz - zi; const H = t.len / 2 + M.snout(t.K); if (Math.abs(z) > H + r || Math.abs(x) > BODY + r || y0 > 2.4) continue; const dc = clamp(this.doorAt(z), -t.len / 2 + DOOR / 2, t.len / 2 - DOOR / 2), cab = t.len / 2 - NOSE - (CAR / 2 - M.ends(t.K)) - r, side = x > 0 ? 1 : 0, gap = t.state === 'stay' && t.open > 0.6 && t.sides[side] && Math.abs(z - dc) < OPEN - 0.05 && y0 > -0.5, w = OPEN - r;
        if (Math.abs(x) < IN - 0.02 && y0 > -0.6 && Math.abs(z) < (cab + H + r) / 2) {        // in it; who comes nearer to the tip than to the driver's wall comes from outside, jumping or climbing up from the track
          if (gap && Math.abs(x) > IN - r) { z = dc + clamp(z - dc, -w, w); } else {
            const lim = IN - r, dz = Math.abs(z - dc), by = 0.88 - r; if (Math.abs(x) > lim) x = Math.sign(x) * lim; const px = Math.abs(x) - (AISLE - r), pz = dz - by; if (px > 0 && pz > 0) { if (pz < px) z = dc + Math.sign(z - dc) * by; else x = Math.sign(x) * (AISLE - r); }
            if (!t.K.long) { const j = Math.round(z / CAR + t.K.cars / 2), q = (j - t.K.cars / 2) * CAR, e = z - q; if (j > 0 && j < t.K.cars && Math.abs(e) < 0.30 + r) { const shut = (t.ends[j] || 0) < 0.6, px = Math.abs(x) - (0.42 - r), pz = 0.30 + r - Math.abs(e); if (shut || (px > 0 && pz < px)) z = q + (e < 0 ? -1 : 1) * (0.30 + r); else if (px > 0) x = Math.sign(x) * (0.42 - r); } }
          }
          z = clamp(z, -cab, cab);      // the wall before the driver's place: a short car ends a little earlier than its length says
        } else if (gap) z = dc + clamp(z - dc, -w, w); else { const px = BODY + r - Math.abs(x), pz = H + r - Math.abs(z); if (px < pz) x = (x < 0 ? -1 : 1) * (BODY + r); else z = (z < 0 ? -1 : 1) * (H + r); }
        nx = t.x + x; nz = zi + z;
      }
      // the glass doors of a yellow station, while they are shut
      const P = M.place(Math.floor(nz / SIDE)), st = P.st; if (st && st.style === 0 && y0 < M.HEAD) { const u = nx - MID, k = u > 0 ? 1 : 0, e = Math.abs(u) - EDGE - 0.02; if (Math.abs(e) < 0.05 + r) { const c = M.middle(st, nz), dc = this.doorAt(nz - c); if (Math.abs(nz - c - dc) < 0.70 && this.screens(st.i, k) < 0.6) nx = MID + (u > 0 ? 1 : -1) * (EDGE + 0.02 + (e < 0 ? -1 : 1) * (0.05 + r)); } }
      return [nx, nz];
    }
    ground(x, z, y, out) {
      for (const t of this.trains) { if (Math.abs(x - t.x) > BODY) continue; const zi = t.shown === undefined ? t.z : t.shown; if (Math.abs(z - zi) > t.len / 2) continue; if (y > 2.0) { if (2.56 <= y + 0.55 && 2.56 > out.y) { out.y = 2.56; out.w = null; out.edge = false; out.on = 'sheet'; } } else if (y > -0.55) { if (0 > out.y) { out.y = 0; out.w = null; out.edge = false; out.fly = false; } out.on = 'floor'; out.head = Math.min(out.head, ROOF); } }
    }

    // ---- the picture ---------------------------------------------------------------------------
    build(t) {
      const W = this.world, S = W.view.stage, K = t.K; t.units = Array.from({ length: K.cars }, (_, i) => {
        const parts = [], add = (k, mat, order, o) => { const q = this.shape(k), m = new THREE.Mesh(q.all, mat); m.renderOrder = order; m.visible = false; S.add(m); parts.push(Object.assign({ m, q, dz: 0, dx: 0 }, o)); }, s = W.view.surface; add('out,' + t.kind, s, 0); add('in,' + t.kind, s, 0, { inner: true }); add('ink,' + t.kind, W.view.marks, 1, { inner: true, close: 15 }); add('panes,' + t.kind, W.view.glass, 2);
        for (const k of [-1, 1]) for (const e of [-1, 1]) add(`leaves,${t.kind},${k},${e}`, s, 0, { side: k, e });
        for (const e of [-1, 1]) if (i === (e < 0 ? 0 : K.cars - 1)) { const lead = e === t.d, turn = e > 0 ? Math.PI : 0; add('front,' + t.kind, s, 0, { turn }); add((lead ? 'white,' : 'red,') + t.kind, s, 0, { turn }); add('cab,' + t.kind, s, 0, { turn, inner: true }); add('film,' + t.kind, W.view.glass, 2, { turn, inner: true, close: 40 }); { const m = new THREE.Mesh(this.say([['Linha circular', 0, -0.040, 0.092, [1.27, 0.62, 0.10, 7.9], 0, 0.88]]), W.view.marks); m.renderOrder = 1; m.visible = false; S.add(m); parts.push({ m, led: true, fixed: true, dx: 0, y: 1.828, turn: e > 0 ? 0 : Math.PI, dz: e * (M.ends(K) + 0.3055) }); } }
        if (!K.long) for (const e of [-1, 1]) if (e < 0 ? i > 0 : i < K.cars - 1) add('between,' + t.kind, s, 0, { end: e, dz: e * (M.ends(K) - 0.02), joint: e < 0 ? i : i + 1, inner: true });
        for (const e of [-1, 1]) { const m = new THREE.Mesh(this.say([]), W.view.marks); m.renderOrder = 1; m.visible = false; S.add(m); parts.push({ m, led: true, inner: true, close: 24, dx: 0, y: K.long ? 2.143 : 2.130, turn: e > 0 ? Math.PI : 0, dz: e * (M.ends(K) - (K.long ? 0.40 + 0.0590 : 0.05 + 0.0630)) }); }      // the letters that run on over the end of every car
        return { parts, z: (i - (K.cars - 1) / 2) * CAR };
      }); for (const o of t.lost || []) { const m = o.m = new THREE.Mesh(this.shape('lost,' + o.what).all, W.view.surface); m.visible = false; if (o.r) { m.rotation.order = 'YXZ'; const b = o.blot = new THREE.Mesh(W.shape('blot'), W.view.marks); b.renderOrder = 1; b.visible = false; b.scale.set(o.r * 3.4, 1, o.r * 3.4); S.add(b); } S.add(m); }
    }
    show(p) {
      { let best = null, bd = 90; for (const t of this.trains) { const d = this.aboard === t ? -1 : Math.max(0, Math.abs(t.shown - p.z) - t.len / 2) + Math.abs(t.x - p.x) * 0.2; if (d < bd) { bd = d; best = t; } } const U = this.world.view.U; if (best) { U.uRide.value.set(best.x, best.shown, best.len / 2, 0.95 * U.uPower.value); } else U.uRide.value.w = 0;
        let lead = null, ld = 150; for (const t of this.trains) { const f = t.shown + t.d * t.len / 2, d = Math.abs(f - p.z) + (Math.abs(t.x - p.x) > 9 ? 30 : 0); if (d < ld) { ld = d; lead = t; } } if (lead) U.uLead.value.set(lead.shown + lead.d * (lead.len / 2 + 0.4), lead.d, 1.1, lead.x); else U.uLead.value.z = 0; }
      const seen = this.world.seen, up = p.s > 0, all = this.world.all || !seen;
      for (const t of this.trains) {
        const near = Math.abs(t.shown - p.z) < t.len / 2 + SEEN && p.s < 6; if (near && !t.units) this.build(t); if (!t.units) continue;
        for (const o of t.lost || []) { const z = t.shown + o.z; o.m.visible = near && Math.abs(z - p.z) < 32 && p.s < 2; o.m.position.set(t.x + o.x, o.r ? o.r + 0.005 : o.y, z); if (o.r) { o.m.rotation.x = o.roll; o.blot.visible = o.m.visible; o.blot.position.set(t.x + o.x, 0.009, z); } else o.m.rotation.y = o.turn; }
        for (const u of t.units) {
          const z = t.shown + u.z, d = Math.abs(z - p.z), cx = t.x > MID ? 1 : 0, on = near && d < SEEN && (!up || all || [-6, 6].some(e => seen.has(cx + ',' + Math.floor((z + e) / CHUNK) + ',0')));
          for (const q of u.parts) { const m = q.m; m.visible = on && !(q.inner && d > (q.close || 80) + (q.close ? CAR / 2 : 0)); if (!m.visible) continue; if (q.led) { m.position.set(t.x, q.y, z + q.dz); m.rotation.y = q.turn; if (q.fixed) { if (d > 60) m.visible = false; } else m.geometry = this.led(t); continue; } const slide = q.e && t.sides[q.side > 0 ? 1 : 0] ? q.e * t.open * (OPEN - 0.05) : 0; m.position.set(t.x + (q.end ? 0.80 * (t.ends[q.joint] || 0) : 0), 0, z + q.dz + slide); if (q.turn) m.rotation.y = q.turn; m.geometry = d < (q.inner ? 26 : 34) ? q.q.all : q.q.few; }
        }
      }
    }
    // What the letters in a train say just now
    led(t) { const name = this.R.list[t.to].name, s = t.state === 'stay' ? 'Estação ' + name : Math.floor(this.t / 3.2) % 2 ? name : 'Próxima estação:'; return this.say([[s, 0, -0.030, 0.062, [1.27, 0.62, 0.10, 7.9], 0, 0.92]]); }
    // Everything in the station that moves by itself
    stand(dt, p) {
      if (this.R && BR.getLevel() === 2) this.papers.step(dt, p);
      const run = this.world.view.U.uPower.value; this.belt = mod((this.belt || 0) + dt * M.SPEED * Math.min(1, run) / 0.4, 1); const tick = this.t > this.next; if (tick) this.next = this.t + 0.5;
      for (const c of this.world.chunks.values()) {
        const r = c.metro; if (!r || c.off) continue; for (const q of r.steps) if (q.run) { const f = q.run > 0 ? this.belt : 1 - this.belt; q.m.position.set(q.x + q.dx * f * 0.4, q.y + f * 0.2, q.z + q.dz * f * 0.4); }
        for (const q of r.doors) { const st = M.place(Math.floor((q.z + 1) / SIDE)).st, o = st ? this.screens(st.i, q.sg > 0 ? 1 : 0) : 0, k = o * o * (3 - 2 * o); q.m.position.z = q.z + q.e * k * 0.66; }
        if (tick) for (const q of r.phones) {              // it rings when somebody has been near for a while, and gives up in the end
          const d = Math.hypot(q.x - p.x, q.z - p.z), near = c.s === p.s && d < 34, R = this.ringing; if (R && R.id === q.id) { if (this.t > R.end || !near) { this.ringing = null; this.quiet = this.t + 140 + hash01(Math.floor(this.t), 1, 79) * 200; } else if (this.t > R.next) { R.next = this.t + 4; this.cues.push({ kind: 'ring', x: q.x, z: q.z }); } } else if (near && !R) { if (this.quiet === undefined) this.quiet = this.t + 14; else if (this.t > this.quiet) this.ringing = { id: q.id, next: this.t, end: this.t + 26 }; }
        }
        for (const q of r.drops) {                         // it gathers under the ceiling, lets go, and is in the bucket
          const T = 2.6, u = mod(this.t + q.at, T), fall = u - 1.7, y = fall < 0 ? q.top : q.top - 4.9 * fall * fall, k = fall < 0 ? Math.min(1, u / 1.5) : 1; q.m.userData.gone = y < q.low; q.m.scale.set(k * (fall > 0.05 ? 0.8 : 1), k * (fall > 0.05 ? 1.7 : 1), k * (fall > 0.05 ? 0.8 : 1)); q.m.position.y = q.y + y; if (y < q.low && q.was >= q.low && Math.hypot(q.x - p.x, q.z - p.z) < 26 && c.s === p.s) this.cues.push({ kind: 'drip', x: q.x, z: q.z }); q.was = y;
        }
        for (const q of r.arms) {                          // it turns while somebody goes through, and falls into place behind them
          const dx = p.x - q.x - 0.32, dz = p.z - q.z; if (p.s === c.s && Math.abs(dx) < 0.36 && Math.abs(dz) < 0.75) { const v = p.vz * 2.4; q.a += v * dt; if (Math.floor(q.a / 2.0944) !== Math.floor((q.a - v * dt) / 2.0944)) this.cues.push({ kind: 'arm', x: q.x, z: q.z }); } else { const to = Math.round(q.a / 2.0944) * 2.0944; q.a += (to - q.a) * Math.min(1, dt * 9); } q.m.rotation.set(q.a + Math.PI, 0, 0);
        }
        if (tick && this.R && r.signals.length) for (const q of r.signals) { const L = this.R.length, busy = this.trains.some(t => t.d === q.d && mod(q.d * (t.z - q.z) + t.len / 2, L) < 330 + t.len); q.m.userData.gone = busy !== q.red; }      // red as long as a train is on the piece of line behind it
        if (tick && this.R) { for (const q of r.lifts) { const s = this.floorOf(q), called = this.calls.has(q.id); if (s !== q.text) { q.text = s; q.m.geometry = this.say([[s, 0, 0, 0.10, [1.27, 0.35, 0.05, 6.5]]]); } if (called !== !!q.called) { q.called = called; q.lit.geometry = this.say(called ? [[q.s ? '↓' : '↑', 0, -0.0135, 0.038, [1.27, 0.45, 0.06, 7.5]]] : []); } } for (const q of r.boards) { const s = this.due(q.st, q.d); if (s !== q.text) { q.text = s; const nx = this.R.list[mod(q.st + q.d, this.R.list.length)]; q.m.geometry = this.say([[`Próxima: ${nx.name}`, -0.52, 0.13, 0.060, [1.10, 1.14, 1.2, 6.5], -1, 1.04], ['Próximo trem', -0.52, 0.02, 0.050, [0.75, 0.85, 1.1, 5.5], -1], [s, 0.52, -0.135, 0.110, [1.27, 0.85, 0.10, 7.0], 1]]); } } }
      }
    }
    // How long until the next train on side d of station i, as the screens put it
    due(i, d) {
      let best = 1e9; const n = this.R.list.length; for (const t of this.trains) if (t.d === d) { if (t.state === 'stay' && t.to === i) return 'na plataforma'; let D = mod(d * (this.centre(i) - t.z), this.R.length), stops = mod(d * (i - t.to), n) + (t.state === 'stay' ? 0 : 0); const s = D / FAST + 9 + Math.max(0, stops) * 33; best = Math.min(best, s); }
      return best < 12 ? 'chegando' : best < 55 ? Math.ceil(best / 10) * 10 + ' s' : Math.round(best / 60) + ' min';
    }
    // The number over a lift: it comes nearer, floor by floor, and thinks better of it just before it is there. Whoever presses the button has it begin all over again
    floorOf(q) {
      const from = this.calls.get(q.id), t = from === undefined ? this.t + hash01(q.no, 3, 77) * 60 : this.t - from, here = q.s + 1; if (from !== undefined && t < 1.5) return '...';
      const T = from === undefined ? t : t - 1.5, path = []; for (let k = 0; k < 7; k++) { const far = 3 + Math.floor(hash01(k, q.no, 78) * 3), side = here > 4 ? -1 : 1; for (let f = far; f >= 1; f--) path.push([here + side * f, f === 1 ? 7 : 2.6, side > 0 ? '↓' : '↑']); for (let f = 2; f < far; f++) path.push([here + side * f, 2.6, side > 0 ? '↑' : '↓']); }
      let u = T % path.reduce((s, e) => s + e[1], 0); for (const [f, s, w] of path) { if (u < s) return `${w} ${clamp(f, 1, 12)}`; u -= s; } return '...';
    }

    // ---- hands ---------------------------------------------------------------------------------
    // What stands within reach and could be used
    reach(p) {
      if (this.leaving) return null; if (p.seat) return p.seat.up ? null : { kind: 'rise' }; const look = (x, z, d) => d < 0.6 || ((x - p.x) * -Math.sin(p.yaw) + (z - p.z) * -Math.cos(p.yaw)) / d > 0.3; let best = null, bd = 1.7;
      if (BR.getLevel() === 2) for (const c of this.world.chunks.values()) if (c.metro && c.s === p.s) for (const q of c.metro.lifts) for (const u of [0, 0.90]) { const x = q.x + q.nz * u, z = q.z - q.nx * u, d = Math.hypot(x - p.x, z - p.z); if (d < bd && look(x, z, d)) { bd = d; best = { kind: 'lift', q }; } }
      if (BR.getLevel() === 2) for (const c of this.world.chunks.values()) if (c.metro && c.s === p.s) for (const q of c.metro.phones) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < Math.min(bd, 1.25) && look(q.x, q.z, d)) { bd = d; best = { kind: 'phone', q }; } }
      if (BR.getLevel() === 2 && !this.aboard) { const P = M.place(Math.floor(p.z / SIDE)), st = P.st, z0 = st ? M.middle(st, p.z) - 1.5 * SIDE : 0; if (st) for (const q of M.things(st)) { const w = q.s === p.s && USES[q.kind]; if (!w || Math.abs(z0 + q.z - p.z) > 4) continue; const half = q.kind === 'kiosk' ? M.ajar(q, st) : 0; if (q.kind === 'kiosk' && !half) continue; const u = half ? (half === 1 ? -0.63 : 1.08) : 0, x = q.x + q.n[1] * u + q.n[0] * w.o, z = z0 + q.z - q.n[0] * u + q.n[1] * w.o, d = Math.hypot(x - p.x, z - p.z); if (d < Math.min(bd, 1.3) && look(x, z, d)) { bd = d; best = { kind: 'use', what: q.kind, x, z }; } } }
      if (BR.getLevel() === 3 && !this.world.buses.aboard) { const B = BR.terminal, t = B.place(Math.floor(p.z / SIDE)).t, z0 = t ? B.start(t, p.z) : 0; if (t) for (const q of B.things(t)) { const w = q.s === p.s && AWAITING[q.kind]; if (!w || Math.abs(z0 + q.z - p.z) > 4) continue; const x = q.x + q.n[0] * w.o, z = z0 + q.z + q.n[1] * w.o, d = Math.hypot(x - p.x, z - p.z); if (d < Math.min(bd, 1.3) && look(x, z, d)) { bd = d; best = { kind: 'use', what: q.kind, x, z }; } } }
      if (BR.getLevel() === 3) { const q = this.world.buses.bell(p); if (q) { bd = Math.min(bd, Math.hypot(q.x - p.x, q.z - p.z)); best = { kind: 'stop', x: q.x, z: q.z, t: q.t }; } }
      if (BR.getLevel() === 1) for (let bz = Math.floor((p.z - 2) / SIDE); bz <= Math.floor((p.z + 2) / SIDE); bz++) for (let bx = Math.floor((p.x - 2) / SIDE); bx <= Math.floor((p.x + 2) / SIDE); bx++) { const O = BR.blockAt(bx, bz, p.s).bureau; for (const q of O && O.items || []) if (/^vending/.test(q.kind)) { const x = bx * SIDE + q.x + q.n[0] * 0.4, z = bz * SIDE + q.z + q.n[1] * 0.4, d = Math.hypot(x - p.x, z - p.z); if (d < Math.min(bd, 1.2) && look(x, z, d)) { bd = d; best = { kind: 'use', what: 'snacks', x, z }; } } else if (q.kind === 'booth') { const x = bx * SIDE + q.x, z = bz * SIDE + q.z, d = Math.hypot(x - p.x, z - p.z); if (d < Math.min(bd, 1.55) && (p.x - x) * q.n[0] + (p.z - z) * q.n[1] > 0.3 && look(x, z, d)) { bd = d; best = { kind: 'booth', x, z, s: p.s, a: q.a, down: O.sector && O.sector.down }; } } }      // the booth for photographs
      if (BR.getLevel() === 0 && !p.below && p.room().town) for (let bz = Math.floor((p.z - 2) / SIDE); bz <= Math.floor((p.z + 2) / SIDE); bz++) for (let bx = Math.floor((p.x - 2) / SIDE); bx <= Math.floor((p.x + 2) / SIDE); bx++) { const Q = BR.blockAt(bx, bz, p.s).meadow; for (const q of Q && Q.letters || []) { const x = bx * SIDE + q.x, z = bz * SIDE + q.z, d = Math.hypot(x - p.x, z - p.z); if (d < Math.min(bd, 1.35) && look(x, z, d)) { bd = d; best = { kind: 'post', x, z }; } } }
      if (BR.getLevel() === 0) { const bx = Math.floor(p.x / SIDE), bz = Math.floor(p.z / SIDE), G = BR.blockAt(bx, bz, p.s).garage; if (G && G.lobby && Math.abs(p.y - p.s * RISE) < 0.5) { const [a, b] = G.lobby.at(4.05, 0.40), x = bx * SIDE + a, z = bz * SIDE + b, d = Math.hypot(x - p.x, z - p.z); if (d < 1.45 && look(x, z, d)) { bd = d; best = { kind: 'pay', x, z }; } } }      // the machine beside the way into the shops
      for (let bz = Math.floor((p.z - 2) / SIDE); bz <= Math.floor((p.z + 2) / SIDE); bz++) for (let bx = Math.floor((p.x - 2) / SIDE); bx <= Math.floor((p.x + 2) / SIDE); bx++) for (const g of BR.blockAt(bx, bz, p.s).gates || []) { if (g.kind === 'street' || this.world.passage.opens(bx * SIDE + g.x, bz * SIDE + g.z)) continue; const x = bx * SIDE + g.x, z = bz * SIDE + g.z, d = Math.hypot(x - p.x, z - p.z); if (Math.abs(p.y - p.s * RISE - (g.y || 0)) < 1.2 && d < bd && look(x, z, d)) { bd = d; best = { kind: 'gate', g }; } }
      if (!best) { const q = this.world.tubes.reach(p); if (q) best = { kind: 'tube', q }; } if (!best) { const q = BR.seats.find(p, this); if (q) best = { kind: 'seat', q }; }
      return best;
    }
    label(n) { if (n.kind === 'tube') return this.world.tubes.label(n.q); if (n.kind === 'use') return (BR.getLevel() === 3 ? AWAITING : USES)[n.what].ask; if (n.kind === 'seat') return n.q.slide ? 'Slide down' : n.q.swing ? 'Sit on the swing' : 'Sit down'; if (n.kind === 'rise') { const s = this.game.player.seat; return s && !s.q.slide && s.age < 5 ? (s.q.swing ? 'Jump off' : 'Get up') : ''; } if (n.kind === 'stop') return 'Ring for the next stop'; if (n.kind === 'booth') return 'Have your picture taken'; if (n.kind === 'post') return this.read && this.read.has(this.box(n)) ? 'Look again' : 'Open the letter box'; if (n.kind === 'pay') return 'Pay for parking'; if (n.kind === 'phone') return this.ringing && this.ringing.id === n.q.id ? 'Answer' : 'Pick up the phone'; if (n.kind === 'lift') return this.calls.has(n.q.id) ? 'Press it again' : 'Call the lift'; return BR.getLevel() === 2 ? 'Go out' : 'Take the metro'; }
    box(n) { return [Math.round(n.x * 2), Math.round(n.z * 2), this.world.view && this.game.player.s, BR.getSeed()].join(); }
    act(n) {
      if (n.kind === 'tube') { this.game.hint(this.world.tubes.turn(n.q)); return; }
      if (n.kind === 'use') { const w = (BR.getLevel() === 3 ? AWAITING : USES)[n.what], k = this.used[n.what] = this.used[n.what] === undefined ? 0 : (this.used[n.what] + 1) % w.said.length; for (const kind of w.cues) this.cues.push({ kind, x: n.x, z: n.z, n: k }); this.game.hint(w.said[k]); return; }
      if (n.kind === 'stop') { this.cues.push({ kind: 'press', x: n.x, z: n.z }); this.world.buses.cue('bell', n.t); this.game.hint(this.world.buses.ring(n.t)); return; }
      if (n.kind === 'seat') { BR.seats.sit(this.game.player, n.q); if (n.q.swing) this.game.hint('Forward to swing, back to slow down, Space to jump off.'); return; } if (n.kind === 'rise') { BR.seats.rise(this.game.player); return; }
      if (n.kind === 'booth') { if (n.down) this.game.hint('It is out of order.'); else this.game.booth.start(n); return; }
      if (n.kind === 'post') {
        const MAIL = ['To the resident: your water will stay warm until further notice.', 'We came by at three. You were out. We came by at three.', 'A postcard of a swimming pool. The back of it is still wet.', 'The ticket of your car, from the shopping centre. It has grown.', 'An appointment at the public offices. Your number has not come up yet.', 'The timetable of the circle line. Every train arrives here.', 'A letter in your own hand. You have not written it yet.', 'An invitation to the house next door. It is the same house.', 'The bill for one lamp, four hundred years.', 'An empty envelope. The address is right.', 'A photograph of this street, with nobody in it.', 'Thank you for your letter. We answered it before it came.', 'A drawing by a child: a yellow room, and a door that is not there.', 'Nothing but sand.'];
        const k = this.box(n), again = (this.read || (this.read = new Set())).has(k); this.read.add(k); this.cues.push({ kind: 'press', x: n.x, z: n.z }); if (!again) this.cues.push({ kind: 'rustle', x: n.x, z: n.z }); this.game.hint(again ? 'It is empty.' : MAIL[hash(Math.round(n.x * 2), Math.round(n.z * 2), BR.getSeed() + 6200) % MAIL.length]); return;
      }
      if (n.kind === 'pay') { const SAID = ['Ticket not recognised.', 'Parked for 11 years, 4 months and 6 days. Exact change only.', 'This floor is not in the list of floors.', 'Paid. You have 15 minutes to leave the building.', 'You have already left. Thank you for your visit.']; this.paid = this.paid === undefined ? 0 : (this.paid + 1) % SAID.length; for (const kind of ['press', 'slip']) this.cues.push({ kind, x: n.x, z: n.z }); this.game.hint(SAID[this.paid]); return; }
      if (n.kind === 'phone') { const rings = this.ringing && this.ringing.id === n.q.id, SAID = ['Nobody there. Only a train, far away.', 'A voice reads out the stations, one after the other, and begins again.', 'Somebody asks whether you are still on the line.', 'It was for somebody who stood here before you.']; this.ringing = null; if (rings) { this.quiet = this.t + 180 + hash01(Math.floor(this.t), 1, 79) * 200; this.said = ((this.said === undefined ? Math.floor(n.q.id * 4) : this.said) + 1) % 4; } this.cues.push({ kind: rings && this.said ? 'talk' : 'hook', x: n.q.x, z: n.q.z }); this.game.hint(rings ? SAID[this.said] : 'There is no dialling tone.'); return; }
      if (n.kind === 'lift') { const q = n.q, again = this.calls.has(q.id); this.calls.set(q.id, this.t); this.next = 0; this.cues.push({ kind: 'press', x: q.x, z: q.z }); this.game.hint(again ? 'It is still on its way.' : 'It is on its way.'); return; }
      this.cues.push({ kind: 'door', x: this.game.player.x, z: this.game.player.z }); if (n.g.to || n.g.inner) this.across(n.g); else if (BR.getLevel() === 2) this.up(n.g.st); else this.down(n.g);
    }

    // ---- in and out ----------------------------------------------------------------------------
    // Everything goes dark for a moment, and one is somewhere else
    over(f) { if (this.leaving) return; this.leaving = { t: 0.42, go: f }; if (this.game) this.game.sink = true; }
    // Down into the station a way in belongs to, or, by one of the other doors, to anywhere in the metro
    down(g) { this.over(() => this.game.cross(2, () => (g.any ? M.anywhere(g.any) : M.entry(M.ring().list[g.st])))); }
    // Up again, to the place the station belongs to
    up(i) { this.over(() => { const st = M.ring().list[i], at = this.game.cross(st.kind === 'bureau' ? 1 : 0, () => M.outside(st)); if (at) this.game.hint(st.name + '.'); }); }
    // To the bus terminal and back, when passage.js has not built the other side yet
    across(g) { const q = BR.terminal.ring().gates[g.acc]; this.over(() => (g.inner ? this.game.cross(q.lv, () => BR.portals.outside(g.acc)) : this.game.cross(3, () => BR.portals.entry(g)))); }
    exits(p) {
      if (this.leaving) return; const P = M.place(Math.floor(p.z / SIDE)), st = P.st; if (st && st.E && p.s === st.up && mod(p.z, SIDE) + P.j * SIDE > (40 + 3 * st.E) * CELL + 0.4 && !this.world.passage.ready) this.up(st.i);      // else the street begins there (passage.js); this is for when it is not built yet
    }
    // In the streets: whoever goes down the stairs of a station
    watch(p) {
      if (BR.getLevel() || this.leaving || this.world.passage.ready || p.y > p.s * RISE - 1.25) return; const bx = Math.floor(p.x / SIDE), bz = Math.floor(p.z / SIDE); for (const g of BR.blockAt(bx, bz, p.s).gates || []) { const m = g.mouth, x = p.x - bx * SIDE, z = p.z - bz * SIDE; if (m && x > m.x0 && x < m.x1 && z > m.z0 && z < m.z1) { this.down(g); return; } }
    }
    // What the picture says about where one is
    title(p) { const P = M.place(Math.floor(p.z / SIDE)); return P.st ? [P.st.name, this.aboard ? 'On the train' : `The metro, station ${P.st.no} of ${this.R ? this.R.list.length : M.ring().list.length}`] : [`${P.from.name} to ${P.to.name}`, this.aboard ? 'On the train' : 'In the tunnel']; }
  };
}, false);
