/* How many people have walked in here: one number at the foot of the menu. Only the published site counts; a copy opened
   from a folder or from your own computer neither sends nor asks anything. The number is kept by GoatCounter, which sets no
   cookies: a browser is counted once, the first time somebody in it enters the maze, and it remembers that by itself. */
'use strict';
BR.module(function (BR) {
  const CODE = '';                                           // the name before .goatcounter.com; empty: no counter
  const HOST = `https://${CODE}.goatcounter.com`, PAGE = '/entered', KEY = 'backwater.counted', live = () => !!CODE && location.protocol === 'https:' && location.hostname.endsWith('.github.io');
  const counted = () => { try { return !!localStorage.getItem(KEY); } catch (e) { return true; } };   // a browser that cannot remember is left out, or it would count every time
  let asked = false;

  BR.tally = {
    // Somebody has entered. Marked as counted only once the counter has answered
    enter() {
      if (asked || !live() || counted()) return; asked = true;
      const i = new Image(); i.onload = () => { try { localStorage.setItem(KEY, '1'); } catch (e) { /* no room */ } }; i.onerror = () => { asked = false; };
      i.src = `${HOST}/count?p=${encodeURIComponent(PAGE)}&t=Backwater&rnd=${Math.random().toString(36).slice(2)}`;
    },
    // Writes the number into el, which stays hidden if there is none to be had. It can be a few hours old
    async show(el) {
      if (!live()) return;
      try {
        const r = await fetch(`${HOST}/counter/${encodeURIComponent(PAGE)}.json`, { credentials: 'omit' }), n = parseInt(String((await r.json()).count).replace(/\D/g, ''), 10); if (!(n > 0)) return;
        el.textContent = n === 1 ? 'One person has walked in here so far.' : `${n.toLocaleString('en')} people have walked in here so far.`; el.hidden = false;
      } catch (e) { /* offline, or kept out by a blocker: no number */ }
    },
  };
});
