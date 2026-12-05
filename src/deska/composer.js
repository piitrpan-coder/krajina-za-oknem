// Skladatel: z dat o krajině udělá skladbu v jednom z několika stylů. Čistá funkce bez zvuku.
// Po vzoru ambientních generativních postupů (nestejně dlouhé smyčky, pravidla místo not);
// žádné cizí melodie se nepřebírají.
import { through } from '../geo.js';

export const SECONDS = 100;

export const MODES = {
  lydicka: [0, 2, 4, 6, 7, 9, 11],
  dorska: [0, 2, 3, 5, 7, 9, 10],
  frygicka: [0, 1, 3, 5, 7, 8, 10],
  pentatonika: [0, 2, 4, 7, 9]
};

export function random(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Stupeň stupnice (může být záporný nebo přes oktávu) → MIDI. */
export const degree = (root, mode, d) => root + 12 * Math.floor(d / mode.length) + mode[((d % mode.length) + mode.length) % mode.length];

/** Výřez obzoru v daném místě cesty jako čísla 0–1 vůči rozpětí celého úseku. */
export function shape(data, progress, count) {
  const all = data.points.flatMap(p => p.horizon), lo = Math.min(...all), hi = Math.max(...all);
  const f = Math.min(data.points.length - 1.001, Math.max(0, progress * (data.points.length - 1))), i = Math.floor(f), t = f - i;
  return Array.from({ length: count }, (_, k) => {
    const j = Math.round(((k + 0.5) / count) * 30);
    return (data.points[i].horizon[j] * (1 - t) + data.points[i + 1].horizon[j] * t - lo) / (hi - lo || 1);
  });
}

const speedAt = (data, progress) => data.speedKmh[Math.min(35, Math.floor(progress * 36))] / (data.topSpeed || Math.max(...data.speedKmh) || 1);

/**
 * Styl hraje buď samostatně (výchozí), nebo jako úsek delší cesty:
 * seconds = délka, from/span = kterou část cesty popisuje, shift = posun společné tóniny.
 * Pro nekonečné hraní: t0 = čas začátku úseku, když plynule navazuje na stejný styl,
 * open = úsek na konci neutichá, protože po něm něco přijde.
 */
function builder(seed, { seconds = SECONDS, from = 0, span = 1, shift, t0 = 0, open = false } = {}) {
  const rnd = random(seed), events = [], joined = shift !== undefined;
  const add = (inst, t, midi, dur, vel, extra = {}) => {
    if (t >= 0 && t < seconds) events.push({ inst, t, midi, dur, vel: Math.max(0, Math.min(1, vel)), pan: 0, color: 0.5, ...extra });
  };
  const pick = list => list[Math.floor(rnd() * list.length)];
  // Na cestě sdílejí styly jednu řadu tónů (základ D dur), aby se přechody netloukly
  const key = (choices, home) => { const own = pick(choices); return joined ? home + shift : own; };
  // První okamžik úseku, který padne do pravidelné mřížky o dané periodě
  const phase = (start, period) => (t0 ? (((start - t0) % period) + period) % period : start);
  const tail = s => (open ? 0 : s);
  return { rnd, events, add, pick, key, seconds, joined, t0, phase, tail, at: t => from + (t / seconds) * span, local: p => ((p - from) / span) * seconds };
}

/** Smyčky: sedm hlasů s nestejnou délkou oběhu, které se nikdy nesejdou stejně. */
function smycky(data, seed, opts) {
  const { rnd, events, add, pick, key, seconds, at, phase, tail } = builder(seed, opts);
  const root = key([49, 51, 53, 56], 50), mode = MODES.pentatonika;
  const periods = [17.8, 19.9, 21.1, 23.7, 26.3, 29.1, 31.7];
  periods.forEach((period, v) => {
    const inst = v % 3 === 2 ? 'choir' : 'glass';
    const start = 0.5 + v * 2.3 + rnd() * 2;
    const base = shape(data, v / 7, 7)[v];
    const notes = Array.from({ length: inst === 'choir' ? 1 : 1 + Math.floor(rnd() * 3) }, (_, k) => ({
      d: Math.round(base * 7) + (v % 4) * 2 + k * pick([1, 2, -1]), at: k * (0.9 + rnd() * 1.4)
    }));
    for (let t = phase(start, period), turn = 0; t < seconds - tail(6); t += period, turn++) {
      const here = shape(data, at(t), 7)[v];
      notes.forEach(n => add(inst, t + n.at, degree(root, mode, n.d + Math.round((here - base) * 3)) + (inst === 'glass' ? 12 : 0),
        inst === 'choir' ? 9 : 4.5, inst === 'choir' ? 0.55 : Math.max(0.3, 0.5 - turn * 0.02), { pan: -0.7 + v * 0.233, color: 0.3 + here * 0.6 }));
    }
  });
  for (let t = phase(0, 24); t < seconds - tail(4); t += 24) [0, 4].forEach((d, i) => add('warm', t, root - 12 + (i ? 7 : 0), 25, 0.2, { pan: i ? 0.3 : -0.3, color: 0.25 }));
  return { events, space: { delay: 0.93, feedback: 0.42, reverb: 7 }, air: 0.5, key: root };
}

/** Koleje: sekvencer, jehož figuru kreslí obzor; tunely berou bicí i světlo. */
function koleje(data, seed, opts) {
  const { rnd, events, add, pick, key, seconds, joined, at, local, t0 } = builder(seed, opts);
  const root = key([38, 40, 43], 40), mode = MODES.dorska, bpm = 108, step = 60 / bpm / 4;
  const tunnels = (data.tunnels || []).map(t => { const mid = local((t.from + t.to) / 2); return { name: t.name, from: mid - 3.5, to: mid + 3.5 }; })
    .filter(x => x.from > 2.5 && x.to < seconds - 2);
  const inTunnel = t => tunnels.some(x => t >= x.from && t < x.to);
  const chords = [0, 0, -1, 3];
  const lengthA = pick([7, 11]), total = Math.floor(seconds / step);
  const bar0 = Math.round(t0 / (16 * step));
  for (let i = 0; i < total; i++) {
    // s a bar se počítají od začátku hraní, takže figura a akordy při navázání neskočí
    const s = i + bar0 * 16, t = i * step, p = t / seconds, bar = Math.floor(s / 16), beat = s % 16;
    const chord = chords[Math.floor(bar / 4) % chords.length], speed = speedAt(data, at(t)), dark = inTunnel(t);
    const outro = !joined && t > seconds - 14;
    const figure = shape(data, at(Math.max(0, Math.floor(bar / 2) * 2 - bar0) * 16 * step), lengthA);
    const k = s % lengthA, h = figure[k];
    if (bar >= 1 && !(k === 3 && bar % 4 === 3)) {
      add('seq', t, degree(root + 12, mode, chord + Math.round(h * 9)), step * 0.9, (k === 0 ? 0.62 : 0.38) * (outro ? (seconds - t) / 14 : 1),
        { pan: Math.sin(s * 0.21) * 0.5, color: dark ? 0.06 : Math.min(1, 0.18 + p * 0.55 + h * 0.3) });
    }
    if (bar >= 12 && (joined || bar < 38) && s % 5 === 0 && !dark) add('seq', t, degree(root + 24, mode, chord + Math.round(figure[(k + 3) % lengthA] * 7)), step * 0.6, 0.24, { pan: -0.55, color: 0.8 });
    if (bar >= 4 && !dark && !outro) {
      if (beat % 4 === 0) add('kick', t, 36, 0.4, 0.45 + 0.35 * speed);
      if (bar >= 8 && beat % 4 === 2) add('hat', t, 90, 0.05, 0.42 * speed, { pan: 0.3 });
      if (bar >= 16 && beat % 2 === 1 && rnd() < 0.45) add('hat', t, 100, 0.03, 0.18 * speed, { pan: -0.4 });
    }
    if (bar >= 6 && beat % 2 === 0 && !outro) add('sub', t, degree(root - 12 + 12 * (beat === 6), mode, chord) + (beat === 14 ? 12 : 0), step * 1.6, dark ? 0.2 : beat % 4 ? 0.48 : 0.3);
    if (s % 64 === 0) [0, 2, 4, 6].forEach((d, i) => add('warm', t, degree(root + 12, mode, chord + d), step * 66, 0.28, { pan: -0.5 + i * 0.33, color: 0.45 }));
  }
  for (const x of tunnels) {
    add('swell', x.from - 2.5, 60, 2.5, 0.6);
    add('drone', x.from, root - 12, x.to - x.from, 0.7, { color: 0.15 });
    add('strike', x.from + 0.1, root + 7, 6, 0.55, { pan: -0.2 });
    add('swell', x.to - 1.2, 72, 1.2, 0.45);
  }
  return { events, space: { delay: step * 6, feedback: 0.45, reverb: 3.5 }, air: 0.25, key: root, tunnels };
}

/** Hlubina: bez rytmu. Prodleva ze země a signály z měst na druhé straně planety. */
function hlubina(data, seed, opts) {
  const { rnd, events, add, key, seconds, at, t0, phase, tail } = builder(seed, opts);
  const root = key([38, 40, 41], 42), mode = MODES.frygicka;
  for (let t = phase(0, 19), i = Math.round((t + t0) / 19); t < seconds - tail(6); t += 19, i++) {
    add('drone', t, degree(root, mode, [0, 0, 1, 0, -2, 0][i % 6]), 22, 0.62, { color: 0.15 + shape(data, at(t), 5)[2] * 0.35 });
    add('warm', t + 6, degree(root + 24, mode, [4, 3, 5, 1, 4, 0][i % 6]), 15, 0.36, { pan: i % 2 ? 0.55 : -0.55, color: 0.2 });
  }
  const o = data.points[Math.round(Math.min(1, at(0)) * (data.points.length - 1))];
  const cities = [[-36.85, 174.76], [35.68, 139.69], [-33.92, 18.42], [40.71, -74.01], [28.61, 77.21], [-22.9, -43.17], [64.15, -21.94], [1.35, 103.82], [21.3, -157.86], [-33.87, 151.21]]
    .map(([lat, lon]) => through(o, lat, lon)).sort((a, b) => a.az - b.az);
  cities.forEach((c, i) => {
    const t = 7 + i * 8.4 + rnd() * 2, far = c.chord / 12742;
    add('signal', t, degree(root + 36, mode, Math.round((1 - far) * 9)), 0.5 + far, 0.5, { pan: Math.sin((c.az * Math.PI) / 180) * 0.85, color: 1 - far * 0.6 });
  });
  for (let t = 11; t < seconds - 10; t += 13.7 + rnd() * 7) add('strike', t, degree(root + 24, mode, Math.floor(rnd() * 8)), 9, 0.5, { pan: rnd() * 1.4 - 0.7 });
  for (let t = 22; t < seconds - 15; t += 31) add('swell', t, 48, 9, 0.3);
  return { events, space: { delay: 1.37, feedback: 0.55, reverb: 9 }, air: 0.9, key: root };
}

/** Mlha: zrnité třpyty, pomalé akordy, polámaný puls a hlas, který kopíruje hřeben. */
function mlha(data, seed, opts) {
  const { rnd, events, add, pick, key, seconds, joined, t0, phase, tail } = builder(seed, opts);
  const root = key([45, 46, 48], 43), mode = MODES.lydicka, chords = [0, 1, -2, 4], step = 60 / 72 / 4;
  const chordAt = t => chords[Math.floor((t + t0) / 12.5 + 1e-6) % chords.length];
  for (let t = phase(0, 12.5); t < seconds - tail(5); t += 12.5) [0, 4, 8, 9].forEach((d, i) => add('warm', t, degree(root, mode, chordAt(t) + d), 13.5, 0.36, { pan: -0.6 + i * 0.4, color: 0.35 + 0.25 * (t / seconds) }));
  for (let t = 1; t < seconds - 4; t += 0.09 + rnd() * 0.3) {
    const swell = 0.5 + 0.5 * Math.sin(t / 7);
    add('grain', t, degree(root + 24, mode, chordAt(t) + pick([0, 2, 4, 6, 8, 11])), 0.12 + rnd() * 0.5, 0.1 + swell * 0.32 * rnd(), { pan: rnd() * 2 - 1 });
  }
  let prev = null;
  for (let t = t0 ? 1 : joined ? 8 : 14, i = 0; t < seconds - tail(joined ? 5 : 12); i++) {
    const h = shape(data, (t % 40) / 40, 8)[i % 8], midi = degree(root + 12, mode, chordAt(t) + Math.round(h * 8)), len = pick([2.5, 3.33, 5]);
    add('lead', t, midi, len, 0.42, { from: prev ?? midi, pan: 0.15 });
    prev = midi;
    t += len + (i % 4 === 3 ? 4 : 0);
  }
  const s0 = Math.round(t0 / step);
  for (let i = Math.ceil((t0 ? 0 : joined ? 10 : 30) / step); i * step < seconds - (joined ? 0 : 16); i++) {
    const s = i + s0, t = i * step, beat = s % 16;
    if (beat === 0 || (beat === 10 && rnd() < 0.7)) add('kick', t, 33, 0.5, 0.42);
    if (beat === 8) add('click', t, 62, 0.12, 0.65, { pan: -0.15 });
    if (rnd() < 0.17) add('click', t + (s % 2) * 0.03, 70 + Math.floor(rnd() * 40), 0.03, 0.2 + rnd() * 0.3, { pan: rnd() * 1.6 - 0.8 });
    if (beat === 0 && s % 64 === 0) add('sub', t, degree(root - 12, mode, chordAt(t)), step * 14, 0.45);
  }
  return { events, space: { delay: step * 3, feedback: 0.5, reverb: 6 }, air: 1, rain: 0.8, key: root };
}

export const STYLES = {
  smycky: { name: 'Smyčky', data: 'usek-olomouc-stepanov', build: smycky },
  koleje: { name: 'Koleje', data: 'usek-zabreh-trebovice', build: koleje },
  hlubina: { name: 'Hlubina', data: 'usek-zabreh-trebovice', build: hlubina },
  mlha: { name: 'Mlha', data: 'misto-vik', build: mlha }
};

export function compose(data, style, seed = 7, opts = {}) {
  const piece = STYLES[style].build(data, seed, opts);
  piece.events.sort((a, b) => a.t - b.t);
  return { ...piece, style, title: STYLES[style].name, duration: opts.seconds ?? SECONDS };
}
