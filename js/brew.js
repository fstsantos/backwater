/* Every sound that is worked out beforehand, sample by sample: the echo of the rooms, lamps, water, steps, rain. It takes about
   a second, so a helper does it while the menu is open, and nothing stands still when somebody steps inside. audio.js plays them. */
'use strict';
{
  const recipes = function (BR) {
    const { Rng, clamp } = BR;
    // sr: samples a second. What comes back: samples by name, a list where one is picked at random, left and right for the echoes
    BR.brew = function (sr) {
      const o = {};
      const impulse = (sec, bright, early) => {
        const n = Math.floor(sec * sr), b = [new Float32Array(n), new Float32Array(n)], r = new Rng(9);
        for (let ch = 0; ch < 2; ch++) {
          const d = b[ch]; let y = 0, e = 0;
          for (let i = 0; i < n; i++) { const t = i / n, a = Math.pow(1 - t, 1.5) * Math.exp(-t * 5.2), k = bright * Math.exp(-t * 2.6) + 0.03; y += (r.f() * 2 - 1 - y) * k; d[i] = y * a / Math.sqrt(k); e += d[i] * d[i]; }
          for (let j = 0; j < early; j++) { const i = Math.floor((0.008 + r.f() * 0.075) * sr); d[i] += (r.f() - 0.5) * 6 / (1 + j * 0.3); e += 1; }
          const g = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) d[i] *= g;
        }
        return b;
      };
      // fills a buffer and crossfades its ends
      const loop = (sec, fn) => {
        const n = Math.floor(sec * sr), x = Math.floor(sr * 0.5), raw = new Float32Array(n + x); fn(raw, sr);
        const d = new Float32Array(n); d.set(raw.subarray(0, n)); for (let i = 0; i < x; i++) { const t = i / x; d[i] = raw[i] * Math.sqrt(t) + raw[n + i] * Math.sqrt(1 - t); }
        return d;
      };
      o.office = impulse(1.1, 0.35, 14); o.hall = impulse(4.6, 0.6, 22);
      const r = new Rng(3), nd = o.noise = new Float32Array(sr * 2); for (let i = 0; i < nd.length; i++) nd[i] = r.f() * 2 - 1;

      // Steps in grass: the dull weight of a heel and then of the toes, and over it the blades, each a tiny crackle of its own
      { const r = new Rng(41); o.turf = Array.from({ length: 8 }, () => {
        const d = new Float32Array(Math.floor(sr * 0.42)), n = d.length, toe = 0.09 + r.f() * 0.04, heavy = 0.8 + r.f() * 0.4;
        const low = new Float32Array(n); for (const [t0, a, tau, f, v] of [[0.004, 0.007, 0.028, 230, 1], [toe, 0.014, 0.036, 270, 0.26]]) { const k = 1 - Math.exp(-6.283 * f * (0.85 + r.f() * 0.3) / sr), s = Math.floor(t0 * sr); let p = 0, q = 0; for (let i = s; i < n; i++) { const t = (i - s) / sr; p += ((r.f() * 2 - 1) - p) * k; q += (p - q) * k; low[i] += q * v * heavy * Math.min(1, t / a) * Math.exp(-Math.max(0, t - a) / tau); } }
        const bend = new Float32Array(n); { let p = 0, q = 0, e = 0, w = 0; for (let i = 0; i < n; i++) { const t = i / sr, x = r.f() * 2 - 1; p += (x - p) * 0.11; q += (p - q) * 0.035; if (i % 90 === 0) w = Math.pow(r.f(), 2); e += (w - e) * 0.02; bend[i] = (p - q) * e * (Math.exp(-Math.pow((t - 0.050) / 0.042, 2)) + 0.3 * Math.exp(-Math.pow((t - toe - 0.03) / 0.045, 2))); } }   // damp stalks giving way
        const blades = new Float32Array(n), count = 55 + r.int(35), bell = () => (r.f() + r.f() + r.f()) / 1.5 - 1;
        for (let g = 0; g < count; g++) {
          const heel = r.f() < 0.62, t0 = heel ? 0.055 + bell() * 0.055 : toe + 0.045 + bell() * 0.095, s = Math.max(0, Math.floor(t0 * sr)), f = 900 * Math.pow(5.2, r.f()), len = Math.floor((0.0015 + 0.006 * r.f() * r.f()) * sr), v = (heel ? 1 : 0.42) * (0.12 + 0.6 * Math.pow(r.f(), 2.5)), w = 6.283 * f / sr, R0 = Math.exp(-w / (2 * (0.9 + r.f() * 1.3))), a1 = 2 * R0 * Math.cos(w), a2 = -R0 * R0, m = (1 - R0) * 1.6; let y1 = 0, y2 = 0;
          for (let i = 0; i < len * 4 && s + i < n; i++) { const y = (i < len * 2 ? (r.f() * 2 - 1) * m : 0) + a1 * y1 + a2 * y2; y2 = y1; y1 = y; blades[s + i] += y * v * Math.min(1, i / 12) * Math.exp(-i / len); }
        }
        const level = (x, v) => { let e = 0; for (const q of x) e += q * q; e = v / Math.sqrt(e / n + 1e-12); for (let i = 0; i < n; i++) d[i] += x[i] * e; }; level(low, 0.0085); level(bend, 0.0085); level(blades, 0.0095);
        let z = 0; for (let i = 0; i < n; i++) { z += (d[i] - z) * 0.62; d[i] = 0.065 * Math.tanh(z / 0.065) * Math.min(1, (n - i) / (sr * 0.05)); }   // nothing in a lawn is as bright as hiss
        return d;
      }); }

      // fluorescent ballast: mains harmonics plus a rasp gated by the mains
      o.hum = loop(4, (d, sr) => {
        const H = []; for (let k = 1; k <= 26; k++) H.push([60 * k * 6.283185 / sr, (k % 2 ? 0.10 : 1) * Math.pow(k, -0.85) * (0.6 + 0.8 * r.f()) * (k > 8 && k < 18 ? 1.5 : 1), r.f() * 6.28]);
        for (let i = 0; i < d.length; i++) { let v = 0; for (const h of H) v += Math.sin(i * h[0] + h[2]) * h[1]; const gate = Math.pow(Math.abs(Math.sin(i * 60 * 3.14159 * 2 / sr)), 6); d[i] = v * 0.10 + (r.f() - 0.5) * gate * 0.13; }
      });
      o.air = loop(9, (d) => { let a = 0, b = 0; for (let i = 0; i < d.length; i++) { const w = r.f() * 2 - 1; a += (w - a) * 0.012; b += (a - b) * 0.05; d[i] = b * 6 * (0.8 + 0.2 * Math.sin(i / d.length * 12.566)); } });
      o.lap = loop(14, (d, sr) => {
        let a = 0, b = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, e = Math.pow(0.5 + 0.5 * Math.sin(t * 1.9 + Math.sin(t * 0.7) * 2), 3) * 0.7 + Math.pow(0.5 + 0.5 * Math.sin(t * 2.7 + 1 + Math.sin(t * 0.43) * 3), 4) * 0.5; const w = r.f() * 2 - 1; a += (w - a) * 0.10; b += (a - b) * 0.02; d[i] = (a - b) * e * 0.32; }
        for (let j = 0; j < 90; j++) { const t0 = r.f() * (d.length / sr - 0.2), f = 260 + r.f() * 620, L = 0.03 + r.f() * 0.07, v = 0.02 + r.f() * 0.07, s = Math.floor(t0 * sr), n = Math.floor(L * sr); let p = 0; for (let i = 0; i < n; i++) { const q = i / n; p += 6.283 * f * (1 + q * 0.9) / sr; d[s + i] += Math.sin(p) * v * Math.sin(Math.PI * Math.min(1, q * 6) * 0.5) * (1 - q); } }
      });
      // A trolley at a walk: four hard little wheels on concrete, one of them no longer round, and the wires of the basket that rattle along
      o.roll = loop(6, (d, sr) => {
        const r = new Rng(47), lp = f => 1 - Math.exp(-6.283 * f / sr), k1 = lp(260), k2 = lp(70), k3 = lp(2300), k4 = lp(700); let a = 0, b = 0, h = 0, e = 0, g = 0, w = 0.5, m = 0.5, q = 0.5, n = 0.5;
        for (let i = 0; i < d.length; i++) { const x = r.f() * 2 - 1, t = i / sr, turn = t * 7.2; a += (x - a) * k1; b += (a - b) * k1; h += (b - h) * k2; e += (x - e) * k3; g += (e - g) * k4; if (i % 90 === 0) w = r.f() * r.f(); m += (w - m) * 0.02; if (i % 2600 === 0) q = r.f(); n += (q - n) * 0.0006; const lame = Math.pow(0.5 + 0.5 * Math.sin(6.283 * turn), 6); d[i] = (b - h) * (0.45 + 0.7 * lame) * 0.42 + (e - g) * (0.10 + 1.0 * m + 0.10 * lame) * (0.55 + 0.5 * n) * 0.62; }
        const ring = (t0, f, tau, v) => { const s = Math.floor(t0 * sr), l = Math.min(d.length - s, Math.floor(tau * 6 * sr)); let p = r.f() * 6.28; for (let i = 0; i < l; i++) { p += 6.283 * f / sr; d[s + i] += Math.sin(p) * v * Math.min(1, i / 30) * Math.exp(-i / sr / tau); } }, T = d.length / sr;
        for (let i = 0; i < 260; i++) { const t0 = r.f() * (T - 0.2), v = 0.034 * Math.pow(r.f(), 2.2) + 0.003; for (const f of [1870, 2690, 3420, 4380]) if (r.f() < 0.6) ring(t0 + r.f() * 0.003, f * (0.96 + r.f() * 0.08), 0.010 + r.f() * 0.030, v * (f < 3000 ? 1 : 0.6)); }
        for (let i = 0; i < T * 7.2 - 1; i++) ring((i + 0.25) / 7.2 + r.f() * 0.006, 230 + r.f() * 90, 0.010, 0.016 + 0.014 * r.f());   // the flat spot of the lame wheel
        let s = 0; for (const x of d) s += x * x; s = 0.040 / Math.sqrt(s / d.length); for (let i = 0; i < d.length; i++) d[i] *= s;
      });
      // A wheelchair at a walk: soft tyres that whisper on a smooth floor, a hub that is dry in one place and squeaks once a turn, not always and never quite the same, a loose spoke, and the small wheels in front that patter
      o.glide = loop(8.7, (d, sr) => {                     // twelve turns of the big wheels, 1.38 a second
        const r = new Rng(53), n = d.length, T = n / sr, TURN = 1.38, lp = f => 1 - Math.exp(-6.283 * f / sr), k1 = lp(420), k2 = lp(110), k3 = lp(1500), k4 = lp(620), tyre = new Float32Array(n), more = new Float32Array(n); let a = 0, b = 0, h = 0, e = 0, g = 0, w = 0.5, m = 0.5;
        for (let i = 0; i < n; i++) { const x = r.f() * 2 - 1, t = i / sr, turn = Math.sin(6.283 * TURN * t); a += (x - a) * k1; b += (a - b) * k1; h += (b - h) * k2; e += (x - e) * k3; g += (e - g) * k4; if (i % 400 === 0) w = r.f(); m += (w - m) * 0.0025; tyre[i] = (b - h) * (0.80 + 0.20 * turn) * 0.55 + (e - g) * (0.16 + 0.14 * m) * (0.9 + 0.1 * turn) * 0.42; }
        const rung = (t0, F, Q, v, gate) => {              // little blows on a thin tube, given by gate(t): what it answers with
          const s = Math.floor(t0 * sr), l = Math.min(n - s, Math.floor(0.30 * sr)), y1 = F.map(() => 0), y2 = F.map(() => 0), C = F.map((f, k) => { const u = 6.283 * f / sr, R0 = Math.exp(-u / (2 * Q[k])); return [2 * R0 * Math.cos(u), -R0 * R0, 1 - R0]; }); if (s < 0) return;
          for (let i = 0; i < l; i++) { const q = gate(i / sr); let z = 0; for (let k = 0; k < F.length; k++) { const y = q * C[k][2] + C[k][0] * y1[k] + C[k][1] * y2[k]; y2[k] = y1[k]; y1[k] = y; z += y / (1 + k * 0.5); } more[s + i] += z * v; }
        };
        for (let j = 0; j < T * TURN - 1; j++) {
          const at = (j + 0.30) / TURN + (r.f() - 0.5) * 0.02, luck = r.f(); if (luck < 0.78) { const len = 0.085 + 0.055 * r.f(), rate = 172 + 26 * r.f(), k = 0.95 + 0.10 * r.f(); let next = 0, hit = 0; rung(at, [870 * k, 1540 * k, 2310 * k], [17, 19, 15], (0.35 + 0.65 * luck) * 2.2, t => { const x = t / len; if (x < 1 && t >= next) { hit = (0.6 + 0.4 * r.f()) * Math.pow(Math.sin(Math.PI * x), 1.2); next = t + (0.94 + 0.12 * r.f()) / (rate * (0.86 + 0.26 * x)); } const q = (r.f() * 2 - 1) * hit; hit *= 0.965; return q; }); }
          const tick = v => { let hit = 1; return () => { const q = (r.f() * 2 - 1) * hit * v; hit *= 0.93; return q; }; }; rung((j + 0.82) / TURN + r.f() * 0.012, [1980, 3150], [9, 8], 0.9, tick(0.5 + 0.5 * r.f()));
        }
        for (let t0 = 0.05; t0 < T - 0.4; t0 += 1 / (6.3 + 0.7 * r.f())) { let hit = 0.35 + 0.65 * r.f() * r.f(); rung(t0, [310, 540], [3.2, 3], 0.85, () => { const q = (r.f() * 2 - 1) * hit; hit *= 0.985; return q; }); }
        const rms = x => { let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / n) + 1e-9; }, kt = 0.0190 / rms(tyre), km = 0.0125 / rms(more); for (let i = 0; i < n; i++) d[i] = tyre[i] * kt + 0.09 * Math.tanh(more[i] * km / 0.09);
      });
      // A television set that receives nothing: the rush of it out of a small loudspeaker behind cloth, which swells and sinks a little, and the mains under it
      o.snow = loop(7.3, (d, sr) => {
        const r = new Rng(97), n = d.length, lp = f => 1 - Math.exp(-6.283 * f / sr), k1 = lp(3300), k2 = lp(2600), k3 = lp(420), k4 = lp(900); let a = 0, b = 0, h = 0, e = 0, g = 0.5, w = 0.5, s = 0;
        for (let i = 0; i < n; i++) { const x = r.f() * 2 - 1, t = i / sr; a += (x - a) * k1; b += (a - b) * k2; h += (b - h) * k3; if (i % 9000 === 0) w = r.f(); g += (w - g) * 0.0004; const q = Math.sin(6.283 * 100 * t); e += ((q > 0.86 ? (q - 0.86) * 5 : 0) - 0.05 - e) * k4; d[i] = (b - h) * (0.86 + 0.28 * g) + e * 0.05; }
        for (const x of d) s += x * x; s = 0.040 / Math.sqrt(s / n); for (let i = 0; i < n; i++) d[i] *= s;
      });
      // A train at full speed: the weight of it that rolls on the rails, the air it pushes along, and the joints of the rails, over which every bogie goes with two dull blows
      o.rails = loop(9, (d, sr) => {
        const r = new Rng(71), n = d.length, T = n / sr, lp = f => 1 - Math.exp(-6.283 * f / sr), k1 = lp(120), k2 = lp(38), k3 = lp(1250), k4 = lp(300), k5 = lp(3200); let a = 0, b = 0, h = 0, e = 0, g = 0, y = 0, w = 0.5, m = 0.5, u = 0.5, v = 0.5;
        for (let i = 0; i < n; i++) { const x = r.f() * 2 - 1; a += (x - a) * k1; b += (a - b) * k1; h += (b - h) * k2; e += (x - e) * k3; g += (e - g) * k4; y += (x - y) * k5; if (i % 3000 === 0) { w = r.f(); u = r.f(); } m += (w - m) * 0.0005; v += (u - v) * 0.0004; d[i] = (b - h) * (0.75 + 0.5 * m) * 1.55 + (e - g) * (0.17 + 0.20 * v) + (y - e) * 0.020 * (0.5 + v); }
        const thud = (t0, q) => { const s = Math.floor(t0 * sr), l = Math.min(n - s, Math.floor(0.22 * sr)); let p = 0, z = 0, c = 0; if (s >= 0) for (let i = 0; i < l; i++) { const t = i / sr, x = r.f() * 2 - 1; p += 6.283 * (74 - 60 * Math.min(t, 0.2)) / sr; z += (x - z) * 0.10; c += (z - c) * 0.02; d[s + i] += q * (Math.sin(p) * 0.105 * Math.min(1, i / 50) * Math.exp(-t / 0.045) + (z - c) * 0.23 * Math.exp(-t / 0.020)); } };
        for (let t = 0.2; t < T - 0.6; t += 0.98) { const q = 0.6 + 0.4 * r.f(); thud(t, q); thud(t + 0.115, q * 0.85); thud(t + 0.52, q * 0.5); thud(t + 0.635, q * 0.42); }
        let s = 0; for (const x of d) s += x * x; s = 0.040 / Math.sqrt(s / n); for (let i = 0; i < n; i++) d[i] = 0.16 * Math.tanh(d[i] * s / 0.16);
      });
      // An escalator: a gearbox somewhere under the floor, and the steps that run over their rollers, two and a half a second, none quite like the next
      o.stairs = loop(8, (d, sr) => {
        const r = new Rng(73), n = d.length, T = n / sr, lp = f => 1 - Math.exp(-6.283 * f / sr), k1 = lp(210), k2 = lp(75), k3 = lp(900), k4 = lp(380); let a = 0, b = 0, h = 0, e = 0, g = 0, p = 0; for (let i = 0; i < n; i++) { const x = r.f() * 2 - 1, t = i / sr; a += (x - a) * k1; b += (a - b) * k1; h += (b - h) * k2; e += (x - e) * k3; g += (e - g) * k4; p += 6.283 * (58 + 0.5 * Math.sin(t * 1.7)) / sr; d[i] = (b - h) * 0.55 * (1 + 0.22 * Math.sin(6.283 * 1.55 * t)) + (e - g) * 0.055 + 0.0045 * Math.sin(p) + 0.0022 * Math.sin(2 * p + 0.7); }
        for (let t = 0.05; t < T - 0.3; t += 0.645) { const s = Math.floor((t + r.f() * 0.02) * sr), q = 0.4 + 0.6 * r.f(), l = Math.floor(0.09 * sr); let z = 0, c = 0; for (let i = 0; i < l; i++) { const x = r.f() * 2 - 1, u = i / sr; z += (x - z) * 0.16; c += (z - c) * 0.04; d[s + i] += q * (z - c) * 0.085 * Math.min(1, u / 0.004) * Math.exp(-u / 0.018); } }
        let s = 0; for (const x of d) s += x * x; s = 0.020 / Math.sqrt(s / n); for (let i = 0; i < n; i++) d[i] *= s;
      });
      // Water, from its bubbles: each rings like a small bell that goes flat, the bigger the deeper, a little sharper as it nears the surface
      { const r = new Rng(43), bubbles = (d, sr, count, when, lo, hi, v) => {
          for (let j = 0; j < count; j++) {
            const q = lo * Math.pow(hi / lo, Math.pow(r.f(), 1.6)), f = 3 / q, damp = 0.13 / q + 0.0072 * Math.pow(q, -1.5), a = v * Math.pow(q / hi, 0.9) * (0.15 + 0.85 * Math.pow(r.f(), 3)), rise = r.f() < 0.4 ? 0.1 * r.f() : 0, s = Math.floor(when(j / count) * sr), n = Math.min(d.length - s, Math.floor(6 / damp * sr)); let p = 0;
            if (s >= 0) for (let i = 0; i < n; i++) { const t = i / sr; p += 6.283 * f * (1 + rise * damp * t) / sr; d[s + i] += Math.sin(p) * a * Math.min(1, i / 20) * Math.exp(-damp * t); }
          }
        }, make = (sec, fn) => { const d = new Float32Array(Math.floor(sec * sr)); fn(d, sr); return d; };
        o.deep = loop(16, (d, sr) => {              // the dull weight of water all around, never quite still; no tone in it
          let a = 0, b = 0, h = 0, e = 0, g = 0; const T = d.length / sr, lp = f => 1 - Math.exp(-6.283 * f / sr), k1 = lp(210), k2 = lp(55), k3 = lp(620), k4 = lp(280);
          for (let i = 0; i < d.length; i++) { const t = i / sr, x = r.f() * 2 - 1; a += (x - a) * k1; b += (a - b) * k1; h += (b - h) * k2; e += (x - e) * k3; g += (e - g) * k4; d[i] = (b - h) * (0.75 + 0.25 * Math.sin(t * 6.283 * 3 / 16) * Math.sin(t * 6.283 * 2 / 16 + 1)) + (e - g) * 0.05 * (0.6 + 0.4 * Math.sin(t * 6.283 * 5 / 16 + 2)); }
          bubbles(d, sr, 16, () => r.f() * (T - 0.3), 0.004, 0.011, 0.05);
        });
        // Going in: a soft blow, foam that thins out, and the air that was dragged down coming up again
        o.plunge = [0, 1, 2].map(() => make(2.2, (d, sr) => {
          let a = 0, b = 0, e = 0, g = 0, w = 0, m = 0; const lp = f => 1 - Math.exp(-6.283 * f / sr), k = lp(170), k3 = lp(1500), k4 = lp(330);
          for (let i = 0; i < d.length; i++) { const t = i / sr, x = r.f() * 2 - 1; a += (x - a) * k; b += (a - b) * k; e += (x - e) * k3; g += (e - g) * k4; if (i % 160 === 0) w = r.f(); m += (w - m) * 0.012; d[i] = b * 2.0 * Math.min(1, t / 0.012) * Math.exp(-t / 0.11) + (e - g) * (0.35 + 1.1 * m) * (0.50 * Math.min(1, t / 0.02) * Math.exp(-t / 0.12) + 0.10 * Math.min(1, t / 0.15) * Math.exp(-t / 0.42)); }
          bubbles(d, sr, 210, () => 0.03 - Math.log(1 - 0.985 * r.f()) * 0.30, 0.0012, 0.0095, 0.10);
        }));
        o.trail = [0, 1, 2].map(() => make(1.9, (d, sr) => bubbles(d, sr, 46, u => 0.02 + u * u * 1.4 + r.f() * 0.08, 0.0025, 0.011, 0.20)));   // air rising past the ears
        // Legs in water. flow: water pushed aside, a band of noise between f0 and f1 that swirls; even: brings a sound to a level and rounds off its peaks
        const flow = (d, sr, f0, f1, v, env) => { let a = 0, b = 0, e = 0, w = 0, m = 0.5; const k0 = 1 - Math.exp(-6.283 * f0 / sr), k1 = 1 - Math.exp(-6.283 * f1 / sr); for (let i = 0; i < d.length; i++) { a += ((r.f() * 2 - 1) - a) * k1; b += (a - b) * k1; e += (b - e) * k0; if (i % 420 === 0) w = r.f(); m += (w - m) * 0.004; d[i] += (b - e) * (0.45 + 1.1 * m) * v * env(i / sr); } };
        const swell = (t0, up, down) => t => (t < t0 ? Math.exp(-Math.pow((t - t0) / up, 2)) : Math.exp(-Math.pow((t - t0) / down, 2)));
        const even = (d, sr, v) => { const n = Math.floor(sr * 0.12); let top = 1e-9; for (let i = 0; i + n <= d.length; i += n >> 1) { let e = 0; for (let j = i; j < i + n; j++) e += d[j] * d[j]; top = Math.max(top, e / n); } const k = v / Math.sqrt(top), c = v * 3.2; for (let i = 0; i < d.length; i++) d[i] = c * Math.tanh(d[i] * k / c) * Math.min(1, (d.length - i) / (sr * 0.06)); };
        const many = (n, sec, v, fn) => Array.from({ length: n }, () => make(sec, (d, sr) => { fn(d, sr); even(d, sr, v); }));
        // ankle-deep: the foot goes in, the water closes behind it, and a few drops fall off as it comes out
        o.shallow = many(6, 0.8, 0.045, (d, sr) => { const out = 0.30 + r.f() * 0.10; flow(d, sr, 260, 1000, 1, swell(0.030, 0.014, 0.045)); flow(d, sr, 300, 1700, 0.34, swell(0.12 + r.f() * 0.04, 0.05, 0.13)); flow(d, sr, 500, 2000, 0.10, swell(out, 0.06, 0.08)); bubbles(d, sr, 26, () => 0.03 - Math.log(1 - 0.95 * r.f()) * 0.075, 0.0014, 0.0060, 0.055); bubbles(d, sr, 9, () => out + r.f() * 0.26, 0.0010, 0.0026, 0.030); });
        // up to the waist: no splash at all, only the weight of it moving round you
        o.waist = many(6, 1.1, 0.045, (d, sr) => { const at = 0.24 + r.f() * 0.06; flow(d, sr, 110, 430, 1, swell(at, 0.12, 0.24)); flow(d, sr, 350, 1100, 0.16, swell(at + 0.08, 0.10, 0.22)); bubbles(d, sr, 11, () => at - 0.05 + r.f() * 0.5, 0.0030, 0.0090, 0.030); });
        o.stroke = many(4, 1.7, 0.045, (d, sr) => { const at = 0.42 + r.f() * 0.08; flow(d, sr, 130, 520, 1, swell(at, 0.20, 0.38)); flow(d, sr, 420, 1500, 0.20, swell(at + 0.05, 0.16, 0.30)); bubbles(d, sr, 20, () => at - 0.1 + r.f() * 0.8, 0.0022, 0.0085, 0.034); });
        // both feet into a paddling pool: a slap, the water thrown up against the sides, and what comes down again as drops
        o.paddle = many(4, 1.5, 0.075, (d, sr) => { const back = 0.17 + r.f() * 0.05; flow(d, sr, 330, 2700, 1, swell(0.016, 0.007, 0.060)); flow(d, sr, 120, 520, 0.85, swell(0.045, 0.020, 0.095)); flow(d, sr, 420, 2100, 0.42, swell(back, 0.050, 0.12)); flow(d, sr, 380, 1500, 0.16, swell(back + 0.33, 0.09, 0.16)); bubbles(d, sr, 44, () => 0.03 - Math.log(1 - 0.96 * r.f()) * 0.10, 0.0012, 0.0070, 0.075); bubbles(d, sr, 38, () => 0.16 - Math.log(1 - 0.95 * r.f()) * 0.24, 0.0009, 0.0028, 0.060); });
        // The joints of a swing: rust that sticks and slips, faster in the middle of the turn, heard through the tubes of the frame
        const creak = back => (d, sr) => {
          const F = [560, 990, 1630, 2380, 3300].map(f => f * (back ? 0.90 : 1.07) * (0.97 + r.f() * 0.06)), Qs = [8, 11, 13, 12, 9], G = [0.50, 0.90, 1.15, 0.95, 0.50], y1 = [0, 0, 0, 0, 0], y2 = [0, 0, 0, 0, 0], T = 0.46 + r.f() * 0.12; let next = 0.02, hit = 0, C = null;
          for (let i = 0; i < d.length; i++) {
            const t = i / sr, x = clamp((t - 0.02) / T, 0, 1); if (t >= next && x < 1) { hit = (0.35 + 0.65 * r.f()) * Math.pow(Math.sin(Math.PI * x), 0.7); next = t + (0.86 + r.f() * 0.28) / ((back ? 58 : 74) * (0.55 + 0.75 * Math.sin(Math.PI * x))); }
            if (i % 64 === 0) C = F.map((f, k) => { const w = 6.283 * f * (0.97 + 0.07 * Math.sin(Math.PI * x)) / sr, R0 = Math.exp(-w / (2 * Qs[k])); return [2 * R0 * Math.cos(w), -R0 * R0, 1 - R0]; });
            const e = (r.f() * 2 - 1) * hit; hit *= 0.978; let s = 0; for (let k = 0; k < 5; k++) { const y = e * C[k][2] + C[k][0] * y1[k] + C[k][1] * y2[k]; y2[k] = y1[k]; y1[k] = y; s += y * G[k]; } d[i] = s + e * 0.02;
          }
        };
        o.creaky = [0, 1].map(back => many(5, 0.75, 0.05, creak(back)));
        // out again: it runs off your clothes, then drips
        o.drain = many(3, 2.4, 0.045, (d, sr) => { flow(d, sr, 350, 1800, 1, swell(0.10, 0.05, 0.26)); flow(d, sr, 700, 2600, 0.12, swell(0.35, 0.2, 0.6)); bubbles(d, sr, 70, () => 0.05 - Math.log(1 - 0.97 * r.f()) * 0.60, 0.0009, 0.0036, 0.060); });
      }
      // Rain. Outside: the hiss of countless drops far off, and the near ones each by itself, on asphalt, leaves and tin. In a house: the roof, dull
      {
      const r = new Rng(61), lp = (f, sr) => 1 - Math.exp(-6.283 * f / sr);
      o.open = loop(9, (d, sr) => {
        const k1 = lp(5200, sr), k2 = lp(900, sr), k3 = lp(420, sr), k4 = lp(150, sr); let a = 0, b = 0, c = 0, e = 0, m = 0.5, w = 0.5; for (let i = 0; i < d.length; i++) { const x = r.f() * 2 - 1; a += (x - a) * k1; b += (a - b) * k2; c += (x - c) * k3; e += (c - e) * k4; if (i % 9000 === 0) w = r.f(); m += (w - m) * 0.00012; d[i] = (a - b) * 0.050 * (0.85 + 0.3 * m) + (c - e) * 0.10; }
        for (let j = 0; j < 9 * 420; j++) { const s = Math.floor(r.f() * (d.length - sr * 0.05)), near = Math.pow(r.f(), 5), f = 700 * Math.pow(7, r.f()), n = Math.floor((0.0015 + 0.006 * r.f()) * sr), v = 0.012 + 0.10 * near, q = 6.283 * f / sr, R0 = Math.exp(-q / (2 * (1.2 + r.f() * 2))), a1 = 2 * R0 * Math.cos(q), a2 = -R0 * R0; let y1 = 0, y2 = 0; for (let i = 0; i < n * 4; i++) { const y = (i < n * 0.5 ? (r.f() * 2 - 1) * (1 - R0) * 2.4 : 0) + a1 * y1 + a2 * y2; y2 = y1; y1 = y; d[s + i] += y * v * Math.exp(-i / n); } }
      });
      }
      {
      const r = new Rng(62), lp = (f, sr) => 1 - Math.exp(-6.283 * f / sr), _ = o.roof = loop(8, (d, sr) => {
        const k1 = lp(620, sr), k2 = lp(130, sr); let a = 0, b = 0, c = 0; for (let i = 0; i < d.length; i++) { const x = r.f() * 2 - 1; a += (x - a) * k1; b += (a - b) * k1; c += (b - c) * k2; d[i] = (b - c) * 0.17; }
        for (let j = 0; j < 8 * 170; j++) { const s = Math.floor(r.f() * (d.length - sr * 0.12)), f = 150 * Math.pow(4, r.f()), n = Math.floor((0.008 + 0.016 * r.f()) * sr), v = 0.010 + 0.055 * Math.pow(r.f(), 4), q = 6.283 * f / sr, R0 = Math.exp(-q / 4), a1 = 2 * R0 * Math.cos(q), a2 = -R0 * R0; let y1 = 0, y2 = 0; for (let i = 0; i < n * 4; i++) { const y = (i < sr * 0.002 ? (r.f() * 2 - 1) * (1 - R0) * 3 : 0) + a1 * y1 + a2 * y2; y2 = y1; y1 = y; d[s + i] += y * v * Math.exp(-i / n); } }
      });
      }
      return o;
    };
  };
  BR.module(recipes);

  const RATE = 48000; let made = null, man = null, once = false, waiting = [];
  // The sounds for a context with that many samples a second. While the helper is still at it: null, and `later` is called when they are there
  BR.sounds = function (rate, later) {
    if (made && rate === RATE) { const o = made; made = null; return o; }
    if (man && rate === RATE) { waiting.push(later); return null; }
    return BR.brew(rate);
  };
  BR.sounds.rate = RATE;
  BR.sounds.ahead = function () {
    if (once) return; once = true; const over = o => { if (man) man.terminate(); man = null; made = o; const w = waiting; waiting = []; w.forEach(f => f()); };   // without an answer they are made on the spot
    try {
      const url = URL.createObjectURL(new Blob([`'use strict';var BR={shared:[],module(f){f(BR);}};\n`, `BR.module(${BR.shared[0]});\n`, `BR.module(${recipes});\n`, `const o=BR.brew(${RATE}),l=[],dig=v=>{if(ArrayBuffer.isView(v))l.push(v.buffer);else for(const k in v)dig(v[k]);};dig(o);self.postMessage(o,l);`], { type: 'text/javascript' }));
      man = new Worker(url); man.onmessage = e => over(e.data); man.onerror = e => { if (e.preventDefault) e.preventDefault(); over(null); };
    } catch (e) { man = null; }
  };
}
