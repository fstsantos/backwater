/* The songs. Each is written out as notes, played by small synthesised instruments into an offline
   buffer the first time you come near it, aged like tape or shellac, and then looped.
   "daisy" is Daisy Bell (Harry Dacre, 1892) and "gymno" is Gymnopedie No. 1 (Erik Satie, 1888), both in the
   public domain. The other four were written for this maze. */
'use strict';
(function (BR) {
  const { Rng } = BR, SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const midi = s => { const m = /^([A-G])([#b]?)(\d)$/.exec(s); return SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (+m[3] + 1) * 12; };
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  const notes = str => str.trim().split(/\s+/).filter(s => s !== '|').map(s => { const [n, d] = s.split(':'); return [n === 'r' ? null : midi(n), +(d || 1)]; });
  const chord = str => str.trim().split(/\s+/).map(midi);

  // ---- instruments -----------------------------------------------------------------------------
  function band(c, out, rng) {
    const wave = amps => { const im = new Float32Array(amps.length + 1); amps.forEach((a, i) => { im[i + 1] = a; }); return c.createPeriodicWave(new Float32Array(im.length), im); };
    const W = { piano: wave([1, 0.48, 0.3, 0.17, 0.12, 0.09, 0.03, 0.04, 0.02]), reed: wave([1, 0.05, 0.55, 0.05, 0.32, 0.06, 0.16, 0.04, 0.08]), flute: wave([1, 0.22, 0.06, 0.02]), brass: wave([0.7, 1, 0.85, 0.6, 0.42, 0.3, 0.2, 0.13, 0.08]) };
    const nb = c.createBuffer(1, c.sampleRate, c.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = rng.f() * 2 - 1;
    const G = (v, dst) => { const g = c.createGain(); g.gain.value = v; g.connect(dst || out); return g; };
    const F = (type, f, q, dst) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(dst); return b; };
    const O = (type, f, t, end, dst, det) => { const o = c.createOscillator(); if (typeof type === 'string') o.type = type; else o.setPeriodicWave(type); o.frequency.value = f; o.detune.value = det || 0; o.connect(dst); o.start(t); o.stop(end); return o; };
    const hit = (g, t, v, a, tau) => { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setTargetAtTime(0, t + a, tau); };
    const held = (g, t, v, a, len, rel) => { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setValueAtTime(v, Math.max(t + a, t + len - rel)); g.gain.linearRampToValueAtTime(0, Math.max(t + a, t + len - rel) + rel * 1.6); };
    const vib = (o, t, len, rate, cents) => { const l = c.createOscillator(), g = c.createGain(); l.frequency.value = rate; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(cents, t + Math.min(0.5, len)); l.connect(g); g.connect(o.detune); l.start(t); l.stop(t + len + 1); };
    const noise = (t, len, v, type, f, q, tau) => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = nb; s.connect(F(type, f, q, g)); g.connect(out); hit(g, t, v, 0.002, tau); s.start(t, rng.f() * 0.5, len); };
    const off = m => (BR.hash01(m, 7, 1933) - 0.5) * 16;   // an instrument nobody has tuned in decades
    return {
      piano(t, m, v, len) {
        const f = hz(m), g = G(0), lp = F('lowpass', Math.min(9000, f * 8), 0.3, g), end = t + len + 1.4, d = off(m);
        lp.frequency.setTargetAtTime(Math.max(500, f * 2.6), t, 0.35);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.005); g.gain.setTargetAtTime(v * 0.18, t + 0.005, 0.25 + (90 - m) * 0.012); g.gain.setTargetAtTime(0, t + len, 0.22);
        O(W.piano, f, t, end, lp, d - 3); O(W.piano, f, t, end, lp, d + 4);
      },
      musicBox(t, m, v) { const f = hz(m); [[1, 1, 0.9], [3.0, 0.22, 0.3], [6.24, 0.12, 0.1], [2, 0.12, 0.5]].forEach(([r, a, tau]) => { if (f * r < 11000) { const g = G(0); hit(g, t, v * a, 0.002, tau); O('sine', f * r, t, t + tau * 6, g, off(m) * 0.5); } }); noise(t, 0.03, v * 0.12, 'highpass', 3500, 0.5, 0.006); },
      rhodes(t, m, v, len) {
        const f = hz(m), g = G(0), car = O('sine', f, t, t + len + 0.8, g, off(m) * 0.3), md = c.createGain(), tn = c.createGain();
        md.gain.setValueAtTime(f * 1.1 * v * 6, t); md.gain.setTargetAtTime(f * 0.12, t, 0.25); O('sine', f, t, t + len + 0.8, md); md.connect(car.frequency);
        tn.gain.setValueAtTime(f * 0.5, t); tn.gain.setTargetAtTime(0, t, 0.05); O('sine', f * 14, t, t + 0.4, tn); tn.connect(car.frequency);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.006); g.gain.setTargetAtTime(v * 0.35, t + 0.006, 0.7); g.gain.setTargetAtTime(0, t + len, 0.12);
      },
      strings(t, m, v, len, cut) { const g = G(0), lp = F('lowpass', cut || 1300, 0.4, g); held(g, t, v, Math.min(0.35, len * 0.3), len, 0.3); for (const d of [-9, 1, 8]) vib(O('sawtooth', hz(m), t, t + len + 0.6, lp, d), t, len, 4.6 + d * 0.05, 7); },
      reed(t, m, v, len) { const g = G(0), lp = F('lowpass', 2100, 0.5, g); held(g, t, v, 0.045, len, 0.07); const o = O(W.reed, hz(m), t, t + len + 0.3, lp); o.detune.setValueAtTime(-35, t); o.detune.linearRampToValueAtTime(0, t + 0.07); vib(o, t, len, 5.1, 14); },
      muted(t, m, v, len) { const g = G(0), bp = F('bandpass', 1500, 1.1, g); held(g, t, v * 2, 0.05, len, 0.08); vib(O(W.brass, hz(m), t, t + len + 0.3, bp), t, len, 5.4, 18); },
      flute(t, m, v, len) { const g = G(0); held(g, t, v, 0.06, len, 0.09); vib(O(W.flute, hz(m), t, t + len + 0.3, g), t, len, 5, 13); noise(t, 0.12, v * 0.25, 'bandpass', hz(m) * 2, 2, 0.05); },
      vibes(t, m, v, len) { const f = hz(m), tr = c.createGain(), l = c.createOscillator(), lg = c.createGain(); tr.gain.value = 0.8; tr.connect(out); l.frequency.value = 5.3; lg.gain.value = 0.2; l.connect(lg); lg.connect(tr.gain); l.start(t); l.stop(t + len + 2.6); [[1, 1, 0.8], [4, 0.18, 0.25], [9.9, 0.05, 0.06]].forEach(([r, a, tau]) => { if (f * r < 11000) { const g = G(0, tr); hit(g, t, v * a, 0.003, tau); O('sine', f * r, t, t + len + 2.6, g); } }); },
      sax(t, m, v, len) { const g = G(0), lp = F('lowpass', 1500, 2.2, g); held(g, t, v, 0.07, len, 0.12); lp.frequency.setValueAtTime(700, t); lp.frequency.linearRampToValueAtTime(1900, t + 0.18); for (const d of [-5, 5]) { const o = O('sawtooth', hz(m), t, t + len + 0.4, lp, d); o.detune.setValueAtTime(d - 60, t); o.detune.linearRampToValueAtTime(d, t + 0.09); vib(o, t, len, 4.7, 16); } },
      bass(t, m, v, len) { const g = G(0), lp = F('lowpass', 420, 1, g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.012); g.gain.setTargetAtTime(v * 0.4, t + 0.012, 0.3); g.gain.setTargetAtTime(0, t + len, 0.06); O('triangle', hz(m), t, t + len + 0.5, lp); O('sine', hz(m), t, t + len + 0.5, g); },
      choir(t, m, v, len, open) { const g = G(0); held(g, t, v, len * 0.32, len, len * 0.3); const vow = open ? [[720, 5, 1], [1150, 7, 0.55], [2700, 8, 0.12]] : [[380, 5, 1], [820, 7, 0.4], [2400, 8, 0.05]]; for (const [f, q, a] of vow) { const k = G(a, g), b = F('bandpass', f, q, k); for (const d of [-13, -4, 6, 14]) vib(O('sawtooth', hz(m), t, t + len + 2, b, d), t, len, 4 + d * 0.06, 9); } },
      sine(t, m, v, len, a) { const g = G(0); held(g, t, v, a || 1, len, a || 1); O('sine', hz(m), t, t + len + 2, g); },
      kick(t, v) { const g = G(0), o = O('sine', 50, t, t + 0.5, g); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.09); hit(g, t, v, 0.002, 0.11); },
      snare(t, v) { noise(t, 0.4, v, 'bandpass', 1700, 0.6, 0.09); const g = G(0); hit(g, t, v * 0.6, 0.002, 0.04); O('triangle', 190, t, t + 0.3, g); },
      hat(t, v, tau) { noise(t, 0.3, v, 'highpass', 6500, 0.7, tau || 0.025); },
      brush(t, v) { noise(t, 0.3, v, 'bandpass', 3800, 0.5, 0.07); },
      rim(t, v) { noise(t, 0.05, v, 'bandpass', 2300, 6, 0.012); },
    };
  }

  // ---- scores ----------------------------------------------------------------------------------
  const SONGS = {
    // Slow foxtrot, AABA, for a ballroom that closed in 1938
    ballroom: { beats: 128, bpm: 82, hp: 260, lp: 2700, wow: 0.0022, crackle: 1, play(k, B, rng) {
      const A = ['F2 A3 C4 D4', 'F2 A3 C4 D4', 'D2 F#3 C4 E4', 'D2 F#3 C4 D4', 'G2 F3 Bb3 D4', 'C2 E3 Bb3 D4', 'F2 A3 C4 D4', 'C2 E3 Bb3 C4'];
      const M = ['Bb1 F3 Bb3 D4', 'Bb1 F3 Bb3 Db4', 'F2 A3 C4 D4', 'D2 F#3 C4 D4', 'G2 F3 B3 D4', 'G2 F3 B3 D4', 'G2 F3 Bb3 D4', 'C2 E3 Bb3 D4'];
      [...A, ...A, ...M, ...A].forEach((s, i) => {
        const n = chord(s), b = i * 4, up = i % 2 ? n[0] : n[0] + 7;
        k.bass(B(b), n[0], 0.26, B(0.9)); k.bass(B(b + 2), up > 45 ? up - 12 : up, 0.22, B(0.9));
        for (const o of [1, 3]) for (const m of n.slice(1)) k.piano(B(b + o) + rng.f() * 0.012, m, 0.055, B(0.35));
        for (const m of n.slice(1)) k.strings(B(b), m + (i > 15 && i < 24 ? 12 : 0), 0.013, B(4), 1500);
        for (const o of [1, 3]) k.brush(B(b + o), 0.022); k.brush(B(b), 0.01); k.brush(B(b + 2), 0.01);
      });
      const a1 = 'C5:1.5 D5:.5 C5 A4 | F4:3 r | A4:1.5 Bb4:.5 A4 F#4 | D4:3 r | G4 Bb4 D5 F5 | E5:2 D5 Bb4 | A4:3 C5 | Bb4 G4 C5:2', a2 = 'C5:1.5 D5:.5 C5 A4 | F4:3 r | A4:1.5 Bb4:.5 A4 F#4 | D4:3 r | G4 Bb4 D5 F5 | E5:2 D5 E5 | F5:4 | r:2 F5 E5';
      const m = 'D5:2 F5:2 | Db5:3 Bb4 | C5:2 A4:2 | F#4:3 A4 | B4:1.5 C5:.5 D5:2 | F5 D5 B4:2 | Bb4:2 D5:2 | C5:3 r';
      let b = 0;
      for (const [str, who, v] of [[a1, 'reed', 0.13], [a2, 'reed', 0.13], [m, 'muted', 0.11], [a2, 'reed', 0.13]]) for (const [n, d] of notes(str)) { if (n) { k[who](B(b) + rng.f() * 0.02, n, v, B(d) * 0.96); if (who === 'reed' && b >= 96) k.strings(B(b), n + 12, 0.02, B(d), 2400); } b += d; }
    } },

    // A music box running down
    daisy: { beats: 99, bpm: 104, hp: 200, lp: 7000, wow: 0.0008, crackle: 0.12, slow: 78, play(k, B, rng) {
      const mel = 'D5:3 B4:3 G4:3 D4:3 E4 F#4 G4 E4:2 G4 D4:6 A4:3 D5:3 B4:3 G4:3 E4 F#4 G4 A4:2 B4 A4:5 B4 C5 B4 A4 D5:2 B4 A4 G4:4 A4 B4:2 G4 E4:2 G4 E4 D4:4 D4 G4:2 B4 A4:2 D4 G4:2 B4 A4 B4 C5 D5 B4 G4 A4:2 D4 G4:6';
      const C = { G: 'G3 B3 D4', C: 'C4 E4 G4', D: 'D3 A3 F#4', A: 'A3 C#4 G4' };
      let b = 0; for (const [n, d] of notes(mel)) { k.musicBox(B(b) + rng.f() * 0.012, n + 12, 0.2); b += d; }
      'G G G G C C G G D D G G A A D D D G G G G C G G G D G D G D G G'.split(' ').forEach((c, i) => { const n = chord(C[c]); [0, 1, 2].forEach(j => k.musicBox(B(i * 3 + j) + rng.f() * 0.015, n[j], j ? 0.055 : 0.09)); });
    } },

    // Satie on an upright piano in another room
    gymno: { beats: 78, bpm: 64, tail: 11, hp: 120, lp: 3400, wow: 0.0014, crackle: 0.45, play(k, B, rng) {
      const G = ['G2', 'B3 D4 F#4'], D = ['D2', 'A3 C#4 F#4'], bars = [G, D, G, D, G, D, G, D, G, D, G, D, G, D, G, D, ['F#2', 'A3 C#4 F#4'], ['B1', 'B3 D4 F#4'], ['E2', 'G3 B3 E4'], ['E2', 'G3 B3 D4'], ['A2', 'G3 C#4 E4'], ['A2', 'G3 B3 E4'], D, G, D, D];
      bars.forEach(([lo, hi], i) => { k.piano(B(i * 3), midi(lo), 0.17, B(2.9)); for (const m of chord(hi)) k.piano(B(i * 3 + 1) + rng.f() * 0.02, m, 0.06, B(1.95)); });
      const mel = 'r:12 r F#5 A5 G5 F#5 C#5 B4 C#5 D5 A4:3 F#4:12 r F#5 A5 G5 F#5 C#5 B4 C#5 D5 A4:3 C#5:3 F#5:3 E4:9 r:3';
      let b = 0; for (const [n, d] of notes(mel)) { if (n) k.piano(B(b) + rng.f() * 0.025, n, 0.21, B(d) * 1.02); b += d; }
    } },

    // Bossa for waiting on hold
    muzak: { beats: 128, bpm: 98, hp: 230, lp: 4200, wow: 0.0009, crackle: 0.08, play(k, B) {
      const ch = ['C2 E4 G4 B4 D5', 'C2 E4 G4 B4 D5', 'D2 F4 A4 C5 E5', 'G2 F4 A4 B4 E5', 'E2 D4 G4 B4', 'A1 C#4 G4 Bb4', 'D2 F4 A4 C5 E5', 'G2 F4 A4 B4 E5', 'F2 E4 A4 C5', 'F2 D4 Ab4 C5', 'E2 D4 G4 B4', 'A1 C#4 G4 Bb4', 'D2 F4 A4 C5 E5', 'G2 F4 A4 B4', 'C2 E4 A4 D5', 'G2 F4 A4 B4'];
      const mel = 'G5:1.5 E5:.5 D5 B4 | D5:3 r | F5:1.5 D5:.5 C5 A4 | B4:2.5 A4:.5 B4 | D5:1.5 B4:.5 G4 B4 | C#5:3 E5 | F5 E5:.5 D5:.5 C5 D5 | E5:2 D5:2 | C5 E5 G5 A5 | Ab5:2 F5 D5 | G5:1.5 E5:.5 D5 B4 | C#5:2 E5 G5 | F5:1.5 E5:.5 D5 A4 | B4:2 D5:2 | C5:4 | r:4';
      for (let p = 0; p < 2; p++) {
        ch.forEach((s, i) => { const n = chord(s), b = p * 64 + i * 4, hits = i % 2 ? [0.5, 2, 3.5] : [0, 1.5, 3];
          k.bass(B(b), n[0], 0.24, B(1.4)); k.bass(B(b + 1.5), n[0] + 7, 0.17, B(0.45)); k.bass(B(b + 2), n[0] + 7, 0.2, B(1.4)); k.bass(B(b + 3.5), n[0], 0.15, B(0.45));
          for (const h of hits) for (const m of n.slice(1)) k.rhodes(B(b + h), m - (m > 71 ? 12 : 0), 0.045, B(0.7));
          for (let e = 0; e < 8; e++) k.hat(B(b + e * 0.5), e % 2 ? 0.012 : 0.02); for (const h of [0, 1.5, 3]) k.rim(B(b + h), 0.09); k.kick(B(b), 0.16); k.kick(B(b + 2), 0.13);
          if (p) for (const m of n.slice(1, 4)) k.strings(B(b), m, 0.008, B(4), 1800);
        });
        let b = p * 64; for (const [n, d] of notes(mel)) { if (n) k[p ? 'flute' : 'vibes'](B(b), n + (p ? 12 : 0), p ? 0.075 : 0.15, B(d) * 0.95); b += d; }
      }
    } },

    // A shopping arcade, slowed down until it forgot what it was selling
    mall: { beats: 96, bpm: 63, hp: 175, lp: 3000, wow: 0.0034, crackle: 0.05, play(k, B) {
      const ch = ['F2 A3 C4 E4 G4', 'G2 G3 B3 D4 E4', 'E2 G3 B3 D4', 'A1 G3 B3 C4 E4', 'D2 F3 A3 C4 E4', 'G2 F3 A3 B3 E4', 'C2 G3 B3 D4 E4', 'C2 G3 Bb3 D4 F4'];
      const mel = 'A4 C5 E5:1.5 D5:.5 | D5:3 B4 | G4 B4 D5:1.5 C5:.5 | C5:3 r | F4 A4 C5:1.5 B4:.5 | A4 B4:2 G4 | E5:4 | D5:2 C5:2';
      for (let p = 0; p < 3; p++) {
        ch.forEach((s, i) => { const n = chord(s), b = p * 32 + i * 4;
          for (const [o, l, v] of [[0, 0.7, 0.28], [0.75, 0.2, 0.18], [2, 0.7, 0.24], [2.75, 0.2, 0.18], [3.5, 0.4, 0.2]]) k.bass(B(b + o), n[0] + (o === 2.75 ? 12 : 0), v, B(l));
          for (const m of n.slice(1)) { k.rhodes(B(b), m, 0.055, B(1.8)); k.rhodes(B(b + 2.5), m, 0.04, B(1.3)); k.strings(B(b), m + 12, 0.0085, B(4), 2000); }
          k.kick(B(b), 0.4); k.kick(B(b + 2.5), 0.3); k.snare(B(b + 1), 0.13); k.snare(B(b + 3), 0.13); for (let e = 0; e < 8; e++) k.hat(B(b + e * 0.5), e % 2 ? 0.035 : 0.022, e === 7 ? 0.08 : 0.022);
        });
        if (p) { let b = p * 32; for (const [n, d] of notes(mel)) { if (n) { k.sax(B(b), n, 0.085, B(d) * 0.96); if (p === 2) k.sax(B(b), n + (n % 12 === 4 || n % 12 === 9 || n % 12 === 11 ? 3 : 4), 0.035, B(d) * 0.96); } b += d; } }
      }
    } },

    // What the pools hum to themselves
    tide: { beats: 96, bpm: 60, tail: 17, hp: 130, lp: 3600, wow: 0.0016, crackle: 0, play(k, B, rng) {
      const ch = ['D2 A3 E4 F#4 C#5', 'B1 A3 D4 F#4 C#5', 'G1 B3 D4 F#4 A4', 'E2 G3 B3 D4 F#4', 'D2 A3 E4 F#4 B4', 'G1 B3 D4 A4 C#5', 'F#1 A3 C#4 E4 B4', 'A1 G3 B3 D4 E4'], sc = [74, 76, 78, 81, 83, 85, 86, 90];
      ch.forEach((s, i) => { const n = chord(s), b = i * 12; k.sine(B(b), n[0] + 12, 0.13, B(12), 2.5); n.slice(1).forEach((m, j) => k.choir(B(b) + j * 0.4, m, 0.05, B(12.5) - j * 0.4, i % 2 === 0));
        for (let j = 0; j < 4; j++) if (rng.f() < 0.8) k.vibes(B(b + 1.5 + j * 2.7 + rng.f() * 0.8), rng.pick(sc), 0.05 + rng.f() * 0.03, 2); });
    } },
  };
  BR.SONGS = SONGS;

  // ---- render ----------------------------------------------------------------------------------
  const cache = new Map();
  BR.renderSong = function (id) {
    if (cache.has(id)) return cache.get(id);
    const job = (async () => {
      const S = SONGS[id], rng = new Rng(BR.strSeed(id)), spb = 60 / S.bpm, OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      // beat -> seconds, with an optional slow-down over the last bars; durations use the plain tempo
      const at = b => { if (!S.slow || b < S.slow) return b * spb; const x = b - S.slow, n = S.beats - S.slow; return (S.slow + x + 0.55 * x * x / n) * spb; };
      const len = at(S.beats), tail = S.tail || 6, SEG = 8, count = Math.ceil(len / SEG);
      let sr = 24000; try { new OAC(1, 64, sr); } catch (e) { sr = 44100; }
      const n = Math.floor(len * sr), out = new Float32Array(n);
      const curve = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 1.7) / Math.tanh(1.7); }
      // All of this happens while somebody is walking, so it stops for breath every other millisecond: in one go it would hold up the picture
      let since = performance.now(); const breathe = async () => { if (performance.now() - since > 2) { await new Promise(r => setTimeout(r, 4)); since = performance.now(); } };
      const over = async (n, f) => { for (let i = 0; i < n; i += 30000) { f(i, Math.min(n, i + 30000)); await breathe(); } };
      const score = [], pen = new Proxy({}, { get: (_, k) => (t, ...a) => { score.push([k, t, a]); } }); S.play(pen, at, new Rng(BR.strSeed(id)));   // every note once: instrument, second, the rest
      // Rendered as short overlapping segments: far fewer live nodes, so many times faster. Every note belongs
      // to the segment it starts in and rings on into the next; the last tail wraps, so the loop has no seam.
      const segment = async j => {
        const c = new OAC(1, Math.ceil((SEG + tail) * sr), sr), inp = c.createGain(), sh = c.createWaveShaper(), hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), dl = c.createDelay(0.1);
        sh.curve = curve; hp.type = 'highpass'; hp.frequency.value = S.hp; lp.type = 'lowpass'; lp.frequency.value = S.lp; dl.delayTime.value = 0.02;
        for (const [f, a] of [[0.55, 1], [1.3, 0.35], [6.2, 0.05]]) { const l = c.createOscillator(), g = c.createGain(); l.frequency.value = Math.round(f * SEG) / SEG; g.gain.value = S.wow * a; l.connect(g); g.connect(dl.delayTime); l.start(); }
        inp.connect(sh); sh.connect(hp); hp.connect(lp); lp.connect(dl); dl.connect(c.destination);
        const kit = band(c, inp, new Rng(j + 5)), t0 = j * SEG;
        for (const [k, t, a] of score) if (t >= t0 && t < t0 + SEG) { kit[k](t - t0, ...a); await breathe(); }
        const raw = (await c.startRendering()).getChannelData(0), o = Math.floor(t0 * sr); await over(raw.length, (a, b) => { for (let i = a; i < b; i++) out[(o + i) % n] += raw[i]; });
      };
      let next = 0; const worker = async () => { while (next < count) { await segment(next++); await new Promise(r => setTimeout(r, 12)); } };
      await Promise.all([worker(), worker(), worker()]);
      let sq = 0, pk = 0; await over(n, (a, b) => { for (let i = a; i < b; i++) sq += out[i] * out[i]; }); const g0 = 0.13 / Math.max(1e-5, Math.sqrt(sq / n)); await over(n, (a, b) => { for (let i = a; i < b; i++) { out[i] = Math.tanh(out[i] * g0 * 0.9); pk = Math.max(pk, Math.abs(out[i])); } });
      if (S.crackle) {                                      // surface noise, turning at 78 rpm
        let s = 0; const rev = 78 / 60; await over(n, (a, b) => { for (let i = a; i < b; i++) { s = s * 0.86 + (rng.f() - 0.5) * 0.02; out[i] += s * S.crackle * (0.55 + 0.45 * Math.sin(i / sr * rev * 6.2832)); } });
        for (let j = 0, m = len * 13 * S.crackle; j < m; j++) { const p = rng.int(n - 60), a = Math.pow(rng.f(), 5) * 0.5 * (rng.f() < 0.5 ? -1 : 1) * Math.sqrt(S.crackle), w = 3 + rng.int(18); for (let i = 0; i < w; i++) out[p + i] += a * Math.exp(-i / w * 4) * (i & 1 ? -0.6 : 1); }
      }
      return { data: out, rate: sr, len: n / sr, peak: pk };
    })();
    cache.set(id, job); job.catch(e => { console.error('song', id, e); cache.delete(id); });
    return job;
  };
})(window.BR);
