// Blokovka, která komponuje: skládání dílů na desku 8×8; každé položení a každá smazaná řada zní.
import { h, random } from './util.js';
import { degreeNote } from './zvuk.js';

export const N = 8;
export const SHAPES = [
  [[0, 0]], [[0, 0], [1, 0]], [[0, 0], [0, 1]], [[0, 0], [1, 0], [2, 0]], [[0, 0], [0, 1], [0, 2]],
  [[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [2, 0], [3, 0]], [[0, 0], [0, 1], [0, 2], [0, 3]],
  [[0, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [0, 1]], [[1, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [1, 1]],
  [[0, 0], [1, 0], [2, 0], [0, 1]], [[0, 0], [1, 0], [2, 0], [2, 1]], [[0, 0], [0, 1], [1, 1], [2, 1]],
  [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]]
];

export const emptyBoard = () => Array.from({ length: N }, () => Array(N).fill(0));
export const fits = (b, s, x, y) => s.every(([dx, dy]) => { const px = x + dx, py = y + dy; return px >= 0 && py >= 0 && px < N && py < N && !b[py][px]; });
export const canPlaceAnywhere = (b, s) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (fits(b, s, x, y)) return true; return false; };

/** Položí díl a smaže plné řady a sloupce; vrací kolik jich bylo. */
export function place(b, s, x, y) {
  for (const [dx, dy] of s) b[y + dy][x + dx] = 1;
  const rows = [], cols = [];
  for (let i = 0; i < N; i++) {
    if (b[i].every(Boolean)) rows.push(i);
    if (b.every(r => r[i])) cols.push(i);
  }
  for (const r of rows) b[r].fill(0);
  for (const c of cols) for (let y = 0; y < N; y++) b[y][c] = 0;
  return { rows: rows.length, cols: cols.length };
}

export default {
  mount(host, api) {
    const memo = api.store, saved = memo.load({ best: 0 });
    const rnd = random((Date.now() & 0xffffff) + 1);
    let board, hand, score, over, sel = null, ghost = null;
    const scoreEl = h('p', { class: 'stat' });
    const cvs = h('canvas', { style: { width: '100%', maxWidth: '360px', aspectRatio: '1', touchAction: 'none', display: 'block', margin: '0 auto', borderRadius: '12px', background: '#10161c' } });
    const trayEl = h('div', { class: 'row', style: { justifyContent: 'center', minHeight: '90px' } });
    const ctx = cvs.getContext('2d');
    const SIZE = 360; cvs.width = SIZE; cvs.height = SIZE; const C = SIZE / N;

    const deal = () => { hand = [0, 1, 2].map(() => SHAPES[Math.floor(rnd() * SHAPES.length)]); };
    function reset() { board = emptyBoard(); score = 0; over = false; sel = null; deal(); draw(); tray(); }
    function draw() {
      ctx.fillStyle = '#10161c'; ctx.fillRect(0, 0, SIZE, SIZE);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        ctx.fillStyle = board[y][x] ? `hsl(${190 + x * 12}, 55%, 58%)` : '#1a232c';
        ctx.fillRect(x * C + 2, y * C + 2, C - 4, C - 4);
      }
      if (ghost && sel != null) {
        const s = hand[sel], ok = fits(board, s, ghost.x, ghost.y);
        ctx.fillStyle = ok ? 'rgba(255,255,255,.35)' : 'rgba(255,90,90,.3)';
        for (const [dx, dy] of s) { const px = ghost.x + dx, py = ghost.y + dy; if (px >= 0 && py >= 0 && px < N && py < N) ctx.fillRect(px * C + 2, py * C + 2, C - 4, C - 4); }
      }
      scoreEl.textContent = `Skóre ${score} · nejlepší ${saved.best}${over ? ' · konec hry' : ''}`;
    }
    function tray() {
      trayEl.replaceChildren(...hand.map((s, i) => {
        if (!s) return h('div', { style: { width: '80px' } });
        const w = Math.max(...s.map(p => p[0])) + 1, hh = Math.max(...s.map(p => p[1])) + 1, k = 24;
        const c = h('canvas', { width: w * k, height: hh * k, style: { width: w * k + 'px', height: hh * k + 'px', flex: 'none', border: sel === i ? '2px solid #fff' : '2px solid transparent', borderRadius: '8px', padding: '6px', cursor: 'pointer' } });
        const g = c.getContext('2d'); g.fillStyle = '#7fd0e8'; for (const [dx, dy] of s) g.fillRect(dx * k + 1, dy * k + 1, k - 2, k - 2);
        c.onclick = () => { api.zvuk.ensure(); sel = sel === i ? null : i; ghost = null; tray(); draw(); };
        return c;
      }));
    }
    const cell = e => { const r = cvs.getBoundingClientRect(); return { x: Math.floor((e.clientX - r.left) / r.width * N), y: Math.floor((e.clientY - r.top) / r.height * N) }; };
    cvs.onpointermove = e => { if (sel == null || over) return; ghost = cell(e); draw(); };
    cvs.onpointerdown = e => {
      if (over) return;
      api.zvuk.ensure();
      if (sel == null) { const i = hand.findIndex(Boolean); if (i < 0) return; sel = i; tray(); }
      const s = hand[sel], c = cell(e);
      // díl se chytá za střed, ať prst nezakrývá, kam padne
      const mx = Math.floor(Math.max(...s.map(p => p[0])) / 2), my = Math.floor(Math.max(...s.map(p => p[1])) / 2);
      const x = c.x - mx, y = c.y - my;
      if (!fits(board, s, x, y)) { api.zvuk.note(48, { inst: 'sub', vel: 0.25, dur: 0.4 }); return; }
      const res = place(board, s, x, y);
      s.forEach(([dx, dy], k) => api.zvuk.note(degreeNote(60, 'pentatonika', x + dx + (7 - y - dy)), { inst: 'glass', vel: 0.35, dur: 2, pan: (x + dx) / 7 * 1.4 - 0.7, delay: k * 0.03 }));
      const lines = res.rows + res.cols;
      score += s.length + lines * 10 * lines;
      if (lines) [0, 2, 4, 7].forEach((d, k) => api.zvuk.note(degreeNote(48, 'pentatonika', d + lines), { inst: 'choir', vel: 0.4, dur: 4, delay: 0.12 + k * 0.06 }));
      hand[sel] = null; sel = null; ghost = null;
      if (hand.every(v => !v)) deal();
      if (hand.filter(Boolean).every(sh => !canPlaceAnywhere(board, sh))) { over = true; if (score > saved.best) { saved.best = score; memo.save(saved); } }
      draw(); tray();
    };
    host.append(scoreEl, cvs, trayEl, h('div', { class: 'row' }, h('button', { type: 'button', onclick: reset }, 'Nová hra')),
      h('p', { class: 'stat' }, 'Vyberte díl a klepněte na desku. Plná řada nebo sloupec zmizí. Každý díl zahraje tóny podle místa, kam padne.'));
    reset();
  }
};
