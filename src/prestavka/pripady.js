// Případy: nekonečné logické detektivky. Každý případ má právě jedno řešení, které generátor ověří.
import { h, random, shuffle } from './util.js';

const PEOPLE = ['Marek', 'Alena', 'Tomáš', 'Věra', 'Jiří', 'Hana', 'Ondřej', 'Eva'];
const PLACES = [['knihovna', 'v knihovně'], ['sklep', 've sklepě'], ['kavárna', 'v kavárně'], ['dílna', 'v dílně'], ['zahrada', 'v zahradě'], ['věž', 've věži'], ['archiv', 'v archivu'], ['kuchyně', 'v kuchyni']];
const ITEMS = [['lampa', 'lampu'], ['klíč', 'klíč'], ['dalekohled', 'dalekohled'], ['deník', 'deník'], ['kompas', 'kompas'], ['mapa', 'mapu'], ['svíčka', 'svíčku'], ['hodinky', 'hodinky']];
const SIZE = 4;

const perms = n => n <= 1 ? [[0]] : perms(n - 1).flatMap(p => Array.from({ length: n }, (_, i) => [...p.slice(0, i), n - 1, ...p.slice(i)]));
const PERMS = perms(SIZE);

/** Platí tvrzení v řešení? sol.place[i] / sol.item[i] = místo a předmět osoby i. */
export function holds(c, sol) {
  let v;
  if (c.kind === 'place') v = sol.place[c.p] === c.x;
  else if (c.kind === 'item') v = sol.item[c.p] === c.y;
  else { const who = sol.place.indexOf(c.x); v = sol.item[who] === c.y; }
  return c.neg ? !v : v;
}

export function countSolutions(clues) {
  let n = 0;
  for (const place of PERMS) for (const item of PERMS) { const sol = { place, item }; if (clues.every(c => holds(c, sol))) n++; }
  return n;
}

export function generate(seed) {
  const rnd = random(seed >>> 0);
  const people = shuffle(PEOPLE, rnd).slice(0, SIZE), places = shuffle(PLACES, rnd).slice(0, SIZE), items = shuffle(ITEMS, rnd).slice(0, SIZE);
  const sol = { place: shuffle([0, 1, 2, 3], rnd), item: shuffle([0, 1, 2, 3], rnd) };
  // Všechna pravdivá tvrzení
  const pool = [];
  for (let p = 0; p < SIZE; p++) for (let x = 0; x < SIZE; x++) { const c = { kind: 'place', p, x, neg: false }; c.neg = !holds(c, sol); pool.push(c); }
  for (let p = 0; p < SIZE; p++) for (let y = 0; y < SIZE; y++) { const c = { kind: 'item', p, y, neg: false }; c.neg = !holds(c, sol); pool.push(c); }
  for (let x = 0; x < SIZE; x++) for (let y = 0; y < SIZE; y++) { const c = { kind: 'link', x, y, neg: false }; c.neg = !holds(c, sol); pool.push(c); }
  const order = shuffle(pool, rnd), clues = [];
  for (const c of order) { clues.push(c); if (countSolutions(clues) === 1) break; }
  // Zbytečné nápovědy se vyřadí, aby případ nebyl rozvleklý
  for (let i = clues.length - 1; i >= 0; i--) { const rest = clues.filter((_, k) => k !== i); if (countSolutions(rest) === 1) clues.splice(i, 1); }
  return { people, places, items, sol, clues: shuffle(clues, rnd) };
}

export function text(c, g) {
  const loc = x => g.places[x][1], it = y => g.items[y][1];
  if (c.kind === 'place') return `${g.people[c.p]} ${c.neg ? 'není' : 'je'} ${loc(c.x)}.`;
  if (c.kind === 'item') return `${g.people[c.p]} ${c.neg ? 'nedrží' : 'drží'} ${it(c.y)}.`;
  return `Ten, kdo je ${loc(c.x)}, ${c.neg ? 'nedrží' : 'drží'} ${it(c.y)}.`;
}

const INTRO = [
  'Z muzea zmizela vzácná mapa. Ve večerních hodinách bylo v budově čtvero lidí, každý na jiném místě a každý s jiným předmětem.',
  'Na starém statku někdo rozbil okno. Svědci si nepamatují, kdo byl kde a co měl v ruce.',
  'Před otevřením výstavy se ztratila pozvánka. Čtyři pracovníci tvrdí, že u ní nebyli. Zkuste zjistit, kde kdo byl.',
  'V observatoři v noci zhasla světla. Každý z čtyř hlídačů prý byl jinde a držel jinou věc.'
];

export default {
  mount(host, api) {
    const memo = api.store, saved = memo.load({ solved: 0 });
    let g, answer, seed;
    const intro = h('div', { class: 'panel' }), clueList = h('div', { class: 'panel' }), form = h('div', { class: 'panel' }), verdict = h('p', {});
    const hint = h('button', { type: 'button', onclick: () => { const i = answer.findIndex((a, k) => a.place !== g.sol.place[k] || a.item !== g.sol.item[k]); if (i < 0) return; answer[i] = { place: g.sol.place[i], item: g.sol.item[i] }; drawForm(); verdict.textContent = `Nápověda: ${g.people[i]} je ${g.places[g.sol.place[i]][1]} a drží ${g.items[g.sol.item[i]][1]}.`; } }, 'Nápověda');

    function drawForm() {
      form.replaceChildren(h('strong', {}, 'Kdo kde byl a co držel?'), ...g.people.map((name, i) => h('div', { class: 'row' }, h('span', { style: { width: '70px' } }, name),
        h('select', { onchange: e => (answer[i].place = +e.target.value) }, h('option', { value: -1 }, 'místo…'), ...g.places.map((p, k) => h('option', { value: k, selected: answer[i].place === k }, p[0]))),
        h('select', { onchange: e => (answer[i].item = +e.target.value) }, h('option', { value: -1 }, 'předmět…'), ...g.items.map((p, k) => h('option', { value: k, selected: answer[i].item === k }, p[0]))))));
    }

    function next() {
      seed = Math.floor(Math.random() * 1e9);
      g = generate(seed);
      answer = g.people.map(() => ({ place: -1, item: -1 }));
      intro.replaceChildren(h('p', {}, INTRO[seed % INTRO.length]), h('p', { class: 'stat' }, `Případů vyřešeno: ${saved.solved}`));
      clueList.replaceChildren(h('strong', {}, 'Svědectví'), ...g.clues.map(c => h('p', { class: 'clue', onclick: e => (e.currentTarget.style.textDecoration = e.currentTarget.style.textDecoration ? '' : 'line-through'), style: { cursor: 'pointer', margin: '6px 0' } }, text(c, g))), h('p', { class: 'stat' }, 'Klepnutím na svědectví ho škrtnete.'));
      verdict.textContent = '';
      drawForm();
    }

    function check() {
      const ok = answer.every((a, i) => a.place === g.sol.place[i] && a.item === g.sol.item[i]);
      if (answer.some(a => a.place < 0 || a.item < 0)) { verdict.textContent = 'Vyplňte všechny řádky.'; return; }
      if (ok) { verdict.textContent = 'Případ je uzavřen. Správně!'; saved.solved++; memo.save(saved); }
      else {
        const bad = answer.filter((a, i) => a.place !== g.sol.place[i] || a.item !== g.sol.item[i]).length;
        verdict.textContent = `Ještě to nesedí: ${bad} z ${SIZE} řádků je špatně.`;
      }
    }

    host.append(intro, clueList, form, verdict,
      h('div', { class: 'row' }, h('button', { type: 'button', onclick: check }, 'Zkontrolovat'), hint, h('button', { type: 'button', onclick: next }, 'Nový případ')));
    next();
  }
};
