/* Every surface is painted here, pixel by pixel, into two texture arrays (colour, and normal + roughness), together with
   the sheet of wall drawings, the noises the shaders use and the writing in the sky. No image files are loaded.
   Tilings are not painted: the surface shader draws them joint by joint (BR.TILINGS). */
'use strict';
BR.module(function (BR) {
  const { Rng, clamp, lerp, smooth, T, INK } = BR, S = 512, M = S - 1, LAYERS = 17;
  // Repeats per metre of each painted layer; shaders.js reads this
  BR.REP = [1 / 0.54, 1 / 1.2, 1 / 1.2, 1, 1 / 1.6, 1 / 1.8, 1 / 2.6, 1 / 1.5, 1, 1, 1 / 0.5, 1, 1 / 1.6, 1 / 1.6, 1 / 0.64, 1 / 0.9]; BR.REP[T.WOOD] = 1 / 0.85;

  // Tileable fractal noise, 0..1, as a full S x S map
  function fbm(period, octaves, seed, gain) {
    const out = new Float32Array(S * S); let amp = 1, tot = 0;
    for (let o = 0; o < octaves && period <= S; o++, period *= 2) {
      const r = new Rng(seed + o * 977), p = period, lat = new Float32Array(p * p); for (let i = 0; i < lat.length; i++) lat[i] = r.f();
      const step = p / S;
      for (let y = 0; y < S; y++) {
        const fy = y * step, y0 = fy | 0, y1 = (y0 + 1) % p; let v = fy - y0; v = v * v * (3 - 2 * v);
        for (let x = 0; x < S; x++) {
          const fx = x * step, x0 = fx | 0, x1 = (x0 + 1) % p; let u = fx - x0; u = u * u * (3 - 2 * u);
          const a = lat[x0 + y0 * p], b = lat[x1 + y0 * p], c = lat[x0 + y1 * p], d = lat[x1 + y1 * p]; out[x + y * S] += amp * (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v);
        }
      }
      tot += amp; amp *= gain || 0.5;
    }
    for (let i = 0; i < out.length; i++) out[i] /= tot; return out;
  }
  // Distances to the nearest and second nearest of n x n scattered points, tileable: f1, f2 and which point
  function cells(n, seed, wa, wb, warp) {
    const r = new Rng(seed), pts = new Float32Array(n * n * 2); for (let i = 0; i < pts.length; i++) pts[i] = r.f(); const f1 = new Float32Array(S * S), f2 = new Float32Array(S * S), id = new Uint16Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = x + y * S, u = x / S * n + (wa ? (wa[i] - 0.5) * warp : 0), v = y / S * n + (wb ? (wb[i] - 0.5) * warp : 0), cx = Math.floor(u), cy = Math.floor(v); let a1 = 9, a2 = 9, who = 0;
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const k = BR.mod(cx + a, n) + BR.mod(cy + b, n) * n, dx = cx + a + pts[k * 2] - u, dy = cy + b + pts[k * 2 + 1] - v, d = Math.sqrt(dx * dx + dy * dy); if (d < a1) { a2 = a1; a1 = d; who = k; } else if (d < a2) a2 = d; }
      f1[i] = a1; f2[i] = a2; id[i] = who;
    }
    return { f1, f2, id };
  }
  const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); };

  // ---- a hand ----------------------------------------------------------------------------------
  // Letters as strokes: x to the right, y up, capitals 1 high, small letters 0.6
  const FONT = {
    W: [[0, 1, 0.22, 0, 0.42, 0.7, 0.62, 0, 0.85, 1]], A: [[0, 0, 0.35, 1, 0.7, 0], [0.12, 0.38, 0.6, 0.38]], K: [[0, 1, 0, 0], [0.6, 1, 0.02, 0.45, 0.65, 0]], E: [[0.55, 1, 0, 1, 0, 0, 0.6, 0], [0, 0.52, 0.45, 0.52]], I: [[0.14, 1, 0.14, 0], [0, 0.98, 0.28, 1], [0, 0.02, 0.28, 0]], "'": [[0, 1, -0.04, 0.8]], M: [[0, 0, 0.05, 1, 0.35, 0.35, 0.65, 1, 0.72, 0]],
    T: [[0, 1, 0.7, 1], [0.35, 1, 0.35, 0]], H: [[0, 1, 0, 0], [0.6, 1, 0.6, 0], [0, 0.5, 0.6, 0.52]], Y: [[0, 1, 0.3, 0.45, 0.62, 1], [0.3, 0.45, 0.28, 0]], R: [[0, 0, 0, 1, 0.45, 0.95, 0.5, 0.65, 0.05, 0.5, 0.55, 0]], O: [[0.3, 1, 0.05, 0.75, 0.05, 0.25, 0.3, 0, 0.58, 0.25, 0.58, 0.75, 0.3, 1]], N: [[0, 0, 0, 1, 0.55, 0, 0.55, 1]], S: [[0.5, 0.88, 0.25, 1, 0.05, 0.75, 0.45, 0.4, 0.4, 0.05, 0, 0.1]], L: [[0, 1, 0, 0, 0.5, 0]], D: [[0, 0, 0, 1, 0.45, 0.8, 0.5, 0.3, 0, 0]],
    e: [[0.02, 0.3, 0.45, 0.32, 0.4, 0.55, 0.2, 0.6, 0.02, 0.4, 0.05, 0.1, 0.25, 0, 0.48, 0.1]], u: [[0, 0.6, 0.03, 0.12, 0.2, 0, 0.4, 0.15, 0.42, 0.6], [0.42, 0.6, 0.45, 0]], p: [[0, 0.6, 0, -0.45], [0, 0.5, 0.25, 0.62, 0.45, 0.4, 0.3, 0.05, 0, 0.1]], i: [[0, 0.6, 0, 0], [0, 0.82, 0.02, 0.86]], r: [[0, 0.6, 0, 0], [0, 0.35, 0.15, 0.58, 0.35, 0.56]],
    d: [[0.4, 1, 0.42, 0], [0.4, 0.45, 0.2, 0.6, 0.02, 0.35, 0.1, 0.03, 0.4, 0.12]], h: [[0, 1, 0, 0], [0, 0.4, 0.2, 0.6, 0.38, 0.45, 0.4, 0]], y: [[0, 0.6, 0.22, 0.1], [0.45, 0.6, 0.1, -0.42]], s: [[0.42, 0.52, 0.2, 0.62, 0.03, 0.45, 0.35, 0.25, 0.3, 0.02, 0, 0.08]], t: [[0.15, 0.95, 0.15, 0.1, 0.35, 0], [0, 0.62, 0.35, 0.62]], a: [[0.38, 0.5, 0.2, 0.6, 0.02, 0.3, 0.15, 0, 0.38, 0.15, 0.4, 0.6, 0.42, 0]], w: [[0, 0.6, 0.12, 0, 0.26, 0.45, 0.4, 0, 0.55, 0.6]],
    v: [[0, 0.6, 0.2, 0, 0.42, 0.6]], o: [[0.2, 0.6, 0.02, 0.4, 0.05, 0.08, 0.25, 0, 0.42, 0.2, 0.4, 0.5, 0.2, 0.6]], n: [[0, 0.6, 0, 0], [0, 0.4, 0.2, 0.6, 0.38, 0.45, 0.4, 0]], l: [[0, 1, 0, 0]], m: [[0, 0.6, 0, 0], [0, 0.4, 0.15, 0.6, 0.28, 0.45, 0.28, 0], [0.28, 0.4, 0.45, 0.6, 0.56, 0.45, 0.58, 0]], c: [[0.42, 0.5, 0.2, 0.6, 0.02, 0.32, 0.15, 0, 0.42, 0.1]], k: [[0, 1, 0, 0], [0.38, 0.6, 0.02, 0.28, 0.4, 0]], g: [[0.38, 0.5, 0.2, 0.6, 0.02, 0.32, 0.18, 0.02, 0.38, 0.15, 0.4, 0.6, 0.36, -0.3, 0.05, -0.36]], b: [[0, 1, 0, 0], [0, 0.45, 0.22, 0.6, 0.42, 0.3, 0.25, 0, 0, 0.1]], f: [[0.4, 0.95, 0.2, 1, 0.14, 0.7, 0.14, 0], [0, 0.55, 0.35, 0.55]], x: [[0, 0.6, 0.4, 0], [0.4, 0.6, 0, 0]],
    B: [[0, 1, 0, 0], [0, 1, 0.42, 0.92, 0.4, 0.62, 0.02, 0.53], [0.02, 0.53, 0.52, 0.45, 0.5, 0.06, 0, 0]], C: [[0.55, 0.86, 0.3, 1, 0.04, 0.7, 0.04, 0.28, 0.3, 0, 0.56, 0.14]], F: [[0.55, 1, 0, 1, 0, 0], [0, 0.52, 0.42, 0.53]], G: [[0.55, 0.86, 0.3, 1, 0.04, 0.7, 0.04, 0.28, 0.3, 0, 0.56, 0.12, 0.56, 0.42, 0.32, 0.42]], J: [[0.12, 1, 0.5, 1], [0.36, 1, 0.36, 0.2, 0.18, 0, 0, 0.18]], P: [[0, 1, 0, 0], [0, 1, 0.48, 0.9, 0.46, 0.55, 0.02, 0.46]], U: [[0, 1, 0.02, 0.25, 0.26, 0, 0.52, 0.25, 0.54, 1]], V: [[0, 1, 0.3, 0, 0.6, 1]], X: [[0, 1, 0.56, 0], [0.56, 1, 0, 0]],
    0: [[0.26, 1, 0.04, 0.72, 0.04, 0.28, 0.26, 0, 0.48, 0.28, 0.48, 0.72, 0.26, 1], [0.12, 0.2, 0.42, 0.82]], 1: [[0.04, 0.78, 0.22, 1], [0.22, 1, 0.22, 0]], 2: [[0.04, 0.8, 0.25, 1, 0.47, 0.75, 0.3, 0.4, 0, 0.02], [0, 0.02, 0.52, 0.02]], 3: [[0.03, 0.88, 0.28, 1, 0.46, 0.78, 0.2, 0.54], [0.2, 0.54, 0.5, 0.36, 0.32, 0.02, 0, 0.12]], 4: [[0.36, 1, 0, 0.34], [0, 0.34, 0.56, 0.35], [0.38, 1, 0.38, 0]], 6: [[0.42, 0.98, 0.1, 0.6, 0.04, 0.25, 0.26, 0, 0.48, 0.25, 0.28, 0.5, 0.06, 0.3]], 7: [[0, 1, 0.5, 1], [0.5, 1, 0.18, 0]],
    ',': [[0.06, 0.08, 0, -0.16]], ':': [[0.04, 0.6, 0.05, 0.52], [0.04, 0.14, 0.05, 0.06]], ';': [[0.08, 0.6, 0.09, 0.52], [0.08, 0.1, 0, -0.16]], '?': [[0.02, 0.8, 0.22, 1, 0.44, 0.78, 0.22, 0.5, 0.22, 0.3], [0.22, 0.06, 0.23, 0]], $: [[0.5, 0.82, 0.25, 0.93, 0.05, 0.7, 0.45, 0.35, 0.35, 0.08, 0, 0.14], [0.26, 1.1, 0.24, -0.1]], '-': [[0, 0.45, 0.34, 0.46]],
  };
  // Notes in 16-bit x86 assembly, as they would assemble: [label, instruction, operands, remark]
  const ASM = {
    asmBoot: [['', 'ORG', '7C00H'], ['', 'XOR', 'AX, AX'], ['', 'MOV', 'SS, AX'], ['', 'MOV', 'SP, 7C00H'], ['', 'STI', ''], ['', 'JMP', '$', 'stay']],                       // a boot sector that starts nothing
    asmPaint: [['', 'MOV', 'AX, 0A000H'], ['', 'MOV', 'ES, AX'], ['', 'XOR', 'DI, DI'], ['', 'MOV', 'CX, 64000'], ['', 'MOV', 'AL, 14', 'yellow'], ['', 'REP', 'STOSB']],       // every pixel of mode 13h in yellow
    asmScan: [['', 'MOV', 'CX, 0FFFFH'], ['', 'MOV', 'AL, EXIT'], ['', 'REPNE', 'SCASB'], ['', 'JE', 'FOUND'], ['', 'JMP', '$', 'no exit']],                                     // looks through all there is
    asmRoom: [['ROOM:', 'PUSH', 'AX'], ['', 'CALL', 'ROOM', 'down'], ['', 'POP', 'AX'], ['', 'RET', '', 'never']],
    asmHalt: [['', 'CLI', ''], ['', 'HLT', '', 'sleep'], ['', 'JMP', '$-1']], asmPrint: [['', 'MOV', 'AH, 0EH'], ['', 'MOV', "AL, '?'", 'anyone there'], ['', 'INT', '10H']],
    asmKey: [['AGAIN:', 'IN', 'AL, 60H'], ['', 'CMP', 'AL, 1', 'esc'], ['', 'JNE', 'AGAIN']], asmTime: [['', 'MOV', 'AH, 2'], ['', 'INT', '1AH', 'the clock'], ['', 'CMP', 'CH, 3', 'still 3 am']],
    asmWake: [['', 'PUSH', '0FFFFH'], ['', 'PUSH', '0'], ['', 'RETF', '', 'wake up']],                                                                                             // on to FFFF:0000, where the machine starts
  };
  function drawInk() {
    const g = sheet(2048, 2048), r = new Rng(31337); g.fillStyle = '#000'; g.fillRect(0, 0, 2048, 2048); g.lineCap = g.lineJoin = 'round';
    let ox = 0, oy = 0, W = 1, H = 1; const at = id => { [ox, oy, W, H] = INK[id]; g.save(); g.beginPath(); g.rect(ox, oy, W, H); g.clip(); }, out = () => g.restore(), J = k => (r.f() - 0.5) * k;
    // One charcoal line through pts (flat list, pixels), gone over a few times by an unsteady hand. How dark each bit of it is goes through globalAlpha: a colour written out for each of them took a third of the time
    const line = (pts, w, o) => {
      g.strokeStyle = '#fff'; const { over = 2, shake = 1, hard = 0.9, bold = false } = o || {}, many = bold ? over : over * 2 + 1, thin = bold ? 1 : 0.42, ph = r.f() * 6;
      for (let k = 0; k < many; k++) {
        const dx = bold ? 0 : J(w * 1.5), dy = bold ? 0 : J(w * 1.5), P = []; for (let i = 0; i < pts.length; i += 2) P.push([pts[i] + dx + J(shake * w * 1.2), pts[i + 1] + dy + J(shake * w * 1.2)]);
        if (!bold && P.length > 1) { const a = P[0], b = P[1], c = P[P.length - 1], d = P[P.length - 2], u = r.f() * 0.10, v = r.f() * 0.12; a[0] += (a[0] - b[0]) * u; a[1] += (a[1] - b[1]) * u; c[0] += (c[0] - d[0]) * v; c[1] += (c[1] - d[1]) * v; }   // the hand overshoots
        for (let i = 0; i + 1 < P.length; i++) {
          const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)], n = Math.max(3, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / Math.max(2.5, w * 0.6))); let px = b[0], py = b[1];
          for (let j = 1; j <= n; j++) {
            const t = j / n, t2 = t * t, t3 = t2 * t, q = v => 0.5 * (2 * b[v] + (c[v] - a[v]) * t + (2 * a[v] - 5 * b[v] + 4 * c[v] - d[v]) * t2 + (3 * b[v] - a[v] - 3 * c[v] + d[v]) * t3), x = q(0) + J(w * 0.25) + (bold ? 0 : Math.sin((i + t) * 3.1 + ph + k) * w * 0.22), y = q(1) + J(w * 0.25) + (bold ? 0 : Math.cos((i + t) * 2.7 + ph - k) * w * 0.22);
            g.globalAlpha = hard * (bold ? 0.55 + 0.45 * r.f() : 0.42 + 0.5 * r.f()); g.lineWidth = Math.max(0.9, w * thin * (0.65 + 0.7 * r.f())); g.beginPath(); g.moveTo(ox + px, oy + py); g.lineTo(ox + x, oy + y); g.stroke(); px = x; py = y;
          }
        }
      }
      g.globalAlpha = 1;
    };
    const ring = (cx, cy, rx, ry, a0, a1, n) => { const p = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; p.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry); } return p; };
    // Writing: size = height of a capital in pixels, slant to the right
    const write = (s, x, y, size, w, o) => { let X = x, len = 0.12; for (const ch of s) len += ch === ' ' ? 0.42 : Math.max(...(FONT[ch] || [[0]]).flatMap(st => st.filter((_, i) => i % 2 === 0))) + 0.18; size = Math.min(size, (W - x - 14) / (len * 1.05)); for (const ch of s) { if (ch === ' ') { X += size * 0.42; continue; } const f = FONT[ch]; if (!f) continue; let wide = 0; const k = size * (o && o.brush ? 0.84 + r.f() * 0.32 : 0.92 + r.f() * 0.16), up = J(size * (o && o.brush ? 0.16 : 0.07)); for (const st of f) { const p = []; for (let i = 0; i < st.length; i += 2) { p.push(X + st[i] * k + st[i + 1] * k * 0.10, y - st[i + 1] * k + up); wide = Math.max(wide, st[i]); } if (o && o.brush) stab(p, w); else line(p, w, o); } X += wide * k + size * 0.17; } return X; };
    const fill = (pts, a) => { g.fillStyle = `rgba(255,255,255,${a})`; g.beginPath(); for (let i = 0; i < pts.length; i += 2) g.lineTo(ox + pts[i], oy + pts[i + 1]); g.fill(); };
    const scribble = (cx, cy, rx, ry, n, w) => { const p = []; for (let i = 0; i < n; i++) { const a = r.f() * 6.283, q = Math.sqrt(r.f()); p.push(cx + Math.cos(a) * rx * q, cy + Math.sin(a) * ry * q); } line(p, w, { over: 1 }); };
    const eye = (cx, cy, rx, ry, w) => { for (let k = 0; k < 2; k++) { line(ring(cx, cy + ry * 0.55, rx, ry * 1.5, Math.PI * 1.12, Math.PI * 1.88, 12), w, { over: 1 }); line(ring(cx, cy - ry * 0.55, rx, ry * 1.45, Math.PI * 0.12, Math.PI * 0.88, 12), w, { over: 1 }); } line(ring(cx, cy, ry * 0.72, ry * 0.72, 0, 6.5, 18), w * 0.8, { over: 2 }); scribble(cx, cy, ry * 0.42, ry * 0.42, 22, w); for (let i = 0; i < 9; i++) { const a = r.f() * 6.283; line([cx + Math.cos(a) * ry * 0.42, cy + Math.sin(a) * ry * 0.42, cx + Math.cos(a) * ry * 0.68, cy + Math.sin(a) * ry * 0.68], w * 0.5, { over: 1 }); } };

    // The drawings of the film (video2 035s), stroke by stroke. stab: one stroke of charcoal, a bundle of dry threads side by side that begin and end each a little elsewhere and break off on the rough paper; pressed hard in the middle
    const stab = (pts, w, o) => {
      g.strokeStyle = '#fff'; const { a: ink = 0.9, times = 2 } = o || {}, P = [], Q = []; for (let i = 0; i < pts.length; i += 2) P.push([pts[i], pts[i + 1]]);
      for (let i = 0; i + 1 < P.length; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)], n = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 4)); for (let j = i ? 1 : 0; j <= n; j++) { const t = j / n, q = v => 0.5 * (2 * b[v] + (c[v] - a[v]) * t + (2 * a[v] - 5 * b[v] + 4 * c[v] - d[v]) * t * t + (3 * b[v] - a[v] - 3 * c[v] + d[v]) * t * t * t); Q.push([q(0), q(1)]); } }
      const n = Q.length, lanes = Math.max(2, Math.round(w / 1.7)) * (times > 1 ? 1.6 : 1) | 0, last = n - 1; for (let k = 0; k < lanes; k++) {
        const off = (r.f() + r.f() + r.f() - 1.5) / 1.5 * w * 0.62, from = r.f() * r.f() * 0.16 * n | 0, to = last - (r.f() * r.f() * 0.20 * n | 0); let press = 0.55 + 0.45 * r.f(), X = 0, Y = 0, down = false;
        for (let j = from; j <= to; j++) { const u = Q[Math.max(0, j - 1)], v = Q[Math.min(last, j + 1)], l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1, e = Math.pow(Math.sin(Math.PI * clamp(j / last, 0.03, 0.97)), 0.6), x = Q[j][0] - (v[1] - u[1]) / l * off * e + J(1.1), y = Q[j][1] + (v[0] - u[0]) / l * off * e + J(1.1); press = clamp(press + J(0.44), 0.25, 1); if (down && r.f() > 0.10) { g.globalAlpha = ink * press * (0.45 + 0.55 * e); g.lineWidth = Math.max(1, w / lanes * (0.9 + 1.1 * r.f())); g.beginPath(); g.moveTo(ox + X, oy + Y); g.lineTo(ox + x, oy + y); g.stroke(); } X = x; Y = y; down = true; }
      }
      g.globalAlpha = 1;
    };
    const near = (pts, k) => pts.map(v => v + J(k)), blot = (cx, cy, rx, ry, turn, spikes) => { const p = [], n = spikes ? 16 : 26, c = Math.cos(turn), q = Math.sin(turn); for (let i = 0; i < n; i++) { const a = i / n * 6.2832, l = spikes ? (i & 1 ? 0.66 : 1) * (0.85 + 0.3 * r.f()) : 0.93 + 0.14 * r.f(), x = Math.cos(a) * rx * l, y = Math.sin(a) * ry * l; p.push(cx + x * c - y * q, cy + x * q + y * c); } fill(p, 1); };
    // An eye that leans, its iris dark and full of holes. look: where it looks, -1 to 1 along the eye
    const stare = (cx, cy, rx, ry, turn, look, w) => {
      const c = Math.cos(turn), q = Math.sin(turn), R = p => { const o = []; for (let i = 0; i < p.length; i += 2) o.push(cx + p[i] * rx * c - p[i + 1] * ry * q, cy + p[i] * rx * q + p[i + 1] * ry * c); return o; }, up = [-1, 0.05, -0.62, -0.66, -0.05, -1, 0.52, -0.78, 1, -0.12], low = [-1, 0.05, -0.55, 0.62, 0.02, 0.92, 0.58, 0.66, 1, -0.12];
      const [ix, iy] = R([look * 0.62, -0.06]), ir = ry * 0.70; g.save(); g.beginPath(); { const a = R(up), b = R(low); for (let i = 0; i < a.length; i += 2) g.lineTo(ox + a[i], oy + a[i + 1]); for (let i = b.length - 2; i >= 0; i -= 2) g.lineTo(ox + b[i], oy + b[i + 1]); } g.clip(); blot(ix, iy, ir, ir * 1.06, 0); g.fillStyle = 'rgba(0,0,0,0.86)'; for (let i = 0; i < 17; i++) { const a = r.f() * 6.2832, l = ir * (0.15 + 0.72 * r.f()), k = ir * (0.07 + 0.15 * r.f()); g.beginPath(); g.ellipse(ox + ix + Math.cos(a) * l, oy + iy + Math.sin(a) * l, k, k * (0.6 + 0.6 * r.f()), r.f() * 3, 0, 6.2832); g.fill(); } scribble(ix, iy, ir * 0.34, ir * 0.34, 9, w * 0.8); g.restore();
      stab(R(up), w * 1.3); stab(R(low), w); stab(near(R(up), 7), w * 0.7, { times: 1 }); stab(near(R(low), 6), w * 0.6, { times: 1 });
    };
    at('smile'); { const M_ = (...p) => p.map((v, i) => (i & 1 ? 56 : 28) + v * 1.08);   // no outline all round: a skull cap, the sides hinted at, a chin
      for (let i = 0; i < 5; i++) stab(near(M_(110, 84, 128, 48, 170, 29, 205, 31, 237, 47), 13), 3.6, { times: 1, a: 0.8 }); stab(M_(97, 122, 95, 165, 100, 208), 3, { a: 0.6 }); stab(M_(263, 165, 262, 190, 256, 213), 3.4, { a: 0.7 }); stab(M_(98, 118, 112, 106, 133, 94), 8); stab(M_(193, 92, 225, 103, 265, 123), 12);
      blot(...M_(133, 150), 26, 15, 0.05, true); blot(...M_(213, 155), 32, 18, -0.03, true); for (const [x, y] of [[133, 150], [213, 155]]) for (let i = 0; i < 5; i++) stab(near(M_(x - 27, y + 2, x, y - 2, x + 28, y + 1), 13), 4, { times: 1 });
      for (let i = 0; i < 21; i++) stab([...near(M_(80, 210), 40), ...near(M_(116, 236), 22), ...near(M_(170, 248), 27), ...near(M_(226, 233), 23), ...near(M_(273, 203), 38)], 4, { times: 1, a: 0.85 }); for (let i = 0; i < 4; i++) stab(near(M_(104, 262, 122, 291, 170, 309, 219, 295, 250, 264), 13), 3, { times: 1, a: 0.75 });
      for (const [a, b, c, d, w] of [[62, 230, 73, 292, 10], [12, 249, 68, 296, 11], [2, 284, 60, 301, 10], [6, 303, 54, 308, 7], [30, 319, 67, 316, 11], [298, 205, 290, 285, 14], [365, 189, 300, 284, 13], [393, 234, 302, 292, 14], [421, 269, 328, 297, 12], [313, 318, 377, 313, 13]]) for (let i = 0; i < 3; i++) stab(near(M_(a, b, (a + c) / 2, (b + d) / 2, c, d), 7), w * (i ? 0.6 : 0.9), { times: 1 }); } out();
    const BRUSH = { brush: true }; at('tired'); write("I'M Tired", 26, 176, 112, 13, BRUSH); out(); at('they'); write('THey', 34, 196, 176, 25, BRUSH); out(); at('stay'); write('stay with us', 22, 168, 122, 14.5, BRUSH); out(); at('ever'); write('ever', 30, 190, 210, 22, BRUSH); out();
    // Written over itself in a hurry, going uphill (video1 035s)
    const over = (text, x, y, size, w, lean) => { g.save(); g.translate(ox + W / 2, oy + H / 2); g.rotate(lean); g.translate(-ox - W / 2, -oy - H / 2); for (let i = 0; i < 4; i++) write(text, x + J(13), y + J(15), size, i ? w * 0.62 : w, BRUSH); g.restore(); };
    at('wakeA'); over('WAKe up', 26, 182, 126, 13, -0.09); out(); at('wakeB'); over('WAKe up', 30, 186, 118, 14, -0.17); out();
    at('girl'); { const G_ = (...p) => p.map((v, i) => (i & 1 ? 18 + v * 1.18 : 128 + (v - 116) * 1.18));   // hair like a cap, two holes for eyes, a mouth gone over too often, hardly a body
      for (const [x0, x1] of [[32, 60], [172, 200]]) for (let i = 0; i < 24; i++) { const x = x0 + (x1 - x0) * r.f(); stab([...near(G_(x, 74), 16), ...near(G_(x + (x < 116 ? -3 : 3), 180), 8), ...near(G_(x, 268), 60)], 3.4, { times: 1, a: 0.5 }); }
      for (let i = 0; i < 44; i++) stab([...near(G_(40, 118), 46), ...near(G_(56, 58), 24), ...near(G_(116, 36), 40), ...near(G_(176, 56), 24), ...near(G_(193, 112), 46)], 3.4, { times: 1, a: 0.6 });
      blot(...G_(70, 100), 22, 41, -0.12); blot(...G_(158, 98), 22, 43, 0.12); for (const [x, y] of [[70, 100], [158, 98]]) for (let i = 0; i < 9; i++) stab(near(G_(x - 15, y - 28, x + 3, y, x + 14, y + 32), 24), 4, { times: 1, a: 0.8 });
      stab(G_(48, 134, 60, 184, 82, 226, 112, 246), 4.5); stab(G_(184, 138, 172, 190, 150, 228, 116, 247), 4.5); stab(G_(62, 146, 80, 170, 92, 204), 3); stab(G_(168, 146, 150, 170, 140, 204), 3); stab(G_(100, 108, 99, 142, 104, 166), 3.4); stab(G_(130, 104, 131, 142, 125, 165), 3.4); stab(G_(102, 167, 114, 175, 127, 166), 4);
      for (let i = 0; i < 11; i++) stab([...near(G_(76, 204), 16), ...near(G_(97, 202), 16), ...near(G_(116, 206), 14), ...near(G_(136, 201), 16), ...near(G_(158, 200), 16)], 3, { times: 1 }); stab(G_(86, 216, 116, 227, 148, 214), 3.4);
      for (let i = 0; i < 3; i++) { stab(near(G_(86, 246, 82, 282, 86, 314), 8), 6.5, { times: 1 }); stab(near(G_(134, 246, 140, 280, 134, 310), 9), 8.5, { times: 1 }); } for (let i = 0; i < 8; i++) stab(near(G_(92 + i * 5, 256, 96 + i * 4, 300), 10), 2.4, { times: 1, a: 0.5 });
      for (const [w, ...p] of [[7, 32, 340, 58, 325, 86, 314], [6, 38, 332, 50, 354, 32, 376], [5, 46, 354, 72, 362, 64, 388], [7, 134, 310, 164, 308, 184, 322], [9, 166, 324, 171, 354, 164, 398], [6, 184, 330, 160, 352, 146, 376], [4, 96, 334, 100, 368, 94, 404], [4, 126, 332, 122, 370, 128, 400]]) for (let i = 0; i < 2; i++) stab(near(G_(...p), 9), w, { times: 1 }); for (let i = 0; i < 12; i++) stab(near(G_(40 + r.f() * 130, 330 + r.f() * 50, 40 + r.f() * 130, 340 + r.f() * 60), 6), 3, { times: 1, a: 0.7 }); } out();
    at('eyeA'); stare(128, 98, 104, 60, -0.36, 0.02, 5); out(); at('eyeB'); stare(126, 96, 100, 60, -0.12, 0.98, 6); out(); at('eyeC'); stare(128, 96, 100, 56, 0.16, 0.05, 7); out(); at('eyeD'); stare(128, 96, 98, 52, -0.40, 0.10, 8); out();
    for (const id of ['noteA', 'noteB']) { at(id); for (let l = 0; l < (id === 'noteA' ? 6 : 8); l++) { const y = 28 + l * (id === 'noteA' ? 38 : 29), h = id === 'noteA' ? 15 : 11; let x = 16 + r.f() * 50; const end = 512 - r.f() * 170; while (x < end) { const n = 2 + r.int(7), p = []; for (let i = 0; i <= n * 2; i++) p.push(x + i * h * 0.42, y + (i & 1 ? -h * (r.f() < 0.22 ? 1.5 : 0.75) : r.f() < 0.1 ? h * 0.7 : 0) + J(3)); line(p, 2.3, { over: 1, shake: 0.4, hard: 1 }); x += n * h * 0.84 + h * 1.1; } } out(); }
    at('tally'); for (let q = 0; q < 6; q++) { const x = 18 + (q % 3) * 80, y = 34 + (q > 2 ? 112 : 0) + J(8); for (let i = 0; i < 4; i++) line([x + i * 14, y, x + i * 14 + J(8), y + 78], 4.5); if (q !== 5) line([x - 8, y + 66, x + 56, y + 8], 4.5); } out();
    at('big'); { const x = 246, y = 160, lid = (h, up, k) => near(up ? [30, y + 6, 90, y - h * 0.62, x, y - h, 390, y - h * 0.66, 470, y - 4] : [30, y + 6, 100, y + h * 0.60, x, y + h, 384, y + h * 0.62, 470, y - 4], k);   // thin lines, gone over once or twice; the pupil smeared (video1 020s)
      for (let i = 0; i < 3; i++) { stab(lid(98, true, 9), i ? 3 : 5, { times: 1 }); stab(lid(90, false, 9), i ? 3 : 4.6, { times: 1 }); } for (const [q, dx, w] of [[82, 0, 4], [66, -3, 3.4], [52, -6, 3.4], [70, 2, 2.6]]) stab(near(ring(x + dx, y, q, q * 0.96, r.f(), 6.6 + r.f(), 22), 4), w, { times: 1, a: 0.85 });
      blot(x - 4, y + 2, 33, 30, 0.3); for (let i = 0; i < 16; i++) stab(near([x - 34, y + 14, x - 4, y, x + 30, y - 12], 34), 5, { times: 1, a: 0.8 });
      stab([176, 292, 214, 284, 262, 286, 304, 292], 5); stab([176, 294, 214, 310, 262, 308, 304, 292], 4); stab([178, 292, 186, 330, 172, 372], 4); for (const [a, b, c, d] of [[74, 282, 16, 366], [326, 268, 440, 330], [396, 236, 474, 262], [92, 58, 42, 14], [388, 64, 440, 20], [250, 44, 256, 4]]) stab(near([a, b, (a + c) / 2, (b + d) / 2, c, d], 7), 6); } out();
    // Saturn, three ways: scribbled, as a sign the size of a wallpaper motif, and as an inlay of small square tiles
    at('saturn'); { const x = 256, y = 160, tilt = -0.30, C = Math.cos(tilt), Q = Math.sin(tilt), el = (rx, ry, a0, a1, n) => { const p = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, u = Math.cos(a) * rx, v = Math.sin(a) * ry; p.push(x + u * C - v * Q, y + u * Q + v * C); } return p; };
      line(ring(x, y, 78, 74, 0, 6.5, 22), 6, { over: 3 }); for (const [a, b] of [[196, 52], [172, 43], [140, 33]]) line(el(a, b, -0.42, 3.56, 22), 5, { over: 2 }); for (const [a, b] of [[196, 52], [150, 36]]) { line(el(a, b, 3.52, 4.02, 6), 5); line(el(a, b, 5.40, 5.90, 6), 5); } for (let i = 0; i < 5; i++) line(el(70 - Math.abs(i - 2) * 9, 10, 0.5, 2.6, 7).map((v, k) => (k & 1 ? v - 44 + i * 19 : v)), 3, { over: 1 }); for (let i = 0; i < 7; i++) { const a = r.f() * 512, b = r.f() * 320; if (Math.hypot(a - x, b - y) > 130) { line([a - 6, b, a + 6, b], 2.5, { over: 1 }); line([a, b - 6, a, b + 6], 2.5, { over: 1 }); } } } out();
    { const grid = (id, nx, ny, f) => { const [X, Y, w, h] = INK[id], a = w / nx, b = h / ny; g.fillStyle = '#fff'; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (f((i + 0.5) / nx * 2 - 1, (j + 0.5) / ny * 2 - 1)) g.fillRect(X + i * a, Y + j * b, a, b); }, part = (u, v, k) => { const x = u * 2.5, y = v * 1.6, c = Math.cos(-0.30), s = Math.sin(-0.30), p = x * c + y * s, q = (y * c - x * s), globe = Math.hypot(x, y * 1.08) < 1, e = Math.hypot(p, q * 3.3), ringed = e > 1.32 && e < 2.36 && !(e > 1.86 && e < 2.0), front = q > 0; return k === 'globe' ? globe && !(ringed && front) : ringed && (front || !globe); };
      grid('inlayGlobe', 50, 32, (u, v) => part(u, v, 'globe')); grid('inlayRing', 50, 32, (u, v) => part(u, v, 'ring')); }
    at('motif'); { const x = 64, y = 40; line(ring(x, y, 17, 17, 0, 6.4, 20), 4, { bold: true, over: 3, shake: 0.2 }); const p = []; for (let i = 0; i <= 24; i++) { const a = -0.5 + i / 24 * 4.15, u = Math.cos(a) * 42, v = Math.sin(a) * 11; p.push(x + u * 0.96 + v * 0.28, y - u * 0.28 + v * 0.96); } line(p, 4, { bold: true, over: 3, shake: 0.2 }); } out();
    // painted with a wide brush
    const bold = (pts, w) => { for (let k = 0; k < 5; k++) line(pts.map(v => v + J(w * 0.24)), w * 0.62, { over: 1, shake: 0.25, hard: 1, bold: true }); };
    // Painted with a broad dry brush (video4 050s, 055s): full in the middle, frayed at the edges, the lashes grown out of the lid
    const daub = (pts, w) => { bold(pts, w * 0.74); const n = Math.round(w / 3.5); for (let i = 0; i < n; i++) stab(near(pts, w * 0.62), w * 0.36, { times: 1, a: 1 }); };
    at('wink'); daub([20, 70, 60, 114, 130, 146, 210, 148, 288, 110, 358, 40], 27); for (const [a, b, c, d] of [[50, 100, 28, 152], [106, 134, 92, 192], [168, 148, 160, 214], [234, 140, 250, 190], [292, 104, 326, 138]]) daub([a, b, c, d], 30); out();
    at('open'); daub([18, 148, 104, 102, 192, 70, 282, 102, 366, 146], 31); daub([18, 148, 104, 196, 192, 236, 282, 198, 366, 146], 33); { const p = ring(192, 152, 32, 37, 0, 6.283, 20); fill(p, 1); daub(p, 9); g.fillStyle = 'rgba(0,0,0,0.55)'; g.beginPath(); g.ellipse(ox + 190, oy + 142, 9, 6, 0.3, 0, 6.283); g.fill(); } for (const [a, b, c, d] of [[88, 106, 52, 54], [130, 86, 106, 30], [252, 86, 280, 30], [294, 106, 334, 56], [100, 200, 60, 246], [140, 220, 112, 270], [252, 220, 280, 270], [300, 194, 346, 236]]) daub([a, b, c, d], 19); out();
    at('scrawl'); { const p = []; for (let i = 0; i < 150; i++) { const a = i * 0.42, q = 12 + i * 0.95; p.push(256 + Math.cos(a) * q * (1 + J(0.1)), 226 + Math.sin(a) * q * (1 + J(0.1))); } line(p, 4); write('do not', 90, 420, 74, 6); write('look', 300, 470, 74, 6); for (let i = 0; i < 9; i++) line([r.f() * 512, r.f() * 512, r.f() * 512, r.f() * 512, r.f() * 512, r.f() * 512], 3, { over: 1 }); } out();
    // soft shapes
    const soft = (id, f) => { const [x, y, w, h] = INK[id], d = g.createImageData(w, h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const v = clamp(f((i + 0.5) / w, (j + 0.5) / h), 0, 1) * 255, k = (i + j * w) * 4; d.data[k] = d.data[k + 1] = d.data[k + 2] = v; d.data[k + 3] = 255; } g.putImageData(d, x, y); }, N = (x, y, s) => BR.noise(x, y, s);
    soft('blob', (u, v) => { const d = Math.hypot(u - 0.5, v - 0.5) * 2; return Math.pow(clamp(1 - d, 0, 1), 1.6) * 1.15; });
    soft('patch', (u, v) => smooth(0.02, 0.10, u) * smooth(0.02, 0.10, 1 - u) * smooth(0.02, 0.10, v) * smooth(0.02, 0.10, 1 - v));
    soft('arch', (u, v) => { const x = Math.abs(u - 0.5), top = 0.12 + 0.34 * (1 - Math.sqrt(Math.max(0, 1 - (x / 0.42) * (x / 0.42)))), in0 = smooth(0.43, 0.37, x) * smooth(top - 0.03, top + 0.05, v) * smooth(0.98, 0.86, v), bars = smooth(0.012, 0.03, x) * smooth(0.012, 0.03, Math.abs(v - 0.52)); return in0 * (0.35 + 0.65 * bars) * (0.75 + 0.25 * N(u * 9, v * 9, 4)); });
    soft('drip', (u, v) => { let s = 0; for (let i = 0; i < 9; i++) { const x = 0.08 + i * 0.105 + N(i * 3.1, v * 5, 8) * 0.03, l = 0.35 + N(i * 7.7, 1, 9) * 0.6; s += Math.exp(-Math.pow((u - x) / (0.012 + 0.012 * N(i, 2, 3)), 2)) * smooth(l, l - 0.25, v); } return (s * 0.5 + 0.5 * smooth(0.3, 0, v)) * 0.7 * smooth(0, 0.05, u) * smooth(1, 0.95, u); });
    soft('smudge', (u, v) => { const d = Math.hypot(u - 0.5, v - 0.5) * 2; const a = u * 0.8 + v * 0.6, b = v * 0.8 - u * 0.6; return clamp((N(u * 4, v * 4, 21) * 0.45 + N(a * 9 + 3, b * 9, 22) * 0.3 + N(b * 21, a * 21 + 7, 23) * 0.25 - 0.28) * 1.4 * smooth(1, 0.25, d), 0, 1); });
    // machine code: labels, instructions, operands and remarks each in a column of their own
    for (const id in ASM) { at(id); const wide = W > 400, lab = ASM[id].some(l => l[0]) ? (wide ? 120 : 104) : 0, step = (H - 14) / ASM[id].length, size = Math.min(lab && !wide ? 23 : 27, step * 0.66); ASM[id].forEach((l, i) => { const y = 8 + step * (i + 0.76) + J(3), x = 14 + J(5); if (l[0]) write(l[0], x, y, size, 2.6); const e = write(l[1], x + lab, y, size, 2.6), o = Math.max(e + size * 0.45, x + lab + size * 3.3); const n = l[2] ? write(l[2], o, y, size, 2.6) : e; if (l[3]) write('; ' + l[3], Math.max(n + size * 0.7, W * (wide ? 0.58 : 0.62)), y + J(3), size * 0.95, 2.1); }); out(); }
    // the parking garage: stencilled words, and the arrow on its lanes, drawn out for drivers
    const print = (id, s, k) => { at(id); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold ${Math.round(H * k)}px "Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif`; g.fillText(s, ox + W / 2, oy + H * 0.54, W - 16); out(); };
    print('shops', 'SHOPS', 0.86); print('limit', 'MAX 2.1 m', 0.78); print('parked', 'YOU ARE PARKED ON FLOOR', 0.62); at('arrow'); fill([64, 6, 118, 96, 80, 96, 80, 218, 48, 218, 48, 96, 10, 96], 1); out();
    const px = g.getImageData(0, 0, 2048, 2048).data, d = new Uint8Array(2048 * 2048 * 2); for (let i = 0; i < d.length; i += 2) d[i] = px[i * 2]; return d;
  }
  // The second sheet, for the public offices, goes into the other channel of the same picture: the letters all signs are set from, and what hangs on the walls
  function drawForms(d) {
    const g = sheet(2048, 2048), A = BR.LETTER, F = '"Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif'; g.fillStyle = '#000'; g.fillRect(0, 0, 2048, 2048); g.fillStyle = g.strokeStyle = '#fff'; g.lineCap = g.lineJoin = 'round'; g.textBaseline = 'alphabetic';
    const shape = (pts, x, y) => { g.beginPath(); for (let i = 0; i < pts.length; i += 2) g.lineTo(x + pts[i], y + pts[i + 1]); g.fill(); }, WAY = { '→': [4, 46, 52, 46, 52, 26, 92, 58, 52, 90, 52, 70, 4, 70], '←': [92, 46, 44, 46, 44, 26, 4, 58, 44, 90, 44, 70, 92, 70], '↑': [36, 100, 36, 54, 14, 54, 48, 14, 82, 54, 60, 54, 60, 100], '↓': [36, 14, 36, 60, 14, 60, 48, 100, 82, 60, 60, 60, 60, 14] };
    // Every letter as wide as BR.LETTER says, whatever font the computer has
    A.order.forEach((c, i) => { const [x, y] = A.at(i), w = A.wide[c] * A.em / 1000; if (WAY[c]) { shape(WAY[c], x + A.left, y - 2048); return; } g.font = `bold ${A.em}px ${F}`; g.textAlign = 'left'; const real = g.measureText(c).width || w; g.save(); g.translate(x + A.left, y - 2048 + A.base); g.scale(w / real, 1); g.fillText(c, 0, 0); g.restore(); });
    let ox = 0, oy = 0, W = 1, H = 1; const at = (id, w = 512, h = 640) => { const [x, y, a, b] = INK[id]; g.save(); g.beginPath(); g.rect(x, y - 2048, a, b); g.clip(); g.translate(x, y - 2048); g.scale(a / w, b / h); ox = oy = 0; W = w; H = h; g.textAlign = 'center'; }, out = () => g.restore();   // each is drawn as if it were w by h, and made to fit its place
    const say = (s, y, size, weight, x) => { g.font = `${weight || 'bold'} ${size}px ${F}`; g.fillText(s, ox + (x === undefined ? W / 2 : x), oy + y, W - 40); }, rule = (y, h = 5, x = 28) => g.fillRect(ox + x, oy + y, W - 2 * x, h), left = (s, y, size, weight, x = 34) => { g.textAlign = 'left'; say(s, y, size, weight, x); g.textAlign = 'center'; }, dot = (x, y, r) => { g.beginPath(); g.arc(ox + x, oy + y, r, 0, 7); g.fill(); }, line = (w, ...p) => { g.lineWidth = w; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(ox + p[i], oy + p[i + 1]); g.stroke(); };
    // Eight posters, first in Portuguese, then in Russian: the drawings are the same, the words lie in TEXT
    const TEXT = [{
      contempt: ['DESACATO', ['Desacatar funcionário público', 'no exercício da função', 'ou em razão dela:'], 'PENA', ['detenção, de seis meses', 'a dois anos, ou multa.'], 'Art. 331 do Código Penal'], first: ['ATENDIMENTO', 'PREFERENCIAL'], smile_: ['SORRIA!', 'VOCÊ ESTÁ', 'SENDO FILMADO'], copies: ['XEROX', 'SOMENTE NO', 'SETOR AO LADO', 'não temos troco'],
      hours: ['ATENDIMENTO', 'SEGUNDA', 'A SEGUNDA', 'das 00h00 às 24h00', 'exceto hoje', 'A DIREÇÃO'], forms: ['DOCUMENTOS', 'NECESSÁRIOS', ['RG e CPF (original)', 'cópia da cópia', 'comprovante de espera', 'formulário 27-B, azul', 'senha do setor anterior', 'duas testemunhas', 'este cartaz'], 'Falta sempre um.'],
      silence: ['SILÊNCIO', 'HÁ GENTE', 'ESPERANDO', 'desde antes de você'], queue: ['SENHA', 'PERDIDA?', 'Retire outra.', 'SEM SENHA', 'NÃO HÁ', 'ATENDIMENTO', 'NÃO INSISTA'],
    }, {
      contempt: ['ОСКОРБЛЕНИЕ', ['представителя власти', 'при исполнении им', 'своих обязанностей:'], 'НАКАЗАНИЕ', ['штраф, обязательные', 'или исправительные работы.'], 'Ст. 319 УК РФ'], first: ['ОБСЛУЖИВАНИЕ', 'ВНЕ ОЧЕРЕДИ'], smile_: ['УЛЫБНИТЕСЬ!', 'ВАС СНИМАЕТ', 'КАМЕРА'], copies: ['КСЕРОКС', 'ТОЛЬКО В', 'СОСЕДНЕМ СЕКТОРЕ', 'сдачи нет'],
      hours: ['ЧАСЫ ПРИЁМА', 'С ПОНЕДЕЛЬНИКА', 'ПО ПОНЕДЕЛЬНИК', 'с 00:00 до 24:00', 'кроме сегодня', 'АДМИНИСТРАЦИЯ'], forms: ['НЕОБХОДИМЫЕ', 'ДОКУМЕНТЫ', ['паспорт (оригинал)', 'копия копии', 'справка об ожидании', 'бланк 27-Б, синий', 'талон прошлого сектора', 'два свидетеля', 'этот плакат'], 'Одного всегда не хватает.'],
      silence: ['ТИШИНА', 'ЗДЕСЬ ЛЮДИ', 'ЖДУТ', 'дольше, чем вы'], queue: ['ПОТЕРЯЛИ', 'ТАЛОН?', 'Возьмите новый.', 'БЕЗ ТАЛОНА', 'ПРИЁМА', 'НЕТ', 'НЕ ПРОСИТЕ'],
    }];
    TEXT.forEach((X, i) => {
      const go = k => { at(k + (i ? 'Ru' : '')); return X[k]; }; let q;
      q = go('contempt'); rule(26, 10); say(q[0], 118, 88); rule(146, 6); q[1].forEach((s, i) => say(s, 214 + i * 46, 34, 'normal')); say(q[2], 372, 52); q[3].forEach((s, i) => say(s, 428 + i * 48, 38)); rule(512, 4); say(q[4], 562, 32, 'normal'); rule(600, 10); out();
      q = go('first'); say(q[0], 84, 58); say(q[1], 146, 58); { const who = (x, y) => { dot(x, y, 22); line(40, x, y + 52, x, y + 104); line(16, x - 12, y + 110, x - 12, y + 178); line(16, x + 12, y + 110, x + 12, y + 178); }; who(134, 212); line(9, 134, 276, 176, 306, 180, 390); who(372, 212); dot(394, 300, 26); who(134, 432); dot(196, 470, 14); line(24, 196, 500, 196, 530); line(10, 160, 500, 182, 508); line(9, 190, 540, 190, 606); line(9, 203, 540, 203, 606); dot(366, 438, 21); line(24, 366, 480, 366, 538, 412, 538, 426, 596); line(12, 366, 500, 404, 506); g.lineWidth = 11; g.beginPath(); g.arc(ox + 372, oy + 556, 48, 0.35, 4.1); g.stroke(); } out();
      q = go('smile_'); say(q[0], 108, 92); g.lineWidth = 13; g.beginPath(); g.arc(ox + 256, oy + 300, 134, 0, 7); g.stroke(); dot(208, 264, 17); dot(304, 264, 17); g.beginPath(); g.arc(ox + 256, oy + 306, 76, 0.35, 2.8); g.stroke(); say(q[1], 522, 56); say(q[2], 584, 50); out();
      q = go('copies'); say(q[0], 132, 118); rule(168, 5); say(q[1], 250, 52); say(q[2], 312, 52); shape(WAY['→'].map(v => v * 1.7), ox + 296, oy + 352); shape(WAY['←'].map(v => v * 1.7), ox + 58, oy + 352); say(q[3], 600, 40, 'italic'); out();
      q = go('hours'); rule(24, 74, 0); g.fillStyle = '#000'; say(q[0], 78, 54); g.fillStyle = '#fff'; say(q[1], 196, 70); say(q[2], 268, 70); say(q[3], 372, 46, 'normal'); rule(420, 4); say(q[4], 502, 54, 'italic'); say(q[5], 596, 30); out();
      q = go('forms'); say(q[0], 78, 60); say(q[1], 136, 60); rule(162, 5); q[2].forEach((s, i) => { g.lineWidth = 3; g.strokeRect(ox + 36, oy + 202 + i * 56, 26, 26); left(s, 226 + i * 56, 35, 'normal', 82); }); say(q[3], 616, 27, 'italic'); out();
      q = go('silence'); say(q[0], 168, 92); rule(204, 6); say(q[1], 330, 66); say(q[2], 402, 66); say(q[3], 520, 40, 'italic'); out();
      q = go('queue'); say(q[0], 104, 92); say(q[1], 188, 80); say(q[2], 262, 44, 'normal'); rule(300, 5); say(q[3], 384, 64); say(q[4], 450, 64); say(q[5], 516, 58); rule(546, 5); say(q[6], 606, 46); out();
    });
    for (const [id, n] of [['sheetA', 13], ['sheetB', 9], ['sheetC', 16]]) { at(id, 176, 248); g.fillRect(ox + 22, oy + 16, W - 44, 9); for (let i = 0; i < n; i++) g.fillRect(ox + 12, oy + 40 + i * 196 / n, (W - 24) * (0.55 + 0.45 * ((i * 37 + n * 11) % 10) / 9), 3.5); if (n === 9) { g.lineWidth = 3; g.beginPath(); g.ellipse(ox + 118, oy + 208, 34, 20, -0.3, 0, 7); g.stroke(); } out(); }
    const px = g.getImageData(0, 0, 2048, 2048).data; for (let i = 0; i < d.length; i += 2) d[i + 1] = px[i * 2]; return d;
  }

  // ---- signs -----------------------------------------------------------------------------------
  // Places as in BR.shapes.SIGN, in eighths of the sheet
  function drawSigns() {
    const g = sheet(S, S), F = '"Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif', at = (x, y, w, h, bg) => { g.fillStyle = bg; g.fillRect(x * 64, y * 64, w * 64, h * 64); return [x * 64, y * 64, w * 64, h * 64]; }, txt = (s, x, y, size, col, weight) => { g.fillStyle = col; g.font = `${weight || 'bold'} ${size}px ${F}`; g.fillText(s, x, y); };
    g.fillStyle = '#ddd'; g.fillRect(0, 0, S, S); g.textAlign = 'center'; g.textBaseline = 'middle';
    at(0, 0, 4, 2, '#0b8a47'); txt('EXIT', 104, 68, 73, '#eafff2'); g.beginPath(); g.moveTo(207, 41); g.lineTo(240, 66); g.lineTo(207, 91); g.fill();
    at(4, 0, 4, 2, '#ffcf7a'); ['55', '70', '90', '120', '160'].forEach((s, i) => txt(s, 286 + i * 49, 32, 22, '#4a2708')); for (let i = 0; i < 41; i++) g.fillRect(272 + i * 5.6, 56, 2, i % 5 ? 12 : 24); g.fillStyle = '#c02010'; g.fillRect(424, 10, 5, 108);
    at(0, 2, 8, 2, '#12307e'); g.strokeStyle = '#dfe9ff'; g.lineWidth = 5; g.strokeRect(10, 138, 492, 108); txt('SWIMMING POOL', 256, 194, 56, '#e9f1ff');
    at(0, 4, 2, 2, '#f4f4f2'); g.fillStyle = '#b01c16'; g.fillRect(4, 260, 120, 30); txt('NO DIVING', 64, 276, 19, '#fff'); g.strokeStyle = '#1a1a1c'; g.lineWidth = 8; g.lineCap = 'round'; g.beginPath(); g.moveTo(42, 312); g.lineTo(72, 336); g.lineTo(92, 366); g.stroke(); g.fillStyle = '#1a1a1c'; g.beginPath(); g.arc(34, 306, 8, 0, 7); g.fill(); g.strokeStyle = '#b01c16'; g.lineWidth = 7; g.beginPath(); g.arc(64, 338, 38, 0, 7); g.stroke(); g.beginPath(); g.moveTo(38, 364); g.lineTo(92, 312); g.stroke();
    at(2, 4, 2, 2, '#f1f1ee'); txt('RULES', 192, 274, 22, '#22222a'); for (let i = 0; i < 9; i++) { g.fillStyle = '#4a4a55'; g.fillRect(142, 294 + i * 9, 92 - (i * 37 % 31), 4); }
    at(4, 4, 4, 2, '#1d0f12'); g.fillStyle = '#a3161c'; g.fillRect(256, 256, 256, 128); g.fillStyle = '#17090b'; g.fillRect(262, 262, 244, 116); g.fillStyle = '#efe6d8'; g.beginPath(); g.arc(404, 320, 44, 0, 7); g.fill(); g.fillStyle = '#17090b'; g.beginPath(); g.ellipse(390, 312, 7, 11, 0, 0, 7); g.ellipse(418, 312, 7, 11, 0, 0, 7); g.fill(); g.strokeStyle = '#17090b'; g.lineWidth = 5; g.beginPath(); g.arc(404, 322, 24, 0.35, 2.8); g.stroke(); txt('STAY', 308, 296, 30, '#efe6d8'); txt('A WHILE', 308, 326, 20, '#efe6d8'); g.save(); g.translate(404, 322); g.rotate(-0.3); g.lineWidth = 6; g.strokeStyle = '#c9555a'; g.beginPath(); g.ellipse(0, 0, 82, 19, 0, -0.45, Math.PI + 0.45); g.stroke(); g.lineWidth = 3; g.strokeStyle = '#efe6d8'; g.beginPath(); g.ellipse(0, 0, 70, 14, 0, -0.35, Math.PI + 0.35); g.stroke(); g.restore(); for (let i = 0; i < 3; i++) { g.fillStyle = '#c9555a'; g.fillRect(276, 346 + i * 9, 64 - i * 12, 3); }
    at(4, 6, 4, 2, '#8d86a0'); g.strokeStyle = '#2b2738'; g.lineWidth = 4; g.strokeRect(262, 390, 244, 116); txt('PUBLIC BATHS', 384, 418, 31, '#221e30'); txt('OPEN ALL NIGHT', 384, 452, 23, '#221e30'); txt('since before you', 384, 484, 18, '#221e30', 'normal');
    at(0, 6, 2, 2, '#efe9d6'); g.fillStyle = '#1c1a16'; for (let i = 0; i < 12; i++) { g.save(); g.translate(64, 448); g.rotate(i * Math.PI / 6); g.fillRect(-2, -56, 4, i % 3 ? 8 : 15); g.restore(); } for (const [a, l, w] of [[5.24, 30, 6], [1.62, 46, 4]]) { g.save(); g.translate(64, 448); g.rotate(a); g.fillRect(-w / 2, -l, w, l + 6); g.restore(); }
    at(2, 6, 2, 2, '#fff1d0'); g.fillStyle = '#8a7a5c'; for (const [x, y, w, h] of [[136, 470, 112, 5], [136, 432, 112, 4], [146, 398, 5, 110], [232, 398, 5, 110]]) g.fillRect(x, y, w, h); g.fillStyle = '#a88f68'; for (let i = 0; i < 9; i++) { g.fillRect(152 + i * 9, 446 + (i * 7 % 9), 6, 24 - (i * 7 % 9)); g.fillRect(153 + i * 9, 410 + (i * 5 % 8), 5, 22 - (i * 5 % 8)); }
    return g.getImageData(0, 0, S, S).data;
  }

  // The message in the sky when the power fails, white on nothing
  // A strip of lawn seen from the side, a metre long and a quarter high: red how bright, green how pale, alpha where there is grass
  function drawBlades() {
    const W = 1024, H = 256, g = sheet(W, H), k = sheet(W, H), r = new Rng(4242), n = 360; g.fillStyle = 'rgb(66,50,0)'; g.fillRect(0, 0, W, H); k.fillStyle = '#000'; k.fillRect(0, 0, W, H); k.fillStyle = '#fff'; k.fillRect(0, H - 14, W, 14);
    for (let i = 0; i < n; i++) {
      const front = i / n, x = r.f() * W, len = H * (0.40 + 0.55 * Math.pow(r.f(), 0.8)) * (1 - 0.20 * front), lean = (r.f() + r.f() - 1) * 125 * len / H, w = 2.0 + r.f() * (1.8 + 2.2 * front), b = (0.50 + 0.50 * front) * (0.16 + 1.18 * r.f()), pale = Math.pow(r.f(), 3) * 255;
      const side = (q0, q1) => { const p = []; for (let j = 0; j <= 9; j++) { const t = j / 9; p.push([x + lean * Math.pow(t, 1.4) + q0 * w * (1 - Math.pow(t, 1.8)), H - len * t]); } for (let j = 9; j >= 0; j--) { const t = j / 9; p.push([x + lean * Math.pow(t, 1.4) + q1 * w * (1 - Math.pow(t, 1.8)), H - len * t]); } return p; };
      for (const off of [-W, 0, W]) for (const [c, q0, q1, m] of [[g, -1, 1, 1], [g, 0.1, 1, 1.25], [k, -1, 1, 0]]) {
        if (c === g) { const e = c.createLinearGradient(0, H, 0, H - len), v = t => `rgb(${Math.min(255, b * m * t * 255) | 0},${pale | 0},0)`; e.addColorStop(0, v(0.42)); e.addColorStop(0.45, v(0.78)); e.addColorStop(1, v(1)); c.fillStyle = e; }
        c.beginPath(); side(q0, q1).forEach((p, j) => (j ? c.lineTo(p[0] + off, p[1]) : c.moveTo(p[0] + off, p[1]))); c.fill();
      }
    }
    const a = g.getImageData(0, 0, W, H).data, m = k.getImageData(0, 0, W, H).data, d = new Uint8Array(W * H * 4); for (let i = 0; i < d.length; i += 4) { d[i] = a[i]; d[i + 1] = a[i + 1]; d[i + 3] = m[i]; }
    const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
  }
  function drawFault() {
    const g = sheet(1024, 1024); g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024); g.fillStyle = '#fff'; g.font = 'bold 21px "Lucida Console", Consolas, "DejaVu Sans Mono", monospace'; g.textBaseline = 'top';
    const say = ['A fault has been found and the sky has been switched off', 'to keep the rooms from coming apart.', '', 'UNEXPECTED_VISITOR_IN_OPEN_AIR', '', 'If this is the first time you have seen this sky, lie down', 'in the grass and count to ten. If it comes back, follow', 'these steps:', '', 'Check that every door you came through is still there. If', 'a door is new, do not use it. Ask whoever put it up for', 'the rooms you might need.', '', 'If the fault goes on, remove any newly added clouds. Turn', 'off the sun and the shadows. If you have to use the slide,', 'hold on to the rail, wait for the hum to stop, and then', 'pick another floor. Do not count the rings.', '', 'Technical information:', '', '*** STOP: 0x00000003 (0x0000BACC, 0x00000008, 0x00000000)', '', ''];
    let y = 6; for (let i = 0; y < 1010; i++, y += 25) g.fillText(say[i % say.length], 10, y);
    const px = g.getImageData(0, 0, 1024, 1024).data, d = new Uint8Array(1024 * 1024); for (let i = 0; i < d.length; i++) d[i] = px[i * 4]; return d;
  }

  // ---- all of it -------------------------------------------------------------------------------
  // Milliseconds each step takes on an ordinary computer, in the order of the steps below. The loading bar goes by these: some are ten times as long as others
  const COST = [268, 28, 17, 191, 18, 196, 117, 68, 17, 13, 18, 30, 185, 18, 15, 175, 27, 98, 86, 160, 160, 160], ALL = COST.reduce((a, b) => a + b);
  BR.makeTextures = async function (renderer, tell) {
    const px = S * S, alb = new Uint8Array(px * 4 * LAYERS), nrm = new Uint8Array(px * 4 * LAYERS), h = new Float32Array(px), low = fbm(4, 6, 11), mid = fbm(16, 5, 22), hi = fbm(96, 3, 33, 0.7), fine = fbm(256, 2, 44, 0.9), at = (m, x, y) => m[(x & M) + (y & M) * S], rest = () => new Promise(r => setTimeout(r)); let done = 0, spent = 0; const progress = () => { spent += COST[done++] || 0; tell(Math.min(1, spent / ALL)); };
    // Each painter fills c with r g b (0..1, sRGB), height, roughness
    async function layer(id, bump, fn) {
      const c = [0, 0, 0, 0, 0.5], A = Math.min(id, LAYERS - 1) * px * 4;   // wood is the last of them, behind the tilings in the list but not here
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = x + y * S, k = A + i * 4; c[3] = 0; c[4] = 0.8; fn(x, y, i, c); alb[k] = clamp(c[0], 0, 1) * 255; alb[k + 1] = clamp(c[1], 0, 1) * 255; alb[k + 2] = clamp(c[2], 0, 1) * 255; alb[k + 3] = 255; h[i] = c[3]; nrm[k + 2] = clamp(c[4], 0, 1) * 255; }
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = x + y * S, k = A + i * 4, dx = (h[((x + 1) & M) + y * S] - h[((x - 1) & M) + y * S]) * bump, dy = (h[x + ((y + 1) & M) * S] - h[x + ((y - 1) & M) * S]) * bump, l = 1 / Math.sqrt(dx * dx + dy * dy + 1); nrm[k] = (-dx * l * 0.5 + 0.5) * 255; nrm[k + 1] = (-dy * l * 0.5 + 0.5) * 255; nrm[k + 3] = 255; }
      progress(); await rest();
    }

    // The famous yellow: smooth strips 7 cm wide, with a soft dark dome in them every 20 cm, and a set of pinstripes between
    // one strip and the next. From a few steps away the domes run together into faint rows; a strip as a whole is hardly lighter
    // than the pinstripes beside it (paperc.py: rows 1.7 %, columns 0.65 % in the film), or the wall looks like graph paper
    await layer(T.PAPER, 0.8, (x, y, i, c) => {
      const u = x * 14 / 1024 % 1 * 11.43, v = (y & 127) / 6.4, line = (at, w) => clamp(1.35 - Math.abs(u - at) / w, 0, 1); let t = 0, rise = 0;   // centimetres, v upwards
      const a = u - 3.55, k = v - 8.2, e = k > 0 ? Math.sqrt(a * a + k * k * 1.5) : Math.abs(a), within = smooth(3.45, 2.55, e), fade = smooth(3.4, 9.0, v);
      t += 0.013 * smooth(3.75, 3.35, Math.abs(a)); t -= 0.013 * smooth(4.0, 0.6, Math.abs(v - 9.0)); t -= (0.098 + 0.018 * Math.cos(Math.atan2(a, Math.max(k + 3.4, 0.2)) * 16)) * within * fade; t += 0.012 * smooth(3.35, 2.95, e) * (1 - within) * smooth(7.6, 9.4, v); rise -= within * fade * 0.03;
      for (const [at, w, q] of [[7.35, 0.22, 0.105], [8.25, 0.17, 0.050], [9.35, 0.17, 0.050], [10.25, 0.17, 0.045], [11.15, 0.22, 0.105]]) { const l = line(at, w) * q; t -= l * 0.86; rise -= l * 1.6; }
      if (u > 8.4 && u < 10.1 && (y & 15) < 2) t -= 0.022;                                                                   // the finest of ladders inside them
      const b = 1.012 + t * 0.86 + (fine[i] - 0.5) * 0.04 + (at(mid, x, y >> 2) - 0.5) * 0.045 + (low[i] - 0.5) * 0.05; c[0] = 0.905 * b; c[1] = 0.872 * b; c[2] = 0.560 * b * (1 - (low[i] - 0.5) * 0.10); c[3] = rise * 2.6 + fine[i] * 0.22; c[4] = 0.72;
    });
    const R = []; { const r = new Rng(5); for (let i = 0; i < 4096; i++) R.push(r.f()); }
    await layer(T.CARPET, 1.6, (x, y, i, c) => { const f = fine[i], g = R[(x * 7 + y * 131 + ((x * y) >> 3)) & 4095], tuft = hi[i], b = 0.88 + (f - 0.5) * 0.16 + (g - 0.5) * 0.10 + (tuft - 0.5) * 0.10 + (mid[i] - 0.5) * 0.08 + (low[i] - 0.5) * 0.08; c[0] = 0.800 * b; c[1] = 0.755 * b; c[2] = 0.610 * b; c[3] = f * 0.8 + tuft * 0.7 + g * 0.5; c[4] = 1; });
    await layer(T.PANEL, 1.2, (x, y, i, c) => {              // one smooth ceiling panel, 1.2 m square, with a thin shadow gap around it
      const e = Math.min(x + 0.5, y + 0.5, S - 0.5 - x, S - 0.5 - y), gap = smooth(2.7, 1.2, e), lip = smooth(9, 2.5, e) * (1 - gap), b = 0.90 + (mid[i] - 0.5) * 0.030 + (low[i] - 0.5) * 0.035 + (fine[i] - 0.5) * 0.03;
      const k = b * (1 - gap * 0.27 - lip * 0.045); c[0] = k * (1 + gap * 0.10); c[1] = k * (1 - gap * 0.06); c[2] = k * (1 - gap * 0.30); c[3] = -gap * 0.7 - lip * 0.4 + fine[i] * 0.12; c[4] = 0.62;
    });
    {                                                      // plaster dabbed on in small flakes, each lifted at one end and lying over its neighbours (video2 000s)
      const H = new Float32Array(S * S), r = new Rng(73), n = 21, step = S / n; for (let k = 0; k < n * n * 2; k++) {
        const X = ((k % n) + r.f()) * step, Y = ((Math.floor(k / n) % n) + r.f()) * step, a = r.f() * 6.2832, C = Math.cos(a), Q = Math.sin(a), ru = step * r.range(0.62, 1.25), rv = ru * r.range(0.55, 0.85), h0 = r.f() * 1.1, tilt = r.range(0.9, 2.6), bend = r.range(-0.7, 0.9), p1 = r.f() * 6.28, p2 = r.f() * 6.28, R_ = Math.ceil(ru * 1.3);
        for (let y = -R_; y <= R_; y++) for (let x = -R_; x <= R_; x++) { const u = (x * C + y * Q) / ru, v = (y * C - x * Q) / rv + bend * u * u * 0.6, d = u * u + v * v; if (d > 1.7) continue; const q = ((Math.floor(X + x) % S + S) % S) + ((Math.floor(Y + y) % S + S) % S) * S, up = h0 + tilt * (0.5 + 0.5 * u) + 0.45 * (1 - v * v); if (up + 0.22 <= H[q]) continue;   // covered by another in any case: most of them are
          const b = Math.atan2(v, u), l = 1 + 0.20 * Math.sin(3 * b + p1) + 0.13 * Math.sin(5 * b + p2), e = d / (l * l); if (e > 1) continue; const h = up + 0.22 * Math.sin(v * 5 + p2) * (1 - e) - 0.7 * smooth(0.72, 1, e) * (1 - Math.max(u, 0)); if (h > H[q]) H[q] = h; }
      }
      await rest(); await layer(T.STUCCO, 1.7, (x, y, i, c) => { const h = H[i] + (mid[i] - 0.5) * 0.7 + fine[i] * 0.14, v = 0.85 + (H[i] - 2.1) * 0.030 + (low[i] - 0.5) * 0.06 + (hi[i] - 0.5) * 0.02; c[0] = v; c[1] = v * 0.985; c[2] = v * 0.94; c[3] = h * 1.15; c[4] = 0.88; }); }
    await layer(T.PAINT, 0.5, (x, y, i, c) => { const b = 0.93 + (mid[i] - 0.5) * 0.035 + (low[i] - 0.5) * 0.045; c[0] = b; c[1] = b; c[2] = b * 0.99; c[3] = hi[i] * 0.55 + mid[i] * 0.8; c[4] = 0.42; });
    { const wa = fbm(4, 4, 81), wb = fbm(4, 4, 82), V = cells(5, 83, wa, wb, 2.4), P = cells(64, 84); await rest();
      await layer(T.STONE, 2.0, (x, y, i, c) => {            // limestone: beds of slightly different grey, fossils, pores and a few hairline veins
        const vein = Math.exp(-Math.pow((V.f2[i] - V.f1[i]) * 26, 2)), bed = 0.5 + 0.5 * Math.sin((y / S * 5 + low[i] * 2.6) * 6.28319), k = P.id[i], pore = R[k % 4096] > 0.90 ? smooth(0.26, 0.14, P.f1[i]) : 0, grit = (fine[i] - 0.5) * 0.16 + (R[(x * 13 + y * 57 + ((x * y) >> 4)) & 4095] - 0.5) * 0.06, fleck = R[(k * 7) % 4096] > 0.93 ? smooth(0.42, 0.3, P.f1[i]) * 0.07 : 0;
        const b = 0.850 + bed * 0.035 + (low[i] - 0.5) * 0.13 + (mid[i] - 0.5) * 0.12 + grit * 0.7 + fleck - pore * 0.15 - vein * 0.08; c[0] = b; c[1] = b * (0.982 + (low[i] - 0.5) * 0.03); c[2] = b * (0.935 + (mid[i] - 0.5) * 0.06); c[3] = mid[i] * 1.5 + hi[i] * 0.8 + fine[i] * 0.4 - pore * 0.8 - vein * 0.4; c[4] = 0.70 - vein * 0.1; }); }
    { const wa = fbm(4, 5, 91), wb = fbm(4, 5, 92), V = cells(4, 93, wa, wb, 3.2); await rest(); await layer(T.MARBLE, 0.7, (x, y, i, c) => { const vein = Math.exp(-Math.pow((V.f2[i] - V.f1[i]) * 15, 2)) * smooth(0.35, 0.65, wa[i]), b = 0.93 + (low[i] - 0.5) * 0.12 + (mid[i] - 0.5) * 0.06 - vein * 0.13; c[0] = b; c[1] = b * 0.998; c[2] = b * (0.985 + vein * 0.02); c[3] = mid[i] * 0.8 + hi[i] * 0.3; c[4] = 0.36; }); }
    { const g = sheet(S, S), r = new Rng(17); g.fillStyle = '#26330f'; g.fillRect(0, 0, S, S); g.lineCap = 'round';                                   // grass, blade by blade
      for (let i = 0; i < 9000; i++) { const k = i / 9000, x = r.f() * S, y = r.f() * S, a = r.f() * 6.283, l = 6 + r.f() * 11, v = 0.30 + k * 0.46 + r.f() * 0.22, w = r.f(), dry = r.f() < 0.025; g.strokeStyle = dry ? `rgb(${150 * v | 0},${135 * v | 0},${70 * v | 0})` : `rgb(${(74 + w * 46) * v | 0},${(118 + w * 40) * v | 0},${(30 + w * 16) * v | 0})`; g.lineWidth = 0.9 + r.f() * 1.3; const dx = Math.cos(a) * l, dy = Math.sin(a) * l; for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { const X = x + ox, Y = y + oy; if (X < -30 || Y < -30 || X > S + 30 || Y > S + 30) continue; g.beginPath(); g.moveTo(X, Y); g.quadraticCurveTo(X + dx * 0.5 - dy * 0.18, Y + dy * 0.5 + dx * 0.18, X + dx, Y + dy); g.stroke(); } }
      const q = g.getImageData(0, 0, S, S).data; await layer(T.TURF, 2.2, (x, y, i, c) => { c[0] = q[i * 4] / 255; c[1] = q[i * 4 + 1] / 255; c[2] = q[i * 4 + 2] / 255; c[3] = c[1] * 4; c[4] = 0.85; }); }
    await layer(T.GRILLE, 1.0, (x, y, i, c) => {             // a square louvre: frames within frames, each a step deeper
      const e = Math.min(x, y, M - x, M - y), side = e === x ? 0 : e === M - x ? 1 : e === y ? 2 : 3, k = e / 33, n = Math.floor(k), f = k - n; if (n > 6) { c[0] = c[1] = c[2] = 0.70 + (mid[i] - 0.5) * 0.04; c[3] = 6; c[4] = 0.6; return; }
      const tone = 0.86 - n * 0.016 + [0.03, -0.05, -0.02, 0.04][side], gap = smooth(0.80, 0.86, f) * 0.72, b = tone * (1 - gap) * (0.93 + 0.10 * f); c[0] = c[1] = c[2] = b; c[3] = n + f * 0.7 - gap * 2; c[4] = 0.55;
    });
    await layer(T.METAL, 0.3, (x, y, i, c) => { const b = 0.86 + (at(fine, x, y >> 5) - 0.5) * 0.08; c[0] = b; c[1] = b; c[2] = b * 1.01; c[4] = 0.16; });
    await layer(T.PLUSH, 2.4, (x, y, i, c) => { const f = at(fine, x + ((mid[i] * 40) | 0), y >> 1), b = 0.80 + (f - 0.5) * 0.42 + (hi[i] - 0.5) * 0.24; c[0] = b; c[1] = b * 0.99; c[2] = b * 0.97; c[3] = f * 1.4 + hi[i]; c[4] = 0.95; });
    const sg = drawSigns(); await layer(T.SIGNS, 0, (x, y, i, c) => { c[0] = sg[i * 4] / 255; c[1] = sg[i * 4 + 1] / 255; c[2] = sg[i * 4 + 2] / 255; c[4] = 0.3; });

    { const P = cells(72, 121); await rest();                // asphalt: grey chippings in black, worn paler, with a crack here and there
      const wa = fbm(4, 5, 122), wb = fbm(4, 5, 123), V = cells(3, 124, wa, wb, 2.6); await rest();
      await layer(T.ASPHALT, 1.8, (x, y, i, c) => { const s = smooth(0.62, 0.30, P.f1[i]), tone = R[P.id[i] * 3 % 4096], crack = Math.exp(-Math.pow((V.f2[i] - V.f1[i]) * 60, 2)) * smooth(0.50, 0.62, wb[i]), b = 0.36 + s * (0.02 + 0.16 * tone) + (low[i] - 0.5) * 0.10 + (mid[i] - 0.5) * 0.08 + (fine[i] - 0.5) * 0.08 - crack * 0.18; c[0] = b; c[1] = b * 1.005; c[2] = b * 1.03; c[3] = s * (0.8 + tone) - crack * 2; c[4] = 0.92; }); }
    await layer(T.SHINGLE, 2.0, (x, y, i, c) => {            // eight courses of four tabs, each course half a tab further on; dark under every lower edge
      const row = y >> 6, u = (x + (row & 1) * 64) & M, tab = u >> 7, t = (y & 63) / 64, e = Math.min(u & 127, 127 - (u & 127)), slot = smooth(3.5, 1.0, e), id = R[(row * 37 + tab * 101 + 13) & 4095], b = 0.72 + (id - 0.5) * 0.20 + (fine[i] - 0.5) * 0.26 + (mid[i] - 0.5) * 0.12 + (low[i] - 0.5) * 0.08 + 0.05 * t, k = 1 - 0.62 * smooth(0.09, 0.01, t) - 0.5 * slot * smooth(1.0, 0.8, t); c[0] = b * k; c[1] = b * k; c[2] = b * k; c[3] = (1 - t) * 2.2 - slot * 1.6 + fine[i] * 0.6; c[4] = 0.93; });
    await layer(T.CLAP, 1.6, (x, y, i, c) => {               // boards one over the other, 16 cm each, a line of shadow under each lower edge
      const t = (y & 127) / 128, grain = at(mid, x >> 2, y * 3), b = 0.93 + (grain - 0.5) * 0.035 + (low[i] - 0.5) * 0.03, k = 1 - 0.42 * smooth(0.925, 0.975, t) - 0.06 * smooth(0.05, 0.0, t); c[0] = b * k; c[1] = b * k; c[2] = b * k * 1.005; c[3] = (1 - t) * 1.1 - 2.4 * smooth(0.93, 0.98, t) + grain * 0.12; c[4] = 0.55; });
    { const A = cells(20, 131, mid, hi, 1.0), B = cells(33, 132, hi, mid, 0.8); await rest();                                 // clipped leaves, two layers deep
      await layer(T.LEAF, 2.4, (x, y, i, c) => { const a = smooth(0.62, 0.12, A.f1[i]), b = smooth(0.62, 0.12, B.f1[i]), top = a > 0.22, id = R[(top ? A.id[i] * 7 : B.id[i] * 11 + 500) & 4095], v = top ? 0.42 + 0.42 * a : 0.16 + 0.34 * b, k = v * (0.80 + 0.42 * id) + (fine[i] - 0.5) * 0.08; c[0] = k * (0.42 + 0.20 * id); c[1] = k * 0.86; c[2] = k * 0.20; c[3] = top ? 1.6 + a * 2 : b * 1.6; c[4] = 0.86; }); }
    { const w = fbm(2, 3, 141); await rest();                // sawn wood, the grain from left to right: fine rings, nearly straight, closer together here and wider there, and long dark pores between them
      await layer(T.WOOD, 0.9, (x, y, i, c) => {
        const ring = (at(w, x, y * 3) * 8 + y / S * 58) % 1, late = smooth(0.25, 0.85, ring) * smooth(1.0, 0.88, ring), pore = smooth(0.56, 0.78, at(w, x + 170, y * 32)), band = at(w, x + 300, y * 7) - 0.5;
        const b = 0.90 - late * 0.12 - pore * 0.10 + band * 0.20 + (low[i] - 0.5) * 0.08 + (fine[i] - 0.5) * 0.03; c[0] = b; c[1] = b * (0.985 - late * 0.035 + band * 0.04); c[2] = b * (0.950 - late * 0.07 + band * 0.08); c[3] = -late * 0.35 - pore * 0.5; c[4] = 0.5;
      }); }

    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const array = (data, srgb) => { const t = new THREE.DataArrayTexture(data, S, S, LAYERS); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
    const flat = (d, n, format, wrap) => { const t = new THREE.DataTexture(d, n, n, format, THREE.UnsignedByteType); t.wrapS = t.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.unpackAlignment = 1; t.needsUpdate = true; return t; };

    // Utility noise: R blotches, G web of caustics, B medium noise, A white noise
    const nz = new Uint8Array(px * 4), r = new Rng(77), web = cells(7, 77, fbm(4, 2, 501), fbm(4, 2, 502), 1.5); for (let i = 0; i < px; i++) { nz[i * 4] = low[i] * 255; nz[i * 4 + 1] = Math.exp(-(web.f2[i] - web.f1[i]) * 5.5) * 255; nz[i * 4 + 2] = mid[i] * 255; nz[i * 4 + 3] = r.f() * 255; }
    progress(); await rest();
    // Ripples: a sum of waves with whole-number frequencies, so it tiles; stored as slope and height
    const W = 256, wn = new Uint8Array(W * W * 4), waves = []; for (let i = 0; i < 30; i++) { const k = 1.5 + r.f() * r.f() * 13, a = r.f() * 6.283; waves.push([Math.round(Math.cos(a) * k), Math.round(Math.sin(a) * k), r.f() * 6.283]); }
    const sin = new Float32Array(4096); for (let i = 0; i < 4096; i++) sin[i] = Math.sin(i / 4096 * 6.283185307);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { let sx = 0, sy = 0, ht = 0; for (const [a, b, p] of waves) { const am = 1 / (Math.hypot(a, b) || 1), q = Math.round(((a * x + b * y) / W + p / 6.2832) * 4096); ht += sin[q & 4095] * am; const co = sin[(q + 1024) & 4095] * am; sx += co * a; sy += co * b; } const j = (x + y * W) * 4; wn[j] = clamp(sx * 0.045 + 0.5, 0, 1) * 255; wn[j + 1] = clamp(sy * 0.045 + 0.5, 0, 1) * 255; wn[j + 2] = clamp(ht * 0.12 + 0.5, 0, 1) * 255; wn[j + 3] = 255; }
    progress(); await rest();
    const ink = drawInk(); progress(); await rest(); drawForms(ink); await rest(); const fault = drawFault(); progress(); await rest(); const blades = drawBlades(); progress(); await rest(); const out = { albedo: array(alb, true), normal: array(nrm, false), noise: flat(nz, S, THREE.RGBAFormat, true), water: flat(wn, W, THREE.RGBAFormat, true), ink: flat(ink, 2048, THREE.RGFormat, false), fault: flat(fault, 1024, THREE.RedFormat, true), blades };
    tell(1); return out;
  };
});
