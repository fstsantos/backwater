/* Films what one sees and hears, for keeping or showing around: V starts and stops it. Only the picture is filmed, not the
   writing over it. While the menu is open the film rests. MP4 where the browser can make it, or else WebM. */
'use strict';
BR.module(function (BR) {
  const $ = id => document.getElementById(id), body = document.body, KINDS = ['video/mp4;codecs=avc1.640034,mp4a.40.2', 'video/mp4;codecs=avc1.64002A,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

  // A WebM made on the fly does not say how long it is, and players then show no time. The length goes into its Info part
  BR.webmLength = async function (blob, ms) {
    const head = new Uint8Array(await blob.slice(0, 4096).arrayBuffer()), at = head.findIndex((_, i) => head[i] === 0x15 && head[i + 1] === 0x49 && head[i + 2] === 0xA9 && head[i + 3] === 0x66); if (at < 0) return blob;
    let n = 1, m = 0x80; while (n < 9 && !(head[at + 4] & m)) { n++; m >>= 1; } let size = head[at + 4] & (m - 1); for (let i = 1; i < n; i++) size = size * 256 + head[at + 4 + i]; const from = at + 4 + n, to = from + size; if (to > head.length) return blob;
    for (let i = from; i < to - 10; i++) if (head[i] === 0x44 && head[i + 1] === 0x89) { const D = new DataView(head.buffer), wide = head[i + 2] === 0x88; if (wide) D.setFloat64(i + 3, ms); else D.setFloat32(i + 3, ms); return new Blob([head, blob.slice(head.length)], { type: blob.type }); }   // Firefox leaves room for it and writes a nought
    const add = new Uint8Array(11); add.set([0x44, 0x89, 0x88]); new DataView(add.buffer).setFloat64(3, ms); const len = new Uint8Array(8); let v = size + 11; for (let i = 7; i > 0; i--) { len[i] = v & 255; v = Math.floor(v / 256); } len[0] = 1;
    return new Blob([head.slice(0, at + 4), len, head.slice(from, to), add, blob.slice(to)], { type: blob.type });
  };

  BR.Film = class {
    constructor(game) { this.game = game; this.rec = null; document.addEventListener('visibilitychange', () => { if (document.hidden) this.frame(false); }); }
    toggle() { if (this.rec) this.stop(); else this.start(); }
    start() {
      const c = this.game.view.renderer.domElement, type = c.captureStream && window.MediaRecorder && KINDS.find(k => MediaRecorder.isTypeSupported(k)); if (!type) { this.game.hint('This browser cannot make videos.'); return false; }
      const stream = c.captureStream(60), A = this.game.audio, parts = []; if (A && A.ctx && A.ctx.createMediaStreamDestination) { this.tap = A.ctx.createMediaStreamDestination(); A.out.connect(this.tap); for (const t of this.tap.stream.getAudioTracks()) stream.addTrack(t); }
      let r; try { r = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: Math.round(BR.clamp(c.width * c.height * 11, 8e6, 45e6)), audioBitsPerSecond: 192000 }); } catch (e) { r = new MediaRecorder(stream); }
      r.ondataavailable = e => { if (e.data.size) parts.push(e.data); }; r.onerror = () => { this.game.hint('The browser stopped filming.'); this.stop(); };
      r.onstop = async () => { if (this.tap) { A.out.disconnect(this.tap); this.tap = null; } stream.getTracks().forEach(t => t.stop()); let b = new Blob(parts, { type: r.mimeType || type }); if (/webm/.test(b.type)) b = await BR.webmLength(b, this.long * 1000); this.save(b); };
      this.rec = r; this.long = 0; this.shown = ''; r.start(1000); body.classList.add('filming'); this.frame(true, 0); return true;
    }
    stop() { const r = this.rec; if (!r) return; this.rec = null; body.classList.remove('filming'); if (r.state !== 'inactive') r.stop(); }
    // Once a frame: the film rests while the game does
    frame(playing, dt) {
      const r = this.rec; if (!r) return; if (!playing) { if (r.state === 'recording') r.pause(); return; } if (r.state === 'paused') r.resume(); this.long += dt || 0;
      const s = Math.floor(this.long), t = `Filming ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}. Press V to stop.`; if (t !== this.shown) { this.shown = t; $('rec').textContent = t; }
    }
    save(blob) {
      const now = new Date(), two = v => String(v).padStart(2, '0'), name = `backwater-video-${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}.${/mp4/.test(blob.type) ? 'mp4' : 'webm'}`;
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); this.saved = name; this.game.hint(`Saved in your downloads folder as ${name}`);
    }
  };
});
