// Rytmus z Desky: tóny hudby, která právě hraje, padají k čáře a vy do nich klepete. Hudba je pokaždé jiná.
import { h } from './util.js';

const LEAD = 2.4;          // s, jak dlouho tón padá
const HIT = 0.16;          // s, tolerance zásahu
const MELODIC = new Set(['glass', 'seq', 'lead', 'strike', 'choir', 'signal', 'grain']);
const LANES = 4;

/** Z odehraných a plánovaných tónů vybere ty, které se dají hrát: řidší, aby je prsty zvládly. */
export function chooseNotes(played, now, taken = new Map(), lastByLane = []) {
  const out = [];
  for (const p of played) {
    if (!MELODIC.has(p.inst) || p.at < now - 0.4 || p.at > now + LEAD + 0.3) continue;
    const key = `${p.at.toFixed(3)}|${p.midi}`;
    if (taken.has(key)) continue;
    const lane = Math.max(0, Math.min(LANES - 1, Math.floor(((p.midi - 40) / 44) * LANES)));
    if (p.at - (lastByLane[lane] ?? -9) < 0.45) continue;   // v jednom pruhu aspoň ~0,45 s
    if (out.some(o => Math.abs(o.at - p.at) < 0.2)) continue; // dva tóny skoro naráz nejdou zahrát
    lastByLane[lane] = p.at;
    const note = { key, at: p.at, lane, state: 'wait', vel: p.vel };
    taken.set(key, note); out.push(note);
  }
  return out;
}

export default {
  mount(host, api) {
    const memo = api.store, saved = memo.load({ best: 0 });
    const d = api.deska;
    if (!d.playing) { d.start(); }
    let notes = [], taken = new Map(), lastByLane = [], score = 0, combo = 0, best = saved.best, raf = 0, flash = [0, 0, 0, 0], msg = '', msgUntil = 0;
    const canvas = h('canvas', { width: 360, height: 460 }), stat = h('p', { class: 'stat' });
    const W = 360, H = 460, HITY = H - 70, laneW = W / LANES;

    function tap(lane) {
      if (!d.ctx) return;
      const now = d.ctx.currentTime;
      const target = notes.filter(n => n.lane === lane && n.state === 'wait' && Math.abs(n.at - now) < HIT * 1.6).sort((a, b) => Math.abs(a.at - now) - Math.abs(b.at - now))[0];
      flash[lane] = 1;
      if (target) {
        const err = Math.abs(target.at - now);
        target.state = 'hit';
        combo++; score += (err < HIT * 0.5 ? 100 : 60) * (1 + Math.min(combo, 20) / 10);
        msg = err < HIT * 0.5 ? 'Přesně!' : 'Dobře'; msgUntil = performance.now() + 500;
        api.zvuk.note(72 + lane * 4, { inst: 'glass', vel: 0.25, dur: 1.5, pan: lane / (LANES - 1) * 1.4 - 0.7 });
      } else { combo = 0; msg = 'Vedle'; msgUntil = performance.now() + 400; }
      score = Math.round(score);
      if (score > best) { best = score; saved.best = best; memo.save(saved); }
    }

    canvas.onpointerdown = e => { const r = canvas.getBoundingClientRect(); tap(Math.max(0, Math.min(LANES - 1, Math.floor(((e.clientX - r.left) / r.width) * LANES)))); };

    function loop() {
      raf = requestAnimationFrame(loop);
      const g = canvas.getContext('2d');
      if (!d.ctx || !d.playing) { g.fillStyle = '#05060b'; g.fillRect(0, 0, W, H); g.fillStyle = '#aca593'; g.fillText('Zapněte zvuk (Deska) a hra začne.', 70, 200); return; }
      const now = d.ctx.currentTime;
      for (const n of chooseNotes(d.played, now, taken, lastByLane)) notes.push(n);
      for (const n of notes) if (n.state === 'wait' && now - n.at > HIT * 1.6) { n.state = 'miss'; combo = 0; }
      notes = notes.filter(n => now - n.at < 1);
      for (const [k, n] of taken) if (now - n.at > 3) taken.delete(k);

      g.fillStyle = '#05060b'; g.fillRect(0, 0, W, H);
      for (let i = 0; i < LANES; i++) {
        g.fillStyle = `rgba(232,176,74,${0.04 + flash[i] * 0.25})`; g.fillRect(i * laneW, 0, laneW, H);
        flash[i] = Math.max(0, flash[i] - 0.06);
        g.strokeStyle = 'rgba(255,255,255,0.08)'; g.beginPath(); g.moveTo(i * laneW, 0); g.lineTo(i * laneW, H); g.stroke();
      }
      g.strokeStyle = 'rgba(232,176,74,0.7)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, HITY); g.lineTo(W, HITY); g.stroke();
      for (const n of notes) {
        const y = HITY - ((n.at - now) / LEAD) * HITY, x = n.lane * laneW + laneW / 2;
        const a = n.state === 'hit' ? Math.max(0, 1 - (now - n.at) * 3) : n.state === 'miss' ? 0.25 : 1;
        g.fillStyle = n.state === 'hit' ? `rgba(160,255,200,${a})` : `rgba(255,236,196,${a})`;
        g.beginPath(); g.arc(x, y, n.state === 'hit' ? 18 + (now - n.at) * 30 : 14, 0, 6.283); g.fill();
      }
      g.fillStyle = '#eee8da'; g.font = '16px sans-serif'; g.fillText(`${score}`, 12, 24);
      g.fillStyle = '#e8b04a'; g.fillText(combo > 1 ? `${combo}× kombo` : '', 12, 46);
      if (performance.now() < msgUntil) { g.fillStyle = '#eee8da'; g.font = '20px sans-serif'; g.fillText(msg, W / 2 - 34, HITY - 40); }
      stat.textContent = `Skóre ${score} · nejlepší ${best}`;
    }
    host.append(canvas, stat, h('p', { class: 'stat' }, 'Klepněte do pruhu, ve chvíli, kdy tečka dopadne na čáru. Hraje se na tóny Desky, takže hra se mění s hudbou. V tichých místech oblouku bývá tónů méně.'),
      h('div', { class: 'row' }, h('button', { type: 'button', onclick: () => { score = 0; combo = 0; notes = []; taken.clear(); } }, 'Vynulovat skóre')));
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }
};
