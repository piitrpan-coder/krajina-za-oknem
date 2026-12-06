// Muzeum neexistujícího: sbírka vymyšlených předmětů a tvorů. Texty se skládají z ručně psaných českých částí.
import { h, random, pick } from './util.js';

// rod: m, f, n; věc / tvor
const NOUNS = [
  ['kompas', 'm', 'věc'], ['zvon', 'm', 'věc'], ['klíč', 'm', 'věc'], ['hřeben', 'm', 'věc'], ['pohár', 'm', 'věc'], ['vějíř', 'm', 'věc'], ['dalekohled', 'm', 'věc'],
  ['lampa', 'f', 'věc'], ['harfa', 'f', 'věc'], ['mapa', 'f', 'věc'], ['trubka', 'f', 'věc'], ['lžíce', 'f', 'věc'], ['schránka', 'f', 'věc'], ['pečeť', 'f', 'věc'],
  ['zrcadlo', 'n', 'věc'], ['kolo', 'n', 'věc'], ['sítko', 'n', 'věc'], ['pero', 'n', 'věc'], ['kladivo', 'n', 'věc'],
  ['netopýr', 'm', 'tvor'], ['jelen', 'm', 'tvor'], ['sviták', 'm', 'tvor'], ['sova', 'f', 'tvor'], ['želva', 'f', 'tvor'], ['medúza', 'f', 'tvor'], ['kuře', 'n', 'tvor'], ['zvíře', 'n', 'tvor']
];
const ADJ = [
  ['rezavý', 'rezavá', 'rezavé'], ['dvojitý', 'dvojitá', 'dvojité'], ['zapomenutý', 'zapomenutá', 'zapomenuté'], ['nepatrný', 'nepatrná', 'nepatrné'],
  ['zlatavý', 'zlatavá', 'zlatavé'], ['průsvitný', 'průsvitná', 'průsvitné'], ['tichý', 'tichá', 'tiché'], ['obrácený', 'obrácená', 'obrácené'],
  ['kamenný', 'kamenná', 'kamenné'], ['zpívající', 'zpívající', 'zpívající'], ['mluvící', 'mluvící', 'mluvící'], ['kolísavý', 'kolísavá', 'kolísavé'], ['listopadový', 'listopadová', 'listopadové']
];
const MATERIAL = ['z mlhy', 'ze zrcadlového skla', 'z dubu a ticha', 'z hliněné pěny', 'z lunárního porcelánu', 'z uhlí a světla', 'z modrého prachu', 'z posledního slova', 'ze studené vlny'];
const PLACES = ['v podzemní knihovně', 'na dně vyschlého jezera', 've schránce na dopisy z roku, který nikdy nenastal', 'v kapse kabátu bez majitele', 'za posledním regálem v nádražní čekárně', 'pod schody, které nikam nevedly', 'v zavazadle, které nikdo nevyzvedl'];
const USE = ['k rozpoznávání vůní, které ještě nevznikly', 'k měření vzdálenosti mezi dvěma vzpomínkami', 'k ukládání ozvěn do skříní', 'k předpovídání včerejšího počasí', 'k pozdravení měsíce', 'k uspávání nábytku', 'ke střežení nepodstatných tajemství'];
const DIET = ['vzpomínkami na zimu', 'zvukem zavírání dveří', 'odrazy v kalužích', 'nedokončenými větami', 'vůní deště na rozpálené střeše', 'stíny odpoledne'];
const NOTE = [
  'Exponát je při bližším zkoumání o něco lehčí, než by měl být.', 'Návštěvníci často tvrdí, že exponát už někdy viděli.', 'Kurátor exponát raději vystavuje u okna, protože u zdi je neklidný.',
  'Nikdo si nepamatuje, kdo exponát do sbírky zařadil.', 'Stáří exponátu nelze určit, protože hodinky v jeho blízkosti ukazují vždy jiný čas.', 'Jednou za rok se exponát mírně zahřeje a nikdo neví proč.'
];
const FOUND = { m: 'Nalezen', f: 'Nalezena', n: 'Nalezeno' }, SEEN = { m: 'Spatřen', f: 'Spatřena', n: 'Spatřeno' };

export function exhibit(n) {
  const rnd = random((n * 40503 + 7) >>> 0);
  const [noun, gender, kind] = pick(NOUNS, rnd), g = 'mfn'.indexOf(gender);
  const adj = pick(ADJ, rnd)[g], adj2m = pick(ADJ, rnd)[0];
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const material = pick(MATERIAL, rnd);
  const title = `${cap(adj)} ${noun} ${material}`;
  const where = pick(PLACES, rnd);
  const body = kind === 'věc'
    ? [`${(gender === 'm' ? 'Používal' : gender === 'f' ? 'Používala' : 'Používalo')} se ${pick(USE, rnd)}.`, `${FOUND[gender]} ${where}.`]
    : [`Živí se ${pick(DIET, rnd)}.`, `${SEEN[gender]} ${where}.`];
  return {
    n, title, kind, gender, lines: [`Exponát je ${adj2m}, zhotovený ${material}.`, ...body, `Poznámka kurátora: ${pick(NOTE, rnd)}`],
    inventory: `K-${String(n % 9000 + 1000)}/${1700 + (n * 7) % 320}`, rarity: 1 + Math.floor(rnd() * 5), hue: Math.floor(rnd() * 360)
  };
}

function paint(canvas, e) {
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, rnd = random(e.n * 77 + 1);
  const bg = g.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, W * 0.75);
  bg.addColorStop(0, `hsl(${e.hue},30%,18%)`); bg.addColorStop(1, `hsl(${(e.hue + 40) % 360},40%,5%)`);
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.translate(W / 2, H / 2);
  const folds = 3 + Math.floor(rnd() * 6), layers = 3 + Math.floor(rnd() * 3);
  for (let l = 0; l < layers; l++) {
    const r = (0.15 + 0.7 * ((l + 1) / layers)) * (W / 2) * 0.8, hue = (e.hue + l * 28) % 360;
    g.fillStyle = `hsla(${hue},70%,${55 - l * 6}%,0.35)`; g.strokeStyle = `hsla(${hue},80%,75%,0.7)`; g.lineWidth = 1.5;
    g.beginPath();
    const pts = Array.from({ length: 5 }, () => [rnd() * 0.9 + 0.1, (rnd() - 0.5) * 0.9]);
    for (let f = 0; f < folds; f++) {
      g.save(); g.rotate((f / folds) * 6.283);
      pts.forEach(([a, b], i) => (i ? g.lineTo(a * r, b * r) : g.moveTo(a * r, b * r)));
      g.restore();
    }
    g.closePath(); g.fill(); g.stroke();
  }
  g.fillStyle = `hsl(${e.hue},60%,80%)`; g.beginPath(); g.arc(0, 0, 4, 0, 6.283); g.fill();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.strokeStyle = 'rgba(232,176,74,0.5)'; g.lineWidth = 3; g.strokeRect(6, 6, W - 12, H - 12);
}

export default {
  mount(host, api) {
    const memo = api.store, saved = memo.load({ n: Math.floor(Math.random() * 90000) + 1 });
    let n = saved.n;
    const canvas = h('canvas', { width: 480, height: 320 }), card = h('div', { class: 'panel' });
    function show(k) {
      n = Math.max(1, k); memo.save({ n });
      const e = exhibit(n);
      paint(canvas, e);
      card.replaceChildren(h('h3', {}, e.title), ...e.lines.map(l => h('p', {}, l)), h('p', { class: 'stat' }, `Inv. č. ${e.inventory} · ${e.kind === 'tvor' ? 'tvor' : 'předmět'} · vzácnost ${'★'.repeat(e.rarity)}${'☆'.repeat(5 - e.rarity)}`));
    }
    host.append(canvas, card, h('div', { class: 'row' },
      h('button', { type: 'button', onclick: () => show(n - 1) }, '← Předchozí'),
      h('button', { type: 'button', onclick: () => show(Math.floor(Math.random() * 90000) + 1) }, 'Náhodný exponát'),
      h('button', { type: 'button', onclick: () => show(n + 1) }, 'Další →')),
      h('p', { class: 'stat' }, 'Všechno je vymyšlené. Texty i obrazy se skládají z pravidel, takže každý exponát má své číslo a dá se najít znovu.'));
    show(n);
  }
};
