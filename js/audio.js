/* Everything you hear, synthesised live: lamp hum, water, footsteps, far-off incidents, and the routing that
   carries each song through the corridors to wherever you are. */
'use strict';
BR.module(function (BR) {
  const { Rng, CELL, CHUNK, RISE, Z, clamp } = BR;
  const SONGS = 0.38;                                    // overall song level behind the menu's Songs slider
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
      const c = this.ctx, comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.25; comp.connect(c.destination);
      this.master = this.gain(0, comp); this.ear = this.filt('lowpass', 20000, 0.4, this.master);
      this.bAmb = this.gain(1, this.ear); this.bSfx = this.gain(1, this.ear); this.bMus = this.gain(this.mus * SONGS, this.ear);
      const verb = (buf, g) => { const v = c.createConvolver(); v.normalize = false; v.buffer = buf; const i = this.gain(g, v); v.connect(this.ear); return i; };
      this.vOffice = verb(this.impulse(1.1, 0.35, 14), 1); this.vPool = verb(this.impulse(4.6, 0.6, 22), 0);
      this.wet = this.gain(1, this.vOffice, this.vPool); this.wetMus = this.gain(1, this.wet);
      const r = new Rng(3), nb = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = r.f() * 2 - 1;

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
      const deep = this.loop(8, (d, sr) => { let a = 0; for (let i = 0; i < d.length; i++) { a += ((r.f() * 2 - 1) - a) * 0.02; d[i] = a * 2.2 + Math.sin(i / sr * 6.283 * 55) * 0.05 + Math.sin(i / sr * 6.283 * 82.5) * 0.03; } });
      this.gDeep = this.playLoop(deep, this.master);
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
    bloop(out, t, f, v) { this.tone(out, t, { f, f2: f * 1.9, glide: 0.07, v, tau: 0.03, a: 0.004 }); }

    // ---- the player's own noises ---------------------------------------------------------------
    body(kind, p) {
      const t = this.ctx.currentTime + 0.005, r = this.rng, j = () => 0.85 + r.f() * 0.3, out = this.gain(0.75, this.bSfx, this.gain(kind === 'carpet' || kind === 'grass' ? 0.10 : 0.42, this.wet));
      if (kind === 'carpet') { this.burst(out, t, { type: 'lowpass', f: 420 * j(), v: 0.17 * p, tau: 0.035, a: 0.008 }); this.tone(out, t, { f: 82 * j(), f2: 48, v: 0.16 * p, tau: 0.035 }); this.burst(out, t + 0.03, { type: 'highpass', f: 2600, v: 0.012 * p, tau: 0.04, a: 0.02 }); }
      else if (kind === 'tile') { this.burst(out, t, { f: 1900 * j(), q: 1.4, v: 0.3 * p, tau: 0.012 }); this.burst(out, t, { type: 'lowpass', f: 600, v: 0.24 * p, tau: 0.025 }); this.tone(out, t, { f: 125 * j(), f2: 70, v: 0.18 * p, tau: 0.03 }); this.burst(out, t + 0.07, { f: 2600 * j(), q: 2, v: 0.035 * p, tau: 0.014 }); }
      else if (kind === 'stone') { this.burst(out, t, { type: 'lowpass', f: 900 * j(), v: 0.26 * p, tau: 0.022 }); this.tone(out, t, { f: 96 * j(), f2: 58, v: 0.24 * p, tau: 0.034 }); this.burst(out, t + 0.02, { f: 3100 * j(), q: 0.8, v: 0.055 * p, tau: 0.035, a: 0.012 }); this.burst(out, t + 0.08, { f: 1500 * j(), q: 1.5, v: 0.03 * p, tau: 0.02 }); }
      else if (kind === 'grass') { this.burst(out, t, { type: 'highpass', f: 2100 * j(), v: 0.045 * p, tau: 0.05, a: 0.03 }); this.burst(out, t + 0.05, { f: 3600 * j(), q: 0.6, v: 0.04 * p, tau: 0.06, a: 0.03 }); this.tone(out, t, { f: 70 * j(), f2: 46, v: 0.12 * p, tau: 0.03 }); }
      else if (kind === 'ball') { this.tone(out, t, { f: 210 * j(), f2: 120, v: 0.22 * p, tau: 0.05 }); this.burst(out, t, { f: 900 * j(), q: 1.2, v: 0.12 * p, tau: 0.02 }); }
      else if (kind === 'wade') { this.burst(out, t, { f: 480, f2: 1500 * j(), q: 0.7, v: 0.5 * p, tau: 0.09, a: 0.05, glide: 0.25 }); for (let i = 0; i < 3; i++) this.bloop(out, t + 0.08 + r.f() * 0.25, 320 + r.f() * 500, 0.09 * p); }
      else if (kind === 'swim') { this.burst(out, t, { f: 330, f2: 900 * j(), q: 0.6, v: 0.6 * p, tau: 0.2, a: 0.2, glide: 0.6 }); for (let i = 0; i < 4; i++) this.bloop(out, t + 0.2 + r.f() * 0.6, 240 + r.f() * 420, 0.09 * p); }
      else if (kind === 'splash') { this.burst(out, t, { type: 'lowpass', f: 2600, f2: 500, v: 0.5 * p, tau: 0.16, a: 0.01, glide: 0.5 }); this.burst(out, t + 0.12, { f: 3200, f2: 1300, q: 0.5, v: 0.17 * p, tau: 0.3, a: 0.08, glide: 0.8 }); for (let i = 0; i < 9; i++) this.bloop(out, t + 0.12 + r.f() * 0.9, 220 + r.f() * 600, 0.05 * p); }
      else if (kind === 'emerge') { this.burst(out, t, { f: 1400, f2: 700, q: 0.6, v: 0.5 * p, tau: 0.2, a: 0.05, glide: 0.5 }); for (let i = 0; i < 9; i++) this.tone(out, t + 0.25 + i * 0.13 + r.f() * 0.1, { f: 1100 + r.f() * 900, f2: 2200, glide: 0.03, v: 0.05, tau: 0.012 }); }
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
      const u = player.under ? 1 : 0; if (u !== this.was) { this.was = u; this.set(this.ear.frequency, u ? 430 : 20000, 0.05); this.set(this.gDeep.gain, u ? 0.85 : 0, 0.15); if (u) for (let i = 0; i < 10; i++) this.bloop(this.master, c.currentTime + i * 0.07 + Math.random() * 0.1, 160 + Math.random() * 380, 0.09); }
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
        const room = room0.theme === Z.MEADOW ? 0 : clamp(env.pool * 0.85 + (room0.well ? 0.5 : 0) + (room0.ceil > 3 ? 0.15 : 0) + (room0.n - 1) * 0.12, 0, 1); this.set(this.vPool.gain, room * 0.95, 0.35); this.set(this.vOffice.gain, room0.theme === Z.MEADOW ? 0.15 : 1 - room * 0.9, 0.35);
      }
      for (const [k, p] of player.events) this.body(k, p);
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
