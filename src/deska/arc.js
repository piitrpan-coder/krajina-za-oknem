// Oblouk skladby: pomalé dýchání hudby od ticha přes vrchol zpět do ticha, aby poslech nepůsobil jako smyčka.
import { clamp, smooth, mix } from '../geo.js';

export const CYCLE = 600;      // s, jeden oblouk
export const FLOOR = 0.12;     // nejtišší místo oblouku, hudba nikdy úplně nevymizí
export const START = 0.06;     // kde v oblouku aplikace začíná: v tichu těsně před nástupem

/** Síla hudby 0–1 v čase t: ticho, nástup, vrchol, rozpuštění. */
export function arcLevel(t) {
  const p = (((t / CYCLE + START) % 1) + 1) % 1;
  const up = smooth(0.1, 0.55, p), down = smooth(0.66, 0.92, p);
  return mix(FLOOR, 1, up * (1 - down));
}

/** Tvar nástupu a rozpuštění je pozvolný; terén a tunel hudbu jen zvedají, nikdy ji neutiší. */
export const lifted = (level, lift = 0) => clamp(level + lift * (1 - level * 0.5));

const BASE = new Set(['drone', 'sub', 'warm', 'swell', 'choir']); // podklad, který zůstává vždy
const THRESHOLD = { kick: 0.35, click: 0.45, hat: 0.55 };           // bicí se přidávají, jak oblouk roste

const unit = e => { const x = Math.sin(e.t * 12.9898 + e.midi * 78.233 + e.pan * 3.1) * 43758.5453; return x - Math.floor(x); };

/** Jak silně a zda vůbec tón v daném místě oblouku zazní; vrací násobek síly nebo 0. */
export function gate(e, level) {
  if (BASE.has(e.inst)) return 0.75 + 0.25 * level;
  if (e.inst in THRESHOLD) return level >= THRESHOLD[e.inst] ? 0.7 + 0.3 * level : 0;
  // Melodické a ozdobné hlasy se při tichu prořeďují, deterministicky podle tónu samotného
  return unit(e) < 0.2 + 0.8 * level ? 0.65 + 0.35 * level : 0;
}
