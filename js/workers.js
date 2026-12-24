/* Background workers. They run the shared modules (generator, light, geometry) from their own source text, so the game
   needs no server and no extra files. Where workers are not allowed, world.js does the same work between frames. */
'use strict';
BR.module(function (BR) {
  // One chunk with everything that belongs to it. need.light, need.up: bake the light of this storey, of the one above
  BR.work = function* (cx, cz, s, need) {
    const light = need.light ? yield* BR.bake(cx, cz, s) : null, up = need.up && BR.layout(cx, cz, s).cel.includes(BR.HIGH) ? yield* BR.bake(cx, cz, s + 1) : null;
    return Object.assign({ cx, cz, s, light, up }, yield* BR.buildChunk(cx, cz, s));
  };
}, true);

BR.module(function (BR) {
  const main = `
    self.onmessage = e => {
      const m = e.data; if (m.seed !== undefined) { BR.setSeed(m.seed); BR.resetSources(m.seed); return; }
      try { const it = BR.work(m.cx, m.cz, m.s, m.need); let r = it.next(); while (!r.done) r = it.next(); const list = new Set(), dig = o => { if (!o || typeof o !== 'object') return; if (ArrayBuffer.isView(o)) list.add(o.buffer); else for (const k in o) dig(o[k]); }; dig(r.value); self.postMessage({ id: m.id, out: r.value }, [...list]); }
      catch (err) { self.postMessage({ id: m.id, error: String((err && err.stack) || err) }); }
    };`;

  BR.Crew = class {
    constructor(want) {
      this.men = []; this.jobs = new Map(); this.next = 1; this.load = 0;
      try {
        const url = URL.createObjectURL(new Blob([`'use strict';var BR={shared:[],module(f){f(BR);}};\n`, ...BR.shared.map(f => `BR.module(${f});\n`), main], { type: 'text/javascript' }));
        for (let i = 0; i < want; i++) { const w = new Worker(url); w.busy = 0; w.onmessage = e => this.done(w, e.data); w.onerror = e => { e.preventDefault && e.preventDefault(); this.quit(e.message); }; this.men.push(w); }
      } catch (e) { this.quit(e.message); }
    }
    quit(why) { if (why) console.warn('Backwater: working without helpers.', why); for (const w of this.men) w.terminate(); this.men = []; for (const j of this.jobs.values()) j.fail(); this.jobs.clear(); this.load = 0; }
    get room() { return this.men.length > 0 && this.load < this.men.length * 2; }
    seed(v) { for (const w of this.men) w.postMessage({ seed: v }); }
    run(cx, cz, s, need, ok, fail) { const w = this.men.reduce((a, b) => (b.busy < a.busy ? b : a)), id = this.next++; w.busy++; this.load++; this.jobs.set(id, { ok, fail }); w.postMessage({ id, cx, cz, s, need }); }
    done(w, m) { const j = this.jobs.get(m.id); if (!j) return; this.jobs.delete(m.id); w.busy--; this.load--; if (m.error) { console.error('Backwater worker:', m.error); j.fail(); } else j.ok(m.out); }
  };
});
