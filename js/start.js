/* The first thing that runs: a picture taken inside the game goes up beside the menu, and the loading bar starts. */
'use strict';
const OPENING = (() => {
  const $ = id => document.getElementById(id), store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };

  // ---- the picture ------------------------------------------------------------------------------
  // start/KIND-NUMBER.webp, fifty-six of them, four of each kind: what kind of place each kind is called, and the floor every picture was taken on
  const SHOW = {
    yellow: ['Level 0', 2, 8, 2, 6], flood: ['Flooded halls', 4, 3, 3, 3], sea: ['The sea', 1, 1, 1, 1], cave: ['The cavern', 7, 7, 2, 3], mint: ['Mint baths', 6, 4, 4, 4],
    violet: ['Violet baths', 6, 8, 4, 4], night: ['Night pool', 7, 8, 1, 1], white: ['White corridors', 4, 7, 7, 7], meadow: ['The playground', 2, 4, 4, 4], street: ['The neighbourhood', 5, 5, 1, 5], garage: ['The parking garage', 4, 5, 4, 1], bureau: ['The public offices', 4, 3, 1, 4], metro: ['The metro', 1, 1, 5, 3], terminal: ['The bus terminal', 1, 2, 1, 2],
  };
  const img = $('photo'), note = $('scene');
  // Any of them, or one of the kind of place asked for; never the same twice in a row
  function photo(kind) {
    img.hidden = note.hidden = true; if (innerWidth <= 736) return;                 // on a phone the menu covers everything
    const all = []; for (const k in SHOW) if (!(kind in SHOW) || k === kind) SHOW[k].slice(1).forEach((floor, i) => all.push([`start/${k}-${i + 1}.webp`, `${SHOW[k][0]}, floor ${floor}`]));
    const was = store.get('backwater.photo'), other = all.filter(p => p[0] !== was), from = other.length ? other : all, [src, text] = from[Math.floor(Math.random() * from.length)];
    img.onload = () => { img.hidden = note.hidden = false; note.textContent = text; store.set('backwater.photo', src); }; img.fetchPriority = 'high'; img.src = src;
  }
  const query = new URLSearchParams(location.search); if (!query.get('at')) photo(query.get('place'));

  // ---- the bar ----------------------------------------------------------------------------------
  // First the scripts arrive. Then three things go on side by side: the walls are painted, the rooms are built, the graphics
  // card gets its programs ready. When all of that is done the first picture is drawn. Each part tells how far it is, 0 to 1;
  // from that and the time it has taken so far follows how long it still needs, and until there is enough to go by, the time
  // it took on the last visit has to do. The bar shows the time gone by as a share of all the time the loading will take.
  const usual = Object.assign({ scripts: 500, walls: 2050, rooms: 600, card: 2600, first: 170 }, (() => { try { return JSON.parse(store.get('backwater.load') || '{}'); } catch (e) { return {}; } })());
  let parts = {}, t0 = 0, shown = 0, clock = 0;
  const left = (k, now) => {
    const p = parts[k]; if (!p || p.f >= 1) return 0; const gone = p.t === null ? 0 : now - p.t, sure = Math.min(1, p.f * 2.5), all = usual[k] * (1 - sure) + (p.f ? gone / p.f : 0) * sure;
    return Math.max(all - gone, gone * 0.12 * (1 - p.f), 15);
  };
  const rest = now => left('scripts', now) + Math.max(left('walls', now), left('rooms', now), left('card', now)) + left('first', now);
  // The bar is always on its way to where it should be in a moment, so that it moves on even while the page is too busy to say so
  function draw(ahead) {
    const now = performance.now(), gone = now - t0, r = rest(now), ms = ahead || 260, to = Math.min(0.995, (gone + Math.min(ms, r)) / (gone + r)); if (to <= shown) return;
    shown = to; const b = $('bar').style; b.transition = `transform ${Math.round(ms)}ms linear`; b.transform = `scaleX(${to.toFixed(4)})`;
  }
  function begin(names) {
    parts = {}; for (const k of names) parts[k] = { f: 0, t: null, ms: 0 }; t0 = performance.now(); shown = 0; const b = $('bar').style; b.transition = 'none'; b.transform = 'scaleX(0)'; clearInterval(clock); clock = setInterval(draw, 80); label();
  }
  function set(k, f) {
    const p = parts[k], now = performance.now(); if (!p || p.f >= 1) return; if (p.t === null) p.t = now; p.f = Math.max(p.f, Math.min(1, f)); if (p.f >= 1) p.ms = Math.round(now - p.t);
    label();
  }
  // What everybody is waiting for
  function label() {
    const w = parts.scripts && parts.scripts.f < 1 || parts.walls && parts.walls.f < 1 ? 'Painting walls' : parts.rooms && parts.rooms.f < 1 ? 'Building rooms' : 'Switching on the lamps', e = $('enterText'); if (e.textContent !== w) e.textContent = w;
  }
  function done() { clearInterval(clock); const t = Object.assign({}, usual); for (const k in parts) if (parts[k].f >= 1 && (k !== 'rooms' || parts.walls)) t[k] = usual[k] = parts[k].ms; store.set('backwater.load', JSON.stringify(t)); return t; }

  begin(['scripts', 'walls', 'rooms', 'card', 'first']); set('scripts', 0);
  let here = 0; document.addEventListener('load', e => { if (e.target.tagName === 'SCRIPT') set('scripts', Math.min(0.95, ++here / 24)); }, true);
  // What the last part, one long breath, will take: the bar is sent all the way
  // Numbers to be found again on the next visit
  const recall = (k, usually) => +store.get('backwater.' + k) || usually, keep = (k, v) => store.set('backwater.' + k, String(Math.round(v)));
  return { recall, keep, photo, begin, set, done, draw, last: () => draw(Math.max(120, left('first', performance.now()))), shown: () => !img.hidden, get parts() { return parts; } };
})();
