/* Everything you hear, synthesised live: lamp hum, water, footsteps, far-off incidents, and the routing that
   carries each song through the corridors to wherever you are. */
'use strict';
BR.module(function (BR) {
  const { Rng, CELL, CHUNK, RISE, Z, clamp } = BR;
  const SONGS = 0.38;                                    // overall song level behind the menu's Songs slider
  const STEPS = 0.42, WET = 0.55;                        // how loud your own steps and landings are, and your own splashing about
  const DEEP = 0.50;                                     // how loud it is under water
  const REACH = 38;                                      // metres of corridor after which a song is gone

  BR.Audio = class {
    constructor(world) { this.world = world; this.ctx = null; this.vol = 0.8; this.mus = 1; this.voices = new Map(); this.fields = new Map(); this.rng = new Rng(Date.now() >>> 0); this.nextFar = 20; this.nextDrip = 3; this.tMus = 0; this.pool = 0; }

    start() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
        try { this.ctx = new AC({ latencyHint: 'interactive' }); this.graph(); } catch (e) { console.error(e); this.ctx = null; return; }
      }
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
      this.duck(false);
    }
    volume(v, m) { this.vol = v; this.mus = m; if (this.ctx) { this.set(this.master.gain, this.ducked ? 0 : v * v * 1.5, 0.1); this.set(this.bMus.gain, m * SONGS, 0.1); } }
    duck(on) { this.ducked = on; if (!this.ctx) return; this.set(this.master.gain, on ? 0 : this.vol * this.vol * 1.5, on ? 0.12 : 0.5); clearTimeout(this.susp); if (on) this.susp = setTimeout(() => this.ducked && this.ctx.suspend(), 900); }
    reset() { for (const v of this.voices.values()) this.stop(v); this.voices.clear(); this.fields.clear(); }
    set(p, v, tau) { p.setTargetAtTime(v, this.ctx.currentTime, tau || 0.08); }

    // ---- plumbing ------------------------------------------------------------------------------
    gain(v, ...to) { const g = this.ctx.createGain(); g.gain.value = v; to.forEach(t => g.connect(t)); return g; }
    filt(type, f, q, to) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (to) b.connect(to); return b; }
    impulse(sec, bright, early) {
      const c = this.ctx, n = Math.floor(sec * c.sampleRate), b = c.createBuffer(2, n, c.sampleRate), r = new Rng(9);
      for (let ch = 0; ch < 2; ch++) {
        const d = b.getChannelData(ch); let y = 0, e = 0;
        for (let i = 0; i < n; i++) { const t = i / n, a = Math.pow(1 - t, 1.5) * Math.exp(-t * 5.2), k = bright * Math.exp(-t * 2.6) + 0.03; y += (r.f() * 2 - 1 - y) * k; d[i] = y * a / Math.sqrt(k); e += d[i] * d[i]; }
        for (let j = 0; j < early; j++) { const i = Math.floor((0.008 + r.f() * 0.075) * c.sampleRate); d[i] += (r.f() - 0.5) * 6 / (1 + j * 0.3); e += 1; }
        const g = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) d[i] *= g;
      }
      return b;
    }
    loop(sec, fn) {                                         // fills a buffer and crossfades its ends
      const c = this.ctx, sr = c.sampleRate, n = Math.floor(sec * sr), x = Math.floor(sr * 0.5), raw = new Float32Array(n + x); fn(raw, sr);
      const b = c.createBuffer(1, n, sr), d = b.getChannelData(0); d.set(raw.subarray(0, n)); for (let i = 0; i < x; i++) { const t = i / x; d[i] = raw[i] * Math.sqrt(t) + raw[n + i] * Math.sqrt(1 - t); }
      return b;
    }
    playLoop(buf, to) { const s = this.ctx.createBufferSource(), g = this.gain(0, to); s.buffer = buf; s.loop = true; s.connect(g); s.start(); g.src = s; return g; }

    graph() {
      const c = this.ctx, comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.25; comp.connect(c.destination); this.out = comp;   // film.js listens here as well
      this.master = this.gain(0, comp); this.ear = this.filt('lowpass', 20000, 0.4, this.master);
      this.bAmb = this.gain(1, this.ear); this.bSfx = this.gain(1, this.ear); this.bMus = this.gain(this.mus * SONGS, this.ear);
      const verb = (buf, g) => { const v = c.createConvolver(); v.normalize = false; v.buffer = buf; const i = this.gain(g, v); v.connect(this.ear); return i; };
      this.vOffice = verb(this.impulse(1.1, 0.35, 14), 1); this.vPool = verb(this.impulse(4.6, 0.6, 22), 0);
      this.wet = this.gain(1, this.vOffice, this.vPool); this.wetMus = this.gain(1, this.wet);
      const r = new Rng(3), nb = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = r.f() * 2 - 1;

      // Steps in grass: the dull weight of a heel and then of the toes, and over it the blades, each a tiny crackle of its own
      { const r = new Rng(41); this.turf = Array.from({ length: 8 }, () => {
        const sr = c.sampleRate, b = c.createBuffer(1, Math.floor(sr * 0.42), sr), d = b.getChannelData(0), n = d.length, toe = 0.09 + r.f() * 0.04, heavy = 0.8 + r.f() * 0.4;
        const low = new Float32Array(n); for (const [t0, a, tau, f, v] of [[0.004, 0.007, 0.028, 230, 1], [toe, 0.014, 0.036, 270, 0.26]]) { const k = 1 - Math.exp(-6.283 * f * (0.85 + r.f() * 0.3) / sr), s = Math.floor(t0 * sr); let p = 0, q = 0; for (let i = s; i < n; i++) { const t = (i - s) / sr; p += ((r.f() * 2 - 1) - p) * k; q += (p - q) * k; low[i] += q * v * heavy * Math.min(1, t / a) * Math.exp(-Math.max(0, t - a) / tau); } }
        const bend = new Float32Array(n); { let p = 0, q = 0, e = 0, w = 0; for (let i = 0; i < n; i++) { const t = i / sr, x = r.f() * 2 - 1; p += (x - p) * 0.11; q += (p - q) * 0.035; if (i % 90 === 0) w = Math.pow(r.f(), 2); e += (w - e) * 0.02; bend[i] = (p - q) * e * (Math.exp(-Math.pow((t - 0.050) / 0.042, 2)) + 0.3 * Math.exp(-Math.pow((t - toe - 0.03) / 0.045, 2))); } }   // damp stalks giving way
        const blades = new Float32Array(n), count = 55 + r.int(35), bell = () => (r.f() + r.f() + r.f()) / 1.5 - 1;
        for (let g = 0; g < count; g++) {
          const heel = r.f() < 0.62, t0 = heel ? 0.055 + bell() * 0.055 : toe + 0.045 + bell() * 0.095, s = Math.max(0, Math.floor(t0 * sr)), f = 900 * Math.pow(5.2, r.f()), len = Math.floor((0.0015 + 0.006 * r.f() * r.f()) * sr), v = (heel ? 1 : 0.42) * (0.12 + 0.6 * Math.pow(r.f(), 2.5)), w = 6.283 * f / sr, R0 = Math.exp(-w / (2 * (0.9 + r.f() * 1.3))), a1 = 2 * R0 * Math.cos(w), a2 = -R0 * R0, m = (1 - R0) * 1.6; let y1 = 0, y2 = 0;
          for (let i = 0; i < len * 4 && s + i < n; i++) { const y = (i < len * 2 ? (r.f() * 2 - 1) * m : 0) + a1 * y1 + a2 * y2; y2 = y1; y1 = y; blades[s + i] += y * v * Math.min(1, i / 12) * Math.exp(-i / len); }
        }
        const level = (x, v) => { let e = 0; for (const q of x) e += q * q; e = v / Math.sqrt(e / n + 1e-12); for (let i = 0; i < n; i++) d[i] += x[i] * e; }; level(low, 0.0085); level(bend, 0.0085); level(blades, 0.0095);
        let z = 0; for (let i = 0; i < n; i++) { z += (d[i] - z) * 0.62; d[i] = 0.065 * Math.tanh(z / 0.065) * Math.min(1, (n - i) / (sr * 0.05)); }   // nothing in a lawn is as bright as hiss
        return b;
      }); }

      // fluorescent ballast: mains harmonics plus a rasp gated by the mains
      const hum = this.loop(4, (d, sr) => {
        const H = []; for (let k = 1; k <= 26; k++) H.push([60 * k * 6.283185 / sr, (k % 2 ? 0.10 : 1) * Math.pow(k, -0.85) * (0.6 + 0.8 * r.f()) * (k > 8 && k < 18 ? 1.5 : 1), r.f() * 6.28]);
        for (let i = 0; i < d.length; i++) { let v = 0; for (const h of H) v += Math.sin(i * h[0] + h[2]) * h[1]; const gate = Math.pow(Math.abs(Math.sin(i * 60 * 3.14159 * 2 / sr)), 6); d[i] = v * 0.10 + (r.f() - 0.5) * gate * 0.13; }
      });
      this.humPan = c.createPanner(); this.humPan.panningModel = 'HRTF'; this.humPan.distanceModel = 'linear'; this.humPan.rolloffFactor = 0; this.humPan.connect(this.bAmb);
      this.gHum = this.playLoop(hum, this.filt('highpass', 90, 0.5, this.humPan));
      const air = this.loop(9, (d) => { let a = 0, b = 0; for (let i = 0; i < d.length; i++) { const w = r.f() * 2 - 1; a += (w - a) * 0.012; b += (a - b) * 0.05; d[i] = b * 6 * (0.8 + 0.2 * Math.sin(i / d.length * 12.566)); } });
      this.gAir = this.playLoop(air, this.bAmb);
      const lap = this.loop(14, (d, sr) => {
        let a = 0, b = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, e = Math.pow(0.5 + 0.5 * Math.sin(t * 1.9 + Math.sin(t * 0.7) * 2), 3) * 0.7 + Math.pow(0.5 + 0.5 * Math.sin(t * 2.7 + 1 + Math.sin(t * 0.43) * 3), 4) * 0.5; const w = r.f() * 2 - 1; a += (w - a) * 0.10; b += (a - b) * 0.02; d[i] = (a - b) * e * 0.32; }
        for (let j = 0; j < 90; j++) { const t0 = r.f() * (d.length / sr - 0.2), f = 260 + r.f() * 620, L = 0.03 + r.f() * 0.07, v = 0.02 + r.f() * 0.07, s = Math.floor(t0 * sr), n = Math.floor(L * sr); let p = 0; for (let i = 0; i < n; i++) { const q = i / n; p += 6.283 * f * (1 + q * 0.9) / sr; d[s + i] += Math.sin(p) * v * Math.sin(Math.PI * Math.min(1, q * 6) * 0.5) * (1 - q); } }
      });
      this.gLap = this.playLoop(lap, this.gain(1, this.bAmb, this.gain(0.35, this.wet)));
      // A trolley at a walk: four hard little wheels on concrete, one of them no longer round, and the wires of the basket that rattle along
      const roll = this.loop(6, (d, sr) => {
        const r = new Rng(47), lp = f => 1 - Math.exp(-6.283 * f / sr), k1 = lp(260), k2 = lp(70), k3 = lp(2300), k4 = lp(700); let a = 0, b = 0, h = 0, e = 0, g = 0, w = 0.5, m = 0.5, q = 0.5, n = 0.5;
        for (let i = 0; i < d.length; i++) { const x = r.f() * 2 - 1, t = i / sr, turn = t * 7.2; a += (x - a) * k1; b += (a - b) * k1; h += (b - h) * k2; e += (x - e) * k3; g += (e - g) * k4; if (i % 90 === 0) w = r.f() * r.f(); m += (w - m) * 0.02; if (i % 2600 === 0) q = r.f(); n += (q - n) * 0.0006; const lame = Math.pow(0.5 + 0.5 * Math.sin(6.283 * turn), 6); d[i] = (b - h) * (0.45 + 0.7 * lame) * 0.42 + (e - g) * (0.10 + 1.0 * m + 0.10 * lame) * (0.55 + 0.5 * n) * 0.62; }
        const ring = (t0, f, tau, v) => { const s = Math.floor(t0 * sr), l = Math.min(d.length - s, Math.floor(tau * 6 * sr)); let p = r.f() * 6.28; for (let i = 0; i < l; i++) { p += 6.283 * f / sr; d[s + i] += Math.sin(p) * v * Math.min(1, i / 30) * Math.exp(-i / sr / tau); } }, T = d.length / sr;
        for (let i = 0; i < 260; i++) { const t0 = r.f() * (T - 0.2), v = 0.034 * Math.pow(r.f(), 2.2) + 0.003; for (const f of [1870, 2690, 3420, 4380]) if (r.f() < 0.6) ring(t0 + r.f() * 0.003, f * (0.96 + r.f() * 0.08), 0.010 + r.f() * 0.030, v * (f < 3000 ? 1 : 0.6)); }
        for (let i = 0; i < T * 7.2 - 1; i++) ring((i + 0.25) / 7.2 + r.f() * 0.006, 230 + r.f() * 90, 0.010, 0.016 + 0.014 * r.f());   // the flat spot of the lame wheel
        let s = 0; for (const x of d) s += x * x; s = 0.040 / Math.sqrt(s / d.length); for (let i = 0; i < d.length; i++) d[i] *= s;
      });
      this.rollPan = c.createPanner(); this.rollPan.panningModel = 'HRTF'; this.rollPan.distanceModel = 'linear'; this.rollPan.rolloffFactor = 0; this.rollPan.connect(this.bSfx);
      this.rollLow = this.filt('lowpass', 5000, 0.4, this.rollPan); this.rollLow.connect(this.gain(0.16, this.wet)); this.gRoll = this.playLoop(roll, this.rollLow);
      // Water, from its bubbles: each rings like a small bell that goes flat, the bigger the deeper, a little sharper as it nears the surface
      { const r = new Rng(43), bubbles = (d, sr, count, when, lo, hi, v) => {
          for (let j = 0; j < count; j++) {
            const q = lo * Math.pow(hi / lo, Math.pow(r.f(), 1.6)), f = 3 / q, damp = 0.13 / q + 0.0072 * Math.pow(q, -1.5), a = v * Math.pow(q / hi, 0.9) * (0.15 + 0.85 * Math.pow(r.f(), 3)), rise = r.f() < 0.4 ? 0.1 * r.f() : 0, s = Math.floor(when(j / count) * sr), n = Math.min(d.length - s, Math.floor(6 / damp * sr)); let p = 0;
            if (s >= 0) for (let i = 0; i < n; i++) { const t = i / sr; p += 6.283 * f * (1 + rise * damp * t) / sr; d[s + i] += Math.sin(p) * a * Math.min(1, i / 20) * Math.exp(-damp * t); }
          }
        }, make = (sec, fn) => { const b = c.createBuffer(1, Math.floor(sec * c.sampleRate), c.sampleRate); fn(b.getChannelData(0), c.sampleRate); return b; };
        const deep = this.loop(16, (d, sr) => {              // the dull weight of water all around, never quite still; no tone in it
          let a = 0, b = 0, h = 0, e = 0, g = 0; const T = d.length / sr, lp = f => 1 - Math.exp(-6.283 * f / sr), k1 = lp(210), k2 = lp(55), k3 = lp(620), k4 = lp(280);
          for (let i = 0; i < d.length; i++) { const t = i / sr, x = r.f() * 2 - 1; a += (x - a) * k1; b += (a - b) * k1; h += (b - h) * k2; e += (x - e) * k3; g += (e - g) * k4; d[i] = (b - h) * (0.75 + 0.25 * Math.sin(t * 6.283 * 3 / 16) * Math.sin(t * 6.283 * 2 / 16 + 1)) + (e - g) * 0.05 * (0.6 + 0.4 * Math.sin(t * 6.283 * 5 / 16 + 2)); }
          bubbles(d, sr, 16, () => r.f() * (T - 0.3), 0.004, 0.011, 0.05);
        });
        this.gDeep = this.playLoop(deep, this.master);
        // Going in: a soft blow, foam that thins out, and the air that was dragged down coming up again
        this.plunge = [0, 1, 2].map(() => make(2.2, (d, sr) => {
          let a = 0, b = 0, e = 0, g = 0, w = 0, m = 0; const lp = f => 1 - Math.exp(-6.283 * f / sr), k = lp(170), k3 = lp(1500), k4 = lp(330);
          for (let i = 0; i < d.length; i++) { const t = i / sr, x = r.f() * 2 - 1; a += (x - a) * k; b += (a - b) * k; e += (x - e) * k3; g += (e - g) * k4; if (i % 160 === 0) w = r.f(); m += (w - m) * 0.012; d[i] = b * 2.0 * Math.min(1, t / 0.012) * Math.exp(-t / 0.11) + (e - g) * (0.35 + 1.1 * m) * (0.50 * Math.min(1, t / 0.02) * Math.exp(-t / 0.12) + 0.10 * Math.min(1, t / 0.15) * Math.exp(-t / 0.42)); }
          bubbles(d, sr, 210, () => 0.03 - Math.log(1 - 0.985 * r.f()) * 0.30, 0.0012, 0.0095, 0.10);
        }));
        this.trail = [0, 1, 2].map(() => make(1.9, (d, sr) => bubbles(d, sr, 46, u => 0.02 + u * u * 1.4 + r.f() * 0.08, 0.0025, 0.011, 0.20)));   // air rising past the ears
        // Legs in water. flow: water pushed aside, a band of noise between f0 and f1 that swirls; even: brings a sound to a level and rounds off its peaks
        const flow = (d, sr, f0, f1, v, env) => { let a = 0, b = 0, e = 0, w = 0, m = 0.5; const k0 = 1 - Math.exp(-6.283 * f0 / sr), k1 = 1 - Math.exp(-6.283 * f1 / sr); for (let i = 0; i < d.length; i++) { a += ((r.f() * 2 - 1) - a) * k1; b += (a - b) * k1; e += (b - e) * k0; if (i % 420 === 0) w = r.f(); m += (w - m) * 0.004; d[i] += (b - e) * (0.45 + 1.1 * m) * v * env(i / sr); } };
        const swell = (t0, up, down) => t => (t < t0 ? Math.exp(-Math.pow((t - t0) / up, 2)) : Math.exp(-Math.pow((t - t0) / down, 2)));
        const even = (d, sr, v) => { const n = Math.floor(sr * 0.12); let top = 1e-9; for (let i = 0; i + n <= d.length; i += n >> 1) { let e = 0; for (let j = i; j < i + n; j++) e += d[j] * d[j]; top = Math.max(top, e / n); } const k = v / Math.sqrt(top), c = v * 3.2; for (let i = 0; i < d.length; i++) d[i] = c * Math.tanh(d[i] * k / c) * Math.min(1, (d.length - i) / (sr * 0.06)); };
        const many = (n, sec, v, fn) => Array.from({ length: n }, () => make(sec, (d, sr) => { fn(d, sr); even(d, sr, v); }));
        // ankle-deep: the foot goes in, the water closes behind it, and a few drops fall off as it comes out
        this.shallow = many(6, 0.8, 0.045, (d, sr) => { const out = 0.30 + r.f() * 0.10; flow(d, sr, 260, 1000, 1, swell(0.030, 0.014, 0.045)); flow(d, sr, 300, 1700, 0.34, swell(0.12 + r.f() * 0.04, 0.05, 0.13)); flow(d, sr, 500, 2000, 0.10, swell(out, 0.06, 0.08)); bubbles(d, sr, 26, () => 0.03 - Math.log(1 - 0.95 * r.f()) * 0.075, 0.0014, 0.0060, 0.055); bubbles(d, sr, 9, () => out + r.f() * 0.26, 0.0010, 0.0026, 0.030); });
        // up to the waist: no splash at all, only the weight of it moving round you
        this.waist = many(6, 1.1, 0.045, (d, sr) => { const at = 0.24 + r.f() * 0.06; flow(d, sr, 110, 430, 1, swell(at, 0.12, 0.24)); flow(d, sr, 350, 1100, 0.16, swell(at + 0.08, 0.10, 0.22)); bubbles(d, sr, 11, () => at - 0.05 + r.f() * 0.5, 0.0030, 0.0090, 0.030); });
        this.stroke = many(4, 1.7, 0.045, (d, sr) => { const at = 0.42 + r.f() * 0.08; flow(d, sr, 130, 520, 1, swell(at, 0.20, 0.38)); flow(d, sr, 420, 1500, 0.20, swell(at + 0.05, 0.16, 0.30)); bubbles(d, sr, 20, () => at - 0.1 + r.f() * 0.8, 0.0022, 0.0085, 0.034); });
        // both feet into a paddling pool: a slap, the water thrown up against the sides, and what comes down again as drops
        this.paddle = many(4, 1.5, 0.075, (d, sr) => { const back = 0.17 + r.f() * 0.05; flow(d, sr, 330, 2700, 1, swell(0.016, 0.007, 0.060)); flow(d, sr, 120, 520, 0.85, swell(0.045, 0.020, 0.095)); flow(d, sr, 420, 2100, 0.42, swell(back, 0.050, 0.12)); flow(d, sr, 380, 1500, 0.16, swell(back + 0.33, 0.09, 0.16)); bubbles(d, sr, 44, () => 0.03 - Math.log(1 - 0.96 * r.f()) * 0.10, 0.0012, 0.0070, 0.075); bubbles(d, sr, 38, () => 0.16 - Math.log(1 - 0.95 * r.f()) * 0.24, 0.0009, 0.0028, 0.060); });
        // The joints of a swing: rust that sticks and slips, faster in the middle of the turn, heard through the tubes of the frame
        const creak = back => (d, sr) => {
          const F = [560, 990, 1630, 2380, 3300].map(f => f * (back ? 0.90 : 1.07) * (0.97 + r.f() * 0.06)), Qs = [8, 11, 13, 12, 9], G = [0.50, 0.90, 1.15, 0.95, 0.50], y1 = [0, 0, 0, 0, 0], y2 = [0, 0, 0, 0, 0], T = 0.46 + r.f() * 0.12; let next = 0.02, hit = 0, C = null;
          for (let i = 0; i < d.length; i++) {
            const t = i / sr, x = clamp((t - 0.02) / T, 0, 1); if (t >= next && x < 1) { hit = (0.35 + 0.65 * r.f()) * Math.pow(Math.sin(Math.PI * x), 0.7); next = t + (0.86 + r.f() * 0.28) / ((back ? 58 : 74) * (0.55 + 0.75 * Math.sin(Math.PI * x))); }
            if (i % 64 === 0) C = F.map((f, k) => { const w = 6.283 * f * (0.97 + 0.07 * Math.sin(Math.PI * x)) / sr, R0 = Math.exp(-w / (2 * Qs[k])); return [2 * R0 * Math.cos(w), -R0 * R0, 1 - R0]; });
            const e = (r.f() * 2 - 1) * hit; hit *= 0.978; let s = 0; for (let k = 0; k < 5; k++) { const y = e * C[k][2] + C[k][0] * y1[k] + C[k][1] * y2[k]; y2[k] = y1[k]; y1[k] = y; s += y * G[k]; } d[i] = s + e * 0.02;
          }
        };
        this.creaky = [0, 1].map(back => many(5, 0.75, 0.05, creak(back)));
        // out again: it runs off your clothes, then drips
        this.drain = many(3, 2.4, 0.045, (d, sr) => { flow(d, sr, 350, 1800, 1, swell(0.10, 0.05, 0.26)); flow(d, sr, 700, 2600, 0.12, swell(0.35, 0.2, 0.6)); bubbles(d, sr, 70, () => 0.05 - Math.log(1 - 0.97 * r.f()) * 0.60, 0.0009, 0.0036, 0.060); });
      }
      this.volume(this.vol, this.mus);
    }

    // ---- small synth vocabulary ----------------------------------------------------------------
    burst(out, t, o) {                                      // filtered noise with an envelope; f may glide to f2
      const s = this.ctx.createBufferSource(), g = this.gain(0, out), f = this.filt(o.type || 'bandpass', o.f, o.q || 0.8, g); s.buffer = this.noise; s.loop = true; s.connect(f);
      const a = o.a || 0.003; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.v, t + a); g.gain.setTargetAtTime(0, t + a + (o.hold || 0), o.tau); if (o.f2) { f.frequency.setValueAtTime(o.f, t); f.frequency.exponentialRampToValueAtTime(o.f2, t + (o.glide || o.tau * 3)); }
      s.start(t, Math.random() * 1.5); s.stop(t + a + (o.hold || 0) + o.tau * 7);
    }
    tone(out, t, o) {
      const s = this.ctx.createOscillator(), g = this.gain(0, out); s.type = o.type || 'sine'; s.frequency.setValueAtTime(o.f, t); if (o.f2) s.frequency.exponentialRampToValueAtTime(o.f2, t + (o.glide || o.tau * 2));
      const a = o.a || 0.002; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.v, t + a); g.gain.setTargetAtTime(0, t + a + (o.hold || 0), o.tau); s.connect(g); s.start(t); s.stop(t + a + (o.hold || 0) + o.tau * 7); return s;
    }
    play(set, out, t, v, rate) { const s = this.ctx.createBufferSource(); set.last = ((set.last || 0) + 1 + this.rng.int(set.length - 1)) % set.length; s.buffer = set[set.last]; s.playbackRate.value = (rate || 1) * (0.94 + this.rng.f() * 0.12); s.connect(this.gain(v, out)); s.start(t); }
    bloop(out, t, f, v) { this.tone(out, t, { f, f2: f * 1.9, glide: 0.07, v, tau: 0.03, a: 0.004 }); }

    // ---- the player's own noises ---------------------------------------------------------------
    body(kind, p, deep) {                                  // deep: how far up your legs the water comes, in metres
      const t = this.ctx.currentTime + 0.005, r = this.rng, j = () => 0.85 + r.f() * 0.3, own = { carpet: STEPS * 0.63, tile: STEPS, stone: STEPS, grass: STEPS, rubber: STEPS, sheet: STEPS, bin: STEPS, wade: WET, swim: WET, splash: WET, paddle: WET, emerge: WET }[kind] || 1, out = this.gain(0.75 * own, this.bSfx, this.gain(kind === 'carpet' || kind === 'grass' ? 0.10 : own === WET ? 0.22 : 0.42, this.wet));
      if (kind === 'carpet') { this.burst(out, t, { type: 'lowpass', f: 420 * j(), v: 0.17 * p, tau: 0.035, a: 0.008 }); this.tone(out, t, { f: 82 * j(), f2: 48, v: 0.16 * p, tau: 0.035 }); this.burst(out, t + 0.03, { type: 'highpass', f: 2600, v: 0.012 * p, tau: 0.04, a: 0.02 }); }
      else if (kind === 'tile') { this.burst(out, t, { f: 1900 * j(), q: 1.4, v: 0.3 * p, tau: 0.012 }); this.burst(out, t, { type: 'lowpass', f: 600, v: 0.24 * p, tau: 0.025 }); this.tone(out, t, { f: 125 * j(), f2: 70, v: 0.18 * p, tau: 0.03 }); this.burst(out, t + 0.07, { f: 2600 * j(), q: 2, v: 0.035 * p, tau: 0.014 }); }
      else if (kind === 'stone') { this.burst(out, t, { type: 'lowpass', f: 900 * j(), v: 0.26 * p, tau: 0.022 }); this.tone(out, t, { f: 96 * j(), f2: 58, v: 0.24 * p, tau: 0.034 }); this.burst(out, t + 0.02, { f: 3100 * j(), q: 0.8, v: 0.055 * p, tau: 0.035, a: 0.012 }); this.burst(out, t + 0.08, { f: 1500 * j(), q: 1.5, v: 0.03 * p, tau: 0.02 }); }
      else if (kind === 'grass') {                           // never the same step twice running; a run is firmer and a little brighter
        const n = this.turf.length, s = this.ctx.createBufferSource(); this.tread = ((this.tread || 0) + 1 + r.int(n - 1)) % n; s.buffer = this.turf[this.tread]; s.playbackRate.value = (0.9 + r.f() * 0.18) * (p > 0.8 ? 1.07 : 1);
        s.connect(this.filt('lowpass', p > 0.8 ? 6200 : 4300, 0.5, this.gain(Math.min(p, 1.8) * 0.40 * j(), out))); s.start(t);
      }
      else if (kind === 'sheet') { this.burst(out, t, { type: 'lowpass', f: 420 * j(), v: 0.377 * p, tau: 0.030 }); this.burst(out, t, { f: 235 * j(), q: 3.5, v: 0.609 * p, tau: 0.050 }); this.burst(out, t + 0.012, { f: 1500 * j(), q: 0.7, v: 0.072 * p, tau: 0.035, a: 0.014 }); this.burst(out, t + 0.085, { f: 410 * j(), q: 4, v: 0.131 * p, tau: 0.030 }); }   // a sheet of steel that gives, under cloth
      else if (kind === 'bin') { this.burst(out, t, { f: 290 * j(), q: 4, v: 0.797 * p, tau: 0.050 }); this.burst(out, t, { f: 640 * j(), q: 4, v: 0.319 * p, tau: 0.032 }); this.burst(out, t, { f: 1800 * j(), q: 0.9, v: 0.131 * p, tau: 0.010 }); this.burst(out, t + 0.055 + r.f() * 0.02, { f: 1150 * j(), q: 1.6, v: 0.102 * p, tau: 0.013 }); }   // a hollow box of plastic, and its lid
      else if (kind === 'ball' || kind === 'rubber') { this.tone(out, t, { f: 210 * j(), f2: 120, v: 0.22 * p, tau: 0.05 }); this.burst(out, t, { f: 900 * j(), q: 1.2, v: 0.12 * p, tau: 0.02 }); }
      else if (kind === 'wade') { const k = clamp(((deep || 0.3) - 0.2) / 0.6, 0, 1), v = 0.62 * Math.pow(p, 0.7); if (k < 1) this.play(this.shallow, out, t, v * Math.sqrt(1 - k), 1 - 0.12 * k); if (k > 0) this.play(this.waist, out, t, v * Math.sqrt(k) * 1.2, p > 0.8 ? 1.12 : 1); }
      else if (kind === 'swim') this.play(this.stroke, out, t, 0.75 * Math.pow(p, 0.7), p > 0.8 ? 1.12 : 1);
      else if (kind === 'splash') this.play(this.plunge, out, t, 0.95 * Math.pow(p, 0.8), 1.16 - 0.16 * Math.min(p, 1.6));      // the higher the fall, the deeper
      else if (kind === 'paddle') this.play(this.paddle, out, t, 0.90 * Math.pow(p, 0.8), 1.10 - 0.10 * Math.min(p, 1.4));
      else if (kind === 'emerge') this.play(this.drain, out, t, 0.75 * Math.pow(p, 0.7));
    }

    // Swings: at every turn the joints creak, lower on the way back; the higher it swung, the louder. The chains of the playground sound higher than the ropes of a garden
    swings(q) {
      const L = this.ear3, t = this.ctx.currentTime + 0.005; for (const [x, z, a, back, belt] of q.creaks.slice(0, 4)) { const d = Math.hypot(x - L[0], z - L[1]); this.play(this.creaky[back], this.at(x, z, d, 1), t, 0.34 * Math.pow(clamp(a / 0.7, 0, 1), 0.7), belt ? 1.12 : 0.92); } q.creaks.length = 0;
    }

    // ---- rain ----------------------------------------------------------------------------------
    // Made when it first rains. Outside: the hiss of countless drops far off, and the near ones each by itself, on asphalt, leaves and tin. In a house: the roof, dull, and what comes in through the windows
    showers() {
      const r = new Rng(61), lp = (f, sr) => 1 - Math.exp(-6.283 * f / sr);
      const open = this.loop(9, (d, sr) => {
        const k1 = lp(5200, sr), k2 = lp(900, sr), k3 = lp(420, sr), k4 = lp(150, sr); let a = 0, b = 0, c = 0, e = 0, m = 0.5, w = 0.5; for (let i = 0; i < d.length; i++) { const x = r.f() * 2 - 1; a += (x - a) * k1; b += (a - b) * k2; c += (x - c) * k3; e += (c - e) * k4; if (i % 9000 === 0) w = r.f(); m += (w - m) * 0.00012; d[i] = (a - b) * 0.050 * (0.85 + 0.3 * m) + (c - e) * 0.10; }
        for (let j = 0; j < 9 * 420; j++) { const s = Math.floor(r.f() * (d.length - sr * 0.05)), near = Math.pow(r.f(), 5), f = 700 * Math.pow(7, r.f()), n = Math.floor((0.0015 + 0.006 * r.f()) * sr), v = 0.012 + 0.10 * near, q = 6.283 * f / sr, R0 = Math.exp(-q / (2 * (1.2 + r.f() * 2))), a1 = 2 * R0 * Math.cos(q), a2 = -R0 * R0; let y1 = 0, y2 = 0; for (let i = 0; i < n * 4; i++) { const y = (i < n * 0.5 ? (r.f() * 2 - 1) * (1 - R0) * 2.4 : 0) + a1 * y1 + a2 * y2; y2 = y1; y1 = y; d[s + i] += y * v * Math.exp(-i / n); } }
      });
      this.rainLow = this.filt('lowpass', 12000, 0.4, this.bAmb); this.gRain = this.playLoop(open, this.rainLow); this.gRain.gain.value = 0;
    }
    onRoof() {                                             // a frame later, so that neither holds up the picture
      const r = new Rng(62), lp = (f, sr) => 1 - Math.exp(-6.283 * f / sr), roof = this.loop(8, (d, sr) => {
        const k1 = lp(620, sr), k2 = lp(130, sr); let a = 0, b = 0, c = 0; for (let i = 0; i < d.length; i++) { const x = r.f() * 2 - 1; a += (x - a) * k1; b += (a - b) * k1; c += (b - c) * k2; d[i] = (b - c) * 0.17; }
        for (let j = 0; j < 8 * 170; j++) { const s = Math.floor(r.f() * (d.length - sr * 0.12)), f = 150 * Math.pow(4, r.f()), n = Math.floor((0.008 + 0.016 * r.f()) * sr), v = 0.010 + 0.055 * Math.pow(r.f(), 4), q = 6.283 * f / sr, R0 = Math.exp(-q / 4), a1 = 2 * R0 * Math.cos(q), a2 = -R0 * R0; let y1 = 0, y2 = 0; for (let i = 0; i < n * 4; i++) { const y = (i < sr * 0.002 ? (r.f() * 2 - 1) * (1 - R0) * 3 : 0) + a1 * y1 + a2 * y2; y2 = y1; y1 = y; d[s + i] += y * v * Math.exp(-i / n); } }
      });
      this.gRoof = this.playLoop(roof, this.bAmb); this.gRoof.gain.value = 0;
    }
    rains(w, player, room) {
      if (!this.gRain) { if (!w || w.rain < 0.01) return; this.showers(); return; } if (!this.gRoof) { this.onRoof(); return; }
      const k = Math.pow(w.rain, 1.3), town = !!room.town, below = player.below, inside = player.indoors && !below; this.set(this.gRain.gain, 0.135 * k * (town ? (below ? 0.10 : inside ? 0.30 : 1) : 0.12), 0.25); this.set(this.rainLow.frequency, town && !inside && !below ? 12000 : below ? 350 : 850, 0.25); this.set(this.gRoof.gain, 0.15 * k * (inside ? 1 : below ? 0.25 : 0), 0.25);
      if (w.rain > 0.75 && town) { this.nextThunder = (this.nextThunder === undefined ? 14 + this.rng.f() * 30 : this.nextThunder) - (this.dt || 0.016); if (this.nextThunder < 0) { this.nextThunder = 28 + this.rng.f() * 60; this.thunder(); } }
    }
    thunder() {                                        // far away: a long low roll, never a crack
      const t = this.ctx.currentTime + 0.05, r = this.rng, out = this.gain(0.26, this.bSfx); let u = t; for (let i = 0; i < 5 + r.int(4); i++) { const v = (0.30 + 0.5 * r.f()) * Math.exp(-i * 0.22); this.burst(out, u, { type: 'lowpass', f: 150 - i * 9, f2: 60, v, tau: 0.5 + r.f() * 0.7, a: 0.10 + r.f() * 0.35, hold: 0.2, glide: 1.6 }); u += 0.25 + r.f() * 0.7; }
    }

    // ---- trolleys ------------------------------------------------------------------------------
    trolleys(q) {
      const n = q.noise, c = this.ctx; for (const [x, z, p] of q.bumps.slice(0, 3)) this.clash(x, z, p); q.bumps.length = 0;
      if (!n) { if (this.rolls) { this.rolls = false; this.set(this.gRoll.gain, 0, 0.06); } return; } this.rolls = true;
      const v = Math.min(n.v, 5) / 2.55; this.set(this.gRoll.gain, 0.48 * Math.pow(v, 0.85) * (1 + 0.12 * (n.n - 1)) * (n.soft ? 0.45 : 1) / (1 + n.d * 0.16), 0.05); this.set(this.gRoll.src.playbackRate, 0.52 + 0.48 * v, 0.07);
      this.set(this.rollLow.frequency, (n.soft ? 900 : 7500) * Math.exp(-n.d / 22) * clamp(0.35 + 0.65 * v, 0.3, 1.4), 0.06); this.move(this.rollPan, n.x, 0.6, n.z);
    }
    clash(x, z, p) {                                       // the basket gives a jolt: every wire of it, a little after one another, and the thud of the frame
      const L = this.ear3, d = L ? Math.hypot(x - L[0], z - L[1]) : 1, t = this.ctx.currentTime + 0.005, r = this.rng, out = this.at(x, z, d, 0.9 * Math.pow(p, 0.8));
      this.burst(out, t, { type: 'lowpass', f: 900, v: 0.20, tau: 0.022 }); this.tone(out, t, { f: 165, f2: 92, v: 0.05, tau: 0.035 });
      for (let i = 0, u = t; i < 3 + Math.round(p * 5); i++) { const k = Math.exp(-i * 0.42); for (const f of [905, 1480, 2210, 3170, 4420]) if (i === 0 || r.f() < 0.6) this.tone(out, u, { f: f * (0.95 + r.f() * 0.10), v: 0.040 * k * (f < 2000 ? 1 : 0.65), tau: 0.016 + r.f() * 0.034 }); this.burst(out, u, { f: 2900, q: 0.9, v: 0.11 * k, tau: 0.010 }); u += 0.018 + r.f() * 0.040; }
    }

    // ---- somewhere else in the building --------------------------------------------------------
    // A spatialised output at a point; far things are duller and mostly reverberation
    at(x, z, d, level) {
      const c = this.ctx, p = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'linear'; p.rolloffFactor = 0; this.move(p, x, 1.5, z); p.connect(this.bSfx);
      const lp = this.filt('lowpass', clamp(7000 * Math.exp(-d / 15), 380, 7000), 0.5), dry = this.gain(level / (1 + d * 0.16), p), wet = this.gain(level * 0.8 / (1 + d * 0.05), this.wet); lp.connect(dry); lp.connect(wet); lp.panner = p; return lp;
    }
    move(p, x, y, z) { if (p.positionX) { const t = this.ctx.currentTime; p.positionX.setTargetAtTime(x, t, 0.09); p.positionY.setTargetAtTime(y, t, 0.09); p.positionZ.setTargetAtTime(z, t, 0.09); if (!p.set) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; p.set = 1; } } else p.setPosition(x, y, z); }
    modal(out, t, f0, ratios, v, tau) { ratios.forEach((r, i) => this.tone(out, t, { f: f0 * r, v: v / (1 + i * 0.7), tau: tau / (1 + i * 0.45) })); }
    syllables(out, t, n, base, v, spread) {                 // wordless voice: a buzz pushed through moving formants
      const c = this.ctx, r = this.rng, o = c.createOscillator(), g = this.gain(0), a = this.filt('bandpass', 600, 5), b = this.filt('bandpass', 1500, 8); o.type = 'sawtooth'; o.frequency.setValueAtTime(base, t); o.connect(a); o.connect(b); a.connect(g); const q = this.gain(0.6, g); b.connect(q); g.connect(out); let u = t;
      for (let i = 0; i < n; i++) { const L = 0.1 + r.f() * 0.17, k = base * Math.pow(2, (r.f() - 0.45) * spread); o.frequency.linearRampToValueAtTime(k, u + L * 0.5); a.frequency.linearRampToValueAtTime(330 + r.f() * 620, u + L * 0.4); b.frequency.linearRampToValueAtTime(950 + r.f() * 1500, u + L * 0.4); g.gain.setTargetAtTime(v * (0.5 + r.f() * 0.5), u, 0.02); g.gain.setTargetAtTime(v * 0.08, u + L * 0.75, 0.025); u += L + (r.f() < 0.16 ? 0.28 : 0.015); }
      g.gain.setTargetAtTime(0, u, 0.05); o.start(t); o.stop(u + 0.6); return u - t;
    }

    far(kind, x, z, d) {
      const t = this.ctx.currentTime + 0.05, r = this.rng, out = this.at(x, z, d, 1), J = v => v * (0.8 + r.f() * 0.4);
      const K = {
        slam: () => { this.burst(out, t, { type: 'lowpass', f: 900, v: 1.1, tau: 0.09 }); this.tone(out, t, { f: 90, f2: 42, v: 1.0, tau: 0.16 }); this.modal(out, t, J(182), [1, 2.31, 3.9, 5.3], 0.22, 0.35); this.burst(out, t + 0.16, { f: 1700, q: 3, v: 0.2, tau: 0.03 }); },
        steps: () => { const n = 6 + r.int(7), g = 0.42 + r.f() * 0.2, dx = (r.f() - 0.5) * 14, dz = (r.f() - 0.5) * 14, p = out.panner; for (let i = 0; i < n; i++) { const u = t + i * g + r.f() * 0.03; this.tone(out, u, { f: J(110), f2: 55, v: 0.55, tau: 0.04 }); this.burst(out, u, { f: J(900), q: 1, v: 0.35, tau: 0.02 }); } if (p.positionX) { p.positionX.linearRampToValueAtTime(x, t); p.positionX.linearRampToValueAtTime(x + dx, t + n * g); p.positionZ.linearRampToValueAtTime(z, t); p.positionZ.linearRampToValueAtTime(z + dz, t + n * g); } },
        knock: () => { for (let i = 0, n = 3 + r.int(2); i < n; i++) { const u = t + i * 0.34 + r.f() * 0.02; this.tone(out, u, { f: 210, f2: 150, v: 0.75, tau: 0.03 }); this.burst(out, u, { f: 950, q: 1.5, v: 0.5, tau: 0.018 }); } },
        creak: () => { const s = this.tone(out, t, { type: 'sawtooth', f: J(95), v: 0.0001, tau: 0.3, hold: 1.7 }), g = this.gain(0, out), a = this.filt('bandpass', 760, 7, g), b = this.filt('bandpass', 1650, 9, g); s.connect(a); s.connect(b); for (let i = 0; i <= 10; i++) { s.frequency.linearRampToValueAtTime(J(70 + i * 11), t + i * 0.17); g.gain.linearRampToValueAtTime(i === 10 ? 0 : r.f() * 1.1, t + i * 0.17); } },
        pipe: () => { for (let i = 0, n = 1 + r.int(3), u = t; i < n; i++) { this.modal(out, u, J(430), [1, 2.76, 5.4, 8.9], 0.5, 0.6); this.burst(out, u, { f: 2400, q: 1, v: 0.3, tau: 0.01 }); u += 0.25 + r.f() * 0.8; } },
        rumble: () => { this.burst(out, t, { type: 'lowpass', f: 95, v: 1.7, tau: 1.4, a: 2.2, hold: 1.5 }); this.tone(out, t, { f: 41, f2: 33, v: 0.8, tau: 1.2, a: 2, hold: 1.5, glide: 5 }); },
        phone: () => { for (let k = 0; k < 2 + r.int(2); k++) for (let i = 0; i < 34; i++) { const u = t + k * 4 + i * 0.052; this.tone(out, u, { f: i % 2 ? 1290 : 1540, v: 0.085, tau: 0.05 }); this.tone(out, u, { f: i % 2 ? 3480 : 4100, v: 0.022, tau: 0.03 }); } },
        whisper: () => { let u = t; for (let i = 0; i < 9 + r.int(8); i++) { const L = 0.06 + r.f() * 0.14; this.burst(out, u, { f: 900 + r.f() * 2600, f2: 900 + r.f() * 2600, q: 3.5, v: 0.55, a: L * 0.4, tau: L * 0.35, glide: L }); u += L + 0.03 + (r.f() < 0.2 ? 0.3 : 0); } },
        tannoy: () => { [[659.3, 0], [523.3, 0.55], [587.3, 1.1], [392, 1.65]].forEach(([f, u]) => { this.tone(out, t + u, { f, v: 0.4, tau: 0.4 }); this.tone(out, t + u, { f: f * 2, v: 0.1, tau: 0.25 }); }); const b = this.filt('bandpass', 1250, 0.9, out); this.syllables(b, t + 2.9, 14 + r.int(12), 118, 1.6, 0.5); },
        humming: () => { const m = r.pick([[69, 72, 76, 74, 72, 69], [67, 71, 74, 71, 67, 66], [64, 67, 71, 69, 67, 64]]); let u = t; for (const n of m) { const L = 0.55 + r.f() * 0.5, f = 440 * Math.pow(2, (n - 69) / 12), s = this.tone(out, u, { type: 'triangle', f: f * 0.985, f2: f, glide: 0.12, v: 0.34, a: 0.12, hold: L - 0.15, tau: 0.09 }), l = this.ctx.createOscillator(), lg = this.gain(9, s.detune); l.frequency.value = 5.2; l.connect(lg); l.start(u); l.stop(u + L + 1); u += L; } },
        crowd: () => { for (let i = 0; i < 9; i++) this.syllables(out, t + r.f() * 3.2, 6 + r.int(12), 230 + r.f() * 240, 0.34, 1.3); for (let i = 0; i < 4; i++) this.burst(out, t + 0.5 + r.f() * 4, { type: 'lowpass', f: 2300, f2: 600, v: 0.5, tau: 0.22, a: 0.02, glide: 0.6 }); },
        whistle: () => { for (let i = 0; i < 1 + r.int(2); i++) { const s = this.tone(out, t + i * 0.55, { f: 2850, v: 0.4, a: 0.02, hold: 0.32, tau: 0.03 }), l = this.ctx.createOscillator(), g = this.gain(160, s.frequency); l.frequency.value = 34; l.connect(g); l.start(t); l.stop(t + 2); } },
        plunge: () => { this.burst(out, t, { type: 'lowpass', f: 2400, f2: 420, v: 1.1, tau: 0.2, a: 0.012, glide: 0.6 }); this.tone(out, t, { f: 120, f2: 52, v: 0.6, tau: 0.09 }); for (let i = 0; i < 12; i++) this.bloop(out, t + 0.15 + r.f() * 1.3, 200 + r.f() * 520, 0.16); },
        gurgle: () => { for (let i = 0, u = t; i < 22; i++) { this.bloop(out, u, 130 + r.f() * 260, 0.4); u += 0.05 + r.f() * 0.16; } },
        groan: () => { for (const k of [1, 1.503, 2.01]) { const s = this.tone(out, t, { f: J(88) * k, f2: 61 * k, glide: 3.6, v: 0.2 / k, a: 1.1, hold: 1.4, tau: 0.8 }); const l = this.ctx.createOscillator(), g = this.gain(14, s.detune); l.frequency.value = 0.7; l.connect(g); l.start(t); l.stop(t + 8); } },
      };
      (K[kind] || K.slam)();
    }
    farEvent(player, pool) {
      const r = this.rng, a = r.f() * 6.283, d = 9 + r.f() * 20, office = [['slam', 4], ['steps', 4], ['knock', 2.5], ['creak', 3], ['pipe', 2], ['rumble', 2.5], ['phone', 1.6], ['whisper', 1.2], ['tannoy', 1.4], ['humming', 1.5], ['crowd', 0.8]], pools = [['plunge', 4], ['crowd', 3], ['whistle', 2], ['gurgle', 3], ['groan', 2], ['pipe', 2.5], ['steps', 1.2], ['slam', 1.2], ['tannoy', 1.6], ['humming', 1.3], ['rumble', 1.4]];
      let k; do k = r.weighted(pool > 0.5 ? pools : office); while (k === this.lastFar); this.lastFar = k;
      this.far(k, player.x + Math.cos(a) * d, player.z + Math.sin(a) * d, d);
    }
    outage(on) {
      if (!this.ctx) return; const t = this.ctx.currentTime, out = this.gain(1, this.bSfx, this.gain(0.6, this.wet)); this.slump = on;
      this.tone(out, t, { f: 72, f2: 36, v: 0.6, tau: 0.18 }); this.burst(out, t, { type: 'lowpass', f: on ? 700 : 1500, v: 0.4, tau: 0.05 });
      if (on) this.tone(out, t, { type: 'sawtooth', f: 120, f2: 28, glide: 0.9, v: 0.035, tau: 0.35, hold: 0.3 }); else for (let i = 0; i < 6; i++) this.burst(out, t + 0.1 + i * 0.09 + Math.random() * 0.1, { f: 5200, q: 2, v: 0.1, tau: 0.008 });
    }

    // ---- songs ---------------------------------------------------------------------------------
    stop(v) { if (v.src) { const t = this.ctx.currentTime; v.dry.gain.setTargetAtTime(0, t, 0.15); v.wet.gain.setTargetAtTime(0, t, 0.15); try { v.src.stop(t + 1); } catch (e) { /* already stopped */ } } v.dead = true; }
    voice(s) {
      const v = { s, dead: false, src: null }; this.voices.set(s, v);
      BR.renderSong(s.song).then(d => {
        if (v.dead || !this.ctx) return; const c = this.ctx;
        if (!d.buffer) { d.buffer = c.createBuffer(1, d.data.length, d.rate); d.buffer.getChannelData(0).set(d.data); }
        const p = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'linear'; p.rolloffFactor = 0; p.connect(this.bMus);
        v.pan = p; v.dry = this.gain(0, p); v.wet = this.gain(0, this.wetMus); v.lp = this.filt('lowpass', 500, 0.3); v.lp.connect(v.dry); v.lp.connect(v.wet);
        v.src = c.createBufferSource(); v.src.buffer = d.buffer; v.src.loop = true; v.src.connect(v.lp); v.src.start(0, (c.currentTime + s.seed % 97) % d.len);   // it was already playing before you came
      }).catch(() => {});
      return v;
    }
    music(player) {
      const seen = new Set(); let nearest = 99;
      for (const s of BR.sourcesNear(player.x, player.z, player.s)) {
        if (Math.hypot(s.x - player.x, s.z - player.z) > REACH + 6) continue;
        if (!this.fields.has(s)) this.fields.set(s, BR.soundField(s));
        const q = this.fields.get(s)(player.x, player.z, player.s); if (!q || q.d > REACH + 4) continue;
        seen.add(s); const v = this.voices.get(s) || this.voice(s); v.d = q.d; nearest = Math.min(nearest, q.d); if (!v.src) continue;
        const edge = clamp((REACH - q.d) / 14, 0, 1), dry = 0.95 * edge / (1 + Math.pow(q.d / 6.5, 1.55)), wet = 0.85 * edge * Math.min(1, q.d / 5) / (1 + Math.pow(q.d / 17, 1.5));
        this.set(v.dry.gain, dry, 0.2); this.set(v.wet.gain, wet * this.mus * SONGS, 0.2); this.set(v.lp.frequency, clamp(11000 * Math.exp(-q.d / 11) / Math.max(1, q.muffle * 0.8), 420, 11000), 0.2);
        this.set(v.src.playbackRate, this.slump ? 0.62 : 1, this.slump ? 0.5 : 0.25); this.move(v.pan, q.x, s.y + (s.s - player.s) * RISE, q.z);
      }
      for (const [s, v] of this.voices) if (!seen.has(s)) { this.stop(v); this.voices.delete(s); }
      this.nearestSong = nearest;
    }

    // ---- per frame -----------------------------------------------------------------------------
    update(dt, t, player, env) {
      const c = this.ctx; if (!c || c.state !== 'running') return;
      const L = c.listener, sx = -Math.sin(player.yaw), sz = -Math.cos(player.yaw), y = player.y + 1.64;
      if (L.positionX) { const n = c.currentTime; L.positionX.setTargetAtTime(player.x, n, 0.03); L.positionY.setTargetAtTime(1.6, n, 0.03); L.positionZ.setTargetAtTime(player.z, n, 0.03); L.forwardX.setTargetAtTime(sx, n, 0.03); L.forwardZ.setTargetAtTime(sz, n, 0.03); L.forwardY.value = 0; L.upY.value = 1; }
      else { L.setPosition(player.x, 1.6, player.z); L.setOrientation(sx, 0, sz, 0, 1, 0); }
      // Under water the ears close over a quarter of a second, and open again as gently: a swell that washes over you is no switch
      const u = player.under ? 1 : 0, sunk = this.sunk || 0; this.sunk = Math.abs(u - sunk) < 0.002 ? u : sunk + (u - sunk) * (1 - Math.exp(-dt * (u ? 9 : 7)));
      if (this.sunk !== sunk) { this.set(this.ear.frequency, 20000 * Math.pow(520 / 20000, this.sunk), 0.02); this.set(this.gDeep.gain, DEEP * this.sunk * this.sunk, 0.05); }
      this.dry = u ? 0 : (this.dry === undefined ? 9 : this.dry) + dt; if (u && !this.was && this.aired > 1.5) this.play(this.trail, this.master, c.currentTime + 0.12, 0.30); this.was = u; this.aired = this.dry;
      this.tAmb = (this.tAmb || 0) - dt;
      if (this.tAmb < 0) {
        this.tAmb = 0.1; const R = 7.5, room0 = env.room; let buzz = 0, bx = 0, bz = 0;
        // Lamp hum: only some lamps make any noise, so it swells and fades as you pass beneath them
        for (const ch of this.world.chunks.values()) {
          const ox = ch.cx * CHUNK, oz = ch.cz * CHUNK; if (ch.s !== player.s || player.x < ox - R || player.z < oz - R || player.x > ox + CHUNK + R || player.z > oz + CHUNK + R) continue;
          let spark = 0;
          for (const l of ch.L.lamps) {
            if (!l.buzz) continue; const dx = l.x + ox - player.x, dz = l.z + oz - player.z, d = Math.hypot(dx, dz);
            if (l.flick && d < 11) spark = Math.max(spark, 1 - d / 11);
            if (d >= R) continue; const k = l.buzz * (1 - d / R) * (1 - d / R) * (l.flick ? ch.level : 1) * (ch.L.rooms[l.room] === room0 ? 1 : 0.15); buzz += k;   // walls keep most of a neighbour's hum out
            bx += dx * k; bz += dz * k;
          }
          if (spark && ch.heard !== undefined && Math.abs(ch.level - ch.heard) > 0.5) this.burst(this.gain(1, this.bSfx, this.wet), c.currentTime, { f: 4300, q: 1.5, v: 0.13 * spark, tau: 0.006 });
          ch.heard = ch.level;
        }
        if (buzz > 0) this.move(this.humPan, player.x + bx / buzz, 2.7, player.z + bz / buzz);
        this.buzz = buzz; this.set(this.gHum.gain, 0.12 * Math.min(3, buzz) * env.power, 0.12); this.set(this.gHum.src.playbackRate, 0.97 + room0.rnd * 0.06, 0.5);
        this.set(this.gAir.gain, room0.hum > 0 ? 0.05 : 0.003, 0.7);
        let wet = 0; const ws = room0.pool ? room0.s0 : player.s; for (const [a, b] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2], [4, 0], [-4, 0], [0, 4], [0, -4]]) if (BR.seaAt(player.x + a, player.z + b, ws) !== null) wet = Math.max(wet, 1 - Math.hypot(a, b) / 6);
        if (room0.pool && room0.k) wet /= 1 + room0.k;         // water far below a gallery
        this.nearWater = wet; this.set(this.gLap.gain, wet * 0.5 * room0.lap, 0.6);
        const room = room0.theme === Z.MEADOW ? 0 : clamp(env.pool * 0.85 + (room0.well ? 0.5 : 0) + (room0.ceil > 3 ? 0.15 : 0) + (room0.n - 1) * 0.12, 0, 1); this.set(this.vPool.gain, room * 0.95, 0.35); this.set(this.vOffice.gain, room0.theme === Z.MEADOW ? (player.indoors ? 0.6 : 0.15) : 1 - room * 0.9, 0.35);
      }
      for (const [k, p, deep] of player.events) this.body(k, p, deep);
      this.ear3 = [player.x, player.z]; this.trolleys(this.world.trolleys); this.swings(this.world.swings); this.dt = dt; this.rains(env.weather, player, env.room);
      if (!env.playing) return;
      this.tMus -= dt; if (this.tMus < 0) { this.tMus = 0.15; this.music(player); }
      const quiet = env.room.pool ? env.room.lap === 0 : env.room.hum === 0;    // in the still parts there is only you
      this.nextFar -= dt * (quiet ? 0.2 : 1); if (this.nextFar < 0) { this.nextFar = 24 + this.rng.f() * 36; this.farEvent(player, env.pool); }
      this.nextDrip -= dt * (quiet ? 0.15 : 1); if (this.nextDrip < 0) {
        this.nextDrip = (this.nearWater > 0.2 || env.pool > 0.5 ? 1.5 : 8) + this.rng.f() * 7;
        if (env.pool > 0.3 || this.nearWater > 0) { const a = this.rng.f() * 6.283, d = 2 + this.rng.f() * 9, o = this.at(player.x + Math.cos(a) * d, player.z + Math.sin(a) * d, d, 1.1), f = 700 + this.rng.f() * 900; this.tone(o, c.currentTime, { f, f2: f * 2.1, glide: 0.05, v: 0.24, tau: 0.02 }); this.burst(o, c.currentTime, { f: 3000, q: 1, v: 0.05, tau: 0.006 }); }
      }
    }
  };
});
