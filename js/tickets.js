/* What one does in the public offices: take a ticket from the machine, wait until the screens call its number, go to the
   counter, and be sent to another sector, where the first thing one needs is another ticket. After a good many of them
   somebody may grant whatever it was, and then any counter lets one out. The screens call numbers whether anybody is there
   or not. Where machines, counters and screens stand is decided in bureau.js. */
'use strict';
BR.module(function (BR) {
  const { RISE, SIDE, FLOORS, Rng, hash, clamp } = BR, $ = id => document.getElementById(id);
  const REACH = 1.45, GAP = 4.2, HEAR = 26, SEE = 48;       // how near one has to stand; seconds from one call to the next for whoever waits; how far a screen is heard, and read, in metres
  // What the slip says, in Portuguese and in Russian: why one is sent on, each reason at the same place in both, and the rest
  const SAY = [{
    code: 'pt-BR', sector: 'Setor', floor: s => `${s + 1}º andar`, sent: 'Encaminhado', granted: 'Deferido', wait: 'Aguarde ser chamado', counter: 'Guichê', out: 'Saída liberada em qualquer guichê', next: (c, f) => `Retire nova senha no setor ${c}, ${f}`, because: 'Motivo',
    why: ['falta a segunda via', 'a assinatura não confere', 'reconhecer firma', 'trazer cópia autenticada', 'o formulário mudou ontem', 'taxa não recolhida', 'foto sem fundo branco', 'não é aqui', 'o responsável está em almoço', 'o sistema caiu', 'protocolo vencido', 'provar que esteve aqui', 'comprovante com mais de 90 dias', 'faltou o carimbo do setor anterior', 'só com hora marcada', 'a senha era de outra cor'],
  }, {
    code: 'ru', sector: 'Сектор', floor: s => `${s + 1}-й этаж`, sent: 'Направлен', granted: 'Разрешено', wait: 'Ожидайте вызова', counter: 'Окно', out: 'Выход разрешён в любом окне', next: (c, f) => `Возьмите новый талон в секторе ${c}, ${f}`, because: 'Причина',
    why: ['нет второго экземпляра', 'подпись не совпадает', 'заверить подпись у нотариуса', 'нужна заверенная копия', 'вчера изменилась форма бланка', 'не уплачена пошлина', 'фото не на белом фоне', 'это не к нам', 'ответственный на обеде', 'система зависла', 'срок обращения истёк', 'докажите, что вы здесь были', 'справке больше 90 дней', 'нет печати предыдущего сектора', 'приём только по записи', 'талон был другого цвета'],
  }];
  const LEAST = 4, MOST = 10, CHANCE = 0.25;                // nothing is granted before so many counters, and always after so many; how likely it is at each one in between
  const three = n => String((n - 1) % 999 + 1).padStart(3, '0');

  BR.Tickets = class {
    constructor(world) { this.world = world; this.game = null; this.slip = null; this.ran = new Map(); this.faces = new Map(); this.calls = []; this.t = 0; this.next = 0; this.lang = 0; this.near = null; this.been = []; this.served = 0; this.home = null; this.leaving = null; }
    // The chunks are gone; the slip in the hand stays, and only forget() throws it away
    clear() { this.near = null; this.calls.length = 0; for (const f of this.faces.values()) f.geo.dispose(); this.faces.clear(); }
    forget() { this.slip = null; this.been = []; this.served = 0; this.leaving = null; this.ran.clear(); this.draw(); }

    // ---- the screens ---------------------------------------------------------------------------
    hang(c, list, X, Y, Z) { c.boards = list.map(t => { const m = new THREE.Mesh(this.face('-' + BR.bureau.sector(...t.sec.split(',').map(Number)).lang, null), this.world.view.marks), sec = t.sec.split(',').map(Number); m.position.set(X + t.x, Y + t.y, Z + t.z); m.rotation.y = t.turn; m.renderOrder = 1; m.userData.toy = true; m.userData.reach = SEE; this.world.view.stage.add(m); c.meshes.push(m); return { m, sec: BR.bureau.sector(...sec), text: '' }; }); if (list.length) this.next = 0; }
    // Fans that still run: the head looks from one side to the other, slowly, and stops with the power
    fans(c, list, X, Y, Z) {
      if (list.length) c.fans = list.map(t => { const parts = ['fanhead', 'fanblades'].map((k, i) => { const m = new THREE.Mesh(this.world.shape(k), this.world.view.surface); m.rotation.order = 'YXZ'; m.userData.toy = true; m.userData.reach = i ? 60 : 30; this.world.view.stage.add(m); c.meshes.push(m); return m; }), o = { x: X + t.x, y: Y + t.y, z: Z + t.z, turn: t.turn, own: t.own, a: t.own, w: 11 + t.own, v: 11 + t.own, parts }; this.aim(o, 0); return o; });
    }
    // The heads of the robots. One that somebody comes near turns to them, slowly, and looks after them; else it looks about a little. It blinks. Where the system is down, or the power, it hangs its head and has no eyes
    robots(c, list, X, Y, Z) {
      if (list.length) c.robots = list.map(t => { const parts = ['robothead', 'roboteyes'].map((k, i) => { const m = new THREE.Mesh(this.world.shape(k + (t.night ? '-' : '')), this.world.view.surface); m.rotation.order = 'YXZ'; m.userData.toy = true; m.userData.reach = i ? 45 : 90; this.world.view.stage.add(m); c.meshes.push(m); return m; }), o = { x: X + t.x + Math.sin(t.turn) * -0.020, y: Y + 1.385, z: Z + t.z + Math.cos(t.turn) * -0.020, turn: t.turn, own: t.own, down: t.down, yaw: 0, nod: t.down ? 0.30 : 0, eyes: 1, parts }; this.face_(o); return o; });
    }
    face_(o) {
      const yaw = o.turn + o.yaw, [head, eyes] = o.parts; for (const m of o.parts) { m.position.set(o.x, o.y, o.z); m.rotation.set(o.nod, yaw, 0); }
      const up = 0.146, s = Math.sin(o.nod), k = Math.cos(o.nod); eyes.position.set(o.x + Math.sin(yaw) * up * s, o.y + up * k, o.z + Math.cos(yaw) * up * s); eyes.scale.set(1, Math.max(o.eyes, 0.04), 1); head.updateMatrix();
    }
    watch(dt, p) {
      const power = this.world.view.U.uPower.value, calm = this.world.calm; this.life = (this.life || 0) + dt;
      for (const c of this.world.chunks.values()) if (c.robots && !c.off && c.s === p.s) for (const o of c.robots) {
        const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz); if (d > 60) continue; const off = o.down || power < 0.3, t = this.life + o.own * 7; let yaw = 0, nod = 0.02;
        if (off) nod = 0.30; else { const to = BR.mod(Math.atan2(dx, dz) - o.turn + Math.PI, 6.283185307) - Math.PI; if (d < 6.5 && d > 0.4 && Math.abs(to) < 1.9) { yaw = clamp(to, -1.25, 1.25); nod = clamp(Math.atan2(o.y + 0.14 - p.y - 1.64, d), -0.34, 0.30); } else if (!calm) { yaw = 0.42 * Math.sin(t * 0.23) * Math.sin(t * 0.11 + 1); nod = 0.03 * Math.sin(t * 0.31); } }
        const e = 1 - Math.exp(-dt * 2.6), most = 1.5 * dt; o.yaw += clamp((yaw - o.yaw) * e, -most, most); o.nod += clamp((nod - o.nod) * e, -most, most);
        const beat = t % 4.7, blink = calm ? 1 : Math.min(1, Math.abs(beat - 0.10) / 0.075, (t % 14.1) > 4.7 ? 1 : Math.abs(beat - 0.42) / 0.075); o.eyes = off ? 0 : blink; o.parts[1].userData.reach = off ? 0 : 45; this.face_(o);
      }
    }
    aim(o, t) { const yaw = o.turn + 0.62 * Math.sin(t * 0.33 + o.own); for (const [i, m] of o.parts.entries()) { m.position.set(o.x + Math.sin(o.turn) * 0.19 + Math.sin(yaw) * 0.11, o.y, o.z + Math.cos(o.turn) * 0.19 + Math.cos(yaw) * 0.11); m.rotation.set(0.197, yaw, i ? o.a : 0); } }
    blow(dt, p) {
      if (this.world.calm) return; const power = this.world.view.U.uPower.value; this.wind = (this.wind || 0) + dt * power;
      for (const c of this.world.chunks.values()) if (c.fans && !c.off && c.s === p.s) for (const o of c.fans) { if (Math.hypot(o.x - p.x, o.z - p.z) > 60) continue; o.v += (o.w * power - o.v) * Math.min(1, dt * 0.6); o.a = (o.a + o.v * dt) % 6.283185307; this.aim(o, this.wind); }
    }
    // The letters of a screen; the same on all that say the same. k begins with the language, or with a dash and the language where the computers have failed
    face(k, q) {
      let f = this.faces.get(k); if (!f) { f = { geo: BR.geometry(BR.bureau.call(0, q, +(k[0] === '-' ? k[1] : k[0]))), at: 0 }; this.faces.set(k, f); } f.at = this.t;
      if (this.faces.size > 60) for (const [n, o] of this.faces) if (n !== k && this.t - o.at > 5 && !o.held) { o.geo.dispose(); this.faces.delete(n); }
      return f.geo;
    }
    desks(sec) { const O = BR.blockAt(sec.bx, sec.bz, sec.s).bureau, open = O.desks.filter(d => !d.closed); return open.length ? open : O.desks; }
    desk(sec, n) { const list = this.desks(sec); return list[hash(n, sec.h, 77) % list.length]; }
    // The number a sector has got to by now
    number(sec) {
      const q = this.slip; if (q && q.sec.key === sec.key && q.stage === 'wait') return q.n - Math.max(1, Math.ceil((q.due - this.t) / GAP)); if (q && q.sec.key === sec.key && q.stage === 'called') return q.n;
      const o = this.ran.get(sec.key) || { n: 101 + sec.h % 800, t: 0 }; return o.n + Math.max(0, Math.floor((this.t - o.t) / (15 + (sec.h >>> 7) % 21)));
    }
    say(sec) {
      if (sec.down || !this.desks(sec).length) return ['-' + sec.lang, null]; const q = this.slip, n = this.number(sec), mine = !!q && q.stage === 'called' && q.sec.key === sec.key, name = i => sec.letter + three(i), no = i => String(this.desk(sec, i).no).padStart(2, '0'), o = { now: name(n), desk: no(n), past: [1, 2, 3].map(i => name(n - i) + ' ' + no(n - i)), mine }; return [`${sec.lang}${o.now},${o.desk},${mine ? 1 : 0}`, o];
    }

    // ---- every frame ---------------------------------------------------------------------------
    move(t, player) {
      this.t = t; const q = this.slip; if (this.leaving && t > this.leaving.t) { const go = this.leaving.go; this.leaving = null; go(); return; }
      if (q && q.stage === 'wait' && t >= q.due) { q.stage = 'called'; this.next = 0; this.hint(`${q.name}. That is you: counter ${q.desk.no}.`); this.draw(); }
      if (t > this.next || t < this.next - 1) {
        this.next = t + 0.25; const seen = new Map(); for (const f of this.faces.values()) f.held = false;
        for (const c of this.world.chunks.values()) if (c.boards && !c.off) for (const b of c.boards) {
          const d = Math.hypot(b.m.position.x - player.x, b.m.position.z - player.z); if (Math.abs(c.s - player.s) > 1 || d > SEE + 4) continue; let v = seen.get(b.sec.key); if (!v) { v = { say: this.say(b.sec), best: 1e9 }; seen.set(b.sec.key, v); } const [text, o] = v.say;
          if (text !== b.text) { const old = b.text; b.m.geometry = this.face(text, o); b.text = text; if (old !== '' && o && d < HEAR && c.s === player.s) { v.rang = true; v.mine = o.mine; } } if (d < v.best) { v.best = d; v.at = b.m.position; } const f = this.faces.get(text); if (f) f.held = true;
        }
        for (const v of seen.values()) if (v.rang) this.calls.push({ kind: 'call', x: v.at.x, z: v.at.z, mine: v.mine });
      }
      // The slip is read in the language of the hall one stands in, so that the two never meet in one picture
      const lang = BR.getLevel() === 1 ? BR.tongue(Math.floor(player.x / SIDE), Math.floor(player.z / SIDE)) : 0; if (lang !== this.lang) { this.lang = lang; this.draw(); }
      this.near = this.reach(player) || this.world.metro.reach(player); this.prompt();
    }

    // What stands within reach and could be used: a machine, the counter that has called, or once all is granted any counter
    reach(p) {
      if (this.leaving) return null; let best = null, bd = REACH; const q = this.slip, sx = -Math.sin(p.yaw), sz = -Math.cos(p.yaw), Y = p.s * RISE; if (Math.abs(p.y - Y) > 1.2) return null;
      for (let bz = Math.floor((p.z - REACH) / SIDE); bz <= Math.floor((p.z + REACH) / SIDE); bz++) for (let bx = Math.floor((p.x - REACH) / SIDE); bx <= Math.floor((p.x + REACH) / SIDE); bx++) {
        const L = BR.blockAt(bx, bz, p.s), x = p.x - bx * SIDE, z = p.z - bz * SIDE, look = (a, b, d) => d < 0.7 || ((a - x) * sx + (b - z) * sz) / d > 0.35;
        for (const t of L.totems || []) { const d = Math.hypot(t.x - x, t.z - z); if (d < bd && look(t.x, t.z, d)) { bd = d; best = { kind: 'machine', L, o: t }; } }
        if (q && L.bureau && (q.stage === 'granted' || (q.stage === 'called' && L.bureau.sector.key === q.sec.key))) for (const k of L.bureau.desks) { if (q.stage === 'called' && k.no !== q.desk.no) continue; const d = Math.hypot(k.dx - x, k.dz - z); if (d < bd + 0.25 && look(k.dx, k.dz, d)) { bd = d; best = { kind: 'desk', L, o: k }; } }
      }
      return best;
    }

    // ---- E -------------------------------------------------------------------------------------
    act() {
      const n = this.near; if (!n) return; if (!n.L) { this.world.metro.act(n); return; } const q = this.slip, at = { x: n.L.bx * SIDE + n.o.x, z: n.L.bz * SIDE + n.o.z };
      if (n.kind === 'desk') { if (q.stage === 'granted') this.leave(); else this.serve(at); return; }
      if (n.o.stray) { this.calls.push(Object.assign({ kind: 'print' }, at)); this.enter(n); return; }
      const sec = n.L.bureau.sector; if (sec.down) { this.hint('It is out of order.'); return; }
      if (q && (q.stage === 'wait' || q.stage === 'called')) { this.hint(q.sec.key === sec.key ? 'You have a ticket already.' : `Your ticket is for sector ${q.sec.code}.`); return; }
      if (q && q.stage === 'sent' && q.to.key !== sec.key) { this.hint(`This is sector ${sec.code}. You were sent to ${q.to.code}.`); return; }
      this.calls.push(Object.assign({ kind: 'print' }, at)); this.take(sec);
    }
    take(sec) {
      const now = this.number(sec), ahead = 2 + hash(now, sec.h, this.served + 5) % 3, n = now + ahead; this.slip = { stage: 'wait', sec, n, name: `${sec.letter} ${three(n)}`, due: this.t + ahead * GAP, desk: this.desk(sec, n), made: new Date() }; this.been = [...this.been.slice(-6), sec.key]; this.next = 0; this.draw();
      if (!this.served) this.hint('Wait until the screens call your number.');
    }
    serve(at) {
      const q = this.slip; this.served++; this.ran.set(q.sec.key, { n: q.n, t: this.t }); this.calls.push(Object.assign({ kind: 'stamp' }, at)); const r = new Rng(hash(q.n, q.sec.h, this.served));
      if (this.served >= MOST || (this.served >= LEAST && r.chance(CHANCE))) { q.stage = 'granted'; this.hint('Granted. Any counter lets you out.'); } else { const to = this.elsewhere(q.sec, r); q.why = r.int(SAY[0].why.length); if (!to) { q.stage = 'granted'; } else { q.stage = 'sent'; q.to = to; this.hint(`Not here. Take a ticket in sector ${to.code}${to.s === q.sec.s ? '' : ', on floor ' + (to.s + 1)}.`); } }
      this.next = 0; this.draw();
    }
    // Another sector to be sent to: one or two blocks away, now and then on the floor above or below if there are stairs near
    elsewhere(sec, r) {
      const other = r.chance(0.28) ? r.pick([1, -1]) : 0, s = sec.s + other, up = other && s >= 0 && s < FLOORS && [-1, 0, 1].some(b => [-1, 0, 1].some(a => { const w = BR.wellOf(sec.bx + a, sec.bz + b); return w && w.s0 <= Math.min(s, sec.s) && w.s0 + w.n > Math.max(s, sec.s); })), S = up ? s : sec.s, all = [];
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (a || b) all.push([a, b, r.f() + Math.hypot(a, b) * 0.28]);
      for (const [a, b] of all.sort((p, q) => p[2] - q[2])) { const o = BR.bureau.sector(sec.bx + a, sec.bz + b, S); if (o.down || this.been.includes(o.key)) continue; const L = BR.blockAt(o.bx, o.bz, S); if (L.totems && L.bureau && L.bureau.desks.length) return o; } return null;
    }
    // The machine in Level 0 prints a ticket, the lights go, and one is somewhere else
    enter(n) {
      const g = this.game, p = g.player, back = { x: p.x, z: p.z, s: p.s, yaw: p.yaw + Math.PI }; this.near = null; this.prompt(); this.go(() => { this.forget(); this.home = back; const at = g.cross(1, () => g.office(n.L.bx, n.L.bz, p.s)); if (at) this.take(at.sec); });
    }
    leave() { const g = this.game, back = this.home; this.near = null; this.prompt(); this.go(() => { this.forget(); this.home = null; g.cross(0, () => back || g.wake('yellow')); g.hint('Nobody asks for your ticket.'); }); }
    go(f) { const g = this.game; if (!this.world.calm) { g.dark = g.time + 2.6; if (g.audio) g.audio.outage(true); } this.leaving = { t: this.t + 1.3, go: f }; }

    // ---- the slip in the corner ----------------------------------------------------------------
    hint(s) { if (this.game) this.game.hint(s); }
    prompt() {
      const n = this.near, q = this.slip, idle = n && n.L && n.kind === 'machine' && !n.o.stray && (n.o.down || (q && (q.stage === 'sent' ? q.to.key !== n.L.bureau.sector.key : q.stage !== 'granted'))), s = !n || idle ? '' : !n.L ? this.world.metro.label(n) : n.kind === 'desk' ? (q.stage === 'granted' ? 'Leave' : 'Hand in your ticket') : 'Take a ticket'; if (s === this.asks) return; this.asks = s; $('act').hidden = !s; $('actText').textContent = s;
    }
    // Where the arrow at the top of the picture leads
    errand() {
      const q = this.slip; if (!q || BR.getLevel() !== 1) return null; if (q.stage === 'called') return { x: q.sec.bx * SIDE + q.desk.x, z: q.sec.bz * SIDE + q.desk.z, s: q.sec.s, name: `Counter ${q.desk.no}` };
      if (q.stage === 'sent') { const t = BR.blockAt(q.to.bx, q.to.bz, q.to.s).totems[0]; return { x: q.to.bx * SIDE + t.x, z: q.to.bz * SIDE + t.z, s: q.to.s, name: `Sector ${q.to.code}` }; } return null;
    }
    draw() {
      const q = this.slip, el = $('ticket'); if (this.game && this.game.console) this.game.console.errand = this.errand(); el.hidden = !q; if (!q) return; const two = v => String(v).padStart(2, '0'), d = q.made;
      const S = SAY[this.lang]; el.className = q.stage; el.lang = S.code; $('tkSector').textContent = `${S.sector} ${q.sec.code}, ${S.floor(q.sec.s)}`; $('tkNo').textContent = q.name; $('tkStamp').textContent = S[q.stage] && q.stage !== 'wait' ? S[q.stage] : '';
      $('tkSay').textContent = q.stage === 'wait' ? S.wait : q.stage === 'called' ? `${S.counter} ${two(q.desk.no)}` : q.stage === 'granted' ? S.out : S.next(q.to.code, S.floor(q.to.s));
      $('tkWhy').textContent = q.stage === 'sent' ? `${S.because}: ${S.why[q.why]}` : `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
    }
  };
});
