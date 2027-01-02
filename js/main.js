/* Boot, menu, input and the frame loop. */
'use strict';
BR.module(function (BR) {
  const { CELL, SIDE, SUBM, RISE, START, VOID, PLACES, Z, clamp } = BR, $ = id => document.getElementById(id), body = document.body;
  const query = new URLSearchParams(location.search);
  const saved = (() => { try { return JSON.parse(localStorage.getItem('backwater') || '{}'); } catch (e) { return {}; } })();
  const opt = Object.assign({ vol: 0.8, mus: 1, sens: 1, tape: 0.75, qual: 'auto', fov: 86, tilt: 1, run: 1 }, saved); opt.fov = clamp(+opt.fov || 86, 60, 100); opt.tilt = opt.tilt < 0 ? -1 : 1; opt.run = +opt.run === 0 ? 0 : 1;
  const save = () => { try { localStorage.setItem('backwater', JSON.stringify(opt)); } catch (e) { /* private mode */ } };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let seedText = query.get('seed') || Math.random().toString(36).slice(2, 8), placeKey = query.get('place') === 'street' || PLACES.some(p => p.key === query.get('place')) ? query.get('place') : '';
  const spot = (query.get('at') || '').split(',').map(Number), there = spot.length === 6 && spot.every(Number.isFinite) ? spot : null;   // ?at= x,y,z,storey,yaw,pitch: an exact spot, as reports give it

  const canvas = $('view'); let view, world, player, audio;
  const fail = msg => { $('lead').textContent = msg; $('enterText').textContent = 'Cannot start'; };
  try { view = new BR.View(canvas); } catch (e) { console.error(e); fail('This needs a browser with WebGL 2 turned on. Try a current Chrome, Edge, Firefox or Safari.'); return; }
  world = new BR.World(view); view.thin = (p, r, y) => world.thin(p, r, y); view.still = world.calm = reduced; view.U.uCalm.value = reduced ? 1 : 0; audio = BR.Audio ? new BR.Audio(world) : null;

  const game = BR.game = { view, world, opt, time: 0, playing: false, started: false, player: null, audio, frames: 0, manual: false };

  // ---- quality ---------------------------------------------------------------------------------
  const PRESET = { high: [1, 4, 2], medium: [0.8, 4, 1.25], low: [0.6, 2, 1] };
  let auto = opt.auto >= 0.45 && opt.auto <= 1 ? opt.auto : 1;
  function resize() {
    const q = PRESET[opt.qual] || [auto, auto > 0.8 ? 4 : 2, 1.5];
    view.scale = q[0]; view.samples = q[1]; view.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, q[2]));
  }
  addEventListener('resize', resize);
  // Automatic: gives way when the frames come late, and takes it back once they have been on time for a while. If that was too
  // much it waits twice as long before the next try. When even the smallest picture comes no quicker, the card is not to blame
  // (a browser that saves energy, a busy processor), and the full picture is given back
  let slow = 0, calm = 0, clock = 0, pace = 16, limit = 23, wait = 6, tried = -99, moved = 0, before = null;
  function adapt(ms) {
    if (opt.qual !== 'auto' || document.hidden) return; ms = Math.min(ms, 250); clock += ms / 1000; pace += (ms - pace) * 0.15;
    if (ms > limit) { slow += ms > 70 ? 6 : ms > 40 ? 3 : 1; calm = Math.max(0, calm - ms / 100); } else { slow = Math.max(0, slow - 0.5); calm += ms / 1000; }
    const set = v => { auto = v; slow = calm = 0; moved = clock; resize(); }, trial = clock - tried < 4;
    if (slow > (trial ? 20 : 50) && auto > 0.45) { if (trial) wait = Math.min(wait * 2, 300); if (!before) before = { auto, pace }; set(Math.max(0.45, auto - (ms > 40 ? 0.26 : 0.13))); }   // the slower it is, the quicker it gives way
    else if (before && auto === 0.45 && slow > 50 && pace > before.pace * 0.9) { limit = pace * 1.35; const v = before.auto; before = null; set(v); }
    else if (calm > wait && auto < 1) { before = null; tried = clock; set(Math.min(1, auto + 0.13)); }
    if (moved && clock - moved > 15) { moved = 0; opt.auto = auto; save(); }   // the next visit begins with what has proved itself
  }

  // ---- world start -----------------------------------------------------------------------------
  // A spot to stand on inside a room of the wanted kind
  function wake(key) {
    if (key === 'street') return stroll(BR.findStreet()); if (key === 'bureau') return office(); if (key === 'metro') return BR.metro.before(); if (key === 'terminal') return BR.terminal.overlook();
    const z = Z[key.toUpperCase()], P = z === undefined ? null : BR.findPlace(z); if (!P) return null; const L = P.block, B = BR.BLOCK, ox = P.bx * SIDE, oz = P.bz * SIDE;
    if (z === Z.GARAGE) {                                  // some way before a ramp, looking up it and past it
      const r = P.room, q = BR.rampOf(r, r.k), u = (q.up > 0 ? q.u0 - 2.35 : q.u1 + 2.35) * CELL, v = (r.ramp.v + (q.v0 > r.ramp.v ? 1.3 : 2.7)) * CELL, turn = (q.v0 > r.ramp.v ? -1 : 1) * q.up * (r.ramp.ax ? -1 : 1);
      return { x: ox + (r.ramp.ax ? v : u), z: oz + (r.ramp.ax ? u : v), s: P.s, yaw: (r.ramp.ax ? (q.up > 0 ? Math.PI : 0) : -q.up * Math.PI / 2) + turn * 0.16 };
    }
    if (z === Z.SEA) for (let d = 0; d < 4; d++) {       // on the nearest tiled path, looking along it the longer way
      let top = 0, at = null; const open = (x, q, a) => { let n = 0; while (n < 40) { const gx = Math.floor((x - Math.sin(a) * n) / CELL), gz = Math.floor((q - Math.cos(a) * n) / CELL); n += CELL; const hx = Math.floor((x - Math.sin(a) * n) / CELL), hz = Math.floor((q - Math.cos(a) * n) / CELL); if (gx !== hx && BR.edgeW(Math.max(gx, hx), gz, P.s) === 1 || gz !== hz && BR.edgeN(hx, Math.max(gz, hz), P.s) === 1) break; } return n; };
      for (let b = -d; b <= d; b++) for (let a = -d; a <= d; a++) { if (Math.max(Math.abs(a), Math.abs(b)) !== d || BR.themeAt(P.bx + a, P.bz + b, P.s) !== z) continue; for (const w of BR.blockAt(P.bx + a, P.bz + b, P.s).walks) { const lx = w.x1 - w.x0, lz = w.z1 - w.z0; if (w.kind !== 'way' || Math.max(lx, lz) <= top) continue; top = Math.max(lx, lz); const x = (P.bx + a) * SIDE + (w.x0 + w.x1) / 2, q = (P.bz + b) * SIDE + (w.z0 + w.z1) / 2, y0 = lx > lz ? Math.PI / 2 : 0; at = { x, z: q, s: P.s, yaw: open(x, q, y0) >= open(x, q, y0 + Math.PI) ? y0 : y0 + Math.PI }; } }
      if (at) return at;
    }
    let best = null, bd = 1e9; const r = P.room, mx = (r.x0 + r.x1) / 2, mz = (r.z0 + r.z1) / 2, spots = [];
    for (let cz = r.z0; cz < r.z1; cz++) for (let cx = r.x0; cx < r.x1; cx++) { const i = cx + cz * B, h = L.h[cx * 4 + 1 + (cz * 4 + 1) * B * 4], d = Math.hypot(cx + 0.5 - mx, cz + 0.5 - mz) + (z === Z.MEADOW && d0(L, cx, cz) < 5 ? 9 : 0); if (L.cell[i] !== r.id || L.cv[i] || h === VOID || h < -2 || L.hits[i] || L.bins[i]) continue; spots.push([d, cx, cz]); if (d >= bd) continue; bd = d; best = { x: ox + (cx + 0.5) * CELL, z: oz + (cz + 0.5) * CELL, s: P.s }; }
    if (best && z !== Z.MEADOW && z !== Z.WELL) prospect(best, spots, P, r);
    const T = z === Z.MEADOW && L.meadow && L.meadow.tower; if (best && T) {     // on the lawn: some way from the climbing frame, looking at it, with the sun behind
      let top = 1e9; for (const [, cx, cz] of spots) { const x = (cx + 0.5) * CELL, q = (cz + 0.5) * CELL, X = T.x - x, Q = T.z - q, d = Math.hypot(X, Q), v = Math.abs(d - 15) + 4 * (X * BR.SUN[0] + Q * BR.SUN[2]) / Math.max(d, 1) + (d < 9 ? 40 : 0); if (v < top) { top = v; best.x = ox + x; best.z = oz + q; best.yaw = Math.atan2(-X, -Q) + 0.14; } }
    }
    return best || { x: ox + (r.x0 + 0.5) * CELL, z: oz + (r.z0 + 0.5) * CELL, s: P.s };
  }
  // In the hall of the sector at a block of the public offices, or of the next one where people are served
  function office(bx = 0, bz = 0, s = START) {
    for (let d = 0; d < 4; d++) for (let b = -d; b <= d; b++) for (let a = -d; a <= d; a++) { if (Math.max(Math.abs(a), Math.abs(b)) !== d) continue; const L = BR.blockAt(bx + a, bz + b, s), O = L.bureau; if (!O || O.sector.down || !L.totems || O.desks.length < 3) continue; const at = BR.bureau.stand(L); if (at) return Object.assign(at, { sec: O.sector }); }
    return null;
  }
  // On which dash of the street's middle line to stand and which way to look along it, so that neither a house nor a tower fills the view
  function stroll(at) {
    if (!at) return at; const bx = Math.floor(at.x / SIDE), bz = Math.floor(at.z / SIDE), M = BR.blockAt(bx, bz, at.s).meadow; let top = 0, best = at;
    const free = (x, z) => { const a = Math.floor(x / SIDE), b = Math.floor(z / SIDE), T = BR.blockAt(a, b, at.s).meadow; if (!T || !T.town) return false; const u = x - a * SIDE, v = z - b * SIDE; return !BR.streets.indoors(T, u, v) && !T.wells.some(w => u > w.x0 && u < w.x1 && v > w.z0 && v < w.z1); };
    for (const [lx, lz, v] of M.lines) for (const a of v ? [Math.PI / 2, -Math.PI / 2] : [0, Math.PI]) {
      const x = bx * SIDE + lx + 0.4, z = bz * SIDE + lz + 0.4; let sum = 0;
      for (const o of [0, -0.12, 0.12, -0.28, 0.28, -0.5, 0.5, -0.8, 0.8]) { let d = 1; while (d < 45 && free(x - Math.sin(a + o) * d, z - Math.cos(a + o) * d)) d += 1; sum += Math.sqrt(d); }
      if (sum > top) { top = sum; best = { x, z, s: at.s, yaw: a }; }
    }
    return best;
  }
  // Of some spots in the room and the directions one can look there, the finest view: far, nothing right before one's eyes, and in the cavern along the opening in its roof
  function prospect(best, spots, P, r) {
    const L = P.block, ox = P.bx * SIDE, oz = P.bz * SIDE, things = L.pillars.concat(L.props).filter(p => p.x !== undefined && p.z !== undefined), stairs = L.walks.filter(w => !w.perch && Math.min(w.y0, w.y1) < 1.8 && Math.max(w.y0, w.y1) > 1.2), shut = e => e !== BR.E.OPEN && !(r.sky && e === BR.E.ARCH); let top = -1e9;   // the arcades of the cavern belong to it
    spots.sort((a, b) => a[0] - b[0]); const n = Math.min(spots.length, 28), step = r.sky ? Math.max(1, Math.floor(spots.length / n)) : 1;
    for (let k = 0; k < n; k++) {
      const x = (spots[k * step][1] + 0.5) * CELL, z = (spots[k * step][2] + 0.5) * CELL;
      for (let i = 0; i < 24; i++) {
        const a = i / 24 * 6.2832; let v = -spots[k * step][0] * 0.2;
        for (const [o, w] of [[0, 1.2], [-0.22, 1], [0.22, 1], [-0.45, 1], [0.45, 1], [-0.7, 0.7], [0.7, 0.7]]) {
          const sx = -Math.sin(a + o), sz = -Math.cos(a + o); let d = 0, gx = Math.floor((ox + x) / CELL), gz = Math.floor((oz + z) / CELL);
          while (d < 34) { d += 0.8; const hx = Math.floor((ox + x + sx * d) / CELL), hz = Math.floor((oz + z + sz * d) / CELL); if (hx !== gx && shut(BR.edgeW(Math.max(gx, hx), gz, P.s)) || hz !== gz && shut(BR.edgeN(hx, Math.max(gz, hz), P.s)) || stairs.some(w => x + sx * d > w.x0 && x + sx * d < w.x1 && z + sz * d > w.z0 && z + sz * d < w.z1)) break; gx = hx; gz = hz; }
          v += 3.2 * Math.sqrt(Math.min(d, 34)) * w; if (r.sky && w >= 1) for (let q = 5; q < Math.min(d, 26); q += 3) if (BR.skyGap(r, x + sx * q, z + sz * q) < -0.2) v += 3 * w;   // a root: one near wall costs more than a long passage gives
        }
        for (const p of things) { const X = p.x - x, Q = p.z - z, f = -X * Math.sin(a) - Q * Math.cos(a), l = Math.abs(X * Math.cos(a) - Q * Math.sin(a)); if (f > -0.5 && f < 9 && l < 0.7 + f * 0.42) v -= (9 - f) * 3.2 * (1 - 0.7 * l / (0.7 + f * 0.42)); }
        if (v > top) { top = v; best.x = ox + x; best.z = oz + z; best.yaw = a; }
      }
    }
  }
  const d0 = (L, cx, cz) => (L.meadow && L.meadow.tower && L.meadow.wheel ? Math.min(Math.hypot((cx + 0.5) * CELL - L.meadow.tower.x, (cz + 0.5) * CELL - L.meadow.tower.z), Math.hypot((cx + 0.5) * CELL - L.meadow.wheel.x, (cz + 0.5) * CELL - L.meadow.wheel.z)) : 99);

  // One of the levels of this maze, bare: the building, the public offices, the metro or the bus terminal. Nobody begins down in the metro: whoever asks for the metro wakes up before one of its entrances
  function level(n) {
    const s = BR.strSeed(seedText); BR.setSeed(s, n); BR.resetSources(s); world.clear(); if (n) world.prepare(); if (audio) audio.reset(); view.levels = [];
    const sat = game.saturn = BR.saturn(); if (sat) { const o = [-sat.nx, -sat.nz]; view.U.uSat.value.set(-o[1], 0, o[0], 0, 1, 0, o[0], 0, o[1]); }   // columns: right, up, out of the window
  }
  // Over to the other one in the middle of a walk. find: says where one comes out, once it is there
  game.cross = (n, find) => { level(n); const at = find(); if (at) game.jump(at); first = true; view.fade = 0; return at; };
  game.office = office;
  // On foot from one level into the other (passage.js): what hangs on the level, and nothing else
  game.over = () => { const sat = game.saturn = BR.saturn(); if (sat) { const o = [-sat.nx, -sat.nz]; view.U.uSat.value.set(-o[1], 0, o[0], 0, 1, 0, o[0], 0, o[1]); } view.levels = []; game.fresh_ = true; game.at = ''; };

  function spawn(text, key, exact) {
    game.jumping = false;
    seedText = game.seed = String(text).trim() || 'level 0'; $('seed').value = seedText; placeKey = key || ''; $('place').value = placeKey;
    level(placeKey === 'bureau' ? 1 : placeKey === 'terminal' ? 3 : placeKey === 'metro' && exact ? 2 : 0); world.tickets.forget(); world.tickets.home = null;
    player = game.player = new BR.Player(world); game.power = 1; game.dark = 0; view.levels = [];
    const at = placeKey && wake(placeKey); if (at) { player.x = at.x; player.z = at.z; player.s = at.s; player.y = at.s * RISE; } player.y = BR.ground(player.x, player.z, player.s * RISE + 0.6, player.s, {}).y; if (at && BR.seaAt(player.x, player.z, player.s) !== null) player.y = Math.max(player.y, player.s * RISE + BR.seaAt(player.x, player.z, player.s) - 1.45);
    if (exact) { [player.x, player.y, player.z, player.s, player.yaw, player.pitch] = exact; player.s = clamp(Math.round(player.s), 0, BR.FLOORS - 1); player.ground(player.x, player.z, player.here); }
    // face the most open direction
    let best = -1;
    for (let i = 0; i < 24 && !exact; i++) {
      const a = i / 24 * 6.2832; let d = 0;
      while (d < 30) { d += 0.4; const p = [player.x - Math.sin(a) * d, player.z - Math.cos(a) * d], q = [player.x - Math.sin(a) * (d - 0.4), player.z - Math.cos(a) * (d - 0.4)]; const gx = Math.floor(p[0] / CELL), gz = Math.floor(p[1] / CELL), hx = Math.floor(q[0] / CELL), hz = Math.floor(q[1] / CELL); if (gx !== hx && BR.edgeW(Math.max(gx, hx), gz, player.s) === 1) break; if (gz !== hz && BR.edgeN(gx, Math.max(gz, hz), player.s) === 1) break; }
      if (d > best) { best = d; player.yaw = a; }
    }
    if (at && at.yaw !== undefined && !exact) player.yaw = at.yaw;
    if (game.weather && !game.weather.fixed) game.weather.reset(); first = true; ready(false); where(true);
  }
  let isReady = false, first = true, run = 0, eager = false;      // eager: whoever wants to go on where they stopped need not press twice
  function ready(ok) {
    isReady = ok; $('enter').disabled = !ok; if (!ok) { run++; if (game.booted) OPENING.begin(['rooms', 'first']); return; }
    $('enterText').textContent = game.started ? 'Keep walking' : 'Step inside'; body.classList.toggle('inside', game.started); if (eager) { eager = false; setTimeout(() => { if (isReady && !game.playing) play(); }, 60); }
    if (audio) { const o = BR.sourcesNear(player.x, player.z, player.s).sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z))[0]; if (o) BR.renderSong(o.song); }   // have the first song ready
  }

  // ---- input -----------------------------------------------------------------------------------
  const pointer = { lock: false, drag: null, stick: null };
  function play(bare) {
    if (!isReady) return; if (desk) desk.film = null;
    if (audio) audio.start();
    BR.tally.enter(); $('resume').hidden = true; if (!game.started) first = true; game.playing = game.started = true; body.classList.add('playing', 'inside'); $('enter').blur(); where(true);
    if (bare !== true && !body.classList.contains('hands')) lock();
    if (!game.hinted) { game.hinted = true; setTimeout(() => { if (game.playing && audio && audio.nearestSong < 34) hint('Listen. Something is playing nearby.'); }, 6000); }
  }
  function lock() {
    try { const p = canvas.requestPointerLock && canvas.requestPointerLock(); if (p && p.catch) p.catch(() => dragHint()); } catch (e) { dragHint(); }
  }
  let dragged = false; const dragHint = () => { if (!dragged && !document.pointerLockElement) { dragged = true; hint('Hold the mouse button and drag to look around.'); } };
  function pause() {
    if (!game.playing) return; remember(0);
    game.playing = false; body.classList.remove('playing'); player.keys.clear(); player.move = [0, 0];
    const m = player.walked; $('walked').hidden = false; $('walked').textContent = `You have walked ${m < 1000 ? Math.round(m) + ' metres' : (m / 1000).toFixed(1) + ' kilometres'} and stopped in ${BR.placeName(player.room())}, on floor ${player.s + 1} of ${BR.FLOORS}. There is no exit.`;
    $('lead').hidden = true; $('reportHere').hidden = $('openCon').hidden = false; $('enterText').textContent = 'Keep walking'; if (audio) audio.duck(true);
    if (document.pointerLockElement) document.exitPointerLock();
  }
  // Rest without the menu, while a report is being written; and on again
  game.hold = (on, again) => { if (on) { game.held = true; game.playing = false; body.classList.remove('playing'); body.classList.add('reporting'); player.keys.clear(); player.move = [0, 0]; if (audio) audio.duck(true); if (document.pointerLockElement) document.exitPointerLock(); } else { game.held = false; body.classList.remove('reporting'); if (again) play(); } };
  game.hint = s => hint(s);
  let hintT = 0; function hint(s) { $('hint').textContent = s; $('hint').classList.add('on'); clearTimeout(hintT); hintT = setTimeout(() => $('hint').classList.remove('on'), 4500); }
  // The name of the place and the floor, shown for a moment whenever either changes
  let whereT = 0; function where(force) { const r = player.room(), ride = BR.getLevel() === 2 ? world.metro.title(player) : BR.getLevel() === 3 ? world.buses.title(player) : null, sec = BR.getLevel() === 1 ? BR.bureau.sector(Math.floor(player.x / SIDE), Math.floor(player.z / SIDE), player.s) : null, k = r.theme + ',' + (ride ? ride.join() : player.s + (sec ? sec.code : '')); if (k === game.at && !force) return; game.at = k; $('place1').textContent = ride ? ride[0] : sec ? `Sector ${sec.code}` : BR.placeName(r); $('floor').textContent = ride ? ride[1] : sec ? `${sec.duty[0]}${sec.duty.slice(1).toLowerCase()}, floor ${player.s + 1}` : `Floor ${player.s + 1}`; if (!game.playing) return; $('where').classList.add('on'); clearTimeout(whereT); whereT = setTimeout(() => $('where').classList.remove('on'), 5000); }

  document.addEventListener('pointerlockchange', () => { const on = document.pointerLockElement === canvas; if (pointer.lock && !on && !game.held) pause(); pointer.lock = on; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  const turn = (dx, dy, k) => { player.yaw -= dx * k * opt.sens; player.pitch = clamp(player.pitch - dy * k * opt.sens * opt.tilt, -1.5, 1.5); };
  document.addEventListener('mousemove', e => { if (game.playing && pointer.lock) turn(clamp(e.movementX, -250, 250), clamp(e.movementY, -250, 250), 0.0021); });
  addEventListener('keydown', e => {
    if (e.code === 'KeyV' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && (game.playing || (film.rec && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)))) { film.toggle(); return; }
    if (!game.playing) return;
    if (e.code === 'Escape') { pause(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;        // leave browser shortcuts alone
    if (e.code === 'KeyP' && !e.repeat) { desk.picture(); return; } if (e.code === 'KeyR' && !e.repeat) { desk.toggle(); return; }
    if (e.code === 'KeyE') { if (!e.repeat) world.tickets.act(); return; }
    if (e.code === 'Backquote' || e.key === '/') { e.preventDefault(); con.open(); return; }
    if (/^(Arrow|Space|Key[WASDC]|Shift)/.test(e.code)) { player.keys.add(e.code); e.preventDefault(); }
  });
  addEventListener('keyup', e => player && player.keys.delete(e.code));
  addEventListener('blur', () => player && player.keys.clear());
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    if (!game.playing) return;
    if (e.pointerType === 'touch') {
      body.classList.add('hands');
      if (e.clientX < innerWidth * 0.45 && !pointer.stick) { pointer.stick = { id: e.pointerId, x: e.clientX, y: e.clientY }; const s = $('stick'); s.style.display = 'block'; s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px'; s.firstElementChild.style.transform = ''; return; }
    } else if (!pointer.lock) lock();
    pointer.drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ }
  });
  canvas.addEventListener('pointermove', e => {
    const s = pointer.stick, d = pointer.drag;
    if (s && e.pointerId === s.id) { let x = (e.clientX - s.x) / 52, y = (e.clientY - s.y) / 52; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } player.move = [x, -y]; $('stick').firstElementChild.style.transform = `translate(${x * 40}px,${y * 40}px)`; }
    else if (d && e.pointerId === d.id && !pointer.lock) { turn(d.x - e.clientX, d.y - e.clientY, e.pointerType === 'touch' ? -0.0052 : -0.0034); d.x = e.clientX; d.y = e.clientY; }
  });
  const lift = e => { if (pointer.stick && e.pointerId === pointer.stick.id) { pointer.stick = null; player.move = [0, 0]; $('stick').style.display = 'none'; } if (pointer.drag && e.pointerId === pointer.drag.id) pointer.drag = null; };
  canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift);
  for (const [id, code] of [['bJump', 'Space'], ['bDive', 'KeyC']]) { $(id).addEventListener('pointerdown', () => player.keys.add(code)); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $(id).addEventListener(ev, () => player.keys.delete(code)); }
  $('bMenu').addEventListener('click', pause); $('act').addEventListener('click', () => { if (game.playing) world.tickets.act(); });
  if (matchMedia('(pointer: coarse)').matches) body.classList.add('hands');
  $('enter').addEventListener('click', play);

  // ---- where one was the last time -------------------------------------------------------------
  // Kept in this browser alone: the maze, the level and the spot, every few seconds of walking. Not on board of a train, nor on the track before one
  const HERE = 'backwater.here', kept = (() => { try { const q = JSON.parse(localStorage.getItem(HERE)); return q && typeof q.seed === 'string' && Array.isArray(q.at) && q.at.length === 6 && q.at.every(Number.isFinite) && [0, 1, 2, 3].includes(q.level) ? q : null; } catch (e) { return null; } })(); let awake = 0, noted = 0;
  function remember(dt) {
    if (dt) { awake += dt; if (awake < 20 || awake - noted < 5) return; } else if (awake < 20) return;      // a glance into another maze does not wipe out a long walk
    const p = player; if (!p.onGround && !p.swim || world.metro.aboard || world.buses.aboard || BR.getLevel() > 1 && p.y < p.s * RISE - 0.4 || game.jumping) return; noted = awake;
    try { localStorage.setItem(HERE, JSON.stringify({ seed: seedText, level: BR.getLevel(), at: [p.x, p.y, p.z, p.s, BR.mod(p.yaw, 6.283185307), p.pitch].map(v => Math.round(v * 1000) / 1000), name: `${$('place1').textContent}, ${$('floor').textContent.replace(/^Floor/, 'floor')}` })); } catch (e) { /* private mode */ }
  }
  function resume() {
    const key = BR.LEVELS[kept.level]; outside(); OPENING.photo(key); $('resume').hidden = true; spawn(kept.seed, key, kept.at.slice()); const p = player, e = BR.push(p.x, p.z, p.s, 0.27, p.y - p.s * RISE + 0.12, p.y - p.s * RISE + 1.6); if (Math.hypot(e[0] - p.x, e[1] - p.z) > 0.3 || !p.swim && Math.abs(BR.ground(p.x, p.z, p.y + 0.5, p.s, {}).y - p.y) > 2.5) spawn(kept.seed, key);      // the maze has been built differently since
    eager = true;
  }
  if (kept && !there) { const b = $('resume'); b.textContent = 'Go on where you stopped' + (kept.name ? ` (${String(kept.name).slice(0, 80)})` : ''); b.hidden = false; b.addEventListener('click', resume); }
  addEventListener('pagehide', () => { if (game.started && !lost) remember(0); });
  // The graphics card can stop and forget everything: a new driver, another program that asked too much of it. As soon as it is back the page is opened anew, and one stands where one stood; if that has only just happened, not before somebody asks for it
  const BACK = 'backwater.back', session = { get() { try { return +sessionStorage.getItem(BACK) || 0; } catch (e) { return 0; } }, set(v) { try { if (v) sessionStorage.setItem(BACK, v); else sessionStorage.removeItem(BACK); } catch (e) { /* private mode */ } } }; let lost = false;
  const anew = () => { session.set(Date.now()); location.reload(); }, tell = s => { $('lead').hidden = true; $('walked').hidden = false; $('walked').textContent = s; };
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (lost) return; const on = game.started; if (on) { awake = Math.max(awake, 20); remember(0); } lost = true; pause(); game.playing = false; body.classList.remove('playing'); tell('The graphics card has stopped. It should be back in a moment.'); $('enter').disabled = true; $('enterText').textContent = 'Waiting for the lamps'; });
  const soon = session.get() && Date.now() - session.get() < 90000; canvas.addEventListener('webglcontextrestored', () => { if (!lost) return; if (!soon) { anew(); return; } tell('The graphics card has stopped again. Other programs may be keeping it busy.'); $('enter').disabled = false; $('enterText').textContent = 'Try again'; $('enter').addEventListener('click', e => { e.stopImmediatePropagation(); anew(); }, true); });

  // ---- options ---------------------------------------------------------------------------------
  // Auto-run: one runs, and Shift walks; without it the other way round. The list of keys in the menu says which
  const apply = () => { BR.Player.auto = !!opt.run; for (const e of document.querySelectorAll('[data-walk]')) e.textContent = opt.run ? e.dataset.run : e.dataset.walk; view.tape = opt.tape; view.widen(opt.fov); if (audio) audio.volume(opt.vol, opt.mus); };
  for (const [id, k] of [['vol', 'vol'], ['mus', 'mus'], ['sens', 'sens'], ['tapeAmt', 'tape'], ['wide', 'fov']]) { $(id).value = opt[k]; $(id).addEventListener('input', () => { opt[k] = +$(id).value; apply(); save(); }); }
  $('tilt').value = opt.tilt; $('tilt').addEventListener('change', () => { opt.tilt = +$('tilt').value; apply(); save(); }); $('autorun').value = opt.run; $('autorun').addEventListener('change', () => { opt.run = +$('autorun').value; apply(); save(); }); $('qual').value = opt.qual; $('qual').addEventListener('change', () => { opt.qual = $('qual').value; resize(); save(); });
  for (const p of PLACES) if (p.key !== 'well') { const o = document.createElement('option'); o.value = p.key; o.textContent = p.name; $('place').append(o); }
  { const o = document.createElement('option'); o.value = 'street'; o.textContent = 'The neighbourhood'; $('place').append(o); }
  const outside = () => { game.started = false; body.classList.remove('inside'); $('walked').hidden = true; $('lead').hidden = false; };
  const again = () => {
    outside(); OPENING.photo($('place').value); spawn($('seed').value, $('place').value);
    try { const u = new URL(location.href); u.searchParams.set('seed', seedText); if (placeKey) u.searchParams.set('place', placeKey); else u.searchParams.delete('place'); history.replaceState(null, '', u); } catch (x) { /* file:// or sandboxed */ }
  };
  $('opts').addEventListener('submit', e => { e.preventDefault(); again(); }); $('place').addEventListener('change', again);

  // ---- frame -----------------------------------------------------------------------------------
  const KEY = 0.47, HAZE = 0.85, air = [0.4, 0.4, 0.3], lamp = [1, 1, 1], ring = BR.game.view.U.uRip.value;
  const desk = game.desk = new BR.Desk(game), con = game.console = new BR.Console(game), film = game.film = new BR.Film(game), booth = game.booth = new BR.Booth(game), sky = game.weather = new BR.Weather(game); sky.calm = reduced; world.tickets.game = game;
  game.wake = wake; game.fresh = seed => { outside(); OPENING.photo(''); spawn(seed, ''); };
  // Somewhere else, at once: the picture stays black until there is something to see
  game.jump = at => { player.x = at.x; player.z = at.z; player.s = at.s; player.vx = player.vz = player.vy = 0; player.vault = null; if (at.yaw !== undefined) { player.yaw = at.yaw; player.pitch = at.pitch || 0; } player.y = BR.ground(at.x, at.z, at.s * RISE + 0.6, at.s, {}).y; const v = BR.seaAt(at.x, at.z, at.s); if (v !== null) player.y = Math.max(player.y, at.s * RISE + v - 1.45); player.ground(at.x, at.z, player.here); game.jumping = true; game.at = ''; };
  let last = 0, pool = 0, lum = 1.6, see = 1, dusk = 1, full = 0.33, outage = 90, tear = 50;
  game.power = 1;

  function step(dt) {
    const t = game.time += dt, cam = view.camera;
    world.metro.advance(game.playing || game.manual ? dt : 0, player); world.buses.advance(game.playing || game.manual ? dt : 0, player); world.traffic.advance(game.playing || game.manual ? dt : 0, player); { const f = BR.getLevel() === 3 ? 330 : 170, c = view.camera; if (c.far !== f) { c.far = f; c.updateProjectionMatrix(); } } if (game.playing) { player.update(dt, t); world.metro.watch(player); } else if (desk.film) desk.play(dt);
    world.passage.step(player, game, dt); player.place(cam, t);
    if (!game.playing && !game.started) { cam.rotation.y += (innerWidth > 736 ? 0.42 : 0) + (reduced ? 0 : Math.sin(t * 0.09) * 0.20); cam.rotation.x = reduced ? 0 : Math.sin(t * 0.07) * 0.03; }   // what there is to see is on the right, beside the menu
    const px = player.x, pz = player.z, near = player.room(), P = PLACES[near.theme], outside = near.theme === Z.MEADOW; where();
    world.radius = near.theme === Z.FLOOD || near.theme === Z.SEA || near.town || near.theme === Z.METRO || near.theme === Z.TERMINAL ? 4 : 3; const L0 = near.town && BR.blockAt(Math.floor(px / SIDE), Math.floor(pz / SIDE), player.s).meadow; player.below = !!L0 && player.y < player.s * RISE - 1; player.indoors = !!L0 && BR.streets.indoors(L0, BR.mod(px, SIDE), BR.mod(pz, SIDE)); view.edge = world.radius * BR.CHUNK - 3;
    world.animate(t, dt, player); if (world.kicked) { player.events.push(['ball', clamp(world.kicked / 3, 0.3, 1.2)]); world.kicked = 0; }
    sky.step(dt, player, near, view); const k = first ? 1 : 1 - Math.exp(-dt * 1.6); pool += ((near.pool ? 1 : 0) - pool) * k;

    // now and then the building loses power for a moment; out on the grass it is the sky that fails
    if (game.failAt && t > game.failAt) { game.failAt = 0; outage = -1; }                 // asked for in the console
    if (game.playing && !reduced) { outage -= dt; if (outside && !game.fault) { game.fault = true; outage = Math.min(outage, 16); } }
    if (outage < 0) { outage = 110 + Math.random() * 160; if (pool < 0.5) { game.dark = t + (outside ? 7 : 2.5) + Math.random() * 4; if (audio) audio.outage(true); } }
    let want = 1; if (game.dark) { if (t > game.dark) { game.dark = 0; if (audio) audio.outage(false); } else want = outside ? 0.02 : 0.05; }
    game.power += (want - game.power) * (1 - Math.exp(-dt * (want < 1 ? 14 : 5))); const pw = game.power * (want === 1 && game.power < 0.97 && Math.random() < 0.3 ? 0.55 : 1); view.U.uPower.value = pw; view.U.uFault.value = clamp(1 - game.power * 1.4, 0, 1);

    // eyes adapt, slowly and only partly
    let l = 0, w = 0; const natural = [0, 0, 0.1, 0.92, 0, 0.45, 0.4, 0.35, 1, 0, 0, 0, 0, near.night ? 0 : 0.85][near.theme];
    if (outside) { const N = sky.night, lit = N > 0 && player.indoors && BR.streets.lamplit(L0, BR.mod(px, SIDE), BR.mod(pz, SIDE)); l = player.below ? 0.42 : player.indoors ? BR.lerp(1.0 - 0.3 * sky.rain, lit ? 0.95 : 0.34, N) : near.town ? sky.bright : 3.3; w = 1; } else {                                                  // looks ahead and to both sides, as far as the next wall, and minds what is bright more than what is dark
      const see1 = (x, z) => { if (world.lightAt(x, z, player.s, lamp)) { l += Math.pow((lamp[0] * 0.3 + lamp[1] * 0.6 + lamp[2] * 0.1) * BR.lerp(game.power, 1, natural), 1.7); w++; } }; see1(px, pz);
      for (const side of [0, 0.6, -0.6]) {
        const ux = -Math.sin(player.yaw + side) * Math.cos(player.pitch), uz = -Math.cos(player.yaw + side) * Math.cos(player.pitch); let gx = Math.floor(px / CELL), gz = Math.floor(pz / CELL), d = 0;
        for (let to = 0.6; to < 9.1; to += 0.6) {
          const x = Math.floor((px + ux * to) / CELL), z = Math.floor((pz + uz * to) / CELL); if ((x !== gx && BR.edgeW(Math.max(x, gx), gz, player.s) === 1) || (z !== gz && BR.edgeN(x, Math.max(z, gz), player.s) === 1)) break; gx = x; gz = z;
          if (++d % 4 === 0 || (side === 0 && d === 1)) see1(px + ux * to, pz + uz * to);
        }
      }
    }
    if (world.metro.aboard || world.buses.aboard) { l = w = 1; l = 1.25; }        // in a train or a bus its own lamps count
    if (w) { l = Math.pow(l / w, 1 / 1.7); lum += (l - lum) * (first ? 1 : 1 - Math.exp(-dt * (l > lum ? 2.2 : 0.9))); } see += (P.see - see) * k; view.vig += (P.vig - view.vig) * k; view.halo += ((outside ? 0.06 : 0.21) - view.halo) * k;
    { const q = game.saturn; if (q) view.U.uFar_.value = Math.max(0, (cam.position.x - q.x) * q.nx + (cam.position.z - q.z) * q.nz); }
    view.U.uKeep.value = 0.72 / Math.max(view.exposure, 0.05);                              // what is outside does not change when the eyes adapt
    // dusk: in the caverns the eyes open less in the shade than elsewhere, or there is none: only what lies under the skylight is bright, as in the film
    dusk += ((P.dusk || 1) - dusk) * k; full += ((P.full || 0.33) - full) * k; { const e = see * KEY / Math.pow(Math.max(lum, 0.04), 0.80); view.exposure = clamp(e > full ? full * Math.pow(e / full, dusk) : e, 0.09, 1.7); }
    { const g = view.U.uGlare, to = near.theme === Z.YELLOW ? 0 : view.exposure; g.value += (to - g.value) * (first ? 1 : 1 - Math.exp(-dt * 1.6)); if (g.value < 0.004) g.value = 0; }   // the brightest rooms of Level 0 dazzled in lemon yellow, seen through a door from a dim place (surfFS)
    view.under += ((player.under ? 1 : 0) - view.under) * (1 - Math.exp(-dt * 9)); view.camW = player.under ? cam.position.y + 0.1 : -1e6;
    for (let i = 0; i < 3; i++) { const c = player.under ? P.scatter[i] / HAZE : P.fog[i]; air[i] += (c - air[i]) * (first || player.under !== game.was ? 1 : k); } game.was = player.under;
    { const h = view.U.uHere.value; if (h.x !== near.theme) { h.y = h.x; h.x = near.theme; h.z = 0; } h.z = first ? 1 : Math.min(1, h.z + dt * 0.8); }
    const lit = Math.min(lum * HAZE, 5); view.fogCol.setRGB(air[0] * lit, air[1] * lit, air[2] * lit);
    view.farCol.copy(view.fogCol); if (near.theme === Z.SEA) view.seaCol.copy(view.fogCol); else { const q = PLACES[Z.SEA].fog, m = 3.4 * HAZE; view.seaCol.setRGB(q[0] * m, q[1] * m, q[2] * m); }   // what shows where nothing has been built yet: the haze of this place, or the bright end of the sea
    if ((game.frames & 7) === 0 || first || game.fresh_) { game.fresh_ = false; const W = world.waters(px, cam.position.y, pz, player.s);  view.levels = W.map(o => o[0]); view.mirrorOn = W.length > 0 && W[0][1] < 42; view.waterClose = near.pool || (W.length > 0 && W[0][1] < 9); if (W.length) view.mirrorY = W[0][0]; if (near.theme === Z.GARAGE || near.theme === Z.BUREAU || near.theme === Z.METRO) { view.mirrorOn = view.waterClose = true; view.mirrorY = player.s * BR.RISE - 0.004; } }   // the puddles on the floor of a garage, and the polished floors of the offices
    view.grass = [[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7]].some(o => BR.themeAt(Math.floor((px + o[0]) / SIDE), Math.floor((pz + o[1]) / SIDE), player.s) === Z.MEADOW) ? player.s - (near.town && near.k > 0 ? 1 : 0) : -1;
    world.here = player.s;
    view.open = player.under ? 0 : world.sea; view.wide = world.wide; view.openS = world.seaS; view.wideS = world.wideS; view.home = near.theme === Z.SEA ? 1 : near.town ? 2 : 0;   // what may lie on the horizon; which of them does, every point of the picture finds out for itself
    view.sunny = near.theme === Z.CAVE && near.sky ? { roof: player.s * RISE + (near.n > 1 ? (near.n - 1 - near.k) * RISE + near.lid : near.ceil), s: player.s, k: 0.07 } : null;
    player.ripples.forEach((r, i) => r && ring[i].set(r[0], r[1], r[2], r[3]));

    if (game.playing && !reduced) { tear -= dt; if (tear < 0) tear = 45 + Math.random() * 90; } view.glitch = game.playing && tear < 0.32 && opt.tape > 0.05 ? opt.tape : 0;   // the tape slips
    if (audio) try { audio.update(dt, t, player, { pool, lum, power: game.power, playing: game.playing, room: near, weather: sky }); } catch (e) { if ((audio.faults = (audio.faults || 0) + 1) < 4) console.error('sound: ' + e.message + ' ' + (e.stack || '')); }      // one sound less, and the report says which (a page opened from a folder is told nothing but 'Script error')
    player.events.length = 0; first = false;
    view.fade = game.jumping ? 0 : game.sink ? Math.max(0, view.fade - dt * 3.2) : Math.min(1, view.fade + dt * 2.5); con.frame();
    world.passage.aim(cam); view.render(t); desk.frame(t, dt); booth.step(dt, t); game.frames++;
  }
  game.step = step; game.spawn = spawn; game.snap = () => { first = true; };   // let the eyes adapt at once

  // ---- loading ---------------------------------------------------------------------------------
  // The rooms round the start are built by the helpers while the walls are still being painted, and the graphics card gets
  // its programs ready in the meantime
  function gather(budget) {
    world.update(player.x, player.z, player.s, view.patient ? -1 : budget, 1); const rooms = world.progress(player.x, player.z, player.s, 1), card = view.prepared(); OPENING.set('rooms', rooms); OPENING.set('card', card); return rooms >= 1 && card >= 1;
  }
  const breath = () => new Promise(r => { const t = setTimeout(r, 120); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); r(); })); });   // two frames, so that what has been said shows; in a hidden tab there are none
  // The first pictures are drawn before the button lets anybody in: that is when textures and rooms go over to the graphics card
  async function light() {
    const me = run; game.lighting = true; OPENING.set('first', 0); OPENING.last(); await breath(); view.warm();
    for (let i = 0; i < 3 && me === run && !game.manual; i++) { first = true; step(0.016); await view.drawn(); OPENING.set('first', i ? 0.9 : 0.8); }
    game.lighting = false; if (me !== run || game.manual) return; OPENING.set('first', 1); game.loaded = OPENING.done(); first = true; ready(true); BR.sounds.ahead();
  }

  // A controller cannot make the browser play sound: that takes a click or a key, whenever it comes
  const pad = game.pad = new BR.Pad(game, { play: () => { play(true); if (audio) for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { if (game.playing) audio.start(); }, { once: true }); }, pause, act: () => world.tickets.act(), turn: (x, y) => { player.yaw -= x * opt.sens; player.pitch = clamp(player.pitch - y * opt.sens * opt.tilt, -1.5, 1.5); } });
  let drawn = -1;
  function frame(now) {
    requestAnimationFrame(frame); if (lost) { last = now; return; }
    const raw = last ? now - last : 16; last = now; if (game.manual) return;
    if (!isReady) { if (!game.lighting && gather(30)) light(); return; } pad.step(Math.min(raw / 1000, 0.05));
    world.update(player.x, player.z, player.s, game.jumping ? 30 : game.playing ? 3 : 8); if (!game.jumping) world.passage.load(player, game.playing ? 3 : 8);
    if (game.jumping && !world.missing(player.x, player.z, player.s, 1)) { game.jumping = false; first = true; }
    if (!game.started && OPENING.shown()) { if (drawn === world.stats.built) return; drawn = world.stats.built; }   // behind the picture beside the menu there is only something to do when another room is finished
    if (game.playing) { adapt(raw); remember(Math.min(raw / 1000, 1)); }
    step(Math.min(raw / 1000, 0.05)); film.frame(game.playing, Math.min(raw / 1000, 1));
  }

  BR.tally.show($('tally'));
  (async () => {
    try {
      OPENING.set('scripts', 1); OPENING.set('walls', 0); await breath(); resize(); apply(); view.prepare(OPENING.recall('card', 3200)); const again = soon && kept && !there; if (again) { spawn(kept.seed, ['', 'bureau', 'metro'][kept.level], kept.at.slice()); $('resume').hidden = true; tell('The graphics card had stopped for a moment. You are where you were.'); } else spawn(seedText, placeKey, there); if (there || again) game.started = true; gather(4);
      const tex = await BR.makeTextures(view.renderer, f => { OPENING.set('walls', f * 0.99); gather(6); });
      while (view.prepared() < 1) { gather(6); await new Promise(r => setTimeout(r, 20)); }   // the sky is drawn next, and would have to wait for its program
      if (view.took) OPENING.keep('card', view.took); view.setTextures(tex); OPENING.set('walls', 1); game.booted = true; requestAnimationFrame(frame);
    } catch (e) { console.error(e); fail('Something went wrong while building the maze. The browser console has the details.'); }
  })();
});
