/* The picture: first what the water mirrors, then the rooms, then the water over them, then bloom and the camera's lens. */
'use strict';
BR.module(function (BR) {
  const { RISE, ATLAS, N, SUB, FLOORS, PLACES, Z, clamp } = BR, G = BR.glsl, V = v => ({ value: v });

  // ---- what the shaders know about the building, by position -----------------------------------
  // Every texture holds ATLAS x ATLAS chunks of each storey, side by side, and wraps around as you walk
  BR.Atlas = class {
    constructor(renderer, bit) {                            // bit: made bit by bit, one with every call of more()
      this.r = renderer; const RES = BR.LMRES, W = ATLAS * 4, H = ATLAS * Math.ceil(FLOORS / 4), half = THREE.HalfFloatType, byte = THREE.UnsignedByteType;
      const mk = (Type, n, m, type, filter, fill) => { const a = new Type(n * m * 4); if (fill) for (let i = 0; i < a.length; i += 4) a.set(fill, i); const t = new THREE.DataTexture(a, n, m, THREE.RGBAFormat, type); t.minFilter = t.magFilter = filter; t.generateMipmaps = false; t.needsUpdate = true; return t; };
      const pair = (Type, k, type, filter, fill) => { const t = mk(Type, W * k, H * k, type, filter, fill), s = mk(Type, k, k, type, filter); renderer.initTexture(t); t.image = { data: null, width: W * k, height: H * k }; return { t, s, k }; };
      this.left = [() => { this.light0 = pair(Uint16Array, RES, half, THREE.LinearFilter); }, () => { this.light1 = pair(Uint16Array, RES, half, THREE.LinearFilter); }, () => { this.beds = pair(Uint16Array, N * SUB, half, THREE.LinearFilter, [BR.half(-20), BR.half(-99), BR.half(9), 0]); }, () => { this.cells = pair(Uint8Array, N, byte, THREE.NearestFilter); }]; if (!bit) while (this.more());
      this.flick = mk(Uint8Array, W, H, byte, THREE.NearestFilter, [255, 255, 255, 255]); this.pos = new THREE.Vector2(); this.dry = new Uint16Array(N * SUB * N * SUB * 4); for (let i = 0; i < this.dry.length; i += 4) this.dry.set([BR.half(-20), BR.half(-99), BR.half(9), 0], i);
    }
    more() { const f = this.left.shift(); if (f) f(); return !!f; }
    spot(cx, cz, s) { return [BR.mod(cx, ATLAS) + (s % 4) * ATLAS, BR.mod(cz, ATLAS) + (s >> 2) * ATLAS]; }
    put(p, x, y, data) { p.s.image.data = data; p.s.needsUpdate = true; this.pos.set(x * p.k, y * p.k); this.r.copyTextureToTexture(p.s, p.t, null, this.pos); }
    light(cx, cz, s, d) { const [x, y] = this.spot(cx, cz, s); this.put(this.light0, x, y, d.t0); this.put(this.light1, x, y, d.t1); }
    ground(cx, cz, s, bed, cells) { const [x, y] = this.spot(cx, cz, s); this.put(this.beds, x, y, bed || this.dry); if (cells) this.put(this.cells, x, y, cells); }
  };

  // Per-place numbers for the shaders, a column each
  function placeTexture() {
    const n = PLACES.length, d = new Float32Array(n * 8 * 4), NATURAL = { [Z.SEA]: 0.1, [Z.CAVE]: 0.92, [Z.VIOLET]: 0.45, [Z.NIGHT]: 0.4, [Z.WHITE]: 0.35, [Z.MEADOW]: 1, [Z.TERMINAL]: 0.7 };   // share of the light that does not come out of a socket
    const BASIN = { [Z.FLOOD]: [0.80, 0.84, 0.86, 0.2], [Z.SEA]: [0.05, 0.06, 0.06, 0.4], [Z.CAVE]: [0.72, 0.80, 0.80, 0.2], [Z.MINT]: [0.40, 0.60, 0.52, 0.04], [Z.VIOLET]: [0.31, 0.49, 0.68, 0.4], [Z.NIGHT]: [0.12, 0.26, 0.46, 0.15], [Z.WHITE]: [0.25, 0.35, 0.34, 0.4] };
    PLACES.forEach((p, i) => { const row = (r, v) => d.set(v, (i + r * n) * 4); row(0, [...p.fog, p.haze]); row(1, [...p.absorb, p.murk]); row(2, [...p.scatter, p.caustic]); row(3, [...p.light.map(v => v * p.lamp), NATURAL[i] || 0]); row(4, [p.swell, p.lift, p.ceil, i in BASIN ? p.sea : -99]); row(5, BASIN[i] || [0.5, 0.5, 0.5, 0.3]); row(6, [...p.wall, p.gloss]); row(7, [p.mirror, p.ripple, p.sight, 0]); });
    const t = new THREE.DataTexture(d, n, 8, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
  }
  // A round sheet of water, finest in the middle, that travels with the camera
  function waterSheet() {
    const rings = 108, seg = 192, p = new Float32Array((rings * seg + 1) * 3), ix = []; for (let i = 0; i < rings; i++) { const r = 0.1 * Math.pow(1500, i / (rings - 1)); for (let j = 0; j < seg; j++) { const a = (j + (i & 1) * 0.5) / seg * 6.283185307, k = (1 + i * seg + j) * 3; p[k] = Math.cos(a) * r; p[k + 2] = Math.sin(a) * r; } }
    for (let j = 0; j < seg; j++) ix.push(0, 1 + (j + 1) % seg, 1 + j); for (let i = 0; i + 1 < rings; i++) for (let j = 0; j < seg; j++) { const a = 1 + i * seg + j, b = 1 + i * seg + (j + 1) % seg, c = a + seg, d = b + seg; if (i & 1) ix.push(a, d, c, a, b, d); else ix.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(ix); return g;
  }

  BR.View = class {
    constructor(canvas) {
      const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
      r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.autoClear = false; r.info.autoReset = false;
      this.scene = new THREE.Scene(); this.wet = new THREE.Scene(); this.stage = new THREE.Group(); this.scene.add(this.stage);      // stage: what belongs to the chunks
      this.back = new THREE.Scene(); this.eye = new THREE.PerspectiveCamera(); this.eye.rotation.order = 'YXZ'; this.annex = null;      // another level, seen through an opening (passage.js)
      this.camera = new THREE.PerspectiveCamera(86, 1, 0.05, 170); this.camera.rotation.order = 'YXZ'; this.mirror = new THREE.PerspectiveCamera();
      Object.assign(this, { scale: 1, samples: 4, tape: 0.75, fade: 1, exposure: 0.3, under: 0, vig: 1, halo: 0.21, glitch: 0, sole: -1e6, still: false, mirrorOn: false, mirrorY: 0, levels: [], camW: -1e6, edge: 80, fogCol: new THREE.Color(0.2, 0.18, 0.06), farCol: new THREE.Color(0.2, 0.18, 0.06), yaw: 0, pitch: 0 });
      const tex = {}; for (const k of ['tLM0', 'tLM1', 'tNoise', 'tWater', 'tFlick', 'tCell', 'tBed', 'tSky', 'tFault', 'tAlb', 'tNrm', 'tInk', 'tRefl', 'tScene', 'tDepth']) tex[k] = V(null);
      this.U = Object.assign(tex, { tZone: V(placeTexture()), uCam: V(new THREE.Vector3()), uFog: V(this.fogCol), uFar: V(this.farCol), uSun: V(new THREE.Vector3(...BR.SUN)), uBeam: V(new THREE.Color(1, 1, 1)), uDome: V(new THREE.Color(1, 1, 1)), uTone: V(new THREE.Color(1, 1, 1)), uSheen: V(new THREE.Color(1, 1, 1)), uWx: V(new THREE.Vector4()), uBolt: V(new THREE.Vector4(1, 0, 0, 0)), uLamps: V(Array.from({ length: 12 }, () => new THREE.Vector4(0, -999, 0, 0))), uTime: V(0), uPower: V(1), uFault: V(0), uKeep: V(1), uFar_: V(0), uSat: V(new THREE.Matrix3()), uEdge: V(80), uReflM: V(new THREE.Matrix4()), uVP: V(new THREE.Matrix4()), uInv: V(new THREE.Matrix4()), uReflOn: V(0), uPass: V(0), uMirY: V(0), uCamW: V(-1e6), uPx: V(new THREE.Vector2()), uRip: V(Array.from({ length: 10 }, () => new THREE.Vector4())) });
      const mk = (vs, fs, u, o) => new THREE.ShaderMaterial(Object.assign({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms: u }, o));
      this.beside = r.extensions.has('KHR_parallel_shader_compile'); this.storm = this.beside ? null : true; this.surface = mk(G.surfVS, G.surfFS, this.U, { defines: this.beside ? { FAIR: 1 } : {} }); const pane = more => mk(G.surfVS, G.glassFS, this.U, Object.assign({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }, more)); this.another = () => [mk(G.surfVS, G.surfFS, this.U), pane()]; this.marks = mk(G.surfVS, G.markFS, this.U, { defines: { MARK: 1 }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor });
      this.glass = pane({ defines: this.beside ? { FAIR: 1 } : {} });
      this.water = mk(G.waterVS, G.waterFS, this.U, { defines: { FAIR: 1 }, side: THREE.DoubleSide }); const sheet = waterSheet(); this.sheets = [0, 1, 2].map(() => { const m = new THREE.Mesh(sheet, this.water); m.frustumCulled = false; m.visible = false; this.wet.add(m); return m; });
      this.U.uRide = V(new THREE.Vector4()); this.U.uLead = V(new THREE.Vector4(0, 1, 0, 0)); this.U.uBend = V(new THREE.Vector4()); this.U.uBow = V(new THREE.Vector3()); this.U.uGlim = V(new THREE.Vector4()); this.U.uHere = V(new THREE.Vector3(-9, -9, 1)); this.U.uOpen = V(0); this.U.uWide = V(-1e6); this.wide = -1e6; this.seaCol = new THREE.Color(1, 1, 1); this.U.uSeaFar = V(this.seaCol); this.U.uOpenS = V(0); this.U.uWideS = V(0); this.U.uHome = V(0); this.openS = this.wideS = this.home = 0; this.U.uLawn = V(0); this.U.uGlare = V(0); this.U.uCalm = V(0); this.U.uEye = V(new THREE.Vector4(1e6, 1e6, 1e6, 1e6)); this.U.uStep = V(new THREE.Vector4()); this.U.uChute = V(new THREE.Vector4()); this.U.uTurf = V(24); this.U.tBlade = V(null); this.U.uCut = V(0.06); this.grass = -1;
      this.lawns = [[102, 0.14, 0, 7.1, 2], [134, 0.36, 5.0, 24, 1]].map(([n, sp, from, to, parts]) => {
        const g = new THREE.InstancedBufferGeometry(), p = [], ix = []; for (let i = 0; i <= parts; i++) p.push(-1, i / parts, 0, 1, i / parts, 0); for (let i = 0; i < parts; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setIndex(ix); g.instanceCount = n * n;
        const m = new THREE.Mesh(g, mk(G.grassVS, G.grassFS, Object.assign({}, this.U, { uTuft: V(new THREE.Vector4(n, sp, from || -9, to)) }), { side: THREE.DoubleSide, alphaToCoverage: true })); m.frustumCulled = false; m.visible = false; this.scene.add(m); return m;
      });
      { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 300;
        this.dust = new THREE.Mesh(g, mk(G.dustVS, G.dustFS, this.U, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor })); this.dust.frustumCulled = false; this.dust.visible = false; this.dust.renderOrder = 9; this.scene.add(this.dust);
        const h = new THREE.InstancedBufferGeometry(); h.setAttribute('position', g.attributes.position); h.setIndex(g.index); h.instanceCount = 7000; this.rain = new THREE.Mesh(h, mk(G.rainVS, G.rainFS, this.U, { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); this.rain.frustumCulled = false; this.rain.visible = false; this.rain.renderOrder = 8; this.scene.add(this.rain); }
      // Was any of the water really seen? The card is asked, and answers a frame or two later. Hidden water needs no mirror
      const gl = r.getContext(), ANY = gl.ANY_SAMPLES_PASSED_CONSERVATIVE; this.frameNo = 0; this.watch = this.sheets.map(m => { const w = { q: gl.createQuery(), last: 0, busy: false, open: false }; m.onBeforeRender = () => { if (!w.busy) { gl.beginQuery(ANY, w.q); w.open = true; } }; m.onAfterRender = () => { if (w.open) { gl.endQuery(ANY); w.open = false; w.busy = true; } }; return w; });
      this.look = () => { this.frameNo++; for (const w of this.watch) if (w.busy && gl.getQueryParameter(w.q, gl.QUERY_RESULT_AVAILABLE)) { if (gl.getQueryParameter(w.q, gl.QUERY_RESULT)) w.last = this.frameNo; w.busy = false; } };
      // full-screen passes
      const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
      this.flat = new THREE.Scene(); this.flatCam = new THREE.Camera(); this.quad = new THREE.Mesh(tri); this.quad.frustumCulled = false; this.flat.add(this.quad);
      this.copy = new THREE.Mesh(tri, mk(G.quadVS, G.copyFS, this.U, { depthFunc: THREE.AlwaysDepth, blending: THREE.NoBlending })); this.copy.frustumCulled = false; this.copy.renderOrder = -1; this.wet.add(this.copy);
      const fs = this.fs = (f, u) => mk(G.quadVS, f, u, { depthTest: false, depthWrite: false, blending: THREE.NoBlending });
      this.down = fs(G.downFS, { tSrc: V(null), uPx: V(new THREE.Vector2()), uFirst: V(0) }); this.up = fs(G.upFS, { tSrc: V(null), tAdd: V(null), uPx: V(new THREE.Vector2()), uMix: V(1) });
      this.lens = fs(G.lensFS, { tSrc: V(null), tBloom: V(null), tWater: V(null), tNoise: V(null), tRays: V(null), uRays: V(0), uHalo: V(.21), uVig: V(1), uTime: V(0), uExp: V(1), uUnder: V(0), uTape: V(0), uFade: V(1), uAspect: V(1), uGlitch: V(0), uCrisp: V(0), uRes: V(new THREE.Vector2()), uTurn: V(new THREE.Vector2()) });
      this.U.uRoof = V(0); this.U.uRayS = V(0); this.shafts = fs(G.raysFS, this.U); this.sunny = null;   // sunny: { roof, s } under a skylight
      this.beyond = new THREE.Mesh(tri, mk(G.farVS, G.farFS, this.U, { depthWrite: false })); this.beyond.frustumCulled = false; this.beyond.renderOrder = 5; this.beyond.visible = false; this.scene.add(this.beyond); this.open = 0; this.shine = 1; this.drew = 0; this.more = [...this.lawns, this.beyond, this.rain].map(m => { const o = new THREE.Mesh(m.geometry, m.material); o.frustumCulled = false; o.renderOrder = m.renderOrder; o.visible = false; this.back.add(o); return o; });      // more: the lawns, the sky and the rain once again, for the other level   // open: how high the ceiling of the sea hangs, if that is where we are
      this.size = new THREE.Vector2(); this.targets = null; this.heaven = fs(G.skyFS, { uSun: this.U.uSun });
    }

    // While other things go on: have the graphics card translate all the programs, side by side (on Windows that takes seconds,
    // and what is not ready when it is first needed stops everything), and lay out the light atlas
    prepare(guess) {
      const r = this.renderer, U = this.U, s = new THREE.Scene(), all = [this.surface, this.marks, this.glass, this.water, this.copy.material, this.dust.material, this.rain.material, this.beyond.material, ...this.lawns.map(l => l.material), this.heaven, this.down, this.up, this.lens, this.shafts];
      const room = this.room = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 4], ['uv', 2]]) room.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 3), n));   // three.js makes another program for things with other attributes than these
      for (const m of all) s.add(new THREE.Mesh(m === this.surface || m === this.marks || m === this.glass ? room : this.quad.geometry, m)); r.compile(s, this.camera); this.making = all.map(m => ({ p: r.properties.get(m).currentProgram, n: m.fragmentShader.length }));
      this.bind(this.atlas = new BR.Atlas(r));
      // Firefox cannot say how far it is, and any question put to the card stops the page until all programs are done. So it is left alone for as long as they took the last time (guess), and asked only then. Showing the canvas is such a question too
      this.patient = this.beside ? 0 : guess; this.asked = performance.now(); if (this.patient) r.domElement.style.visibility = 'hidden';
    }
    // Whose light the shaders read
    bind(a) { const U = this.U; U.tLM0.value = a.light0.t; U.tLM1.value = a.light1.t; U.tFlick.value = a.flick; U.tCell.value = a.cells.t; U.tBed.value = a.beds.t; }
    // How much of that is there, 0 to 1
    prepared() {
      if (this.patient) {
        const gone = performance.now() - this.asked; if (gone < this.patient) return 0.95 * gone / this.patient;
        const gl = this.renderer.getContext(), t = performance.now(); for (const o of this.making) gl.getProgramParameter(o.p.program, gl.LINK_STATUS); const late = performance.now() - t; this.patient = 0; this.renderer.domElement.style.visibility = ''; this.took = late > 30 ? gone + late : gone * 0.9;   // had it been done for a while already? then ask a little sooner next time
      }
      let n = 0, f = 0; for (const o of this.making) { n += o.n; if (o.ok || (o.ok = o.p.isReady())) f += o.n; } return f / n; }
    // One empty triangle with each material of the rooms, its data laid out as in a real room: Direct3D makes a program ready
    // only when it first draws with it, and for the panes of the first house that would be in the middle of a walk
    warm(all = [this.surface, this.marks, this.glass]) {
      const g = new THREE.BufferGeometry(), s = new THREE.Scene(); for (const [k, A, n, norm] of [['position', Float32Array, 3], ['normal', Int8Array, 4, true], ['uv', Float32Array, 2], ['aux', Uint8Array, 4], ['span', Float32Array, 2], ['tint', Uint8Array, 4, true]]) g.setAttribute(k, new THREE.BufferAttribute(new A(n * 3), n, !!norm));
      for (const m of all) { const o = new THREE.Mesh(g, m); o.frustumCulled = false; m.uniformsNeedUpdate = true; s.add(o); } this.renderer.setRenderTarget(this.targets.main); this.renderer.render(s, this.camera); this.renderer.setRenderTarget(null); g.dispose();
    }
    // The game opens with surfaces and window panes that know no weather (FAIR). The programs that do are made after that, beside the game, and this says whether they are there.
    // A browser that would stand still meanwhile (Firefox) has had it from the start. now: may the picture stand still for the third of a second that the first drawing with it takes?
    stormy(now = true) {
      if (this.storm === true) return true; const r = this.renderer;
      if (!this.storm) { const m = this.another(), s = new THREE.Scene(); for (const e of m) s.add(new THREE.Mesh(this.room, e)); r.compile(s, this.camera); this.storm = { m, p: m.map(e => r.properties.get(e).currentProgram) }; return false; }
      if (!this.storm.p.every(p => p.isReady()) || !now) return false; this.warm(this.storm.m); return this.storm = true;
    }
    // Which of the two the surfaces wear. In fair weather both draw the very same picture
    fair(yes) { if (!this.beside || this.storm !== true || !!this.surface.defines.FAIR === yes) return; for (const m of [this.surface, this.glass]) { m.defines = yes ? { FAIR: 1 } : {}; m.needsUpdate = true; } }
    // When the card has really finished what it was last told to draw
    drawn() {
      const gl = this.renderer.getContext(), q = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), t = performance.now(); gl.flush();
      return new Promise(ok => { const look = () => { if (!q || gl.getSyncParameter(q, gl.SYNC_STATUS) === gl.SIGNALED || performance.now() - t > 4000 || gl.isContextLost()) { gl.deleteSync(q); ok(); } else setTimeout(look, 4); }; look(); });
    }

    setTextures(t) {
      const U = this.U; U.tAlb.value = t.albedo; U.tNrm.value = t.normal; U.tNoise.value = this.lens.uniforms.tNoise.value = t.noise; U.tWater.value = this.lens.uniforms.tWater.value = t.water; U.tInk.value = t.ink; U.tFault.value = t.fault; U.tBlade.value = t.blades;
      const sky = new THREE.WebGLRenderTarget(4096, 1024, { depthBuffer: false, stencilBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, wrapS: THREE.RepeatWrapping }), m = this.heaven; this.pass(m, sky); U.tSky.value = sky.texture; this.skyMap = sky;
    }

    // How wide the eyes see, in degrees from top to bottom; a picture that stands on end takes in more. Up to 100: world.js looks 160 degrees about for what is to be drawn
    widen(wide = this.wide_ || 86) { const c = this.camera; this.wide_ = wide; c.fov = c.aspect > 1 ? wide : Math.min(wide + 16, 110); c.updateProjectionMatrix(); }
    resize(w, h, dpr) {
      const r = this.renderer, W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(h * dpr)); r.setPixelRatio(1); r.setSize(W, H, false); this.camera.aspect = w / h; this.widen(); this.size.set(W, H);
      const sw = Math.max(2, Math.round(W * this.scale)), sh = Math.max(2, Math.round(H * this.scale)), O = this.targets; if (O) for (const t of [O.main, O.refl, O.second, O.rays, ...O.downs, ...O.ups]) if (t) { if (t.depthTexture) t.depthTexture.dispose(); t.dispose(); }
      const T = (a, b, o) => new THREE.WebGLRenderTarget(a, b, Object.assign({ type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false }, o));
      // With multisampling the water is drawn into the very same buffers, reading their resolved copies. Without it, or on
      // chips that multisample straight into the texture, it needs a target of its own
      const ms = this.samples > 0 && !r.extensions.has('WEBGL_multisampled_render_to_texture') ? this.samples : 0, main = T(sw, sh, { depthBuffer: true, samples: ms, depthTexture: new THREE.DepthTexture(sw, sh, THREE.UnsignedIntType) }), second = ms ? null : T(sw, sh, { depthBuffer: true });
      const refl = T(Math.max(2, sw >> 1), Math.max(2, sh >> 1), { depthBuffer: true, samples: ms, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), downs = [], ups = []; let a = sw, b = sh; for (let i = 0; i < 5; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); downs.push(T(a, b)); if (i < 4) ups.push(T(a, b)); }
      this.targets = { main, second, refl, downs, ups, rays: T(Math.max(2, sw >> 2), Math.max(2, sh >> 2)) }; this.U.uPx.value.set(1 / sw, 1 / sh);
    }

    pass(mat, target) { this.quad.material = mat; this.renderer.setRenderTarget(target); this.renderer.render(this.flat, this.flatCam); }
    touch() { this.surface.uniformsNeedUpdate = this.marks.uniformsNeedUpdate = this.glass.uniformsNeedUpdate = this.water.uniformsNeedUpdate = this.copy.material.uniformsNeedUpdate = true; }

    // The other level, with its own light and its own horizon, into the picture as it stands
    beyond_(A, p, useMirror, plane) {
      const { renderer: r, U } = this;
      const keep = [U.uEdge.value, U.uOpen.value, U.uWide.value, U.uHome.value, U.uWideS.value, U.uLawn.value, U.uBend.value.w, U.uRide.value.w, U.uLead.value.z]; this.bind(A.atlas); U.uCam.value.copy(this.eye.position); U.uReflOn.value = 0; U.uMirY.value = -1e6; U.uEdge.value = A.edge; U.uOpen.value = 0; U.uWide.value = A.wide; U.uWideS.value = A.wideS; U.uHome.value = A.home; U.uLawn.value = A.grass; U.uBend.value.w = 0; U.uRide.value.w = U.uLead.value.z = 0;
      this.more.forEach((m, i) => { m.visible = A.grass >= 0 && (i !== 3 || U.uWx.value.x > 0.01); m.material.uniformsNeedUpdate = true; }); this.touch(); this.eye.updateMatrixWorld(); r.render(this.back, this.eye);
      this.bind(this.atlas); U.uCam.value.copy(p); U.uReflOn.value = useMirror ? this.shine : 0; U.uMirY.value = plane; [U.uEdge.value, U.uOpen.value, U.uWide.value, U.uHome.value, U.uWideS.value, U.uLawn.value, U.uBend.value.w, U.uRide.value.w, U.uLead.value.z] = keep; for (const m of this.more) m.material.uniformsNeedUpdate = true; this.touch();
    }

    render(time) {
      const { renderer: r, U, camera: cam, mirror: m, targets: t } = this, p = cam.position; r.info.reset(); cam.updateMatrixWorld(); r.setClearColor(this.farCol, 1);
      // shine: what the floor of a level mirrors comes little by little after one has changed over to it; seen through an opening it mirrors nothing (passage.js)
      this.shine = Math.min(1, this.shine + clamp(time - this.drew, 0, 0.1) / 0.7); this.drew = time; U.uTime.value = time % 3600; U.uEdge.value = this.edge; const plane = this.mirrorY; this.look(); const useMirror = this.mirrorOn && p.y > plane + 0.02 && (this.waterClose || this.frameNo - this.watch[0].last < 40); U.uMirY.value = plane;
      this.dust.visible = this.beyond.visible = this.rain.visible = false; this.rain.material.uniformsNeedUpdate = this.dust.material.uniformsNeedUpdate = this.beyond.material.uniformsNeedUpdate = true; U.uOpen.value = this.open; U.uWide.value = this.wide; U.uOpenS.value = this.openS; U.uWideS.value = this.wideS; U.uHome.value = this.home; if (this.open) r.setClearColor(this.farCol, 0);
      for (const l of this.lawns) { l.visible = false; l.material.uniformsNeedUpdate = true; } this.U.uLawn.value = this.grass; { const far = this.scale > 0.6 ? 24 : 14, l = this.lawns[1], n = Math.ceil(far / 0.18); l.material.uniforms.uTuft.value.x = n; l.material.uniforms.uTuft.value.w = this.U.uTurf.value = far; l.geometry.instanceCount = n * n; } this.U.uCut.value = this.samples ? 0.06 : 0.5;
      const hole = this.annex && this.annex.mask; if (hole) hole.visible = false; if (useMirror) {                                      // the camera, reflected in the water
        const e = cam.matrixWorld.elements, dx = -e[8], dy = -e[9], dz = -e[10], ux = e[4], uy = e[5], uz = e[6];
        m.position.set(p.x, 2 * plane - p.y, p.z); m.up.set(-ux, uy, -uz).normalize(); m.lookAt(p.x + dx, 2 * plane - p.y - dy, p.z + dz);
        m.projectionMatrix.copy(cam.projectionMatrix); m.projectionMatrixInverse.copy(cam.projectionMatrixInverse); m.near = cam.near; m.far = cam.far; m.updateMatrixWorld();
        U.uReflM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
        if (this.thin) this.thin(p, true, plane); U.uCamW.value = -1e6; U.uPass.value = 1; U.uReflOn.value = 0; U.uCam.value.copy(m.position); U.tRefl.value = null; this.touch();
        r.setRenderTarget(t.refl); r.clear(); r.render(this.scene, m); U.tRefl.value = t.refl.texture;
      }
      if (this.thin) this.thin(p, false, 0); this.dust.visible = true; this.rain.visible = U.uWx.value.x > 0.01 && this.grass >= 0 && !this.under; this.beyond.visible = this.open > 0 || this.wide > -1e4; r.setClearColor(this.farCol, 1); this.lawns.forEach((l, i) => { l.visible = this.grass >= 0; });
      U.uCamW.value = this.camW; U.uPass.value = 0; U.uReflOn.value = useMirror ? this.shine : 0; U.uCam.value.copy(p); U.tScene.value = U.tDepth.value = null; this.touch();
      if (hole) hole.visible = this.annex.masked; const A = this.annex, far = () => this.beyond_(A, p, useMirror, plane); r.setRenderTarget(t.main); r.clear(); if (A && A.first) { const [x0, y0, x1, y1] = A.first, w = t.main.width, h = t.main.height, X = Math.floor(x0 * w), Y = Math.floor(y0 * h); if (x1 > x0 && y1 > y0) { t.main.scissor.set(X, Y, Math.ceil(x1 * w) - X, Math.ceil(y1 * h) - Y); t.main.scissorTest = true; r.setRenderTarget(t.main); far(); t.main.scissorTest = false; t.main.scissor.set(0, 0, w, h); r.setRenderTarget(t.main); } r.clearDepth(); }      // through a pair of doors: first what lies behind them, then this level round it (passage.js)
      r.render(this.scene, cam);
      // The other level behind an opening: the same picture goes on, with a second pair of eyes that stands there as this one stands here. Whatever is nearer hides it as ever
      if (A && !A.first) { const [x0, y0, x1, y1] = A.only || [0, 0, 1, 1], w = t.main.width, h = t.main.height, X = Math.floor(x0 * w), Y = Math.floor(y0 * h); if (x1 > x0 && y1 > y0) { t.main.scissor.set(X, Y, Math.ceil(x1 * w) - X, Math.ceil(y1 * h) - Y); t.main.scissorTest = true; r.setRenderTarget(t.main); far(); t.main.scissorTest = false; t.main.scissor.set(0, 0, w, h); r.setRenderTarget(t.main); } }

      // water, over a copy of the finished rooms
      // From below only the water one is in oneself: that of a storey above lies behind its floor and walls, but far off and seen nearly edge on, single points of it came through them
      const over = this.levels.filter(l => l > p.y && l >= this.sole), own = this.camW > -1e5 && over.length ? Math.min(...over) : 1e6;
      let src = t.main, any = false; this.sheets.forEach((w, i) => { const l = this.levels[i]; w.visible = i < this.levels.length && !(l < this.sole) && (l <= p.y || l === own); if (w.visible) { any = true; w.position.set(p.x, this.levels[i], p.z); w.updateMatrixWorld(); } });
      if (any) {
        U.uVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); U.uInv.value.copy(U.uVP.value).invert(); U.tScene.value = t.main.texture; U.tDepth.value = t.main.depthTexture; this.copy.visible = !!t.second; this.touch();
        src = t.second || t.main; r.setRenderTarget(src); r.render(this.wet, cam);
      }

      const d = this.down.uniforms, u = this.up.uniforms, l = this.lens.uniforms, main = src, sun = this.sunny;
      if (sun) { U.uVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); U.uInv.value.copy(U.uVP.value).invert(); U.tDepth.value = t.main.depthTexture; U.uRoof.value = sun.roof; U.uRayS.value = sun.s; this.shafts.uniformsNeedUpdate = true; this.pass(this.shafts, t.rays); l.tRays.value = t.rays.texture; } l.uRays.value = sun ? sun.k : 0;
      t.downs.forEach((b, i) => { d.tSrc.value = src.texture; d.uPx.value.set(1 / src.width, 1 / src.height); d.uFirst.value = i ? 0 : this.exposure; this.down.uniformsNeedUpdate = true; this.pass(this.down, b); src = b; });
      for (let i = 3; i >= 0; i--) { u.tSrc.value = src.texture; u.tAdd.value = t.downs[i].texture; u.uPx.value.set(1 / src.width, 1 / src.height); u.uMix.value = 0.9; this.up.uniformsNeedUpdate = true; this.pass(this.up, t.ups[i]); src = t.ups[i]; }
      let dy = cam.rotation.y - this.yaw; dy -= Math.round(dy / 6.2831853) * 6.2831853; const dp = cam.rotation.x - this.pitch, k = this.still ? 0 : 0.5 / (2 * Math.tan(cam.fov * 0.00872665)); this.yaw = cam.rotation.y; this.pitch = cam.rotation.x;
      l.uTurn.value.set(clamp(-dy * k / cam.aspect, -0.03, 0.03), clamp(dp * k, -0.03, 0.03)); l.uCrisp.value = this.crisp === undefined ? clamp((0.96 - this.scale) * 2.4, 0, 1) : this.crisp; l.tSrc.value = main.texture; l.tBloom.value = src.texture; l.uTime.value = time % 1000; l.uExp.value = this.exposure; l.uUnder.value = this.under; l.uTape.value = this.tape; l.uVig.value = this.vig; l.uHalo.value = this.halo; l.uFade.value = this.fade; l.uGlitch.value = this.still ? 0 : this.glitch; l.uAspect.value = cam.aspect; l.uRes.value.copy(this.size);
      this.pass(this.lens, null);
    }
  };
});
