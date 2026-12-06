// Slovní loviště: v tabulce písmen se skrývá šest slov jednoho tématu. Tažením prstu po přímce je označíte.
import { h, random, shuffle, dayNumber } from './util.js';

export const SIZE = 9;
export const THEMES = [
  ['Zvířata', 'LIŠKA MEDVĚD JELEN VEVERKA JEZEVEC SOVA KUNA ZAJÍC'], ['Jídlo', 'POLÉVKA SVÍČKOVÁ KNEDLÍK GULÁŠ PALAČINKA ŘÍZEK KOLÁČ BRAMBORY'],
  ['Vesmír', 'PLANETA KOMETA GALAXIE MĚSÍC HVĚZDA RAKETA SLUNCE ORBITA'], ['Cestování', 'KUFR JÍZDENKA NÁDRAŽÍ PERON VAGON SPOJ ZASTÁVKA KUPÉ'],
  ['Hory', 'VRCHOL SEDLO HŘEBEN ÚDOLÍ POTOK SVAH PRAMEN SKÁLA'], ['Hudba', 'MELODIE RYTMUS TÓNINA AKORD ŠTĚDRÝ SBOR KYTARA HOUSLE'.replace('ŠTĚDRÝ ', '')],
  ['Počasí', 'BOUŘKA MLHA DÉŠŤ SNÍH VÍTR MRAZ HROM OBLAK'], ['Les', 'HOUBA MECH BUKY SMRK PAPRSEK PAŘEZ STEZKA LISTÍ'],
  ['Věda', 'ATOM ENERGIE POKUS TEORIE GRAVITACE MOLEKULA GEN SVĚTLO'], ['Město', 'ULICE NÁMĚSTÍ MOST TRAMVAJ KAVÁRNA PARK VĚŽ TRH'],
  ['Moře', 'VLNA PŘÍLIV KORÁL PLÁŽ MUŠLE LOĎ MAJÁK RYBA'], ['Domov', 'OKNO DVEŘE KŘESLO LAMPA KOBEREC ZRCADLO POLICE STŮL'],
  ['Barvy', 'ČERVENÁ MODRÁ ŽLUTÁ ZELENÁ FIALOVÁ ČERNÁ BÍLÁ ŠEDÁ'], ['Řeky', 'VLTAVA LABE MORAVA ODRA SÁZAVA BEROUNKA OHŘE JIZERA'],
  ['Hry', 'ŠACHY KARTY KOSTKA DOMINO PEXESO HÁDANKA KVÍZ LOTO'], ['Řemesla', 'TRUHLÁŘ KOVÁŘ PEKAŘ ZEDNÍK HRNČÍŘ MLYNÁŘ ŠEVCE TKALEC'],
  ['Roční doba', 'JARO LÉTO PODZIM ZIMA TÁNÍ ŽNĚ SNĚHULÁK KVĚT'], ['Pohádky', 'DRAK KRÁLOVNA ČARODĚJ VÍLA POKLAD HRAD ZÁMEK ROZTOMILÝ'.replace(' ROZTOMILÝ', '')],
  ['Tělo', 'SRDCE DLAŇ LOKET PLÍCE ŽEBRO RAMENO LÝTKO ZÁPĚSTÍ'], ['Čas', 'MINUTA HODINA TÝDEN STOLETÍ VTEŘINA SVITÁNÍ POLEDNE SOUMRAK']
].map(([name, words]) => ({ name, words: words.split(' ') }));

const DIRS = [[1, 0], [0, 1], [1, 1], [-1, 1], [-1, 0], [0, -1], [-1, -1], [1, -1]];
const FILL = 'AEIOUKLMNPRSTVZBCDHJÁÍÉŘŠČ';

/** Pokusí se rozmístit slova; vrací mřížku a polohy slov. */
export function build(seed, theme = THEMES[seed % THEMES.length]) {
  const rnd = random((seed * 2654435761 + 1013904223) >>> 0);
  for (let attempt = 0; attempt < 60; attempt++) {
    const g = Array.from({ length: SIZE }, () => Array(SIZE).fill('')), placed = [];
    const words = shuffle(theme.words.filter(w => w.length <= SIZE), rnd).slice(0, 6).sort((a, b) => b.length - a.length);
    let ok = true;
    for (const w of words) {
      let done = false;
      for (let k = 0; k < 120 && !done; k++) {
        const [dx, dy] = DIRS[Math.floor(rnd() * DIRS.length)], x = Math.floor(rnd() * SIZE), y = Math.floor(rnd() * SIZE);
        const ex = x + dx * (w.length - 1), ey = y + dy * (w.length - 1);
        if (ex < 0 || ey < 0 || ex >= SIZE || ey >= SIZE) continue;
        if ([...w].some((c, i) => { const v = g[y + dy * i][x + dx * i]; return v && v !== c; })) continue;
        [...w].forEach((c, i) => { g[y + dy * i][x + dx * i] = c; });
        placed.push({ word: w, x, y, dx, dy }); done = true;
      }
      if (!done) { ok = false; break; }
    }
    if (!ok) continue;
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (!g[y][x]) g[y][x] = FILL[Math.floor(rnd() * FILL.length)];
    return { grid: g, placed, theme: theme.name };
  }
  throw new Error('loviště se nepodařilo sestavit');
}

/** Slovo ležící na přímce od (x0,y0) do (x1,y1), pokud je to jedno z umístěných. */
export function lineWord(puz, x0, y0, x1, y1) {
  const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0);
  const len = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) + 1;
  if ((x1 - x0 && y1 - y0 && Math.abs(x1 - x0) !== Math.abs(y1 - y0))) return null;
  const text = Array.from({ length: len }, (_, i) => puz.grid[y0 + dy * i][x0 + dx * i]).join('');
  const rev = [...text].reverse().join('');
  return puz.placed.find(p => p.word === text || p.word === rev) || null;
}

export default {
  mount(host, api) {
    const memo = api.store, saved = memo.load({ daily: {} });
    const today = dayNumber();
    let seed = today, puz, found, from = null, to = null, daily = true;
    const info = h('p', { class: 'stat' }), listEl = h('p', {});
    const cvs = h('canvas', { style: { width: '100%', maxWidth: '360px', aspectRatio: '1', touchAction: 'none', display: 'block', margin: '0 auto', borderRadius: '12px', background: '#10161c' } });
    const S = 360, C = S / SIZE; cvs.width = S; cvs.height = S; const ctx = cvs.getContext('2d');

    function start(s, isDaily) {
      seed = s; daily = isDaily; puz = build(seed); found = new Set(); from = to = null;
      if (isDaily && saved.daily[today]) saved.daily[today].forEach(w => found.add(w));
      draw();
    }
    function draw() {
      ctx.fillStyle = '#10161c'; ctx.fillRect(0, 0, S, S);
      ctx.lineCap = 'round'; ctx.lineWidth = C * 0.7;
      for (const p of puz.placed) if (found.has(p.word)) {
        ctx.strokeStyle = 'rgba(127,208,232,.35)'; ctx.beginPath();
        ctx.moveTo((p.x + .5) * C, (p.y + .5) * C); ctx.lineTo((p.x + p.dx * (p.word.length - 1) + .5) * C, (p.y + p.dy * (p.word.length - 1) + .5) * C); ctx.stroke();
      }
      if (from && to) { ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.beginPath(); ctx.moveTo((from.x + .5) * C, (from.y + .5) * C); ctx.lineTo((to.x + .5) * C, (to.y + .5) * C); ctx.stroke(); }
      ctx.fillStyle = '#e8eef2'; ctx.font = `600 ${C * 0.5}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      puz.grid.forEach((row, y) => row.forEach((c, x) => ctx.fillText(c, (x + .5) * C, (y + .5) * C + 1)));
      const total = puz.placed.length;
      info.textContent = `${daily ? 'Denní loviště' : 'Náhodné loviště'} · téma: ${puz.theme} · nalezeno ${found.size}/${total}`;
      listEl.textContent = puz.placed.map(p => (found.has(p.word) ? p.word : '·'.repeat(p.word.length))).join('   ');
      if (found.size === total) info.textContent += ' · hotovo!';
    }
    const cell = e => { const r = cvs.getBoundingClientRect(); return { x: Math.max(0, Math.min(SIZE - 1, Math.floor((e.clientX - r.left) / r.width * SIZE))), y: Math.max(0, Math.min(SIZE - 1, Math.floor((e.clientY - r.top) / r.height * SIZE))) }; };
    cvs.onpointerdown = e => { api.zvuk.ensure(); cvs.setPointerCapture(e.pointerId); from = to = cell(e); draw(); };
    cvs.onpointermove = e => { if (!from) return; to = cell(e); draw(); };
    cvs.onpointerup = () => {
      if (!from) return;
      const hit = lineWord(puz, from.x, from.y, to.x, to.y);
      if (hit && !found.has(hit.word)) {
        found.add(hit.word);
        [0, 2, 4].forEach((d, k) => api.zvuk.note(60 + d * 2 + found.size, { inst: 'glass', vel: 0.4, dur: 2, delay: k * 0.07 }));
        if (daily) { saved.daily[today] = [...found]; memo.save(saved); }
      }
      from = to = null; draw();
    };
    host.append(info, cvs, listEl, h('div', { class: 'row' },
      h('button', { type: 'button', onclick: () => start(Math.floor(Math.random() * 1e6), false) }, 'Náhodné loviště'),
      h('button', { type: 'button', onclick: () => start(today, true) }, 'Dnešní')),
      h('p', { class: 'stat' }, 'Slova leží na přímkách všemi osmi směry, i pozpátku. Veďte prstem od prvního písmene k poslednímu.'));
    start(today, true);
  }
};
