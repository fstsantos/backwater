/* A game controller. Whatever it does goes the way of the keys and the thumbs: the left stick is the thumb on the left half of a
   screen (Player.move), the buttons are keys held down (Player.keys). The browser tells of a controller only when one of its
   buttons has been pressed. Whichever was used last, controller or keyboard, is what the hints on the screen speak of; a worn stick that never quite comes
   back to the middle does not count as using it */
'use strict';
BR.module(function (BR) {
  const $ = id => document.getElementById(id), DEAD = 0.14, HOLD = { 0: 'Space', 1: 'KeyC', 5: 'ShiftLeft', 7: 'ShiftLeft', 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight' };      // the standard layout: 0 the lower button, 1 the right one, 2 the left one, 5 and 7 the shoulder and the trigger on the right, 9 start, 10 the left stick pressed, 12 to 15 the cross

  BR.Pad = class {
    // does: what main.js lends it: play, pause, turn(yaw, pitch) in radians, act
    constructor(game, does) {
      this.game = game; this.does = does; this.seen = false; this.on = false; this.was = []; this.held = new Set(); this.sprint = false; this.walked = false;
      addEventListener('gamepadconnected', () => { this.seen = true; }); for (const e of ['keydown', 'mousedown', 'pointerdown']) addEventListener(e, ev => { if (ev.isTrusted !== false) this.use(false); }, true);
    }
    // The one that is being used, or the first there is
    find() { if (!this.seen || !navigator.getGamepads) return null; let first = null; for (const p of navigator.getGamepads()) if (p && p.connected && p.axes.length > 3) { if (p.index === this.index) return p; first = first || p; } if (first) this.index = first.index; else this.release(); return first; }
    use(on, p) { if (this.on === on) return; this.on = on; document.body.classList.toggle('pad', on); $('act').querySelector('kbd').textContent = !on ? 'E' : p && /054c|playstation|dualsense|dualshock/i.test(p.id) ? '□' : 'X'; if (!on) this.release(); }
    release() { const k = this.game.player && this.game.player.keys; if (k) for (const c of this.held) k.delete(c); this.held.clear(); if (this.walked && this.game.player) { this.game.player.move = [0, 0]; this.walked = false; } this.sprint = false; }
    // Little near the middle, where a finger only rests, and more and more towards the rim
    stick(x, y, power) { const l = Math.hypot(x, y); if (l < DEAD) return [0, 0]; const k = Math.pow(Math.min(1, (l - DEAD) / (1 - DEAD - 0.04)), power) / l; return [x * k, y * k]; }
    step(dt) {
      const p = this.find(); if (!p) return; const G = this.game, down = i => { const b = p.buttons[i]; return !!b && (b.pressed || b.value > 0.4); }, now = p.buttons.map((_, i) => down(i)), hit = i => now[i] && !this.was[i], [mx, my] = this.stick(p.axes[0], p.axes[1], 1), [lx, ly] = this.stick(p.axes[2], p.axes[3], 1.7); if (now.some((v, i) => v && !this.was[i]) || !this.on && p.axes.slice(0, 4).some(v => Math.abs(v) > 0.5 && Math.abs(v) <= 1)) this.use(true, p); const start = hit(9), go = hit(0), act = hit(2), rush = hit(10); this.was = now;
      if (!G.playing) { this.release(); if (!G.held && (start || go)) this.does.play(); return; } if (start) { this.does.pause(); return; } if (!this.on) return;
      const k = G.player.keys, want = new Set(); for (const i in HOLD) if (now[i]) want.add(HOLD[i]); if (rush) this.sprint = !this.sprint; if (!mx && !my) this.sprint = false; if (this.sprint) want.add('ShiftLeft'); for (const c of this.held) if (!want.has(c)) { k.delete(c); this.held.delete(c); } for (const c of want) if (!this.held.has(c)) { k.add(c); this.held.add(c); }      // a click on the stick and one runs until one stands still
      if (mx || my || this.walked) { G.player.move = [mx * 0.94, -my * 0.94]; this.walked = !!(mx || my); }      // a thumb pushed to the rim runs (Player.update), a stick walks
      if (lx || ly) this.does.turn(lx * 2.9 * dt, ly * 1.9 * dt); if (act) this.does.act();
    }
  };
}, false);
