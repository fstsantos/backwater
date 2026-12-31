/* Telling whoever works on the game what is wrong: a picture with a note (P), a recording of what happens (R), or
   report('what is wrong') in the browser's console. Each makes one file in the downloads folder, with all it takes to
   stand in the same spot and see the same thing. Nothing is sent anywhere. Dropping such a file on the game goes there,
   and plays the recording if it holds one. */
'use strict';
BR.module(function (BR) {
  const $ = id => document.getElementById(id), body = document.body, n3 = v => Math.round(v * 1000) / 1000, n4 = v => Math.round(v * 10000) / 10000;
  const TRAIL = 20, LONGEST = 180, EVERY = 0.5;            // seconds of path always kept, longest recording, time between its stills
  // One frame of a path: time, step, feet x y z, storey, yaw, pitch, keys held (one bit each, in this order), swimming 1 + under water 2 + on the ground 4
  const KEYS = [['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown'], ['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight'], ['ShiftLeft', 'ShiftRight'], ['Space'], ['KeyC']];

  // Whatever goes wrong in the scripts is written down from the very start
  const log = [], tidy = s => String(s).replace(/(file|https?):\/\/[^\s)]*\/(js\/)/g, '$2').slice(0, 900);
  const keep = (kind, list) => { if (log.length >= 40) log.shift(); log.push([n3(performance.now() / 1000), kind, tidy(list.map(a => (a && a.stack) || a).join(' '))]); };
  for (const k of ['error', 'warn']) { const real = console[k].bind(console); console[k] = (...a) => { keep(k, a); real(...a); }; }
  addEventListener('error', e => keep('uncaught', [e.message, e.filename + ':' + e.lineno])); addEventListener('unhandledrejection', e => keep('rejected', [e.reason]));

  const dataURL = blob => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  BR.Desk = class {
    constructor(game) {
      this.game = game; this.trail = []; this.rec = null; this.film = null; this.asking = null; this.want = null; this.fps = 0;
      const h = v => BR.strSeed(v).toString(16).padStart(8, '0'); this.build = h(BR.shared.map(String).join('') + Object.values(BR.glsl).join('') + BR.Player + BR.World + BR.View);   // names this version of the game
      $('desk').addEventListener('submit', e => { e.preventDefault(); this.finish(true); }); $('deskNo').addEventListener('click', () => this.finish(false)); $('deskCopy').addEventListener('click', () => this.copy()); $('reportHere').addEventListener('click', () => this.picture());
      $('desk').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); this.finish(false); } else if (e.key === 'Enter' && !e.shiftKey && e.target === $('deskNote')) { e.preventDefault(); this.finish(true); } });
      addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) f.text().then(t => this.open(t)).catch(() => game.hint('That is not a Backwater report.')); });
      window.report = note => { this.picture(note === undefined ? '' : String(note)); return 'Making the report. It goes to your downloads folder.'; };
      window.record = note => { if (this.rec) { this.stop(note === undefined ? '' : String(note)); return 'Recording stopped. It goes to your downloads folder.'; } this.start(); return 'Recording. Do it again in the game, then come back and type record("what happened").'; };
      console.info('%cBackwater%c  Something wrong? In the game, press P for a picture with a note, or R to record what happens. Or type here:  report("what is wrong")', 'font-weight:bold', '');
    }

    // Where you are and everything around you that might matter
    state() {
      const { player: p, view: v, world: w, opt, seed } = this.game, r = p.room(), P = BR.PLACES[r.theme], gx = Math.floor(p.x / BR.CELL), gz = Math.floor(p.z / BR.CELL), c = v.camera, gl = v.renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info');
      return {
        app: 'Backwater', build: this.build, seed, level: BR.getLevel(), at: [n3(p.x), n3(p.y), n3(p.z), p.s, n4(p.yaw), n4(p.pitch)], place: BR.placeName(r), kind: r.town ? 'street' : P.key, floor: p.s + 1,
        camera: [c.position.x, c.position.y, c.position.z, c.rotation.y, c.rotation.x, c.rotation.z, c.fov, c.aspect].map(n4), body: { speed: [p.vx, p.vy, p.vz].map(n3), swimming: p.swim, underWater: p.under, onGround: p.onGround, wading: n3(p.wade), on: (p.here && p.here.on) || null },
        room: { kind: r.kind, cells: r.area, storeys: r.n, storey: r.k, light: r.light, cell: [gx, gz], edges: { west: BR.edgeW(gx, gz, p.s), east: BR.edgeW(gx + 1, gz, p.s), north: BR.edgeN(gx, gz, p.s), south: BR.edgeN(gx, gz + 1, p.s) } },
        weather: { kind: this.game.weather.kind, rain: n3(this.game.weather.rain), night: n3(this.game.weather.night), wet: n3(this.game.weather.wet) }, world: { chunks: w.chunks.size, waiting: w.pending.size, missing: w.missing(p.x, p.z, p.s, 2), helpers: w.crew.men.length }, picture: { framesPerSecond: Math.round(this.fps), exposure: n4(v.exposure), power: n3(this.game.power), size: [v.size.x, v.size.y], scale: v.scale, samples: v.samples, water: v.levels.map(n3) },
        options: Object.assign({}, opt), browser: navigator.userAgent, graphics: gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER), screen: [innerWidth, innerHeight, devicePixelRatio], log: log.slice(),
      };
    }
    // The address that leads back here
    link(d) { return 'seed=' + encodeURIComponent(d.seed) + (d.level ? '&place=' + ['', 'bureau', 'metro'][d.level] : '') + '&at=' + d.at.join(','); }

    // Called right after every frame is drawn, while the picture can still be read
    frame(t, dt) {
      const p = this.game.player, now = performance.now(); if (this.last) this.fps += (1000 / Math.max(1, now - this.last) - this.fps) * 0.05; this.last = now;
      if (this.game.playing) {
        let keys = 0; KEYS.forEach((k, i) => { if (k.some(c => p.keys.has(c))) keys |= 1 << i; }); const row = [n3(t), n4(dt), n3(p.x), n3(p.y), n3(p.z), p.s, n4(p.yaw), n4(p.pitch), keys, (p.swim ? 1 : 0) + (p.under ? 2 : 0) + (p.onGround ? 4 : 0)];
        this.trail.push(row); while (this.trail.length && t - this.trail[0][0] > TRAIL) this.trail.shift();
        const q = this.rec; if (q) {
          q.rows.push(row); const s = Math.floor(t - q.t0); if (s !== q.shown) { q.shown = s; $('rec').textContent = `Recording ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}. Press R to stop.`; }
          if (t >= q.next) { q.next = t + EVERY; const c = this.still(640, false); q.stills.push(new Promise(ok => c.toBlob(b => ok([n3(t - q.t0), b]), 'image/jpeg', 0.72))); }
          if (s >= LONGEST) this.stop();
        }
      }
      if (this.want) { const w = this.want; this.want = null; w(this.still(1920, true)); }
    }
    // The picture on the canvas, no wider than w, with a line under it that says where this is
    still(w, caption) {
      const src = this.game.view.renderer.domElement, k = Math.min(1, w / src.width), W = Math.round(src.width * k), H = Math.round(src.height * k), c = document.createElement('canvas'), g = c.getContext('2d'); let lines = [], f = 15;
      if (caption) { const d = this.state(), all = [`Backwater  ${this.link(d)}`, `${d.place}, floor ${d.floor}   build ${d.build}   ${new Date().toLocaleString()}`]; g.font = `${f}px monospace`; f = Math.max(9, Math.min(15, Math.floor(15 * (W - 20) / Math.max(...all.map(s => g.measureText(s).width))))); lines = all; }
      c.width = W; c.height = H + (lines.length ? lines.length * (f + 6) + 10 : 0); g.fillStyle = '#062022'; g.fillRect(0, 0, W, c.height); g.drawImage(src, 0, 0, W, H); g.font = `${f}px monospace`; g.fillStyle = '#f3e7b4'; g.textBaseline = 'top'; lines.forEach((s, i) => g.fillText(s, 10, H + 7 + i * (f + 6))); return c;
    }

    // ---- a picture -----------------------------------------------------------------------------
    // With a note it is saved at once; without one you are asked for it
    picture(note) {
      if (this.asking || this.want || !this.game.player) return; const back = this.game.playing;
      this.want = c => { const d = this.state(), url = c.toDataURL('image/jpeg', 0.92); d.trail = this.trail.slice(); if (note !== undefined) this.save(Object.assign(d, { type: 'picture', note }), [url]); else this.ask({ d, urls: [url], canvas: c, type: 'picture', back }); };
      if (!back) this.game.step(0.001);                    // nothing is being drawn while the game rests
    }
    // ---- a recording ---------------------------------------------------------------------------
    toggle() { if (this.rec) this.stop(); else this.start(); }
    start() { if (this.rec || this.asking) return; const t = this.game.time; this.rec = { t0: t, next: t, shown: -1, rows: [], stills: [], d: this.state(), before: this.trail.slice() }; $('rec').textContent = 'Recording. Press R to stop.'; body.classList.add('recording'); }
    async stop(note) {
      const q = this.rec; if (!q) return; this.rec = null; body.classList.remove('recording'); const back = this.game.playing; if (note === undefined) this.game.hold(true);
      const stills = await Promise.all(q.stills), urls = await Promise.all(stills.map(s => dataURL(s[1]))), end = this.state(), d = Object.assign(q.d, { trail: q.before, film: q.rows, times: stills.map(s => s[0]), end: { at: end.at, body: end.body, room: end.room, world: end.world, picture: end.picture }, log: log.slice() });
      if (note !== undefined || !urls.length) this.save(Object.assign(d, { type: 'recording', note: note || '' }), urls); else this.ask({ d, urls, type: 'recording', back });
    }

    // ---- the note ------------------------------------------------------------------------------
    ask(q) { this.asking = q; this.game.hold(true); $('deskPic').src = q.urls[q.urls.length - 1]; $('deskNote').value = ''; $('deskCopy').hidden = !q.canvas || !navigator.clipboard || !window.ClipboardItem; $('deskSave').textContent = q.type === 'picture' ? 'Save report' : 'Save recording'; $('desk').hidden = false; $('deskNote').focus(); }
    finish(ok) { const q = this.asking; if (!q) return; this.asking = null; $('desk').hidden = true; if (ok) this.save(Object.assign(q.d, { type: q.type, note: $('deskNote').value.trim() }), q.urls); this.game.hold(false, q.back); }
    copy() { const q = this.asking; if (!q || !q.canvas) return; q.canvas.toBlob(b => navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]).then(() => { $('deskCopy').textContent = 'Copied'; setTimeout(() => { $('deskCopy').textContent = 'Copy picture'; }, 1500); }).catch(() => { $('deskCopy').textContent = 'Could not copy'; }), 'image/png'); }

    save(d, urls) {
      const now = new Date(), two = v => String(v).padStart(2, '0'); d.made = now.toISOString(); const name = `backwater-report-${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}.html`;
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([this.page(d, urls)], { type: 'text/html' })); a.download = name; body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); this.saved = name; console.info(`Backwater: saved ${name} in the downloads folder.`); this.game.hint(`Saved in your downloads folder as ${name}`);
    }
    // One page that shows the report to people and carries it, word for word, for programs
    page(d, urls) {
      const film = d.type === 'recording' && urls.length > 1, facts = Object.assign({}, d); for (const k of ['trail', 'film', 'times', 'note', 'log', 'app']) delete facts[k];
      return `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>Backwater report</title><style>body{margin:0 auto;padding:1.5rem;max-width:75rem;font:16px/1.5 Helvetica,Arial,sans-serif;background:#062022;color:#e6f2f0}h1{font-size:1.5rem;color:#f3e7b4;white-space:pre-wrap}img{display:block;max-width:100%}input{width:100%}pre{white-space:pre-wrap;font-size:.8rem;color:#a9d3cf}</style></head><body>
<h1>${esc(d.note || 'No note')}</h1><p>${esc(d.place)}, floor ${d.floor}. ${d.type === 'recording' ? `A recording of ${Math.round(d.film.length ? d.film[d.film.length - 1][0] - d.film[0][0] : 0)} seconds. ` : ''}${esc(new Date(d.made).toLocaleString())}. Go there: <code>index.html?${esc(this.link(d))}</code>, or drop this file on the game.</p>
${film ? `<img id="f" src="${urls[0]}" alt="Recording"><input id="r" type="range" min="0" max="${urls.length - 1}" value="0" aria-label="Moment"><p id="t">0.0 s</p><script id="stills" type="application/json">${JSON.stringify(urls)}</script><script>var S=JSON.parse(document.getElementById('stills').textContent),T=${JSON.stringify(d.times)};document.getElementById('r').oninput=function(){document.getElementById('f').src=S[this.value];document.getElementById('t').textContent=T[this.value].toFixed(1)+' s'}</script>` : `<img src="${urls[0] || ''}" alt="The spot">`}
<pre>${esc(JSON.stringify(facts, null, 1))}</pre>${d.log.length ? `<pre>${esc(d.log.map(l => l.join('  ')).join('\n'))}</pre>` : ''}
<script id="report" type="application/json">${JSON.stringify(d).replace(/</g, '\\u003c')}</script></body></html>`;
    }

    // ---- back to where a report was made --------------------------------------------------------
    open(text) { const m = String(text).match(/<script id="report" type="application\/json">([\s\S]*?)<\/script>/), d = JSON.parse(m ? m[1] : text); if (d.app !== 'Backwater') throw new Error('not a report'); this.visit(d); return d; }
    visit(d) { this.film = null; this.game.spawn(d.seed, ['', 'bureau', 'metro'][d.level || 0], d.at); if (d.weather) this.game.weather.set(d.weather.kind, false); this.game.started = true; if (d.film && d.film.length > 1) this.film = { rows: d.film, i: 0, t: d.film[0][0] }; this.game.hint(d.note || 'Here it is.'); }
    // Moves the player along a recording. Physics stays out of it: this is what was, not what would be
    play(dt) { const f = this.film, R = f.rows; f.t += dt; while (f.i + 1 < R.length && R[f.i + 1][0] <= f.t) f.i++; this.pose(R[f.i]); if (f.i + 1 >= R.length) { f.i = 0; f.t = R[0][0]; } }
    pose(q) { const p = this.game.player; p.x = q[2]; p.y = q[3]; p.z = q[4]; p.s = q[5]; p.yaw = q[6]; p.pitch = q[7]; p.vx = p.vy = p.vz = 0; p.ground(p.x, p.z, p.here); }
  };
});
