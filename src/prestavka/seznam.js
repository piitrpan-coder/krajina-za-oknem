// Přehled aktivit. Každá se načte, až když si ji někdo otevře, aby start aplikace zůstal rychlý.
export const AKTIVITY = [
  { id: 'svety', name: 'Jiné světy', blurb: 'Nekonečný atlas vymyšlených planet i s jejich hudbou.', group: 'Prozkoumat', load: () => import('./svety.js') },
  { id: 'pribeh', name: 'Příběhová hra', blurb: 'Krátká sci-fi detektivka, ve které rozhodujete vy.', group: 'Prozkoumat', load: () => import('./pribeh.js') },
  { id: 'muzeum', name: 'Muzeum neexistujícího', blurb: 'Sbírka předmětů a tvorů, které nikdy nebyly.', group: 'Prozkoumat', load: () => import('./muzeum.js') },
  { id: 'dnes', name: 'Dnes ve světě', blurb: 'Dnes před lety a náhodný článek z Wikipedie. Online, se zásobou.', group: 'Prozkoumat', online: true, load: () => import('./dnes.js') },
  { id: 'laborator', name: 'Laboratoř', blurb: 'Dotykový hudební nástroj, který hraje s Deskou.', group: 'Hrát si', load: () => import('./laborator.js') },
  { id: 'modular', name: 'Modulár', blurb: 'Zapojte kabely a napodobte cílový zvuk.', group: 'Hrát si', load: () => import('./modular.js') },
  { id: 'evoluce', name: 'Evoluce v kapce', blurb: 'Tvorové, tlak prostředí a generace.', group: 'Hrát si', load: () => import('./evoluce.js') },
  { id: 'kolonie', name: 'Kolonie', blurb: 'Pomalu rostoucí osada na cizí planetě.', group: 'Hrát si', load: () => import('./kolonie.js') },
  { id: 'pripady', name: 'Případy', blurb: 'Nekonečné logické detektivky.', group: 'Přemýšlet', load: () => import('./pripady.js') },
  { id: 'fermi', name: 'Fermiho odhady', blurb: 'Odhadněte řádově a zjistěte, jak to je.', group: 'Přemýšlet', load: () => import('./fermi.js') },
  { id: 'spojeni', name: 'Spojení', blurb: 'Denní hádanka: čtyři skupiny po čtyřech slovech.', group: 'Přemýšlet', load: () => import('./spojeni.js') },
  { id: 'loviste', name: 'Slovní loviště', blurb: 'Najděte slova skrytá v mřížce písmen.', group: 'Přemýšlet', load: () => import('./loviste.js') },
  { id: 'blokovka', name: 'Blokovka, která komponuje', blurb: 'Skládejte bloky a poslouchejte, jak vzniká hudba.', group: 'Rychle', load: () => import('./blokovka.js') },
  { id: 'rytmus', name: 'Rytmus z Desky', blurb: 'Klepejte do tónů hudby, která právě hraje.', group: 'Rychle', load: () => import('./rytmus.js') },
  { id: 'kolo', name: 'Rychlé kolo', blurb: '90 sekund postřehu.', group: 'Rychle', load: () => import('./kolo.js') }
];
