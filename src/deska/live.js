// Živé přehrávání: skladba se neskládá do nahrávky, události se plánují těsně před zazněním.
import { createRoom } from './instruments.js';

const AHEAD = 3;          // s; vystačí i na časovač zpomalený po zamčení displeje
const CROSS = 0.6;        // s, prolnutí při skoku nebo změně skladby
export const LEVEL = 1.6; // dorovnání hlasitosti proti offline nahrávce

export class LivePlayer {
  constructor(piece) {
    this.piece = piece;
    this.ctx = null;
    this.voice = null;
    this.timer = 0;
    this.sleep = 0;
  }

  get playing() { return !!this.voice; }
  get position() { return this.voice ? Math.max(0, this.ctx.currentTime - this.zero) : 0; }

  /** Zvukový kontext vzniká jednou a zůstává; jeho zavření a nové otevření praská. */
  open() {
    if (this.ctx) return;
    if (navigator.audioSession) { try { navigator.audioSession.type = 'playback'; } catch {} }
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
    this.level = ctx.createGain();
    this.level.gain.value = 0;
    // Pojistka proti přebuzení v hustých místech
    const limit = (this.limit = ctx.createDynamicsCompressor());
    limit.threshold.value = -4; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.003; limit.release.value = 0.2;
    this.level.connect(limit);
    limit.connect(ctx.destination);
    this.room = createRoom(ctx, this.level, this.piece.space);
  }

  fadeLevel(to, seconds) {
    const g = this.level.gain, t = this.ctx.currentTime, v = g.value;
    g.cancelScheduledValues(t); g.setValueAtTime(v, t); g.linearRampToValueAtTime(to, t + seconds);
  }

  retire() {
    if (!this.voice) return;
    const disconnect = this.voice.release(CROSS);
    setTimeout(disconnect, CROSS * 1000 + 300);
    this.voice = null;
  }

  start(from = 0) {
    clearTimeout(this.sleep);
    clearInterval(this.timer);
    this.open();
    this.ctx.resume().catch(() => {});
    this.retire();
    this.fadeLevel(LEVEL, 0.15);
    this.voice = this.room.voices(CROSS);
    this.zero = this.ctx.currentTime + 0.2 - from;
    for (const bed of this.piece.beds) {
      const start = Math.max(bed.start, from), length = bed.start + bed.length - start;
      if (length > 17) this.voice.weather(this.zero + start, length, bed.air, bed.rain);
    }
    this.next = this.piece.events.findIndex(e => e.t >= from);
    if (this.next < 0) this.next = this.piece.events.length;
    // Po skoku doplníme dlouhé tóny, které už měly znít
    for (const e of this.piece.events.slice(0, this.next)) {
      const left = e.t + e.dur - from;
      if (left > 4 && ['warm', 'drone', 'choir'].includes(e.inst)) this.voice.play({ ...e, t: from, dur: left }, this.zero);
    }
    this.schedule();
    this.timer = setInterval(() => this.schedule(), 200);
  }

  /** Vymění skladbu; pokud hraje, naváže na stejném místě. */
  setPiece(piece) {
    const at = this.position;
    this.piece = piece;
    if (this.playing) this.start(at);
  }

  schedule() {
    if (!this.voice) return;
    const { events } = this.piece, now = this.position;
    while (this.next < events.length && events[this.next].t < now + AHEAD) {
      const e = events[this.next++];
      if (e.t > now - 0.3) this.voice.play(e, this.zero);
    }
    if (now > this.piece.duration + 8) this.stop();
  }

  stop() {
    clearInterval(this.timer);
    if (!this.voice) return;
    this.retire();
    this.fadeLevel(0, CROSS);
    // Uspíme až v tichu
    this.sleep = setTimeout(() => this.ctx.suspend().catch(() => {}), CROSS * 1000 + 250);
  }
}
