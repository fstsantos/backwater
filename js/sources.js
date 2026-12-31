/* Where the music lives. Each storey is divided into 3x3-chunk districts; about a third hold one machine
   (gramophone, radio or tannoy) playing one song, so music exists only in parts of the building.
   Sound is routed along the shortest walkable path, so you can follow it around corners. */
'use strict';
BR.module(function (BR) {
  const { CELL, N, SUB, NS, CHUNK, HALF, RISE, FLOORS, START, E, Z, Rng, hash } = BR, B = BR.BLOCK;
  let cache = new Map(), seed = 1;
  BR.resetSources = s => { cache = new Map(); seed = s >>> 0; };

  const DRY = [['gramophone', 'ballroom', 4], ['radio', 'daisy', 3], ['gramophone', 'gymno', 3], ['radio', 'muzak', 3], ['radio', 'mall', 2]];
  const HALL = [['speaker', 'mall', 3], ['speaker', 'muzak', 2]];   // in the parking garage, as in the shops above it, and in the public offices
  const WET = [['speaker', 'tide', 4], ['speaker', 'muzak', 2], ['speaker', 'mall', 3], ['speaker', 'gymno', 2]];

  function find(dx, dz, s) {
    const k = ((dx * 100003 + dz) * FLOORS + s) * 3 + BR.getLevel();
    if (cache.has(k)) return cache.get(k);
    const rng = new Rng(hash(dx, dz, seed + 900 + s)), home = dx === 0 && dz === 0 && s === START;
    let src = null;
    if (home || rng.chance(0.34)) for (let i = 0; i < (home ? 900 : 120) && !src; i++) {
      const cx = dx * 3 - 1 + rng.int(3), cz = dz * 3 - 1 + rng.int(3), x = rng.int(N), z = rng.int(N), gx = cx * N + x, gz = cz * N + z;
      const L = BR.layout(cx, cz, s), r = L.rooms[L.cell[x + z * N]], K = L.block, bx = L.ox + x, bz = L.oz + z, i0 = bx + bz * B; if (r.well || r.saturn || r.kind === 'tunnel' || L.cv[x + z * N] || (K.bins[i0] && K.bins[i0].some(w => !w.perch))) continue;
      if (home) { const d = Math.hypot(gx - 3, gz - 3); if (d < 4 || d > 10) continue; }
      const pick = list => { const o = rng.weighted(list.map(e => [e, e[2]])); return { prop: o[0], song: o[1] }; };
      if (r.shell) continue; if (r.pool || r.decks || r.theme === Z.BUREAU || r.theme === Z.METRO) {                                      // a loudspeaker high on a bare stretch of wall
        const free = [[0, 0, 0.5, 1, 0], [1, 1, 0.5, -1, 0], [2, 0.5, 0, 0, 1], [3, 0.5, 1, 0, -1]].filter(q => BR.edgeOf(K, bx, bz, q[0]) === E.WALL && !K.busy.has(i0 + q[0] * B * B)); if (!free.length) continue;
        const [, u, v, nx, nz] = rng.pick(free); src = Object.assign(pick(r.pool ? WET : HALL), { x: (gx + u) * CELL + nx * HALF, z: (gz + v) * CELL + nz * HALF, nx, nz, y: 2.45 });
      } else {
        let flat = !K.hits[i0]; for (let b = 0; b < SUB; b++) for (let a = 0; a < SUB; a++) if (L.h[x * SUB + a + (z * SUB + b) * NS] !== 0) flat = false; if (!flat) continue;
        const X = (gx + 0.5) * CELL, Q = (gz + 0.5) * CELL, fl = r.theme === Z.MEADOW ? BR.floorAt(X, Q, s) : 0; src = Object.assign(pick(DRY), { x: X, z: Q, y: fl + 1.1, fl, r: rng.int(4) * 1.5708 + 0.2 });
      }
      src.s = s; src.id = k; src.seed = rng.int(1e9); src.gx = gx; src.gz = gz; src.pool = r.pool;
      if (home) { const q = BR.soundField(src)(3.5 * CELL, 3.5 * CELL); if (!q || q.d < 14 || q.d > 36) src = null; }   // the first song must be faintly audible from the start
    }
    cache.set(k, src);
    return src;
  }
  const dist3 = c => Math.floor((c + 1) / 3);
  BR.sourceIn = (cx, cz, q) => { const s = find(dist3(cx), dist3(cz), q); return s && Math.floor(s.gx / N) === cx && Math.floor(s.gz / N) === cz ? s : null; };
  // Machines on storey s around a point, and inside a tall hall or stairwell also those on the storeys it joins
  BR.sourcesNear = (x, z, s) => {
    const dx = dist3(Math.floor(x / CHUNK)), dz = dist3(Math.floor(z / CHUNK)), out = [], r = BR.roomAt(Math.floor(x / CELL), Math.floor(z / CELL), s);
    for (let q = Math.max(r.s0, s - 2); q <= Math.min(r.s0 + r.n - 1, s + 2); q++) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const o = find(dx + a, dz + b, q); if (o) out.push(o); }
    return out;
  };

  // Cost (in cells) for sound to cross an edge, by BR.E; solid walls let a little bleed through
  const COST = [1, 5.5, 1.35, 1.1, 1.1, 1.1, 1.15, 2, 1, 1.15, 1, 1.35, 1.7], R = 15, D = 2 * R + 1;
  BR.soundField = function (src) {
    const dist = new Float32Array(D * D).fill(1e9), next = new Int16Array(D * D).fill(-1), open = [R + R * D]; dist[R + R * D] = 0;
    while (open.length) {
      let b = 0; for (let i = 1; i < open.length; i++) if (dist[open[i]] < dist[open[b]]) b = i;
      const k = open.splice(b, 1)[0], x = k % D, z = (k / D) | 0, gx = src.gx - R + x, gz = src.gz - R + z;
      const go = (nx, nz, t) => {
        if (nx < 0 || nz < 0 || nx >= D || nz >= D) return;
        const j = nx + nz * D, d = dist[k] + COST[t]; if (d >= dist[j] || d > R) return;
        if (dist[j] > 1e8) open.push(j); dist[j] = d; next[j] = k;
      };
      const s = src.s; go(x - 1, z, BR.edgeW(gx, gz, s)); go(x + 1, z, BR.edgeW(gx + 1, gz, s)); go(x, z - 1, BR.edgeN(gx, gz, s)); go(x, z + 1, BR.edgeN(gx, gz + 1, s));
    }
    // Returns path length in metres and the point the sound seems to come from, or null when out of earshot
    return function (x, z, s) {
      const rise = s === undefined ? 0 : Math.abs(s - src.s) * RISE * 1.3;   // up or down an open hall
      const cx = Math.floor(x / CELL) - src.gx + R, cz = Math.floor(z / CELL) - src.gz + R;
      if (cx < 0 || cz < 0 || cx >= D || cz >= D) return null;
      let k = cx + cz * D; if (dist[k] > 1e8) return null;
      const direct = Math.hypot(src.x - x, src.z - z), len = Math.max(direct, dist[k] * CELL - CELL * 0.4);
      let hop = 0; while (hop < 3 && next[k] >= 0) { k = next[k]; hop++; }
      const end = next[k] < 0;
      return { d: Math.hypot(len, rise) + rise * 0.4, x: end ? src.x : (src.gx - R + k % D + 0.5) * CELL, z: end ? src.z : (src.gz - R + ((k / D) | 0) + 0.5) * CELL, muffle: len / Math.max(direct, 3) };
    };
  };
}, true);
