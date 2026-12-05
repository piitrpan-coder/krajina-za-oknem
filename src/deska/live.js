// Živé přehrávání: skladba se neskládá do nahrávky, události se plánují těsně před zazněním.
import { createBand } from './instruments.js';

const AHEAD = 3;          // s; vystačí i na časovač zpomalený po zamčení displeje
export const LEVEL = 1.6; // dorovnání hlasitosti proti offline nahrávce

export class LivePlayer {
  constructor(piece) {
    this.piece = piece;
    this.ctx = null;
    this.timer = 0;
  }

  get playing() { return !!this.ctx; }
  get position() { return this.ctx ? Math.max(0, this.ctx.currentTime - this.zero) : 0; }

  start(from = 0) {
    this.stop();
    if (navigator.audioSession) { try { navigator.audioSession.type = 'playback'; } catch {} }
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
    ctx.resume().catch(() => {});
    const level = ctx.createGain();
    level.gain.value = LEVEL;
    // Pojistka proti přebuzení v hustých místech
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -4; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.003; limit.release.value = 0.2;
    level.connect(limit);
    limit.connect(ctx.destination);
    this.band = createBand(ctx, level, this.piece.space);
    this.zero = ctx.currentTime + 0.2 - from;
    for (const bed of this.piece.beds) {
      const start = Math.max(bed.start, from), length = bed.start + bed.length - start;
      if (length > 17) this.band.weather(this.zero + start, length, bed.air, bed.rain);
    }
    this.next = this.piece.events.findIndex(e => e.t >= from);
    if (this.next < 0) this.next = this.piece.events.length;
    // Po skoku doplníme dlouhé tóny, které už měly znít
    for (const e of this.piece.events.slice(0, this.next)) {
      const left = e.t + e.dur - from;
      if (left > 4 && ['warm', 'drone', 'choir'].includes(e.inst)) this.band.play({ ...e, t: from, dur: left }, this.zero);
    }
    this.schedule();
    this.timer = setInterval(() => this.schedule(), 200);
  }

  schedule() {
    const { events } = this.piece, now = this.position;
    while (this.next < events.length && events[this.next].t < now + AHEAD) {
      const e = events[this.next++];
      if (e.t > now - 0.3) this.band.play(e, this.zero);
    }
    if (now > this.piece.duration + 8) this.stop();
  }

  stop() {
    clearInterval(this.timer);
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
