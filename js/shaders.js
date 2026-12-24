/* GLSL. One surface shader draws the whole building, a second one lays drawings and shadows over it, a third draws all
   water. Then come the bloom and the camera's lens. Per-place numbers travel in a small texture made from BR.PLACES. */
'use strict';
BR.module(function (BR) {
  const f = (v, n) => v.toFixed(n === undefined ? 4 : n), vec = a => `vec${a.length}(${a.map(v => f(v)).join(', ')})`, { Z, T, ATLAS, N, RISE, CELL, SUBM } = BR, CELLS = ATLAS * N, BEDS = ATLAS * N * BR.SUB;

  const COMMON = /* glsl */`
    precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray;
    uniform sampler2D tLM0, tLM1, tNoise, tWater, tFlick, tCell, tBed, tZone, tSky, tFault;
    uniform vec3 uCam, uFog, uFar, uSun; uniform float uTime, uPower, uEdge, uMirY, uCamW, uFault, uKeep; uniform mat3 uSat; uniform float uFar_, uTurf;
    const float RISE = ${f(RISE)};
    float lum(vec3 c) { return dot(c, vec3(.3, .6, .1)); }
    float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    vec3 h3(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }

    // ---- what the generator knows, by position. s: storey; each has its own tile in these textures
    vec2 tile(float s) { return vec2(mod(s, 4.), floor(s * .25)); }
    // must match NODE in lightbake.js: light samples sit closer together near the edges of a cell
    float warp(float f) {
      float d = min(f, 1. - f) * 3.6;
      float t = min(d / .2, 1.) + clamp((d - .2) / .5, 0., 1.) + clamp((d - .7) / .7, 0., 1.) + clamp((d - 1.4) / .8, 0., .5);
      return f < .5 ? t : 7. - t;
    }
    vec2 lmUV(vec2 w, float s) { vec2 q = w / ${f(CELL)}, c = floor(q), f = q - c; return ((mod(c, ${f(CELLS, 1)}) + tile(s) * ${f(CELLS, 1)}) * 8. + .5 + vec2(warp(f.x), warp(f.y))) / vec2(${f(CELLS * 32, 1)}, ${f(CELLS * 16, 1)}); }
    float flicker(vec2 w, float s) { return texelFetch(tFlick, ivec2(mod(floor(w / ${f(CELL * N)}), ${f(ATLAS, 1)}) + tile(s) * ${f(ATLAS, 1)}), 0).r; }
    vec4 cellAt(vec2 w, float s) { return texelFetch(tCell, ivec2(mod(floor(w / ${f(CELL)}), ${f(CELLS, 1)}) + tile(s) * ${f(CELLS, 1)}), 0) * 255.; }
    vec4 bedAt(vec2 w, float s) { return texelFetch(tBed, ivec2(mod(floor(w / ${f(SUBM)}), ${f(BEDS, 1)}) + tile(s) * ${f(BEDS, 1)}), 0); }
    vec4 place(float z, int row) { return texelFetch(tZone, ivec2(int(z + .5), row), 0); }
    // Distance to the rim of the skylight, negative under the open sky
    float gapAt(vec2 w, float s) {
      vec2 q = w / ${f(SUBM)} - .5, c = floor(q), f = q - c, o = tile(s) * ${f(BEDS, 1)};
      float a = texelFetch(tBed, ivec2(mod(c, ${f(BEDS, 1)}) + o), 0).b, b = texelFetch(tBed, ivec2(mod(c + vec2(1., 0.), ${f(BEDS, 1)}) + o), 0).b, d = texelFetch(tBed, ivec2(mod(c + vec2(0., 1.), ${f(BEDS, 1)}) + o), 0).b, e = texelFetch(tBed, ivec2(mod(c + 1., ${f(BEDS, 1)}) + o), 0).b;
      return mix(mix(a, b, f.x), mix(d, e, f.x), f.y);
    }
    // The same, along a smooth curve through sixteen samples: for the edge you look at
    float gapFine(vec2 w, float s) {
      vec2 q = w / ${f(SUBM)} - .5, c = floor(q), f = q - c, o = tile(s) * ${f(BEDS, 1)}; vec4 cx = vec4(-.5 * f.x + f.x * f.x - .5 * f.x * f.x * f.x, 1. - 2.5 * f.x * f.x + 1.5 * f.x * f.x * f.x, .5 * f.x + 2. * f.x * f.x - 1.5 * f.x * f.x * f.x, -.5 * f.x * f.x + .5 * f.x * f.x * f.x), cy = vec4(-.5 * f.y + f.y * f.y - .5 * f.y * f.y * f.y, 1. - 2.5 * f.y * f.y + 1.5 * f.y * f.y * f.y, .5 * f.y + 2. * f.y * f.y - 1.5 * f.y * f.y * f.y, -.5 * f.y * f.y + .5 * f.y * f.y * f.y); float r = 0.;
      for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) r += texelFetch(tBed, ivec2(mod(c + vec2(float(i) - 1., float(j) - 1.), ${f(BEDS, 1)}) + o), 0).b * cx[i] * cy[j]; return r;
    }
    vec3 lightAt(vec2 w, float s, float natural) { vec4 l = textureLod(tLM0, lmUV(w, s), 0.); return (l.rgb + l.a * flicker(w, s) * vec3(1., .92, .74)) * mix(uPower, 1., natural); }

    // ---- water, wherever it is needed
    float web(vec2 p) {
      float a = texture(tNoise, p * .19 + uTime * vec2(.013, .009)).g, b = texture(tNoise, p * .23 - uTime * vec2(.011, .012) + .37).g;
      float c = min(a, b); return c * c * 3.4;
    }
    vec2 chop(vec2 p) { return texture(tWater, p * .14 + uTime * vec2(.011, .007)).xy + texture(tWater, p * .33 - uTime * vec2(.014, .019)).xy - 1.; }
    // Wind-drawn ripples: long along one slanting direction, short and steep across it
    vec2 streak(vec2 p) { const mat2 M = mat2(.82, -.57, .57, .82); vec2 q = M * p, a = texture(tWater, q * vec2(.09, .40) + uTime * vec2(.010, .034)).xy - .5, b = texture(tWater, q * vec2(.21, .90) - uTime * vec2(.012, .047) + .4).xy - .5; return (vec2(a.x * .22, a.y) + vec2(b.x * .22, b.y) * .75) * M; }
    // The swell, the same sum as BR.swell: slope in x and z, height in y
    vec3 swell(vec2 p) { vec3 o = vec3(0.); float a; ${BR.WAVES.map(w => `a = dot(p, vec2(${f(w[0])}, ${f(w[1])})) + uTime * ${f(w[2])} + ${f(w[3])}; o += vec3(cos(a) * ${f(w[0] * w[4])}, sin(a) * ${f(w[4])}, cos(a) * ${f(w[1] * w[4])});`).join(' ')} return o; }
    // Light on its way through l metres of water that is itself lit by E
    vec3 through(vec3 col, float l, vec3 E, vec4 ab, vec4 sc) { vec3 t = exp(-l * ab.rgb); return col * t + sc.rgb * E * (1. - exp(-l * .85)); }

    // ---- air
    // At the edge of what has been built, everything is haze
    vec3 air(vec3 col, vec4 fz, float d, float e) {
      float f = 1. - exp(-pow(d * fz.a, 1.35)), k = smoothstep(uEdge * .55, uEdge * .96, d); vec3 here = fz.rgb * min(e * .85, 5.);
      return mix(mix(col, mix(here, uFog, .45 * (1. - k)), f), uFar, k);
    }
    // The painted sky alone, as sharp or as blurred as asked; w: how much of it is cloud
    vec4 dome(vec3 d, float lod) { vec4 t = textureLod(tSky, vec2(atan(d.z, d.x) / 6.2831853 + uTime * .00010, sqrt(clamp(d.y, 0., 1.))), lod); return vec4(t.rgb * t.rgb * 3.4, t.a); }
    // Open sky by direction, with the hills a long way off; when the power fails, what is behind it shows
    vec3 sky(vec3 d) {
      vec4 t = dome(d, 0.); vec3 c = t.rgb; float az = atan(d.z, d.x) / 6.2831853;
      if (dot(d, vec3(-.5212, .4711, -.7116)) > .994) {     // and, if you look long enough, Saturn by day, as pale as a morning moon
        vec2 p = mat2(.94, .34, -.34, .94) * vec2(dot(d, vec3(-.8067, 0., .5909)), dot(d, vec3(.2784, .8821, .3800))) / .030; float globe = smoothstep(1.06, .94, length(p * vec2(1., 1.1))), q = length(p * vec2(1., 2.9)), ring = smoothstep(1.22, 1.32, q) * smoothstep(2.32, 2.20, q) * (1. - .8 * smoothstep(1.90, 1.95, q) * smoothstep(2.06, 2.01, q)); if (p.y > 0.) ring *= 1. - globe;
        c = mix(c, vec3(2.18, 2.31, 2.52), max(globe * (.46 + .10 * sin(p.y * 14.)), ring * .40) * (1. - .94 * t.a));
      }
      if (uFault > .01 && d.y > .02) { float f = textureLod(tFault, vec2(az * 4., 1. - (asin(d.y) - .06) / 1.15), 0.).r; c = mix(c, vec3(2.2), f * uFault * step(asin(d.y), 1.21)); }
      float hill = .008 + .030 * textureLod(tNoise, vec2(az * 2., .31), 0.).r + .010 * textureLod(tNoise, vec2(az * 11., .77), 0.).b;
      return mix(mix(vec3(.31, .47, .10), vec3(.52, .70, .42), smoothstep(-.02, hill, d.y)) * (.84 + .34 * textureLod(tNoise, vec2(az * 40., d.y * 60.), 0.).b) * mix(.07, 1., uPower), c, smoothstep(hill - .0012, hill + .0012, d.y));
    }
    // Height of the ceiling over a point on storey s, looking up through open halls
    float roofAt(vec2 w, float s) { for (int i = 0; i < 5; i++) { float b = cellAt(w, s).b; if (b > 0.) return s * RISE + b * .025; s += 1.; if (s > 7.) break; } return s * RISE; }
    // What a shiny thing at P sees in direction R: the ceiling H up, with a lamp in the middle of each lit cell
    // Where there is no lamp it finds the walls, as brightly lit as the place the ray gets to
    vec3 overhead(vec3 P, vec3 R, float H, float s, float rough, vec3 E, vec4 lamp, vec4 wall) {
      vec3 dim = (min(lightAt(P.xz + R.xz * min(6., 1.5 / max(abs(R.y), .16)), s, lamp.a), E * 1.6 + .02) * .8 + E * .2) * wall.rgb * mix(.62, .34, smoothstep(.05, .7, abs(R.y))); if (R.y < .03) return dim;
      float t = (H - P.y) / R.y; if (t < 0. || t > 40.) return dim; vec2 q = P.xz + R.xz * t; float sh = floor((H - .3) / RISE); vec4 c = cellAt(q, sh); if (c.r < 1.) return dim;
      float half_ = c.g * .01, soft = .05 + t * rough * .7; vec2 d = abs(fract(q / ${f(CELL)}) - .5) * ${f(CELL)}; float e = mod(c.a, 200.) > 99. ? length(d) - half_ : max(d.x, d.y) - half_;
      float m = smoothstep(soft, -soft, e) * min(1., half_ / soft), fl = c.a > 199. ? flicker(q, sh) : 1.; m *= smoothstep(wall.w * 1.4, wall.w * .7, t * length(R.xz)) * smoothstep(.03, .45, lum(E) / max(uPower, .1)); return dim + lamp.rgb * (c.r * .01 * m * fl * uPower * exp(-t * .03));   // wall.w: beyond that a wall would be in the way
    }
  `;

  // Per layer: repeats per metre, then for tilings: roughness, roundness of the edges, unevenness, difference in tone
  const REP = Array.from({ length: 32 }, (_, i) => (BR.REP && BR.REP[i]) || 1), MAT = { [T.TILE]: [0.20, 0.30, 0.034, 0.07], [T.POOL]: [0.25, 0.25, 0.012, 0.06], [T.BIG]: [0.06, 0.85, 0.030, 0.04], [T.DECK]: [0.055, 0.30, 0.012, 0.05], [T.MOSAIC]: [0.30, 0.45, 0.070, 0.30], [T.BATH]: [0.20, 0.35, 0.016, 0.07], [T.CHECK]: [0.22, 0.25, 0.010, 0.06], [T.BLOCK]: [0.80, 0.30, 0.0, 0.16] }, GROUT = { [T.TILE]: 0.075, [T.POOL]: 0.11, [T.BIG]: 0.34, [T.DECK]: 0.16, [T.MOSAIC]: 0.42, [T.BATH]: 0.26, [T.CHECK]: 0.34, [T.BLOCK]: 0.42 };
  const surfVS = /* glsl */`
    in vec4 aux; in vec2 span; in vec4 tint; uniform highp sampler2D tZone;
    out vec3 vP, vN; out vec2 vUV, vSpan; out vec4 vTint; flat out float vSight; flat out vec4 vAux, vFog, vAbs, vSca, vLamp, vEtc, vTile, vMat, vWal; flat out vec2 vS;
    const float REP[32] = float[32](${REP.map(v => f(v)).join(', ')});
    const vec4 TIL[8] = vec4[8](${BR.TILINGS.map(vec).join(', ')});
    const vec4 MAT[8] = vec4[8](${Array.from({ length: 8 }, (_, i) => vec(MAT[16 + i])).join(', ')});
    const float GROUT[8] = float[8](${Array.from({ length: 8 }, (_, i) => f(GROUT[16 + i])).join(', ')});
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = mat3(modelMatrix) * normal; vUV = uv; vAux = aux; float s = floor(modelMatrix[3].y / ${f(RISE)} + .5); vSpan = span + s * ${f(RISE)}; vTint = vec4(tint.rgb * 1.275, tint.a);
      int z = int(aux.w + .5), l = int(aux.x + .5); vFog = texelFetch(tZone, ivec2(z, 0), 0); vAbs = texelFetch(tZone, ivec2(z, 1), 0); vSca = texelFetch(tZone, ivec2(z, 2), 0); vLamp = texelFetch(tZone, ivec2(z, 3), 0); vEtc = texelFetch(tZone, ivec2(z, 4), 0); vWal = texelFetch(tZone, ivec2(z, 6), 0); vSight = texelFetch(tZone, ivec2(z, 7), 0).z;
      vTile = l > 15 && l < 24 ? TIL[l - 16] : vec4(1.); vMat = l > 15 && l < 24 ? MAT[l - 16] : vec4(0.); vS = vec2(s, l > 15 && l < 24 ? GROUT[l - 16] : REP[l]);
      gl_Position = projectionMatrix * viewMatrix * w;
    }`;

  const SPACE = /* glsl */`
    // Saturn, straight ahead in its own frame (x to the right, y up, z towards it). Lengths are in radii of the planet
    float ringlets(float r, float w) {                     // how much of the light the rings stop, r from the middle; w: width of a pixel there
      float e = max(w, .004), c = smoothstep(1.23, 1.33, r) * (1. - smoothstep(1.52 - e, 1.52 + e, r)) * .24, b = smoothstep(1.52 - e, 1.52 + e, r) * (1. - smoothstep(1.947 - e, 1.947 + e, r)), a = smoothstep(2.024 - e, 2.024 + e, r) * (1. - smoothstep(2.266 - e, 2.266 + e, r)) * .74, cas = smoothstep(1.95, 1.96, r) * (1. - smoothstep(2.01, 2.02, r)) * .10;
      float n = texture(tNoise, vec2(r * 1.7, .37)).b, m = texture(tNoise, vec2(r * .55, .81)).r; a *= 1. - .8 * smoothstep(.012 + e, .004, abs(r - 2.214)); return clamp(c * (.6 + .9 * n) + b * (.72 + .30 * n + .22 * (m - .5)) + a * (.82 + .32 * n) + cas, 0., 1.);
    }
    vec3 space(vec3 dir) {
      vec3 v = dir * uSat, C = vec3(0., .02, 4.75 * pow(max(1., uFar_ / 4.), .72)), n = normalize(vec3(-.215, .885, -.385)), L = normalize(vec3(-.66, .40, -.63)), col = vec3(0.); const float Q = 1. / .902 - 1.;
      // stars, few and far away
      vec2 q = v.xy / max(v.z, .05) * 78., i = floor(q); vec3 h = h3(i + 311.); float st = step(.962, h.x) * smoothstep(.16 + .10 * h.y, .0, length(fract(q) - .25 - .5 * h.yz)); col += mix(vec3(1., .86, .68), vec3(.72, .84, 1.), h.z) * st * (.12 + 1.5 * h.y * h.y * h.y);
      vec3 mn = normalize(vec3(.50, .215, 1.)), tt = normalize(vec3(-.63, -.185, 1.)); col += vec3(.80, .78, .72) * smoothstep(.0042, .0034, distance(v, mn)) * smoothstep(-.4, .9, dot(normalize(v - mn), L)); col += vec3(.85, .62, .32) * smoothstep(.0072, .0060, distance(v, tt)) * smoothstep(-.5, .9, dot(normalize(v - tt), L));
      // the rings
      float tr = dot(C, n) / dot(v, n), al = 0., r = 0.; vec3 X = v * tr - C; if (tr > 0.) { r = length(X); al = ringlets(r, min(fwidth(r) * .7, .03)); } vec3 rc = mix(vec3(.46, .36, .23), vec3(.86, .73, .50), smoothstep(1.25, 1.75, r)) * mix(1., .78, smoothstep(1.95, 2.03, r)) * (.80 + .35 * texture(tNoise, vec2(r * 1.1, .13)).r);
      vec3 mL = L + n * dot(L, n) * Q, mX = X + n * dot(X, n) * Q; float bq = dot(mX, mL) / dot(mL, mL), gap = length(mX - mL * bq); if (bq < 0.) rc *= mix(.015, 1., smoothstep(.985, 1.02, gap)); rc *= .92;   // the planet's shadow lies across them
      // the planet, a little flat at the poles
      vec3 mv = v + n * dot(v, n) * Q, mC = C + n * dot(C, n) * Q; float vv = dot(mv, mv), b = dot(mv, mC) / vv, k = sqrt(max(dot(mC - mv * b, mC - mv * b), 0.)), edge = smoothstep(1.0 + .0035, 1.0 - .0035, k); vec3 pc = vec3(0.); float tp = 1e9;
      if (edge > 0.) {
        tp = b - sqrt(max(1. - min(k, 1.) * min(k, 1.), 0.) / vv); vec3 p = v * tp - C, m = p + n * dot(p, n) * Q, N = normalize(m + n * dot(m, n) * Q); float s = clamp(dot(m, n), -1., 1.); vec3 e1 = normalize(cross(n, vec3(0., 0., 1.))), e2 = cross(n, e1); float lon = atan(dot(p, e2), dot(p, e1));
        s += (texture(tNoise, vec2(lon * .9, s * 2.2)).b - .5) * .010; float n1 = texture(tNoise, vec2(.17 + lon * .012, s * .36)).r, n2 = texture(tNoise, vec2(.53 + lon * .02, s * .95)).b, n3 = texture(tNoise, vec2(.79, s * 2.6)).b;
        pc = mix(vec3(.56, .36, .15), vec3(.95, .76, .44), clamp((n1 - .5) * 1.7 + (n2 - .5) * 1.5 + (n3 - .5) * .55 + .56, 0., 1.)); pc = mix(pc, vec3(.98, .83, .55), smoothstep(.20, .02, abs(s - .02)) * .5); pc = mix(pc, vec3(.44, .40, .27), smoothstep(.62, .98, abs(s)) * .8);
        float nd = dot(N, L); pc *= pow(max(nd, 0.), .75) * smoothstep(-.02, .12, nd); pc *= .55 + .45 * pow(max(dot(N, -normalize(v)), 0.), .55);
        float tl = -dot(p, n) / dot(L, n); if (tl > 0.) pc *= 1. - .82 * ringlets(length(p + L * tl), .012);   // and theirs across it
      }
      col = mix(col, pc, edge); if (al > 0.) { float over = tr < tp ? 1. : 1. - edge; col = mix(col, rc, al * over); } return col * vec3(1.10, .97, .70);
    }
  `;
  const surfFS = COMMON + SPACE + /* glsl */`
    uniform sampler2DArray tAlb, tNrm; uniform sampler2D tRefl; uniform mat4 uReflM; uniform float uReflOn; uniform int uPass;
    in vec3 vP, vN; in vec2 vUV, vSpan; in vec4 vTint; flat in float vSight; flat in vec4 vAux, vFog, vAbs, vSca, vLamp, vEtc, vTile, vMat, vWal; flat in vec2 vS;
    layout(location = 0) out vec4 outC;

    void main() {
      vec3 P = vP, N = normalize(vN), V = P - uCam; float dist = length(V); V /= dist; if (!gl_FrontFacing) N = -N;
      int layer = int(vAux.x + .5), code = int(vAux.z + .5), mode = code & 15, tall = code >> 4, zone = int(vAux.w + .5); float glow = vAux.y / 32., s = vS.x, base = s * RISE, W = base + vEtc.w;
      if (uPass == 1 && P.y < uMirY - .012) discard;
      if (mode == 2) { float g = gapAt(P.xz, s); if (g < -.45 || (g < .45 && gapFine(P.xz, s) < -.025)) discard; }
      bool sunk = tall != 2 && P.y < W - .001, wall = abs(N.y) < .7, deep = uCamW > uCam.y;   // deep: the camera is under water
      vec2 at = P.xz + N.xz * .22; float natural = vLamp.w;

      float shade = vTint.a; vec3 hue = vTint.rgb; vec2 uv = vUV;
      if (uPass == 1 && (zone == ${Z.SEA} || zone == ${Z.FLOOD}) && N.y < -.9) { outC = vec4(0.); return; }
      if (layer == ${T.SPACE}) { outC = vec4(space(V) * uKeep, 1.); return; }
      if (layer == ${T.SKY}) {
        if (glow > 0. || V.y > -.004) { vec3 c = sky(V); if (glow > 0.) c = c * 1.15 * glow + .05; outC = vec4(c, 1.); return; }
        P = uCam + V * ((base - uCam.y) / V.y); dist = distance(P, uCam); N = vec3(0., 1., 0.); wall = false; layer = ${T.TURF}; at = uv = P.xz; hue = vec3(1.); shade = 1.; sunk = false;
      }

      // ---- the material
      vec3 alb; vec2 nm = vec2(0.), gz = vec2(0.); float rough, joint = 0., near = 1., rep = vS.y;
      if (layer < 16) {
        if (layer == ${T.TURF}) rep = ${(1/1.5).toFixed(4)}; uv *= rep; if (layer == ${T.PAINT} && glow > 0.) uv = P.xz;
        vec4 n = texture(tNrm, vec3(uv, float(layer))); alb = texture(tAlb, vec3(uv, float(layer))).rgb; nm = n.xy * 2. - 1.; rough = n.z; if (mode == 4) { alb = vec3(.86); nm = vec2(0.); }
        if (layer == ${T.TURF}) { vec3 b = texture(tAlb, vec3(uv * .37 + .3, float(layer))).rgb; alb = mix(alb, b, .4) * (.72 + .62 * texture(tNoise, P.xz * .021).r) * (.86 + .3 * texture(tNoise, P.xz * .13).b); alb *= vec3(1.12, 1.04, 1.05); float bare = smoothstep(uTurf * .55, uTurf * .95, dist); alb = mix(alb * mix(.80, 1., bare), vec3(.088, .136, .027) * (.80 + .42 * texture(tNoise, P.xz * .021).r), max(bare, smoothstep(2.5, 7., dist) * .75) * .70 + .28); }
        if (layer == ${T.MARBLE} && vUV.x > 50.) {
          float turns = vUV.x - 100., ok = 1. - smoothstep(2.6, 4.6, fwidth(vUV.x) / max(length(fwidth(P)), 1e-4)); vec4 m = texture(tNrm, vec3(P.xy * .5 + P.z * .3, float(layer))); alb = texture(tAlb, vec3(P.xy * .5 + P.z * .3, float(layer))).rgb; rough = m.z;
          float ph = (turns + (texture(tNoise, vec2(vUV.y * .22, turns * .31)).r - .5) * .34) * 6.2832 * 7.5, ridge = .5 + .5 * cos(ph), fine = 1. - smoothstep(.25, 1.2, fwidth(ph)); nm = vec2(sin(ph) * 1.1 * ok * fine, 0.); alb *= mix(vec3(1.), mix(vec3(.56, .48, .40), vec3(1.05), smoothstep(.0, .70, ridge)), ok * mix(.45, 1., fine));
        }
      } else {
        vec2 q = uv / vTile.xy, w = max(fwidth(q), 1e-5); q.x += vTile.w * mod(floor(q.y), 2.);
        vec2 id = floor(q), c = q - id - .5, k = vTile.z * 2. / vTile.xy, g = q + .5 * k, a = g + .5 * w, b = g - .5 * w, cov = clamp((floor(a) * k + min(fract(a), k) - floor(b) * k - min(fract(b), k)) / w, 0., 1.);
        joint = 1. - (1. - cov.x) * (1. - cov.y); near = 1. - smoothstep(.12, .7, max(w.x, w.y)); vec3 r = h3(id + float(layer) * 17.3);
        alb = vec3(1. + (r.x - .5) * vMat.w * near); rough = vMat.x; vec2 e = 2. * c; nm = e * e * e * vMat.y + (r.yz - .5) * vMat.z * 2.;
        if (layer == ${T.BIG}) { vec2 z = uv * 2.6 + r.xy * 9.; gz = (texture(tWater, z * .31).xy + texture(tWater, z.yx * .77 + r.z).xy - 1.) * .55; }
        else if (layer == ${T.DECK}) { vec2 z = uv * 1.5 + r.xy * 9.; gz = (texture(tWater, z * .31).xy - .5) * .30; }
        else if (layer == ${T.CHECK}) { float l = texture(tNoise, id * .0372).b * .95 + texture(tNoise, id * .0117 + .37).r * .35 + h1(id * 1.7 + 3.1) * .30; alb *= mix(mix(vec3(.022, .062, .285), vec3(.24, .50, .76), step(.755, l)), vec3(.115, .245, .47), 1. - near); }
        else if (layer == ${T.MOSAIC}) alb = mix(vec3(1.), alb * mix(vec3(.90, .98, 1.04), vec3(1.08, 1.02, .96), r.y), near);
        else if (layer == ${T.BLOCK}) { vec2 z = uv / 1.8 + r.xy * 5. * near; vec4 n = texture(tNrm, vec3(z, ${f(T.STONE, 1)})); alb *= texture(tAlb, vec3(z, ${f(T.STONE, 1)})).rgb; nm = nm * .6 + (n.xy * 2. - 1.) * .7; rough = .72; }
        alb *= mix(1., layer == ${T.DECK} && sunk ? mix(vS.y, 1., .55) : vS.y, joint); if (layer != ${T.BLOCK}) { gz += nm * .8 + (texture(tWater, uv * .9 + r.yz * 3.).xy - .5) * vMat.z * 3.; nm *= .45; } nm *= near * (1. - joint * .5); gz *= near; rough = mix(rough, .85, joint * near);
      }
      alb *= hue; if (zone == ${Z.VIOLET} && wall) alb *= mix(vec3(1.08, .86, 1.05), vec3(.80, 1.0, 1.08), step(0., N.x + N.z));

      // ---- lamps and lit panes
      if (glow > 0.) {
        float k = mode == 1 ? flicker(P.xz, s) : 1.; vec3 c = alb * glow * k * (mode == 3 ? 1. : max(uPower, .015));
        if (mode == 1) c += alb * .05; if (deep && sunk) c = through(c, dist, vec3(.6), vAbs, vSca);
        outC = vec4(air(c, vec4(vFog.rgb, vFog.a * .72), dist, 2.2), 1.); return;
      }

      // ---- the baked light here
      vec2 luv = lmUV(at, s); vec4 l0 = textureLod(tLM0, luv, 0.), l1 = textureLod(tLM1, luv, 0.);
      if (tall == 1 && P.y > base) { vec2 l2 = lmUV(at, s + 1.); float f = min((P.y - base) / RISE, 1.); l0 = mix(l0, textureLod(tLM0, l2, 0.), f); l1 = mix(l1, textureLod(tLM1, l2, 0.), f); }
      vec3 E = (l0.a > .004 ? l0.rgb + l0.a * flicker(P.xz, s) * vec3(1., .92, .74) : l0.rgb) * mix(uPower, 1., natural); float el = lum(E);

      // ---- relief, fading before it can shimmer
      vec3 Nb = N, Ng = N;
      if (uPass == 0 && dist < 34.) {
        vec3 d1 = dFdx(P), d2 = dFdy(P), a = cross(d2, N), b = cross(N, d1); vec2 uw = layer == ${T.TURF} ? P.xz : vUV, u1 = dFdx(uw), u2 = dFdy(uw); vec3 Tn = a * u1.x + b * u2.x, Bn = a * u1.y + b * u2.y;
        float m = inversesqrt(max(max(dot(Tn, Tn), dot(Bn, Bn)), 1e-20)); Nb = normalize(N + (Tn * nm.x + Bn * nm.y) * (m * .85 * exp(-dist * .045) * smoothstep(0., .25, abs(dot(V, N))))); Ng = normalize(Nb + (Tn * gz.x + Bn * gz.y) * (m * exp(-dist * .05) * smoothstep(0., .2, abs(dot(V, N)))));
      }

      // ---- age: damp in the paper, traffic on the carpet, a little unevenness everywhere
      vec2 bp = wall ? vec2(P.x + P.z, P.y * .7) : P.xz; float b1 = texture(tNoise, bp * .043).r;
      if (layer == ${T.CARPET}) alb *= .84 + .30 * b1 - .10 * smoothstep(.52, .70, b1 * .6 + texture(tNoise, bp * .21 + .3).r * .4);
      else if (layer == ${T.PAPER}) alb *= .93 + .13 * b1; else if (layer == ${T.PANEL}) alb *= .95 + .10 * b1; else if (layer != ${T.SIGNS}) alb *= .94 + .11 * b1;

      // ---- how the light falls
      vec3 light, Ld = vec3(l1.x, 0., l1.y); float hl = min(length(Ld), 1.); Ld.y = sqrt(max(.08, 1. - hl * hl)); Ld = normalize(Ld);
      float nl = dot(Nb, Ld), ht = max(vSpan.y - P.y, 0.), hb = max(P.y - vSpan.x, 0.), k, ao = 1.;
      if (zone == ${Z.MEADOW}) {
        float nd = max(dot(Nb, uSun), 0.); if (layer == ${T.TURF}) nd = nd * .75 + .18; light = vec3(4.1, 3.7, 2.85) * nd * shade + vec3(1.15, 1.42, 1.85) * (.62 + .38 * Nb.y) * (.4 + .6 * shade) + vec3(.42, .55, .15) * max(.4 - Nb.y, 0.);
        if (mode == 4) light = vec3(5.1, 4.7, 3.9) * clamp((dot(Nb, uSun) + .10) / 1.10, 0., 1.) + vec3(1.05, 1.22, 1.50) * (.58 + .42 * Nb.y) + vec3(.55, .78, .22) * (.5 - .5 * Nb.y); light *= mix(.035, 1., uPower); E = light; el = lum(E);
      } else {
        float side = 1. - smoothstep(.5, .92, abs(N.y)), kw = (.66 + .86 * nl) * mix(.50, 1., 1. - exp(-ht * 1.9)), kh = N.y > 0. ? .26 + .62 * max(nl, 0.) : (.10 + .62 * l1.a) * (1. + .5 * (dot(Nb, N) - 1.) * 4.) * vEtc.y;
        k = mix(kh, kw, side); ao = mix(1., (1. - .34 * exp(-hb * 5.)) * (1. - .16 * exp(-ht * 5.)), side);
        if (mode == 4) k *= .66 + .40 * N.y; k = max(k, .06); light = E * k * ao * shade;
      }

      // ---- daylight falling through the roof of the cavern
      float sun = 0.;
      if (zone == ${Z.CAVE} && ht > .15 && tall != 2) {
        float g = gapAt(P.xz + vec2(.261, .326) * ht, s), soft = .04 + ht * .045; float nd = max(dot(Nb, vec3(.2408, .9231, .3010)), 0.); sun = smoothstep(soft, -soft, g) * nd * (.35 + .65 * nd) * smoothstep(.15, .6, el);
        light += vec3(1., .985, .93) * sun * 5.2;
      }

      // ---- water light: bright threads on what is under water, and their reflection crawling over what is above
      float dep = W - P.y;
      if (sunk) {
        vec2 cp = wall ? vec2(P.x + P.z, P.y * 1.3) : P.xz; float c = web(cp + chop(cp * .5) * .5); light *= exp(-dep * (.4 + .35 * dep) * vAbs.w) * (1. + (c - .42) * vSca.w * exp(-dep * .22)); light *= mix(vec3(1.), exp(-dep * vAbs.rgb), .7);
      } else if (l1.b * vSca.w > .02 && dist < 45.) {
        float hgt = max(-dep, 0.); vec2 cp = wall ? vec2((P.x + P.z) * .8, P.y * .55) : P.xz * .7; float c = web(cp + chop(P.xz * .5) * .3); light += E * vec3(.8, 1., 1.03) * c * l1.b * vSca.w * (N.y > .5 ? .05 : .22) * exp(-hgt * .16);
      }
      vec3 col = alb * light;

      // ---- shine
      float shine = 1. - rough; shine *= shine; if (layer == ${T.PAINT}) { shine = min(shine * .45 * vWal.a, .75); rough = mix(rough, .10, clamp((vWal.a - 1.) * .33, 0., 1.)); }
      if (mode == 4) { shine = .80; rough = .12; } if (layer == ${T.PLUSH} && mode != 4) shine = 0.;
      if (uPass == 0 && !sunk && shine > .15) {
        float H = vSpan.y - base > 20. ? roofAt(P.xz, s) : vSpan.y;
        vec3 R = reflect(V, Ng); float nv = clamp(max(dot(-V, Ng), .02), 0., 1.), F = (layer == ${T.DECK} ? .20 : layer > 15 ? .115 : mode == 4 ? .085 : .04) + (mode == 4 ? .38 : .90) * pow(1. - nv, 5.); bool metal = layer == ${T.METAL};
        vec3 rc = zone == ${Z.MEADOW} ? mix(vec3(.30, .44, .09), dome(R, 4.5).rgb, smoothstep(-.10, .10, R.y)) * mix(.05, 1., uPower) : overhead(P + N * .05, R, H, s, rough, E, vLamp, vec4(vWal.rgb, vSight));
        if (N.y > .9 && uReflOn > .5 && P.y > uMirY && P.y < uMirY + .3) {               // floors beside the water mirror the room in the same image
          vec4 q = uReflM * vec4(P.x, uMirY, P.z, 1.); vec2 r = q.xy / q.w + (Ng.xz - N.xz) * vec2(.35, .5); rc = mix(rc, textureLod(tRefl, r, 1. + rough * 7.).rgb, .85);
        }
        if (metal) { rc = rc * 1.7 + E * .35 * smoothstep(-.2, .6, R.y); col = alb * rc * (.75 + .25 * F); }
        else {
          col = mix(col, rc, clamp(F * shine * 1.35, 0., 1.) * (1. - joint));
          if (zone != ${Z.MEADOW}) { vec3 Hh = normalize(Ld - V); col += E * (pow(max(dot(Ng, Hh), 0.), mix(18., 190., shine)) * shine * hl * (layer == ${T.PAINT} ? .55 + .16 * vWal.a : .55) * (1. - joint)); }   // the glint of the nearest light, from the direction the baked light comes from
        }
      }
      if (mode == 4 && zone == ${Z.MEADOW}) { float g = max(dot(reflect(V, Nb), uSun), 0.); col += (alb * .12 + (vec3(9., 8.5, 7.4) * pow(g, 300.) + vec3(1., .96, .86) * .34 * pow(g, 20.)) * step(0., dot(N, uSun))) * mix(.02, 1., uPower); }   // wet-looking paint: the sun itself, and its sheen
      if (deep && sunk) col = through(col, dist, E, vAbs, vSca);
      if (zone == ${Z.MEADOW}) { outC = vec4(mix(col, sky(normalize(vec3(V.x, .015, V.z))) * mix(.08, 1., uPower), 1. - exp(-pow(dist * .0085, 2.))), 1.); return; }
      outC = vec4(air(col, vFog, dist, el), 1.);
    }`;

  // Drawings, shadows and patches of sun: multiplied into the picture
  const markFS = COMMON + /* glsl */`
    uniform sampler2D tInk; uniform int uPass; in vec3 vP, vN; in vec2 vUV, vSpan; in vec4 vTint; flat in vec4 vAux, vFog, vAbs, vSca, vLamp, vEtc, vTile, vMat, vWal; flat in vec2 vS; layout(location = 0) out vec4 outC;
    void main() { if (uPass == 1 && vP.y < uMirY) discard; float d = distance(uCam, vP), a = texture(tInk, vUV).r * exp(-pow(d * vFog.a, 1.35)) * (1. - smoothstep(uEdge * .4, uEdge * .8, d)); outC = vec4(mix(vec3(1.), vTint.rgb * (1. + vAux.y / 32.), a), 1.); }`;

  // ---- water -----------------------------------------------------------------------------------
  // A round sheet that follows the camera, one for each water level in view; outside the pools it is cut away
  const waterVS = COMMON + /* glsl */`
    out vec3 vP; flat out vec2 vW;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.); float lev = modelMatrix[3].y, s = floor((lev + 2.) / RISE); vec4 b = bedAt(w.xz, s); vW = vec2(lev, s);
      w.y = lev + swell(w.xz).y * place(b.a, 4).x * (1. - smoothstep(40., 80., length(position.xz))); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
    }`;
  const waterFS = COMMON + /* glsl */`
    uniform sampler2D tRefl, tScene, tDepth; uniform mat4 uReflM, uVP, uInv; uniform float uReflOn; uniform vec4 uRip[10]; uniform vec2 uPx;
    in vec3 vP; flat in vec2 vW; layout(location = 0) out vec4 outC;
    vec3 world(vec2 u) { vec4 p = uInv * vec4(u * 2. - 1., texture(tDepth, u).r * 2. - 1., 1.); return p.xyz / p.w; }
    vec2 screen(vec3 p) { vec4 c = uVP * vec4(p, 1.); return c.xy / max(c.w, 1e-3) * .5 + .5; }
    // The endless ceiling with its lamps, as the ray R meets it: every edge as sharp as the pixel allows
    vec3 lampsOver(vec3 P, vec3 R, float top, float s, vec3 lamp, vec4 fz, float el) {
      float t = (top - P.y) / R.y; vec2 q = P.xz + R.xz * t, w = clamp(fwidth(q) * .36, .015, 4.); vec4 c = cellAt(q, floor((top - .3) / RISE)); float hf = max(c.g * .01, .1); vec2 d = abs(fract(q / ${f(CELL)}) - .5) * ${f(CELL)}, m = min(clamp((hf + w - d) / (2. * w), 0., 1.), vec2(1.)) * min(vec2(1.), hf / w);
      vec3 col = vec3(.31, .355, .385) * el + lamp * (c.r * .01 * m.x * m.y * uPower * (c.a > 199. ? flicker(q, floor((top - .3) / RISE)) : 1.)); return mix(col, fz.rgb * min(el * .85, 5.), 1. - exp(-pow(t * fz.a * 1.1, 1.35)));
    }
    void main() {
      float s = vW.y, base = s * RISE; vec4 bed = bedAt(vP.xz, s); if (bed.g < -50. || abs(bed.g + base - vW.x) > .03) discard;
      vec4 wl = place(bed.a, 6), wt = place(bed.a, 7), fz = place(bed.a, 0), ab = place(bed.a, 1), sc = place(bed.a, 2), lp = place(bed.a, 3), et = place(bed.a, 4);
      vec3 P = vP, V = P - uCam; float dist = length(V); V /= dist; bool above = uCam.y > P.y;

      // ---- the surface: swell, chop, and rings spreading from the player
      float far = 1. / (1. + dist * .06); vec2 g = swell(P.xz).xz * et.x + (chop(P.xz * vec2(.45, .30) + 9.) * .012 + chop(P.zx * .8 + 3.) * .010 + chop(P.xz * 2.3 + 1.) * .014 * far) * wt.y + (chop(P.xz * vec2(2.1, 2.5) + 2.) * mix(.016, .150, smoothstep(2., 13., dist)) + chop(P.xz * vec2(.9, 1.1) + 6.) * mix(.034, .060, smoothstep(2., 13., dist))) * max(wt.y - 1., 0.) * mix(1., far, .35) + chop(P.xz) * (.016 + et.x * 3.4) * far + chop(P.zx * 2.7 + 5.) * (.006 + et.x * 1.5) * far * far + chop(P.xz * 6.3 + 2.) * et.x * 1.7 * far * far * far + streak(P.xz) * et.x * 5.2 * far;
      bool sea = abs(bed.a - ${f(Z.SEA)}) < .5, flood = abs(bed.a - ${f(Z.FLOOD)}) < .5, own = sea || flood; if (sea) { float fe = mix(1., far, .55); g = swell(P.xz).xz * et.x + chop(P.xz * 1.3) * .95 * fe + chop(P.zx * 2.9 + 5.) * .21 * fe * fe + chop(P.xz * 6.3 + 2.) * .10 * far + streak(P.xz) * .16 * far; }
      if (flood) { float fe = mix(1., far, .6); g = swell(P.xz).xz * et.x + chop(P.xz * 1.1) * .42 * fe + chop(P.zx * 2.7 + 5.) * .27 * fe * fe + chop(P.xz * 6.3 + 2.) * .13 * far * fe + streak(P.xz * 1.5) * .85 * fe; }
      for (int i = 0; i < 10; i++) { vec4 r = uRip[i]; float age = uTime - r.z; if (r.w <= 0. || age > 4.) continue; vec2 d = P.xz - r.xy; float q = length(d) + 1e-3, e = q - age * 1.25; g += d / q * sin(e * 17.) * exp(-e * e * 9.) * exp(-age * 1.1) * r.w * .30; }
      vec3 N = normalize(vec3(-g.x, 1., -g.y)); vec3 E = lightAt(P.xz, s, lp.w); float el = lum(E); vec2 scr = gl_FragCoord.xy * uPx;

      if (!above) {                                         // from below: the room squeezed into a round window, and a silver ceiling around it
        vec3 T = refract(V, -N, 1.333); vec3 body = sc.rgb * E * 2.2 + vec3(.25, .5, .55) * E * web(P.xz * 1.2 + g) * .14 * exp(-ab.w * 2.); vec3 c = body;
        if (dot(T, T) > .5) { vec2 u = clamp(screen(P + T * 2.6), .002, .998); float F = pow(1. - clamp(dot(T, N), 0., 1.), 4.); c = mix(texture(tScene, u).rgb, body, clamp(F + .04, 0., 1.)); }
        outC = vec4(through(c, dist, E, ab, sc), 1.); return;
      }

      // ---- what lies beneath: bend the ray, see where it lands, try again from there
      float nv = max(dot(-V, N), .015), F = min(1., .02 + wt.x + .98 * pow(1. - nv, 5.)); vec3 T = refract(V, N, .75), S = world(scr); float d = clamp(P.y - S.y, .03, 4.), len = 0.; vec2 u = scr; float d0 = d;
      for (int i = 0; i < 4; i++) { len = d / max(-T.y, .2); u = screen(P + T * len); vec3 q = world(clamp(u, .001, .999)); float n = P.y - q.y; if (n < .02) break; d = min(mix(d, n, i == 0 ? 1. : .8), 4.); }
      for (int i = 0; i < 4; i++) { if (P.y - world(clamp(u, .001, .999)).y > .015) break; u = i == 3 ? scr : mix(scr, u, .55); d = i == 3 ? d0 : d; }
      len = min(max(P.y - world(clamp(u, .001, .999)).y, .03) / max(-T.y, .2), 40.); vec2 off = u - scr; vec3 low = vec3(texture(tScene, clamp(scr + off * .994, .001, .999)).r, texture(tScene, clamp(u, .001, .999)).g, texture(tScene, clamp(scr + off * 1.006, .001, .999)).b);
      vec2 rim = smoothstep(vec2(-.0), vec2(.05), u) * smoothstep(vec2(-.0), vec2(.05), 1. - u); float seen = rim.x * rim.y;
      if (seen < 1.) {                                      // off the edge of the picture: work out the floor there
        vec3 q = P + T * max(vW.x - base - bed.r, .05) / max(-T.y, .2); vec4 b = bedAt(q.xz, s); if (b.g < -50.) b = bed; float dp = max(vW.x - base - b.r, .05); vec4 fl = place(bed.a, 5); vec2 t = q.xz / fl.a, w = fwidth(t) + .02, j = abs(fract(t + .5) - .5); float line = max(1. - smoothstep(.012, .02 + w.x, j.x), 1. - smoothstep(.012, .02 + w.y, j.y));
        vec3 fc = fl.rgb * mix(1., .2, line * .8 * (1. - smoothstep(.25, .8, max(w.x, w.y)))) * lightAt(q.xz, s, lp.w) * .92 * exp(-dp * (.4 + .35 * dp) * ab.w) * mix(vec3(1.), exp(-dp * ab.rgb), .7) * (1. + (web(q.xz) - .42) * sc.w); if (b.r < -4.) fc *= .02; low = mix(fc, low, seen);
      }
      if (flood) low *= 1. + clamp(dot(g, vec2(.80, .45)) * 1.5, -.26, .40) * smoothstep(1.5, 5., dist);
      low = through(low, len, E, ab, sc);

      // ---- what it mirrors: follow the ray to the ceiling and look there in the mirror image. On a rough sea a ray that leaves low meets the next wave
      vec3 R = reflect(V, N); float hid = sea ? mix(.16, 1., smoothstep(-.04, .30, R.y)) : flood ? mix(.82, 1., smoothstep(-.04, .24, R.y)) : 1.; R.y = max(R.y, .035); R = normalize(R); float top = roofAt(P.xz, s), t = min((top - P.y) / R.y, 34.); vec3 C = P + R * t, refl;
      if (uReflOn > .5 && abs(vW.x - uMirY) < .02) {
        vec3 mc = vec3(uCam.x, 2. * uMirY - uCam.y, uCam.z); vec2 X = mix(mc.xz, C.xz, clamp((uMirY - mc.y) / max(C.y - mc.y, 1e-3), 0., 1.)); C = bedAt(X, s).g < -50. ? vec3(P.x, uMirY, P.z) : mix(C, mc + (vec3(P.x, uMirY, P.z) - mc) * ((C.y - mc.y) / max(uMirY - mc.y, 1e-3)), smoothstep(1.2, 3.5, distance(X, P.xz) / (1. + dist * .25)));
        vec4 q = uReflM * vec4(C, 1.); vec2 r = q.xy / max(q.w, 1e-3); vec2 e = smoothstep(vec2(-.02), vec2(.06), r) * smoothstep(vec2(-.02), vec2(.06), 1. - r); vec4 im = textureLod(tRefl, clamp(r, .002, .998), own ? .2 : mix(.1, 1.2, 1. - far) + et.x + (wt.y - 1.) * .75); refl = im.rgb; float in_ = e.x * e.y * step(0., q.w); if (own) refl += (1. - im.a) * lampsOver(P, R, top, s, lp.rgb, fz, el);
        if (in_ < 1.) refl = mix(overhead(P, R, top, s, .03, E, lp, vec4(wl.rgb, 99.)), refl, in_);
      } else refl = overhead(P, R, top, s, .03, E, lp, vec4(wl.rgb, 99.));
      outC = vec4(air(mix(low, refl * mix(hid, 1., smoothstep(25., 70., dist)), F), fz, dist, el), 1.);
    }`;

  // Shafts of daylight under the cavern's skylight, gathered along each ray at a quarter of the size
  const raysFS = COMMON + /* glsl */`
    uniform sampler2D tDepth; uniform mat4 uInv; uniform float uRoof, uRayS; in vec2 vUV; layout(location = 0) out vec4 o;
    void main() {
      vec4 p = uInv * vec4(vUV * 2. - 1., texture(tDepth, vUV).r * 2. - 1., 1.); vec3 V = p.xyz / p.w - uCam; float len = min(length(V), 38.), s = 0.; V = normalize(V); float j = h1(gl_FragCoord.xy + fract(uTime * 3.7) * 61.); vec2 slope = vec2(.261, .326);
      for (int i = 0; i < 16; i++) {
        float k = (float(i) + j) / 16., t = len * k * k; vec3 X = uCam + V * t; float up = uRoof - X.y; if (up < 0.) break; if (X.y < uCamW) continue;
        float g = gapAt(X.xz + slope * up, uRayS), lit = smoothstep(.10 + up * .05, -.10 - up * .05, g), dust = .55 + .9 * textureLod(tNoise, X.xz * .06 + vec2(X.y * .05, uTime * .006), 0.).r; s += lit * dust * exp(-t * .045) * 2. * k * len / 16.;
      }
      o = vec4(vec3(.86, .97, 1.) * s * (.55 + .9 * pow(max(dot(V, vec3(.2408, .9231, .3010)), 0.), 3.)), 1.);
    }`;

  // ---- whole-picture passes --------------------------------------------------------------------
  const quadVS = /* glsl */`out vec2 vUV; void main() { vUV = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
  // For cards without multisampling: the finished picture and its depth, copied to where the water will be drawn
  const copyFS = /* glsl */`precision highp float; precision highp sampler2D; uniform sampler2D tScene, tDepth; in vec2 vUV; layout(location = 0) out vec4 o; void main() { o = vec4(texture(tScene, vUV).rgb, 1.); gl_FragDepth = texture(tDepth, vUV).r; }`;
  const downFS = /* glsl */`
    precision highp float; uniform sampler2D tSrc; uniform vec2 uPx; uniform float uFirst; in vec2 vUV; layout(location = 0) out vec4 o;
    vec3 s(vec2 d) { vec3 c = min(texture(tSrc, vUV + d * uPx).rgb, vec3(12.)); if (uFirst > 0.) { c *= uFirst; float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.55, 1.5, l); } return c; }
    void main() { o = vec4((s(vec2(0.)) * 4. + s(vec2(-1.)) + s(vec2(1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.))) / 8., 1.); }`;
  const upFS = /* glsl */`
    precision highp float; uniform sampler2D tSrc, tAdd; uniform vec2 uPx; uniform float uMix; in vec2 vUV; layout(location = 0) out vec4 o;
    vec3 s(vec2 d) { return texture(tSrc, vUV + d * uPx).rgb; }
    void main() { vec3 c = (s(vec2(-2., 0.)) + s(vec2(2., 0.)) + s(vec2(0., 2.)) + s(vec2(0., -2.)) + 2. * (s(vec2(-1., 1.)) + s(vec2(1.)) + s(vec2(1., -1.)) + s(vec2(-1.)))) / 12.; o = vec4(texture(tAdd, vUV).rgb + c * uMix, 1.); }`;

  // The sky is painted once, by direction: cumulus over a deep blue, and far below it a rim of hills
  const skyFS = /* glsl */`
    precision highp float; uniform vec3 uSun; in vec2 vUV; layout(location = 0) out vec4 o; const float TAU = 6.2831853;
    vec3 h3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
    // Round lumps with creases between them
    float lumps(vec3 p) { vec3 i = floor(p), f = p - i; float d = 9.; for (int z = -1; z < 2; z++) for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec3 c = vec3(x, y, z), e = c + h3(i + c) - f; d = min(d, dot(e, e)); } return 1. - sqrt(d); }
    // One heap of cumulus: round bodies piled on a flat base, w to either side and t high, in radians. How deep inside it p is, and how high up in it
    vec2 heap(vec2 p, vec3 id, float w, float t) {
      if (abs(p.x) > w * 1.4 || p.y > t * 1.5 || p.y < -t * .8) return vec2(-1., 0.); float s = 0.;
      for (int j = 0; j < 14; j++) { vec3 r = h3(id + float(j) * 7.3); float u = j % 2 == 0 ? float(j) / 13. * 2. - .92 + (r.x - .5) * .2 : r.x * 2. - 1., b = clamp(w * (.18 + .18 * r.z) * (1.15 - .5 * abs(u)), t * .30, t * .62), top = t * (1. - .72 * u * u) * (.5 + .55 * r.y), q = 1. - length(p - vec2(u * w * (j % 2 == 0 ? .72 : .9), j % 2 == 0 ? b * .42 : max(top - b, b * .4))) / b; s += exp(clamp(q, -3., 1.) * 8.); }
      return vec2(log(s) / 8., p.y / t);
    }
    // Three belts of them: scattered ones, a few high up, and a bank along the horizon
    vec2 field(vec3 d) {
      float e = asin(clamp(d.y, 0., 1.)), a = atan(d.z, d.x) / TAU + .5; vec2 k = vec2(-1., 0.);
      for (int L = 0; L < 3; L++) {
        float N = L == 0 ? 9. : L == 1 ? 6. : 30., x = a * N;
        for (int i = -1; i < 2; i++) {
          float c = floor(x) + float(i); vec3 id = vec3(mod(c, N) + .5, float(L) * 13. + 5.5, 3.5), r = h3(id), q = h3(id + 90.3); if (L < 2 && r.x > .84) continue;
          float ec = L == 0 ? mix(.14, .40, r.y) : L == 1 ? mix(.62, 1.0, r.y) : .004 + .02 * r.y, w = L == 0 ? mix(.16, .35, q.x) : L == 1 ? mix(.18, .36, q.x) : mix(.10, .16, q.x), t = L == 0 ? mix(.13, .25, q.y) : L == 1 ? mix(.14, .25, q.y) : mix(.060, .115, q.y);
          vec2 g = heap(vec2((x - c - .5 - (r.z - .5) * .55) * TAU / N * cos(ec), e - ec), id, w, t); if (g.x > k.x) k = g;
        }
      }
      return k;
    }
    float cloud(vec3 d, out float up) { vec2 k = field(d); up = k.y; if (k.x < -.75) return -1.; float l = lumps(d * 13.) * .54 + lumps(d * 29. + 3.) * .29 + lumps(d * 63. + 7.) * .17; return k.x + (l - .50) * 1.25 - (1. - smoothstep(-.1, .35, up)) * .35; }
    void main() {
      float a = vUV.x * TAU, y = vUV.y * vUV.y, r = sqrt(max(0., 1. - y * y)), m = 0., up, u2; vec3 d = vec3(cos(a) * r, y, sin(a) * r);
      vec3 c = mix(vec3(.140, .262, .590), vec3(.062, .152, .470), smoothstep(0., .85, y)); c = mix(c, vec3(.33, .48, .72), exp(-y * 11.) * .7); c += vec3(.35, .30, .2) * pow(max(dot(d, uSun), 0.), 24.) * .5;
      float k = cloud(d, up);
      if (k > 0.) {
        m = smoothstep(0., mix(.60, .10, smoothstep(-.05, .45, up)), k); float l = cloud(normalize(d + uSun * .032 + vec3(0., .014, 0.)), u2), l2 = cloud(normalize(d + uSun * .11 + vec3(0., .05, 0.)), u2), sh = (.36 + clamp((k - l) * 1.05, -.34, .5) + clamp((k - l2) * .34, -.26, .42)) * mix(.52, 1., smoothstep(-.15, .80, up));
        c = mix(c, mix(vec3(.35, .39, .53), vec3(1.), clamp(sh, 0., 1.)), m);
      }
      o = vec4(sqrt(clamp(c, 0., 1.)), m);
    }`;

  const lensFS = /* glsl */`
    precision highp float; precision highp sampler2D; uniform sampler2D tSrc, tBloom, tWater, tNoise, tRays; uniform float uRays, uVig, uTime, uExp, uUnder, uTape, uFade, uAspect, uGlitch; uniform vec2 uRes, uTurn; in vec2 vUV; layout(location = 0) out vec4 o;
    float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    vec3 film(vec3 x) { x *= .72; return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
    void main() {
      vec2 asp = vec2(uAspect, 1.), uv = vUV; float t30 = floor(uTime * 30.);
      if (uGlitch > 0.) { float row = floor(uv.y * 42.), g = h(vec2(row, t30)); if (g > .72) uv.x += (h(vec2(row, t30 + 7.)) - .5) * .30 * uGlitch; uv.y = fract(uv.y + step(.93, h(vec2(t30, 3.))) * .13 * uGlitch); }
      float lines = floor(uv.y * 240.); uv.x += uTape * ((h(vec2(lines, t30)) - .5) * .0005 + smoothstep(.992, 1., sin(uv.y * 2.3 - uTime * .31)) * (h(vec2(lines, t30)) - .5) * .0016);
      // a wide old lens: the middle comes closer, straight lines bow, the corners stay where they are
      vec2 c = uv - .5; float r2 = dot(c * asp, c * asp) / (.25 * dot(asp, asp)), bk = mix(.045, .285, uTape); vec2 q = c * (1. - bk + bk * r2);
      if (uUnder > 0.) q += (texture(tWater, uv * .7 + uTime * .03).xy - .5) * .05 * uUnder;
      vec3 col = vec3(0.); vec2 ca = q * r2 * (.0012 + uTape * .0062), turn = uTurn * uTape; float j = h(gl_FragCoord.xy + t30) - .5;
      bool spin = dot(turn, turn) > 4e-7; int taps = spin ? 4 : 1; for (int i = 0; i < taps; i++) { vec2 p = .5 + q + (spin ? turn * ((float(i) + .5 + j) / 4. - .5) : vec2(0.)); col += vec3(texture(tSrc, p + ca).r, texture(tSrc, p).g, texture(tSrc, p - ca).b); } col /= float(taps);
      col += texture(tBloom, .5 + q).rgb * .21 / max(uExp, .02);
      if (uRays > 0.) col += texture(tRays, .5 + q).rgb * uRays;
      col *= uExp; col *= mix(1. - r2 * .30, pow(max(1. - r2 * .72, 0.), 1.5 * uVig), uTape);
      col = film(col); col = pow(col, vec3(1. / 2.2)); col = mix(col, col * col * (3. - 2. * col), .10);
      float g1 = h(gl_FragCoord.xy + fract(uTime * 7.13) * 311.) - .5, g2 = h(floor(gl_FragCoord.xy / 2.) + fract(uTime * 5.7) * 173.) - .5; col += (g1 * .016 + g2 * .016 * uTape) * (1.15 - dot(col, vec3(.33)));
      col = mix(col, col * .985 + .007, uTape);
      if (uGlitch > 0.) { float b = floor(vUV.y * 26. + h(vec2(t30, 1.)) * 9.), k = step(.80, h(vec2(b, t30 + 3.))) * uGlitch; float w = step(.45, h(vec2(floor(gl_FragCoord.x / 9.) + b * 13., floor(gl_FragCoord.y / 2.) + t30))); col = mix(col, vec3(w * .9), k * .75); }
      o = vec4(col * uFade, 1.);
    }`;

  // Grass around the camera, on a grid that travels with it: cards painted with a strip of lawn, close together near by, wider
  // apart and turned to the camera further out. uTuft: cards along a side, metres between them, where they begin, where they end
  const grassVS = COMMON + /* glsl */`
    uniform float uLawn; uniform vec4 uTuft; out vec3 vC, vT;
    void main() {
      int n = int(uTuft.x); float sp = uTuft.y; vec2 c = floor(uCam.xz / sp) + vec2(float(gl_InstanceID % n), float(gl_InstanceID / n)) - uTuft.x * .5, m = mod(c, 4096.); vec3 r = h3(m), q = h3(m + 57.3); vec2 p = (c + r.xy) * sp, e = p - uCam.xz;
      float d = length(e), s = uLawn, k = smoothstep(uTuft.z - .8, uTuft.z + .8, d + r.z) * (1. - smoothstep(uTuft.w * .72, uTuft.w, d + r.z * 1.5)); vec2 b = p / ${f(SUBM)} - .5, i = floor(b), f = b - i; vec4 A = bedAt((i + .5) * ${f(SUBM)}, s), B = bedAt((i + vec2(1.5, .5)) * ${f(SUBM)}, s), C = bedAt((i + vec2(.5, 1.5)) * ${f(SUBM)}, s), D = bedAt((i + 1.5) * ${f(SUBM)}, s);
      if (k <= .02 || A.a + B.a + C.a + D.a != ${f(Z.MEADOW * 4, 1)}) { gl_Position = vec4(2., 2., 2., 1.); return; }
      bool near = uTuft.z < 0.; vec2 ground = mix(mix(A.rb, B.rb, f.x), mix(C.rb, D.rb, f.x), f.y); float patchy = textureLod(tNoise, p * .035, 0.).r, dry = smoothstep(.60, .82, textureLod(tNoise, p * .11 + .4, 0.).b) * .30, t = position.y, a = q.x * 6.2832;
      vec2 side = vec2(cos(a), sin(a)); if (!near) side = normalize(vec2(-e.y, e.x) / max(d, .01) + side * .3); float H = (.185 + .085 * r.z + .085 * patchy) * k, W = sp * (near ? 2.9 : 2.3);
      vec2 lean = vec2(-side.y, side.x) * (q.y - .5) * 1.3 + vec2(.26, .11) + .07 * vec2(sin(uTime * 1.3 + p.x * .8), cos(uTime * 1.1 + p.y * .7));
      vec3 w = vec3(p.x, ground.x + s * RISE - .03, p.y) + vec3(side.x, 0., side.y) * position.x * W * .5 + vec3(lean.x * t * t, t, lean.y * t * t) * H; vT = vec3(q.z + position.x * .5 * W * (near ? 1. : .5), t, smoothstep(4., 12., d));
      vC = mix(mix(vec3(.150, .246, .040), vec3(.222, .330, .064), patchy), vec3(.32, .28, .12), dry) * (.80 + .40 * q.y) * mix(1., .80, smoothstep(2.2, 5.5, d)) * (vec3(2.54, 2.29, 1.77) * ground.y + vec3(1.03, 1.28, 1.66) * (.45 + .55 * ground.y)) * mix(.035, 1., uPower); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
    }`;
  const grassFS = COMMON + /* glsl */`uniform sampler2D tBlade; uniform float uCut; in vec3 vC, vT; layout(location = 0) out vec4 outC;
    void main() { vec4 t = texture(tBlade, vec2(vT.x, 1. - vT.y)); float a = clamp((t.a - .42) / max(fwidth(t.a), .02) + .5, 0., 1.); if (a < uCut) discard; outC = vec4(vC * mix(vec3(1.), vec3(1.45, 1.10, 1.5), t.g) * mix(t.r * 2., .98, vT.z * .55) * mix(mix(.42, .80, vT.z), 1.10, vT.y) , a); }`;

  BR.glsl = { raysFS, grassVS, grassFS, surfVS, surfFS, markFS, waterVS, waterFS, quadVS, copyFS, downFS, upFS, skyFS, lensFS };
});
