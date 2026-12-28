/* The weather over the streets. Every few minutes it changes by itself: clear, rain, night, or a night of rain. It comes and
   goes slowly, and only out in the neighbourhood; the playground keeps its fair day. The shaders are told in a few numbers:
   uWx = how hard it rains, how dark it is, how wet the ground is; uBeam and uDome = what is left of the sun and of the sky's own light; uTone = of both; uSheen = the sky in a wet road. */
'use strict';
BR.module(function (BR) {
  const { SIDE, RISE, lerp, clamp, Z } = BR, KINDS = { clear: [0, 0], rain: [1, 0], night: [0, 1], storm: [1, 1] }, OFTEN = [['clear', 10], ['rain', 3], ['night', 3], ['storm', 3]];

  BR.Weather = class {
    constructor(game) { this.game = game; this.rng = new BR.Rng((Math.random() * 4294967296) >>> 0); this.able = false; this.reset(); }
    // Another maze: a clear day, and the first change not long after one has come out into a street
    reset() { this.kind = 'clear'; this.fixed = this.sudden = false; this.left = this.rng.range(30, 80); this.next = this.rain = this.night = this.wet = 0; }
    // From the console: this weather from now on, at once; null: again as it likes. From a report: this weather to begin with
    set(kind, stay = true) { if (!kind) { this.fixed = false; this.left = this.rng.range(60, 140); return; } this.kind = kind; this.fixed = stay; this.sudden = true; if (!stay) this.left = 600; [this.rain, this.night] = KINDS[kind]; this.wet = this.rain; }
    step(dt, player, room, view) {
      if (!this.able) { this.able = !!this.game.loaded && view.stormy(); if (this.able && this.sudden) this.set(this.kind, this.fixed); else if (!this.able) this.rain = this.night = this.wet = 0; }   // the card is not ready for it in the first seconds
      const out = !!room.town, near = out || view.grass >= 0; if (out && this.game.playing && !this.fixed) { this.left -= dt; if (this.left < 0) { const was = this.kind; do this.kind = this.rng.weighted(OFTEN); while (this.kind === was); this.left = this.kind === 'clear' ? this.rng.range(120, 260) : this.rng.range(80, 170); } }
      const here = out || (near && room.theme !== Z.MEADOW), [r, n] = here && this.able ? KINDS[this.kind] : [0, 0], go = (v, to, up, down) => v + clamp(to - v, -dt / down, dt / up);   // seconds from none to all
      this.rain = go(this.rain, r, here ? 14 : 2, here ? 18 : 2); this.night = go(this.night, n, here ? 26 : 2, here ? 26 : 2); this.wet = this.rain > this.wet ? go(this.wet, this.rain, 16, 1) : go(this.wet, 0, 1, here ? 70 : 2);

      const U = view.U, R = this.rain, N = 1 - Math.pow(1 - this.night, 2.6), W = U.uWx.value; W.set(R, N, this.wet, 0); view.fair(R + N + this.wet === 0);
      const mix3 = (a, b, k) => a.map((v, i) => lerp(v, b[i], k)), beam = mix3(mix3([1, 1, 1], [0.07, 0.075, 0.08], Math.min(1, R * 1.5)), [0.022, 0.029, 0.048].map(v => v * (1 - 0.8 * R)), N), dome = mix3(mix3([1, 1, 1], [0.80, 0.76, 0.70], R), [0.040, 0.050, 0.085].map(v => v * (1 - 0.35 * R)), N);
      U.uBeam.value.setRGB(...beam); U.uDome.value.setRGB(...dome); U.uTone.value.setRGB(...beam.map((v, i) => v * 0.66 + dome[i] * 0.34));
      U.uSheen.value.setRGB(...mix3([0.42, 0.62, 1.05], [0.98, 1.05, 1.14], R).map((v, i) => v * dome[i] * lerp(1, 0.55, N)));   // what a wet road mirrors of the sky
      this.bright = lerp(lerp(3.3, 1.75, R), lerp(0.62, 0.52, R), N);    // what the eyes get used to out there

      // The twelve nearest street lamps, the shader works them out one by one. Each has faded out by the time the thirteenth is as near, so that none ever goes on or off at once
      if (N > 0 && (this.next -= dt) < 0) {
        this.next = 0.05; const list = [], bx = Math.floor(player.x / SIDE), bz = Math.floor(player.z / SIDE), s = view.grass >= 0 ? view.grass : player.s;
        for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const M = BR.town(bx + i, bz + j, s) && BR.blockAt(bx + i, bz + j, s).meadow; if (M && M.posts) for (const p of M.posts) { const x = (bx + i) * SIDE + p.x + p.nx * 1.38, z = (bz + j) * SIDE + p.z + p.nz * 1.38; list.push([x, s * RISE + 4.5, z, Math.hypot(x - player.x, z - player.z)]); } }
        list.sort((a, b) => a[3] - b[3]); const far = Math.min(46, list.length > 12 ? list[12][3] : 46); U.uLamps.value.forEach((v, i) => (list[i] && list[i][3] < far ? v.set(list[i][0], list[i][1], list[i][2], 1 - BR.smooth(far - 10, far, list[i][3])) : v.set(0, -999, 0, 0)));
      }
    }
  };
});
