// Fermiho odhady: odhadněte řádově a porovnejte s číslem. Počítá se, o kolik řádů jste vedle.
import { h, random, shuffle } from './util.js';

/** [otázka, hodnota, jednotka, nejmenší na posuvníku, největší, vysvětlení] */
export const QUESTIONS = [
  ['Kolik lidí žije na Zemi?', 8.1e9, 'lidí', 1e8, 1e11, 'OSN odhaduje v roce 2024 zhruba 8,1 miliardy lidí.'],
  ['Jak daleko je v průměru Měsíc od Země?', 384400, 'km', 1e3, 1e8, 'Průměrná vzdálenost středů je přibližně 384 400 km. Světlo ji urazí za něco přes sekundu.'],
  ['Jak vysoká je Sněžka?', 1603, 'm', 100, 8000, 'Nejvyšší hora Česka měří 1 603 m.'],
  ['Jak dlouhá je řeka Vltava?', 430, 'km', 20, 5000, 'Vltava měří přibližně 430 km a je nejdelší řekou Česka.'],
  ['Kolik kostí má dospělý člověk?', 206, 'kostí', 5, 5000, 'Dospělý má 206 kostí; novorozenec víc, protože část z nich později srůstá.'],
  ['Jak rychle se šíří zvuk ve vzduchu (při 20 °C)?', 343, 'm/s', 5, 10000, 'Zvuk urazí ve vzduchu asi 343 m za sekundu, tedy zhruba 1 235 km/h.'],
  ['Jak vysoká je nejvyšší hora světa, Mount Everest?', 8849, 'm', 500, 100000, 'Podle měření z roku 2020 je to 8 849 m nad mořem.'],
  ['Jak starý je podle vědců přibližně naše planeta?', 4.54e9, 'let', 1e6, 1e12, 'Stáří Země se odhaduje na 4,54 miliardy let.'],
  ['Kolik obyvatel má Česko?', 1.09e7, 'lidí', 1e5, 1e9, 'Česko má zhruba 10,9 milionu obyvatel.'],
  ['Jaká je rozloha Česka?', 78871, 'km²', 1e3, 1e8, 'Česko má rozlohu 78 871 km².'],
  ['Jak dlouhý je rovník Země?', 40075, 'km', 100, 1e7, 'Obvod Země na rovníku je asi 40 075 km.'],
  ['Kolik kilometrů je světelný rok?', 9.46e12, 'km', 1e6, 1e18, 'Světlo za rok uletí asi 9,46 bilionu kilometrů.'],
  ['Jak daleko je Slunce od Země (v průměru)?', 1.496e8, 'km', 1e5, 1e11, 'Průměrná vzdálenost je 149,6 milionu km; světlo letí zhruba 8 minut.'],
  ['Kolik dní trvá milion sekund?', 11.6, 'dní', 0.1, 1e5, 'Milion sekund dělí 86 400 sekund v dni: vychází 11,6 dne. Miliarda sekund je skoro 32 let.'],
  ['Kolikrát udeří srdce klidného dospělého za rok? (kolem 70 tepů za minutu)', 3.68e7, 'úderů', 1e4, 1e11, '70 tepů × 60 minut × 24 hodin × 365 dní je asi 36,8 milionu úderů za rok.'],
  ['Jak horký je povrch Slunce?', 5500, '°C', 100, 1e7, 'Povrch Slunce má asi 5 500 °C (kolem 5 770 K).'],
  ['Jaký průměr má Země?', 12742, 'km', 100, 1e7, 'Průměr Země je přibližně 12 742 km.'],
  ['Kolik jazyků se asi mluví na světě?', 7000, 'jazyků', 50, 1e6, 'Odhady jsou kolem 7 000 jazyků; polovina z nich má méně než deset tisíc mluvčích.'],
  ['Jak vysoká je Eiffelova věž (s anténou)?', 330, 'm', 10, 10000, 'Eiffelova věž v Paříži měří zhruba 330 m.'],
  ['Jak vysoká je nejvyšší budova světa, Burdž Chalífa?', 828, 'm', 30, 20000, 'Burdž Chalífa v Dubaji měří 828 m.'],
  ['Kolik litrů krve má dospělý člověk?', 5, 'l', 0.1, 1000, 'Dospělý má asi 5 litrů krve.'],
  ['Jak velkou rychlost měl rekordní vlak na magnetickém polštáři?', 603, 'km/h', 20, 20000, 'Japonský maglev dosáhl v roce 2015 zkušebně 603 km/h.'],
  ['Jak hluboká je nejhlubší známá jeskyně, Veryovkina?', 2212, 'm', 50, 100000, 'Jeskyně Veryovkina v Abcházii má naměřenou hloubku 2 212 m.'],
  ['Kolik minut má rok (365 dní)?', 525600, 'minut', 1e3, 1e9, '365 × 24 × 60 = 525 600 minut. Slavná písnička to zná.'],
  ['Kolik obyvatel má Praha?', 1.3e6, 'lidí', 1e4, 1e9, 'Praha má asi 1,3 milionu obyvatel.']
];

export const fmt = x => {
  const abs = Math.abs(x);
  const s = abs >= 1e9 ? `${(x / 1e9).toPrecision(3).replace(/\.?0+$/, '')} mld.` : abs >= 1e6 ? `${(x / 1e6).toPrecision(3).replace(/\.?0+$/, '')} mil.` : abs >= 100 ? Math.round(x).toLocaleString('cs').replace(/ /g, ' ') : abs >= 10 ? (Number.isInteger(x) ? x.toFixed(0) : x.toFixed(1)) : Number.isInteger(x) ? String(x) : x.toPrecision(2).replace(/\.?0+$/, '');
  return s.replace('.', ',');
};

/** O kolik řádů je odhad vedle (0 = přesně, 1 = desetkrát). */
export const orders = (guess, truth) => Math.abs(Math.log10(guess / truth));
export function grade(o) {
  return o <= 0.1 ? ['Skvělé!', 3] : o <= 0.3 ? ['Velmi dobře (do dvojnásobku).', 2] : o <= 0.7 ? ['Slušné (do pětinásobku).', 1] : ['Mimo, ale právě na tom se učí cítit velikosti.', 0];
}

export default {
  mount(host, api) {
    const memo = api.store, saved = memo.load({ best: 0, rounds: 0 });
    const ROUND = 5;
    let deck, i, score, v = 0.5;
    const q = h('div', { class: 'panel' }), out = h('p', {}), meter = h('p', { class: 'stat' });
    const range = h('input', { type: 'range', min: 0, max: 1, step: 0.001, value: 0.5 }), val = h('strong', { style: { minWidth: '120px' } });
    const btn = h('button', { type: 'button' }, 'Odhadnout');

    const value = () => { const [, , , lo, hi] = deck[i]; return lo * (hi / lo) ** v; };
    function show() {
      const [text, , unit] = deck[i];
      q.replaceChildren(h('h3', {}, `${i + 1}/${ROUND}: ${text}`), h('p', { class: 'stat' }, `Posuvník je po řádech, odpověď je v jednotce ${unit}.`));
      v = 0.5; range.value = 0.5; out.textContent = ''; btn.textContent = 'Odhadnout'; btn.onclick = guess;
      upd();
    }
    function upd() { val.textContent = `${fmt(value())} ${deck[i][2]}`; }
    range.oninput = e => { v = +e.target.value; upd(); };

    function guess() {
      const [, truth, unit, , , why] = deck[i], o = orders(value(), truth), [word, pts] = grade(o);
      score += pts;
      out.replaceChildren(h('strong', {}, `Skutečnost: ${fmt(truth)} ${unit}. `), `Váš odhad byl ${o < 0.05 ? 'téměř přesný' : `vedle o ${(10 ** o).toFixed(1).replace('.', ',')}×`}. ${word} `, why);
      btn.textContent = i + 1 < ROUND ? 'Další' : 'Konec kola';
      btn.onclick = () => { if (++i < ROUND) show(); else finish(); };
    }
    function finish() {
      saved.rounds++; saved.best = Math.max(saved.best, score); memo.save(saved);
      q.replaceChildren(h('h3', {}, `Kolo hotovo: ${score} z ${ROUND * 3} bodů`), h('p', {}, `Nejlepší výsledek: ${saved.best}. Odehraných kol: ${saved.rounds}.`));
      out.textContent = ''; btn.textContent = 'Nové kolo'; btn.onclick = start;
    }
    function start() { deck = shuffle(QUESTIONS, random(Date.now() >>> 0)).slice(0, ROUND); i = 0; score = 0; show(); }

    host.append(q, h('div', { class: 'row' }, range, val), h('div', { class: 'row' }, btn), out, meter,
      h('p', { class: 'stat' }, 'Čísla jsou zaokrouhlená podle běžně uváděných hodnot.'));
    start();
  }
};
