/* A line to type in, opened with / or with the key to the left of 1. It can say where things are, above all where Saturn
   is, take you there, and hand a note to the report tool. Commands also answer to their Portuguese names. */
'use strict';
BR.module(function (BR) {
  const { PLACES, CELL, RISE, SIDE, FLOORS, VOID } = BR, $ = id => document.getElementById(id), body = document.body, N = BR.BLOCK;
  const ALIAS = { ajuda: 'help', '?': 'help', saturno: 'saturn', onde: 'where', aqui: 'where', ir: 'go', va: 'go', vá: 'go', andar: 'floor', semente: 'seed', relato: 'report', reportar: 'report', gravar: 'film', filmar: 'film', video: 'film', 'vídeo': 'film', chuva: 'rain', raio: 'lightning', relampago: 'lightning', 'relâmpago': 'lightning', trovao: 'lightning', 'trovão': 'lightning', temporal: 'storm', tempestade: 'storm', dia: 'day', sol: 'day', tempo: 'weather', falha: 'fault', tela: 'fault', azul: 'fault', bsod: 'fault', luz: 'lights', luzes: 'lights', light: 'lights', limpar: 'clear', 'metrô': 'metro', onibus: 'terminal', 'ônibus': 'terminal', rodoviaria: 'terminal', 'rodoviária': 'terminal', bus: 'terminal', estacao: 'metro', 'estação': 'metro', trem: 'metro', subway: 'metro', rua: 'street', ruas: 'street', bairro: 'street', casas: 'street', sair: 'close', fechar: 'close', exit: 'close', quit: 'close', amarelo: 'yellow', inundado: 'flood', piscina: 'flood', mar: 'sea', caverna: 'cave', menta: 'mint', violeta: 'violet', noite: 'night', noturno: 'night', branco: 'white', parquinho: 'meadow', campo: 'meadow', garagem: 'garage', estacionamento: 'garage', shopping: 'garage', parking: 'garage', rampa: 'garage', offices: 'bureau', repartição: 'bureau', repartiçao: 'bureau', reparticao: 'bureau', repartições: 'bureau', reparticoes: 'bureau', poupatempo: 'bureau', detran: 'bureau', prefeitura: 'bureau', cartório: 'bureau', cartorio: 'bureau', senha: 'bureau', guichê: 'bureau', guiche: 'bureau' };
  const HELP = [['saturn', 'say where Saturn is, and point the way'], ['saturn go', 'stand in front of its window'], ['saturn off', 'hide the arrow'], ['where', 'say where you are'], ['go PLACE', 'yellow, flood, sea, cave, mint, violet, night, white, meadow, garage, street, bureau, metro (a way down to it), terminal or saturn'], ['floor 1-8', 'the same spot on another floor'], ['seed WORD', 'another maze'], ['lights off, lights on', 'the power'], ['rain, night, storm, day', 'the weather in the neighbourhood, at once; storm is a night of rain'], ['lightning', 'a flash over the neighbourhood, and thunder'], ['weather', 'let it change by itself again'], ['fault 10', 'in ten seconds the power fails, or out on the grass the sky'], ['film', 'start or stop a video with sound, as the key V does'], ['report WORDS', 'save a picture with your note'], ['record', 'start or stop recording a problem'], ['clear, close', 'this console']];
  const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'], wind = (dx, dz) => WINDS[Math.round(Math.atan2(dx, -dz) / (Math.PI / 4) + 8) % 8], metres = d => (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km'), floors = n => (n === 1 ? 'one floor' : n + ' floors');

  BR.Console = class {
    constructor(game) {
      this.game = game; this.past = []; this.at = 0; this.guide = null; this.shown = '';
      $('con').addEventListener('submit', e => { e.preventDefault(); const s = $('conLine').value.trim(); $('conLine').value = ''; if (s) this.run(s); });
      $('conLine').addEventListener('keydown', e => {
        e.stopPropagation(); if (e.key === 'Escape' || (e.code === 'Backquote' && !$('conLine').value)) { e.preventDefault(); this.close(); }
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); this.at = BR.clamp(this.at + (e.key === 'ArrowUp' ? -1 : 1), 0, this.past.length); $('conLine').value = this.past[this.at] || ''; }
        else if (e.key === 'Tab') { e.preventDefault(); const v = $('conLine').value, h = HELP.map(q => q[0].split(' ')[0].replace(',', '')).find(q => v && q.startsWith(v)); if (h) $('conLine').value = h + ' '; }
      });
      $('openCon').addEventListener('click', () => this.open()); window.saturn = what => this.run('saturn ' + (what || ''), true); this.say('Type help for the commands, or saturn to find Saturn.');
    }
    say(text, kind) { const p = document.createElement('p'); if (kind) p.className = kind; p.textContent = text; $('conLog').append(p); while ($('conLog').children.length > 60) $('conLog').firstChild.remove(); $('conLog').scrollTop = 1e6; return text; }
    open() { if (this.on || !this.game.player) return; this.on = true; this.back = this.game.playing; this.game.hold(true); $('con').hidden = false; $('conLine').focus(); }
    close(play) { if (!this.on) return; this.on = false; $('con').hidden = true; this.game.hold(false, this.back || play); }

    // Does what a line says and returns the answer
    run(line, quiet) {
      const [head, ...rest] = line.trim().split(/\s+/), what = rest.join(' '), name = head.toLowerCase(), cmd = ALIAS[name] || name, out = []; this.past.push(line); this.at = this.past.length; if (!quiet) this.say(line, 'typed');
      const say = s => { out.push(s); this.say(s); }; if (typeof this['do_' + cmd] !== 'function') say(`There is no "${head}". Type help for the commands.`); else this['do_' + cmd](what, say); return out.join('\n');
    }
    do_help(_, say) { for (const [a, b] of HELP) say(`${a}: ${b}`); }
    do_clear() { $('conLog').textContent = ''; }
    do_close() { this.close(); }

    // ---- Saturn ----------------------------------------------------------------------------------
    do_saturn(what, say) {
      const S = this.game.saturn, p = this.game.player, w = (ALIAS[what] || what).toLowerCase(); if (!S) { say(BR.getLevel() ? `Saturn cannot be seen from the ${['', 'public offices', 'metro', 'bus terminal'][BR.getLevel()]}. Type "go yellow" to leave.` : 'There is no Saturn in this maze.'); return; }
      if (w === 'off' || w === 'hide' || w === 'esconder') { this.guide = null; this.draw(''); say('The arrow is gone.'); return; }
      if (w === 'go' || w === 'ir') { this.game.jump({ x: S.x + S.nx * 3.5, z: S.z + S.nz * 3.5, s: S.s, yaw: Math.atan2(S.nx, S.nz), pitch: 0 }); say('Look up.'); this.guide = null; this.draw(''); this.close(true); return; }
      const dx = S.x - p.x, dz = S.z - p.z, d = Math.hypot(dx, dz), up = S.s - p.s;
      say(`Saturn is outside one window, on floor ${S.s + 1}, in a dark room of ${PLACES[BR.Z.YELLOW].name}.`); say(`From where you stand: ${metres(d)} to the ${wind(dx, dz)}${up ? `, ${floors(Math.abs(up))} ${up > 0 ? 'up' : 'down'}` : ', on this floor'}. Position x ${S.x.toFixed(1)}, z ${S.z.toFixed(1)}.`);
      say('The arrow at the top of the picture leads the way, by the stairs if need be. Type "saturn go" to be there at once.'); this.guide = S;
    }
    // The nearest stairwell that goes one floor the right way
    stairs(up) {
      const p = this.game.player, bx = Math.floor(p.x / SIDE), bz = Math.floor(p.z / SIDE), to = p.s + (up ? 1 : -1); let best = null, bd = 1e9;
      for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) { const w = BR.wellOf(bx + a, bz + b); if (!w || Math.min(p.s, to) < w.s0 || Math.max(p.s, to) > w.s0 + w.n - 1) continue; const [cx, cz] = BR.doorstep(w), x = ((bx + a) * N + cx + 0.5) * CELL, z = ((bz + b) * N + cz + 0.5) * CELL, d = Math.hypot(x - p.x, z - p.z); if (d < bd) { bd = d; best = { x, z, d }; } } return best;
    }
    // The arrow, once per frame
    frame() {
      const S = this.guide || this.errand; if (!S) { if (this.shown) this.draw(''); return; } const own = S === this.guide, name = S.name || 'Saturn', p = this.game.player, up = S.s - p.s, d = Math.hypot(S.x - p.x, S.z - p.z); if (own && !up && d < 9) { this.guide = null; this.draw(''); this.game.hint('There it is.'); return; }
      if (up && (!this.way || this.way.s !== p.s || this.way.up !== up > 0 || performance.now() - this.way.t > 700)) this.way = Object.assign({ s: p.s, up: up > 0, t: performance.now(), x: S.x, z: S.z }, this.stairs(up > 0)); const T = up ? this.way : S, D = Math.hypot(T.x - p.x, T.z - p.z), a = Math.atan2(T.x - p.x, -(T.z - p.z)) + p.yaw;
      $('arrow').style.transform = `rotate(${a.toFixed(3)}rad)`; this.draw(up ? `Stairs ${up > 0 ? 'up' : 'down'}, ${metres(D)}. ${name} is ${floors(Math.abs(up))} ${up > 0 ? 'above' : 'below'}.` : `${name}, ${metres(D)}`);
    }
    draw(s) { if (s === this.shown) return; this.shown = s; $('guide').hidden = !s; $('guideText').textContent = s; }

    // ---- places ----------------------------------------------------------------------------------
    do_where(_, say) { const g = this.game, p = g.player, r = p.room(); say(`${BR.placeName(r)}, floor ${p.s + 1}. x ${p.x.toFixed(1)}, z ${p.z.toFixed(1)}, looking ${wind(-Math.sin(p.yaw), -Math.cos(p.yaw))}. Maze seed: ${g.seed}.`); say(`To come back: ${g.desk.link(g.desk.state())}`); }
    do_go(what, say) {
      const w = what.toLowerCase(), q = ALIAS[w] || w; if (q === 'saturn') { this.do_saturn('go', say); return; } const n = q.split(/[\s,]+/).map(Number);
      if (n.length >= 2 && n.every(Number.isFinite)) { this.drop(n[0], n[1], n.length > 2 ? BR.clamp(Math.round(n[2]) - 1, 0, FLOORS - 1) : this.game.player.s, say); return; }
      const before = BR.getLevel(), P = (q === 'street' || (q.length > 4 && 'the neighbourhood'.includes(q))) ? { key: 'street', name: 'The neighbourhood' } : PLACES.find(p => p.key === q || p.name.toLowerCase() === q) || PLACES.find(p => q && p.name.toLowerCase().includes(q)), to = P && P.key === 'bureau' ? 1 : P && P.key === 'terminal' ? 3 : 0, at = P && (to === before ? this.game.wake(P.key) : this.game.cross(to, () => this.game.wake(P.key))); if (P && to !== before) { this.game.world.tickets.forget(); this.game.world.tickets.home = null; this.guide = null; this.draw(''); } if (!at) { say(`I do not know "${what}". Places: ${PLACES.filter(p => p.key !== 'well').map(p => p.key).join(', ')}, street, saturn.`); return; }
      this.game.jump(at); say(`${P.name}, floor ${at.s + 1}.`); this.close(true);
    }
    do_floor(what, say) { const n = Math.round(Number(what)); if (!(n >= 1 && n <= FLOORS)) { say(`Floors go from 1 to ${FLOORS}.`); return; } this.drop(this.game.player.x, this.game.player.z, n - 1, say); }
    // The free floor nearest to a point
    drop(x, z, s, say) {
      const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL); let best = null, bd = 1e9;
      for (let b = -7; b <= 7; b++) for (let a = -7; a <= 7; a++) { const X = gx + a, Q = gz + b, bx = Math.floor(X / N), bz = Math.floor(Q / N), L = BR.blockAt(bx, bz, s), i = X - bx * N + (Q - bz * N) * N, d = a * a + b * b, h = BR.subH(X * 4 + 1, Q * 4 + 1, s); if (d >= bd || L.cv[i] || h === VOID || h < -3 || L.hits[i] || L.bins[i] || L.rooms[L.cell[i]].kind === 'tunnel') continue; bd = d; best = { x: (X + 0.5) * CELL, z: (Q + 0.5) * CELL, s }; }
      if (!best) { say('There is nothing to stand on there.'); return; } this.game.jump(best); say(`Floor ${s + 1}.`); this.close(true);
    }
    do_seed(what, say) { if (!what) { say(`This maze is "${this.game.seed}". Type a word after seed for another.`); return; } this.guide = null; this.draw(''); this.on = false; $('con').hidden = true; body.classList.remove('reporting'); this.game.held = false; this.game.fresh(what); }
    do_lights(what, say) { const off = /^(off|out|apagar|desligar)/.test(what); this.game.dark = off ? 1e12 : 0; if (this.game.audio) this.game.audio.outage(off); say(off ? 'The power is off. Out on the grass, look at the sky.' : 'The power is back.'); }

    // ---- the weather over the streets, see weather.js
    sky(kind, words, say) { const g = this.game; g.weather.set(kind); say(words + (g.player.room().town ? '' : ' Go there with: go street.')); if (g.player.room().town) this.close(true); }
    do_rain(what, say) { if (/^(off|stop|não|nao|para)/.test(what)) this.sky(this.game.weather.night > 0.5 ? 'night' : 'clear', 'The rain has stopped.', say); else this.sky(this.game.weather.night > 0.5 ? 'storm' : 'rain', 'It rains in the neighbourhood.', say); }
    do_night(what, say) { if (/^(off|não|nao)/.test(what)) this.do_day('', say); else this.sky(this.game.weather.rain > 0.5 ? 'storm' : 'night', 'It is night in the neighbourhood.', say); }
    do_storm(_, say) { this.sky('storm', 'It is night in the neighbourhood, and it rains.', say); }
    do_lightning(_, say) { const w = this.game.weather, p = this.game.player; if (w.kind !== 'rain' && w.kind !== 'storm') this.do_storm('', say); w.strike(0.85, Math.atan2(-Math.cos(p.yaw), -Math.sin(p.yaw)) + 0.15); say(w.calm ? 'Listen.' : 'Watch the sky.'); }   // right ahead
    do_day(_, say) { this.sky('clear', 'It is a clear day in the neighbourhood.', say); }
    do_weather(_, say) { this.game.weather.set(null); say('The weather changes by itself again.'); }

    do_fault(what, say) { const n = BR.clamp(parseFloat(what) || 5, 0.1, 600); this.game.failAt = this.game.time + n; say(`It fails ${n} seconds after you close this.`); this.close(true); }
    do_film(_, say) { const F = this.game.film; if (F.rec) { F.stop(); say('Saving the video.'); } else if (F.start()) { say('Filming. Press V to stop.'); this.close(true); } }

    // ---- notes -----------------------------------------------------------------------------------
    do_report(what, say) { if (!what) { say('Say what is wrong: report the corner is open'); return; } say('Saving a picture with your note.'); this.game.desk.picture(what); }
    do_record(what, say) { const D = this.game.desk; if (D.rec) { D.stop(what || ''); say('Recording stopped and saved.'); } else { D.start(); say('Recording. Close this, do it again, then press R.'); this.close(true); } }
  };
});
