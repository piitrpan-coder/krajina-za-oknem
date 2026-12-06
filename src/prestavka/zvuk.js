// Zvuk her: tóny stejnými hlasy jako Deska, takže hra a hudba znějí spolu.
const SCALES = {
  pentatonika: [0, 2, 4, 7, 9],
  dorska: [0, 2, 3, 5, 7, 9, 10],
  mollova: [0, 2, 3, 5, 7, 8, 10],
  celotonova: [0, 2, 4, 6, 8, 10]
};
export const SCALE_NAMES = { pentatonika: 'Pentatonika', dorska: 'Dórská', mollova: 'Mollová', celotonova: 'Celotónová' };

/** MIDI tón ze stupně stupnice (může být záporný nebo přes oktávu). */
export function degreeNote(root, scale, d) {
  const s = SCALES[scale] || SCALES.pentatonika, n = s.length;
  return root + 12 * Math.floor(d / n) + s[((d % n) + n) % n];
}

export class Zvuk {
  constructor(deska, ensure) { this.deska = deska; this.ensureAudio = ensure; this.voice = null; }

  get ctx() { return this.deska.ctx; }
  get ready() { return !!this.ctx && !!this.voice; }

  /** Musí proběhnout v obsluze dotyku. Je-li Deska ticho, rozsvítí aspoň svůj výstup. */
  ensure() {
    const d = this.deska;
    d.open();
    d.ctx.resume().catch(() => {});
    if (!d.playing && d.level.gain.value < 0.01) d.fadeLevel(d.target, 0.2);
    this.voice ||= d.room.voices(0.3);
    return this;
  }

  /** Zahraje tón hned (nebo za `delay` sekund). */
  note(midi, { inst = 'glass', vel = 0.6, dur = 3, pan = 0, color = 0.5, delay = 0 } = {}) {
    if (!this.ready) { try { this.ensure(); } catch { return; } }
    this.voice.play({ inst, t: 0, midi, dur, vel: Math.max(0, Math.min(1, vel)), pan, color }, this.ctx.currentTime + 0.02 + delay);
  }

  /** Úklid při odchodu z aktivity; kontext zůstává kvůli hudbě. */
  close() {
    this.voice?.release(0.3);
    this.voice = null;
  }
}
