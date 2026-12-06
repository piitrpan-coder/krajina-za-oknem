// Spojení: šestnáct slov, čtyři skryté skupiny. Denní hádanka se počítá z data, takže je stejná pro každého, bez serveru.
import { h, random, shuffle, dayNumber, pick } from './util.js';

export const GROUPS = [
  ['Barvy duhy', 'červená oranžová žlutá zelená modrá fialová'], ['České řeky', 'Vltava Labe Morava Odra Sázava Berounka'], ['Planety', 'Merkur Venuše Mars Jupiter Saturn Neptun'],
  ['Šachové figury', 'král dáma věž jezdec střelec pěšec'], ['Hudební nástroje', 'housle flétna klarinet trumpeta harfa buben'], ['Části těla', 'loket koleno zápěstí kotník rameno lýtko'],
  ['Ovoce', 'jablko hruška švestka třešeň meruňka broskev'], ['Koření', 'pepř kmín majoránka tymián bazalka skořice'], ['Ptáci', 'vrabec sýkora čáp sova kos špaček'],
  ['Měsíce', 'leden březen červen srpen říjen prosinec'], ['Čím se píše a kreslí', 'pero tužka fix křída propiska štětec'], ['Nábytek', 'židle stůl skříň police pohovka křeslo'],
  ['Dopravní prostředky', 'tramvaj vlak autobus kolo loď letadlo'], ['Slova se dvěma významy', 'zámek list pila kohout stolice žába'], ['Zimní sporty', 'lyže snowboard bruslení sáňkování biatlon curling'],
  ['Počasí', 'mlha déšť bouře sníh vítr kroupy'], ['Kovy', 'zlato stříbro měď železo cín olovo'], ['Stromy', 'dub buk smrk bříza jedle lípa'],
  ['České hory', 'Sněžka Praděd Říp Radhošť Milešovka Ještěd'], ['Pohádkové postavy', 'Honza Popelka Karkulka Kocour Rumcajs Křemílek'], ['Karetní pojmy', 'eso kluk svršek král trumf žolík'],
  ['Pohyb', 'běžet skákat plavat lézt plazit kráčet'], ['Ve škole', 'tabule lavice sešit zvonění vysvědčení učebnice'], ['Česká města', 'Brno Plzeň Olomouc Ostrava Liberec Pardubice'],
  ['Na železnici', 'kolej výhybka peron semafor vagon lokomotiva'], ['V kuchyni', 'hrnec pánev naběračka struhadlo vařečka cedník'], ['Vodní plochy', 'oceán jezero rybník potok přehrada moře'],
  ['Nápoje', 'káva čaj mléko limonáda pivo víno'], ['Pečivo', 'rohlík houska chleba bageta koláč kobliha'], ['Lidské vlastnosti', 'odvážný moudrý spravedlivý trpělivý skromný upřímný'],
  ['Savci', 'slon lev medvěd vlk jelen liška'], ['Ryby', 'kapr štika pstruh candát sumec okoun'], ['V přírodních vědách', 'atom molekula gen buňka elektron kvark'],
  ['V divadle', 'opona kulisa jeviště herec režisér aplaus'], ['Ve fotbale', 'gól penalta ofsajd roh aut faul'], ['Ve sci-fi', 'robot raketa galaxie portál android kosmonaut'],
  ['Ve vesmíru', 'kometa mlhovina souhvězdí supernova zatmění asteroid'], ['V hudbě', 'tempo akord stupnice refrén melodie rytmus'], ['V zeměpise', 'poledník rovník azimut souřadnice měřítko vrstevnice'],
  ['U počítače', 'myš klávesnice procesor paměť obrazovka tiskárna'], ['Plody stromů', 'žalud šiška kaštan ořech bukvice jeřabina'], ['Látky', 'bavlna len hedvábí vlna samet plátno'],
  ['Květiny', 'sedmikráska pampeliška kopretina růže tulipán narcis'], ['Zvuky', 'šustění bublání praskání kapání zvonění hučení'], ['Na hradě', 'brána příkop věž hradba nádvoří bašta'],
  ['Svátky', 'Vánoce Velikonoce Silvestr Masopust Dušičky Mikuláš']
].map(([name, words]) => ({ name, words: words.split(' ') }));

const COLORS = ['#e8b04a', '#6fb6ff', '#8bdc8b', '#d792ff'];

/** Z čísla hádanky vybere čtyři skupiny bez společných slov a z každé čtyři slova. */
export function puzzle(seed) {
  const rnd = random((seed * 2246822519 + 3266489917) >>> 0);
  const order = shuffle(GROUPS, rnd), chosen = [];
  for (const g of order) {
    if (chosen.length === 4) break;
    if (chosen.some(c => c.words.some(w => g.words.includes(w)))) continue;
    chosen.push({ name: g.name, words: shuffle(g.words, rnd).slice(0, 4) });
  }
  return { groups: chosen, tiles: shuffle(chosen.flatMap(g => g.words), rnd) };
}

export default {
  mount(host, api) {
    const memo = api.store, saved = memo.load({ results: {}, streak: 0 });
    const today = dayNumber();
    let seed = today, daily = true, p, picked = new Set(), solved, mistakes, history, over;
    const board = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' } }), done = h('div'), info = h('p', { class: 'stat' }), verdict = h('p', {});

    function start(s, isDaily) {
      seed = s; daily = isDaily; p = puzzle(seed); picked = new Set(); solved = []; mistakes = 0; history = []; over = false; verdict.textContent = '';
      const prior = isDaily && saved.results[today];
      if (prior) { over = true; verdict.textContent = `Dnešní hádanku už máte: ${prior.won ? 'vyřešeno' : 'nevyřešeno'}. ${prior.share}`; solved = p.groups.map(g => g); }
      draw();
    }
    function draw() {
      done.replaceChildren(...solved.map((g, i) => h('div', { class: 'panel', style: { borderColor: COLORS[p.groups.findIndex(x => x.name === g.name)], marginBottom: '8px' } }, h('strong', {}, g.name), h('p', { class: 'stat' }, g.words.join(', ')))));
      const remaining = p.tiles.filter(w => !solved.some(g => g.words.includes(w)));
      board.replaceChildren(...remaining.map(w => h('button', { type: 'button', class: picked.has(w) ? 'on' : '', style: { height: '56px', fontSize: '13px', textTransform: 'uppercase', padding: '0 4px' }, onclick: () => { if (over) return; picked.has(w) ? picked.delete(w) : picked.size < 4 && picked.add(w); draw(); } }, w)));
      info.textContent = `${daily ? 'Denní hádanka' : 'Náhodná hádanka'} · chyby ${mistakes}/4`;
    }
    function submit() {
      if (over || picked.size !== 4) { verdict.textContent = 'Vyberte přesně čtyři slova.'; return; }
      const hit = p.groups.find(g => !solved.includes(g) && [...picked].every(w => g.words.includes(w)));
      if (hit) {
        solved.push(hit); history.push(p.groups.indexOf(hit)); picked = new Set(); verdict.textContent = `Správně: ${hit.name}.`;
        if (solved.length === 4) finish(true);
      } else {
        const near = p.groups.some(g => !solved.includes(g) && [...picked].filter(w => g.words.includes(w)).length === 3);
        mistakes++; history.push(-1);
        verdict.textContent = near ? 'Skoro! Tři slova patří k sobě.' : 'To není skupina.';
        if (mistakes >= 4) { solved = p.groups; finish(false); }
      }
      draw();
    }
    function finish(won) {
      over = true;
      const share = history.map(i => (i < 0 ? '⬛' : ['🟨', '🟦', '🟩', '🟪'][i])).join('');
      verdict.textContent = (won ? 'Hotovo! ' : 'Konec. ') + share;
      if (daily) { saved.results[today] = { won, share }; saved.streak = won ? saved.streak + 1 : 0; memo.save(saved); }
    }

    host.append(info, done, board, verdict, h('div', { class: 'row' },
      h('button', { type: 'button', onclick: submit }, 'Odeslat'),
      h('button', { type: 'button', onclick: () => { picked = new Set(); p.tiles = shuffle(p.tiles, random(Date.now() >>> 0)); draw(); } }, 'Zamíchat'),
      h('button', { type: 'button', onclick: () => start(Math.floor(Math.random() * 1e6), false) }, 'Náhodná hádanka'),
      h('button', { type: 'button', onclick: () => start(today, true) }, 'Dnešní')),
      h('p', { class: 'stat' }, 'Najděte čtyři skupiny po čtyřech slovech. Čtyři chyby a končíte. Dnešní hádanka je stejná pro každého, kdo ji otevře dnes.'));
    start(today, true);
  }
};
