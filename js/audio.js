/* Everything you hear, synthesised live: lamp hum, water, footsteps, far-off incidents, and the routing that
   carries each song through the corridors to wherever you are. */
'use strict';
BR.module(function (BR) {
  const { Rng, CELL, CHUNK, RISE, Z, clamp } = BR;
  const SONGS = 0.38;                                    // overall song level behind the menu's Songs slider
  const SNOW = 0.07, STEPS = 0.42, WET = 0.55;           // how loud a television set hisses, your own steps and landings are, and your own splashing about
  const DEEP = 0.50;                                     // how loud it is under water
  const REACH = 38;                                      // metres of corridor after which a song is gone

  BR.Audio = class {
    constructor(world) { this.world = world; this.ctx = this.own = null; this.vol = 0.8; this.mus = 1; this.voices = new Map(); this.fields = new Map(); this.rng = new Rng(Date.now() >>> 0); this.nextFar = 20; this.nextDrip = 3; this.tMus = 0; this.pool = 0; }

    start() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
        try {
          if (!this.own) { try { this.own = new AC({ latencyHint: 'interactive', sampleRate: BR.sounds.rate }); } catch (e) { this.own = new AC({ latencyHint: 'interactive' }); } }
          const S = BR.sounds(this.own.sampleRate, () => { const d = this.ducked; this.start(); if (d) this.duck(true); }); if (!S) { this.ducked = false; this.own.resume().catch(() => {}); return; }   // still being made: they come in as soon as they are there
          this.ctx = this.own; this.graph(S);
        } catch (e) { console.error(e); this.ctx = this.own = null; return; }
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
    playLoop(buf, to) { const s = this.ctx.createBufferSource(), g = this.gain(0, to); s.buffer = buf; s.loop = true; s.connect(g); s.start(); g.src = s; return g; }

    // S: the samples from brew.js
    graph(S = BR.brew(this.ctx.sampleRate)) {
      const c = this.ctx, comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.25; comp.connect(c.destination); this.out = comp;   // film.js listens here as well
      this.master = this.gain(0, comp); this.ear = this.filt('lowpass', 20000, 0.4, this.master);
      this.bAmb = this.gain(1, this.ear); this.bSfx = this.gain(1, this.ear); this.bMus = this.gain(this.mus * SONGS, this.ear);
      const B = v => { const two = Array.isArray(v), l = two ? v : [v], b = c.createBuffer(l.length, l[0].length, c.sampleRate); l.forEach((d, i) => b.copyToChannel(d, i)); return b; };
      const verb = (buf, g) => { const v = c.createConvolver(); v.normalize = false; v.buffer = buf; const i = this.gain(g, v); v.connect(this.ear); return i; };
      this.vOffice = verb(B(S.office), 1); this.vPool = verb(B(S.hall), 0);
      this.wet = this.gain(1, this.vOffice, this.vPool); this.wetMus = this.gain(1, this.wet);
      this.noise = B(S.noise); for (const k of ['turf', 'plunge', 'trail', 'shallow', 'waist', 'stroke', 'paddle', 'drain']) this[k] = S[k].map(B); this.creaky = S.creaky.map(l => l.map(B));
      this.humPan = c.createPanner(); this.humPan.panningModel = 'HRTF'; this.humPan.distanceModel = 'linear'; this.humPan.rolloffFactor = 0; this.humPan.connect(this.bAmb);
      this.gHum = this.playLoop(B(S.hum), this.filt('highpass', 90, 0.5, this.humPan)); this.gAir = this.playLoop(B(S.air), this.bAmb); this.gLap = this.playLoop(B(S.lap), this.gain(1, this.bAmb, this.gain(0.35, this.wet)));
      this.rollPan = c.createPanner(); this.rollPan.panningModel = 'HRTF'; this.rollPan.distanceModel = 'linear'; this.rollPan.rolloffFactor = 0; this.rollPan.connect(this.bSfx);
      this.rollLow = this.filt('lowpass', 5000, 0.4, this.rollPan); this.rollLow.connect(this.gain(0.16, this.wet)); this.gRoll = this.playLoop(B(S.roll), this.rollLow); this.gDeep = this.playLoop(B(S.deep), this.master);
      this.glidePan = c.createPanner(); this.glidePan.panningModel = 'HRTF'; this.glidePan.distanceModel = 'linear'; this.glidePan.rolloffFactor = 0; this.glidePan.connect(this.bSfx); this.glideLow = this.filt('lowpass', 5000, 0.4, this.glidePan); this.glideLow.connect(this.gain(0.20, this.wet)); this.gGlide = this.playLoop(B(S.glide), this.glideLow);
      const loud = (k, wet) => { const p = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'linear'; p.rolloffFactor = 0; p.connect(this.bSfx); const low = this.filt('lowpass', 3000, 0.4, p); low.connect(this.gain(wet, this.wet)); return { p, low, g: this.playLoop(B(S[k]), low) }; }; this.rail = loud('rails', 0.30); this.stairs_ = loud('stairs', 0.12); this.snow = loud('snow', 0.10);
      this.rainLow = this.filt('lowpass', 12000, 0.4, this.bAmb); this.gRain = this.playLoop(B(S.open), this.rainLow); this.gRoof = this.playLoop(B(S.roof), this.bAmb);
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
      const t = this.ctx.currentTime + 0.005, r = this.rng, j = () => 0.85 + r.f() * 0.3, own = { carpet: STEPS * 0.63, earth: STEPS * 0.80, tile: STEPS, stone: STEPS, grass: STEPS, rubber: STEPS, sheet: STEPS, bin: STEPS, metal: STEPS * 0.8, floor: STEPS * 0.62, wade: WET, swim: WET, splash: WET, paddle: WET, emerge: WET }[kind] || 1, out = this.gain(0.75 * own, this.bSfx, this.gain(kind === 'carpet' || kind === 'grass' || kind === 'earth' ? 0.10 : own === WET ? 0.22 : 0.42, this.wet));
      if (kind === 'carpet') { this.burst(out, t, { type: 'lowpass', f: 420 * j(), v: 0.17 * p, tau: 0.035, a: 0.008 }); this.tone(out, t, { f: 82 * j(), f2: 48, v: 0.16 * p, tau: 0.035 }); this.burst(out, t + 0.03, { type: 'highpass', f: 2600, v: 0.012 * p, tau: 0.04, a: 0.02 }); }
      else if (kind === 'tile') { this.burst(out, t, { f: 1900 * j(), q: 1.4, v: 0.3 * p, tau: 0.012 }); this.burst(out, t, { type: 'lowpass', f: 600, v: 0.24 * p, tau: 0.025 }); this.tone(out, t, { f: 125 * j(), f2: 70, v: 0.18 * p, tau: 0.03 }); this.burst(out, t + 0.07, { f: 2600 * j(), q: 2, v: 0.035 * p, tau: 0.014 }); }
      else if (kind === 'stone') { this.burst(out, t, { type: 'lowpass', f: 900 * j(), v: 0.26 * p, tau: 0.022 }); this.tone(out, t, { f: 96 * j(), f2: 58, v: 0.24 * p, tau: 0.034 }); this.burst(out, t + 0.02, { f: 3100 * j(), q: 0.8, v: 0.055 * p, tau: 0.035, a: 0.012 }); this.burst(out, t + 0.08, { f: 1500 * j(), q: 1.5, v: 0.03 * p, tau: 0.02 }); }
      else if (kind === 'earth') { this.burst(out, t, { type: 'lowpass', f: 330 * j(), v: 0.27 * p, tau: 0.032, a: 0.006 }); this.tone(out, t, { f: 74 * j(), f2: 45, v: 0.15 * p, tau: 0.036 }); for (const [e, f, v] of [[0.018, 2400, 0.026], [0.050, 1700, 0.020], [0.085, 2900, 0.012]]) this.burst(out, t + e * j(), { f: f * j(), q: 0.7, v: v * p * j(), tau: 0.020, a: 0.008 }); }   // trodden clay, with grit on it
      else if (kind === 'grass') {                           // never the same step twice running; a run is firmer and a little brighter
        const n = this.turf.length, s = this.ctx.createBufferSource(); this.tread = ((this.tread || 0) + 1 + r.int(n - 1)) % n; s.buffer = this.turf[this.tread]; s.playbackRate.value = (0.9 + r.f() * 0.18) * (p > 0.8 ? 1.07 : 1);
        s.connect(this.filt('lowpass', p > 0.8 ? 6200 : 4300, 0.5, this.gain(Math.min(p, 1.8) * 0.40 * j(), out))); s.start(t);
      }
      else if (kind === 'sheet') { this.burst(out, t, { type: 'lowpass', f: 420 * j(), v: 0.377 * p, tau: 0.030 }); this.burst(out, t, { f: 235 * j(), q: 3.5, v: 0.609 * p, tau: 0.050 }); this.burst(out, t + 0.012, { f: 1500 * j(), q: 0.7, v: 0.072 * p, tau: 0.035, a: 0.014 }); this.burst(out, t + 0.085, { f: 410 * j(), q: 4, v: 0.131 * p, tau: 0.030 }); }   // a sheet of steel that gives, under cloth
      else if (kind === 'bin') { this.burst(out, t, { f: 290 * j(), q: 4, v: 0.797 * p, tau: 0.050 }); this.burst(out, t, { f: 640 * j(), q: 4, v: 0.319 * p, tau: 0.032 }); this.burst(out, t, { f: 1800 * j(), q: 0.9, v: 0.131 * p, tau: 0.010 }); this.burst(out, t + 0.055 + r.f() * 0.02, { f: 1150 * j(), q: 1.6, v: 0.102 * p, tau: 0.013 }); }   // a hollow box of plastic, and its lid
      else if (kind === 'metal') { this.burst(out, t, { type: 'lowpass', f: 700 * j(), v: 0.26 * p, tau: 0.022 }); this.burst(out, t, { f: 330 * j(), q: 3, v: 0.34 * p, tau: 0.030 }); this.burst(out, t + 0.004, { f: 1750 * j(), q: 2.4, v: 0.075 * p, tau: 0.018 }); this.burst(out, t + 0.07, { f: 560 * j(), q: 3, v: 0.070 * p, tau: 0.024 }); }   // ribbed steps of an escalator, hollow underneath
      else if (kind === 'floor') { this.burst(out, t, { type: 'lowpass', f: 480 * j(), v: 0.30 * p, tau: 0.026 }); this.tone(out, t, { f: 104 * j(), f2: 62, v: 0.17 * p, tau: 0.032 }); this.burst(out, t + 0.012, { f: 1350 * j(), q: 1.1, v: 0.040 * p, tau: 0.014 }); }   // the floor of a train: linoleum on plywood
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
    rains(w, player, room) {
      if (!w || (w.rain < 0.01 && !this.raining)) return; this.raining = w.rain >= 0.01;
      const k = Math.pow(w.rain, 1.3), town = !!room.town, below = player.below, inside = player.indoors && !below; this.set(this.gRain.gain, 0.135 * k * (town ? (below ? 0.10 : inside ? 0.30 : 1) : 0.12), 0.25); this.set(this.rainLow.frequency, town && !inside && !below ? 12000 : below ? 350 : 850, 0.25); this.set(this.gRoof.gain, 0.15 * k * (inside ? 1 : below ? 0.25 : 0), 0.25);
      if (w.rumble) { if (town) this.thunder(w.rumble); w.rumble = 0; }   // after the lightning: weather.js
    }
    thunder(near) {                                    // far away: a long low roll, never a crack. near: 0 to 1, the further off the fainter
      const t = this.ctx.currentTime + 0.05, r = this.rng, out = this.gain(0.13 + 0.13 * near, this.bSfx); let u = t; for (let i = 0; i < 5 + r.int(4); i++) { const v = (0.30 + 0.5 * r.f()) * Math.exp(-i * 0.22); this.burst(out, u, { type: 'lowpass', f: 150 - i * 9, f2: 60, v, tau: 0.5 + r.f() * 0.7, a: 0.10 + r.f() * 0.35, hold: 0.2, glide: 1.6 }); u += 0.25 + r.f() * 0.7; }
    }

    // ---- trolleys ------------------------------------------------------------------------------
    trolleys(q) {
      const n = q.noise, c = this.ctx; for (const [x, z, p] of q.bumps.slice(0, 3)) this.clash(x, z, p); q.bumps.length = 0;
      if (!n) { if (this.rolls) { this.rolls = false; this.set(this.gRoll.gain, 0, 0.06); } return; } this.rolls = true;
      const v = Math.min(n.v, 5) / 2.55; this.set(this.gRoll.gain, 0.48 * Math.pow(v, 0.85) * (1 + 0.12 * (n.n - 1)) * (n.soft ? 0.45 : 1) / (1 + n.d * 0.16), 0.05); this.set(this.gRoll.src.playbackRate, 0.52 + 0.48 * v, 0.07);
      this.set(this.rollLow.frequency, (n.soft ? 900 : 7500) * Math.exp(-n.d / 22) * clamp(0.35 + 0.65 * v, 0.3, 1.4), 0.06); this.move(this.rollPan, n.x, 0.6, n.z);
    }
    // ---- wheelchairs ---------------------------------------------------------------------------
    chairs(q) {
      const n = q.noise; for (const [x, z, p] of q.bumps.slice(0, 3)) this.thump(x, z, p); q.bumps.length = 0;
      if (!n) { if (this.glides) { this.glides = false; this.set(this.gGlide.gain, 0, 0.09); } return; } this.glides = true;
      const v = Math.min(n.v, 5) / 2.55; this.set(this.gGlide.gain, 0.52 * Math.pow(v, 0.7) / (1 + n.d * 0.17), 0.07); this.set(this.gGlide.src.playbackRate, 0.42 + 0.58 * Math.min(v, 1.6), 0.09); this.set(this.glideLow.frequency, 6500 * Math.exp(-n.d / 20) * clamp(0.45 + 0.55 * v, 0.4, 1.3), 0.08); this.move(this.glidePan, n.x, 0.35, n.z);
    }
    // Somebody's guitar out of a small amplifier: a string is a breath of noise that goes round and round and gets softer and duller with every turn. n: how far the tune has got
    guitar(out, t, n) {
      const c = this.ctx, sr = 24000, box = this.filt('lowpass', 2300, 0.5, this.filt('highpass', 130, 0.5, out)), TUNE = [[45, 52, 57, 60, 64, 60, 57], [41, 48, 57, 60, 65, 60, 57], [48, 55, 60, 64, 67, 64, 60], [40, 47, 56, 59, 64, 59, 56]][(n || 0) % 4], hum = this.gain(0, box); this.tone(hum, t, { f: 100, v: 0.004, a: 0.4, hold: 3.4, tau: 0.4 }); hum.gain.value = 1;
      TUNE.forEach((m, i) => {
        const f = 440 * Math.pow(2, (m - 69) / 12), D = sr / f - 0.5, k = Math.floor(D), fr = D - k, len = Math.floor(sr * 2.8), b = c.createBuffer(1, len, sr), y = b.getChannelData(0), g = Math.pow(0.001, 1 / (f * (4.2 - i * 0.12))); let w = 0, was = 0; for (let j = 0; j < len; j++) { if (j <= k) { w += ((Math.random() * 2 - 1) - w) * 0.42; y[j] = w * (j < k * 0.14 ? 0.3 : 1); } else { const a = y[j - k] * (1 - fr) + (y[j - k - 1] || 0) * fr; y[j] = g * 0.5 * (a + was); was = a; } }
        const s = c.createBufferSource(), v = this.gain(0, box), u = t + i * 0.36 + Math.random() * 0.025, p = (i ? 0.031 : 0.043) * (0.85 + Math.random() * 0.3); s.buffer = b; s.connect(v); v.gain.setValueAtTime(p, u); v.gain.setTargetAtTime(0, u + 2.1, 0.22); s.start(u); s.stop(u + 2.75);
      });
    }
    thump(x, z, p) {                                       // a dull blow of rubber and cushion, the foot plates that clap once after it, and a spoke that hums a moment
      const L = this.ear3, d = L ? Math.hypot(x - L[0], z - L[1]) : 1, t = this.ctx.currentTime + 0.005, r = this.rng, out = this.at(x, z, d, 0.9 * Math.pow(p, 0.8));
      this.burst(out, t, { type: 'lowpass', f: 420, v: 0.26, tau: 0.032 }); this.tone(out, t, { f: 104, f2: 64, v: 0.060, tau: 0.050 });
      for (const [u, k] of [[0.028 + r.f() * 0.02, 1], [0.085 + r.f() * 0.05, 0.45]]) { this.burst(out, t + u, { f: 1250, q: 1.6, v: 0.060 * k, tau: 0.011 }); for (const f of [520, 1130, 1890]) this.tone(out, t + u, { f: f * (0.96 + r.f() * 0.08), v: 0.012 * k, tau: 0.014 + r.f() * 0.018 }); } this.tone(out, t + 0.01, { f: 1320 + r.f() * 260, v: 0.0022, tau: 0.07 });
    }
    clash(x, z, p) {                                       // the basket gives a jolt: every wire of it, a little after one another, and the thud of the frame
      const L = this.ear3, d = L ? Math.hypot(x - L[0], z - L[1]) : 1, t = this.ctx.currentTime + 0.005, r = this.rng, out = this.at(x, z, d, 0.9 * Math.pow(p, 0.8));
      this.burst(out, t, { type: 'lowpass', f: 900, v: 0.20, tau: 0.022 }); this.tone(out, t, { f: 165, f2: 92, v: 0.05, tau: 0.035 });
      for (let i = 0, u = t; i < 3 + Math.round(p * 5); i++) { const k = Math.exp(-i * 0.42); for (const f of [905, 1480, 2210, 3170, 4420]) if (i === 0 || r.f() < 0.6) this.tone(out, u, { f: f * (0.95 + r.f() * 0.10), v: 0.040 * k * (f < 2000 ? 1 : 0.65), tau: 0.016 + r.f() * 0.034 }); this.burst(out, u, { f: 2900, q: 0.9, v: 0.11 * k, tau: 0.010 }); u += 0.018 + r.f() * 0.040; }
    }

    // ---- the public offices --------------------------------------------------------------------
    // The bell of the screens: two notes out of a small loudspeaker, softer when they are for somebody else; the machine that prints; the stamp
    offices(q) {
      const L = this.ear3, t = this.ctx.currentTime + 0.01, r = this.rng; for (const o of q.calls.slice(0, 3)) {
        const d = Math.hypot(o.x - L[0], o.z - L[1]), out = this.at(o.x, o.z, d, 1);
        if (o.kind === 'call') { const v = o.mine ? 0.034 : 0.0125, box = this.filt('bandpass', 1050, 0.5, out); for (const [f, u] of [[554.4, 0], [440, 0.46]]) { for (const [k, a, tau] of [[1, 1, 0.30], [2.76, 0.42, 0.13], [5.40, 0.20, 0.05], [8.93, 0.08, 0.02]]) this.tone(box, t + u, { f: f * k * (0.998 + r.f() * 0.004), v: v * a, a: 0.004, tau }); this.burst(box, t + u, { f: 1900, q: 0.8, v: v * 0.9, tau: 0.007 }); } if (o.mine) this.syllables(this.filt('bandpass', 1300, 0.9, out), t + 1.35, 7, 168, 0.10, 0.35); }   // struck bars, and a voice nobody has ever understood
        else if (o.kind === 'print') { for (let i = 0; i < 26; i++) this.burst(out, t + 0.10 + i * 0.021, { f: 2500 + (i & 1) * 700, q: 2.2, v: 0.026, tau: 0.006 }); this.burst(out, t, { f: 900, q: 1.4, v: 0.045, tau: 0.012 }); this.burst(out, t + 0.72, { f: 3600, q: 0.9, v: 0.055, tau: 0.022, a: 0.012 }); }
        else { for (const u of [0, 0.42 + r.f() * 0.05]) { this.burst(out, t + u, { type: 'lowpass', f: 700, v: 0.13, tau: 0.030 }); this.tone(out, t + u, { f: 118, f2: 66, v: 0.095, tau: 0.045 }); this.burst(out, t + u + 0.004, { f: 1700, q: 1.2, v: 0.028, tau: 0.012 }); } }
      }
      q.calls.length = 0;
    }

    // ---- the sets in the houses ----------------------------------------------------------------
    // The one that is heard best. A corridor that somebody films is quieter than snow; through a wall only the low part of it comes
    tubes(q, p) {
      const o = q.heard(p); if (!o) { if (this.hissing) { this.hissing = false; this.set(this.snow.g.gain, 0, 0.15); } return; }
      const tau = this.hissing ? 0.12 : 0.05; this.hissing = true; this.set(this.snow.g.gain, SNOW * o.v * (o.ch === 1 ? 1 : 0.5) * this.world.view.U.uPower.value, tau); this.set(this.snow.low.frequency, clamp((o.here ? 6500 : 650) * Math.exp(-o.d / 14) * (o.ch === 2 ? 0.35 : 1), 300, 6500), tau); this.move(this.snow.p, o.x, 0.7, o.z);
    }
    // ---- the metro -----------------------------------------------------------------------------
    // One voice for the train that is heard best, one for the nearest escalator; doors and all the rest as it comes
    metro(q, p) {
      const c = this.ctx, on = q.aboard; let best = null, bv = 0; for (const t of q.trains) { const v = t.v / 18.5; if (v < 0.01) continue; const d = on === t ? 0 : Math.hypot(Math.max(0, Math.abs(t.shown - p.z) - t.len / 2), t.x - p.x), k = Math.pow(v, 0.85) / (1 + d * 0.055) / (on && on !== t ? 3 : 1); if (k > bv) { bv = k; best = { t, d, v }; } }
      const deep = 1 / (1 + p.s * 0.9); if (best && bv > 0.03) { const { t, d, v } = best, mine = on === t; this.railing = true; this.set(this.rail.g.gain, (mine ? 0.40 : 0.62) * bv * (mine ? 1 : deep), 0.12); this.set(this.rail.g.src.playbackRate, 0.45 + 0.55 * v, 0.15); this.set(this.rail.low.frequency, mine ? 1500 + 1100 * v : clamp(3200 * Math.exp(-d / 45) * (p.s ? 0.28 : 1) + 160, 160, 3400), 0.15); this.move(this.rail.p, mine ? p.x : t.x, mine ? 0.6 : 0.5, mine ? p.z - 0.6 : clamp(p.z, t.shown - t.len / 2, t.shown + t.len / 2)); if (!mine && v < 0.42 && v > 0.04 && t.state === 'run' && t.acc < -0.3 && d < 45 && c.currentTime > (this.squeal || 0)) { this.squeal = c.currentTime + 0.5; const o = this.at(t.x, clamp(p.z, t.shown - t.len / 2, t.shown + t.len / 2), d, 0.5 * deep); for (const f of [2350, 3120, 4180]) this.burst(o, c.currentTime + 0.01, { f: f * (0.97 + this.rng.f() * 0.05), q: 22, v: 0.055 * (0.5 + this.rng.f() * 0.5), tau: 0.16, a: 0.20, hold: 0.20 }); } } else if (this.railing) { this.railing = false; this.set(this.rail.g.gain, 0, 0.3); }
      let near = 1e9, at = null; for (const k of this.world.chunks.values()) if (k.metro && !k.off && Math.abs(k.s - p.s) < 2) for (const s of k.metro.steps) if (s.run) { const u = clamp((p.x - s.x) * s.dx + (p.z - s.z) * s.dz, 0, 10.8), X = s.x + s.dx * u, Q = s.z + s.dz * u, d = Math.hypot(X - p.x, Q - p.z, s.y + u / 2 - p.y); if (d < near) { near = d; at = [X, Q]; } }
      const power = this.world.view.U.uPower.value; if (at && near < 24) { this.stepping = true; this.set(this.stairs_.g.gain, 1.7 * power * (1 - near / 24) / (1 + near * 0.20), 0.15); this.set(this.stairs_.g.src.playbackRate, 0.3 + 0.7 * power, 0.3); this.set(this.stairs_.low.frequency, 2600 * Math.exp(-near / 16), 0.15); this.move(this.stairs_.p, at[0], 0.2, at[1]); } else if (this.stepping) { this.stepping = false; this.set(this.stairs_.g.gain, 0, 0.3); }
      const t = c.currentTime + 0.01, r = this.rng; for (const o of q.cues.splice(0).slice(0, 8)) {
        const T = o.t, z = T ? clamp(p.z, o.z - T.len / 2, o.z + T.len / 2) : o.z, d = Math.hypot(o.x - p.x, z - p.z); if (d > 70 || (T && p.s > 1 && !on)) continue; const out = this.at(o.x, z, d, T && T === on ? 0.8 : 1 * (T ? deep : 1));
        if (o.kind === 'open' || o.kind === 'reopen') { this.burst(out, t, { type: 'highpass', f: 2400, v: 0.055, tau: 0.10, a: 0.012, hold: 0.10 }); this.burst(out, t + 0.10, { f: 620, q: 0.9, v: 0.060, tau: 0.16, a: 0.10, hold: 0.9 }); this.burst(out, t + 1.45, { type: 'lowpass', f: 420, v: 0.22, tau: 0.040 }); this.tone(out, t + 1.45, { f: 92, f2: 56, v: 0.10, tau: 0.05 }); }
        else if (o.kind === 'close') { const box = this.filt('bandpass', 1500, 0.6, out); for (const [f, u] of [[659.3, 0], [523.3, 0.30], [659.3, 0.60]]) for (const [k, a, tau] of [[1, 1, 0.16], [2.76, 0.35, 0.07], [5.4, 0.12, 0.03]]) this.tone(box, t + u, { f: f * k, v: 0.030 * a, a: 0.004, tau }); this.burst(out, t + 0.15, { f: 620, q: 0.9, v: 0.060, tau: 0.16, a: 0.10, hold: 1.0 }); this.burst(out, t + 1.52, { type: 'lowpass', f: 520, v: 0.20, tau: 0.045 }); this.tone(out, t + 1.52, { f: 86, f2: 50, v: 0.09, tau: 0.06 }); this.burst(out, t + 1.60, { type: 'highpass', f: 2600, v: 0.035, tau: 0.12, a: 0.01 }); }
        else if (o.kind === 'leave') { this.burst(out, t, { type: 'highpass', f: 1900, v: 0.040, tau: 0.22, a: 0.02, hold: 0.12 }); this.burst(out, t + 0.10, { type: 'lowpass', f: 240, v: 0.16, tau: 0.10 }); }
        else if (o.kind === 'horn') for (const f of [311, 370]) { this.tone(out, t, { type: 'triangle', f, v: 0.16, a: 0.05, hold: 0.55, tau: 0.09 }); this.tone(out, t, { f: f * 2.01, v: 0.04, a: 0.06, hold: 0.5, tau: 0.08 }); }
        else if (o.kind === 'slide') { this.burst(out, t, { f: 540, q: 0.8, v: 0.070, tau: 0.10, a: 0.05, hold: 0.28 }); this.burst(out, t + 0.44, { type: 'lowpass', f: 600, v: 0.16, tau: 0.030 }); }
        else if (o.kind === 'arm') { for (const u of [0, 0.09]) { this.burst(out, t + u, { f: 1250, q: 1.6, v: 0.10, tau: 0.012 }); this.burst(out, t + u, { type: 'lowpass', f: 700, v: 0.12, tau: 0.022 }); } this.modal(out, t, 820 + r.f() * 60, [1, 1.9, 3.1], 0.012, 0.05); }
        else if (o.kind === 'press') { this.burst(out, t, { f: 1500, q: 1.4, v: 0.055, tau: 0.008 }); this.burst(out, t + 0.12, { f: 1100, q: 1.4, v: 0.035, tau: 0.009 }); this.burst(out, t + 0.6, { type: 'lowpass', f: 150, v: 0.09, tau: 0.7, a: 0.5, hold: 1.6 }); this.burst(out, t + 3.2, { type: 'lowpass', f: 300, v: 0.10, tau: 0.06 }); }
        else if (o.kind === 'dial') { for (const u of [0, 0.055]) { this.burst(out, t + u, { f: 1250, q: 1.3, v: 0.060, tau: 0.007 }); this.burst(out, t + u, { type: 'lowpass', f: 480, v: 0.070, tau: 0.014 }); } if (o.off) { this.burst(out, t + 0.07, { type: 'highpass', f: 3200, v: 0.010, tau: 0.16, a: 0.01 }); for (let i = 0; i < 5; i++) this.burst(out, t + 0.5 + i * 0.35 + r.f() * 0.3, { f: 4200, q: 1.5, v: 0.010 * (1 - i * 0.15), tau: 0.004 }); } }      // the knob of a television set falls into the next notch; switched off, the glass crackles
        else if (o.kind === 'nudge') { if (o.soft) { this.burst(out, t, { type: 'lowpass', f: 320, v: 0.07, tau: 0.045 }); this.tone(out, t, { f: 128, f2: 92, v: 0.030, tau: 0.06 }); } else for (const [u, k] of [[0, 1], [0.06 + r.f() * 0.04, 0.4]]) this.modal(out, t + u, 1650 + r.f() * 300, [1, 1.72, 2.6], 0.010 * k, 0.035); }      // a ball, a can
        else if (o.kind === 'ring') { for (let i = 0; i < 24; i++) { const u = t + i * 0.042, f = i & 1 ? 1318 : 1046; for (const [k, v, tau] of [[1, 0.0055, 0.07], [2.63, 0.0022, 0.035], [4.9, 0.0007, 0.015]]) this.tone(out, u, { f: f * k * (0.999 + r.f() * 0.002), v: v * Math.min(1, 0.4 + i * 0.1), a: 0.002, tau }); this.burst(out, u, { f: 3100, q: 1.2, v: 0.003, tau: 0.003 }); } }      // two bells and a clapper between them, for a second
        else if (o.kind === 'talk' || o.kind === 'hook') { for (const u of [0, 0.07]) { this.burst(out, t + u, { f: 1350, q: 1.4, v: 0.060, tau: 0.008 }); this.burst(out, t + u, { type: 'lowpass', f: 420, v: 0.05, tau: 0.02 }); } if (o.kind === 'talk') { const line = this.filt('bandpass', 1250, 1.4, out); this.burst(line, t + 0.35, { f: 1800, q: 0.5, v: 0.010, tau: 0.9, a: 0.1, hold: 2.6 }); this.syllables(line, t + 0.8, 12, 142, 0.060, 0.32); } }      // the hook, a line full of noise, and somebody at the other end of it
        else if (o.kind === 'wink') { this.burst(out, t, { f: o.off ? 1500 : 2100, q: 1.6, v: 0.030, tau: 0.006 }); this.burst(out, t, { type: 'lowpass', f: 500, v: 0.035, tau: 0.010 }); }
        else if (o.kind === 'flash') { this.burst(out, t, { type: 'lowpass', f: 620, v: 0.10, tau: 0.018 }); this.burst(out, t, { type: 'highpass', f: 3800, v: 0.030, tau: 0.012 }); }
        else if (o.kind === 'slip') { for (let i = 0; i < 16; i++) this.burst(out, t + 0.35 + i * 0.042, { f: 1500 + 260 * (i & 1), q: 1.6, v: 0.016, tau: 0.010 }); this.burst(out, t + 1.08, { type: 'highpass', f: 3000, v: 0.030, tau: 0.015 }); }      // a machine thinks it over and prints something
        else if (o.kind === 'coin') { for (const [u, k] of [[0, 1], [0.11, 0.55], [0.17, 0.32], [0.205, 0.18]]) { for (const f of [3150, 5230, 7440]) this.tone(out, t + u, { f: f * (0.98 + r.f() * 0.04), v: 0.0075 * k * (f < 4000 ? 1 : 0.6), tau: 0.045 }); this.burst(out, t + u, { f: 4200, q: 1.2, v: 0.028 * k, tau: 0.006 }); } }      // a coin, and how it comes to rest
        else if (o.kind === 'bell') { for (const [k, a, tau] of [[1, 1, 0.55], [2.74, 0.55, 0.24], [5.35, 0.22, 0.09]]) this.tone(out, t, { f: 1980 * k * (0.998 + r.f() * 0.004), v: 0.0055 * a, a: 0.002, tau }); this.burst(out, t, { f: 3300, q: 1, v: 0.013, tau: 0.005 }); }
        else if (o.kind === 'pluck') this.guitar(out, t + 0.7, o.n);
        else if (o.kind === 'rustle') for (let i = 0, u = t; i < 7; i++) { this.burst(out, u, { type: 'highpass', f: 2600 + r.f() * 1800, v: 0.010 + r.f() * 0.014, tau: 0.02 + r.f() * 0.03, a: 0.012 }); u += 0.07 + r.f() * 0.13; }      // paper
        else if (o.kind === 'relay') { this.burst(out, t, { type: 'lowpass', f: 900, v: 0.10, tau: 0.012 }); this.burst(out, t + 0.012, { f: 1700, q: 1.2, v: 0.035, tau: 0.006 }); if (o.near) for (const u of [0.23, 0.55, 0.82]) this.burst(out, t + u + r.f() * 0.03, { f: 4300, q: 2.4, v: 0.020, tau: 0.007 }); }      // a relay in some cupboard, and the tubes that catch
        else if (o.kind === 'boom') { this.burst(out, t, { type: 'lowpass', f: 700, v: 0.05, tau: 0.014 }); if (!o.shut) { this.tone(out, t + 0.05, { f: 96, f2: 118, glide: 0.9, v: 0.016, a: 0.08, hold: 0.9, tau: 0.10 }); this.burst(out, t + 0.05, { f: 520, q: 0.8, v: 0.014, a: 0.08, hold: 0.9, tau: 0.10 }); } else this.burst(out, t, { type: 'lowpass', f: 380, v: 0.07, tau: 0.03 }); }      // the motor of a barrier
        else if (o.kind === 'drip') { for (const [u, k, f] of [[0, 1, 980 + r.f() * 420], [0.035 + r.f() * 0.03, 0.45, 620 + r.f() * 200], [0.11 + r.f() * 0.05, 0.22, 1500 + r.f() * 500]]) this.tone(out, t + u, { f, v: 0.012 * k, a: 0.001, tau: 0.026 }); this.burst(out, t, { f: 2600, q: 0.9, v: 0.006, tau: 0.004 }); }      // a drop into a bucket with some water in it
        else if (o.kind === 'tell') { const box = this.filt('bandpass', 1050, 0.5, out); for (const [f, u] of [[523.3, 0], [659.3, 0.34], [784, 0.68]]) for (const [k, a, tau] of [[1, 1, 0.30], [2.76, 0.30, 0.11], [5.4, 0.10, 0.04]]) this.tone(box, t + u, { f: f * k, v: 0.010 * a, a: 0.004, tau }); this.syllables(this.filt('bandpass', 1300, 0.9, out), t + 1.5, 9, 196, 0.045, 0.35); }      // three notes, and a voice out of the ceiling that says where one is; nobody ever understands it
        else if (o.kind === 'door') { this.burst(out, t, { f: 900, q: 1.2, v: 0.055, tau: 0.018 }); this.burst(out, t + 0.05, { f: 380, q: 0.8, v: 0.045, tau: 0.20, a: 0.10, hold: 0.1 }); }
      }
    }

    // ---- the buses -----------------------------------------------------------------------------
    // Two engines at most: of the one somebody sits in or the nearest, and of the next one. A diesel is a low beat with a little rattle on it; it climbs as the bus gathers speed and falls back when it changes gear. Then the tyres, and all that works with compressed air
    bus(q, p) {
      const c = this.ctx, on = q.aboard, near = q.buses.map(t => ({ t, d: t === on ? 0 : Math.hypot(Math.max(0, Math.abs(t.shown - p.z) - t.K.L), t.x - p.x, (p.s || 0) * 3.5) })).sort((a, b) => a.d - b.d); if (!this.motors) { if (!near.length) return; this.motors = [0, 1].map(() => { const o = c.createOscillator(), h = c.createOscillator(), out = this.filt('lowpass', 900, 0.4), g = this.gain(0), pan = c.createPanner(), sub = this.gain(0.55, out), body = this.filt('bandpass', 190, 0.8, out), rough = this.gain(0.0, body); pan.panningModel = 'HRTF'; pan.distanceModel = 'linear'; pan.rolloffFactor = 0; o.type = 'triangle'; h.type = 'sawtooth'; o.connect(sub); h.connect(rough); out.connect(g); g.connect(pan); pan.connect(this.bSfx); const wet = this.gain(0.25, this.wet); g.connect(wet); o.start(); h.start(); const n = c.createBufferSource(); n.buffer = this.noise; n.loop = true; const nl = this.filt('bandpass', 420, 0.5), ng = this.gain(0, pan), flut = this.gain(1, ng); n.connect(nl); nl.connect(flut); n.start(); const wob = this.gain(0, flut.gain); h.connect(wob); return { o, h, out, g, pan, rough, nl, ng, wob, of: null }; }); }
      for (let i = 0; i < 2; i++) { const e = this.motors[i], x = near[i]; if (!x || x.d > 46 || x.t.kind === 'green' && x.t.v < 0.05) { if (e.on) { e.on = false; this.set(e.g.gain, 0, 0.25); this.set(e.ng.gain, 0, 0.25); } continue; } e.on = true;
        const { t, d } = x, mine = t === on, v = t.v, pull = clamp((t.acc || 0) / 0.8, 0, 1) * (t.state === 'run' ? 1 : 0), gear = v < 2.6 ? 0 : v < 5.2 ? 1 : 2, f = t.kind === 'green' ? 58 + v * 30 : 27 + (v < 0.2 ? 0 : 9 + 17 * (v - [0, 2.6, 5.2][gear]) / 2.9) + pull * 4 + Math.sin(c.currentTime * 5.1 + i * 2) * 0.35 + (this.rng.f() - 0.5) * 0.9, far = 1 / (1 + d * 0.16), k = (mine ? 0.62 : 1) * far * (i ? 0.7 : 1), soft = t.kind === 'green' ? 0.13 : 1; this.set(e.o.frequency, f * 2, 0.16); this.set(e.h.frequency, f, 0.16); this.set(e.g.gain, k * soft * (0.040 + 0.030 * pull + 0.012 * Math.min(1, v / 4)), 0.18); this.set(e.rough.gain, 0.22 + 0.16 * pull, 0.2); this.set(e.out.frequency, mine ? 420 + 240 * pull : clamp(1100 * Math.exp(-d / 22), 170, 1100), 0.2); this.set(e.ng.gain, k * (0.022 * soft + 0.040 * Math.min(1, v / 8) + 0.030 * pull * soft), 0.2); this.set(e.nl.frequency, 260 + 70 * v + 90 * pull, 0.2); this.set(e.wob.gain, 0.60 * soft, 0.3); this.move(e.pan, mine ? p.x + (t.d < 0 ? -0.2 : 0.2) : t.x, 0.6, mine ? p.z - t.d * 1.6 : clamp(p.z, t.shown - t.K.L, t.shown + t.K.L)); }
      for (const o of this.world.traffic.cues.splice(0).slice(0, 2)) { const d = Math.hypot(o.x - p.x, o.z - p.z), out = this.at(o.x, o.z, d, on ? 0.35 : 1), t = c.currentTime + 0.01; this.burst(out, t, { f: 430, f2: 300, q: 0.5, v: 0.024, a: 1.3, hold: 0.25, tau: 0.75, glide: 3 }); this.burst(out, t, { type: 'lowpass', f: 130, v: 0.032, a: 1.4, hold: 0.2, tau: 0.6 }); }      // tyres on the street outside
      const t0 = c.currentTime + 0.01, r = this.rng; for (const o of q.cues.splice(0).slice(0, 8)) {
        const T = o.t, z = T ? clamp(p.z, o.z - T.K.L, o.z + T.K.L) : o.z, d = Math.hypot(o.x - p.x, z - p.z, T && T !== on ? p.s * 3.5 : 0); if (d > 42) continue; const out = this.at(o.x, z, d, T && T === on ? 0.8 : 1);
        if (o.kind === 'halt') { this.burst(out, t0 + 0.25, { type: 'highpass', f: 2300, v: 0.050, tau: 0.16, a: 0.01, hold: 0.10 }); this.burst(out, t0 + 0.02, { type: 'lowpass', f: 210, v: 0.08, tau: 0.08 }); }
        else if (o.kind === 'open' || o.kind === 'reopen' || o.kind === 'close') { const late = o.kind === 'close' ? 0.55 : 0; if (late) for (const u of [0, 0.22]) for (const [k, v, tau] of [[1, 0.010, 0.07], [2.4, 0.004, 0.03]]) this.tone(out, t0 + u, { f: 1180 * k, v, a: 0.003, tau }); this.burst(out, t0 + late, { type: 'highpass', f: 2700, v: 0.045, tau: 0.13, a: 0.01, hold: 0.06 }); this.burst(out, t0 + late + 0.06, { f: 480, q: 0.8, v: 0.045, tau: 0.14, a: 0.08, hold: 0.55 }); this.burst(out, t0 + late + 1.0, { type: 'lowpass', f: 430, v: 0.14, tau: 0.035 }); this.tone(out, t0 + late + 1.0, { f: 98, f2: 60, v: 0.05, tau: 0.045 }); }
        else if (o.kind === 'leave') { this.burst(out, t0, { type: 'highpass', f: 1700, v: 0.060, tau: 0.20, a: 0.008, hold: 0.05 }); this.burst(out, t0 + 0.30, { type: 'lowpass', f: 260, v: 0.08, tau: 0.08 }); }
        else if (o.kind === 'bell') for (const [u, f] of [[0, 1318.5], [0.16, 1046.5]]) for (const [k, a, tau] of [[1, 1, 0.22], [2.76, 0.22, 0.07], [5.4, 0.07, 0.03]]) this.tone(out, t0 + u, { f: f * k, v: 0.008 * a, a: 0.003, tau });      // ding, dong, over the driver's place
        else if (o.kind === 'horn') for (const f of [392, 494]) { this.tone(out, t0, { type: 'triangle', f, v: 0.075, a: 0.02, hold: 0.30, tau: 0.06 }); this.tone(out, t0, { f: f * 2.01, v: 0.018, a: 0.02, hold: 0.28, tau: 0.05 }); }
        else if (o.kind === 'arm') { for (const u of [0, 0.09]) { this.burst(out, t0 + u, { f: 1250, q: 1.6, v: 0.10, tau: 0.012 }); this.burst(out, t0 + u, { type: 'lowpass', f: 700, v: 0.12, tau: 0.022 }); } this.modal(out, t0, 820 + r.f() * 60, [1, 1.9, 3.1], 0.012, 0.05); }
      }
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
        shutter: () => { const n = 30 + r.int(12), soft = this.gain(0.38, out), g = this.filt('lowpass', 2300, 0.7, soft); for (let i = 0, u = t; i < n; i++) { this.burst(g, u, { f: J(1150), q: 1.4, v: 0.16 + r.f() * 0.10, tau: 0.022 }); u += 0.075 + 0.02 * Math.sin(i * 0.4) + r.f() * 0.012; if (i === n - 1) { this.burst(soft, u, { type: 'lowpass', f: 420, v: 0.9, tau: 0.10 }); this.modal(soft, u, J(150), [1, 2.2, 3.7], 0.16, 0.4); } } this.burst(g, t, { type: 'lowpass', f: 260, v: 0.35, a: 0.3, hold: n * 0.08, tau: 0.2 }); },      // the shop at the far end lets its blind down
        cart: () => { const n = 26 + r.int(20); for (let i = 0, u = t; i < n; i++) { const k = Math.sin(i / n * 3.14); this.burst(out, u, { f: J(2700), q: 2.2, v: 0.17 * k, tau: 0.012 }); if (r.f() < 0.4) this.modal(out, u, J(1900), [1, 1.7, 2.6], 0.030 * k, 0.05); u += 0.045 + r.f() * 0.06; } this.burst(out, t + n * 0.075, { type: 'lowpass', f: 800, v: 0.35, tau: 0.04 }); },
        gurgle: () => { for (let i = 0, u = t; i < 22; i++) { this.bloop(out, u, 130 + r.f() * 260, 0.4); u += 0.05 + r.f() * 0.16; } },
        groan: () => { for (const k of [1, 1.503, 2.01]) { const s = this.tone(out, t, { f: J(88) * k, f2: 61 * k, glide: 3.6, v: 0.2 / k, a: 1.1, hold: 1.4, tau: 0.8 }); const l = this.ctx.createOscillator(), g = this.gain(14, s.detune); l.frequency.value = 0.7; l.connect(g); l.start(t); l.stop(t + 8); } },
      };
      (K[kind] || K.slam)();
    }
    farEvent(player, pool, lot) {
      const r = this.rng, a = r.f() * 6.283, d = 9 + r.f() * 20, office = [['slam', 4], ['steps', 4], ['knock', 2.5], ['creak', 3], ['pipe', 2], ['rumble', 2.5], ['phone', 1.6], ['whisper', 1.2], ['tannoy', 1.4], ['humming', 1.5], ['crowd', 0.8]], pools = [['plunge', 4], ['crowd', 3], ['whistle', 2], ['gurgle', 3], ['groan', 2], ['pipe', 2.5], ['steps', 1.2], ['slam', 1.2], ['tannoy', 1.6], ['humming', 1.3], ['rumble', 1.4]];
      let k; do k = r.weighted(lot ? [['slam', 4], ['steps', 3], ['shutter', 3], ['cart', 3.5], ['rumble', 3], ['creak', 1.2], ['knock', 1]] : pool > 0.5 ? pools : office); while (k === this.lastFar); this.lastFar = k;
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
      this.ear3 = [player.x, player.z]; this.trolleys(this.world.trolleys); this.chairs(this.world.chairs); this.swings(this.world.swings); this.offices(this.world.tickets); this.metro(this.world.metro, player); this.bus(this.world.buses, player); this.tubes(this.world.tubes, player); this.dt = dt; this.rains(env.weather, player, env.room);
      if (!env.playing) return;
      this.tMus -= dt; if (this.tMus < 0) { this.tMus = 0.15; this.music(player); }
      const quiet = env.room.pool ? env.room.lap === 0 : env.room.hum === 0;    // in the still parts there is only you
      this.nextFar -= dt * (quiet ? 0.2 : 1); if (this.nextFar < 0) { this.nextFar = 24 + this.rng.f() * 36; this.farEvent(player, env.pool, room0.theme === Z.GARAGE); }
      this.nextDrip -= dt * (quiet ? 0.15 : 1); if (this.nextDrip < 0) {
        this.nextDrip = (this.nearWater > 0.2 || env.pool > 0.5 ? 1.5 : 8) + this.rng.f() * 7;
        if (env.pool > 0.3 || this.nearWater > 0) { const a = this.rng.f() * 6.283, d = 2 + this.rng.f() * 9, o = this.at(player.x + Math.cos(a) * d, player.z + Math.sin(a) * d, d, 1.1), f = 700 + this.rng.f() * 900; this.tone(o, c.currentTime, { f, f2: f * 2.1, glide: 0.05, v: 0.24, tau: 0.02 }); this.burst(o, c.currentTime, { f: 3000, q: 1, v: 0.05, tau: 0.006 }); }
      }
    }
  };
});
