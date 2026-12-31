/* The booth for photographs in the public offices. Whoever uses it is photographed four times, by the camera behind its dark
   window: these are real pictures of what is in front of it. There is a stool, and a curtain */
'use strict';
BR.module(function (BR) {
  const { RISE, clamp } = BR, $ = id => document.getElementById(id), DUE = [1.1, 1.95, 2.8, 3.65], OUT = 5.6, STAY = 16, W = 150, H = 178;      // seconds from the button to each picture, until the strip drops out, how long it is shown; the size of one picture

  BR.Booth = class {
    constructor(game) { this.game = game; this.q = null; this.t = 0; this.n = 0; this.last = -9; this.left = 0; this.roll = null; }
    cue(kind) { this.game.view && this.game.world.metro.cues.push({ kind, x: this.q.x, z: this.q.z }); }
    // q: the booth, where it stands (x, z), its storey, how it is turned
    start(q) { if (this.q) { this.game.hint('Sit still.'); return; } this.q = q; this.t = 0; this.n = 0; this.last = -9; this.roll = document.createElement('canvas'); this.roll.width = W + 20; this.roll.height = (H + 8) * 4 + 12; const g = this.roll.getContext('2d'); g.fillStyle = '#f1efe6'; g.fillRect(0, 0, this.roll.width, this.roll.height); this.cue('press'); this.game.hint('Four pictures. Look at the red lamp.'); }
    stop() { this.q = null; this.last = -9; $('flash').style.opacity = 0; }
    // One look through its window, in the very frame in which the flash hides everything else
    snap(i, time) {
      const V = this.game.view, c = V.camera, q = this.q, a = q.a, cs = Math.cos(a), sn = Math.sin(a), keep = [c.fov, V.exposure, V.annex, V.fade, V.glitch, V.tape, V.yaw, V.pitch], x = -0.163, z = [0, 0.004, -0.004, 0.002][i]; c.position.set(q.x + x * cs + z * sn, q.s * RISE + 1.262, q.z - x * sn + z * cs); c.rotation.set(-0.36 + [0, 0.012, -0.010, 0.02][i], a - Math.PI / 2 + [0, 0.012, 0.02, -0.014][i], [0, 0.01, -0.008, 0.004][i]); c.fov = 74; c.updateProjectionMatrix();
      V.exposure = clamp(V.exposure * 1.15, 0.2, 1.2); V.annex = null; V.fade = 1; V.glitch = V.tape = 0; V.yaw = c.rotation.y; V.pitch = c.rotation.x; V.render(time); const s = V.renderer.domElement, h = s.height, w = Math.min(s.width, h * W / H), g = this.roll.getContext('2d'), y = 10 + i * (H + 8); g.filter = 'saturate(.55) contrast(1.12) brightness(1.06) sepia(.16)'; g.drawImage(s, (s.width - w) / 2, 0, w, h, 10, y, W, H); g.filter = 'none';
      [c.fov, V.exposure, V.annex, V.fade, V.glitch, V.tape, V.yaw, V.pitch] = keep; c.updateProjectionMatrix();
    }
    step(dt, time) {
      const el = $('strip'); if (this.left > 0 && (this.left -= dt) <= 0) el.classList.remove('on'); if (!this.q) return; const G = this.game, calm = G.world.calm; if (BR.getLevel() !== 1 || !G.playing && this.n < 4) { this.stop(); return; } this.t += dt;
      if (this.n < 4 && this.t >= DUE[calm ? 3 : this.n]) { if (calm) while (this.n < 4) this.snap(this.n++, time); else this.snap(this.n++, time); this.last = this.t; this.cue('flash'); if (this.n === 4) this.printed = false; }
      const f = clamp(1 - (this.t - this.last) / 0.30, 0, 1); $('flash').style.background = calm ? '#0b0a06' : '#fff'; $('flash').style.opacity = this.t - this.last < 0.02 ? 1 : f * f; if (this.n === 4 && !this.printed && this.t > DUE[3] + 0.7) { this.printed = true; this.cue('slip'); }
      if (this.t > OUT) { el.replaceChildren(this.roll); el.classList.add('on'); this.left = STAY; G.hint('There is nobody in them.'); this.stop(); }
    }
  };
}, false);
