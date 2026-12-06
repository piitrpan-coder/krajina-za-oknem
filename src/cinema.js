// Režie obrazu: vybírá záběry podle hrající hudby a podle toho, co se blíží. O kreslení nic neví.
import { ringSample, clamp, mix, smooth, wrap } from './geo.js';
import { GRID } from './deska/endless.js';

export const WAIT = 20;      // s bez dotyku, než se režie ujme obrazu
const SHORT = 6;             // s, dřív záběr kvůli změně stylu nestřídáme
const SUN_PAUSE = 240;       // s mezi dvěma pohledy na nízké slunce
export const SHED_M = 76618; // rozvodí u Třebovice na trati Olomouc – Praha

// depth = patro pohledu, aim = kam se dívat, zoom = od–do, pan = °/s, bars = délka v taktech mřížky
const shot = (name, depth, aim, zoom, pan, bars) => ({ name, depth, aim, zoom, pan, bars });

export const REELS = {
  smycky: [
    shot('okno', 0, 'base', [1, 1.14], 0.5, 4),
    shot('vrchol', 0, 'peak', [1.5, 1.85], 0.25, 4),
    shot('shora', -1, 'base', [1, 1], 0, 3),
    shot('rozhled', 0, 'back', [1.05, 1], 2.2, 4),
    shot('rez', 0.31, 'base', [1, 1], 0.2, 3)
  ],
  koleje: [
    shot('vpred', 0, 'ahead', [1.1, 1.4], 0, 3),
    shot('okno', 0, 'base', [1, 1.1], 0.9, 3),
    shot('rez', 0.31, 'base', [1, 1], 0, 3),
    shot('vrchol', 0, 'peak', [1.6, 2], 0.4, 2),
    shot('shora', -1, 'base', [1, 1], 0, 2)
  ],
  hlubina: [
    shot('pruhled', 0.66, 'base', [1, 1.18], 1.2, 5),
    shot('obzor', 0, 'base', [1.15, 1], 0.3, 4),
    shot('nohy', 1, 'base', [1, 1.1], 2, 4),
    shot('protejsek', 0.66, 'back', [1.2, 1], -0.9, 5),
    shot('rez', 0.31, 'base', [1, 1], 0, 3)
  ],
  mlha: [
    shot('blizko', 0, 'peak', [1.75, 1.95], 0.2, 4),
    shot('okno', 0, 'base', [1.3, 1.02], 0.35, 4),
    shot('rez', 0.31, 'base', [1, 1], 0, 3),
    shot('vpred', 0, 'ahead', [1.35, 1.15], -0.25, 4)
  ]
};

/** Směr nejvyššího hřebene v širokém okolí pohledu z okna. */
export function peakAz(layers, base) {
  let best = base, top = -Infinity;
  for (let d = -120; d <= 120; d += 2) {
    const h = Math.max(...layers.map(l => ringSample(l, base + d))) - Math.abs(d) * 0.004;
    if (h > top) { top = h; best = base + d; }
  }
  return best;
}

/** O kolik pootočit pohled, aby ho nezakryl blízký svah: hledá se nejotevřenější směr poblíž. */
export function openOffset(layers, az, reach = 40) {
  const near = layers.slice(0, Math.max(1, Math.ceil(layers.length / 3)));
  const wall = d => {
    let sum = 0;
    for (let k = -20; k <= 20; k += 4) sum += Math.max(0, ...near.map(l => ringSample(l, az + d + k)));
    return sum / 11 + Math.abs(d) * 0.02;
  };
  let best = 0;
  for (let d = -reach; d <= reach; d += 5) if (wall(d) < wall(best) - 0.01) best = d;
  return best;
}

const WEATHER_SCENE = {
  fog: { caption: 'Mlha nad krajem', shot: shot('mlha', 0, 'base', [1.35, 1.1], 0.2, 4) },
  rain: { caption: 'Prší', shot: shot('dest', 0, 'base', [1.1, 1.25], 0.3, 4) },
  storm: { caption: 'Bouřka', shot: shot('dest', 0, 'base', [1.1, 1.3], 0.2, 4) },
  snow: { caption: 'Sněží', shot: shot('dest', 0, 'base', [1.05, 1.2], 0.3, 4) }
};
export const STATION_M = 350; // m od zastávky, kdy se jí věnuje samostatný záběr

/** Co se blíží a stojí za samostatný záběr; nahoře je to, co nejde odložit. */
export function eventFor(input) {
  const { onRoute, stationary, speedKmh, distM, tunnels = [], points = [], routeId, sunAlt, cloud, weather, morning } = input;
  if (onRoute && !stationary && speedKmh > 20) {
    const reach = (speedKmh / 3.6) * 18;
    const t = tunnels.find(t => distM >= t.startM - reach && distM <= t.endM);
    if (t) return { id: `tunel ${t.name}`, caption: distM < t.startM ? `Blíží se ${t.name}` : t.name, shot: shot('tunel', 0.31, 'base', [1, 1.08], 0, 2) };
    if (routeId === 'olomouc-praha' && distM >= SHED_M - reach * 1.5 && distM <= SHED_M + 600)
      return { id: 'rozvodí', caption: 'Hlavní evropské rozvodí', shot: shot('rozvodi', 0.31, 'base', [1, 1], 0, 3) };
  }
  if (onRoute) {
    const stop = points.find((p, k) => p.stop && k > 0 && Math.abs(p.distM - distM) < STATION_M);
    if (stop) return { id: `stanice ${stop.name}`, caption: stop.name, shot: shot('stanice', 0, 'base', [1.15, 1], 0.35, 3) };
  }
  const scene = WEATHER_SCENE[weather];
  if (scene) return { id: `počasí ${weather}`, caption: scene.caption, shot: scene.shot };
  if (sunAlt > -3 && sunAlt < 6 && cloud < 70) return { id: 'slunce', caption: morning ? 'Slunce vychází' : 'Slunce zapadá', shot: shot('slunce', 0, 'sun', [1.2, 1.5], 0, 4) };
  return null;
}

export class Cinema {
  constructor({ still = false } = {}) {
    this.still = still; // omezený pohyb: žádné jízdy kamery ani přibližování
    this.turn = {};
    this.seen = new Map();
    this.clock = 0;
    this.reset();
  }

  /** Zapomene rozdělaný záběr, například když obraz převezme ruka. */
  reset() {
    this.now = null;
    this.bar = null;
    this.last = null;
  }

  due(event) {
    if (!event) return false;
    const at = this.seen.get(event.id);
    return at === undefined || this.clock - at > (event.id === 'slunce' ? SUN_PAUSE : 600);
  }

  next(style, input) {
    const event = eventFor(input);
    if (this.due(event)) {
      this.seen.set(event.id, this.clock);
      return { ...event.shot, style, caption: event.caption, event: event.id };
    }
    const reel = REELS[style];
    let i = this.turn[style] ?? 0;
    // Bez výškových dat nemá smysl hledat vrchol
    if (reel[i % reel.length].aim === 'peak' && !input.layers) i++;
    this.turn[style] = i + 1;
    return { ...reel[i % reel.length], style, caption: '', event: null };
  }

  aim(s, input) {
    const side = input.side;
    if (s.aim === 'peak' || s.aim === 'sun') return s.fixed;
    if (s.aim === 'base') return input.base;
    if (input.stationary) return input.base + (s.aim === 'ahead' ? 60 : -110) * -side;
    return input.heading + side * (s.aim === 'ahead' ? 35 : 140);
  }

  /**
   * beat = čas v hudbě (nebo vlastní hodiny), podle něj padají střihy na takt.
   * Vrací, kam má obraz mířit, a `cut`, když se má prolnout místo plynulého přesunu.
   */
  update(dt, input) {
    this.clock += dt;
    const bar = Math.floor(input.beat / GRID);
    const onBar = this.bar !== null && bar !== this.bar;
    this.bar = bar;

    const here = this.now;
    const event = eventFor(input);
    let change = !here;
    if (here) {
      here.age += dt;
      // Rezerva vteřiny: záběr začal těsně po taktu a nemá kvůli tomu čekat na další
      const over = here.age >= here.bars * GRID - 1;
      const urgent = event && event.id.startsWith('tunel') && here.event !== event.id && this.due(event) && here.age >= 3;
      const holding = here.event && here.event.startsWith('tunel') && event?.id === here.event;
      change = urgent || (!holding && onBar && (over || (here.style !== input.style && here.age >= SHORT)));
    }

    if (change) {
      const s = this.next(input.style, input);
      s.age = 0;
      s.dir = (this.turn[input.style] ?? 0) % 2 ? 1 : -1;
      if (s.aim === 'peak') s.fixed = input.layers ? peakAz(input.layers, input.base) : input.base;
      if (s.aim === 'sun') s.fixed = input.sunAz;
      s.turn = s.aim === 'ahead' && input.layers ? openOffset(input.layers, this.aim(s, input)) : 0;
      this.now = s;
    }

    const s = this.now, length = s.bars * GRID, progress = clamp(s.age / length);
    const pan = this.still ? 0 : s.pan * s.dir * (Math.min(s.age, length * 1.5) - length / 2);
    const frame = {
      name: s.name, depth: s.depth,
      az: this.aim(s, input) + s.turn + pan,
      zoom: this.still ? 1 : mix(s.zoom[0], s.zoom[1], smooth(0, 1, progress)),
      caption: change ? s.caption : '', cut: false
    };
    // Prolnutí tam, kde by kamera musela daleko přejet; mezi patry se sestupuje plynule
    if (change && this.last) frame.cut = Math.abs(wrap(frame.az - this.last.az)) > 35 || Math.abs(frame.zoom - this.last.zoom) > 0.3 || this.still;
    this.last = frame;
    return frame;
  }
}

const STYLE_IDS = Object.keys(REELS);
export const newLook = () => Object.fromEntries(STYLE_IDS.map(id => [id, 0]));

/** Světlo stylu se mění pozvolna, zhruba stejně dlouho jako hudba. */
export function blendLook(look, style, dt, seconds = 10) {
  for (const id of STYLE_IDS) look[id] = clamp(look[id] + (id === style ? 1 : -1) * (dt / seconds));
  return look;
}
