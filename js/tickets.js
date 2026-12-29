/* What one does in the public offices: take a ticket from the machine, wait until the screens call its number, go to the
   counter, and be sent to another sector, where the first thing one needs is another ticket. After a good many of them
   somebody may grant whatever it was, and then any counter lets one out. The screens call numbers whether anybody is there
   or not. Where machines, counters and screens stand is decided in bureau.js. */
'use strict';
BR.module(function (BR) {
  const { RISE, SIDE, FLOORS, Rng, hash, clamp } = BR, $ = id => document.getElementById(id);
  const REACH = 1.45, GAP = 4.2, HEAR = 26, SEE = 48;       // how near one has to stand; seconds from one call to the next for whoever waits; how far a screen is heard, and read, in metres
  const WHY = ['falta a segunda via', 'a assinatura não confere', 'reconhecer firma', 'trazer cópia autenticada', 'o formulário mudou ontem', 'taxa não recolhida', 'foto sem fundo branco', 'não é aqui', 'o responsável está em almoço', 'o sistema caiu', 'protocolo vencido', 'provar que esteve aqui', 'comprovante com mais de 90 dias', 'faltou o carimbo do setor anterior', 'só com hora marcada', 'a senha era de outra cor'];
  const LEAST = 4, MOST = 10, CHANCE = 0.25;                // nothing is granted before so many counters, and always after so many; how likely it is at each one in between
  const three = n => String((n - 1) % 999 + 1).padStart(3, '0'), floorOf = s => `${s + 1}º andar`;

  BR.Tickets = class {
    constructor(world) { this.world = world; this.game = null; this.slip = null; this.ran = new Map(); this.faces = new Map(); this.calls = []; this.t = 0; this.next = 0; this.shown = ''; this.near = null; this.been = []; this.served = 0; this.home = null; this.leaving = null; }
    // The chunks are gone; the slip in the hand stays, and only forget() throws it away
    clear() { this.near = null; this.calls.length = 0; for (const f of this.faces.values()) f.geo.dispose(); this.faces.clear(); }
    forget() { this.slip = null; this.been = []; this.served = 0; this.leaving = null; this.ran.clear(); this.draw(); }

    // ---- the screens ---------------------------------------------------------------------------
    hang(c, list, X, Y, Z) { c.boards = list.map(t => { const m = new THREE.Mesh(this.face(null, null), this.world.view.marks), sec = t.sec.split(',').map(Number); m.position.set(X + t.x, Y + t.y, Z + t.z); m.rotation.y = t.turn; m.renderOrder = 1; m.userData.toy = true; m.userData.reach = SEE; this.world.view.scene.add(m); c.meshes.push(m); return { m, sec: BR.bureau.sector(...sec), text: '' }; }); if (list.length) this.next = 0; }
    // The letters of a screen; the same on all that say the same
    face(text, q) {
      const k = text === null ? '-' : text; let f = this.faces.get(k); if (!f) { f = { geo: BR.geometry(BR.bureau.call(0, q)), at: 0 }; this.faces.set(k, f); } f.at = this.t;
      if (this.faces.size > 60) for (const [n, o] of this.faces) if (n !== k && n !== '-' && this.t - o.at > 5 && !o.held) { o.geo.dispose(); this.faces.delete(n); }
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
      if (sec.down || !this.desks(sec).length) return [null, null]; const q = this.slip, n = this.number(sec), mine = !!q && q.stage === 'called' && q.sec.key === sec.key, name = i => sec.letter + three(i), no = i => String(this.desk(sec, i).no).padStart(2, '0'), o = { now: name(n), desk: no(n), past: [1, 2, 3].map(i => name(n - i) + ' ' + no(n - i)), mine }; return [`${o.now},${o.desk},${mine ? 1 : 0}`, o];
    }

    // ---- every frame ---------------------------------------------------------------------------
    move(t, player) {
      this.t = t; const q = this.slip; if (this.leaving && t > this.leaving.t) { const go = this.leaving.go; this.leaving = null; go(); return; }
      if (q && q.stage === 'wait' && t >= q.due) { q.stage = 'called'; this.next = 0; this.hint(`${q.name}. That is you: counter ${q.desk.no}.`); this.draw(); }
      if (t > this.next || t < this.next - 1) {
        this.next = t + 0.25; const seen = new Map(); for (const f of this.faces.values()) f.held = false;
        for (const c of this.world.chunks.values()) if (c.boards && !c.off) for (const b of c.boards) {
          const d = Math.hypot(b.m.position.x - player.x, b.m.position.z - player.z); if (Math.abs(c.s - player.s) > 1 || d > SEE + 4) continue; let v = seen.get(b.sec.key); if (!v) { v = { say: this.say(b.sec), best: 1e9 }; seen.set(b.sec.key, v); } const [text, o] = v.say;
          if (text !== b.text) { const old = b.text; b.m.geometry = this.face(text, o); b.text = text; if (old !== '' && text && d < HEAR && c.s === player.s) { v.rang = true; v.mine = o.mine; } } if (d < v.best) { v.best = d; v.at = b.m.position; } const f = this.faces.get(text === null ? '-' : text); if (f) f.held = true;
        }
        for (const v of seen.values()) if (v.rang) this.calls.push({ kind: 'call', x: v.at.x, z: v.at.z, mine: v.mine });
      }
      this.near = this.reach(player); this.prompt();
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
      const n = this.near; if (!n) return; const q = this.slip, at = { x: n.L.bx * SIDE + n.o.x, z: n.L.bz * SIDE + n.o.z };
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
      if (this.served >= MOST || (this.served >= LEAST && r.chance(CHANCE))) { q.stage = 'granted'; this.hint('Granted. Any counter lets you out.'); } else { const to = this.elsewhere(q.sec, r); q.why = r.pick(WHY); if (!to) { q.stage = 'granted'; } else { q.stage = 'sent'; q.to = to; this.hint(`Not here. Take a ticket in sector ${to.code}${to.s === q.sec.s ? '' : ', on floor ' + (to.s + 1)}.`); } }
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
      const n = this.near, q = this.slip, idle = n && n.kind === 'machine' && !n.o.stray && (n.o.down || (q && (q.stage === 'sent' ? q.to.key !== n.L.bureau.sector.key : q.stage !== 'granted'))), s = !n || idle ? '' : n.kind === 'desk' ? (q.stage === 'granted' ? 'Leave' : 'Hand in your ticket') : 'Take a ticket'; if (s === this.asks) return; this.asks = s; $('act').hidden = !s; $('actText').textContent = s;
    }
    // Where the arrow at the top of the picture leads
    errand() {
      const q = this.slip; if (!q || !BR.getLevel()) return null; if (q.stage === 'called') return { x: q.sec.bx * SIDE + q.desk.x, z: q.sec.bz * SIDE + q.desk.z, s: q.sec.s, name: `Counter ${q.desk.no}` };
      if (q.stage === 'sent') { const t = BR.blockAt(q.to.bx, q.to.bz, q.to.s).totems[0]; return { x: q.to.bx * SIDE + t.x, z: q.to.bz * SIDE + t.z, s: q.to.s, name: `Sector ${q.to.code}` }; } return null;
    }
    draw() {
      const q = this.slip, el = $('ticket'); if (this.game && this.game.console) this.game.console.errand = this.errand(); el.hidden = !q; if (!q) return; const two = v => String(v).padStart(2, '0'), d = q.made;
      el.className = q.stage; $('tkSector').textContent = `Setor ${q.sec.code}, ${floorOf(q.sec.s)}`; $('tkNo').textContent = q.name; $('tkStamp').textContent = q.stage === 'sent' ? 'Encaminhado' : q.stage === 'granted' ? 'Deferido' : '';
      $('tkSay').textContent = q.stage === 'wait' ? 'Aguarde ser chamado' : q.stage === 'called' ? `Guichê ${two(q.desk.no)}` : q.stage === 'granted' ? 'Saída liberada em qualquer guichê' : `Retire nova senha no setor ${q.to.code}, ${floorOf(q.to.s)}`;
      $('tkWhy').textContent = q.stage === 'sent' ? `Motivo: ${q.why}` : `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
    }
  };
});
