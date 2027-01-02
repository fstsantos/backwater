/* GLSL. One surface shader draws the whole building, a second one lays drawings and shadows over it, a third draws all
   water. Then come the bloom and the camera's lens. Per-place numbers travel in a small texture made from BR.PLACES. */
'use strict';
BR.module(function (BR) {
  const f = (v, n) => v.toFixed(n === undefined ? 4 : n), vec = a => `vec${a.length}(${a.map(v => f(v)).join(', ')})`, { Z, T, ATLAS, N, RISE, CELL, SUBM } = BR, CELLS = ATLAS * N, BEDS = ATLAS * N * BR.SUB;

  const COMMON = /* glsl */`
    precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray;
    uniform sampler2D tLM0, tLM1, tNoise, tWater, tFlick, tCell, tBed, tZone, tSky, tFault;
    uniform vec3 uCam, uFog, uFar, uSun; uniform float uTime, uPower, uEdge, uMirY, uCamW, uFault, uKeep; uniform mat3 uSat; uniform float uFar_, uTurf, uOpen, uOpenS, uWideS, uHome; uniform vec3 uSeaFar, uHere;
    // The weather, see weather.js. FAIR: a program that knows none, which is quicker to make and to run (View.stormy)
    #ifdef FAIR
    const vec3 uBeam = vec3(1.), uDome = vec3(1.), uTone = vec3(1.), uSheen = vec3(1.); const vec4 uWx = vec4(0.), uBolt = vec4(0.);
    #else
    uniform vec3 uBeam, uDome, uTone, uSheen; uniform vec4 uWx, uBolt;
    #endif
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
    // In a neighbourhood: x 1 under the open sky, y how much light of the street lamps gets there at night (in a house 1 where its own are on). See the map of the ground in build.js
    vec2 town(vec4 b) { float v = -b.g - 130.; if (v < -1.) return vec2(0.); float o = step(31., v); return vec2(o, clamp((v - 32. * o) / 24., 0., 1.)); }
    const vec3 SODIUM = vec3(3.1, 1.90, .86);
    vec4 place(float z, int row) { return texelFetch(tZone, ivec2(int(z + .5), row), 0); }
    // Distance to the rim of the skylight, negative under the open sky
    float gapAt(vec2 w, float s) {
      vec2 q = w / ${f(SUBM)} - .5, c = floor(q), f = q - c, o = tile(s) * ${f(BEDS, 1)};
      float a = texelFetch(tBed, ivec2(mod(c, ${f(BEDS, 1)}) + o), 0).b, b = texelFetch(tBed, ivec2(mod(c + vec2(1., 0.), ${f(BEDS, 1)}) + o), 0).b, d = texelFetch(tBed, ivec2(mod(c + vec2(0., 1.), ${f(BEDS, 1)}) + o), 0).b, e = texelFetch(tBed, ivec2(mod(c + 1., ${f(BEDS, 1)}) + o), 0).b;
      return mix(mix(a, b, f.x), mix(d, e, f.x), f.y);
    }
    // The same, along a smooth curve through sixteen samples: for the edge you look at. The card reads them in nine soft
    // readings, the middle two of every row and column in one. (Sixteen single ones, in this big a program, kept the Windows
    // compiler busy for 20 seconds.) Where the texture wraps round the plain way has to do
    float gapFine(vec2 w, float s) {
      vec2 q = w / ${f(SUBM)} - .5, c = floor(q), f = q - c, t = mod(c, ${f(BEDS, 1)}); if (min(t.x, t.y) < .5 || max(t.x, t.y) > ${f(BEDS - 2.5, 1)}) return gapAt(w, s);
      vec2 a = f * (-.5 + f * (1. - .5 * f)), b = 1. + f * f * (-2.5 + 1.5 * f), d = f * (.5 + f * (2. - 1.5 * f)), e = f * f * (-.5 + .5 * f), m = b + d, o = t + tile(s) * ${f(BEDS, 1)} + .5, k = 1. / vec2(${f(BEDS * 4, 1)}, ${f(BEDS * Math.ceil(BR.FLOORS / 4), 1)}), x = (o - 1.) * k, y = (o + d / m) * k, z = (o + 2.) * k;
      return a.y * (a.x * textureLod(tBed, x, 0.).b + m.x * textureLod(tBed, vec2(y.x, x.y), 0.).b + e.x * textureLod(tBed, vec2(z.x, x.y), 0.).b) + m.y * (a.x * textureLod(tBed, vec2(x.x, y.y), 0.).b + m.x * textureLod(tBed, y, 0.).b + e.x * textureLod(tBed, vec2(z.x, y.y), 0.).b) + e.y * (a.x * textureLod(tBed, vec2(x.x, z.y), 0.).b + m.x * textureLod(tBed, vec2(y.x, z.y), 0.).b + e.x * textureLod(tBed, z, 0.).b);
    }
    vec3 lightAt(vec2 w, float s, float natural) { vec4 l = textureLod(tLM0, lmUV(w, s), 0.); return (l.rgb + l.a * flicker(w, s) * vec3(1., .92, .74)) * mix(uPower, 1., natural); }

    // ---- water, wherever it is needed
    float web(vec2 p) {
      float a = texture(tNoise, p * .19 + uTime * vec2(.013, .009)).g, b = texture(tNoise, p * .23 - uTime * vec2(.011, .012) + .37).g;
      float c = min(a, b); return c * c * 3.4;
    }
    // The same light through still water in full sun: a smaller mesh of thinner threads, as bright on the whole
    // How much of the light arrives on the floor of a pool, by the web c and its strength w. In the cavern, where the sun falls into shallow water, the meshes went black between the threads, darker than the shade beside them
    // least: how strong the web may be at most where it darkens: less in the shade than in the sun (99: no limit)
    float dance(float c, float w, float least) { return 1. + (c - .42) * (c < .42 ? min(w, least) : w); }
    // The sun on the floor of the cavern's water, by its depth: paler and greener where it is shallow, or all was white there (video3 000s: 158, 196, 195 between the threads)
    vec3 drowned(float d) { float k = smoothstep(.15, .9, d); return mix(vec3(.70, .97, .95) * 2.5, vec3(1., .985, .93) * 3.5, k); }
    float threads(vec2 p) {
      p *= 1.55; float a = texture(tNoise, p * .19 + uTime * vec2(.013, .009)).g, b = texture(tNoise, p * .23 - uTime * vec2(.011, .012) + .37).g;
      float c = a * .72 + b * .42; return c * c * c * 1.77;
    }
    vec2 chop(vec2 p) { return texture(tWater, p * .14 + uTime * vec2(.011, .007)).xy + texture(tWater, p * .33 - uTime * vec2(.014, .019)).xy - 1.; }
    // Wind-drawn ripples: long along one slanting direction, short and steep across it
    vec2 streak(vec2 p) { const mat2 M = mat2(.82, -.57, .57, .82); vec2 q = M * p, a = texture(tWater, q * vec2(.09, .40) + uTime * vec2(.010, .034)).xy - .5, b = texture(tWater, q * vec2(.21, .90) - uTime * vec2(.012, .047) + .4).xy - .5; return (vec2(a.x * .22, a.y) + vec2(b.x * .22, b.y) * .75) * M; }
    // The swell, the same sum as BR.swell: slope in x and z, height in y
    vec3 swell(vec2 p) { vec3 o = vec3(0.); float a; ${BR.WAVES.map(w => `a = dot(p, vec2(${f(w[0])}, ${f(w[1])})) + uTime * ${f(w[2])} + ${f(w[3])}; o += vec3(cos(a) * ${f(w[0] * w[4])}, sin(a) * ${f(w[4])}, cos(a) * ${f(w[1] * w[4])});`).join(' ')} return o; }
    // Light on its way through l metres of water that is itself lit by E
    vec3 through(vec3 col, float l, vec3 E, vec4 ab, vec4 sc) { vec3 t = exp(-l * ab.rgb); return col * t + sc.rgb * E * (1. - exp(-l * .85)); }

    // The bottom of the night pool: pale tiles in a dark blue floor, each a cushion of its own with blurred edges, here and there grown together with the next. id: which tile, c: where in it, -.5 to .5
    float pale(vec2 id) { return step(.676, textureLod(tNoise, id * .0372, 0.).b * .50 + textureLod(tNoise, id * .0117 + .37, 0.).r * .20 + h1(id * 1.7 + 3.1) * .62); }
    vec3 patches(vec2 id, vec2 c, float soft) {
      vec2 a = sign(c), e = abs(c) - .19; vec3 q = h3(id * 1.9 + 7.); e += (q.xy - .5) * .10; float o = pale(id);
      if (h1((id * 2. + vec2(a.x, 0.)) * 1.31 + .7) > .58 && pale(id + vec2(a.x, 0.)) > .5) e.x = -.1; if (h1((id * 2. + vec2(0., a.y)) * 1.17 + 5.3) > .76 && pale(id + vec2(0., a.y)) > .5) e.y = -.1;
      return mix(vec3(.004, .014, .180), vec3(.150, .335, .53) * (.72 + .42 * q.z), o * smoothstep(soft, -soft, length(max(e, 0.)) - .235));
    }

    // ---- air
    // At the edge of what has been built, everything is haze
    vec3 airTo(vec3 col, vec4 fz, float d, float e, vec3 beyond) {
      float f = 1. - exp(-pow(d * fz.a, 1.35)), k = smoothstep(uEdge * .55, uEdge * .96, d); vec3 here = fz.rgb * min(e * .85, 5.);
      return mix(mix(col, mix(here, uFog, .45 * (1. - k)), f), beyond, k);
    }
    vec3 air(vec3 col, vec4 fz, float d, float e) { return airTo(col, fz, d, e, uFar); }
    // The far end of the sea is white, wherever it is seen from; that of any other place is the haze one stands in. What one sees of another place, through a door perhaps, is lost in the haze of that place.
    // uHere: the place one is in, the one before, and how far one has come over from that to this
    vec3 farOf(float zone, vec4 fz, float e) { if (uOpen > 0. && abs(zone - ${f(Z.SEA, 1)}) < .5) return uSeaFar; float w = abs(zone - uHere.x) < .5 ? uHere.z : abs(zone - uHere.y) < .5 ? 1. - uHere.z : 0.; return mix(fz.rgb * min(e * .85, 5.), uFar, w); }
    // The painted sky alone, as sharp or as blurred as asked; w: how much of it is cloud
    // In the rain one low grey ceiling of cloud, by night hardly lighter than the dark
    vec4 dome(vec3 d, float lod) {
      vec4 t = textureLod(tSky, vec2(atan(d.z, d.x) / 6.2831853 + uTime * .00010, sqrt(clamp(d.y, 0., 1.))), lod); vec3 c = t.rgb * t.rgb * 3.4;
      if (uWx.x > 0.) { vec2 p = d.xz / (max(d.y, 0.) + .16) * .11 + uTime * vec2(.0016, .0009); vec4 q = textureLod(tNoise, p * 1.6, lod); float n = q.r * .62 + q.b * .38; c = mix(c, vec3(.86, .92, 1.00) * (.62 + .95 * smoothstep(.25, .75, n)) * mix(1.22, .80, smoothstep(0., .6, d.y)), smoothstep(0., .75, uWx.x)); t.a = max(t.a, uWx.x); }
      if (uWx.y > 0.) c = mix(c, c * mix(vec3(.0075, .0100, .0210), vec3(.0200, .0165, .0150), uWx.x) + vec3(.0040, .0068, .0160) * (1. - .5 * uWx.x), uWx.y);
      return vec4(c, t.a);
    }
    // The dunes at the end of the lawn, as in video2 055s: how high they stand in that direction, and how steeply they rise to one side
    vec2 dune(vec3 d) { float a = atan(d.z, d.x), q = .5 + .23 * sin(4. * a + .6) + .15 * sin(7. * a + 2.9) + .09 * sin(13. * a + 1.1) + .02 * sin(29. * a); return vec2(.017 + .064 * q * q, .128 * q * (.92 * cos(4. * a + .6) + 1.05 * cos(7. * a + 2.9) + 1.17 * cos(13. * a + 1.1) + .58 * cos(29. * a))); }
    // The grass on them
    vec3 slope(vec3 d, float rise) {
      float az = atan(d.z, d.x) / 6.2831853;
      vec3 n = normalize(vec3(-d.x, 0., -d.z) * .30 + vec3(0., 1., 0.) - vec3(-d.z, 0., d.x) * rise * 3.2);   // leaning towards us, and to the side it falls to
      vec3 e = mix(vec3(.30, .45, .10), vec3(.33, .49, .15), smoothstep(0., .06, d.y)) * mix(1.20, .34 + .90 * max(dot(n, uSun), 0.), smoothstep(-.004, .034, d.y)) * (.66 + .68 * textureLod(tNoise, vec2(az * 46., d.y * 34.), 0.).b) * (.84 + .32 * textureLod(tNoise, vec2(az * 130., d.y * 210.), 0.).r);
      return e * uTone * mix(mix(.018, .07, smoothstep(.0, .034, d.y)), 1., uPower);
    }
    // Open sky by direction, with the hills a long way off; when the power fails, what is behind it shows
    vec3 fair(vec3 d) {
      vec4 t = dome(d, 0.); vec3 c = t.rgb; float az = atan(d.z, d.x) / 6.2831853;
      if (dot(d, vec3(-.5212, .4711, -.7116)) > .994) {     // and, if you look long enough, Saturn by day, as pale as a morning moon
        vec2 p = mat2(.94, .34, -.34, .94) * vec2(dot(d, vec3(-.8067, 0., .5909)), dot(d, vec3(.2784, .8821, .3800))) / .030; float globe = smoothstep(1.06, .94, length(p * vec2(1., 1.1))), q = length(p * vec2(1., 2.9)), ring = smoothstep(1.22, 1.32, q) * smoothstep(2.32, 2.20, q) * (1. - .8 * smoothstep(1.90, 1.95, q) * smoothstep(2.06, 2.01, q)); if (p.y > 0.) ring *= 1. - globe;
        c = mix(c, vec3(2.18, 2.31, 2.52), max(globe * (.46 + .10 * sin(p.y * 14.)), ring * .40) * (1. - .94 * t.a) * mix(1., .16, uWx.y));   // by night it is the brightest thing up there all the same
      }
      float hill = .016 + .038 * textureLod(tNoise, vec2(az * 2., .31), 0.).r + .010 * textureLod(tNoise, vec2(az * 11., .77), 0.).b;
      c = mix(mix(vec3(.31, .47, .10), vec3(.52, .70, .42), smoothstep(-.02, hill, d.y)) * (.84 + .34 * textureLod(tNoise, vec2(az * 40., d.y * 60.), 0.).b) * uTone * mix(.07, 1., uPower), c, smoothstep(hill - .0012, hill + .0012, d.y));
      vec2 u = dune(d); u.x += .0022 * (textureLod(tNoise, vec2(az * 90., .13), 0.).b - .5); if (d.y > u.x + .0012) return c;
      return mix(slope(d, u.y), c, smoothstep(u.x - .0012, u.x + .0012, d.y));
    }
    // Stars, small and still, where no cloud is
    vec3 stars(vec3 d) { vec2 q = d.xz / (1. + d.y) * 74., i = floor(q); vec3 h = h3(i + 11.); float m = max(h.z - .74, 0.) * 3.8; m *= m; return mix(vec3(.75, .85, 1.1), vec3(1.1, .95, .75), h.x) * m * m * (.42 + .08 * sin(uTime * 3. + h.y * 40.)) * smoothstep(.17, .03, length(q - i - .25 - .5 * h.xy)) * smoothstep(.07, .24, d.y) * (1. - textureLod(tSky, vec2(atan(d.z, d.x) / 6.2831853 + uTime * .00010, sqrt(clamp(d.y, 0., 1.))), 0.).a); }
    // The sky as one sees it. What only needs its colour, as haze does, asks for the fair one: every place that asks is one more copy for the graphics card to compile
    vec3 sky(vec3 d) {
      vec3 c = fair(d);
      if (uFault > .01 && d.y > max(.045, dune(d).x)) {                      // the sky has failed: its message, column beside column, and here and there a piece of a line in a wrong colour, never long in one place
        float e = asin(d.y); vec2 u = vec2(atan(d.z, d.x) * .95492966, 1. - (e - .06) / .78), w = vec2(u.x * 9., u.y * 20.5); vec3 q = h3(floor(w) + floor(uTime * 1.5 + floor(w.y) * .37) * vec2(17., 31.) + .5); float on = uFault * step(e, 1.21);
        c = mix(c, q.y < .4 ? vec3(.10, .62, .42) : q.y < .75 ? vec3(.95, .10, .55) : vec3(1.3, 1.4, .15), step(.993, q.x) * step(fract(w.x), .3 + q.z) * .85 * on); c = mix(c, vec3(3.4) * mix(1., .30, uWx.y), min(1., textureLod(tFault, u, 0.).r * 1.35) * on);
      }
      return c;
    }
    // What distant ground dissolves into: the foot of the hills, each height with its own tone (one tone for all of them made stripes from top to bottom)
    vec3 horizon(vec3 V) { vec3 d = V.y < .015 ? V : normalize(vec3(V.x, .015, V.z)); return slope(d, dune(d).y); }
    // Height of the ceiling over a point on storey s, looking up through open halls
    float roofAt(vec2 w, float s) { for (int i = 0; i < 5; i++) { float b = cellAt(w, s).b; if (b > 0.) return s * RISE + b * .025; s += 1.; if (s > 7.) break; } return s * RISE; }
    // What a shiny thing at P sees in direction R: the ceiling H up, with a lamp in the middle of each lit cell
    // Where there is no lamp it finds the walls, as brightly lit as the place the ray gets to
    vec3 overhead(vec3 P, vec3 R, float H, float s, float rough, vec3 E, vec4 lamp, vec4 wall) {
      vec2 yon = P.xz + R.xz * min(6., 1.5 / max(abs(R.y), .16)); bool lot = abs(bedAt(P.xz, s).a - ${f(Z.GARAGE)}) < .5; float there = lot ? lum(E) : lum(lightAt(yon, s, lamp.a));   // how bright it is over there, but never its colour: a wall may stand between
      // In the garage, often dark, the bright room behind a wall lay on the ducts with a jagged edge: there it takes the light of the place itself
      vec3 dim = E * (min(there / max(lum(E), .02), 1.6) * .8 + .2) * wall.rgb * mix(.62, .34, smoothstep(.05, .7, abs(R.y))); if (R.y < .03) return dim;
      float t = (H - P.y) / R.y; if (t < 0. || t > 40.) return dim; vec2 q = P.xz + R.xz * t; float sh = floor((H - .3) / RISE); vec4 c = cellAt(q, sh); if (c.r < 1. || lot && abs(bedAt(q, sh).a - ${f(Z.GARAGE)}) > .5) return dim;
      float half_ = c.g * .01, soft = .05 + t * rough * .7; vec2 d = abs(fract(q / ${f(CELL)}) - .5) * ${f(CELL)}; float e = mod(c.a, 200.) > 99. ? length(d) - half_ : max(d.x, d.y) - half_;
      float m = smoothstep(soft, -soft, e) * min(1., half_ / soft), fl = c.a > 199. ? flicker(q, sh) : 1.; m *= smoothstep(wall.w * 1.4, wall.w * .7, t * length(R.xz)) * smoothstep(.03, .45, lum(E) / max(uPower, .1)); return dim + lamp.rgb * (c.r * .01 * m * fl * uPower * exp(-t * .03));   // wall.w: beyond that a wall would be in the way
    }
  `;

  // Per layer: repeats per metre, then for tilings: roughness, roundness of the edges, unevenness, difference in tone
  const REP = Array.from({ length: 32 }, (_, i) => (BR.REP && BR.REP[i]) || 1), MAT = { [T.TILE]: [0.20, 0.30, 0.034, 0.07], [T.POOL]: [0.25, 0.25, 0.012, 0.06], [T.BIG]: [0.06, 0.42, 0.020, 0.04], [T.DECK]: [0.055, 0.30, 0.012, 0.05], [T.MOSAIC]: [0.30, 0.45, 0.070, 0.30], [T.BATH]: [0.20, 0.35, 0.016, 0.07], [T.CHECK]: [0.22, 0.25, 0.010, 0.06], [T.BLOCK]: [0.80, 0.42, 0.0, 0.34] }, GROUT = { [T.TILE]: 0.135, [T.POOL]: 0.20, [T.BIG]: 0.34, [T.DECK]: 0.16, [T.MOSAIC]: 0.42, [T.BATH]: 0.26, [T.CHECK]: 1.0, [T.BLOCK]: 0.42 };
  const surfVS = /* glsl */`
    in vec4 aux; in vec2 span; in vec4 tint; uniform highp sampler2D tZone;
    // The line of the metro is laid out straight, but between two stations one sees it bend. uBend: where the curve begins and ends, seen from the camera, how long it takes to get there, how sharp it is; uBow: what the curve has done up to the camera
    uniform vec4 uBend; uniform vec3 uBow; float cube(float t) { t = max(t, 0.); return t * t * t / 6.; }
    float bow(float s) { return uBend.w * (cube(s - uBend.x) - cube(s - uBend.x - uBend.z) - cube(s - uBend.y + uBend.z) + cube(s - uBend.y)) - uBow.x - uBow.y * s; }
    // centroid: on mouldings thinner than a pixel the shade is taken from inside them, not worked out for a point beyond their edge, where it would be black
    centroid out vec3 vP; centroid out vec3 vN; out vec2 vUV, vSpan; centroid out vec4 vTint; flat out float vSight; flat out vec4 vAux, vFog, vAbs, vSca, vLamp, vEtc, vTile, vMat, vWal; flat out vec2 vS;
    const float REP[32] = float[32](${REP.map(v => f(v)).join(', ')});
    const vec4 TIL[8] = vec4[8](${BR.TILINGS.map(vec).join(', ')});
    const vec4 MAT[8] = vec4[8](${Array.from({ length: 8 }, (_, i) => vec(MAT[16 + i])).join(', ')});
    const float GROUT[8] = float[8](${Array.from({ length: 8 }, (_, i) => f(GROUT[16 + i])).join(', ')});
    void main() {                                           // s: its storey. A ball may float a good way below the floor, a trolley on a ramp (tall: 1) stands above it
      vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = mat3(modelMatrix) * normal; vUV = uv; vAux = aux; float s = floor(modelMatrix[3].y / ${f(RISE)} + (aux.z > 15.5 && aux.z < 31.5 ? .02 : .5)); vSpan = span + s * ${f(RISE)}; vTint = vec4(tint.rgb * 1.275, tint.a);
      int z = int(aux.w + .5), l = int(aux.x + .5); vFog = texelFetch(tZone, ivec2(z, 0), 0); vAbs = texelFetch(tZone, ivec2(z, 1), 0); vSca = texelFetch(tZone, ivec2(z, 2), 0); vLamp = texelFetch(tZone, ivec2(z, 3), 0); vEtc = texelFetch(tZone, ivec2(z, 4), 0); vWal = texelFetch(tZone, ivec2(z, 6), 0); vSight = texelFetch(tZone, ivec2(z, 7), 0).z;
      vTile = l > 15 && l < 24 ? TIL[l - 16] : vec4(1.); vMat = l > 15 && l < 24 ? MAT[l - 16] : vec4(0.); vS = vec2(s, l > 15 && l < 24 ? GROUT[l - 16] : REP[l]);
      if (uBend.w != 0.) w.x += bow(w.z - uBow.z); gl_Position = projectionMatrix * viewMatrix * w;
      // Marks lie on their wall as if they were a four-hundredth of the way nearer, from whatever side. (The card's own offset grows with the slant: seen edge on, a patch of sun came through the wall before it as a bright line)
      #ifdef MARK
      gl_Position.z += projectionMatrix[3][2] * .0025;
      #endif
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
  // A stairwell is always built the same way: landing at the door, one flight up along one side to a half landing, the next
  // one back along the other side. A round lamp hangs over every landing and a small one is fixed over every half landing,
  // and whatever a point in there can see of them follows from which two flights it is between
  const WELL = /* glsl */`
    vec2 wellSees(float n, vec2 w) { float c = cellAt(w, n).a - 101.; return n < 0. || n > 7. || c < -.5 || c > 15.5 ? vec2(0.) : vec2(1., c > 7.5 ? 0. : 1.); }   // does storey n of the well have its round lamp, and its small one
    float wellLamp(vec3 p, vec3 n, vec3 l, float down) { vec3 d = l - p; float r = dot(d, d), i = inversesqrt(r); return max(dot(n, d) * i + .10, 0.) / 1.10 * (down > 0. ? max(d.y * i, .0) : 1.) / (r + mix(.8, 1.5, down)); }
    vec4 wellLight(vec3 P, vec3 Nb, vec3 N, float s) {     // rgb: light of the two lamps; a: 0 if this is no stairwell
      vec2 w = P.xz + N.xz * .22; float code = cellAt(w, s).a - 101.; if (code < -.5 || code > 15.5) return vec4(0.);
      int b = int(code + .5); bool ax = (b & 1) > 0, flip = (b & 2) > 0; vec2 o = floor(w / ${f(CELL)}) * ${f(CELL)}, q = P.xz - o; float u = ax ? q.y : q.x, v = ax ? q.x : q.y; if (flip) u = ${f(CELL)} - u; if ((b & 4) > 0) u += ${f(CELL)};
      vec3 p = vec3(u, P.y, v), n = vec3((ax ? Nb.z : Nb.x) * (flip ? -1. : 1.), Nb.y, ax ? Nb.x : Nb.z); float up = min(max(u - 1.8, 0.) * .6, 2.7), y = P.y + N.y * .3, n0 = ax ? N.x : N.z;
      float a = floor((y - up) / RISE), c = floor((y + up) / RISE) - 1., side = v + n0 * .1, m = u > 1.75 && u < 6.35 ? step(1.8, side) : smoothstep(1.3, 2.3, v); vec2 L = vec2(0.);
      if ((b & 8) > 0) { if (u > 1.8) a = min(a, s - 1.); c = min(c, s - 1.); }   // over the last landing there are no further flights
      for (int i = 0; i < 2; i++) {                        // the side of the lower flight, then that of the upper one
        float g = i == 0 ? 1. - m : m; if (g < .004) continue; float k = i == 0 ? a : c, j = i == 0 ? a : c + 1.; vec2 h = wellSees(j, w), e = wellSees(k, w);
        L += g * vec2(h.x * (h.y > 0. ? wellLamp(p, n, vec3(.9, j * RISE + 4.86, 1.8), 1.) : wellLamp(p, n, vec3(.9, j * RISE + 2.76, 1.8), 1.) * .42), e.y * wellLamp(p, n, vec3(6.90, k * RISE + 4.55, 1.8), 0.));
        if (i == 0 && u > 1.8) { vec2 z = wellSees(a + 1., w); if (z.x > z.y) { vec3 l = vec3(.9, (a + 1.) * RISE + 2.76, 1.8); float over = mix(l.y, p.y, .9 / max(u - .9, .9)) - (a + 1.) * RISE; L.x += g * .42 * wellLamp(p, n, l, 1.) * smoothstep(.75, 1.2, over); } }   // so its lamp shines down over the railing
      }
      L *= vec2(12.5, 4.2); L /= 1. + L * vec2(.10, .34); return vec4(vec3(1., .87, .64) * L.x + vec3(1., .80, .52) * L.y, 1.);
    }
  `;
  const ENDLESS = /* glsl */`
    // The ceiling of the sea, lamp after lamp to the horizon, beyond everything that has been built. uOpen: how high it hangs
    vec3 endless(vec3 V) {
      if (V.y < .0006) return uSeaFar; float t = (uOpen - uCam.y) / V.y; vec2 q = uCam.xz + V.xz * t, w = clamp(fwidth(q) * .5, .01, 30.), d = abs(fract(q / ${f(CELL)}) - .5) * ${f(CELL)}, m = mix(clamp((.6 + w - d) / (2. * w), 0., 1.) * min(vec2(1.), .6 / w), vec2(.3333), smoothstep(1.2, 3.6, w));
      vec4 l = place(${f(Z.SEA, 1)}, 3); float el = 3.75 * mix(uPower, 1., l.a); vec3 c = vec3(.325, .352, .371) * el * .62 + l.rgb * vec3(.74, .97, 1.) * m.x * m.y * uPower; return mix(uSeaFar * .92, c, exp(-pow(t * .0052, 1.15)));
    }
    // What lies ahead takes over from the last thing that was built
    vec3 onward(vec3 col, vec4 fz, float d, float e, vec3 V) { float f = 1. - exp(-pow(d * fz.a, 1.35)); return mix(mix(col, fz.rgb * min(e * .85, 5.), f * .62), endless(V), smoothstep(uEdge * .42, uEdge * .86, d)); }
  `;
  // The wall round the playground is a picture of more lawn: rows of the very same grass, one behind the other, each found
  // where the line of sight passes over it, so that the real lawn seems to go on. From high up one looks between the rows
  const LAWN = /* glsl */`
    uniform sampler2D tBlade; uniform sampler2DArray tAlb;
    vec3 lawnBehind(vec3 V, float base) {
      float eye = uCam.y - base, t = eye / -V.y, dist = t; vec3 G = uCam + V * t; bool ax = abs(V.x) - abs(V.z) + (textureLod(tNoise, G.xz * .16, 0.).b - .5) * 1.5 * max(abs(V.x), abs(V.z)) * smoothstep(60., 20., t) > 0.;   /* rows across the one way or the other: along the diagonal in patches, or they turned a corner there */ float c = ax ? uCam.x : uCam.z, g = ax ? G.x : G.z, l = ax ? uCam.z : uCam.x, m = ax ? G.z : G.x, D = max(abs(g - c), .01), s = sign(g - c), H = .25, sp = .27 * exp2(floor(log2(max(D / 5., 1.)))), first = floor((c * s + D * (1. - H / max(eye, .3))) / sp) + 1.;
      vec3 sun = vec3(2.54, 2.29, 1.77) * uBeam + vec3(1.03, 1.28, 1.66) * uDome, col = vec3(0.); float open = 1., lod = log2(max(t * .85, .5)) - 1.; float patchy = texture(tNoise, G.xz * .035).r, dry = smoothstep(.60, .82, texture(tNoise, G.xz * .11 + .4).b) * .30; vec3 leaf = vec3(.634, .713, .616) * mix(.93, 1.09, smoothstep(5., 10., t)) * mix(mix(vec3(.158, .240, .038), vec3(.236, .322, .062), patchy), vec3(.32, .28, .12), dry) * sun;
      for (int i = -1; i < 8; i++) {
        float r = (first + float(i)) * sp, k = (r - c * s) / D; r += (texture(tNoise, vec2((l + (m - l) * k) * .061, r * .37)).b - .5) * sp * 2.6; k = (r - c * s) / D; if (open < .04) break; if (k > 1. || k < .02) continue; float v = eye * (1. - k) / H, u = l + (m - l) * k; vec3 q = h3(vec2(first + float(i), ax ? 3. : 11.)); v /= .80 + .35 * texture(tNoise, vec2(u * .13, q.x)).b; if (v > 1.) continue;
        vec4 b = textureLod(tBlade, vec2(u * .52 + q.y, 1. - v), max(lod, 0.)); float a = clamp(b.a * 1.25, 0., 1.) * (1. - .92 * smoothstep(.10, .34, -V.y)); col += open * a * leaf * (.86 + .28 * q.z) * mix(vec3(1.), vec3(1.45, 1.10, 1.5), b.g) * mix(b.r * 2., .98, .40) * mix(.50, 1.24, v); open *= 1. - a;
      }
      float tops = texture(tAlb, vec3(G.xz * .6667, ${f(T.TURF, 1)})).g * 6.2 + texture(tAlb, vec3(G.zx * .43 + .3, ${f(T.TURF, 1)})).g * 3.4; tops *= .30 + .78 * tops;   // looking down there are no rows, but the lawn seen from above, blade by blade
      col += open * leaf * mix(.24 + .40 * texture(tNoise, G.xz * .9).b, (.32 + .98 * tops) * (.72 + .56 * texture(tNoise, G.xz * .23).b), smoothstep(.10, .34, -V.y)); col *= 1. + (texture(tNoise, G.xz * 1.35).b - .5) * 1.1 * (1. - smoothstep(9., 22., t)); col *= mix(.035, 1., uPower); return mix(col, horizon(V) * mix(.08, 1., uPower), 1. - exp(-pow(dist * .0066, 2.)));
    }
  `;
  // White lacquer mirrors the wall across the room. Nobody could tell which wall that is, so it is made up: bay after bay,
  // some with the sun on them, dark lines where the pilasters are, candles between
  const LACQUER = /* glsl */`
    vec3 lacquer(vec3 P, vec3 N, vec3 R, float s, float y, vec3 E) {
      bool ax = abs(N.x) > abs(N.z); float away = max(dot(R, N), .05), run = min(3.1 / away, 26.); vec3 q = P + R * run; float a = ax ? q.z : q.x, wide = min(fwidth(a), 6.), side = ax ? sign(N.x) : sign(N.z), c = floor(a / 3.6), u = a - (c + .5) * 3.6, soft = .05 + run * .012 + wide * .8;
      float h = mix(h1(vec2(c * 3.7 + side * 11., s * 5.3 + floor((ax ? P.x : P.z) / 3.6 + .5) * 7.1)), .60, smoothstep(.5, 2.2, wide));   // on curves too tight for it, the average of all bays
      float line = smoothstep(soft + .10, .02, abs(abs(u) - 1.40)) * .46 + smoothstep(soft + .06, .0, abs(abs(u) - .62)) * .24, high = q.y - y, arch = smoothstep(soft, -soft, abs(u) - .58) * smoothstep(3.3 + soft, 2.1 - soft, high) * (.35 + .65 * smoothstep(-.6, 1.3, high));
      vec3 col = E * vec3(.80, .785, .72) * (1. - line) * (.72 + .30 * smoothstep(-1., 3., high)); if (h > .52) col += vec3(6.4, 5.8, 4.1) * arch * (.55 + .9 * (h - .52)) * mix(uPower, 1., .7); float k = abs(a / 3.6 - floor(a / 3.6 + .5)) * 3.6;
      return col + vec3(2.6, 1.7, .75) * exp(-(k * k / (.02 + soft * soft * 2.) + (high - 2.25) * (high - 2.25) / .06)) * uPower;
    }
  `;
  // Above the skylight of the cavern: nothing is built there, the pane is a window. The line of sight goes on upwards past white
  // columns and two galleries, whose brinks wind like that of the skylight itself, to a bright and uneven sky
  const ATRIUM = /* glsl */`
    vec3 atrium(vec3 P, vec3 V, float s, float far) {
      vec3 col = mix(vec3(.62, .70, .82), vec3(1.), smoothstep(.30, .60, textureLod(tNoise, P.xz * .055 + V.xz * .10, 1.).r)); vec2 d = V.xz / max(V.y, .12); float run = max(length(d), 1e-3), soft = .02 + far * .003, thin = smoothstep(4.2, 2.6, run); vec2 n = d / run, x = vec2(-n.y, n.x);
      for (int i = 1; i >= 0; i--) {                       // from the top down: a gallery, then the columns that carry it
        float h = i > 0 ? 6.4 : 3.0, g = gapAt(P.xz + d * h + (i > 0 ? vec2(-1.1, 1.3) : vec2(1.0, -.8)), s) - (i > 0 ? .10 : .45);
        vec3 slab = mix(i > 0 ? vec3(.46, .56, .66) : vec3(.25, .33, .41), vec3(.98), smoothstep(.42, .30, g)); col = mix(col, slab, smoothstep(-soft, soft, g));
        for (int j = 0; j < 3; j++) {
          vec2 c = (floor((P.xz + d * (h - .45 - 1.05 * float(j))) / 2.6) + .5) * 2.6; vec3 lot = h3(c * 1.7); c += (lot.xy - .5) * 1.5; vec2 m = c - P.xz; float at = dot(m, n) / run, off = dot(m, x) / (i > 0 ? .17 : .24), a = thin * smoothstep(1. + soft * 4., 1. - soft * 4., abs(off)) * step(h - 3.4, at) * step(at, h) * step(.42, lot.z);
          col = mix(col, vec3(1., 1.02, 1.04) * (.48 + .60 * smoothstep(-1., .6, off)), a);
        }
      }
      return mix(col, vec3(.72, .78, .85), smoothstep(16., 50., far) * .7);
    }
  `;
  // The twelve nearest street lamps: what they throw on something at P that faces N, and how they gleam in it if it is wet, long streaks along the line of sight. Those further off come from the map of the ground
  const LAMPS = /* glsl */`
    uniform vec4 uLamps[12];
    vec3 lamps(vec3 P, vec3 N, vec3 R, float dist, float s, out vec3 gleam) {
      float e = 0., g = 0., r = length(R.xz) + 1e-3;
      for (int i = 0; i < 12; i++) { vec3 L = uLamps[i].xyz - P; float d = dot(L, L) + .3, l = sqrt(d), h = length(L.xz) + .01, ax = (R.x * L.z - R.z * L.x) / (h * r), ay = abs(R.y) / r - L.y / h; e += uLamps[i].w * max(L.y, 0.) / (l * d) * (.22 + .78 * max(dot(N, L) / l, 0.)); g += uLamps[i].w * step(0., dot(R.xz, L.xz)) * exp(-ax * ax * 420. - ay * ay * 3.5) / (1. + .004 * d); }
      gleam = SODIUM * 2.6 * g; float far_ = smoothstep(16., 28., dist); if (far_ > 0.) e = mix(e * 21., town(bedAt(P.xz + N.xz * .5, s)).y * (.35 + .65 * max(N.y, 0.)) * smoothstep(5.3, 1.6, P.y - s * RISE), far_); else e *= 21.; return SODIUM * min(e, 1.15);
    }
  `;
  // Lightning: the clouds light up from within, most of all round the spot where it is, and now and then one sees the bolt itself, low over the hills. uBolt: which way, x z; what sort of path; how much of the bolt shows.
  // Only in the programs that paint the sky itself: every program that knows it takes longer to make, and Firefox makes them all before it opens
  const BOLT = /* glsl */`
    vec3 flash(vec3 d) {
      vec3 c = vec3(0.); if (uWx.w < .001) return c;
      vec2 h = normalize(d.xz + 1e-4); float off = acos(clamp(dot(h, uBolt.xy), -1., 1.)), side = off * sign(h.x * uBolt.y - h.y * uBolt.x), y = d.y; vec2 p = d.xz / (max(y, 0.) + .16) * .11 + uTime * vec2(.0016, .0009); vec4 q = textureLod(tNoise, p * 1.6, 0.); float n = q.r * .62 + q.b * .38;
      c += vec3(.46, .56, .86) * uWx.w * (.10 + 1.1 * smoothstep(.30, .72, n)) * (.16 + 1.35 * exp(-off * off * 2.2 - y * y * 3.5)) * smoothstep(-.03, .02, y);
      if (uBolt.w > 0. && y < .50) { float w = (textureLod(tNoise, vec2(y * .55, uBolt.z), 0.).r - .5) * .42 + (textureLod(tNoise, vec2(y * 2.6, uBolt.z + .37), 0.).r - .5) * .09, e = abs(side - w), b = abs(side - w - (.34 - y) * (.35 + .5 * fract(uBolt.z * 7.)) - (textureLod(tNoise, vec2(y * 3.1, uBolt.z + .71), 0.).r - .5) * .10); c += vec3(.80, .88, 1.) * uWx.w * uBolt.w * smoothstep(.50, .34, y) * (9. * smoothstep(.0034, .0008, e) + .55 * exp(-e * 42.) + step(y, .34) * smoothstep(.10, .20, y) * 3.5 * smoothstep(.0026, .0006, b)); }
      return c;
    }
  `;
  const surfFS = COMMON + ENDLESS + LAWN + WELL + LACQUER + ATRIUM + LAMPS + BOLT + /* glsl */`
    uniform vec4 uRide, uLead; uniform float uGlare; uniform vec4 uGlim; uniform sampler2DArray tNrm; uniform sampler2D tRefl; uniform mat4 uReflM; uniform float uReflOn, uWide; uniform int uPass;
    centroid in vec3 vP; centroid in vec3 vN; in vec2 vUV, vSpan; centroid in vec4 vTint; flat in float vSight; flat in vec4 vAux, vFog, vAbs, vSca, vLamp, vEtc, vTile, vMat, vWal; flat in vec2 vS;
    layout(location = 0) out vec4 outC;
    // The light that the water between the eye and a point len metres along V throws back from the lamp on the bottom of a pit
    vec3 halo(vec3 V, float len, vec3 ab) { vec3 q = uCam - uGlim.xyz; float b = dot(q, V), a = dot(q, q), h = sqrt(max(a - b * b, .09)); return vec3(.030, .098, .108) * uGlim.w * .55 * (atan((len + b) / h) - atan(b / h)) / h * exp(-max(sqrt(a) - 1., 0.) * ab); }

    // What the windows of the public offices look out on: a city without end, three rows of towers, pale in the haze by day, by night with somebody still at work here and there. It is infinitely far away, so it goes by the direction alone
    vec3 city(vec3 D, bool dark) {
      float az = atan(D.x, D.z), el = D.y / max(length(D.xz), .05); vec3 c = dark ? mix(vec3(.150, .088, .052), vec3(.010, .015, .042), smoothstep(-.02, .34, el)) : mix(vec3(4.4, 4.5, 4.55), vec3(3.7, 4.5, 5.6), smoothstep(.02, .55, el));
      c = mix(c, dark ? vec3(.020, .016, .014) : vec3(2.5, 2.6, 2.55), smoothstep(.004, -.012, el));
      for (int i = 0; i < 3; i++) {
        float f = float(i), w = .030 + .019 * f, q = az / w + f * 3.7, id = floor(q), u = fract(q) - .5; vec3 h = h3(vec2(id, f * 13. + 5.)); float top = .012 - .022 * f + (.120 + .035 * f) * h.x * h.x + .02 * h.y, side = .34 + .15 * h.z, in_ = smoothstep(side + .02, side - .02, abs(u)) * smoothstep(top + .0008, top - .0008, el);
        vec2 g = vec2(u * w, el) / (vec2(.0042, .0058) + vec2(.0016, .0022) * f), k = floor(g), t = abs(fract(g) - .5); float pane = step(t.x, .30) * step(t.y, .27) * step(abs(u), side - .04) * step(el, top - .004); vec3 e = h3(vec2(k.x + id * 17., k.y + f * 31. + 200.));
        vec3 body = dark ? vec3(.0085, .0090, .0125) * (3. - f) : mix(vec3(3.30, 3.48, 3.62), vec3(1.05, 1.17, 1.22), f * .5) * (.93 + .14 * h.y) * (1. - pane * (.05 + .05 * f));
        if (dark) body += pane * step(e.x, .10 + .22 * h.y) * mix(vec3(1.0, .66, .32), vec3(.72, .86, 1.), step(.72, e.y)) * (.25 + .75 * e.z) * (.55 + .30 * f);
        c = mix(c, body, in_); if (dark && h.x > .86) c += vec3(1.6, .06, .03) * smoothstep(.0022, .0008, length(vec2(u * w, el - top - .004))) * smoothstep(-.2, .6, sin(uTime * 1.9 + h.z * 6.));      // the red lamp on the highest ones
      }
      return c;
    }

    void main() {
      vec3 P = vP, N = normalize(vN), V = P - uCam; float dist = length(V); V /= dist; if (!gl_FrontFacing) N = -N;
      int layer = int(vAux.x + .5), code = int(vAux.z + .5), mode = code & 15, tall = code >> 4, zone = int(vAux.w + .5); bool loose = mode == 13; if (loose) mode = 5;     // 13: indoors like 5, but standing free in the room (furniture.js)
      bool office = zone == ${Z.BUREAU} || zone == ${Z.METRO} || zone == ${Z.TERMINAL}; float glow = vAux.y / 32., s = vS.x, base = s * RISE, W = base + vEtc.w;
      if (uPass == 1 && P.y < uMirY - (abs(N.y) < .5 ? .09 + dist * .03 : .012)) discard;   // walls go on a little way below the water, or the ripples would find the room behind them
      if (mode == 2) { float g = gapAt(P.xz, s); if (g < -.45 || (g < .45 && gapFine(P.xz, s) < -.025)) discard; }
      bool deep = uCamW > uCam.y, sunk = tall != 2 && P.y < W - .001 + (deep ? swell(P.xz).y * vEtc.x + .03 + min(dist * .010, .34) : 0.), wall = abs(N.y) < .7;   // deep: the camera is under water. Far off the sheet of water is coarser than the swell itself, so there a little more of a wall counts as wet
      vec2 at = P.xz + N.xz * .22; float natural = vLamp.w;

      float shade = vTint.a; vec3 hue = vTint.rgb; vec2 uv = vUV;
      if (uPass == 1 && (zone == ${Z.SEA} || zone == ${Z.FLOOD}) && N.y < -.9) { outC = vec4(0.); return; }
      if (layer == ${T.SKY}) {
        bool high = zone == ${Z.WHITE};                     // the windows of the white corridors look out from above the clouds, as in the film
        if (glow > 0. || V.y > -.004 || high) { float up = V.y * .8 + .15; vec3 c = sky(high ? normalize(vec3(V.x, max(up, .095), V.z)) : V); if (uWx.y > 0. && !high) c += stars(V) * uWx.y * (1. - min(uWx.x * 1.2, 1.)); if (!high) c += flash(V); if (high) {
            vec2 q = V.xz / (max(V.y * .95 + .21, 0.) + .06); float n = texture(tNoise, q * vec2(.060, .074) + uTime * .0005).r * .56 + texture(tNoise, q * vec2(.19, .23) + .3).b * .44, low_ = .034 * smoothstep(.34, .0, V.y), edge_ = smoothstep(.465 + low_, .575 + low_, n);   // broken sheets of cloud, bright where they are thin and grey in the middle. From the far end of a corridor one sees blue between them as well (video3 025s)
            c = mix(c * vec3(.50, .74, .88), mix(vec3(2.9, 2.95, 2.9), vec3(.86, 1.10, 1.38), smoothstep(.53, .64, n)), edge_ * .94); c = mix(c, vec3(2.5, 2.9, 3.3), smoothstep(.10, -.08, up) * .60) * .84; } if (glow > 0.) c = c * 1.15 * glow + .05; outC = vec4(c, 1.); return; }
        outC = vec4(lawnBehind(V, uWide > -1e4 ? uWide : base), 1.); return;
      }

      // ---- the material
      vec3 alb; vec2 nm = vec2(0.), gz = vec2(0.); float rough, joint = 0., near = 1., rep = vS.y;
      if (layer < 16 || layer == ${T.WOOD}) {
        float leaf = layer == ${T.WOOD} ? 16. : float(layer);
        if (layer == ${T.TURF}) rep = ${(1/1.5).toFixed(4)}; uv *= rep; if (layer == ${T.PAINT} && glow > 0.) uv = P.xz;
        vec4 n;
        if (layer == ${T.WOOD} && vUV.x > 50.) {              // floorboards: every one cut from another part of the wood, a little lighter or darker than the next, with a dark gap between them
          vec2 b = vUV - vec2(100., 0.), wd = fwidth(vUV), gx = dFdx(uv), gy = dFdy(uv); float row = floor(b.y / .145), run = b.x / 2.1 + fract(row * .618) * 5.; vec3 id = h3(vec2(row, floor(run))); vec2 q = (b + id.xy * 7.) * rep, far = vec2(.5 - abs(fract(run) - .5), .5 - abs(fract(b.y / .145) - .5)) * vec2(2.1, .145);
          n = textureGrad(tNrm, vec3(q, leaf), gx, gy); alb = textureGrad(tAlb, vec3(q, leaf), gx, gy).rgb * (.80 + .36 * id.z); vec2 gap = (1. - smoothstep(vec2(.0012), .0012 + wd * 1.1, far)) * min(vec2(1.), .0035 / wd); alb *= 1. - .72 * max(gap.x, gap.y);
        } else { n = texture(tNrm, vec3(uv, leaf)); alb = texture(tAlb, vec3(uv, leaf)).rgb; }
        nm = n.xy * 2. - 1.; rough = n.z; if (mode == 4) { alb = vec3(.86); nm = vec2(0.); }
        if (layer == ${T.TURF}) { vec3 b = texture(tAlb, vec3(uv * .37 + .3, float(layer))).rgb; alb = mix(alb, b, .4) * (.72 + .62 * texture(tNoise, P.xz * .021).r) * (.86 + .3 * texture(tNoise, P.xz * .13).b); alb *= vec3(.739, .774, .686); float bare = smoothstep(uTurf * .55, uTurf * .95, dist); alb = mix(alb * mix(.80, 1., bare), vec3(.091, .146, .023) * (.80 + .42 * texture(tNoise, P.xz * .021).r) * mix(clamp(b.g * 14., .5, 1.7), 1., bare), max(bare, smoothstep(2.5, 7., dist) * .75) * .70 + .28); }
        if (layer == ${T.STONE} && vUV.x > 250.) {           // bricks, 21.5 by 6.5 cm, every second course half a brick further on, in mortar
          vec2 b = vUV - vec2(500., 0.), wd = max(fwidth(vUV), 1e-5), cell = vec2(.225, .075); float row = floor(b.y / cell.y); b.x += .5 * cell.x * mod(row, 2.); vec2 c = fract(b / cell) - .5, far = (.5 - abs(c)) * cell; vec3 id = h3(vec2(floor(b.x / cell.x), row) + 3.);
          vec2 gap = (1. - smoothstep(vec2(.0025), .0045 + wd, far)) * min(vec2(1.), .008 / wd); float j = max(gap.x, gap.y), l = lum(hue), raw = smoothstep(.85, .55, l); alb = mix(alb * mix(vec3(.95 + .05 * id.x), (.74 + .44 * id.x) * mix(vec3(1.10, .94, .86), vec3(.92, 1.02, 1.08), id.y), raw), mix(vec3(.80), vec3(l * 1.02 + .02) / max(hue, .03), raw), j);   // painted ones are all of one colour, the mortar with them
          nm = nm * .7 + sign(c) * gap * .55; rough = .85;
        }
        if (layer == ${T.MARBLE} && vUV.x > 50.) {
          float turns = vUV.x - 100., ok = 1. - smoothstep(2.6, 4.6, fwidth(vUV.x) / max(length(fwidth(P)), 1e-4)); vec4 m = texture(tNrm, vec3(P.xy * .5 + P.z * .3, float(layer))); alb = texture(tAlb, vec3(P.xy * .5 + P.z * .3, float(layer))).rgb; rough = m.z;
          float ph = (turns + (texture(tNoise, vec2(vUV.y * .22, turns * .31)).r - .5) * .34) * 6.2832 * 7.5, ridge = .5 + .5 * cos(ph), fine = 1. - smoothstep(.25, 1.2, fwidth(ph)); nm = vec2(sin(ph) * 1.1 * ok * fine, 0.); alb *= mix(vec3(1.), mix(vec3(.56, .48, .40), vec3(1.05), smoothstep(.0, .70, ridge)), ok * mix(.45, 1., fine));
        }
      } else {
        vec2 wide = fwidth(uv);
        if (zone == ${Z.CAVE} && layer == ${T.TILE} && N.y < -.02) {      // where a column opens out its tiles would be drawn out with it, and the joints into black rays: more tiles go round instead
          vec3 e1 = dFdx(P), e2 = dFdy(P); vec2 t1 = dFdx(uv), t2 = dFdy(uv); float det = t1.x * t2.y - t2.x * t1.y; if (abs(det) > 1e-12) { float more = exp2(clamp(floor(log2(max(length((e1 * t2.y - e2 * t1.y) / det), 1.)) + .5), 0., 3.)); uv.x *= more; wide.x *= more; }
        }
        vec2 q = uv / vTile.xy, w = max(wide / vTile.xy, 1e-5); q.x += vTile.w * mod(floor(q.y), 2.);
        vec2 id = floor(q), c = q - id - .5, k = vTile.z * (office && lum(hue) < .8 ? 1. : 2.) / vTile.xy, g = q + .5 * k, a = g + .5 * w, b = g - .5 * w, cov = clamp((floor(a) * k + min(fract(a), k) - floor(b) * k - min(fract(b), k)) / w, 0., 1.);
        joint = 1. - (1. - cov.x) * (1. - cov.y); near = 1. - smoothstep(.12, .7, max(w.x, w.y)); vec3 r = h3(id + float(layer) * 17.3);
        alb = vec3(1. + (r.x - .5) * vMat.w * near); rough = vMat.x; vec2 e = 2. * c; nm = e * e * e * vMat.y + (r.yz - .5) * vMat.z * 2.;
        if (layer == ${T.BATH} && zone == ${Z.SEA}) { rough = .02; vec2 z = uv * 1.25 + r.xy * 9.; gz = (texture(tWater, z * .31).xy + texture(tWater, z.yx * .67 + r.z).xy - 1.) * vec2(.55, 1.05) + (r.yz - .5) * vec2(.16, .26); }   // the wall with the eyes: hardly one of its tiles is flat or straight, so the lamps lie on it in dashes
        else if (layer == ${T.BIG}) { vec2 z = uv * 2.6 + r.xy * 9.; gz = (texture(tWater, z * .31).xy + texture(tWater, z.yx * .77 + r.z).xy - 1.) * .20; }
        else if (layer == ${T.DECK}) { vec2 z = uv * 1.5 + r.xy * 9.; gz = (texture(tWater, z * .31).xy - .5) * .30; }
        else if (layer == ${T.CHECK}) alb *= mix(patches(id, c, max(w.x, w.y) * .7 + .09), vec3(.060, .140, .30), 1. - near);
        else if (layer == ${T.MOSAIC}) alb = mix(vec3(1.), alb * mix(vec3(.90, .98, 1.04), vec3(1.08, 1.02, .96), r.y), near);
        else if (layer == ${T.BLOCK}) { vec2 z = uv / 1.8 + r.xy * 5. * near; vec4 n = texture(tNrm, vec3(z, ${f(T.STONE, 1)})); alb *= texture(tAlb, vec3(z, ${f(T.STONE, 1)})).rgb; nm = nm * .6 + (n.xy * 2. - 1.) * .7; rough = .72; }
        alb *= mix(1., layer == ${T.DECK} && sunk ? mix(vS.y, 1., zone == ${Z.SEA} ? .12 : .55) : layer == ${T.TILE} && zone == ${Z.MEADOW} || layer == ${T.DECK} && zone == ${Z.METRO} && lum(hue) > .8 ? .62 : vS.y, joint); if (layer != ${T.BLOCK}) { gz += nm * .8 + (texture(tWater, uv * .9 + r.yz * 3.).xy - .5) * vMat.z * 3.; nm *= .45; } nm *= near * (1. - joint * .5); gz *= near; rough = mix(rough, .85, joint * near);   // in the houses the small tiles have pale joints
        if (layer == ${T.DECK} && office) {     // glazed tiles that lie flat, with a soft shine; or slabs of polished granite (the darker ones), pale, full of black and rusty grains, a few of them darker than the others
          nm *= lum(hue) < .8 ? .06 : .22; gz = (r.yz - .5) * (lum(hue) < .8 ? .005 : .016); rough = mix(.15, .85, joint * near);
          if (lum(hue) < .8) { float k_ = .25 + .75 * near; vec2 z = uv + r.xy * 7.; float g1 = texture(tAlb, vec3(z * 1.9, ${f(T.ASPHALT, 1)}), -.7).g, g2 = texture(tAlb, vec3(z.yx * 1.1 + .37, ${f(T.ASPHALT, 1)}), -.7).g; alb = (1.10 - .20 * step(.93, r.x) * near) * mix(vec3(.60, .59, .59), vec3(1.), mix(.62, smoothstep(.100, .165, g1), k_)) * mix(vec3(.80, .74, .64), vec3(1.02, 1.01, .99), mix(.62, smoothstep(.104, .150, g2), k_)) * mix(1., .42, joint); rough = .13; }
        }
      }
      if (zone == ${Z.WHITE} && layer == ${T.PAINT}) nm *= .35;
      if (mode == 4 && zone == ${Z.MEADOW}) hue = max(mix(vec3(lum(hue)), hue, 1.30), 0.);   // toys as bright as only plastic is
      if (deep && sunk && zone == ${Z.FLOOD} && lum(hue) < .02) hue = vec3(.86, .90, .92);   // the pits are painted black (build.js), for whoever looks down into them; a diver sees their tiles
      alb *= hue; if (zone == ${Z.VIOLET} && wall) alb *= mix(vec3(1.04, .88, 1.02), vec3(.88, .95, 1.05), step(0., N.x + N.z));

      // ---- lamps and lit panes
      if (glow > 7.5 && mode == 3 && (zone == ${Z.BUREAU} || zone == ${Z.TERMINAL})) { float out_ = zone == ${Z.TERMINAL} ? 0. : 1.; outC = vec4(airTo(city(uPass == 1 ? normalize(P - vec3(uCam.x, 2. * uMirY - uCam.y, uCam.z)) : V, glow > 7.8) * mix(.60, 1., out_), vec4(vFog.rgb, vFog.a * .72), dist * out_, 2.2, farOf(vAux.w, vFog, 2.2)), 1.); return; }      // the same city beyond the street of the bus terminal (city.js), where no haze of the hall lies before it
      if (glow > 0.) {
        float k = mode == 1 ? flicker(P.xz, s) : 1.; if (glow > 7.8 && zone == ${Z.WHITE}) k = 3.4 + .7 * sin(uTime * 9. + P.x * 31.) * sin(uTime * 5.3 + P.z * 17.); vec3 c = alb * glow * k * (mode == 3 ? 1. : max(uPower, .015));
        if (zone == ${Z.CAVE} && mode == 3) c *= glow > 7. ? atrium(P, V, s, dist) : vec3(.30, .35, .43);   // what lies above the skylight, and a bridge across it now and then
        if (zone == ${Z.SEA} && N.y < -.5) c *= vec3(.74, .97, 1.);   // the lamps over the sea are a little blue
        if (mode == 1) c += alb * .05; if (deep && sunk) { c = through(c, dist, vec3(.6), vAbs, zone == ${Z.FLOOD} ? vSca * exp(-max(W - mix(uCam.y, P.y, .5) - 1.5, 0.) * .24) : vSca); if (zone == ${Z.FLOOD} && P.y < W - 4.) c *= uGlim.w; }
        outC = vec4(uOpen > 0. && zone == ${Z.SEA} && N.y < -.5 ? onward(c, vFog, dist, 2.2, V) : airTo(c, vec4(vFog.rgb, vFog.a * .72), zone == ${Z.TERMINAL} && tall == 1 ? 0. : dist, 2.2, farOf(vAux.w, vFog, 2.2)), 1.); return;      // tall 1 in the terminal: the street outside by night
      }

      // ---- the baked light here
      vec2 luv = lmUV(at, s); vec4 l0 = textureLod(tLM0, luv, 0.), l1 = textureLod(tLM1, luv, 0.);
      if (tall == 1 && P.y > base) { vec2 l2 = lmUV(at, s + 1.); float f = min((P.y - base) / RISE, 1.); l0 = mix(l0, textureLod(tLM0, l2, 0.), f); l1 = mix(l1, textureLod(tLM1, l2, 0.), f); }
      vec3 E = (l0.a > .004 ? l0.rgb + l0.a * flicker(P.xz, s) * vec3(1., .92, .74) : l0.rgb) * mix(uPower, 1., natural); float el = lum(E); if (zone == ${Z.VIOLET}) E = mix(vec3(el) * vec3(.99, .94, 1.20), E, .66);
      if (zone != ${Z.CAVE} && zone != ${Z.SEA}) {          // high up in a tall hall, close to its lamps, all would be white to eyes used to the floor
        float up = P.y - (uPass == 1 ? 2. * uMirY - uCam.y : uCam.y); if (up > 2.8) { E *= mix(1., .40, smoothstep(2.8, 11., up)); el = lum(E); }
      }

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
      if (layer == ${T.BLOCK} || layer == ${T.STONE}) {        // stone has been there for a long time: stains that ran down it, and a dark damp edge along the water
        float big = texture(tNoise, bp * .11 + .2).b, run = wall ? texture(tNoise, vec2(bp.x * .31, P.y * .035 + .5)).b : .4, wet = wall && l1.b > .03 && P.y > W ? smoothstep(.40 + .30 * (big - .5), .02, P.y - W) : 0.;
        alb *= (.74 + .52 * big) * (1. - .30 * smoothstep(.52, .74, run)) * mix(vec3(1.), vec3(.40, .45, .42), wet); rough = mix(rough, .30, wet);
      }

      // ---- what has run down the walls and the columns of the garage from the ceiling
      if (zone == ${Z.GARAGE} && layer == ${T.PAINT} && abs(N.y) < .3 && P.y - base > .5) {
        float u = abs(N.x) > .5 ? P.z : P.x, n = textureLod(tNoise, vec2(u * .23 + N.x * .31 + N.z * .17, P.y * .021 + s * .37), 1.).r, fine_ = texture(tNoise, vec2(u * 1.9, P.y * .10)).b;
        alb *= mix(vec3(1.), vec3(.60, .54, .44), smoothstep(.54, .74, n + (fine_ - .5) * .16) * smoothstep(.4, 2.9, P.y - base - (fine_ - .5) * 1.6) * .62);
      }

      // ---- rain has found its way into the garage: a stain on the ceiling with rings where it has dried, and right under it a puddle in dark, damp concrete,
      // in which now and then a drop falls. At most one in every square of 9 m, never past its edge
      float pool = 0.;
      if ((zone == ${Z.GARAGE} || zone == ${Z.BUREAU} && h3(floor(P.xz / 57.6) * 1.3 + s * 7.1 + 40.).x < .16) && abs(N.y) > .995 && (N.y < 0. ? P.y - base > 2.9 : P.y - base < .02)) {      // and into one sector of the offices in six
        vec2 c = floor(P.xz / 9.); vec3 h = h3(c + s * vec2(31.7, 17.9)), e = h3(c * 1.7 + s * 5.3 + 91.);
        if (h.x < .52) {
          vec2 d = P.xz - (c + .37 + .26 * h.yz) * 9.; float R = mix(.70, 2.15, e.x * sqrt(e.x)), l = max(length(d), 1e-3), t = e.y * 6.283; vec2 q = vec2(d.x * cos(t) + d.y * sin(t), (d.y * cos(t) - d.x * sin(t)) * 1.55);
          float n1 = textureLod(tNoise, P.xz * .067 + s * .13, 2.).r - .52, n2 = texture(tNoise, P.xz * .23).b - .48, a = length(q) / R + n1 * 2.6 + n2 * .22;
          if (N.y < 0.) { a = l / (R * .55) + n1 * 3.4 + n2 * .5;
            // each time it dried the water left a tide mark: sharp on its outer side, fading inwards; the later ones smaller and of another shape. In the middle a crust of lime
            float n3 = textureLod(tNoise, P.zx * .11 + s * .29 + .5, 1.).b - .48, b = a + n3 * .9, f_ = texture(tNoise, P.xz * 1.7).r - .5; vec3 m_ = vec3(a, b, a - n3 * 1.3) - vec3(1., .74, .47), z_ = smoothstep(vec3(.03), vec3(-.03), m_ + f_ * .035) * exp(min(m_, 0.) * vec3(5.5, 7., 9.));
            float k = dot(z_, vec3(.50, .38, .34)) * (.75 + f_ * .9) + .13 * smoothstep(1., .6, a) + .10 * smoothstep(1.5, .98, a) * step(1., a); alb *= mix(vec3(1.), vec3(.50, .385, .25), clamp(k, 0., .85)); alb = mix(alb, vec3(.80, .79, .74), smoothstep(.20, .07, a + f_ * .10) * .65); }
          else {
            pool = smoothstep(1.02, .97, a); alb *= mix(1., .56, smoothstep(1.40, 1.04, a)) * mix(1., .66, pool); rough = mix(rough, .02, min(pool * 5., 1.)); Ng = normalize(mix(Ng, N, pool));
            if (e.z < .55 && l < 1.3 && dist < 18.) {      // a ring that runs outwards from each drop
              float age = fract(uTime * mix(.18, .55, h.y) + h.z) / mix(.18, .55, h.y), r = age * .46; Ng = normalize(Ng + vec3(d.x, 0., d.y) / l * sin((l - r) * 58.) * exp(-abs(l - r) * 9. - age * 1.3) * .17 * pool * smoothstep(1.3, .8, l));
            }
          }
        }
      }

      if (zone == ${Z.BUREAU} && layer == ${T.PAINT} && N.y > .99 && P.y - base < .02) { pool = max(pool, .56); rough = min(rough, .10); Ng = normalize(mix(Ng, N, .8)); alb *= .90 + .20 * texture(tNoise, P.xz * .017).r; }      // a floor of polished resin

      // ---- how the light falls
      vec3 light, gleam = vec3(0.), Ld = vec3(l1.x, 0., l1.y); float hl = min(length(Ld), 1.); Ld.y = sqrt(max(.08, 1. - hl * hl)); Ld = normalize(Ld);
      float nl = dot(Nb, Ld), ht = max(vSpan.y - P.y, 0.), hb = max(P.y - vSpan.x, 0.), k, ao = 1.;
      if (zone == ${Z.MEADOW}) {
        bool under = P.y < base - .03; float nd = max(dot(Nb, uSun), 0.); if (layer == ${T.TURF}) nd = nd * .75 + .18; light = vec3(4.1, 3.7, 2.85) * uBeam * nd * shade + vec3(1.15, 1.42, 1.85) * uDome * (.62 + .38 * Nb.y) * (.4 + .6 * mix(shade, 1., uWx.x * .6)) + vec3(.47, .52, .29) * uTone * max(.4 - Nb.y, 0.);
        if (mode == 4) light = vec3(5.3, 4.9, 4.1) * uBeam * clamp((dot(Nb, uSun) + .06) / 1.06, 0., 1.) + vec3(.78, .92, 1.16) * uDome * (.58 + .42 * Nb.y) + vec3(.36, .52, .15) * uTone * (.5 - .5 * Nb.y); else if (mode == 5) { vec3 q = mix(uTone, uDome * .8, uWx.x); light = mix(vec3(3.95, 3.62, 3.05), vec3(3.40, 3.55, 3.65), smoothstep(.15, .7, shade)) * (.80 + .20 * Nb.y) * (shade * q + (under ? (vSpan.x - base) * max(vec3(1.) - q, 0.) : vec3(0.))); }      // under: in a cellar, where the bulb burns whatever the weather; vSpan.x: how much of the light there is its own (streets.js, where it also gets its colour)
        if (uWx.y > 0.) { float rim_ = mode == 5 && !loose ? max(town(bedAt(P.xz + .17, s)).x, town(bedAt(P.xz - .17, s)).x) : 0.; light += uWx.y * (mode == 5 ? vec3(2.5, 1.80, 1.00) * (under ? 0. : town(bedAt(P.xz + (loose ? vec2(0.) : N.xz * .5), s)).y) * (.45 + .55 * shade) * (.78 + .22 * Nb.y) * mix(1., .16, rim_) : lamps(P, Nb, reflect(V, normalize(mix(Nb, N, .8))), dist, s, gleam)); }   // rim_: the frames of windows and doors, seen from outside, only catch a little of it
        light *= mix(.035, 1., uPower); E = light; el = lum(E);   // 5: a room lit only by its windows
      } else if (mode == 8) {                               // inside a car of the metro, which brings its own lamps along
        float x_ = P.x - uRide.x, q_ = .92; if (uRide.w > 0. && abs(x_) < 1.7) { vec2 a_ = vec2(-.81 - x_, 2.28 - P.y), b_ = vec2(.81 - x_, a_.y); float ra = length(a_) + .10, rb = length(b_) + .10; q_ = .36 + .28 * max(-Nb.y, 0.) + .64 * (max(dot(Nb.xy, a_) / ra * .92 + .08, 0.) / ra + max(dot(Nb.xy, b_) / rb * .92 + .08, 0.) / rb); }      // two rows of lamps from end to end
        E = vec3(1.62, 1.66, 1.60) * mix(.10, 1., uPower) * q_; el = lum(E); light = E * shade; hl = 0.;
      } else {
        float side = 1. - smoothstep(.5, .92, abs(N.y)), kw = (.66 + .86 * nl) * mix(.50, 1., 1. - exp(-ht * 1.9)), kh = N.y > 0. ? .26 + .62 * max(nl, 0.) : (.10 + .62 * l1.a) * (1. + .5 * (dot(Nb, N) - 1.) * 4.) * vEtc.y;
        k = mix(kh, kw, side); ao = mix(1., (1. - .34 * exp(-hb * 5.)) * (1. - .16 * exp(-ht * 5.)), side);
        if (mode == 4) k *= .66 + .40 * N.y; k = max(k, zone == ${Z.CAVE} ? .26 : zone == ${Z.WHITE} && N.y < -.12 && (N.y > -.99 || vSpan.y - P.y > .3) ? .46 : .06); light = E * k * ao * shade; if (zone == ${Z.CAVE}) light *= pow(clamp(lum(light) / 2.1, .16, 1.), .36); if (zone == ${Z.CAVE} && wall) light += vec3(1.75, 1.95, 2.10) * smoothstep(-.15, .55, P.y - vSpan.y) * (.62 + .38 * N.x + .30 * N.z);   // the rim of the skylight stands in the light itself
        if (side > .5 && (zone == ${Z.YELLOW} || zone == ${Z.FLOOD})) {      // the light was worked out near the floor; higher up the pool under each lamp is narrower, a scallop on the wall
          vec2 dir = abs(N.x) > abs(N.z) ? vec2(0., 1.) : vec2(1., 0.); vec4 c0 = cellAt(at, s); float roof = c0.b * .025, lat = (fract(dot(at, dir) / ${f(CELL)}) - .5) * ${f(CELL)};
          if (roof > 1. && P.y > base) {
            vec3 lamps = vec3(c0.r, cellAt(at - dir * ${f(CELL)}, s).r, cellAt(at + dir * ${f(CELL)}, s).r) + .5, l2 = vec3(lat, lat + ${f(CELL)}, lat - ${f(CELL)}); l2 *= l2; float high = max(roof - (P.y - base), .15), low = roof - .5, near_ = 2.56 + high * high, far_ = 2.56 + low * low;
            vec3 u = 1. / ((near_ + l2) * (near_ + l2)), d = 1. / ((far_ + l2) * (far_ + l2)); light *= mix(1., dot(lamps, u) / dot(lamps, d) * near_ * near_ / (far_ * far_), (1. - l1.a) * .9);
          }
        }
        if (uRide.w > 0. && (zone == ${Z.METRO} || zone == ${Z.TERMINAL}) && s < .5) {  // what falls out of the windows of the nearest train and runs along the walls with it. uRide: its middle (x, z), half its length, how strong
          float a = abs(P.x - uRide.x) - 1.45, b = uRide.z - abs(P.z - uRide.y); if (a > -.05 && a < 6. && b > -2.) light += vec3(.95, .98, .92) * uRide.w * smoothstep(-2., 1., b) * exp(-a * .50) * smoothstep(-1.25, .8, P.y) * (1. - .85 * smoothstep(1.8, 3.2, P.y)) * (.16 + .84 * max(-sign(P.x - uRide.x) * Nb.x, 0.)) * (.66 + .34 * cos((P.z - uRide.y) * 2.618)) * shade; }
        if (uLead.z > 0. && (zone == ${Z.METRO} || zone == ${Z.TERMINAL}) && s < .5) {
          vec3 q = vec3(uLead.w, .40, uLead.x) - P; float f = -q.z * uLead.y; if (f > .3 && f < 75. && abs(q.x) < 6.) { float r = length(q); light += vec3(1., .96, .86) * uLead.z * (.12 + .88 * max(dot(Nb, q) / r, 0.)) * smoothstep(.55, .97, f / r) / (.10 + r * r * .0055) * smoothstep(75., 45., f) * smoothstep(6., 2.6, abs(q.x)) * shade; } }      // and what the lamps of a train throw ahead of it. uLead: where its front is, which way it goes, how bright, on which track
        if (zone == ${Z.WELL}) { vec4 q = wellLight(P, Nb, N, s); if (q.a > 0.) light = light * .30 + q.rgb * uPower * shade; }
      }

      // ---- daylight falling through the roof of the cavern
      float sun = 0., web_ = vSca.w;
      if (zone == ${Z.CAVE} && ht > .15 && tall != 2) {
        float g = gapAt(P.xz + vec2(.100, .130) * ht, s), soft = .04 + ht * .045; float nd = max(dot(Nb, wall ? vec3(.42, .72, .55) : vec3(.0987, .9868, .1283)), 0.) * (wall ? .62 : 1.); sun = smoothstep(soft, -soft, g) * nd * (.35 + .65 * nd) * smoothstep(.15, .6, el);
        light += sun * (sunk ? drowned(W - P.y) : vec3(1., .985, .93) * 7.4); web_ *= mix(.20, 1.45, smoothstep(2.6, -.5, g));                    // and the dancing web of light only where it reaches the water
      }

      // The pits of the flooded halls are black from above, as in the film. Whoever dives sees tiles down there, and the dark further below
      // ---- water light: bright threads on what is under water, and their reflection crawling over what is above
      float dep = W - P.y;
      if (sunk) {
        vec2 cp = wall ? vec2(P.x + P.z, P.y * 1.3) : P.xz; float c = zone == ${Z.CAVE} ? threads(cp + chop(cp * .5) * .35) : web(cp + chop(cp * .5) * .5); light *= exp(-dep * (.4 + .35 * dep) * vAbs.w) * dance(c, web_ * exp(-dep * .22), zone == ${Z.CAVE} ? mix(.35, 1.15, clamp(sun * 1.6, 0., 1.)) : 99.); if (zone == ${Z.FLOOD}) light *= deep ? mix(1., .80, smoothstep(1.35, 2.2, dep)) * exp(max(dep * (.4 + .35 * dep) * vAbs.w - (.44 + (dep - 2.2) * .27), 0.) * step(2.2, dep)) : mix(1., .32, smoothstep(1.35, 2.2, dep)) * (1. - .93 * smoothstep(2.4, 3.0, dep)); light *= mix(vec3(1.), exp(-dep * vAbs.rgb), .7);
        if (deep && zone == ${Z.FLOOD} && uGlim.w > 0.) { vec3 l = uGlim.xyz - P; float d2 = dot(l, l), d = sqrt(d2); light += vec3(.86, 1., .97) * uGlim.w * 5.5 * max(dot(N, l) / d * .8 + .2, 0.) * clamp(.35 - .65 * l.y / d, .06, 1.) / (d2 + 1.2) * exp(-d * vAbs.rgb); }   // a lamp that lies on the bottom of the pit
      } else if (l1.b * vSca.w > .02 && dist < 45.) {
        float hgt = max(-dep, 0.); vec2 cp = wall ? vec2((P.x + P.z) * .8, P.y * .55) : P.xz * .7; float c = web(cp + chop(P.xz * .5) * .3); light += E * vec3(.8, 1., 1.03) * c * l1.b * web_ * (N.y > .5 ? .05 : .22) * exp(-hgt * .16);
      }
      vec3 col = alb * light;

      // ---- shine
      float shine = 1. - rough; shine *= shine; if (layer == ${T.PAINT}) { shine = min(shine * .45 * vWal.a, .75); rough = mix(rough, .10, clamp((vWal.a - 1.) * .33, 0., 1.)); }
      if (mode == 4) { shine = .80; rough = .12; } if ((layer == ${T.PLUSH} && mode != 4) || mode == 5) shine = 0.;
      if (uPass == 0 && !sunk && shine > .15) {
        float H = vSpan.y - base > 20. ? roofAt(P.xz, s) : vSpan.y;
        vec3 R = reflect(V, Ng); float nv = clamp(max(dot(-V, Ng), .02), 0., 1.), F = (layer == ${T.DECK} ? .20 : layer == ${T.BATH} && zone == ${Z.SEA} ? .30 : layer > 15 && layer != ${T.WOOD} ? .115 : mode == 4 ? .085 : .04) + (mode == 4 ? (zone == ${Z.MEADOW} ? .22 : .38) : .90) * pow(1. - nv, 5.); bool metal = layer == ${T.METAL};
        vec3 rc = mode == 8 ? E * mix(vec3(.20), vec3(1.15), smoothstep(-.35, .65, R.y)) : zone == ${Z.MEADOW} ? mix(vec3(.30, .44, .09) * uTone, dome(R, 4.5).rgb, smoothstep(-.10, .10, R.y)) * mix(.05, 1., uPower) : overhead(P + N * .05, R, H, s, rough, E, vLamp, vec4(vWal.rgb, vSight));
        if (N.y > .9 && uReflOn > .001 && P.y > uMirY && P.y < uMirY + (zone > 9 ? .03 : .3)) {               // floors beside the water mirror the room in the same image. In the garage, the offices and the metro the floor itself and nothing that lies on it
          vec4 q = uReflM * vec4(P.x, uMirY, P.z, 1.); vec2 r = q.xy / q.w + (Ng.xz - N.xz) * vec2(.35, .5); rc = mix(rc, textureLod(tRefl, r, 1. - pool * .35 + rough * 7.).rgb, mix(.85, 1., pool) * uReflOn);
        }
        if (zone == ${Z.WHITE} && layer == ${T.PAINT} && wall && !metal) { vec2 wv = texture(tNoise, vec2(P.x + P.z, P.y * .22) * .31).rb - .5; vec3 M = normalize(mix(N, Ng, .22) + vec3(N.z, 0., N.x) * (wv.x * .13 + wv.y * .035)); rc = lacquer(P, N, reflect(V, M), s, base, E); F = (.15 + 1.10 * pow(1. - clamp(dot(-V, M), .02, 1.), 2.1)) * smoothstep(.55, .12, abs(N.y)) * mix(1., .30, smoothstep(3.0, 3.8, P.y - base)) * (s * RISE + 3.9 < vSpan.y ? .72 : 1.); if (vSpan.y - base > 24.) { rc = E * vec3(.92, .90, .83); F *= .6; } }   // a parapet faces the open hall, not a wall
        if (zone == ${Z.MINT} && layer == ${T.PAINT} && N.y < -.7) {      // the varnished ceiling: long smears of whatever is bright beyond
          float az = atan(R.z, R.x) * .32; vec2 sm = texture(tNoise, vec2(az * 2.1 + P.x * .012, .37 + P.z * .010)).rb; rc = E * mix(vec3(.52, .60, .58), vec3(1.75, 1.72, 1.74), smoothstep(.42, .70, sm.x * .75 + sm.y * .25)); F = .10 + .85 * pow(1. - nv, 2.2);
        }
        if (zone == ${Z.WHITE} && layer == ${T.PAINT} && N.y < -.7 && vSpan.y - P.y < .3) {     // lacquer overhead as well: pale smears of sky and window. Not in an arch, where it began and ended with an edge
          vec2 h = R.xz / max(length(R.xz), 1e-3); vec2 wv = textureLod(tNoise, P.xz * .19, 1.).rb - .5, sm = textureLod(tNoise, h * .13 + P.xz * .006 + wv * .012 * smoothstep(16., 4., dist), 2.5).rb; float k_ = smoothstep(.38, .68, sm.x * .75 + sm.y * .25);
          rc = E * mix(vec3(.56, .585, .60), vec3(1.24, 1.36, 1.55), k_); F = .20 + .72 * pow(1. - nv, 2.);
        }
        if (metal) { rc = rc * 1.7 + E * .35 * smoothstep(-.2, .6, R.y); col = alb * rc * (.75 + .25 * F); }
        else {
          F = max(F, pool * (.13 + .87 * pow(1. - nv, 3.2))); col = mix(col, rc, clamp(F * shine * 1.35, 0., 1.) * (1. - joint));
          if (zone != ${Z.MEADOW}) { vec3 Hh = normalize(Ld - V); col += E * (pow(max(dot(Ng, Hh), 0.), mix(18., 190., shine)) * shine * hl * (layer == ${T.PAINT} ? .55 + .16 * vWal.a : .55) * (1. - joint)); }   // the glint of the nearest light, from the direction the baked light comes from
        }
      }
      // the glazed columns of the mint baths and the lacquered ones of the white corridors: ceiling, walls and water in them, drawn out into upright bands, and a bright one where they face the light. Seen in the water too
      if ((zone == ${Z.MINT} && layer == ${T.MOSAIC} && vTint.g > vTint.r * 1.1 || zone == ${Z.WHITE} && layer == ${T.PAINT} && vTint.b > vTint.r * 1.015) && wall && !sunk) {   // columns are told by their colour, cooler than the walls (build.js)
        bool pale = zone == ${Z.WHITE};
        vec3 eye = uCam; if (uPass == 1) eye.y = 2. * uMirY - eye.y; vec3 to = normalize(P - eye), M = normalize(mix(N, Ng, uPass == 0 && !pale ? .30 : 0.)), R = reflect(to, M); vec2 h = R.xz / max(length(R.xz), 1e-3), h0 = floor(P.xz / 3.6 + .5) * .37;
        float n1 = textureLod(tNoise, h * (pale ? .060 : .105) + h0, 3.).r, n2 = textureLod(tNoise, h * (pale ? .055 : .066) + h0.yx + .4, 3.).b, face_ = hl > .02 ? max(dot(h, normalize(l1.xy + 1e-4)), 0.) : 0., nv = clamp(-dot(to, M), .02, 1.);
        vec3 room_ = pale ? mix(vec3(.52, .53, .50), vec3(.92, .90, .82), smoothstep(.40, .60, n1)) : mix(vec3(.74, .54, .72), vec3(.15, .42, .40), smoothstep(.42, .56, n1)); room_ = mix(room_, pale ? vec3(.74, .78, .80) : vec3(.36, .78, .72), smoothstep(.12, .50, R.y)); room_ = mix(room_, pale ? vec3(.14, .17, .14) : vec3(.05, .20, .16), smoothstep(-.03, -.30, R.y) * .85);
        float band = smoothstep(.52, .72, n2) * (pale ? 1.3 : .85) + pow(face_, 30.) * hl * 3.4; vec3 rc = E * (room_ + (pale ? vec3(2.1, 1.75, 1.05) : vec3(1.35, 1.38, 1.40)) * band * smoothstep(-.45, -.05, R.y));
        col = mix(col, rc, clamp(pale ? .30 + .62 * pow(1. - nv, 2.4) : .66 + .28 * pow(1. - nv, 2.4), 0., .94) * (1. - joint)); if (!pale) col *= 1. - .40 * joint;
      }
      if (mode == 4 && zone == ${Z.MEADOW}) { float g = max(dot(reflect(V, Nb), uSun), 0.); col += (alb * .12 * uTone + (vec3(9., 8.5, 7.4) * pow(g, 300.) + vec3(1., .96, .86) * .34 * pow(g, 20.)) * uBeam * step(0., dot(N, uSun))) * mix(.02, 1., uPower); }   // wet-looking paint: the sun itself, and its sheen
      if (mode == 7) col += vec3(10., 6.4, 2.9) * uWx.y * uPower;     // the pane of a street lamp
      if (mode == 9) col += alb * 1.15 * uWx.y * uPower;              // a sign with lamps behind it, lit after dark
      // ---- rain: what lies in the open is wet, darker and like a mirror where one looks along it, with puddles, and a ring wherever a drop falls. By night the lamps stand in it on their heads
      if (uWx.z > .01 && zone == ${Z.MEADOW} && mode != 5 && uPass == 0) { float open_ = town(bedAt(P.xz, s)).x, flat_ = smoothstep(.45, .85, N.y) * open_, w = uWx.z;
        if (layer == ${T.TURF}) col *= 1. - .16 * w * open_;
        else if (flat_ > 0. && mode != 4) {
          float low = texture(tNoise, P.xz * .052).r * .80 + texture(tNoise, P.xz * .19 + .3).b * .20, road = step(P.y - base, -.05), pud = smoothstep(.0, .11, low - .61 + .075 * w * mix(.45, 1., road)) * flat_; vec2 rg = vec2(0.);
          if (uWx.x > .04 && dist < 13.) { vec2 q = P.xz * 4.1, c = floor(q); vec3 h = h3(c); float k = uTime * (1.1 + .9 * h.x) + h.z, age = fract(k); h = h3(c + floor(k) * 17.); vec2 d = q - c - .28 - .44 * h.xy; float l = length(d) + 1e-3, r = age * .40; rg = d / l * sin((l - r) * 55.) * exp(-abs(l - r) * 20.) * (1. - age) * step(h.z, uWx.x); }
          vec3 M = normalize(mix(mix(Ng, N, .45), N, .15 + .85 * pud) + vec3(rg.x, 0., rg.y) * (.05 + .26 * pud) * smoothstep(13., 4., dist)), R = reflect(V, M); R.y = max(abs(R.y), .015); R = normalize(R); float nv = clamp(-dot(V, M), .02, 1.), F = .03 + .97 * pow(1. - nv, 5.); vec3 rc = uSheen * (.74 + .60 * textureLod(tNoise, R.xz / (R.y + .16) * .11 + uTime * vec2(.0016, .0009), 3.).r) * mix(.05, 1., uPower);
          rc += gleam * mix(.75, 1.3, pud) * uWx.y * uPower;
          col *= mix(1., layer == ${T.PAINT} ? .70 : .56, flat_ * w); col = mix(col, rc, clamp(F * mix(.62, 1., pud) + .05 * pud, 0., 1.) * flat_ * w);
        } else col *= 1. - .10 * w * open_;
      }
      if (deep && sunk) {                                  // the water glows with the light all along the way, less and less further down, and no haze of the air reaches in here
        float gloom = zone == ${Z.SEA} ? 2.6 * exp(-max(W - mix(uCam.y, P.y, .5), 0.) * .22) : zone == ${Z.FLOOD} ? exp(-max(W - mix(uCam.y, P.y, .5) - 1.5, 0.) * .24) : 1.; col = through(col, dist, mix(E, lightAt(uCam.xz, s, natural), .55), vAbs, vec4((zone == ${Z.FLOOD} ? mix(vSca.rgb, vec3(.006, .066, .118), smoothstep(2., 10., W - mix(uCam.y, P.y, .5))) : vSca.rgb) * gloom, vSca.a)); if (zone == ${Z.FLOOD} && uGlim.w > 0.) col += halo(V, dist, vAbs.rgb); outC = vec4(mix(col, uFar * min(gloom, 1.), smoothstep(uEdge * .4, uEdge * .9, dist)), 1.); return;
      }
      float over_ = dot(uCam - P, N);                        // how high the eye is above the slope there, were it to go on
      if (layer == ${T.TURF} && uPass == 0 && over_ > .02 && dist > uTurf * .66) {      // where the blades end, the lawn is drawn the way it is on the wall
        over_ = max(over_, .25); vec3 flat_ = normalize(vec3(P.x - uCam.x, -over_, P.z - uCam.z));   // as if it were level and the eye that high: seen from a level eye the blades on a slope were drawn out to the height of a man
        float over = smoothstep(uTurf * .66, uTurf * .93, dist); vec3 far_ = lawnBehind(flat_, uCam.y - over_) * mix(.35, 1., shade) * (1. + .5 * (dot(N, uSun) - uSun.y)); if (over >= 1.) { outC = vec4(far_, 1.); return; }
        outC = vec4(mix(mix(col, horizon(V) * mix(.08, 1., uPower), 1. - exp(-pow(dist * .0066, 2.))), far_, over), 1.); return;
      }
      if (zone == ${Z.MEADOW}) {
        col = mix(col, horizon(V) * mix(.08, 1., uPower), 1. - exp(-pow(dist * .0066, 2.)));
        float gone = smoothstep(uEdge * .74, uEdge * .97, dist); if (gone > 0.) col = mix(col, V.y > -.004 ? sky(V) : lawnBehind(V, uWide > -1e4 ? uWide : base), gone);   // the last houses come out of the distance one by one
        outC = vec4(col, 1.); return;
      }
      if (uGlare > 0. && zone == ${Z.YELLOW}) {            // Level 0 from outside: what is too bright for eyes used to another place is held back, and turns to cream instead of lemon
        float L = lum(col) * uGlare, k = .34; if (L > k) { float m = k + (L - k) / (1. + (L - k) * 2.6); col = mix(col * (m / L), vec3(1.10, 1.02, .66) * (m / uGlare), .30 * smoothstep(k, k * 3., L)); }
      }
      outC = vec4(uOpen > 0. && zone == ${Z.SEA} && N.y < -.9 && P.y > uOpen - .1 ? onward(col, vFog, dist, el, V) : airTo(col, vFog, dist, el, farOf(vAux.w, vFog, el)), 1.);
    }`;

  // Drawings, shadows and patches of sun: multiplied into the picture. Mode 9: sun, gone in rain and at night; 10: what the street lamps throw through a window, as much as the room has grown dark, and lost in a flash of lightning
  const markFS = COMMON + /* glsl */`
    uniform sampler2D tInk; uniform int uPass; uniform float uCalm; centroid in vec3 vP; centroid in vec3 vN; in vec2 vUV, vSpan; centroid in vec4 vTint; flat in vec4 vAux, vFog, vAbs, vSca, vLamp, vEtc, vTile, vMat, vWal; flat in vec2 vS; layout(location = 0) out vec4 outC;
    // A television set that receives next to nothing. q: where on the glass, from the lower left; sd: a number of its own; ch: the channel, see tubes.js
    vec3 tube(vec2 q, float sd, float ch, float dark) {
      float w = fwidth(q.y) * 240., tick = floor(uTime * mix(24., 3., uCalm) + sd * 900.), t = mod(tick, 509.), bad = smoothstep(.44, .60, texture(tNoise, vec2(uTime * .017 + sd * 5., sd * 3.)).r), roll = fract(q.y * .8 + uTime * .13 + sd), bar = smoothstep(0., .08, roll) * smoothstep(.40, .16, roll), line = floor(q.y * 240.);
      vec2 p = q; p.x += (h1(vec2(line, t)) - .5) * (.008 + .07 * bar * bad) + .035 * bad * sin(q.y * 9. + uTime * 2.1) * bar; float g = exp2(max(0., ceil(log2(max(w, .001) * 1.25))));      // the grains are never finer than what the picture can show
      vec2 cell = floor(vec2(q.x * 320., q.y * 240.) / g); float n = h1(cell + vec2(t * 17., t * 31.)), dash = step(.955, h1(vec2(floor(q.x * 22. + n * .6), line) + t * 7.)); vec3 snow = vec3(.76, .90, 1.10) * (.10 + 1.35 * n * sqrt(n) + .9 * dash * step(g, 2.));
      vec3 c = snow; float dirt = 1.;
      if (ch < .15) { float see = smoothstep(.47, .58, texture(tNoise, vec2(uTime * .023 + sd * 11., .31 + sd)).g); vec2 o = (p - .5) * 1.08 + .5 + vec2(.05 * sin(uTime * .31), .03 * sin(uTime * .47)); float s = all(lessThan(abs(o - .5), vec2(.49))) ? texture(tInk, vec2(${f(BR.INK.saturn[0])} + o.x * ${f(BR.INK.saturn[2])}, ${f(BR.INK.saturn[1])} + (1. - o.y) * ${f(BR.INK.saturn[3])}) / 2048.).r : 0.; c = mix(c, c * .42 + vec3(1.05, 1.0, .86) * s * 1.5, see * .82); }
      else if (ch < .25) {                                 // the yellow corridor, from the hand of somebody who walks and does not stop
        vec2 e = (p - .5) * vec2(1.333, 1.) + vec2(.012 * sin(uTime * 2.1), .016 * abs(sin(uTime * 2.1)) - .01); float side = abs(e.x) / .50, lid = abs(e.y) / .40, z = 1. / max(max(side, lid), .035), s = z * 1.1 + uTime * .62 * (1. - .7 * uCalm); vec3 y = vec3(.88, .76, .30) * (.86 + .14 * step(.5, fract(s * 6.)) * smoothstep(9., 3., z));
        if (side > lid) { float door = step(.72, h1(vec2(floor(s * .55), step(0., e.x) + 7.))) * step(.25, fract(s * .55)) * step(fract(s * .55), .70) * step(e.y * z, .26); y = mix(y, vec3(.10, .085, .03), door); y *= mix(1., .55, step(e.y * z, -.36)); } else if (e.y > 0.) { float lamp = step(abs(e.x * z), .17) * step(.58, fract(s * .5)); y = mix(vec3(.80, .74, .46), vec3(1.9, 1.9, 1.7), lamp); } else y = vec3(.46, .36, .14) * (.9 + .2 * texture(tNoise, vec2(e.x * z, s) * .9).r);
        c = mix(y * y * exp(-z * .13) * .86, snow, .16 + .55 * bad * bar + .10 * bad);
      } else {                                             // seven bars whose picture runs away upwards
        float fall = mix(smoothstep(.52, .60, texture(tNoise, vec2(uTime * .029 + sd * 7., .77)).b), 0., uCalm); p.y = fract(p.y - uTime * .31 * step(.5, fall) - .06 * bad * sin(uTime * 1.3)); float k = floor(clamp(p.x, 0., .999) * 7.); vec3 b = .08 + .80 * vec3(1. - mod(floor((k + .01) * .5), 2.), step(k, 3.5), 1. - mod(k, 2.)); if (p.y < .24) b = vec3(floor(p.x * 9.) / 9.); b *= smoothstep(.975, .965, p.y); c = mix(b, snow, .14 + .60 * bad * bar + .12 * bad);
      }
      c *= mix(.78 + .44 * abs(fract(q.y * 240.) - .5) * 2., 1., smoothstep(.22, .6, w)) * (1. - .34 * bar) * (1. - .55 * pow(length((q - .5) * vec2(1.25, 1.3)), 4.) * 1.4); return max(c, .015) * mix(1., .34, uWx.y * dark) * uPower;      // dark: in a room without a light the eyes open wider at night
    }
    void main() { if (uPass == 1 && vP.y < uMirY) discard; float d = distance(uCam, vP); int md = int(vAux.z + .5); if (md == 11) { outC = vec4(tube(vUV, vTint.r, vTint.g, vTint.b), 1.); return; }
      if (md == 12) { float fl = .80 + .40 * mix(texture(tNoise, vec2(uTime * .83, .4)).r, .5, uCalm) - .10 * smoothstep(.5, .6, texture(tNoise, vec2(uTime * .21, .9)).g); outC = vec4(1. + vec3(.74, .92, 1.20) * mix(vUV.x, vUV.y, uWx.y) * fl * uPower / (1. + 25. * uWx.w), 1.); return; }      // its light on all that is round about
      vec2 two = texture(tInk, vUV - vec2(0., step(1.001, vUV.y))).rg; float a = (vUV.y > 1.001 ? two.g : two.r) * (int(vAux.z + .5) == 9 ? 1. - max(min(uWx.x * 1.4, .92), uWx.y) : int(vAux.z + .5) == 10 ? uPower * uWx.y * .045 / mix(1., .045, uWx.y) / (1. + 25. * uWx.w) : 1.) * exp(-pow(d * vFog.a, 1.35)) * (1. - smoothstep(uEdge * .4, uEdge * .8, d)); outC = vec4(mix(vec3(1.), vTint.rgb * (1. + vAux.y / 32.), a), 1.); }`;

  // Behind the glass doors of the garage lie the shops: a corridor with its lights on, shutters down on both sides, one lamp dead, and dark at the far end.
  // Nothing of it is built: the line of sight is followed through the pane. o: where on the doors, metres from their middle and from the floor
  const MALL = /* glsl */`
    float mallLamp(vec2 p, float soft) { return smoothstep(.62 + soft, .62 - soft, abs(p.x)) * smoothstep(.32 + soft, .32 - soft, abs(fract(p.y / 3.6) - .5) * 3.6) * step(p.y, 24.) * (abs(floor(p.y / 3.6) - 3.) < .5 ? .06 : 1.); }
    vec3 mall(vec2 o, vec3 V, vec3 N, float dist, float seed) {
      vec3 d = vec3(V.x * N.z - V.z * N.x, V.y, max(-dot(V, N), .02)); float sx = d.x > 0. ? 1. : -1., tx = (3.3 - sx * o.x) / max(abs(d.x), 1e-4), ty = (d.y > 0. ? 3.05 - o.y : o.y) / max(abs(d.y), 1e-4), tz = 24. / d.z, t = min(tx, min(ty, tz)), w = (dist + t) * .0016;
      vec3 q = vec3(o, 0.) + d * t, c; float lit = .80 + .20 * cos((q.z / 3.6 - .5) * 6.2832) - .34 * smoothstep(2.6, .4, abs(q.z - 12.6));
      if (t == ty && d.y > 0.) { vec2 g = .3 - abs(fract(q.xz / .6) - .5) * .6; c = vec3(.60, .61, .59) * lit * (1. - .30 * smoothstep(.006 + w, 0., min(g.x, g.y)) * smoothstep(.05, .01, w)); c = mix(c, vec3(3.4, 3.5, 3.35), mallLamp(q.xz, .01 + w)); }
      else if (t == ty) {
        vec2 k = floor(q.xz / .9), g = .45 - abs(fract(q.xz / .9) - .5) * .9; c = vec3(.60, .565, .49) * (.88 + .16 * h1(k + seed) + .10 * mod(k.x + k.y, 2.)) * lit; c = mix(c, vec3(.20, .17, .15) * lit, smoothstep(.10 + w, .08 - w, abs(abs(q.x) - 2.45))); c *= (1. - .35 * smoothstep(.005 + w, 0., min(g.x, g.y)) * smoothstep(.05, .01, w)) * (.50 + .50 * smoothstep(0., .9, 3.3 - abs(q.x)));
        vec2 a = q.xz - vec2(1.35, 6.2), b = (q.xz - vec2(-1.2, 9.)) * vec2(.45, 1.); c *= 1. - .55 * exp(-dot(a, a) * 5.) - .45 * exp(-dot(b, b) * 9.); c += vec3(1.15, 1.18, 1.12) * mallLamp(q.xz + d.xz * (3.05 / max(-d.y, .02)), .10 + w * 6.) * (.30 + .70 * pow(1. - min(-d.y, 1.), 4.));
      }
      else if (t == tz) { c = vec3(.50, .49, .46) * .8; c = mix(c, vec3(.012, .014, .016), smoothstep(1.7 + w, 1.7 - w, abs(q.x)) * smoothstep(2.4 + w, 2.4 - w, q.y)); }
      else {
        float b = q.z / 4.8, f = abs(fract(b) - .5) * 4.8, lot = h1(vec2(floor(b) + sx * 17., seed)), in_ = smoothstep(1.95 + w, 1.95 - w, f) * smoothstep(2.25 + w, 2.25 - w, q.y), sign_ = smoothstep(2.10 + w, 2.10 - w, f) * smoothstep(.21 + w, .21 - w, abs(q.y - 2.53)); c = vec3(.62, .60, .55);
        vec3 shut = vec3(.36, .37, .37) * (1. + .30 * sin(q.y * 78.) * smoothstep(.030, .006, w)); if (lot > .62) shut = vec3(.045, .055, .06) + vec3(.10) * smoothstep(.5, .0, abs(fract(q.z * .21 + q.y * .3) - .5)); c = mix(c, shut, in_); c = mix(c, (.30 + .22 * cos(6.2832 * (lot * 3. + vec3(0., .33, .67)))) * 1.1, sign_);
        c *= lit * (.60 + .40 * smoothstep(0., .5, q.y)) * (1. - .35 * smoothstep(.30, .0, 3.05 - q.y)) * mix(1., .72, smoothstep(.12, .0, 1.95 - f) * in_);
      }
      float a = 9. / d.z; if (a < t) { vec2 p = o + d.xy * a + vec2(1.2, 0.); w = (dist + a) * .0016; float s = smoothstep(.95 + w, .95 - w, abs(p.x)) * smoothstep(.035 + w, .035 - w, abs(p.y - .43)), l = smoothstep(.03 + w, .03 - w, abs(abs(p.x) - .72)) * smoothstep(.42 + w, .42 - w, p.y); c = mix(c, vec3(.30, .17, .085), s); c = mix(c, vec3(.10), l); }   // a bench
      a = 6.2 / d.z; if (a < t) {                          // a plant in a tub, clipped into two balls
        vec2 p = o + d.xy * a - vec2(1.35, 0.); w = (dist + a) * .0016; float n = texture(tNoise, p * .9).b, r1 = length(p - vec2(0., .98)) + (n - .5) * .10, r2 = length(p - vec2(0., 1.52)) + (n - .5) * .08; c = mix(c, vec3(.16, .11, .07), smoothstep(.02 + w, .02 - w, abs(p.x)) * step(p.y, 1.5) * step(.3, p.y));
        c = mix(c, vec3(.080, .125, .045) * (.55 + 1.5 * n) * (.65 + .9 * smoothstep(-.35, .35, p.y - .98)), smoothstep(.36 + w, .35 - w, r1)); c = mix(c, vec3(.080, .125, .045) * (.55 + 1.5 * n) * (.65 + 1.2 * smoothstep(-.25, .25, p.y - 1.52)), smoothstep(.24 + w, .23 - w, r2)); c = mix(c, vec3(.42, .40, .37) * (1. - .45 * smoothstep(0., .32, abs(p.x))), smoothstep(.29 + p.y * .08 + w, .29 + p.y * .08 - w, abs(p.x)) * smoothstep(.46 + w, .46 - w, p.y));
      }
      c = mix(c, vec3(.50, .50, .47), 1. - exp(-t * .0035)) * vec3(1.42, 1.38, 1.28) * mix(.03, 1., uPower);
      float dots = smoothstep(.030, .024, abs(o.y - 1.52)) * smoothstep(.030, .024, abs(fract(o.x / .15) - .5) * .15), smear = texture(tNoise, o * vec2(.35, .16) + seed).b;   // the glass: a row of white squares, so that nobody walks into it, and years of hands
      return mix(c * (.90 - .10 * smear), vec3(.80, .82, .80), dots * .55 + .035 + .05 * smear);
    }
  `;

  // The doors of the violet baths have a pane, and behind it a room so bright that little can be made out: shelves with bottles, or a mirror over a basin, a counter in
  // front, a dark blind at the top. lot: two numbers that make every room another one. And through the arched windows high up the leaves of trees, out of focus
  const BATHS = /* glsl */`
    vec3 backroom(vec2 o, vec3 V, vec3 N, float dist, vec2 lot) {
      vec3 d = vec3(V.x * N.z - V.z * N.x, V.y, max(-dot(V, N), .02)); float sx = d.x > 0. ? 1. : -1., tx = (1.7 - sx * o.x) / max(abs(d.x), 1e-4), ty = (d.y > 0. ? 2.5 - o.y : o.y) / max(abs(d.y), 1e-4), tz = 2.3 / d.z, t = min(tx, min(ty, tz)), w = (dist + t) * .0016;
      vec3 q = vec3(o, 0.) + d * t, c = vec3(3.0, 2.72, 2.15) * (t == ty ? (d.y > 0. ? 1.08 : .40) : t == tx ? .80 : 1.) * (.70 + .30 * smoothstep(0., .40, min(min(t == tx ? 9. : 1.7 - abs(q.x), t == ty ? 9. : 2.5 - q.y), t == tz ? 9. : 2.3 - q.z)));
      if (t == tz && lot.x < .6) {
        float k = (q.y - .62) / .36, n = floor(k), y = (k - n) * .36, on = step(0., n) * step(n, 3.), i = floor(q.x / .075), x = q.x - (i + .5) * .075; vec3 r = h3(vec2(i + floor(lot.y * 91.), n + floor(lot.x * 57.))); float high = .11 + .15 * r.y, wide = (.017 + .013 * r.z) * (y > high * .66 ? .42 : 1.);
        c *= 1. - .22 * on * smoothstep(.12, .0, .336 - y); vec3 bottle = r.z < .45 ? vec3(1.05, .62, .24) : r.z < .75 ? vec3(.50, .80, .44) : vec3(1.9, 1.8, 1.5); c = mix(c, bottle, on * step(.28, r.x) * smoothstep(wide + w, wide - w, abs(x)) * smoothstep(high + w, high - w, y) * .85);
        c = mix(c, vec3(.92, .66, .40), step(-1., n) * step(n, 3.) * smoothstep(.022 + w, .022 - w, .36 - y)); c = mix(c, vec3(.80, .56, .33), smoothstep(.016 + w, .016 - w, .4 - abs(fract(q.x / .8 + .1) - .5) * .8) * step(q.y, 2.06));
      } else if (t == tz) {
        vec2 p = q.xy - vec2((lot.y - .5) * .4, 1.40); float r = length(max(abs(p) - vec2(.24, .38), 0.)) - .08; c = mix(c, mix(vec3(3.2, 3.0, 2.5), vec3(.95, .80, .58), smoothstep(-.02, .02, p.x * .62 - p.y - .05)), smoothstep(w, -w, r)); c = mix(c, vec3(.50, .43, .32), smoothstep(.016 + w, .016 - w, abs(r)));
        c = mix(c, vec3(2.3, 2.15, 1.8) * (.55 + .45 * smoothstep(.64, .82, q.y)), smoothstep(.34 + w, .34 - w, abs(p.x)) * smoothstep(.10 + w, .10 - w, abs(q.y - .74)));
      }
      float a = 1.15 / d.z; if (a < t) { vec2 p = o + d.xy * a; w = (dist + a) * .0016; float i = floor(p.x / .19), x = p.x - (i + .5) * .19; vec3 r = h3(vec2(i + floor(lot.x * 77.), 9.)); c = mix(c, mix(vec3(.85, .62, .40), vec3(2.0, 1.85, 1.5), step(.5, r.z)), step(.55, r.x) * smoothstep(.030 + .03 * r.y + w, .030 + .03 * r.y - w, abs(x)) * smoothstep(.92 + .16 * r.y + w, .92 + .16 * r.y - w, p.y)); c = mix(c, vec3(1.55, 1.24, .86) * (.45 + .55 * smoothstep(.2, .86, p.y)), smoothstep(.86 + w, .86 - w, p.y)); }
      float blind = smoothstep(1.665, 1.675, o.y); c = mix(c, vec3(.045, .04, .05) + vec3(.9, .8, .6) * step(.955, h1(floor(vec2(o.x * 34., o.y * 60.)) + floor(lot * 40.))) * .35, blind);
      return c * mix(.03, 1., uPower);
    }
    // Night pool: between the piers a niche of tiles, as deep as an arm is long, with the sun in it; the shadow of the roof lies aslant across it, and high up is a small grating. high: its upper edge
    vec3 niche(vec2 o, vec3 V, vec3 N, float dist, float lot, float high) {
      vec3 d = vec3(V.x * N.z - V.z * N.x, V.y, max(-dot(V, N), .02)); float sx = d.x > 0. ? 1. : -1., tx = (1.4 - sx * o.x) / max(abs(d.x), 1e-4), ty = (d.y > 0. ? high - o.y : o.y - .98) / max(abs(d.y), 1e-4), tz = .60 / d.z, t = min(tx, min(ty, tz)), w = (dist + t) * .0014; vec3 q = vec3(o, 0.) + d * t;
      vec2 a = t == tz ? q.xy : t == tx ? vec2(q.z, q.y) : q.xz, g = (.5 - abs(fract(a / vec2(.20, .30)) - .5)) * vec2(.20, .30); float joint = max(smoothstep(.0045 + w, .0015, g.x), smoothstep(.0045 + w, .0015, g.y)) * smoothstep(.035, .008, w), tile = h1(floor(a / vec2(.20, .30)) + lot * 31.);
      float line = high - .12 - (q.x + 1.4) * .26 + (.60 - q.z) * .8, sun = t == tx ? smoothstep(.012 + w, -.012 - w, q.y - line) * .92 : t == ty ? (d.y > 0. ? 0. : .75) : smoothstep(.012 + w, -.012 - w, q.y - line);
      vec3 c = mix(vec3(.055, .165, .275), vec3(.50, .73, 1.06), sun) * (.93 + .12 * tile) * (1. - .60 * joint); c *= t == tz ? .82 + .18 * smoothstep(0., .22, 1.4 - abs(q.x)) : .85;
      if (t == tz) { vec2 p = abs(q.xy - vec2(.42 - floor(lot * 3.) * .42, high - .52)); float m = max(p.x - .085, p.y - .155); c = mix(c, vec3(.52, .72, .98) * mix(.35, 1., sun), smoothstep(.035 + w, .035 - w, m)); vec2 h = abs(fract(p / .034) - .5); c = mix(c, vec3(.020, .045, .075) + vec3(.10, .17, .24) * smoothstep(.36, .46, max(h.x, h.y)) * smoothstep(.012, .003, w), smoothstep(w, -w, m)); }
      return c * mix(.03, 1., uPower);
    }
    // Mint baths: behind the glass it is so bright that a wall of mosaic, handrails on their way down and the frame of a door are only just there
    vec3 dazzle(vec2 o, vec3 V, vec3 N, float dist, vec2 lot) {
      vec3 d = vec3(V.x * N.z - V.z * N.x, V.y, max(-dot(V, N), .06)); float a = 1.9 / d.z, w = (dist + a) * .0016; vec2 p = o + d.xy * a, g = .5 - abs(fract(p / .045) - .5); p.x += lot.x * 40.;
      float bay = floor(p.x / 4.2), x = p.x - (bay + .5) * 4.2, pick = h1(vec2(bay, floor(lot.y * 50.))); vec3 c = vec3(3.5, 3.05, 3.0) * (.62 + .38 * (.5 + .5 * cos(x * 1.496))) * (1. - .22 * smoothstep(.10 + w * 12., .0, min(g.x, g.y)) * smoothstep(.016, .004, w));
      c *= mix(vec3(1.), vec3(.60, .52, .52), smoothstep(.10 + w, .10 - w, p.y)); float side = pick > .5 ? 1. : -1.;
      if (pick < .72) { float u = x * side, r = p.y - 1.02 + .58 * (u + .1), on = smoothstep(1.15 + w, 1.15 - w, abs(u)); c = mix(c, vec3(.62, .52, .52), on * smoothstep(.020 + w, .020 - w, abs(r))); c = mix(c, vec3(.95, .82, .82), on * smoothstep(.013 + w, .013 - w, abs(r + .42))); c = mix(c, vec3(.78, .66, .66), smoothstep(.015 + w, .015 - w, abs(abs(u) - 1.02)) * step(r, 0.)); }
      else { vec2 q = vec2(abs(x) - .50, p.y - 2.08); float m = max(q.x, q.y); c = mix(c, c * vec3(.50, .56, .55), smoothstep(w, -w, m)); c = mix(c, vec3(.88, .74, .74), smoothstep(.028 + w, .028 - w, abs(m))); c = mix(c, vec3(.55, .47, .47), smoothstep(.014 + w, .014 - w, abs(x - .36)) * smoothstep(.16 + w, .16 - w, abs(p.y - 1.08))); }
      return c * mix(.03, 1., uPower);
    }
    // Mint baths, in the pink walls (video3 010s): a glass door, behind it a small stairwell with white handrails on their way down and a lamp the colour of a peach
    float rod(vec2 p, vec2 a, vec2 b) { vec2 e = b - a, g = p - a; return length(g - e * clamp(dot(g, e) / dot(e, e), 0., 1.)); }
    vec3 landing(vec2 o, vec3 V, vec3 N, float dist, vec2 lot) {
      vec3 d = vec3(V.x * N.z - V.z * N.x, V.y, max(-dot(V, N), .02)); float m = lot.x > .5 ? -1. : 1.; o.x *= m; d.x *= m;
      float sx = d.x > 0. ? 1. : -1., tx = (1.6 - sx * o.x) / max(abs(d.x), 1e-4), ty = (d.y > 0. ? 2.6 - o.y : o.y) / max(abs(d.y), 1e-4), tz = 2.4 / d.z, t = min(tx, min(ty, tz)), w = (dist + t) * .0016; vec3 q = vec3(o, 0.) + d * t, c;
      if (t == tz) {
        c = vec3(.98, .66, .58); vec2 l = q.xy - vec2(.86, 1.78); float n = floor((q.x + 1.6) / .29), x = fract((q.x + 1.6) / .29) * .29, top = 1.46 - n * .172;
        c += vec3(1.25, .55, .30) * exp(-dot(l, l) * 2.6) + vec3(3.2, 2.2, 1.4) * smoothstep(1. + w * 8., 1. - w * 8., length(l / vec2(.16, .045)));
        float in_ = smoothstep(w, -w, q.y - top) * step(q.x, 1.0); c = mix(c, vec3(.90, .87, .82) * (.70 + .30 * smoothstep(-.30, .0, q.y - top)) * (1. - .30 * smoothstep(.02 + w, .0, x)) + .25 * smoothstep(-.035 - w, -.02, q.y - top), in_);
      } else if (t == tx) c = sx < 0. ? vec3(.80, .98, .90) * (.80 + .20 * q.z / 2.4) : vec3(1.02, .70, .60) * (1. + .5 * exp(-pow(q.z - 2.4, 2.) * 1.5));
      else if (d.y > 0.) c = vec3(.60, .84, .77); else { vec2 g = .15 - abs(fract(q.xz / .3) - .5) * .3; c = vec3(.86, .84, .80) * (1. - .4 * smoothstep(.006 + w, .001, min(g.x, g.y))); }
      c *= .66 + .34 * smoothstep(0., .45, min(min(t == tx ? 9. : 1.6 - abs(q.x), t == ty ? 9. : min(2.6 - q.y, q.y + .15)), t == tz ? 9. : 2.4 - q.z));
      for (int i = 0; i < 2; i++) {                        // the rail along the wall, then the one in front of the stairs
        float z = i == 0 ? 2.15 : 1.15, a = z / d.z; if (a > t) continue; vec2 p = o + d.xy * a, A = i == 0 ? vec2(-1.6, 2.42) : vec2(-.95, 1.92), B = i == 0 ? vec2(.95, .92) : vec2(.52, .90); float e = (dist + a) * .0016, r = rod(p, A, B); r = min(r, rod(p, B, B + vec2(.22, 0.)) ); r = min(r, rod(p, B + vec2(.22, 0.), vec2(B.x + .22, .0)) + .004); if (i == 1) r = min(r, min(rod(p, A - vec2(0., .40), B - vec2(0., .40)) + .005, rod(p, vec2(-.30, 1.47), vec2(-.30, .5)) + .004));
        c = mix(c, vec3(1.25, 1.22, 1.14) * (i == 0 ? .82 : 1.) * (.72 + .28 * smoothstep(.02, -.004, r)), smoothstep(.021 + e, .021 - e, r));
      }
      return c * 1.22 * mix(.03, 1., uPower);
    }
    vec3 foliage(vec2 o, vec3 V, vec3 N, vec3 hue) {
      vec3 d = vec3(V.x * N.z - V.z * N.x, V.y, max(-dot(V, N), .05)); vec2 far = o + d.xy * min(3.2 / d.z, 9.), near = o + d.xy * min(1.3 / d.z, 5.) + .02 * vec2(sin(uTime * .5), cos(uTime * .37));
      float n = texture(tNoise, far * .13).r * .55 + texture(tNoise, far * .47 + .3).b * .45, m = texture(tNoise, near * .21 + .6).r * .5 + texture(tNoise, near * .83).b * .5; vec3 c = hue * 3.5; c = mix(c, c * vec3(.74, .88, .62), smoothstep(.47, .60, n)); return mix(c, c * vec3(.50, .68, .40), smoothstep(.53, .64, m) * .8) * mix(.03, 1., uPower);
    }
  `;

  // ---- the windows of the houses ---------------------------------------------------------------
  // Old panes, each hung a little differently, so that every one of them shows another piece of the sky; dust in the corners.
  // Laid over what is behind: outC.a is how much of that is lost. By day a room seen from the street is far darker than the street
  // The paddling pools behind the houses: what lies under the water is worked out from the angle of view, so no blade of the lawn shows through.
  // q: metres from the middle; dye: the colour of the rim; sun: how much of it gets there
  const PADDLE = /* glsl */`
    uniform vec4 uRip[10];
    vec3 paddle(vec2 q, vec3 P, vec3 V, float dist, vec3 dye, float sun) {
      vec2 g = (chop(P.xz * 2.3) * .050 + chop(P.zx * 5.1 + 3.) * .035) / (1. + dist * .05); float stir = 0.;
      for (int i = 0; i < 10; i++) {                        // rings from the feet, only from those who are in this pool; thrown back by its side they soon are a chop that takes a while to settle
        vec4 r = uRip[i]; float age = uTime - r.z; vec2 d = P.xz - r.xy, c = r.xy - P.xz + q; if (r.w <= 0. || age < 0. || age > 7. || dot(c, c) > 1.) continue;
        float l = length(d) + 1e-3, e = l - age * .95; g += d / l * sin(e * 24.) * exp(-e * e * 16.) * exp(-age * 1.5) * r.w * .46; stir += r.w * smoothstep(.0, .5, age) * exp(-age * .85);
      }
      g += vec2(sin(q.x * 17. + q.y * 6. + uTime * 8.) + sin(q.x * 11. - q.y * 13. - uTime * 7.1), sin(q.y * 18. - q.x * 5. + uTime * 7.6) + sin(q.y * 12. + q.x * 9. - uTime * 8.7)) * .085 * min(stir, 1.7);
      if (uWx.x > .04) for (int i = 0; i < 2; i++) { vec2 u = q * (i == 0 ? 5.1 : 6.7) + float(i) * 7.7, c = floor(u); vec3 h = h3(c + float(i) * 31.); float k = uTime * (.9 + .7 * h.x) + h.z, age = fract(k); h = h3(c + floor(k) * 17.); if (h.z > uWx.x) continue; vec2 d = u - c - .28 - .44 * h.xy; float l = length(d) + 1e-3, r = age * .42; g += d / l * sin((l - r) * 50.) * exp(-abs(l - r) * 16.) * (1. - age) * .55; }
      vec3 N = normalize(vec3(-g.x, 1., -g.y)), T = refract(V, N, .75); float nv = max(dot(-V, N), .02);
      float down = max(-T.y, .2), len = .27 / down, a = dot(T.xz, T.xz), b = dot(q, T.xz), c = dot(q, q) - .656; float far = a < 1e-5 ? 9. : (-b + sqrt(max(b * b - a * c, 0.))) / a; bool side = far < len; len = min(len, far); vec2 at = q + T.xz * len; float deep = len * down, w = .002 + dist * .0024;
      vec3 other = dye.g > .5 ? vec3(.05, .62, .86) : vec3(1., 1., .98), sky_ = vec3(1.15, 1.42, 1.85) * uDome * (.35 + .65 * sun), beam = vec3(4.1, 3.7, 2.85) * uBeam * sun; if (uWx.y > 0.) sky_ += SODIUM * town(bedAt(P.xz, floor(P.y / RISE + .05))).y * uWx.y;
      vec3 pale = vec3(.34, .70, .86); vec2 k = at / .235, n = floor(k), f_ = k - n - .5; vec3 r3 = h3(n + 7.); float dots = length(f_ - (r3.xy - .5) * .42) - .10 - .13 * r3.z;   // the floor is printed with bubbles
      vec3 base = mix(pale, vec3(.88, .95, .97), smoothstep(w * 5., -w * 5., abs(dots) - .026) * step(.32, r3.y) * .85); float wave = dance(threads(at * 2.6 + g * .5), 1.25, .75);
      vec3 low = side ? mix(dye, other, smoothstep(.06 - w, .06 + w, deep) * smoothstep(.215 + w, .215 - w, deep)) * (sky_ * .55 + beam * .30 * wave) : base * (sky_ * .85 + beam * uSun.y * wave) * mix(.62, 1., smoothstep(.0, .16, .80 - length(at)));
      low *= exp(-len * vec3(1.5, .34, .20)) * (1. + clamp(dot(g, vec2(.80, .45)) * 1.1, -.32, .55)); vec3 R = reflect(V, N); R = normalize(vec3(R.x, max(R.y, .03), R.z)); float F = .02 + .98 * pow(1. - nv, 5.);
      vec3 up_ = sky(R) + vec3(60., 54., 42.) * smoothstep(.9975, .9995, dot(R, uSun)) * sun * uBeam; return mix(low, up_, F) * mix(.035, 1., uPower);
    }`;
  const glassFS = COMMON + SPACE + MALL + BATHS + PADDLE + /* glsl */`
    uniform int uPass; flat in vec4 vAux; centroid in vec3 vP; centroid in vec3 vN; in vec2 vUV; centroid in vec4 vTint; layout(location = 0) out vec4 outC;
    uniform vec4 uLamps[12];
    #ifndef FAIR
    // Rain on a window. g: metres along the pane and up. Two sizes of drops that sit there for a while, and runs that slip down in fits and starts and leave a string of beads. What comes back: which way the surface of the water leans, x and y from -1 to 1, and how much there is of it
    vec3 drops(vec2 g, float wet, float px) {
      vec3 o = vec3(0.); float fall = min(uWx.x * 1.6, 1.), thick = smoothstep(.30, .72, texture(tNoise, g * vec2(.42, .26) + .3).r) * .75 + .25;   // here many, there few
      for (int i = 0; i < 2; i++) {
        float f = i == 0 ? 47. : 21.; vec2 u = g * f + float(i) * 17.3; u.x += h3(vec2(floor(u.y), 5. + float(i))).x * 7.; vec2 c = floor(u); vec3 h = h3(c + float(i) * 57.); float k = uTime * (.030 + .05 * h.x) + h.z, age = fract(k); h = h3(c + floor(k) * 13. + float(i) * 91.);
        float R = (i == 0 ? .055 + .14 * h.z * h.z : .05 + .19 * h.z * h.z) * smoothstep(0., .04, age) * mix(1., .6, age) * step(h.x * .45 + h.y * .55, wet * thick * (i == 0 ? .92 : .74)), e = px * f; vec2 q = u - c - .5 - (fract(h.yx * 7.) - .5) * .56; q.y *= .84; q.x += q.y * (h.y - .5) * .5; float l = length(q), m = R > .02 ? smoothstep(R + e, R - e, l) * min(1., R / e) : 0.; if (m > o.z) o = vec3(q / max(R, .02), m);
      }
      for (int i = 0; i < 2; i++) {
        float X = g.x * (i == 0 ? 6.3 : 4.1) + float(i) * 3.7, W = i == 0 ? 6.3 : 4.1, c = floor(X); vec3 h = h3(vec2(c, 7. + float(i))); float v = uTime * (.05 + .09 * h.x) + h.y, n = floor(v), a = fract(v); h = h3(vec2(c, n * 3. + 1. + float(i) * 40.)); if (h.z > .9 * wet * max(fall, .2)) continue;
        float slip = a + .055 * sin(a * 31. + h.x * 9.) + .03 * sin(a * 67.), y = .30 + 2.7 * (1. - slip) + (g.y > 3. ? 2.8 : 0.), way = (h.x - .5) * .45 + .10 * sin(g.y * 6. + h.y * 20.) + .045 * sin(g.y * 17. + h.x * 31.) + .02 * sin(g.y * 41.), x = (X - c - .5 - way) / W, up = g.y - y, tail = step(0., up) * smoothstep(1.2, .15, up);
        o.z *= 1. - tail * smoothstep(.0110, .0070, abs(x)); vec2 q = vec2(x, up * (up > 0. ? .42 : .9)); float l = length(q), R = .0078, m = smoothstep(R + px, R - px, l); if (m > o.z) o = vec3(q / R, m);   // it takes what lies in its way along
        float wd = .0031 + .0022 * sin(g.y * 160. + h.y * 40.) * sin(g.y * 71. + h.x * 9.), t = tail * smoothstep(wd + px, wd - px, abs(x)) * min(1., wd / px) * .72; if (t > o.z) o = vec3(clamp(x / wd, -1., 1.), -.35 + .5 * sin(g.y * 160. + h.y * 40.), t);
      }
      return o;
    }
    #endif
    void main() {
      if (uPass == 1 && vP.y < uMirY) discard; vec3 V = vP - uCam, N = normalize(vN), up = vec3(0., 1., 0.), T = cross(up, N); float d = length(V); V /= d; bool outside = dot(V, N) < 0.;
      if (int(vAux.x + .5) == ${T.SPACE}) { outC = vec4(space(V) * uKeep, 1.); return; }   // the one window on Saturn
      int kind = int(vAux.z + .5) & 15; if (kind == 13) { float f13 = .05 + .95 * pow(1. - abs(dot(V, N)), 4.); vec3 l13 = lightAt(uCam.xz, floor(uCam.y / RISE), 0.); outC = vec4(l13 * vec3(.10, .11, .115) * f13 + vec3(.0015, .002, .002), min(vTint.b > .9 ? .40 + f13 * .30 : .10 + f13 * .42, vTint.b > .9 ? .85 : .6)); return; }      // the metro: clear, a little grey, brighter where one looks along it; or, before the driver's place, with a dark film on it
      if (kind > 5) { outC = vec4(kind == 12 ? paddle(vUV, vP, V, d, vTint.rgb, vTint.a) : kind == 6 ? mall(vUV, V, N, d, floor(vP.y / ${f(RISE)})) : kind == 7 ? backroom(vUV, V, N, d, vTint.rg) : kind == 8 ? foliage(vUV, V, N, vTint.rgb) : kind == 9 ? niche(vUV, V, N, d, vTint.r, vTint.g * 4.) : kind == 10 ? dazzle(vUV, V, N, d, vTint.rg) : landing(vUV, V, N, d, vTint.rg), 1.); return; }   // the doors to the shops, those of the violet baths and the arched windows over them; the water of a paddling pool
      vec2 pane = step(.5, vUV), k = fract(vTint.rg * 7.31 + pane * vec2(.37, .61) + pane.yx * vec2(.23, .47)) - .5, w = texture(tNoise, vUV * .11 + vTint.rg * 3.).rb - .5, q = abs(fract(vUV * 2.) - .5) * 2.;
      N = normalize(N + T * (k.x * .05 + w.x * .05) + up * (k.y * .03 + w.y * .05)); float F = .07 + .93 * pow(1. - abs(dot(V, N)), 5.); F = 2. * F / (1. + F);
      float dust = smoothstep(.42, 1.1, texture(tNoise, vUV * .43 + vTint.gr * 5.).r * .55 + pow(max(q.x, 1. - fract(vUV.y * 2.)), 9.) * .6) * .14; vec3 lit = vec3(1.25, 1.3, 1.35) * uTone * mix(.04, 1., uPower), see = vec3(.20, .195, .18) * uTone * mix(.1, 1., uPower);
      if (outside) { vec3 R = reflect(V, N); see = mix(sky(normalize(vec3(R.x, max(R.y, .001), R.z))), vec3(.24, .37, .07) * uTone * mix(.07, 1., uPower), smoothstep(.0, -.05, R.y)) + vec3(60., 54., 42.) * uBeam * smoothstep(.9990, .9998, dot(R, uSun)) * uPower; }
      float gone = 1. - smoothstep(uEdge * .55, uEdge * .9, d); outC = vec4(see * F + lit * dust, min(F + dust + (outside ? .44 : .03), 1.)) * gone;
      #ifndef FAIR
      if (uWx.z > .02 && d < 11.) {                        // each drop is a lens that shows the world outside upside down: the sky in its lower half, the ground in the upper one
        vec3 M = normalize(vN), q = drops(vec2(dot(vP, cross(up, M)), mod(vP.y, RISE)), uWx.z, d * .00085 / max(abs(dot(V, M)), .25)); q.z *= smoothstep(11., 6., d); if (q.z > .004) {
          float lamp = town(bedAt(vP.xz + M.xz * .8, floor(vP.y / ${f(RISE)}))).y * uWx.y * uPower, l = min(dot(q.xy, q.xy), 1.), hi = smoothstep(.55, -.35, q.y); vec3 S = uSheen * 1.05, G = vec3(.24, .33, .12) * uTone * mix(.07, 1., uPower) + SODIUM * lamp * .10;
          vec3 c = mix(G, S * 1.12 + SODIUM * lamp * .10, hi) * (1. - .55 * l * l) + SODIUM * lamp * 1.1 * smoothstep(.34, .10, length(q.xy - vec2(.30, -.42))) + vec3(1.1, 1.15, 1.2) * uDome * .8 * smoothstep(.30, .05, length(q.xy - vec2(-.32, .38))); if (uWx.y > 0.) for (int i = 0; i < 3; i++) { vec3 L = uLamps[i].xyz - vP; float far_ = length(L); L /= far_; float to = dot(L, M); if (to > .05) c += SODIUM * uLamps[i].w * uWx.y * uPower * (outside ? 1.8 : 3.8) / (1. + far_ * .10) * smoothstep(.30, .06, length(q.xy + vec2(dot(L, cross(up, M)), L.y + .12) * .78)); }   // every street lamp, small and upside down
          float m = q.z * .88 * gone; outC = vec4(c * m + outC.rgb * (1. - m), m + outC.a * (1. - m)); }
      }
      #endif
    }`;

  // ---- water -----------------------------------------------------------------------------------
  // A round sheet that follows the camera, one for each water level in view; outside the pools it is cut away
  const waterVS = COMMON + /* glsl */`
    out vec3 vP; flat out vec2 vW;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.); float lev = modelMatrix[3].y, s = floor((lev + 2.) / RISE); vec4 b = bedAt(w.xz, s); vW = vec2(lev, s);
      w.y = lev + swell(w.xz).y * place(b.a, 4).x * (1. - smoothstep(40., 80., length(position.xz))); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
    }`;
  const waterFS = COMMON + /* glsl */`
    uniform vec4 uEye; uniform sampler2D tRefl, tScene, tDepth; uniform mat4 uReflM, uVP, uInv; uniform float uReflOn; uniform vec4 uRip[10]; uniform vec2 uPx;
    in vec3 vP; flat in vec2 vW; layout(location = 0) out vec4 outC;
    vec3 world(vec2 u) { vec4 p = uInv * vec4(u * 2. - 1., texture(tDepth, u).r * 2. - 1., 1.); return p.xyz / p.w; }
    vec2 screen(vec3 p) { vec4 c = uVP * vec4(p, 1.); return c.xy / max(c.w, 1e-3) * .5 + .5; }
    // The endless ceiling with its lamps, as the ray R meets it: every edge as sharp as the pixel allows
    vec3 lampsOver(vec3 P, vec3 R, float top, float s, vec3 lamp, vec4 fz, float el, float blur, float dull) {
      float t = (top - P.y) / R.y; vec2 q = P.xz + R.xz * t, w = clamp(fwidth(q) * .36, .015 + blur * t, 4.); vec4 c = cellAt(q, floor((top - .3) / RISE)); float hf = max(c.g * .01, .1); vec2 d = abs(fract(q / ${f(CELL)}) - .5) * ${f(CELL)}, m = min(clamp((hf + w - d) / (2. * w), 0., 1.), vec2(1.)) * min(vec2(1.), hf / w);
      vec3 col = vec3(.31, .355, .385) * el * dull + lamp * (c.r * .01 * m.x * m.y * uPower * (c.a > 199. ? flicker(q, floor((top - .3) / RISE)) : 1.)); return mix(col, fz.rgb * min(el * .85, 5.), 1. - exp(-pow(t * fz.a * 1.1, 1.35)));
    }
    void main() {
      float s = vW.y, base = s * RISE; vec4 bed = bedAt(vP.xz, s); if (bed.g < -50. || abs(bed.g + base - vW.x) > .03) discard;
      vec4 wl = place(bed.a, 6), wt = place(bed.a, 7), fz = place(bed.a, 0), ab = place(bed.a, 1), sc = place(bed.a, 2), lp = place(bed.a, 3), et = place(bed.a, 4);
      vec3 P = vP, V = P - uCam; float dist = length(V); V /= dist; bool above = uCam.y > P.y;

      // ---- the surface: swell, chop, and rings spreading from the player
      float far = 1. / (1. + dist * .06); vec2 g = swell(P.xz).xz * et.x + (chop(P.xz * vec2(.45, .30) + 9.) * .006 + chop(P.zx * .8 + 3.) * .006 + chop(P.xz * 2.3 + 1.) * .013 * far + chop(P.zx * 3.7 + 4.) * .017 * far) * wt.y + (chop(P.xz * vec2(2.1, 2.5) + 2.) * mix(.016, .150, smoothstep(2., 13., dist)) + chop(P.xz * vec2(.9, 1.1) + 6.) * mix(.034, .060, smoothstep(2., 13., dist))) * max(wt.y - 1., 0.) * mix(1., far, .35) + chop(P.xz) * (.016 + et.x * 3.4) * far + chop(P.zx * 2.7 + 5.) * (.006 + et.x * 1.5) * far * far + chop(P.xz * 6.3 + 2.) * et.x * 1.7 * far * far * far + streak(P.xz) * et.x * 5.2 * far;
      bool sea = abs(bed.a - ${f(Z.SEA)}) < .5, flood = abs(bed.a - ${f(Z.FLOOD)}) < .5, own = sea || flood; float graze = smoothstep(.55, .12, abs(V.y)); if (sea) { float fe = mix(1., far, .55); g = swell(P.xz).xz * et.x + (chop(P.xz * 1.05) * .74 + chop(P.zx * 2.3 + 5.) * .20 * fe + streak(P.xz * 1.1) * .46) * mix(.46, 1.05, graze) * fe; float low_ = smoothstep(1.6, .35, uCam.y - P.y) * smoothstep(16., 2.5, dist); if (low_ > 0.) g += (chop(P.xz * 3.3 + 1.7) * .62 + chop(P.zx * 7.1 + 4.) * .40 + streak(P.xz * 4.2 + 3.) * .35) * low_; }
      if (flood) { float fe = mix(1., far, .6); g = swell(P.xz).xz * et.x + chop(P.xz * 1.1) * .42 * fe + chop(P.zx * 2.7 + 5.) * .27 * fe * fe + chop(P.xz * 6.3 + 2.) * .24 * far * fe + streak(P.xz * 1.5) * .85 * fe + streak(P.xz * 3.3 + 7.) * .50 * fe * far; }
      for (int i = 0; i < 10; i++) { vec4 r = uRip[i]; float age = uTime - r.z; if (r.w <= 0. || age > 4.) continue; vec2 d = P.xz - r.xy; float q = length(d) + 1e-3, e = q - age * 1.25; g += d / q * sin(e * 17.) * exp(-e * e * 9.) * exp(-age * 1.1) * r.w * .30; }
      vec3 N = normalize(vec3(-g.x, 1., -g.y)); vec3 E = lightAt(P.xz, s, lp.w); float el = lum(E); vec2 scr = gl_FragCoord.xy * uPx;

      if (!above) {                                         // from below: the room squeezed into a round window, and a silver ceiling around it
        vec3 T = refract(V, -N, 1.333); vec3 body = sc.rgb * E * 2.2 + vec3(.25, .5, .55) * E * web(P.xz * 1.2 + g) * .14 * exp(-ab.w * 2.); vec3 c = body;
        vec2 u = screen(P + T * 2.6), ua = clamp(dFdx(u), -.03, .03) * 1.7, ub = clamp(dFdy(u), -.03, .03) * 1.7;   // four looks for every point, or the fine lines of a tiled ceiling turn into worms
        if (dot(T, T) > .5) { vec3 room_ = vec3(0.); for (int i = 0; i < 4; i++) { vec2 o = i == 0 ? vec2(.375, .125) : i == 1 ? vec2(-.125, .375) : i == 2 ? vec2(.125, -.375) : vec2(-.375, -.125); room_ += texture(tScene, clamp(u + ua * o.x + ub * o.y, .002, .998)).rgb * .25; } float F = pow(1. - clamp(dot(T, N), 0., 1.), 4.); c = mix(room_, body, clamp(F + .04, 0., 1.)); }
        if (sea) sc.rgb *= 2.6 * exp(-max(P.y - uCam.y, 0.) * .11);
        outC = vec4(through(c, dist, E, ab, sc), 1.); return;
      }

      // ---- what lies beneath: bend the ray, see where it lands, try again from there. Over deep water the small ripples blur into one another
      float nv = max(dot(-V, N), .015), F = min(1., .02 + wt.x + .98 * pow(1. - nv, 5.)); vec3 S = world(scr), T = refract(V, N, .75); float d = clamp(P.y - S.y, .03, 4.), len = 0.; vec2 u = scr; float d0 = d;
      float blind = 0., pit = 0., edge = 0.; vec3 X = P;
      if (flood) {                                          // the floor drops from shelves into pits here, so the plan is asked how deep it is where the ray goes; the picture only lends its colours
        // how much floor one point of the picture covers per metre of depth, for the soft edge below: taken here, where everything is still smooth
        vec3 T0 = refract(V, vec3(0., 1., 0.), .75); vec2 A1 = T.xz / max(-T.y, .2), A0 = T0.xz / max(-T0.y, .2); vec4 dP = vec4(dFdx(P.xz), dFdy(P.xz)), d1 = vec4(dFdx(A1), dFdy(A1)), d0_ = vec4(dFdx(A0), dFdy(A0)); float e = 4., calm = 1., used = 1., Lq = 1.4; vec2 Q = P.xz;   // Q, Lq: where on its way the ray was judged to have landed
        for (int again = 0; again < 2; again++) {
          vec3 T2 = again == 0 ? T : refract(V, normalize(mix(vec3(0., 1., 0.), N, calm)), .75); float k = 1. / max(-T2.y, .2), e2 = 4., from = 0., L2 = 3.8; vec2 Q2 = P.xz;
          for (int i = 0; i < 5; i++) { float L = 1.4 + .6 * float(i); vec4 b = bedAt(P.xz + T2.xz * (L * k), s); float n = b.g < -50. ? .4 : P.y - base - b.r; if (n < L + .05) { e2 = n > from - .15 ? max(n, .05) : L; L2 = L; Q2 = P.xz + T2.xz * (L * k); break; } from = L; }   // a floor the ray has passed below already: then it is the side of the pit
          if (again == 0 || e2 > 1.5) { T = T2; e = e2; used = calm; Q = Q2; Lq = L2; } if (e2 < 1.5 || dist > 18.) break; calm = 1. / (1. + 1.6 * (min(e2, 2.3) - 1.3));   // over deep water the small ripples blur into one another
        }
        float k = 1. / max(-T.y, .2); pit = smoothstep(2.35, 3.1, e); X = P + T * (e * k);
        if (pit < .5) {                                     // on a shelf right beside a pit: as much of the point is dark as the pit covers of it, or the edge would be drawn in steps
          vec4 dq = dP + mix(d0_, d1, used) * Lq; vec2 w = sqrt(dq.xy * dq.xy + dq.zw * dq.zw) * 1.3 + 1e-4, c = fract(Q / ${f(SUBM)}), to = clamp(1. - (.5 - abs(c - .5)) * ${f(SUBM)} / w, 0., 1.);
          if (to.x + to.y > 0.) { vec2 past = sign(c - .5) * ((.5 - abs(c - .5)) * ${f(SUBM)} + .02), on = T.xz * (k * .6); vec4 bx = bedAt(Q + vec2(past.x, 0.), s), bz = bedAt(Q + vec2(0., past.y), s), bx2 = bedAt(Q + vec2(past.x, 0.) + on, s), bz2 = bedAt(Q + vec2(0., past.y) + on, s);   // over the edge, and still over the pit a step deeper: else the ray only clips a corner
            vec2 n = smoothstep(2.35, 3.1, P.y - base - max(vec2(bx.r, bz.r), vec2(bx2.r, bz2.r))) * step(-50., min(vec2(bx.g, bz.g), vec2(bx2.g, bz2.g))); edge = max(n.x * to.x, n.y * to.y); }
        }
         u = screen(X); vec3 q = world(clamp(u, .001, .999)); blind = smoothstep(.35, .7, distance(q, P + T * clamp(dot(q - P, T), 0., e * k))); float under = P.y - base - bedAt(q.xz, s).r; if (abs(under - P.y + q.y) < .16 && under < e - .35 || q.y > P.y + .015 || dot(q - P, V) < -.03) blind = 1.; /* a ball afloat before it, say, is not what lies beneath */ d = blind > .5 ? e : clamp(P.y - q.y, .03, 11.);
      } else {
        for (int i = 0; i < 4; i++) { len = d / max(-T.y, .2); u = screen(P + T * len); vec3 q = world(clamp(u, .001, .999)); float n = P.y - q.y; if (n < .02) break; d = min(mix(d, n, i == 0 ? 1. : .8), 4.); if (i == 1 && dist > 24.) break; }
        for (int i = 0; i < 4; i++) {                       // nothing that stands out of the water, nor the points along its edge, which have a little of its colour: they came out as dotted lines
          vec2 on = u - scr; float px = max(length(on / uPx), 1e-3); on *= (1.7 + px * .010) / px; if (P.y - world(clamp(u, .001, .999)).y > .015 && P.y - world(clamp(u + on, .001, .999)).y > .015) break; u = i == 3 ? scr : mix(scr, u, .55); d = i == 3 ? d0 : d; }
        d = max(P.y - world(clamp(u, .001, .999)).y, .03);
      }
      len = min(d / max(-T.y, .2), 40.); vec2 off = u - scr; vec3 low = texture(tScene, clamp(u, .001, .999)).rgb;
      if (!flood) { vec3 back = texture(tScene, clamp(u - off * 2.2 / max(length(off / uPx), 2.2), .001, .999)).rgb; low = mix(low, back, smoothstep(1.35, 1.8, lum(low) / (lum(back) + .004))); }   // the last point before a pale edge has a little of it: through deep water that would leave dots of pure blue
      {
        float split = flood ? .013 : .006, red = texture(tScene, clamp(scr + off * (1. - split), .001, .999)).r, blue = texture(tScene, clamp(scr + off * (1. + split), .001, .999)).b; vec2 jump = abs(log2(vec2((red + .02) / (low.r + .02), (blue + .02) / (low.b + .02))));
        low.rb = mix(vec2(red, blue), low.rb, smoothstep(.7, 1.5, jump));                                          // colours part a little, but not where the light meets the dark: that would draw a neon line
      }
      vec2 rim = smoothstep(vec2(-.0), vec2(.05), u) * smoothstep(vec2(-.0), vec2(.05), 1. - u); float seen = rim.x * rim.y * (1. - blind);
      if (seen < 1. && !sea) {                              // off the edge of the picture: work out the floor there
        vec3 q = flood ? X : P + T * max(vW.x - base - bed.r, .05) / max(-T.y, .2); vec4 b = bedAt(q.xz, s); vec2 by = q.xz; if (b.g < -50.) { b = bed; by = mix(P.xz, q.xz, .5); if (bedAt(by, s).g < -50.) by = P.xz; }   // behind the wall of the pool lies another room, with a light of its own
        float dp = max(vW.x - base - b.r, .05); vec4 fl = place(bed.a, 5); vec2 t = q.xz / fl.a, w = fwidth(t) + .02, j = abs(fract(t + .5) - .5); float line = max(1. - smoothstep(.012, .02 + w.x, j.x), 1. - smoothstep(.012, .02 + w.y, j.y));
        if (abs(bed.a - ${f(Z.NIGHT)}) < .5) { vec2 l = mod(q.xz, ${f(CELL * N)}) / fl.a, id = floor(l); fl.rgb = patches(id, l - id - .5, max(w.x, w.y) * .7 + .09); line = 0.; }   // floors are measured from the corner of their chunk
        // lit and drawn by the same rules as the real floor in surfFS: under the skylight of the cavern the sun, and the web of light only near it; joints of the large tiles paler under water
        bool cave = abs(bed.a - ${f(Z.CAVE)}) < .5, deck = abs(bed.a - ${f(Z.VIOLET)}) < .5 || abs(bed.a - ${f(Z.WHITE)}) < .5; vec3 shine = lightAt(by, s, lp.w) * .92; float sun_ = 0.; float threads_ = sc.w * exp(-dp * .22), c = cave ? threads(q.xz + chop(q.xz * .5) * .35) : web(q.xz + chop(q.xz * .5) * .5);
        if (cave) { float ht = roofAt(q.xz, s) - P.y + dp, g2 = gapAt(q.xz + vec2(.100, .130) * ht, s), soft = .04 + ht * .045; sun_ = smoothstep(soft, -soft, g2) * smoothstep(.15, .6, el); shine += drowned(dp) * sun_ * .98; threads_ *= mix(.20, 1.45, smoothstep(2.6, -.5, g2)); }
        vec3 fc = fl.rgb * mix(1., .2, line * (deck ? .47 : .8) * (1. - smoothstep(.25, .8, max(w.x, w.y)))) * shine * exp(-dp * (.4 + .35 * dp) * ab.w) * mix(vec3(1.), exp(-dp * ab.rgb), .7) * dance(c, threads_, cave ? mix(.35, 1.15, clamp(sun_ * 1.6, 0., 1.)) : 99.); if (b.r < -4. || pit > .5) fc *= .02; low = mix(fc, low, seen);
      }
      if (flood) low *= 1. + clamp(dot(g, vec2(.80, .45)) * 1.5, -.26, .40) * smoothstep(1.5, 5., dist);
      if (flood) { float dark = pit > .5 ? 1. : edge; low *= 1. - .95 * dark; sc.rgb *= mix(1., .10, max(edge, pit)); len = mix(len, max(len, 3.), dark); }   // no light gets down into the pits
      low = through(low, len, E, ab, sc);

      // ---- what it mirrors: follow the ray to the ceiling and look there in the mirror image. On a rough sea a ray that leaves low meets the next wave
      vec3 R = reflect(V, N); float hid = sea ? mix(.12, 1., smoothstep(-.04, mix(.62, .30, graze * smoothstep(3., 14., dist)), R.y)) : flood ? mix(.82, 1., smoothstep(-.04, .24, R.y)) : 1.; if (sea) hid = mix(hid, 1.9 * smoothstep(.16, .74, R.y), smoothstep(1.6, .35, uCam.y - P.y) * smoothstep(24., 5., dist)); R.y = max(R.y, .035); R = normalize(R); float top = roofAt(P.xz, s), t = min((top - P.y) / R.y, 34.); vec3 C = P + R * t, refl;
      if (uReflOn > .5 && abs(vW.x - uMirY) < .02) {
        vec3 mc = vec3(uCam.x, 2. * uMirY - uCam.y, uCam.z); vec2 X = mix(mc.xz, C.xz, clamp((uMirY - mc.y) / max(C.y - mc.y, 1e-3), 0., 1.)); C = bedAt(X, s).g < -50. ? vec3(P.x, uMirY, P.z) : mix(C, mc + (vec3(P.x, uMirY, P.z) - mc) * ((C.y - mc.y) / max(uMirY - mc.y, 1e-3)), smoothstep(1.2, 3.5, distance(X, P.xz) / (1. + dist * .25)));
        vec4 q = uReflM * vec4(C, 1.); vec2 r = q.xy / max(q.w, 1e-3); vec2 e = smoothstep(vec2(-.02), vec2(.06), r) * smoothstep(vec2(-.02), vec2(.06), 1. - r); vec4 im = textureLod(tRefl, clamp(r, .002, .998), own ? .2 : mix(.1, 1.2, 1. - far) + et.x + (wt.y - 1.) * .75); refl = im.rgb; float in_ = e.x * e.y * step(0., q.w); if (own) refl += (1. - im.a) * lampsOver(P, R, top, s, lp.rgb * (sea ? mix(2.6, 1., graze * smoothstep(2., 20., dist)) : flood ? 2.1 : 1.), fz, el, flood ? .030 * far : .012, sea ? mix(.10, 1.15, graze * smoothstep(2.5, 13., dist)) : 1.);
        if (in_ < 1.) refl = mix(overhead(P, R, top, s, .03, E, lp, vec4(wl.rgb, 99.)), refl, in_);
      } else refl = overhead(P, R, top, s, .03, E, lp, vec4(wl.rgb, 99.));
      if (abs(bed.a - ${f(Z.WHITE)}) < .5) refl *= mix(vec3(.80, .86, .82), vec3(2.7), smoothstep(1.2, 3.6, lum(refl)));   // silver and gold: only what shines is mirrored brightly
      if (abs(bed.a - ${f(Z.MINT)}) < .5) refl *= mix(vec3(.50, .62, .57), vec3(1.45), smoothstep(.9, 2.6, lum(refl)));   // dark green between bands of silver
      if (flood) refl *= mix(vec3(.50, .76, .84), vec3(1.), smoothstep(-.02, .26, N.y * dot(-V, N) * 2. + V.y));   // a wall seen low over the water takes its colour
      vec3 all_ = mix(low, refl * mix(hid, 1., sea ? smoothstep(4., 22., dist) : smoothstep(25., 70., dist)), F);
      if (sea) {                                            // before the wall with the eyes the water is milky and calm, as in video4 015s, 030s and 055s; the pale path still shows in it, and in the passage it is dark again
        vec2 a = uEye.xy - P.xz, b = P.xz - uEye.zw, o = max(max(a, b), 0.); float in_ = -max(max(a.x, b.x), max(a.y, b.y)), veil = smoothstep(14., 2., length(o)) * smoothstep(2.5, .3, in_) * (1. - .8 * smoothstep(.10, .45, lum(low) / max(el, .05)));
        all_ = mix(all_, vec3(.125, .205, .235) * (1. + clamp(dot(g, vec2(.80, .45)) * 1.1, -.35, .45) * smoothstep(20., 6., dist)) * el * mix(.4, 1., uPower), veil * mix(.56, .88, smoothstep(4., 17., dist)));
      }
      outC = vec4(airTo(all_, fz, dist, el, farOf(bed.a, fz, el)), 1.);
    }`;

  // Shafts of daylight under the cavern's skylight, gathered along each ray at a quarter of the size
  const farVS = COMMON + /* glsl */`out vec3 vV; void main() { vec4 e = inverse(projectionMatrix) * vec4(position.xy, 1., 1.); vV = transpose(mat3(viewMatrix)) * e.xyz; gl_Position = vec4(position.xy, 1., 1.); }`;      // e.z is -1, whatever the near plane is made of (passage.js)
  const farFS = COMMON + ENDLESS + LAWN + BOLT + /* glsl */`uniform float uWide; in vec3 vV; layout(location = 0) out vec4 o;
    // Where nothing has been built any more: whatever place lies out there in this direction goes on. uWide: the ground of the neighbourhood, uOpen: the ceiling of the sea, each with its storey; uHome: 1 or 2 if one stands in the sea or in the neighbourhood
    void main() {
      // Halfway out is far enough to be through any door, and nearer than where the upper parts of great halls are left out, which must not be taken for a view
      vec3 V = normalize(vV); vec2 at = uCam.xz + V.xz / max(length(V.xz), 1e-3) * uEdge * .54; float a = uWide > -1e4 ? bedAt(at, uWideS).a : -1., b = uOpen > 0. ? bedAt(at, uOpenS).a : -1.;
      bool home = uHome > .5, lawn = home ? uHome > 1.5 : abs(a - ${f(Z.MEADOW, 1)}) < .5 || abs(a - ${f(Z.WELL, 1)}) < .5, sea = home ? !lawn : abs(b - ${f(Z.SEA, 1)}) < .5;
      o = vec4(lawn && uWide > -1e4 ? (V.y > -.004 ? sky(V) + flash(V) : lawnBehind(V, uWide)) : sea && uOpen > 0. ? endless(V) : uFar, 1.);
    }`;
  // Dust in the air around the camera. It shows where there is light to catch, most of all right under a lamp or in the
  // sun of the cavern; what drifts close to the lens is out of focus. Under water the same specks are what floats in it
  const dustVS = COMMON + /* glsl */`
    uniform vec2 uPx; out vec2 vQ; out vec3 vC;
    void main() {
      float id = float(gl_InstanceID); vec3 r = h3(vec2(id, id * .37 + 3.)), q = h3(vec2(id * 1.7 + 9., id)), box = vec3(6.4, 3.4, 6.4);
      vec3 w = r * box + vec3(sin(uTime * .21 + q.x * 40.) * .30 + uTime * .016, sin(uTime * .16 + q.y * 40.) * .16 - uTime * .010, cos(uTime * .18 + q.z * 40.) * .30 + uTime * .011); w = mod(w - uCam + box * .5, box) - box * .5; float d = length(w); w += uCam; gl_Position = vec4(2., 2., 2., 1.); vQ = vec2(0.); vC = vec3(0.);
      float s = clamp(floor(w.y / RISE), 0., 7.); vec4 b = bedAt(w.xz, s); float H = s * RISE; bool wet = b.g > -90. && w.y < H + b.g, deep = uCamW > uCam.y; if (d > 3.2 || d < .16 || wet != deep) return;
      vec4 c = cellAt(w.xz, s); vec2 e = abs(fract(w.xz / ${f(CELL)}) - .5) * ${f(CELL)}; float under = c.r * .01 * smoothstep(1.5, .2, max(e.x, e.y)), zone = b.a, lit = .30 + 1.7 * under; if (zone == ${f(Z.CAVE, 1)}) lit = .26 + 3.2 * smoothstep(.15, -.35, gapAt(w.xz + vec2(.100, .130) * 2.6, s)); else if (zone == ${f(Z.MEADOW, 1)}) lit = .7; if (c.a > 100.5 && c.a < 117.) lit = .8;
      vec3 E = min(lightAt(w.xz, s, place(zone, 3).a), vec3(4.)) * lit * (.35 + 2.6 * q.x * q.x * q.x * q.x); float focus = abs(1. / d - 1. / 1.9), mm = .0014 + .0020 * q.y, px = projectionMatrix[1][1] * .5 / uPx.y, R = mm / d + focus * .0030, least = .85 / px, k = max(R, least);
      vC = E * vec3(1., .97, .90) * (mm * mm / (d * d)) / (k * k) * smoothstep(3.2, 2.2, d) * smoothstep(.16, .40, d) * (deep ? 1.6 : 4.2); vQ = position.xy; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); gl_Position.xy += position.xy * k * vec2(projectionMatrix[0][0], projectionMatrix[1][1]) * gl_Position.w;
    }`;
  const dustFS = /* glsl */`precision highp float; in vec2 vQ; in vec3 vC; layout(location = 0) out vec4 o; void main() { float a = smoothstep(1., .45, length(vQ)); if (a <= 0.) discard; o = vec4(vC * a, 0.); }`;
  // Rain round the camera: thin streaks, and where they end a small burst on the ground. None under a roof. By night one sees them only under the lamps
  const rainVS = COMMON + /* glsl */`
    uniform vec2 uPx; uniform float uLawn; out vec3 vQ; out vec4 vC;
    void main() {
      float id = float(gl_InstanceID), s = uLawn; vec3 r = h3(vec2(id, id * .37 + 3.)), q = h3(vec2(id * 1.7 + 9., id)); gl_Position = vec4(2., 2., 2., 1.); vQ = vec3(position.xy, 0.); vC = vec4(0.); if (q.z > uWx.x) return; vec3 w; float px = projectionMatrix[1][1] * .5 / uPx.y;
      if (gl_InstanceID % 5 > 0) {
        vec3 fall = vec3(1.1 + .5 * sin(uTime * .13), -9.2 - 1.6 * q.x, .7 + .4 * sin(uTime * .09 + 2.)), box = vec3(19., 9., 19.); w = mod(r * box + fall * uTime - uCam + box * .5, box) - box * .5; w.y += 1.2; float d = length(w); w += uCam; vec4 b = bedAt(w.xz, s); vec2 o = town(b); if (o.x < .5 || d < .5 || w.y < s * RISE + b.r) return;
        vec3 v = normalize(fall), side = normalize(cross(v, w - uCam)); float R = max(.0019, .60 / px * d), lamp = uWx.y * o.y * smoothstep(5.4, 3.6, w.y - s * RISE) * uPower;
        vec3 E = (vec3(1.02, 1.08, 1.16) * uDome * 1.15 + SODIUM * lamp * .85) * mix(.05, 1., uPower); float a = mix(.62, .34, uWx.y) * (.0019 / R) * smoothstep(9.4, 6., d) * smoothstep(.5, 1.4, d) * (.6 + .4 * q.y); vC = vec4(E * a * 1.6, a); w += side * position.x * R + v * position.y * (.17 + .07 * q.y); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
      } else {
        float k = uTime * (2.2 + q.x) + r.x * 7., age = fract(k); vec3 h = h3(vec2(id * 3.1, floor(k))); w = vec3(uCam.x + (h.x - .5) * 15., 0., uCam.z + (h.y - .5) * 15.); vec4 b = bedAt(w.xz, s); vec2 o = town(b); float d = distance(w.xz, uCam.xz); if (o.x < .5 || b.a == ${f(Z.MEADOW, 1)} || d > 7.5) return; w.y = s * RISE + b.r + .012;
        vec3 E = (vec3(1.02, 1.08, 1.16) * uDome * 1.2 + SODIUM * uWx.y * o.y * uPower) * mix(.05, 1., uPower); float a = .42 * (1. - age) * smoothstep(7.5, 4., d); vC = vec4(E * a, a * .6); vQ.z = 1. + age; vec3 side = normalize(vec3(-(w.z - uCam.z), 0., w.x - uCam.x)); w += side * position.x * (.014 + .042 * age) + vec3(0., (position.y * .5 + .5) * (.012 + .05 * sqrt(age)), 0.); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
      }
    }`;
  const rainFS = /* glsl */`precision highp float; in vec3 vQ; in vec4 vC; layout(location = 0) out vec4 o; void main() { float a; if (vQ.z < .5) a = (1. - vQ.x * vQ.x) * smoothstep(1., .55, abs(vQ.y)); else { vec2 p = vec2(vQ.x, vQ.y * .5 + .5); float r = length(p); a = smoothstep(.22, .0, abs(r - .74)) * (.35 + .65 * step(.35, fract(atan(p.y, p.x) * 3.3))); } if (a <= .01) discard; o = vC * a; }`;
  const raysFS = COMMON + /* glsl */`
    uniform sampler2D tDepth; uniform mat4 uInv; uniform float uRoof, uRayS; in vec2 vUV; layout(location = 0) out vec4 o;
    void main() {
      vec4 p = uInv * vec4(vUV * 2. - 1., texture(tDepth, vUV).r * 2. - 1., 1.); vec3 V = p.xyz / p.w - uCam; float len = min(length(V), 38.), s = 0.; V = normalize(V); float j = h1(gl_FragCoord.xy + fract(uTime * 3.7) * 61.); vec2 slope = vec2(.100, .130);
      for (int i = 0; i < 16; i++) {
        float k = (float(i) + j) / 16., t = len * k * k; vec3 X = uCam + V * t; float up = uRoof - X.y; if (up < 0.) break; if (X.y < uCamW) continue;
        float g = gapAt(X.xz + slope * up, uRayS), lit = smoothstep(.10 + up * .05, -.10 - up * .05, g), dust = .55 + .9 * textureLod(tNoise, X.xz * .06 + vec2(X.y * .05, uTime * .006), 0.).r; s += lit * dust * exp(-t * .045) * 2. * k * len / 16.;
      }
      o = vec4(vec3(.86, .97, 1.) * s * (.55 + .9 * pow(max(dot(V, vec3(.0987, .9868, .1283)), 0.), 3.)), 1.);
    }`;

  // ---- whole-picture passes --------------------------------------------------------------------
  const quadVS = /* glsl */`out vec2 vUV; void main() { vUV = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
  // For cards without multisampling: the finished picture and its depth, copied to where the water will be drawn
  const copyFS = /* glsl */`precision highp float; precision highp sampler2D; uniform sampler2D tScene, tDepth; in vec2 vUV; layout(location = 0) out vec4 o; void main() { o = vec4(texture(tScene, vUV).rgb, 1.); gl_FragDepth = texture(tDepth, vUV).r; }`;
  const downFS = /* glsl */`
    precision highp float; uniform sampler2D tSrc; uniform vec2 uPx; uniform float uFirst; in vec2 vUV; layout(location = 0) out vec4 o;
    vec3 s(vec2 d) { vec3 c = texture(tSrc, vUV + d * uPx).rgb; if (any(isnan(c)) || any(isinf(c))) return vec3(0.); c = min(c, vec3(12.)); if (uFirst > 0.) { c *= uFirst; float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.55, 1.5, l); } return c; }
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
      vec3 c = mix(vec3(.138, .237, .530), vec3(.064, .143, .418), smoothstep(0., .85, y)); c = mix(c, vec3(.222, .345, .612), exp(-y * 13.) * .55); c += vec3(.35, .30, .2) * pow(max(dot(d, uSun), 0.), 24.) * .5;
      float k = cloud(d, up);
      if (k > 0.) {
        m = smoothstep(0., mix(.60, .10, smoothstep(-.05, .45, up)), k); float l = cloud(normalize(d + uSun * .032 + vec3(0., .014, 0.)), u2), l2 = cloud(normalize(d + uSun * .11 + vec3(0., .05, 0.)), u2), sh = (.36 + clamp((k - l) * 1.45, -.42, .5) + clamp((k - l2) * .46, -.32, .42)) * mix(.42, 1., smoothstep(-.15, .80, up));
        c = mix(c, mix(vec3(.27, .32, .46), vec3(1.), clamp(sh, 0., 1.)), m);
      }
      o = vec4(sqrt(clamp(c, 0., 1.)), m);
    }`;

  const lensFS = /* glsl */`
    precision highp float; precision highp sampler2D; uniform sampler2D tSrc, tBloom, tWater, tNoise, tRays; uniform float uRays, uVig, uHalo, uTime, uExp, uUnder, uTape, uFade, uAspect, uGlitch, uCrisp; uniform vec2 uRes, uTurn; in vec2 vUV; layout(location = 0) out vec4 o;
    float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    vec3 film(vec3 x) { x *= .72; return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
    void main() {
      vec2 asp = vec2(uAspect, 1.), uv = vUV; float t30 = floor(uTime * 30.);
      // The tape slips: one band torn into hairs, one that is only noise, a few thin lines, and the colours run sideways
      vec2 dots = vUV * uRes * 720. / uRes.y, bleed = vec2(0.); float ev = floor(uTime * 1.7), snow = 0., rule = 0., dash = 0.;
      if (uGlitch > 0.) {
        float y = vUV.y, tear = fract(h(vec2(ev, 3.)) + uTime * .22), white = fract(h(vec2(ev, 7.)) * .5 + .45 + uTime * .5), in_ = smoothstep(.058, .034, abs(y - tear)), strand = h(vec2(floor(dots.x / 2.), t30 * .5 + floor(dots.x / 90.))) - .5;
        uv.x += uGlitch * (.05 * exp(-pow((y - tear + .03) * 13., 2.)) + .012 * sin(y * 31. + uTime * 40.) * exp(-pow((y - tear) * 6., 2.)) + (h(vec2(floor(y * 200.), t30)) - .5) * .004);
        uv.y += uGlitch * in_ * (.085 + strand * .11 * (.35 + .65 * h(vec2(floor(dots.x / 34.), ev)))); uv.y = fract(uv.y + step(.94, h(vec2(t30, 3.))) * .11 * uGlitch); bleed = vec2(.0065 + .010 * in_, 0.) * uGlitch;
        snow = smoothstep(.030, .027, abs(y - white)); float px = 1.3 / 720., q1 = fract(h(vec2(ev, 11.)) + uTime * .05), q2 = q1 + .026, q3 = fract(h(vec2(ev, 13.)) - uTime * .04), ry = floor(dots.y / 2.);
        rule = max(max(smoothstep(px, 0., abs(y - q1)), smoothstep(px, 0., abs(y - q2))), max(smoothstep(px, 0., abs(y - q3)), smoothstep(px, 0., abs(y - tear - .062))));
        dash = step(q1, y) * step(y, q2) * step(.80, h(vec2(floor(dots.x / 26. + ry * 3.7), ry + t30))) * step(.35, h(vec2(floor(dots.x / 2.), ry)));
      }
      float lines = floor(uv.y * 240.); uv.x += uTape * ((h(vec2(lines, t30)) - .5) * .0005 + smoothstep(.992, 1., sin(uv.y * 2.3 - uTime * .31)) * (h(vec2(lines, t30)) - .5) * .0016);
      // a wide old lens: the middle comes closer, straight lines bow, the corners stay where they are
      vec2 c = uv - .5; float r2 = dot(c * asp, c * asp) / (.25 * dot(asp, asp)), bk = mix(.045, .285, uTape); vec2 q = c * (1. - bk + bk * r2);
      if (uUnder > 0.) q += (texture(tWater, uv * .7 + uTime * .03).xy - .5) * .05 * uUnder;
      vec3 col = vec3(0.); vec2 ca = q * r2 * (.0012 + uTape * .0062) + bleed, turn = uTurn * uTape; float j = h(gl_FragCoord.xy + t30) - .5;
      bool spin = dot(turn, turn) > 4e-7; int taps = spin ? 4 : 1; for (int i = 0; i < taps; i++) { vec2 p = .5 + q + (spin ? turn * ((float(i) + .5 + j) / 4. - .5) : vec2(0.)); col += vec3(texture(tSrc, p + ca).r, texture(tSrc, p).g, texture(tSrc, p - ca).b); } col /= float(taps);
      if (uCrisp > 0. && !spin) {                           // drawn smaller than the window: what the enlarging has softened is brought out again, less where it is very bright, or lamps would get rims
        vec2 px = 1. / vec2(textureSize(tSrc, 0)), p = .5 + q; vec3 a = texture(tSrc, p + vec2(px.x, 0.)).rgb, b = texture(tSrc, p - vec2(px.x, 0.)).rgb, c1 = texture(tSrc, p + vec2(0., px.y)).rgb, d = texture(tSrc, p - vec2(0., px.y)).rgb, lo = min(min(a, b), min(c1, d)), hi = max(max(a, b), max(c1, d));
        vec3 more = (col - (a + b + c1 + d) * .25) * uCrisp / (1. + hi * uExp * .8); col = clamp(col + more, min(lo, col) * .94, max(hi, col) * 1.06);
      }
      if (any(isnan(col)) || any(isinf(col))) col = texture(tSrc, .5 + q + vec2(0., 3.) / vec2(textureSize(tSrc, 0))).rgb;   // a pixel that came out as no number at all: take the one next to it, or the glow makes a black block of it
      col += texture(tBloom, .5 + q).rgb * uHalo / max(uExp, .02);
      if (uRays > 0.) col += texture(tRays, .5 + q).rgb * uRays;
      col *= uExp; col *= mix(1. - r2 * .30, pow(max(1. - r2 * .72, 0.), 1.5 * uVig), uTape);
      col = film(col); col = pow(col, vec3(1. / 2.2)); col = mix(col, col * col * (3. - 2. * col), .10);
      float g1 = h(gl_FragCoord.xy + fract(uTime * 7.13) * 311.) - .5, g2 = h(floor(gl_FragCoord.xy / 2.) + fract(uTime * 5.7) * 173.) - .5; col += (g1 * .016 + g2 * .016 * uTape) * (1.15 - dot(col, vec3(.33)));
      col = mix(col, col * .985 + .007, uTape);
      if (uGlitch > 0.) {
        float ry = floor(dots.y / 2.), shred = smoothstep(.56, .70, texture(tNoise, vec2(dots.x * .0016 + h(vec2(ry, t30)) * 7., ry * .37 + t30 * .13)).b) * (.4 + .6 * h(vec2(floor(dots.x / 2.), ry + t30)));
        col = mix(col, vec3(.93, .95, .95) * (1. - .75 * shred), snow * uGlitch); col = mix(col, vec3(.16, .15, .17), rule * .8 * uGlitch); col = mix(col, vec3(.94), dash * uGlitch);
      }
      o = vec4(col * uFade, 1.);
    }`;

  // Grass around the camera, on a grid that travels with it: cards painted with a strip of lawn, close together near by, wider
  // apart and turned to the camera further out. uTuft: cards along a side, metres between them, where they begin, where they end
  // uStep, uChute: x0 z0 x1 z1 of the nearest steps that stand on the lawn, and of the low end of the slide there: no tuft comes up through them
  const grassVS = COMMON + /* glsl */`
    uniform float uLawn; uniform vec4 uTuft, uStep, uChute; out vec3 vC, vT; out float vE;
    void main() {
      int n = int(uTuft.x); float sp = uTuft.y; vec2 c = floor(uCam.xz / sp) + vec2(float(gl_InstanceID % n), float(gl_InstanceID / n)) - uTuft.x * .5, m = mod(c, 4096.); vec3 r = h3(m), q = h3(m + 57.3); vec2 p = (c + r.xy) * sp, e = p - uCam.xz;
      float d = length(e), s = uLawn, k = smoothstep(uTuft.z - .8, uTuft.z + .8, d + r.z) * (1. - smoothstep(uTuft.w * .72, uTuft.w, d + r.z * 1.5)); vec2 b = p / ${f(SUBM)} - .5, i = floor(b), f = b - i; vec4 A = bedAt((i + .5) * ${f(SUBM)}, s), B = bedAt((i + vec2(1.5, .5)) * ${f(SUBM)}, s), C = bedAt((i + vec2(.5, 1.5)) * ${f(SUBM)}, s), D = bedAt((i + 1.5) * ${f(SUBM)}, s);
      vec4 own = bedAt((floor(p / ${f(SUBM)}) + .5) * ${f(SUBM)}, s); if (own.a == ${f(Z.MEADOW, 1)}) { if (A.a != own.a) A = own; if (B.a != own.a) B = own; if (C.a != own.a) C = own; if (D.a != own.a) D = own; }   // right up to a kerb or a wall, no further: where the lawn goes on only as a picture on the wall, the real tufts hide the seam
      vec4 beside = bedAt((floor((p + (step(.5, fract(p / ${f(SUBM)})) * 2. - 1.) * .21) / ${f(SUBM)}) + .5) * ${f(SUBM)}, s);   // no tuft inside the wall: it would come out on its other side
      if (k <= .02 || p.x > uStep.x && p.y > uStep.y && p.x < uStep.z && p.y < uStep.w || p.x > uChute.x && p.y > uChute.y && p.x < uChute.z && p.y < uChute.w || own.a != ${f(Z.MEADOW, 1)} || bedAt((floor((p + (step(.5, fract(p / ${f(SUBM)})) * 2. - 1.) * .05) / ${f(SUBM)}) + .5) * ${f(SUBM)}, s).a == ${f(Z.WELL, 1)} || beside.a != ${f(Z.MEADOW, 1)} && beside.a != ${f(Z.WELL, 1)}) { gl_Position = vec4(2., 2., 2., 1.); return; }
      float rim = bedAt((floor((p + (step(.5, fract(p / ${f(SUBM)})) * 2. - 1.) * .30) / ${f(SUBM)}) + .5) * ${f(SUBM)}, s).a == ${f(Z.WELL, 1)} ? .5 : 1.;   // tufts beside a kerb are narrower, so that they do not lie on the pavement
      bool near = uTuft.z < 0.; vec2 ground = mix(mix(A.rb, B.rb, f.x), mix(C.rb, D.rb, f.x), f.y); float patchy = textureLod(tNoise, p * .035, 0.).r, dry = smoothstep(.60, .82, textureLod(tNoise, p * .11 + .4, 0.).b) * .30, t = position.y, a = q.x * 6.2832;
      float bare = smoothstep(.60, .74, textureLod(tNoise, p * .42 + .2, 0.).b) * (1. - smoothstep(6., 14., d));   // here and there it is thin, short and the colour of earth (video2 055s)
      vec2 side = vec2(cos(a), sin(a)); if (!near) side = normalize(vec2(-e.y, e.x) / max(d, .01) + side * .85);   // facing the eye, but none too exactly: all of them square to it stood in curved rows, like terraces
      float H = (.185 + .085 * r.z + .085 * patchy) * (1. - .42 * bare) * k, W = sp * (near ? 3.7 : 2.6) * rim;
      vec2 lean = vec2(-side.y, side.x) * (q.y - .5) * .75 + vec2(.10, .05) + .07 * vec2(sin(uTime * 1.3 + p.x * .8), cos(uTime * 1.1 + p.y * .7));
      vec3 w = vec3(p.x, ground.x + s * RISE - .03, p.y) + vec3(side.x, 0., side.y) * position.x * W * .5 + vec3(lean.x * t * t, t, lean.y * t * t) * H;
      // How far a blade may go where the lawn ends: at a wall no further than into it; at a kerb, whose stone lies 15 cm wide on the lawn's side, it stands before the stone and only its tip hangs over; beside a pavement likewise
      { vec2 to = step(.5, fract(p / ${f(SUBM)})) * 2. - 1., mid_ = (floor(p / ${f(SUBM)}) + .5) * ${f(SUBM)}, edge_ = mid_ + to * ${f(SUBM / 2)}; vec4 X = bedAt(mid_ + vec2(to.x * ${f(SUBM)}, 0.), s), Q = bedAt(mid_ + vec2(0., to.y * ${f(SUBM)}), s); vec2 kerb = vec2(mix(-.17, -.05, t), mix(-.02, .06, t));
        if (X.a != ${f(Z.MEADOW, 1)}) w.x = edge_.x + to.x * min((w.x - edge_.x) * to.x, X.a != ${f(Z.WELL, 1)} ? .12 : X.r < -.06 ? kerb.x : kerb.y); if (Q.a != ${f(Z.MEADOW, 1)}) w.z = edge_.y + to.y * min((w.z - edge_.y) * to.y, Q.a != ${f(Z.WELL, 1)} ? .12 : Q.r < -.06 ? kerb.x : kerb.y); }
      vT = vec3(q.z + position.x * .5 * W * (near ? 1. : .5), t, smoothstep(4., 12., d)); vE = rim < 1. ? position.x : 0.;
      vC = 1.42 * vec3(.74, .84, .74) * mix(mix(vec3(.158, .240, .038), vec3(.236, .322, .062), patchy), vec3(.32, .28, .12), dry) * mix(vec3(1.), mix(vec3(.87, 1.03, 1.22), vec3(1.12, .99, .80), fract(q.x * 5.7)), 1. - .6 * smoothstep(4., 12., d)) * mix(vec3(1.), vec3(1.28, .92, 1.50), bare * .75) * (.80 + .40 * q.y) * (1. - .12 * smoothstep(2.2, 4.5, d) + .15 * smoothstep(4.5, 7., d) - .20 * smoothstep(6.5, 14., d)) * (vec3(2.54, 2.29, 1.77) * uBeam * ground.y + vec3(1.03, 1.28, 1.66) * uDome * (.45 + .55 * mix(ground.y, 1., uWx.x * .6)) + (uWx.y > 0. ? SODIUM * .62 * uWx.y * mix(mix(town(A).y, town(B).y, f.x), mix(town(C).y, town(D).y, f.x), f.y) : vec3(0.))) * (1. - .16 * uWx.z) * mix(.035, 1., uPower); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
    }`;
  const grassFS = COMMON + /* glsl */`uniform sampler2D tBlade; uniform float uCut; in vec3 vC, vT; in float vE; layout(location = 0) out vec4 outC;
    // vE: tufts beside a kerb are round, their blades shorter and shorter towards both ends, or the end of one would lie on the pavement like a cut
    void main() { float v = vT.y / ((1.01 - vE * vE) * (vT.z > .01 ? 1. - .55 * vT.z * smoothstep(.62, .30, textureLod(tNoise, vec2(vT.x * .55, .37), 0.).b) : 1.)); if (v > 1.) discard; vec4 t = texture(tBlade, vec2(vT.x, 1. - v)); float a = clamp((t.a - .42) / max(fwidth(t.a), .02) + .5, 0., 1.); if (a < uCut) discard; outC = vec4(vC * mix(vec3(1.), vec3(1.45, 1.10, 1.5), t.g) * mix(t.r * 2., .98, vT.z * .40) * mix(mix(.21, .47, vT.z), 1.27, vT.y * (.45 + .55 * vT.y)), a);
      { float up = smoothstep(.10, .75, vT.y), far_ = 1. - .75 * vT.z; outC.rgb *= mix(vec3(1.04, 1.20, .50), vec3(1.), mix(1., up, far_)) * (1. - .12 * far_); outC.rgb += dot(vC, vec3(.34)) * vec3(.62, .70, .80) * up * smoothstep(.48, .95, t.r) * far_; }   // green at the root; the light blades mirror a little of the sky
      if (uPower < .9) { float g = step(.66, fract(sin(floor(vT.x * 150.) * 12.99) * 437.5)) * smoothstep(.30, .95, vT.y) * (1. - uPower); outC.rgb = mix(outC.rgb, vec3(dot(outC.rgb, vec3(.4, .5, .1))) * vec3(.84, 1.10, .46) * 15., g * .8); } }`;   // with the sun switched off some blades still catch the sky

  BR.glsl = { farVS, farFS, dustVS, dustFS, rainVS, rainFS, raysFS, grassVS, grassFS, surfVS, surfFS, markFS, glassFS, waterVS, waterFS, quadVS, copyFS, downFS, upFS, skyFS, lensFS };
});
