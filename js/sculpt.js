/* Three things too soft for flat polygons: the marble head in the sea, the face that pushes out of a tiled pillar, and the
   bear. The head and the bear are blended out of simple bodies as a distance field and then wrapped in a mesh; the face is
   a landscape on a flat wall. BR.sculpt(name) returns { p, n, uv, c, sh, i } for Geo.put(), made once and kept. */
'use strict';
BR.module(function (BR) {
  const { clamp, lerp, smooth, noise, Rng } = BR;

  // ---- distance fields -------------------------------------------------------------------------
  const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }, smax = (a, b, k) => -smin(-a, -b, k);
  const ell = (x, y, z, cx, cy, cz, rx, ry, rz) => { const a = (x - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz, k = Math.sqrt(a * a + b * b + c * c), g = Math.sqrt(a * a / (rx * rx) + b * b / (ry * ry) + c * c / (rz * rz)); return g < 1e-9 ? -Math.min(rx, ry, rz) : k * (k - 1) / g; };
  // A rod between two points with its own thickness at either end
  const rod = (x, y, z, ax, ay, az, bx, by, bz, r0, r1) => { const ux = bx - ax, uy = by - ay, uz = bz - az, t = clamp(((x - ax) * ux + (y - ay) * uy + (z - az) * uz) / (ux * ux + uy * uy + uz * uz), 0, 1), dx = x - ax - ux * t, dy = y - ay - uy * t, dz = z - az - uz * t; return Math.sqrt(dx * dx + dy * dy + dz * dz) - (r0 + (r1 - r0) * t); };

  // Wraps the surface f = 0 inside the box lo..hi in quads about `st` across. Blocks far from the surface are skipped
  function wrap(f, lo, hi, st, reach) {
    const nx = Math.ceil((hi[0] - lo[0]) / st) + 1, ny = Math.ceil((hi[1] - lo[1]) / st) + 1, nz = Math.ceil((hi[2] - lo[2]) / st) + 1, D = new Float32Array(nx * ny * nz).fill(9), at = (i, j, k) => i + nx * (j + ny * k), B = 4, far = st * B * 0.9 + (reach || 0);
    for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
      const m = (B - 1) / 2, d = f(lo[0] + (i + m) * st, lo[1] + (j + m) * st, lo[2] + (k + m) * st); if (Math.abs(d) > far) { const v = d > 0 ? 9 : -9; for (let c = k; c < Math.min(nz, k + B); c++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) D[at(a, b, c)] = v; continue; }
      for (let c = k; c < Math.min(nz, k + B); c++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) D[at(a, b, c)] = f(lo[0] + a * st, lo[1] + b * st, lo[2] + c * st);
    }
    const id = new Int32Array(nx * ny * nz).fill(-1), p = [], ix = [], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], C = [0, 1, 2, 3, 4, 5, 6, 7].map(q => [q & 1, (q >> 1) & 1, q >> 2]), O = C.map(c => c[0] + nx * (c[1] + ny * c[2])), v = new Float64Array(8);
    for (let k = 0; k + 1 < nz; k++) for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
      const o = i + nx * (j + ny * k); let s = 0; for (let q = 0; q < 8; q++) { v[q] = D[o + O[q]]; if (v[q] < 0) s++; } if (!s || s === 8) continue;
      let x = 0, y = 0, z = 0, n = 0; for (const [a, b] of E) if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]); x += lerp(C[a][0], C[b][0], t); y += lerp(C[a][1], C[b][1], t); z += lerp(C[a][2], C[b][2], t); n++; }
      id[o] = p.length / 3; p.push(lo[0] + (i + x / n) * st, lo[1] + (j + y / n) * st, lo[2] + (k + z / n) * st);
    }
    const face = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) ix.push(a, c, b, a, d, c); else ix.push(a, b, c, a, c, d); };
    for (let k = 1; k + 1 < nz; k++) for (let j = 1; j + 1 < ny; j++) for (let i = 1; i + 1 < nx; i++) {
      const s = D[at(i, j, k)] < 0;
      if (s !== D[at(i + 1, j, k)] < 0) face(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s);
      if (s !== D[at(i, j + 1, k)] < 0) face(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s);
      if (s !== D[at(i, j, k + 1)] < 0) face(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s);
    }
    // settle the points on the surface and read the slope there
    const nm = new Float32Array(p.length), e = 0.62, near = (x, y, z) => { const i = clamp(Math.floor(x), 0, nx - 2), j = clamp(Math.floor(y), 0, ny - 2), k = clamp(Math.floor(z), 0, nz - 2), u = x - i, v_ = y - j, w = z - k, o = i + nx * (j + ny * k), a = D[o] + (D[o + 1] - D[o]) * u, b = D[o + nx] + (D[o + nx + 1] - D[o + nx]) * u, q = o + nx * ny, c = D[q] + (D[q + 1] - D[q]) * u, d = D[q + nx] + (D[q + nx + 1] - D[q + nx]) * u, r = a + (b - a) * v_, s = c + (d - c) * v_; return r + (s - r) * w; };
    for (let i = 0; i < p.length; i += 3) {
      const x = (p[i] - lo[0]) / st, y = (p[i + 1] - lo[1]) / st, z = (p[i + 2] - lo[2]) / st, a = near(x + e, y, z) - near(x - e, y, z), b = near(x, y + e, z) - near(x, y - e, z), c = near(x, y, z + e) - near(x, y, z - e), l = Math.sqrt(a * a + b * b + c * c) || 1, d = clamp(f(p[i], p[i + 1], p[i + 2]), -st * 0.4, st * 0.4) * Math.min(1, 2 * e * st / l); nm[i] = a / l; nm[i + 1] = b / l; nm[i + 2] = c / l;
      p[i] -= nm[i] * d; p[i + 1] -= nm[i + 1] * d; p[i + 2] -= nm[i + 2] * d;
    }
    return { p, n: nm, i: ix };
  }
  // How open the surface is around each point: 1 on a bulge, towards 0 deep in a fold
  function openness(m, f, steps) {
    const o = new Float32Array(m.p.length / 3); for (let j = 0, i = 0; j < o.length; j++, i += 3) { let s = 0, w = 0; for (const h of steps) { s += clamp(f(m.p[i] + m.n[i] * h, m.p[i + 1] + m.n[i + 1] * h, m.p[i + 2] + m.n[i + 2] * h) / h, 0, 1); w++; } o[j] = s / w; } return o;
  }

  // ---- the marble head -------------------------------------------------------------------------
  // Metres. The water line is y = 0, halfway up the nose. It looks towards +z
  function head() {
    const skull = (x, y, z) => smin(ell(x, y, z, 0, 0.55, -0.75, 2.16, 2.75, 2.75), ell(x, y, z, 0, 1.25, 0.18, 1.80, 1.45, 1.78), 0.5);
    const band = (x, y, z) => { const a = Math.atan2(Math.abs(x), z + 0.7); return y - (2.06 - 1.32 * (1 - Math.cos(a))); };          // height above the lower edge of the headband, which dips towards the temples
    // curls: snail shells on the skull
    let rng = new Rng(20417); const curls = [], put = (a, y, R, lift, el = 0) => {               // out from the axis of the head at the height y until it meets the skull; el: how steeply up
      const dx = Math.sin(a) * Math.cos(el), dy = Math.sin(el), dz = Math.cos(a) * Math.cos(el); let t = 0.4; for (let i = 0; i < 40; i++) { const d = skull(dx * t, y + dy * t, -0.7 + dz * t); if (Math.abs(d) < 0.004) break; t -= d * 0.8; } const p = [dx * t, y + dy * t, -0.7 + dz * t], e = 0.02, n = [skull(p[0] + e, p[1], p[2]) - skull(p[0] - e, p[1], p[2]), skull(p[0], p[1] + e, p[2]) - skull(p[0], p[1] - e, p[2]), skull(p[0], p[1], p[2] + e) - skull(p[0], p[1], p[2] - e)], l = Math.hypot(...n), F = n.map(v => v / l), T0 = [F[2], 0, -F[0]], tx = rng.range(-0.5, 0.5) - 0.75 * Math.sign(a) * smooth(0.95, 1.25, Math.abs(a)) * (el ? 0 : 1), ty = rng.range(-0.55, 0.35), M = [F[0] + T0[0] * tx, F[1] + ty, F[2] + T0[2] * tx], ml = Math.hypot(...M), N = M.map(v => v / ml);   // no two of them look the same way; those at the temples turn to the front, or one saw their smooth rims from there
      const u = [N[2], 0, -N[0]], k = Math.hypot(...u) || 1, U = u.map(v => v / k), V = [N[1] * U[2] - N[2] * U[1], N[2] * U[0] - N[0] * U[2], N[0] * U[1] - N[1] * U[0]], g = rng.f() * 6.28, c = Math.cos(g), s = Math.sin(g); const A = U.map((v, i) => v * c + V[i] * s), B = U.map((v, i) => -v * s + V[i] * c);
      const long = rng.range(0.80, 1.24); curls.push({ ph: rng.f() * 6.28, p, N, A: A.map(v => v * long), B: B.map(v => v / long), R, spin: rng.f() < 0.5 ? 1 : -1, w: R * rng.range(0.52, 0.60), lift, q: (R + 0.42) * (R + 0.42) });
    };
    const D = Math.PI / 180, edge = a => 2.06 - 1.32 * (1 - Math.cos(Math.abs(a)));
    for (const s of [-1, 1]) for (const [a, y, R] of [[59, 0.62, 0.34], [62, 0.02, 0.37], [60, -0.60, 0.34], [71, 0.98, 0.36], [74, -0.28, 0.40], [73, 0.42, 0.33], [86, 0.70, 0.42], [88, 0.02, 0.38], [84, 1.34, 0.40], [88, -0.62, 0.40], [101, 0.36, 0.40], [103, -0.30, 0.42], [99, 1.02, 0.38]]) put(s * a * D + rng.range(-0.03, 0.03), y + rng.range(-0.05, 0.05), R, 0.30);
    for (const [a, up, R] of [[-53, 0.60, 0.40], [-41, 0.70, 0.29], [-30, 0.62, 0.43], [-17, 0.52, 0.30], [-6, 0.70, 0.42], [6, 0.60, 0.28], [17, 0.72, 0.44], [31, 0.54, 0.31], [42, 0.68, 0.42], [54, 0.58, 0.33]]) put(a * D, edge(a * D) + up, R * 1.04, 0.30);   // a fringe of them over the forehead, its lower edge on the band (video4 000s)
    for (const [a, el, R] of [[-78, 56, 0.40], [-50, 60, 0.36], [-24, 58, 0.42], [2, 63, 0.38], [27, 59, 0.41], [52, 62, 0.35], [79, 57, 0.41], [-62, 76, 0.38], [-8, 80, 0.42], [48, 77, 0.37]]) put(a * D, 1.0, R * 1.06, 0.34, el * D);   // and two rows behind it, up to the crown
    { const front = rng; rng = new Rng(7731);              // down the back of the head too, in staggered rows, the lowest under water: there it was cords in a zigzag, like a ball of wool. Random numbers of their own, so that the front stays as it is
      for (const [y, el, n, R, o] of [[-0.92, 0, 10, 0.44, 0.5], [-0.28, 0, 11, 0.42, 0], [0.34, 0, 10, 0.44, 0.5], [0.96, 0, 11, 0.42, 0], [1.54, 0, 10, 0.42, 0.5], [1.0, 28, 9, 0.43, 0], [1.0, 43, 8, 0.41, 0.5], [1.0, 58, 6, 0.42, 0], [1.0, 74, 4, 0.42, 0.5]]) for (let i = 0; i < n; i++) {
        const a = (112 + 136 * (i + o * 0.5 + 0.25) / n + rng.range(-3, 3)) * D; put(a > Math.PI ? a - 2 * Math.PI : a, y + rng.range(-0.08, 0.08), R * rng.range(0.80, 1.12), 0.19, Math.max(1e-6, el * D));
      } rng = front; }
    const bins = new Map(), G = 0.6, bin = (x, y, z) => (Math.floor(x / G) + 20) * 4096 + (Math.floor(y / G) + 20) * 64 + Math.floor(z / G) + 20;
    for (const c of curls) { const q = c.R + 0.40; for (let i = Math.floor((c.p[0] - q) / G); i <= Math.floor((c.p[0] + q) / G); i++) for (let j = Math.floor((c.p[1] - q) / G); j <= Math.floor((c.p[1] + q) / G); j++) for (let k = Math.floor((c.p[2] - q) / G); k <= Math.floor((c.p[2] + q) / G); k++) { const h = (i + 20) * 4096 + (j + 20) * 64 + k + 20; if (!bins.has(h)) bins.set(h, []); bins.get(h).push(c); } }
    const hair = (x, y, z) => {
      let best = 9; const list = bins.get(bin(x, y, z)); if (!list) return best;
      for (let i = 0; i < list.length; i++) {
        const c = list[i], dx = x - c.p[0], dy = y - c.p[1], dz = z - c.p[2], q = dx * dx + dy * dy + dz * dz; if (q > c.q) continue;
        const u0 = dx * c.A[0] + dy * c.A[1] + dz * c.A[2], v0 = (dx * c.B[0] + dy * c.B[1] + dz * c.B[2]) * c.spin, u = u0 + c.R * (0.07 * Math.sin(v0 * 7.5 / c.R * 0.5 + c.ph) + 0.03 * Math.sin(u0 * 19 + c.ph * 3)), v = v0 + c.R * (0.07 * Math.sin(u0 * 6.5 / c.R * 0.5 + c.ph * 1.7) + 0.03 * Math.sin(v0 * 17 + c.ph)), w = dx * c.N[0] + dy * c.N[1] + dz * c.N[2] - c.lift, r = Math.sqrt(u * u + v * v), t = Math.atan2(v, u) / 6.28319 + 0.5, k = clamp(Math.round(r / c.w - t), 0, Math.max(0, Math.floor(c.R / c.w - t))), e = r - c.w * (k + t), h = 0.26 * (1 - r / c.R), tube = Math.sqrt(e * e + (w - h) * (w - h)) - c.w * 0.385, body = ell(u, v, w, 0, 0, -0.16, c.R * 0.98, c.R * 0.98, 0.26);
        best = smin(best, smin(tube, body, 0.03), 0.03);
      }
      return best;
    };
    // the rest is locks: thick cords that wind down from the crown, crossing over one another, each made of a few strands
    const COLS = 37, TUFT = [0, 0, 0], locks = []; for (let i = 0; i < COLS; i++) locks.push([rng.range(-1.1, 1.1), rng.range(0.80, 1.25), rng.range(0.74, 1.0), rng.f(), rng.range(0.56, 0.74)]);
    const tuft = (x, y, z) => {
      const A = (Math.atan2(x, z + 0.7) / 6.28319 + 0.5) * COLS, F = Math.atan2(Math.sqrt(x * x + (z + 0.7) * (z + 0.7)), y - 0.55), c0 = Math.round(A); let best = 0; TUFT[0] = TUFT[1] = TUFT[2] = 0;
      for (let c = c0 - 2; c <= c0 + 2; c++) {
        const q = locks[((c % COLS) + COLS) % COLS], w = F * 13.5 + q[0] + 0.9 * Math.sin(c * 0.8), u = (A - c - q[1] * (0.76 * Math.sin(w) + 0.14 * Math.sin(w * 2.1 + q[3] * 6))) / q[4]; if (u <= -1 || u >= 1) continue;
        const g = F * 1.7 + q[3], h = Math.pow(1 - u * u, 0.72) * q[2] * (0.60 + 0.40 * Math.sin(Math.PI * (g - Math.floor(g)))) * (1 - 0.25 * Math.pow(Math.sin(u * 4.7), 2)); if (h > best) { best = h; TUFT[1] = u; TUFT[2] = F * 2.5; }
      }
      TUFT[0] = best; return best;
    };
    // Where on which curl: turns around it, metres along it
    const strand = (x, y, z) => {
      const list = bins.get(bin(x, y, z)) || []; let best = 0.10, out = null;   // only the curls: down the back every lock with veins of its own looked like striped cloth
      for (const c of list) {
        const dx = x - c.p[0], dy = y - c.p[1], dz = z - c.p[2], q = dx * dx + dy * dy + dz * dz; if (q > c.q) continue; const u0 = dx * c.A[0] + dy * c.A[1] + dz * c.A[2], v0 = (dx * c.B[0] + dy * c.B[1] + dz * c.B[2]) * c.spin, u = u0 + c.R * (0.07 * Math.sin(v0 * 7.5 / c.R * 0.5 + c.ph) + 0.03 * Math.sin(u0 * 19 + c.ph * 3)), v = v0 + c.R * (0.07 * Math.sin(u0 * 6.5 / c.R * 0.5 + c.ph * 1.7) + 0.03 * Math.sin(v0 * 17 + c.ph)), w = dx * c.N[0] + dy * c.N[1] + dz * c.N[2] - c.lift;
        const r = Math.sqrt(u * u + v * v), t = Math.atan2(v, u) / 6.28319 + 0.5, k = clamp(Math.round(r / c.w - t), 0, Math.max(0, Math.floor(c.R / c.w - t))), e = r - c.w * (k + t), h = 0.26 * (1 - r / c.R), d = Math.abs(Math.sqrt(e * e + (w - h) * (w - h)) - c.w * 0.385); if (d < best) { best = d; out = [Math.atan2(w - h, e) / 6.28319, (k + t) * 6.28319 * r * 0.6]; }
      }
      return out;
    };
    const f = (x, y, z) => {
      const X = Math.abs(x), S = skull(x, y, z), a = Math.atan2(X, z + 0.7); if (S > 0.75 && (y > 0.6 || (a > 1.2 && y > -1.8))) return S - 0.5; if (S < -0.95) return S + 0.3;
      let d = y < 2.4 && z > -1.8 ? smin(S, ell(X, y, z, 0, -0.75, 0.28, 1.70, 2.95, 1.72), 0.5) : S;                // face down to the chin
      if (z > 0.2 && y < 0.7 && y > -1.6) d = smin(d, ell(X, y, z, 1.12, -0.42, 1.18, 0.62, 0.52, 0.62), 0.45);       // cheekbones
      if (z > 0.4 && y > 0.1 && y < 2.4) d = smin(d, smin(rod(X, y, z, 0.20, 0.98, 1.88, 0.90, 1.22, 1.84, 0.21, 0.25), rod(X, y, z, 0.90, 1.22, 1.84, 1.62, 0.86, 1.16, 0.25, 0.19), 0.15), 0.44);
      if (z > 0.5 && y > -0.5 && y < 1.6) {
        d = smax(d, -ell(X, y, z, 0.90, 0.55, 2.02, 0.76, 0.43, 0.74), 0.16); d = smax(d, -ell(X, y, z, 0.46, 0.42, 1.92, 0.22, 0.30, 0.40), 0.18);                                         // sockets, eyeballs, heavy lids half closed
        const ex = X - 0.90, ey = y - 0.40, ez = z - 1.08, ball = Math.sqrt(ex * ex + ey * ey * 1.10 + ez * ez), q = ex / 0.68, lid = smax(ball - 0.728, 0.125 - 0.33 * q * q - 0.05 * q - ey, 0.09), low = smax(ball - 0.668, ey + 0.25 - 0.27 * q * q, 0.06);
        d = smin(d, ball - 0.615, 0.05); d = smin(d, lid, 0.07); d = smin(d, low, 0.07);
      }
      if (z > 1.1 && y < 1.6 && y > -1.7 && X < 0.9) { const ux = -1.95, uz = 0.52, L = ux * ux + uz * uz, t = clamp(((y - 1.02) * ux + (z - 1.90) * uz) / L, 0, 1), dy = y - 1.02 - ux * t, dz = z - 1.90 - uz * t, b = Math.sqrt(dy * dy + dz * dz); d = smin(d, Math.cbrt(X * X * X + b * b * b) - lerp(0.25, 0.35, t), 0.32); }   // straight nose with a flat ridge
      if (y < 0.1 && z > 0.4) {
        d = smin(d, ell(X, y, z, 0, -0.95, 2.36, 0.40, 0.33, 0.40), 0.14); d = smin(d, ell(X, y, z, 0.38, -1.00, 2.08, 0.24, 0.23, 0.34), 0.14); d = smax(d, -ell(X, y, z, 0.20, -1.24, 2.34, 0.13, 0.12, 0.2), 0.06);
        d = smin(d, ell(X, y, z, 0, -1.72, 1.94, 0.60, 0.15, 0.32), 0.1); d = smin(d, ell(X, y, z, 0, -2.04, 1.86, 0.48, 0.17, 0.34), 0.1); d = smax(d, -(Math.abs(y + 1.88 - 0.05 * Math.cos(X * 5)) + Math.max(0, X - 0.62) * 2 + Math.max(0, 1.9 - z) - 0.035), 0.06);
        d = smin(d, ell(X, y, z, 0, -2.85, 1.40, 0.62, 0.52, 0.56), 0.3);
      }
      if (y < -1.2) d = smin(d, rod(x, y, z, 0, -2.2, -0.7, 0, -7, -1.1, 1.42, 1.55), 0.4);
      const b = y - (2.06 - 1.32 * (1 - Math.cos(a))); if (b < -0.2 && a < 0.8) return d;
      const e = S - 0.10, g = (b - 0.02) * 0.9; d = smin(d, smax(S - 0.105, Math.abs(b - 0.32) - 0.32, 0.05), 0.02); d = Math.min(d, Math.sqrt(e * e + g * g) - 0.062);   // the headband and its hem
      if (b < 0.3 && a < 0.8) return d;
      const H = S < 0.85 ? tuft(x, y, z) * lerp(1, 0.30, smooth(1.5, 1.0, b) * smooth(1.25, 0.85, a)) * lerp(1, 0.30, smooth(1.75, 2.05, a)) : 0.5; d = smin(d, smax((S - 0.13 - 0.17 * smooth(0.5, 1.1, b) * smooth(1.5, 0.7, a) - (0.36 + 0.10 * smooth(1.5, 0.7, a)) * H) * 0.52, Math.min(0.66 - 0.13 * H - b, Math.max((1.06 - 0.10 * H - a) * 1.7, -2.1 - y)), 0.13), 0.04); return smin(d, hair(x, y, z), 0.05);
    };
    const rest = wrap(f, [-3.05, -3.5, -4.42], [3.05, 3.95, 3.05], 0.066, 0.40), fine = wrap(f, [-2.05, -0.75, 0.30], [2.05, 3.30, 3.05], 0.048, 0.30), inside = i => Math.abs(rest.p[i * 3]) < 1.96 && rest.p[i * 3 + 1] > -0.66 && rest.p[i * 3 + 1] < 3.21 && rest.p[i * 3 + 2] > 0.39, keep = [], K = rest.p.length / 3; for (let i = 0; i < rest.i.length; i += 3) if (!(inside(rest.i[i]) && inside(rest.i[i + 1]) && inside(rest.i[i + 2]))) keep.push(rest.i[i], rest.i[i + 1], rest.i[i + 2]); for (const i of fine.i) keep.push(i + K);
    const both = new Float32Array(rest.n.length + fine.n.length); both.set(rest.n); both.set(fine.n, rest.n.length); const m = { p: Array.from(rest.p).concat(Array.from(fine.p)), n: both, i: keep }, o = openness(m, f, [0.07, 0.2, 0.5]), J = o.length, uv = new Float32Array(J * 2), c = new Float32Array(J * 3), sh = new Float32Array(J);
    for (let j = 0, i = 0; j < J; j++, i += 3) {
      const x = m.p[i], y = m.p[i + 1], z = m.p[i + 2]; uv[j * 2] = (x + z * 0.7) * 2.3; uv[j * 2 + 1] = (y + z * 0.3) * 2.3; const lock = Math.max(smooth(0.5, 0.75, band(x, y, z)), smooth(0.98, 1.1, Math.atan2(Math.abs(x), z + 0.7))) > 0.4 && strand(x, y, z); if (lock) { uv[j * 2] = 100 + lock[0]; uv[j * 2 + 1] = lock[1]; }
      const S = skull(x, y, z), b = band(x, y, z), a = Math.atan2(Math.abs(x), z + 0.7), hairy = Math.max(smooth(0.5, 0.75, b), smooth(0.98, 1.1, a)), n1 = noise(x * 2.1 + 9, y * 2.1 + z * 1.4, 5), n2 = noise(x * 7 + z * 5, y * 8, 6), n3 = noise(x * 19 + z * 11, y * 17 - z * 7, 7), n4 = noise(a * 9 + 3, b * 13 + a * 2, 8);
      const ex = Math.abs(x) - 0.90, ey = y - 0.40, ez = z - 1.08, eye = z > 1.2 && y < 0.8 && y > -0.1 && Math.abs(Math.sqrt(ex * ex + ey * ey * 1.10 + ez * ez) - 0.615) < 0.028 ? 1 : 0, fold = 1 - o[j], onband = smooth(-0.1, 0.05, b) * (1 - smooth(0.62, 0.8, b)) * (1 - hairy);
      let roof = 1; if (z > 0.6 && y < 1.7) for (const h of [0.16, 0.36, 0.62]) roof = Math.min(roof, clamp(f(x + m.n[i] * 0.06, y + h, z + m.n[i + 2] * 0.06 + h * 0.10) / (h * 0.75) + 0.15, 0, 1)); roof = lerp(1, roof, smooth(0.6, 1.3, z) * smooth(-1.2, -0.3, y)); const under = (1 - roof) * smooth(1.68, 1.2, y);
      const dirt = clamp(smooth(0.25, 0.72, fold + (n1 - 0.5) * 0.28) * (0.45 + 0.40 * hairy) + hairy * (0.09 + 0.14 * smooth(0.4, 0.8, n1)) + smooth(1.75, 2.05, a) * (0.62 * smooth(0.30, 0.62, fold) + 0.16 * smooth(0.45, 0.75, n2)) + smooth(0.62, 0.15, o[j]) * smooth(1.5, 0.9, y) * 0.75 + eye * 0.55 + under * (0.24 + 0.40 * n1) + smooth(0.70, 0.86, n3) * 0.22 + smooth(0.62, 0.30, Math.abs(x)) * smooth(0.16, 0.30, Math.abs(x)) * smooth(0.95, 0.35, y) * (z > 1 ? 1 : 0) * (0.25 + 0.6 * n2) + onband * smooth(0.46, 0.72, n1 * 0.55 + n4 * 0.55) * (0.22 + 0.62 * Math.max(smooth(0.22, 0.02, b), smooth(0.38, 0.62, b))) + smooth(0.74, 0.90, n4) * smooth(0.50, 0.75, n1) * 0.30, 0, 1), wet = smooth(0.5, 0.0, y) * 0.22;
      // groove: dark lines between the strands of a lock
      const groove = hairy > 0.4 && !lock && a < 1.75 && tuft(x, y, z) > 0.02 ? smooth(0.35, 1, Math.pow(Math.sin(TUFT[1] * 4.7), 2)) : 0, tone = (0.94 + (n2 - 0.5) * 0.10) * (1 - 0.20 * hairy) * (1 - 0.42 * groove); for (let k = 0; k < 3; k++) c[i + k] = lerp([0.98, 0.95, 0.89][k] * tone, [0.150, 0.108, 0.072][k], clamp(dirt + wet + groove * 0.12, 0, 0.93)); sh[j] = (1 - 0.30 * groove) * lerp(0.16, 1, smooth(0.08, 0.86, o[j])) * lerp(1, lerp(0.42, 1, roof), smooth(1.68, 1.2, y)) * (1 - 0.35 * eye);
    }
    // The marble follows every curl. Where a triangle reaches from one curl to the next, or once round a strand, its picture would be
    // squeezed into a zigzag: such a triangle gets corners of its own, with the plain picture that lies on the face
    const P = m.p, N = Array.from(m.n), UV = Array.from(uv), Cc = Array.from(c), Sh = Array.from(sh), I = m.i;
    for (let k = 0; k < I.length; k += 3) {
      const [a, b, d] = [I[k], I[k + 1], I[k + 2]], wide = e => Math.max(uv[a * 2 + e], uv[b * 2 + e], uv[d * 2 + e]) - Math.min(uv[a * 2 + e], uv[b * 2 + e], uv[d * 2 + e]); if (Math.max(uv[a * 2], uv[b * 2], uv[d * 2]) < 50 || (wide(0) < 0.22 && wide(1) < 0.30)) continue;
      for (let e = 0; e < 3; e++) { const j = I[k + e], x = P[j * 3], y = P[j * 3 + 1], z = P[j * 3 + 2]; I[k + e] = Sh.length; P.push(x, y, z); N.push(m.n[j * 3], m.n[j * 3 + 1], m.n[j * 3 + 2]); UV.push((x + z * 0.7) * 2.3, (y + z * 0.3) * 2.3); Cc.push(c[j * 3], c[j * 3 + 1], c[j * 3 + 2]); Sh.push(sh[j]); }
    }
    return { p: P, n: N, uv: UV, c: Cc, sh: Sh, i: I };
  }

  // ---- the face in the pillar ------------------------------------------------------------------
  // y = 0 is a quarter of a metre below the floor line, the wall is z = 0 and the tiles follow the surface
  function face() {
    const G = (u, y, cu, cy, ru, ry) => Math.exp(-((u - cu) * (u - cu) / (ru * ru) + (y - cy) * (y - cy) / (ry * ry)));
    const dome = q => { const e = clamp(1 - q, 0, 1); return e * e * (3 - 2 * e); };
    const H = (u0, Y) => {
      const u = Math.abs(u0), y = Y - 0.15, q = Math.pow(u / 1.06, 2.6) + Math.pow(Math.abs(y - 1.36) / (y < 1.36 ? 1.72 : 1.36), 2.3), on = smooth(1, 0.72, q); let h = 0.25 * dome(q * 0.96) + 0.07 * dome(q * 1.6);   // it hardly leaves the wall: one sees it by the lines of the tiles, and the chin goes on under water
      h += on * (0.036 * G(u, y, 0.40, 2.06, 0.36, 0.11) - 0.088 * G(u, y, 0.45, 1.83, 0.27, 0.16) - 0.045 * G(u, y, 0.2, 1.86, 0.09, 0.15) + 0.072 * dome((u - 0.45) * (u - 0.45) / 0.075 + (y - 1.80) * (y - 1.80) / 0.021) + 0.055 * G(u, y, 0.62, 1.38, 0.24, 0.24) - 0.035 * G(u, y, 0.60, 0.82, 0.18, 0.26));
      h -= on * 0.012 * Math.exp(-Math.pow((y - (1.735 + 0.30 * (u - 0.45) * (u - 0.45))) / 0.028, 2)) * smooth(0.27, 0.18, Math.abs(u - 0.45));                       // the closed eyes
      const t = clamp((2.0 - y) / 0.92, 0, 1), w = lerp(0.10, 0.165, t), down = smooth(1.0, 1.12, y), up = smooth(2.15, 1.88, y); h += up * down * lerp(0.06, 0.25, Math.pow(t, 1.3)) * Math.exp(-Math.pow(u / w, 2.4)); h += 0.095 * down * G(u, y, 0.165, 1.125, 0.075, 0.075) - 0.06 * G(u, y, 0.09, 1.045, 0.045, 0.03);
      h -= 0.022 * G(u, y, 0, 0.90, 0.04, 0.09); const lip = smooth(0.40, 0.12, u);
      h += lip * (0.060 * Math.exp(-Math.pow((y - 0.745 - 0.02 * Math.cos(u * 12)) / 0.066, 2)) + 0.074 * Math.exp(-Math.pow((y - 0.590) / 0.076, 2))) - 0.040 * smooth(0.38, 0.28, u) * Math.exp(-Math.pow((y - 0.668 + 0.04 * u) / 0.017, 2)); h -= 0.034 * G(u, y, 0, 0.45, 0.24, 0.06); h += on * 0.060 * G(u, y, 0, 0.28, 0.22, 0.14);
      return Math.max(0, h) * smooth(0, 0.05, 1.05 - u);
    };
    const nu = 72, nv = 112, W = 1.05, top = 3.45, p = [], n = [], uv = [], c = [], sh = [], ix = [], e = 0.006;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = -W + 2 * W * i / nu, y = top * j / nv, h = H(u, y), a = (H(u + e, y) - H(u - e, y)) / (2 * e), b = (H(u, y + e) - H(u, y - e)) / (2 * e), k = 0.62, l = Math.hypot(a * k, b * k, 1); p.push(u, y, h); n.push(-a * k / l, -b * k / l, 1 / l); uv.push(u, y - 0.25); c.push(1, 1, 1);
      let s = 0; for (const [du, dv] of [[0.08, 0], [-0.08, 0], [0, 0.08], [0, -0.08], [0.16, 0], [-0.16, 0], [0, 0.16], [0, -0.05]]) s += clamp((H(u + du, y + dv) - h) / Math.hypot(du, dv) * 0.8, 0, 1); sh.push(clamp(1 - s / 8 * 0.80, 0.45, 1));
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = i + j * (nu + 1), b = a + 1, d = a + nu + 1, q = d + 1; ix.push(a, b, q, a, q, d); }
    return { p, n, uv, c, sh, i: ix };
  }

  // ---- the bear --------------------------------------------------------------------------------
  function bear() {
    // As in the film (video2 045s): the head pale and pinkish, darker towards the jaw, body and arms a deep reddish brown, the feet tan again, belly and muzzle smooth
    const HEAD = [0.66, 0.46, 0.335], JAW = [0.42, 0.235, 0.145], BODY = [0.315, 0.170, 0.105], FOOT = [0.50, 0.315, 0.185], PALE = [0.80, 0.665, 0.545], OCHRE = [0.60, 0.30, 0.045], WHITE = [0.95, 0.92, 0.86], BLACK = [0.012, 0.010, 0.010], YOLK = [0.86, 0.66, 0.10];
    const fur = (x, y, z) => { const X = Math.abs(x); let d = smin(ell(X, y, z, 0, 0.44, -0.02, 0.335, 0.42, 0.29), ell(X, y, z, 0, 0.99, 0.03, 0.335, 0.29, 0.285), 0.06); d = smin(d, ell(X, y, z, 0.275, 1.235, 0.0, 0.118, 0.118, 0.062), 0.03); d = smin(d, rod(X, y, z, 0.29, 0.70, 0.02, 0.45, 0.36, 0.17, 0.10, 0.108), 0.04); d = smin(d, rod(X, y, z, 0.18, 0.15, 0.06, 0.30, 0.135, 0.47, 0.145, 0.118), 0.05); return smin(d, ell(X, y, z, 0.315, 0.15, 0.555, 0.128, 0.15, 0.075), 0.03); };
    const f = (x, y, z) => Math.max(fur(x, y, z), -y), m = wrap(f, [-0.65, -0.05, -0.42], [0.65, 1.42, 0.75], 0.032, 0.03), o = openness(m, f, [0.03, 0.09, 0.2]), p = m.p, n = Array.from(m.n), ix = m.i, uv = [], c = [], sh = [];
    for (let j = 0, i = 0; j < o.length; j++, i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2], v = 0.88 + 0.24 * noise(x * 55 + z * 31, y * 60 - z * 23, 3), up = smooth(0.70, 0.78, y - Math.max(0, Math.abs(x) - 0.24) * 1.2), jaw = smooth(1.02, 0.80, y + z * 0.12), foot = smooth(0.30, 0.52, z) * smooth(0.36, 0.26, y); uv.push(0, 0); for (let k = 0; k < 3; k++) c.push(lerp(lerp(BODY[k], FOOT[k], foot), lerp(HEAD[k], JAW[k], jaw), up) * v); sh.push(lerp(0.35, 1, smooth(0.1, 0.8, o[j]))); }
    // The plush lies flat on the skin wherever that faces: each triangle takes its picture from the side it is most turned to. Laid on from one side only it was drawn out into streaks along the legs
    { const K = 1.7, own = new Map(), J = o.length; for (let t = 0; t < ix.length; t += 3) { const a = [0, 1, 2].map(k => Math.abs(n[ix[t] * 3 + k] + n[ix[t + 1] * 3 + k] + n[ix[t + 2] * 3 + k])), d = a[0] > a[1] && a[0] > a[2] ? 0 : a[1] > a[2] ? 1 : 2; for (let e = 0; e < 3; e++) { const j = ix[t + e], key = j * 3 + d; if (!own.has(key)) { const q = sh.length; own.set(key, q); const x = p[j * 3], y = p[j * 3 + 1], z = p[j * 3 + 2]; p.push(x, y, z); n.push(n[j * 3], n[j * 3 + 1], n[j * 3 + 2]); c.push(c[j * 3], c[j * 3 + 1], c[j * 3 + 2]); sh.push(sh[j]); uv.push((d === 0 ? z : x) * K, (d === 1 ? z : y) * K); } ix[t + e] = own.get(key); } } }
    const lump = (cx, cy, cz, rx, ry, rz, col, seg, fold) => { const rows = seg >> 1, at = p.length / 3; for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) { const t = j / rows * Math.PI, g = i / seg * 6.28319, a = Math.sin(t) * Math.cos(g), b = Math.cos(t), d = Math.sin(t) * Math.sin(g), l = Math.hypot(a / rx, b / ry, d / rz); p.push(cx + a * rx, cy + b * ry, cz + d * rz); n.push(a / rx / l, b / ry / l, d / rz / l); uv.push((cx + a * rx + d * rz * 0.7) * 1.7, (cy + b * ry) * 1.7); c.push(...col); sh.push(fold ? fold(a * rx, cy + b * ry) : 1); } for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = at + i + j * (seg + 1), b = a + 1, d = a + seg + 1, e = d + 1; ix.push(a, b, e, a, e, d); } };
    // The belly is three cushions, one pressed upon the other, for it has been sitting so long; the light does not reach far in between them
    const dent = (...h) => (x, y) => h.reduce((v, q) => v * (1 - 0.50 * Math.exp(-(y - q) * (y - q) / 0.00045)), 1); lump(0, 0.430, 0.106, 0.250, 0.338, 0.212, PALE, 44, dent(0.578, 0.420)); lump(0, 0.665, 0.100, 0.200, 0.128, 0.196, PALE, 40, dent(0.578)); lump(0, 0.497, 0.104, 0.247, 0.112, 0.228, PALE, 44, dent(0.578, 0.420)); lump(0, 0.285, 0.104, 0.250, 0.196, 0.238, PALE, 44, dent(0.420));
    lump(0, 0.905, 0.262, 0.163, 0.122, 0.118, WHITE, 30); lump(0, 0.962, 0.372, 0.050, 0.036, 0.028, BLACK, 16); lump(0, 0.902, 0.380, 0.0050, 0.036, 0.0065, BLACK, 10); for (const k of [-1, 1]) lump(k * 0.024, 0.869, 0.3670, 0.036, 0.0062, 0.0125, BLACK, 16);   // nose and mouth
    for (const k of [-1, 1]) { lump(k * 0.272, 1.228, 0.040, 0.078, 0.078, 0.038, OCHRE, 18); lump(k * 0.128, 1.035, 0.292, 0.031, 0.033, 0.022, BLACK, 14); lump(k * 0.318, 0.152, 0.600, 0.088, 0.104, 0.042, YOLK, 18); }
    return { p, n, uv, c, sh, i: ix };
  }

  const MAKE = { head, face, bear }, done = {};
  BR.sculpt = name => done[name] || (done[name] = MAKE[name]());
}, true);
