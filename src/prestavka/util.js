// Společné drobnosti pro aktivity Přestávky.
import { random } from '../deska/composer.js';

export { random };

/** Stručné vytváření prvků: h('button', { onclick }, 'text'). */
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el[k] = v;
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
  return el;
}

/** Číslo dne podle místního času: všude na světě stejné číslo pro stejné datum. */
export const dayNumber = (d = new Date()) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);

/** Zamíchá pole podle semínka (Fisher–Yates). */
export function shuffle(list, rnd) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export const pick = (list, rnd) => list[Math.floor(rnd() * list.length)];

/** Uložení stavu aktivity; selhání úložiště hru nesmí shodit. */
export function store(id) {
  const key = `kzo2.prestavka.${id}`;
  return {
    load(fallback = {}) { try { return { ...fallback, ...JSON.parse(localStorage.getItem(key) || '{}') }; } catch { return { ...fallback }; } },
    save(value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }
  };
}

/** Semínko z textu. */
export function seedOf(text) {
  let h = 2166136261;
  for (const c of String(text)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
