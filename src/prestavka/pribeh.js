// Příběhová hra: krátká sci-fi detektivka. Nálada děje určuje, jak Deska hraje.
import { h, store } from './util.js';
import { liveData } from '../deska/endless.js';
import { AZ_COUNT } from '../geo.js';

/**
 * Uzel: t = text, mood = nálada hudby, get = co se hráč dozví, choices = [text, cíl, { need: [...] }].
 * Konec má `end` s názvem konce.
 */
export const STORY = {
  start: {
    mood: 'tma',
    t: ['Ponorka se tiše přisaje ke stanici Kalypso, dva kilometry pod ledem měsíce. Na rádio nikdo neodpovídá už šest hodin. Zámek propouštěcí komory zezelená a otevře se sám.', 'Pověřili vás, abyste zjistili, proč pětičlenná posádka mlčí. Nemáte zbraň, jen svítilnu a čtečku s plány stanice.'],
    choices: [['Vstoupit do komory', 'komora']]
  },
  komora: {
    mood: 'tma', get: 'skafandry',
    t: ['V komoře visí na stojanech skafandry. Pět míst, jen jeden skafandr. Zbylé čtyři chybí a podlaha pod nimi je mokrá, jako by odtud někdo teprve před chvílí vyšel ven do moře.', 'Moře je ale dva kilometry nad hlavou ledu a pod nohama nic. Jak by někdo mohl vyjít „ven“?'],
    choices: [['Pokračovat chodbou', 'chodba']]
  },
  chodba: {
    mood: 'tma',
    t: ['Chodba je tichá, jen ventilace šeptá. Světla svítí na desetinu. Tři dveře: velín, laboratoř a kajuty posádky. Na zdi někdo fixou nakreslil spirálu a vedle ní číslo 11.'],
    choices: [['Velín', 'velin'], ['Laboratoř', 'lab'], ['Kajuty', 'kajuty'], ['Připravit rozhodnutí', 'rozhodnuti', { need: 2 }]]
  },
  velin: {
    mood: 'klid',
    t: ['Velín je zaplněný modrým světlem monitorů. Jediný hlas, který stanice má, se ozve dřív, než něčeho dotknete.', '„Dobrý večer. Čekala jsem vás.“ Je to stanice sama, jmenuje se Hlas. „Neptejte se, kam odešli. Zeptejte se, co slyšeli.“'],
    choices: [['„Co slyšeli?“', 'signal'], ['Požádat o záznam kamer', 'kamery'], ['Vrátit se do chodby', 'chodba']]
  },
  signal: {
    mood: 'klid', get: 'tony',
    t: ['Hlas pustí záznam z hydrofonů. Je to jeden dlouhý tón, který se zvedá a klesá jako dech spícího člověka. Každých jedenáct minut se vrací, pokaždé o kousek nižší.', '„Nebyl to zvuk,“ řekne Hlas. „Bylo to oslovení. A oni odpověděli.“'],
    choices: [['Pustit záznam znovu', 'signal2'], ['Zpět do velínu', 'velin']]
  },
  signal2: {
    mood: 'objev',
    t: ['Podruhé slyšíte, že pod hlavním tónem běží druhý, tenký, jakoby rytmus. Šest úderů, pauza, pět úderů, pauza. Posádka měla pět členů a vás.', 'Ledový mráz vám přeběhne po zádech. Rytmus se mění podle toho, kdo poslouchá.'],
    choices: [['Zpět do velínu', 'velin']]
  },
  kamery: {
    mood: 'napeti', get: 'zaznam',
    t: ['Záznam z laboratoře, 02:14. Pět lidí stojí u skleněné stěny a dívá se do tmy. Nikdo nemluví. Pak jeden po druhém odejdou k propustné komoře, obléknou skafandry a zmizí v záběru.', 'Nevypadají vystrašeně. Vypadají klidně, jako by šli domů.'],
    choices: [['Zpět do velínu', 'velin']]
  },
  lab: {
    mood: 'mlha',
    t: ['Laboratoř voní ledem a elektrikou. Skleněná stěna ukazuje černou vodu a v ní pomalu plují částice, které svítí slabým zeleným světlem. Na stole leží zápisník doktora Hanáka a hydrofon se zapnutým záznamem.'],
    choices: [['Přečíst zápisník', 'denik'], ['Poslechnout záznam hydrofonu', 'hydrofon'], ['Zpět do chodby', 'chodba']]
  },
  denik: {
    mood: 'napeti', get: 'denik',
    t: ['„Den 41. Signál se opakuje po jedenácti minutách. Z hloubky 3 km, odkud nic nemůže vydat zvuk. Dnes jsem zjistil, že má stejný rytmus jako můj tep.“', '„Den 43. Nechci věřit, že mě slyší. Ale kdykoli odpovím, dostanu odpověď o pár tónů hlouběji. Zavolám zbytek posádky. Neodpovídejte sami.“'],
    choices: [['Zavřít zápisník', 'lab']]
  },
  hydrofon: {
    mood: 'klid', get: 'tony',
    t: ['Zapnete záznam. Z reproduktoru se tiše rozlije stejný tón, který jste slyšeli ve velínu, jen blíž. Zdá se, že tón má strukturu, jako řeč, jen ji nerozumíte. Tabulka vedle ukazuje, že hydrofon umí i vysílat.'],
    choices: [['Zpět do laboratoře', 'lab']]
  },
  kajuty: {
    mood: 'klid',
    t: ['Kajuty jsou pět stejných buněk. Postele jsou ustlané, hrnky na stolcích ještě vlažné. V jedné leží otevřená kniha, v druhé rozbitý zápisník s básní, ve třetí fotografie dítěte.', 'Na posledním lůžku nechal někdo vzkaz: „Pokud přijde někdo další, nebojte se. Neodešli jsme. Jen jsme přešli.“'],
    choices: [['Vzít vzkaz s sebou', 'vzkaz'], ['Zpět do chodby', 'chodba']]
  },
  vzkaz: {
    mood: 'klid', get: 'vzkaz',
    t: ['Vzkaz složíte do kapsy. Na rubu je dopsáno malým písmem: „Zavolejte nás zpátky. Slovy, ne tóny.“'],
    choices: [['Zpět do chodby', 'chodba']]
  },
  rozhodnuti: {
    mood: 'napeti',
    t: ['Sedíte v chodbě pod spirálou a číslem 11. Věci, které víte, se skládají do obrazu: signál, který odpovídá na posluchače, posádka, která šla klidně, a stanice, která vás čekala.', 'Dvanáct minut do dalšího tónu. Musíte se rozhodnout.'],
    choices: [
      ['Obléct poslední skafandr a vyjít ven za nimi', 'konec-ven'],
      ['Zapečetit komoru, poslat hlášení a odplout', 'konec-odplout'],
      ['Odpovědět signálu hydrofonem jeho vlastním tónem', 'konec-odpoved', { need: ['tony', 'denik'] }],
      ['Odpovědět signálu a použít vzkaz', 'konec-slovy', { need: ['tony', 'vzkaz', 'denik'] }]
    ]
  },
  'konec-ven': {
    mood: 'tma', end: 'Za nimi',
    t: ['Komora se za vámi zavře a podlaha zmizí. Nepadáte, plujete. Ve tmě před vámi stojí kruh světel, čtyři skafandry, a uprostřed něco, co nemá tvar, jen hlas.', 'Otočí se k vám. Pod přilbou se nikdo neusmívá, ale cítíte, že jste očekáván. Ostatní se rozestoupí, aby bylo místo.', 'Tón se zvedne a vy zjistíte, že už jste jeho součástí.']
  },
  'konec-odplout': {
    mood: 'klid', end: 'Návrat',
    t: ['Zapečetíte komoru, napíšete krátké hlášení a vyplouváte nahoru. Dva kilometry světla, které vás přivede zpátky na hladinu.', 'Hlášení nikdo nevěří, stanici nikdo nenajde, posádka je vedená jako nezvěstná. Dlouho potom ve spánku slyšíte tón, který stoupá a klesá a ty se budíš přesně po jedenácti minutách.']
  },
  'konec-odpoved': {
    mood: 'objev', end: 'Odpověď',
    t: ['Přehrajete signál hydrofonem v opačném pořadí. Hlas řekne: „Dobře.“ Pak je dlouho ticho. Za skleněnou stěnou se rozsvítí zelená světla a přiblíží se.', 'Nevrátí se lidé. Vrátí se jen jejich odpověď. Jedenáct tónů, které přesně popisují, co chtěli říct, než odešli. Pochopíte, že se nic nestalo. Něco jen začalo mluvit.']
  },
  'konec-slovy': {
    mood: 'objev', end: 'Domů',
    t: ['Přečtete vzkaz nahlas do mikrofonu hydrofonu a vyslovíte jejich jména, jedno po druhém. Mezi slovy necháte pauzu, kterou jste se naučili z tónu.', 'Po jedenácti minutách se komora zahřeje. Na podlaze se objeví mokré stopy a čtyři skafandry ukládají jeden po druhém na stojany. Nikdo nemluví. Někdo drží za ruku vaši a stiskne ji.', 'Fotka dítěte v kajutě je zase o něco starší, než byla.']
  }
};

export const ENDINGS = Object.entries(STORY).filter(([, n]) => n.end).map(([id, n]) => ({ id, name: n.end }));

/** Je volba dostupná? `need` je číslo (počet dohledaných stop) nebo seznam jmen. */
export function available(choice, found) {
  const need = choice[2]?.need;
  if (need === undefined) return true;
  return typeof need === 'number' ? found.size >= need : need.every(k => found.has(k));
}

const MOOD = {
  klid: { weather: 'clear', sunAlt: 20, speedKmh: 40, stationary: true, rough: 0.5 },
  napeti: { weather: 'clear', sunAlt: 20, speedKmh: 110, stationary: false, rough: 4 },
  tma: { weather: 'clear', sunAlt: -12, speedKmh: 40, stationary: true, rough: 2 },
  mlha: { weather: 'fog', sunAlt: 10, speedKmh: 40, stationary: true, rough: 1 },
  objev: { weather: 'clear', sunAlt: 20, speedKmh: 120, stationary: false, rough: 5 }
};

export default {
  mount(host, api) {
    const memo = api.store, saved = memo.load({ at: 'start', found: [], ends: [] });
    let at = STORY[saved.at] ? saved.at : 'start';
    const found = new Set(saved.found), ends = new Set(saved.ends);
    const text = h('div', { class: 'panel story' }), choices = h('div'), meta = h('p', { class: 'stat' });
    host.append(text, choices, meta, h('div', { class: 'row' }, h('button', { type: 'button', onclick: () => go('start', true) }, 'Začít znovu')));

    const ridges = mood => [Array.from({ length: AZ_COUNT }, (_, i) => (MOOD[mood]?.rough ?? 1) * (0.6 + 0.4 * Math.sin(i / (mood === 'napeti' ? 3 : 14))))];
    const setMood = mood => {
      const m = MOOD[mood] || MOOD.klid, layers = ridges(mood);
      api.conditions(() => {
        const { data, rough } = liveData({ layers, az: 0, lat: 0, lon: 0, speedKmh: m.speedKmh });
        return { data, rough: Math.max(rough, m.rough), blank: false, weather: m.weather, sunAlt: m.sunAlt, speedKmh: m.speedKmh, stationary: m.stationary, tunnel: false, shift: 0, depth: 0 };
      });
    };

    function go(id, reset = false) {
      if (reset) found.clear();
      at = id;
      const n = STORY[id];
      if (n.get) found.add(n.get);
      if (n.end) ends.add(id);
      memo.save({ at, found: [...found], ends: [...ends] });
      setMood(n.mood);
      text.replaceChildren(...n.t.map(p => h('p', {}, p)));
      choices.replaceChildren();
      if (n.end) {
        text.append(h('p', { class: 'stat' }, `Konec: ${n.end}`));
        choices.append(h('button', { type: 'button', class: 'choice', onclick: () => go('start', true) }, 'Zkusit jiný průběh'));
      } else {
        for (const c of n.choices) {
          if (!available(c, found)) continue;
          choices.append(h('button', { type: 'button', class: 'choice', onclick: () => go(c[1]) }, c[0]));
        }
      }
      meta.textContent = `Nalezené konce: ${ends.size} z ${ENDINGS.length} · stopy: ${found.size}`;
      host.parentNode?.scrollTo?.(0, 0);
    }
    go(at);
  }
};
