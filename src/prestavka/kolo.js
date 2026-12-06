// Rychlé kolo: 90 sekund klepání na terče. Hned znovu jedním klepnutím.
import { h, random } from './util.js';
import { degreeNote } from './zvuk.js';

export const ROUND = 90;
/** Poloměr terče a jeho životnost se s časem zkracují. */
export const difficulty = t => ({ radius: Math.max(22, 46 - t * 0.26), life: Math.max(0.7, 1.9 - t * 0.012) });

export default {
  mount(host, api) {
    const memo = api.store, saved = memo.load({ best: 0 });
    const rnd = random((Date.now() & 0xffffff) + 7);
    const W = 360, H = 480;
    const cvs = h('canvas', { width: W, height: H, style: { width: '100%', maxWidth: '360px', touchAction: 'none', display: 'block', margin: '0 auto', borderRadius: '12px', background: '#10161c' } });
    const ctx = cvs.getContext('2d'), info = h('p', { class: 'stat' });
    let state = 'idle', t = 0, score = 0, combo = 0, targets = [], spawn = 0, raf = 0, last = 0, misses = 0;

    function start() { api.zvuk.ensure(); state = 'run'; t = 0; score = 0; combo = 0; misses = 0; targets = []; spawn = 0; last = performance.now(); loop(); }
    function loop(now = performance.now()) {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (state === 'run') {
        t += dt; spawn -= dt;
        const d = difficulty(t);
        if (spawn <= 0) { targets.push({ x: d.radius + rnd() * (W - 2 * d.radius), y: d.radius + rnd() * (H - 2 * d.radius), r: d.radius, age: 0, life: d.life }); spawn = Math.max(0.28, 0.8 - t * 0.006); }
        for (const g of targets) g.age += dt;
        const gone = targets.filter(g => g.age >= g.life);
        if (gone.length) { combo = 0; misses += gone.length; targets = targets.filter(g => g.age < g.life); api.zvuk.note(45, { inst: 'sub', vel: 0.3, dur: 0.5 }); }
        if (t >= ROUND) { state = 'end'; if (score > saved.best) { saved.best = score; memo.save(saved); } }
      }
      draw();
      raf = requestAnimationFrame(loop);
    }
    function draw() {
      ctx.fillStyle = '#10161c'; ctx.fillRect(0, 0, W, H);
      for (const g of targets) {
        const k = 1 - g.age / g.life;
        ctx.strokeStyle = `rgba(127,208,232,${0.3 + 0.7 * k})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(g.x, g.y, g.r, 0, 7); ctx.stroke();
        ctx.fillStyle = `rgba(127,208,232,${0.25 * k})`; ctx.beginPath(); ctx.arc(g.x, g.y, g.r * k, 0, 7); ctx.fill();
      }
      ctx.fillStyle = '#e8eef2'; ctx.font = '600 20px system-ui'; ctx.textAlign = 'center';
      if (state === 'idle') ctx.fillText('Klepněte pro start', W / 2, H / 2);
      else if (state === 'end') { ctx.fillText(`Konec: ${score} bodů`, W / 2, H / 2 - 12); ctx.font = '15px system-ui'; ctx.fillText(`nejlepší ${saved.best} · klepněte pro další kolo`, W / 2, H / 2 + 16); }
      info.textContent = state === 'run' ? `Zbývá ${Math.max(0, Math.ceil(ROUND - t))} s · skóre ${score} · série ${combo}` : `Nejlepší ${saved.best}`;
    }
    cvs.onpointerdown = e => {
      if (state !== 'run') { start(); return; }
      const r = cvs.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, y = (e.clientY - r.top) / r.height * H;
      const i = targets.findIndex(g => Math.hypot(g.x - x, g.y - y) <= g.r + 6);
      if (i < 0) { combo = 0; return; }
      const g = targets[i]; targets.splice(i, 1);
      combo++; score += 10 + Math.min(combo, 10) * 2 + Math.round((1 - g.age / g.life) * 10);
      api.zvuk.note(degreeNote(64, 'pentatonika', combo % 10), { inst: 'glass', vel: 0.4, dur: 1.5, pan: g.x / W * 1.4 - 0.7 });
    };
    host.append(info, cvs, h('p', { class: 'stat' }, 'Klepejte na kruhy, než se zmenší. Netrefa nebo zmeškaný terč přeruší sérii. Kolo trvá 90 sekund.'));
    draw(); raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }
};
