// Dirigent: z průběhu cesty vybírá styly a prolíná je do jedné nepřerušené skladby.
import { compose, STYLES } from './composer.js';

export const OVERLAP = 16;      // s, po které znějí dva styly přes sebe
export const SHORTEST = 36;     // s, kratší nápad se nevyplatí začínat
const PERCUSSION = ['kick', 'hat', 'click'];
export const TRIM = { smycky: 1.5, koleje: 1, mlha: 1.05, hlubina: 0.72 }; // aby styly zněly podobně hlasitě
const FIXED = new Set(['kick', 'hat', 'click', 'swell']);

/** Počasí a soumrak ukázkové cesty jsou vymyšlené, aby bylo slyšet víc přechodů. */
export const SAMPLE_SCRIPT = {
  weather: p => (p >= 0.34 && p < 0.5 ? 'rain' : 'clear'),
  dark: p => p >= 0.8
};

export function roughness(data, p) {
  const i = Math.round(p * (data.points.length - 1)), h = data.points[i].horizon;
  return Math.max(...h) - Math.min(...h);
}

/** Který styl si krajina v daném bodě cesty žádá. */
export function wish(data, p, rhythm, script) {
  if (script.dark(p)) return 'hlubina';
  if (script.weather(p) !== 'clear') return 'mlha';
  const speed = data.speedKmh[Math.min(35, Math.floor(p * 36))] / Math.max(...data.speedKmh);
  if (rhythm === 0 || speed < 0.3 || roughness(data, p) < 1) return 'smycky';
  return 'koleje';
}

/** Rozdělí cestu na úseky. Krátké výkyvy splynou s předchozím; na rozvodí se mění tónina. */
export function plan(data, { seconds = 360, rhythm = 2, script = SAMPLE_SCRIPT } = {}) {
  const runs = [];
  for (let t = 0; t < seconds; t += 3) {
    const style = wish(data, t / seconds, rhythm, script), last = runs.at(-1);
    if (last?.style === style) last.to = Math.min(seconds, t + 3);
    else runs.push({ style, from: t, to: Math.min(seconds, t + 3) });
  }
  const merged = [];
  for (const run of runs) {
    const last = merged.at(-1);
    if (last && (run.to - run.from < SHORTEST && run.to < seconds || last.style === run.style)) last.to = run.to;
    else merged.push({ ...run });
  }
  if (merged.length > 1 && merged[0].to - merged[0].from < SHORTEST) { merged[1].from = 0; merged.shift(); }

  const shed = data.watershed === undefined ? Infinity : data.watershed * seconds;
  return merged.flatMap(s => {
    if (shed > s.from + 12 && shed < s.to - 12) return [{ ...s, to: shed, shift: 0 }, { ...s, from: shed, shift: 5, watershed: true }];
    return [{ ...s, shift: s.from >= shed - 12 ? 5 : 0, watershed: Math.abs(s.from - shed) <= 12 }];
  });
}

export const isDrum = e => PERCUSSION.includes(e.inst);

/**
 * Jak silně je tón přítomen v prolnutí 0–1. Bez `end` jde o nástup od času 0,
 * s `end` o odchod k tomuto času. Dlouhé tóny se hodnotí podle svého středu,
 * bicí přicházejí až po plochách a odcházejí dřív.
 */
export function presence(e, t, overlap, end) {
  const x = t + (FIXED.has(e.inst) ? 0 : Math.min(e.dur / 2, overlap * 0.7));
  const lead = isDrum(e) ? overlap * 0.55 : 0;
  return Math.max(0, Math.min(1, ((end === undefined ? x : end - x) - lead) / (overlap - lead)));
}

/** Síla tónu po dorovnání stylu a podle zvoleného rytmu. */
export function weigh(e, style, rhythm) {
  if (isDrum(e) && rhythm === 0) return 0;
  const soft = rhythm === 1 ? (isDrum(e) ? 0.55 : e.inst === 'seq' ? 0.8 : 1) : 1;
  return Math.min(1, e.vel * TRIM[style] * soft);
}

export function composeJourney(data, options = {}) {
  const { seconds = 360, rhythm = 2, seed = 7 } = options;
  const sections = plan(data, options), events = [], beds = [];

  sections.forEach((section, i) => {
    const first = i === 0, last = i === sections.length - 1;
    const start = Math.max(0, section.from - (first ? 0 : OVERLAP / 2));
    const end = Math.min(seconds, section.to + (last ? 0 : OVERLAP / 2));
    const length = end - start;
    const piece = compose(data, section.style, seed + i * 31, { seconds: length, from: start / seconds, span: length / seconds, shift: section.shift });
    for (const e of piece.events) {
      const rise = first ? 1 : presence(e, e.t, OVERLAP);
      const fall = last ? 1 : presence(e, e.t, OVERLAP, length);
      const vel = weigh(e, section.style, rhythm) * Math.sqrt(rise * fall);
      if (vel < 0.015) continue;
      events.push({ ...e, t: start + e.t, dur: Math.min(e.dur, length - e.t + 4), vel });
    }
    beds.push({ start, length, air: piece.air, rain: piece.rain || 0 });
    section.name = STYLES[section.style].name;
    section.root = piece.key;
  });

  // Tunely mimo Koleje (ty je mají vlastní) a změna tóniny dostanou znamení
  const sign = (inst, t, midi, dur, vel) => t >= 0 && t < seconds && events.push({ inst, t, midi, dur, vel, pan: 0, color: 0.2 });
  for (const tunnel of data.tunnels || []) {
    const t = ((tunnel.from + tunnel.to) / 2) * seconds, here = sections.find(s => t >= s.from && t < s.to);
    if (here && here.style !== 'koleje') { sign('swell', t - 3, 60, 3, 0.5); sign('strike', t, 42 + here.shift, 7, 0.5); }
  }
  for (const s of sections.filter(s => s.watershed)) {
    sign('swell', s.from - 5, 76, 5, 0.55);
    [55, 62, 67, 71, 74].forEach((midi, i) => sign('glass', s.from + i * 0.28, midi, 7, 0.55));
  }

  events.sort((a, b) => a.t - b.t);
  return { events, sections, beds, duration: seconds, space: { delay: 0.625, feedback: 0.45, reverb: 6 }, title: `${data.from} – ${data.to}` };
}

