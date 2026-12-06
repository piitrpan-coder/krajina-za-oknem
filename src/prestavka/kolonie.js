// Kolonie: pomalu rostoucí osada na vymyšlené planetě. Roste s časem, i když aplikaci zavřete (nejvýš šest hodin).
import { h, random, pick } from './util.js';
import { makeWorld } from './svety.js';

export const CAP_SECONDS = 6 * 3600;
export const BUILDINGS = [
  { id: 'panel', name: 'Solární pole', gives: { energie: 1 }, cost: { material: 10 }, text: 'Vyrábí energii.' },
  { id: 'dul', name: 'Důl', gives: { material: 0.6 }, cost: { energie: 15 }, text: 'Těží materiál.' },
  { id: 'lab', name: 'Laboratoř', gives: { poznani: 0.25 }, cost: { energie: 40, material: 30 }, text: 'Hromadí poznání.' },
  { id: 'reaktor', name: 'Reaktor', gives: { energie: 6 }, cost: { material: 300, poznani: 20 }, text: 'Obrovský zdroj energie.' }
];
const GROWTH = 1.15;
export const UPGRADE_COST = n => Math.round(15 * 2 ** n);

export const fresh = seed => ({ seed, t: Date.now(), res: { energie: 20, material: 20, poznani: 0 }, own: {}, upgrades: 0, log: ['Přistáli jsme. Zbývá jen začít.'] });

export const cost = (b, n) => Object.fromEntries(Object.entries(b.cost).map(([k, v]) => [k, Math.ceil(v * GROWTH ** n)]));
export const multiplier = s => 1 + 0.25 * s.upgrades;

export function rates(s) {
  const r = { energie: 0, material: 0, poznani: 0 };
  for (const b of BUILDINGS) for (const [k, v] of Object.entries(b.gives)) r[k] += v * (s.own[b.id] || 0) * multiplier(s);
  return r;
}

/** Posune stav o `seconds`; výroba je lineární, takže nezáleží na tom, jak často se volá. */
export function advance(s, seconds) {
  const sec = Math.max(0, Math.min(CAP_SECONDS, seconds)), r = rates(s);
  for (const k of Object.keys(r)) s.res[k] += r[k] * sec;
  return s;
}

const affordable = (s, c) => Object.entries(c).every(([k, v]) => s.res[k] >= v);
export function buy(s, id) {
  const b = BUILDINGS.find(x => x.id === id), c = cost(b, s.own[id] || 0);
  if (!affordable(s, c)) return false;
  for (const [k, v] of Object.entries(c)) s.res[k] -= v;
  s.own[id] = (s.own[id] || 0) + 1;
  return true;
}
export function upgrade(s) {
  const c = UPGRADE_COST(s.upgrades);
  if (s.res.poznani < c) return false;
  s.res.poznani -= c; s.upgrades++;
  return true;
}

const EVENTS = [
  'Při večerním chladu osadníci poprvé uslyšeli, jak planeta vydává tichý tón.',
  'Dítě narozené v osadě se jmenuje po nejbližší hoře.',
  'Prachová bouře přešla bez škod. Panely je potřeba umýt.',
  'Vědci tvrdí, že noční světélka v údolí reagují na hudbu.',
  'Po dlouhé době se podařilo spojit se s lodí na oběžné dráze.',
  'Někdo vysadil první zeleninu. Chutná jako kov a med.',
  'Zpěv z kuchyně se rozletěl po celé osadě.'
];

export default {
  mount(host, api) {
    const memo = api.store;
    let s = memo.load(null);
    if (!s || !s.res) s = fresh(Math.floor(Math.random() * 9000) + 1);
    const world = makeWorld(s.seed), away = (Date.now() - s.t) / 1000;
    if (away > 60) { const before = { ...s.res }; advance(s, away); s.log.unshift(`Za vaší nepřítomnosti (${Math.round(Math.min(away, CAP_SECONDS) / 60)} min) přibylo: energie ${Math.round(s.res.energie - before.energie)}, materiál ${Math.round(s.res.material - before.material)}, poznání ${Math.round(s.res.poznani - before.poznani)}.`); }
    s.t = Date.now();
    const rnd = random(Date.now() >>> 0);

    const res = h('p', {}), list = h('div'), log = h('div', { class: 'stat' });
    const render = () => {
      const r = rates(s), f = x => (Math.round(x * 10) / 10).toString().replace('.', ',');
      res.textContent = `Energie ${f(s.res.energie)} (+${f(r.energie)}/s) · Materiál ${f(s.res.material)} (+${f(r.material)}/s) · Poznání ${f(s.res.poznani)} (+${f(r.poznani)}/s)`;
      list.replaceChildren(
        ...BUILDINGS.map(b => {
          const c = cost(b, s.own[b.id] || 0), ok = affordable(s, c);
          return h('button', { type: 'button', class: 'choice', disabled: !ok, onclick: () => { buy(s, b.id); render(); memo.save(s); } },
            `${b.name} (${s.own[b.id] || 0}) · ${b.text} · cena: ${Object.entries(c).map(([k, v]) => `${v} ${k === 'poznani' ? 'poznání' : k === 'material' ? 'mat.' : 'en.'}`).join(', ')}`);
        }),
        h('button', { type: 'button', class: 'choice', disabled: s.res.poznani < UPGRADE_COST(s.upgrades), onclick: () => { upgrade(s); render(); memo.save(s); } }, `Technologie (${s.upgrades}) · +25 % výroby · cena: ${UPGRADE_COST(s.upgrades)} poznání`));
      log.replaceChildren(...s.log.slice(0, 6).map(x => h('p', {}, x)));
    };

    const timer = setInterval(() => {
      const now = Date.now(); advance(s, (now - s.t) / 1000); s.t = now;
      if (rnd() < 0.03) s.log.unshift(pick(EVENTS, rnd));
      s.log.length = Math.min(s.log.length, 12);
      render(); memo.save(s);
    }, 1000);

    host.append(h('div', { class: 'panel' }, h('h3', {}, `Osada na planetě ${world.name}`), h('p', { class: 'stat' }, `${world.kind.name}, ${world.facts.join(' · ')}`)),
      res, list, log, h('div', { class: 'row' }, h('button', { type: 'button', onclick: () => { if (confirm('Opravdu začít novou osadu?')) { s = fresh(Math.floor(Math.random() * 9000) + 1); memo.save(s); api.menu(); } } }, 'Nová osada')),
      h('p', { class: 'stat' }, 'Osada roste s časem, i když aplikaci zavřete (nejvýš šest hodin). Hudba hraje dál a tady stačí občas něco vylepšit.'));
    render();
    return () => { clearInterval(timer); s.t = Date.now(); memo.save(s); };
  }
};
