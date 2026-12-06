// Nekonečná Deska: skládá se po úsecích z toho, co se zrovna děje za oknem.
import { compose, STYLES } from './composer.js';
import { presence, weigh, isDrum } from './journey.js';
import { LivePlayer, LEVEL } from './live.js';
import { arcLevel, lifted, gate } from './arc.js';
import { ringSample, clamp, mix, smooth } from '../geo.js';
export { arcLevel };

export const GRID = 20 / 3;      // s, společný násobek taktů; jen sem smí spadnout začátek úseku
export const STRIDE = 7 * GRID;  // vzdálenost začátků úseků
export const OVER = 2 * GRID;    // přesah, ve kterém se úseky prolínají
export const SPACE = { delay: 0.625, feedback: 0.45, reverb: 6 };
const LEAD = 5;    // s předem se skládá další úsek
const RUN = 4;     // po tolika úsecích stejného stylu přijde nový nápad
const SETTLE = 6;  // s, po které musí změna vydržet
const MATURE = 20; // s, dřív styl nepřerušíme
const WET = ['rain', 'storm'];
export const TRAIL = 36; // s, jak dlouho po zazvonění tónu zůstává jeho stopa v obraze

/** Který styl si žádají okamžité podmínky. */
export function wishLive(c, rhythm, current) {
  if (['rain', 'snow', 'fog', 'storm'].includes(c.weather)) return 'mlha';
  if (c.sunAlt < -6) return 'hlubina';
  // Na trati se rytmus udrží i při pomalejším průjezdu, aby styly nepřeskakovaly
  const slow = c.speedKmh < (current === 'koleje' ? 20 : 30);
  if (rhythm === 0 || c.stationary || slow || c.rough < 1) return 'smycky';
  return 'koleje';
}

/** Okolí jako data pro skladatele: devět výřezů obzoru kolem směru pohledu. */
export function liveData({ layers, az, lat, lon, speedKmh }) {
  const points = Array.from({ length: 9 }, (_, k) => ({
    lat, lon,
    horizon: Array.from({ length: 31 }, (_, j) => {
      const dir = az + (k - 4) * 20 - 45 + j * 3;
      return layers ? Math.max(...layers.map(l => ringSample(l, dir))) : 0;
    })
  }));
  const middle = points[4].horizon;
  return {
    data: { points, speedKmh: Array(36).fill(speedKmh), topSpeed: 160, tunnels: [] },
    rough: layers ? Math.max(...middle) - Math.min(...middle) : undefined
  };
}

/** Skládá a řadí události. O zvuku nic neví, takže se dá zkoušet bez prohlížeče. */
export class Director {
  constructor({ seed = 7, rhythm = 2 } = {}) {
    this.seed = seed >>> 0;
    this.rhythm = rhythm;
    this.queue = [];
    this.beds = [];
    this.marks = [];
    this.section = null;
    this.changed = null;
    this.inTunnel = false;
    this.lift = 0;
  }

  /** Síla hudby teď: oblouk, který terén a tunel mohou zvednout. */
  level(now) { return lifted(arcLevel(now), this.lift); }

  advance(now, c) {
    // Členitý obzor a tunel hudbu pozvolna zvedají
    const goal = 0.25 * smooth(1, 8, c.rough ?? 0) + (c.tunnel ? 0.15 : 0);
    this.lift += (goal - this.lift) * 0.05;
    if (!this.section) this.plan(0, wishLive(c, this.rhythm), c);
    const here = this.section;
    const style = wishLive(c, this.rhythm, here.style);
    const differs = style !== here.style || c.shift !== here.shift || (here.blank && !c.blank);
    if (!differs) this.changed = null;
    else this.changed ??= now;

    if (now >= here.start + STRIDE - LEAD) {
      while (now >= this.section.start + STRIDE - LEAD) this.plan(this.section.start + STRIDE, wishLive(c, this.rhythm, this.section.style), c);
    } else if (differs && now - this.changed >= SETTLE && now - here.start >= (here.blank ? SETTLE : MATURE)) {
      const boundary = Math.ceil((now + 4) / GRID) * GRID;
      if (boundary < here.start + STRIDE) this.plan(boundary, style, c);
    }
    this.tunnel(now, !!c.tunnel);
  }

  plan(start, style, c) {
    const prev = this.section;
    const carry = !!prev && prev.style === style && prev.shift === c.shift && prev.run < RUN && !prev.blank;
    const section = {
      start, style, shift: c.shift, blank: !!c.blank,
      run: carry ? prev.run + 1 : 1,
      runStart: carry ? prev.runStart : start,
      seed: carry ? prev.seed : prev ? (prev.seed + 101) >>> 0 : this.seed
    };

    if (carry) this.queue = this.queue.filter(e => e.t < start);
    else if (prev) {
      // Starý nápad v přesahu odeznívá
      const end = start + OVER;
      this.queue = this.queue.filter(e => e.t < end)
        .map(e => ({ ...e, dur: Math.min(e.dur, end - e.t + 4), vel: e.vel * Math.sqrt(presence(e, e.t, OVER, end)) }))
        .filter(e => e.vel >= 0.015);
    }

    const piece = compose(c.data, style, section.seed, { seconds: STRIDE + OVER, shift: c.shift, open: true, t0: start - section.runStart });
    for (const e of piece.events) {
      const rise = prev && !carry ? presence(e, e.t, OVER) : 1;
      const vel = weigh(e, style, this.rhythm) * Math.sqrt(rise) * gate(e, this.level(start + e.t));
      if (vel >= 0.015) this.queue.push({ ...e, t: start + e.t, vel });
    }
    // Přechod přes rozvodí dostane znamení
    if (prev && prev.shift !== c.shift) {
      this.queue.push(this.note('swell', start - 3.5, 76, 3.5, 0.55));
      [50, 57, 62, 66, 69].forEach((midi, i) => this.queue.push(this.note('glass', start + i * 0.28, midi + c.shift, 7, 0.55)));
    }
    this.queue.sort((a, b) => a.t - b.t);
    this.beds.push({ start, length: STRIDE + OVER, air: piece.air, rain: WET.includes(c.weather) ? piece.rain || 0.8 : 0 });
    this.marks.push({ start, style });
    if (this.marks.length > 4) this.marks.shift();
    this.section = section;
    this.changed = null;
  }

  note(inst, t, midi, dur, vel) { return { inst, t, midi, dur, vel, pan: 0, color: 0.2 }; }

  /** Tunel vezme bicí a přinese prodlevu; po výjezdu se vše vrátí. */
  tunnel(now, inside) {
    if (inside === this.inTunnel) return;
    this.inTunnel = inside;
    const root = 38 + this.section.shift;
    this.queue.push(this.note('swell', now + 0.1, inside ? 60 : 72, 1.4, 0.5));
    if (inside) this.queue.push(this.note('drone', now + 0.4, root, 9, 0.65), this.note('strike', now + 0.5, root + 7, 6, 0.5));
    this.queue.sort((a, b) => a.t - b.t);
  }

  /** Vydá a odebere události před časem `until`. */
  take(until) {
    let n = 0;
    while (n < this.queue.length && this.queue[n].t < until) n++;
    const due = this.queue.splice(0, n);
    return this.inTunnel ? due.filter(e => !isDrum(e)) : due;
  }

  takeBeds() { return this.beds.splice(0); }

  styleAt(now) {
    const mark = [...this.marks].reverse().find(m => m.start <= now) || this.marks[0];
    return mark ? mark.style : null;
  }
}

export class EndlessPlayer extends LivePlayer {
  /** conditions() vrací okamžitý stav: weather, sunAlt, speedKmh, stationary, rough, tunnel, shift, depth, data, blank. */
  constructor(conditions) {
    super({ space: SPACE, events: [], beds: [], duration: Infinity });
    this.conditions = conditions;
    this.director = null;
    this.rhythm = 2;
    this.volume = 0.7;
    this.played = [];
  }

  get style() { const id = this.playing && this.director.styleAt(this.position); return id || null; }
  /** Síla hudby 0–1, podle ní se ladí i obraz. */
  get arc() { return this.playing && this.director ? this.director.level(this.position) : 0; }
  get styleName() { const id = this.style; return id ? STYLES[id].name : ''; }
  get target() { return LEVEL * (this.volume / 0.7) * (this.ducked ? 0.4 : 1); }

  /** Při mluveném slově hudba ustoupí. */
  duck(on) {
    if (on === !!this.ducked) return;
    this.ducked = on;
    if (this.playing) this.fadeLevel(this.target, on ? 0.5 : 1.5);
  }

  open() {
    if (this.ctx) return;
    super.open();
    // Tunel a pohled do hloubky zvuk přivřou
    this.muffle = this.ctx.createBiquadFilter();
    this.muffle.type = 'lowpass'; this.muffle.frequency.value = 18000; this.muffle.Q.value = 0.5;
    this.level.disconnect();
    this.level.connect(this.muffle);
    this.muffle.connect(this.limit);
  }

  start(seed = Date.now()) {
    clearTimeout(this.sleep);
    clearInterval(this.timer);
    this.open();
    this.ctx.resume().catch(() => {});
    this.retire();
    this.fadeLevel(this.target, 0.15);
    this.voice = this.room.voices(0.6);
    this.zero = this.ctx.currentTime + 0.2;
    this.director = new Director({ seed, rhythm: this.rhythm });
    this.played = [];
    this.schedule();
    this.timer = setInterval(() => this.schedule(), 200);
  }

  setVolume(v) {
    this.volume = v;
    if (this.playing) this.fadeLevel(this.target, 0.1);
  }

  setRhythm(rhythm) {
    if (rhythm === this.rhythm) return;
    this.rhythm = rhythm;
    if (this.playing) this.start();
  }

  schedule() {
    if (!this.voice) return;
    const now = this.position, c = this.conditions(), director = this.director;
    director.advance(now, c);
    for (const bed of director.takeBeds()) this.voice.weather(this.zero + bed.start, bed.length, bed.air, bed.rain);
    for (const e of director.take(now + 3)) {
      if (e.t < now - 0.3) continue;
      this.voice.play(e, this.zero);
      this.played.push({ at: this.zero + e.t, inst: e.inst, midi: e.midi, pan: e.pan, vel: e.vel });
    }
    if (this.played.length > 600) this.played.splice(0, this.played.length - 600);

    const depth = Math.max(0, c.depth || 0);
    const cut = c.tunnel ? 900 : depth < 0.31 ? mix(18000, 2200, smooth(0.04, 0.31, depth)) : mix(2200, 5000, smooth(0.31, 0.7, depth));
    this.muffle.frequency.setTargetAtTime(clamp(cut, 200, 18000), this.ctx.currentTime, 0.3);
  }

  /** Tóny, které právě zazněly nebo ještě doznívají v obraze (stáří do `keep` sekund). */
  sounding(keep = 2.5) {
    if (!this.playing) return [];
    const t = this.ctx.currentTime;
    this.played = this.played.filter(p => t - p.at < keep);
    return this.played.filter(p => p.at <= t).map(p => ({ ...p, age: t - p.at }));
  }
}
