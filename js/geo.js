/* Collects hand-emitted polygons into flat arrays that can be sent from a worker straight to the graphics card. */
'use strict';
BR.module(function (BR) {
  const { T } = BR, W1 = [1, 1, 1], TAU = 6.283185307;

  class Geo {
    constructor(cap) {
      const n = this.cap = cap || 2048; this.p = new Float32Array(n * 3); this.n = new Int8Array(n * 4); this.t = new Float32Array(n * 2); this.a = new Uint8Array(n * 4); this.s = new Float32Array(n * 2); this.c = new Uint8Array(n * 4);
      this.ix = new Uint32Array(n * 2); this.ni = 0; this.sx = new Uint32Array(n); this.ns = 0; this.v = 0; this.fine = false; this.span = [0, 3]; this.tall = 0; this.zone = 0; this.shade = 1; this.within = 0; this.mat(T.PAINT, W1);
    }
    // layer: see BR.T. glow: radiance 0..8. mode: 0 steady, 1 follows the chunk's flicker, 2 cut open by the skylight,
    // 3 a lit pane that keeps its colour. tall: 1 for surfaces of a hall that goes on above this storey (their light blends
    // into the next storey's), 2 for things that hang below floor level without being under water. fine: small detail that
    // is left out of reflections and of distant chunks. zone: the kind of place. shade: baked darkening. within: the mode of everything that asks for none
    mat(layer, tint, glow, mode) { this.layer = layer; this.tint = tint || W1; this.glow = glow || 0; this.mode = mode || this.within; return this; }
    grow() {
      const n = this.cap *= 2; for (const [k, Type, m] of [['p', Float32Array, 3], ['n', Int8Array, 4], ['t', Float32Array, 2], ['a', Uint8Array, 4], ['s', Float32Array, 2], ['c', Uint8Array, 4]]) { const o = new Type(n * m); o.set(this[k]); this[k] = o; }
    }
    vert(x, y, z, nx, ny, nz, u, v, sh) {
      const i = this.v; if (i >= this.cap) this.grow(); const a = i * 3, b = i * 4, d = i * 2, q = this.tint, l = (sh === undefined ? 1 : sh) * this.shade;
      this.p[a] = x; this.p[a + 1] = y; this.p[a + 2] = z; this.n[b] = Math.round(nx * 127); this.n[b + 1] = Math.round(ny * 127); this.n[b + 2] = Math.round(nz * 127); this.t[d] = u; this.t[d + 1] = v;
      this.a[b] = this.layer; this.a[b + 1] = Math.min(255, this.glow * 32); this.a[b + 2] = this.mode + this.tall * 16; this.a[b + 3] = this.zone; this.s[d] = this.span[0]; this.s[d + 1] = this.span[1];
      this.c[b] = Math.min(255, q[0] * 200); this.c[b + 1] = Math.min(255, q[1] * 200); this.c[b + 2] = Math.min(255, q[2] * 200); this.c[b + 3] = Math.max(0, Math.min(255, l * 255)); return this.v++;
    }
    tri(a, b, c) {
      if (this.fine) { if (this.ns + 3 > this.sx.length) { const o = new Uint32Array(this.sx.length * 2); o.set(this.sx); this.sx = o; } this.sx[this.ns++] = a; this.sx[this.ns++] = b; this.sx[this.ns++] = c; }
      else { if (this.ni + 3 > this.ix.length) { const o = new Uint32Array(this.ix.length * 2); o.set(this.ix); this.ix = o; } this.ix[this.ni++] = a; this.ix[this.ni++] = b; this.ix[this.ni++] = c; }
    }
    // Four corners in order around the face; winding is fixed up from the normal. n: one normal or one per corner; sh: shade per corner
    quad(a, b, c, d, n, uv, sh) {
      const m = n.length === 3 ? [n, n, n, n] : n, P = [a, b, c, d], v = this.v;
      for (let i = 0; i < 4; i++) this.vert(P[i][0], P[i][1], P[i][2], m[i][0], m[i][1], m[i][2], uv[i][0], uv[i][1], sh ? sh[i] : 1);
      const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], wx = d[0] - b[0], wy = d[1] - b[1], wz = d[2] - b[2];
      const s = (uy * wz - uz * wy) * (m[0][0] + m[2][0]) + (uz * wx - ux * wz) * (m[0][1] + m[2][1]) + (ux * wy - uy * wx) * (m[0][2] + m[2][2]);
      if (s >= 0) { this.tri(v, v + 1, v + 2); this.tri(v, v + 2, v + 3); } else { this.tri(v, v + 2, v + 1); this.tri(v, v + 3, v + 2); }
    }
    // Horizontal rectangle; world-space texture coordinates
    flat(x0, z0, x1, z1, y, up) {
      if (x1 - x0 < 1e-4 || z1 - z0 < 1e-4) return;
      this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, up, 0], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
    }
    // Vertical rectangle/trapezoid on a wall plane. axis 0: plane x=at, runs along z. axis 1: plane z=at, runs along x
    wall(axis, at, sg, y0, y1, a0, a1, b0, b1) {
      const P = axis ? (s, y) => [s, y, at] : (s, y) => [at, y, s], n = axis ? [0, 0, sg] : [sg, 0, 0], c0 = b0 === undefined ? a0 : b0, c1 = b1 === undefined ? a1 : b1;
      this.quad(P(a0, y0), P(a1, y0), P(c1, y1), P(c0, y1), n, [[a0, y0], [a1, y0], [c1, y1], [c0, y1]]);
    }
    // Free parallelogram with an explicit texture rectangle
    card(o, u, v, n, r) {
      const q = r || [0, 0, 1, 1];
      this.quad(o, [o[0] + u[0], o[1] + u[1], o[2] + u[2]], [o[0] + u[0] + v[0], o[1] + u[1] + v[1], o[2] + u[2] + v[2]], [o[0] + v[0], o[1] + v[1], o[2] + v[2]], n,
        [[q[0], q[1]], [q[2], q[1]], [q[2], q[3]], [q[0], q[3]]]);
    }
    // Box on the ground at (x, y, z), optionally turned about its own middle. skip: string of faces to leave out (b bottom, t top)
    box(x, y, z, sx, sy, sz, r, skip) {
      const c = Math.cos(r || 0), s = Math.sin(r || 0), hx = sx / 2, hz = sz / 2, no = skip || '';
      const P = (a, b, d) => [x + a * c + d * s, y + b, z - a * s + d * c], D = (a, d) => [a * c + d * s, 0, -a * s + d * c];
      const f = (a, b, d, e, n, u, v) => this.quad(a, b, d, e, n, [[0, 0], [u, 0], [u, v], [0, v]]);
      f(P(-hx, 0, hz), P(hx, 0, hz), P(hx, sy, hz), P(-hx, sy, hz), D(0, 1), sx, sy);
      f(P(hx, 0, -hz), P(-hx, 0, -hz), P(-hx, sy, -hz), P(hx, sy, -hz), D(0, -1), sx, sy);
      f(P(hx, 0, hz), P(hx, 0, -hz), P(hx, sy, -hz), P(hx, sy, hz), D(1, 0), sz, sy);
      f(P(-hx, 0, -hz), P(-hx, 0, hz), P(-hx, sy, hz), P(-hx, sy, -hz), D(-1, 0), sz, sy);
      if (!no.includes('t')) f(P(-hx, sy, hz), P(hx, sy, hz), P(hx, sy, -hz), P(-hx, sy, -hz), [0, 1, 0], sx, sz);
      if (!no.includes('b')) f(P(-hx, 0, -hz), P(hx, 0, -hz), P(hx, 0, hz), P(-hx, 0, hz), [0, -1, 0], sx, sz);
    }
    // Box between two corners, with world-space texture coordinates
    block(x0, y0, z0, x1, y1, z1, skip) {
      const no = skip || ''; if (!no.includes('w')) this.wall(0, x0, -1, y0, y1, z0, z1); if (!no.includes('e')) this.wall(0, x1, 1, y0, y1, z0, z1); if (!no.includes('n')) this.wall(1, z0, -1, y0, y1, x0, x1); if (!no.includes('s')) this.wall(1, z1, 1, y0, y1, x0, x1);
      if (!no.includes('t')) this.flat(x0, z0, x1, z1, y1, 1); if (!no.includes('b')) this.flat(x0, z0, x1, z1, y0, -1);
    }
    // Triangles between two rows of n + 1 points each, starting at vertices a and b; turned the way their normals point
    // hid(A, B, C): leaves out triangles nobody can see
    weave(a, b, n, hid) {
      const p = this.p, m = this.n; let s = 0;
      for (let i = 0; i < n && Math.abs(s) < 1e-9; i++) {
        const A = (a + i) * 3, B = (a + i + 1) * 3, C = (b + i + 1) * 3, D = (b + i) * 3, q = (a + i) * 4, r = (b + i + 1) * 4, ux = p[C] - p[A], uy = p[C + 1] - p[A + 1], uz = p[C + 2] - p[A + 2], wx = p[D] - p[B], wy = p[D + 1] - p[B + 1], wz = p[D + 2] - p[B + 2];
        s = (uy * wz - uz * wy) * (m[q] + m[r]) + (uz * wx - ux * wz) * (m[q + 1] + m[r + 1]) + (ux * wy - uy * wx) * (m[q + 2] + m[r + 2]);
      }
      for (let i = 0; i < n; i++) { const A = a + i, B = A + 1, D = b + i, C = D + 1; const one = !hid || !hid(A, B, C), two = !hid || !hid(A, C, D); if (s >= 0) { if (one) this.tri(A, B, C); if (two) this.tri(A, C, D); } else { if (one) this.tri(A, C, B); if (two) this.tri(A, D, C); } }
    }
    // Surface of revolution about a vertical axis: profile = [[radius, y], ...] (bottom to top = outward normals).
    // wrap: length of texture once around; a0, a1: part of the turn; smooth: average the normals of neighbouring bands
    lathe(x, z, prof, seg, o) {
      const { wrap, a0 = 0, a1 = TAU, smooth = false, along = false } = o || {}, K = prof.length, cs = []; let len = 0;
      for (let i = 0; i <= seg; i++) { const a = a0 + (a1 - a0) * i / seg; cs.push([Math.cos(a), Math.sin(a)]); }
      const band = k => { const [r0, y0] = prof[k], [r1, y1] = prof[k + 1], l = Math.hypot(r1 - r0, y1 - y0) || 1; return [(y1 - y0) / l, (r0 - r1) / l, l]; };
      const row = (r, y, n, w, v) => { const at = this.v; for (let i = 0; i <= seg; i++) this.vert(x + cs[i][0] * r, y, z + cs[i][1] * r, cs[i][0] * n[0], n[1], cs[i][1] * n[0], i / seg * w, v); return at; };
      let big = 0; for (const p of prof) big = Math.max(big, p[0]); const W = wrap || big * (a1 - a0); let last = -1;
      for (let k = 0; k < K; k++) {
        const [r, y] = prof[k], v = along ? len : y;
        if (smooth) { const a = band(Math.max(0, k - 1)), b = band(Math.min(K - 2, k)), u = a[0] + b[0], q = a[1] + b[1], l = Math.hypot(u, q) || 1, at = row(r, y, [u / l, q / l], W, v); if (last >= 0) this.weave(last, at, seg); last = at; if (k + 1 < K) len += b[2]; }
        else if (k + 1 < K) { const b = band(k), a = row(r, y, b, W, v); len += b[2]; this.weave(a, row(prof[k + 1][0], prof[k + 1][1], b, W, along ? len : prof[k + 1][1]), seg); }
      }
    }
    // Tube swept along a polyline. arc/start let it be a half-pipe; inward flips the normals; rad may be a function of 0..1
    tube(path, rad, seg, o) {
      const { arc = TAU, start = 0, inward = false, from = 0, to = path.length - 1 } = o || {}, R = typeof rad === 'function' ? rad : () => rad, g = inward ? -1 : 1; let len = 0, last = -1, ox = 0, oy = 0, oz = 0;
      for (let i = 0; i < path.length; i++) {
        const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], p = path[i], rr = R(i / (path.length - 1));
        let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
        let sx = -tz, sy = 0, sz = tx; if (i && arc === TAU) { const k = ox * tx + oy * ty + oz * tz; sx = ox - k * tx; sy = oy - k * ty; sz = oz - k * tz; } let sl = Math.hypot(sx, sy, sz); if (sl < 1e-3) { sx = 1; sy = sz = 0; sl = 1; } sx /= sl; sy /= sl; sz /= sl; ox = sx; oy = sy; oz = sz;
        const ux = sy * tz - sz * ty, uy = sz * tx - sx * tz, uz = sx * ty - sy * tx, f = arc !== TAU && uy < 0 ? -1 : 1, at = this.v;
        if (i) len += Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1], p[2] - path[i - 1][2]); if (i < from || i > to) continue;      // from, to: only that part of it, its ends as they are in the whole
        for (let k = 0; k <= seg; k++) { const q = start + arc * k / seg, c = Math.cos(q), s = Math.sin(q) * f, nx = sx * c + ux * s, ny = sy * c + uy * s, nz = sz * c + uz * s; this.vert(p[0] + nx * rr, p[1] + ny * rr, p[2] + nz * rr, nx * g, ny * g, nz * g, len, k / seg * arc * rr); }
        if (last >= 0) this.weave(last, at, seg); last = at;
      }
    }
    sphere(x, y, z, r, seg, sy) {
      const rows = seg >> 1, e = sy || 1; let last = -1;
      for (let j = 0; j <= rows; j++) { const t = j / rows * Math.PI, at = this.v; for (let i = 0; i <= seg; i++) { const f = i / seg * TAU, a = Math.sin(t) * Math.cos(f), b = Math.cos(t), c = Math.sin(t) * Math.sin(f); this.vert(x + a * r, y + b * r * e, z + c * r, a, b, c, i / seg * 0.1, j / rows * 0.1); } if (last >= 0) this.weave(last, at, seg); last = at; }
    }
    // Turned about the line through c along d (a unit vector). prof: [how far along, radius], outwards on the right hand
    spin(c, d, prof, seg) {
      const a = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [d[2], 0, -d[0]], l = Math.hypot(...a), u = a.map(v => v / l), w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
      for (let k = 0; k + 1 < prof.length; k++) { const [s0, r0] = prof[k], [s1, r1] = prof[k + 1], L = Math.hypot(s1 - s0, r1 - r0) || 1, na = -(r1 - r0) / L, nr = (s1 - s0) / L, row = (s, r) => { const at = this.v; for (let i = 0; i <= seg; i++) { const q = i / seg * TAU, e = Math.cos(q), f = Math.sin(q), o = [0, 1, 2].map(j => u[j] * e + w[j] * f); this.vert(c[0] + d[0] * s + o[0] * r, c[1] + d[1] * s + o[1] * r, c[2] + d[2] * s + o[2] * r, d[0] * na + o[0] * nr, d[1] * na + o[1] * nr, d[2] * na + o[2] * nr, i / seg, s); } return at; }, A = row(s0, r0), B = row(s1, r1); for (let i = 0; i < seg; i++) { this.tri(A + i, B + i + 1, B + i); this.tri(A + i, A + i + 1, B + i + 1); } }
    }
    // Flat ring around c, facing n
    ring(c, n, r0, r1, seg) {
      const a = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [n[2], 0, -n[0]], l = Math.hypot(...a), u = a.map(v => v / l), w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], P = (q, r) => { const e = Math.cos(q) * r, f = Math.sin(q) * r; return [c[0] + u[0] * e + w[0] * f, c[1] + u[1] * e + w[1] * f, c[2] + u[2] * e + w[2] * f]; };
      for (let i = 0; i < seg; i++) { const p = i / seg * TAU, q = (i + 1) / seg * TAU; this.quad(P(p, r0), P(p, r1), P(q, r1), P(q, r0), n, [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]]); }
    }
    // Round disc facing (nx, ny, nz)
    disc(c, n, r, seg) {
      const a = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [n[2], 0, -n[0]], l = Math.hypot(...a), u = a.map(v => v / l), w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
      const pt = q => { const e = Math.cos(q) * r, f = Math.sin(q) * r; return [[c[0] + u[0] * e + w[0] * f, c[1] + u[1] * e + w[1] * f, c[2] + u[2] * e + w[2] * f], [0.5 + Math.cos(q) * 0.5, 0.5 + Math.sin(q) * 0.5]]; };
      for (let i = 0; i < seg; i += 2) { const a = pt(i / seg * TAU), b = pt((i + 1) / seg * TAU), d = pt((i + 2) / seg * TAU); this.quad(c, a[0], b[0], d[0], n, [[0.5, 0.5], a[1], b[1], d[1]]); }
    }
    // A finished mesh { p, n, uv, c, i } placed at (x, y, z), turned by r and scaled by k
    put(m, x, y, z, r, k, sh) {
      const c = Math.cos(r || 0) * (k || 1), s = Math.sin(r || 0) * (k || 1), e = k || 1, v = this.v, keep = this.tint; const cc = Math.cos(r || 0), ss = Math.sin(r || 0);
      for (let i = 0, j = 0; i < m.p.length; i += 3, j++) {
        const a = m.p[i], b = m.p[i + 1], d = m.p[i + 2], q = m.n[i], w = m.n[i + 1], t = m.n[i + 2]; if (m.c) this.tint = [m.c[i] * keep[0], m.c[i + 1] * keep[1], m.c[i + 2] * keep[2]];
        this.vert(x + a * c + d * s, y + b * e, z - a * s + d * c, q * cc + t * ss, w, -q * ss + t * cc, m.uv ? m.uv[j * 2] : a * e, m.uv ? m.uv[j * 2 + 1] : b * e, m.sh ? m.sh[j] : 1);
      }
      this.tint = keep; for (let i = 0; i < m.i.length; i += 3) this.tri(v + m.i[i], v + m.i[i + 1], v + m.i[i + 2]);
    }
    done() {
      const ix = new Uint32Array(this.ni + this.ns), v = this.v; ix.set(this.ix.subarray(0, this.ni)); ix.set(this.sx.subarray(0, this.ns), this.ni);
      let r = 0, x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; for (let i = 0; i < v * 3; i += 3) { const a = this.p[i], b = this.p[i + 1], c = this.p[i + 2]; if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < y0) y0 = b; if (b > y1) y1 = b; if (c < z0) z0 = c; if (c > z1) z1 = c; }
      r = v ? Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 : 0;
      return { p: this.p.slice(0, v * 3), n: this.n.slice(0, v * 4), t: this.t.slice(0, v * 2), a: this.a.slice(0, v * 4), s: this.s.slice(0, v * 2), c: this.c.slice(0, v * 4), i: ix, main: this.ni, ball: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, r] };
    }
  }
  BR.Geo = Geo;
}, true);
