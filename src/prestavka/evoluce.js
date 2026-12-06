// Evoluce v kapce: drobní tvorové hledají potravu, množí se a mění. Vy nastavujete tlak prostředí.
import { h, random } from './util.js';
import { clamp } from '../geo.js';

const W = 360, H = 240, CAP = 170;
const GENES = [['size', 'Velikost', 0.6, 2.4], ['speed', 'Rychlost', 0.5, 2.6], ['sense', 'Zrak', 20, 110]];

export function makeSim(seed = 3) {
  const rnd = random(seed);
  const sim = { rnd, t: 0, food: [], pop: [], hunter: null, born: 0, died: 0, history: [] };
  for (let i = 0; i < 40; i++) sim.pop.push(creature(sim, rnd() * W, rnd() * H, { size: 1.2, speed: 1.2, sense: 55 }));
  for (let i = 0; i < 60; i++) sim.food.push({ x: rnd() * W, y: rnd() * H });
  return sim;
}

function creature(sim, x, y, g) {
  return { x, y, a: sim.rnd() * 6.283, e: 60, age: 0, ...g };
}

const clampGene = (k, v) => { const [, , lo, hi] = GENES.find(g => g[0] === k); return clamp(v, lo, hi); };

/** Jeden krok světa. `p`: food 0–1 (hojnost), hunter 0–1 (dravec), cold 0–1 (zima). */
export function step(sim, dt, p) {
  const { rnd } = sim;
  sim.t += dt;
  // Potrava vyrůstá podle hojnosti, ale zásoba je omezená
  const cap = 30 + p.food * 130;
  if (sim.food.length < cap && rnd() < dt * (2 + p.food * 22)) sim.food.push({ x: rnd() * W, y: rnd() * H });
  while (sim.food.length > cap + 20) sim.food.shift();

  if (p.hunter > 0.05 && !sim.hunter) sim.hunter = { x: rnd() * W, y: rnd() * H, a: 0, cool: 0 };
  if (p.hunter <= 0.05) sim.hunter = null;

  for (const c of sim.pop) {
    c.age += dt;
    // Nejbližší potrava v dohledu
    let best = null, bd = c.sense * c.sense;
    for (const f of sim.food) { const d = (f.x - c.x) ** 2 + (f.y - c.y) ** 2; if (d < bd) { bd = d; best = f; } }
    if (best) c.a += (Math.atan2(best.y - c.y, best.x - c.x) - c.a + Math.PI * 3) % (Math.PI * 2) - Math.PI > 0 ? 0.15 : -0.15;
    else c.a += (rnd() - 0.5) * 0.8;
    // Před dravcem utíká, když ho vidí
    const hu = sim.hunter;
    if (hu) { const d = Math.hypot(hu.x - c.x, hu.y - c.y); if (d < c.sense * 0.8) c.a = Math.atan2(c.y - hu.y, c.x - hu.x); }
    const v = c.speed * 28;
    c.x = (c.x + Math.cos(c.a) * v * dt + W) % W;
    c.y = (c.y + Math.sin(c.a) * v * dt + H) % H;
    // Pohyb, velikost, dalekozrakost a zima stojí energii
    c.e -= dt * (1.1 * c.size ** 1.4 + 0.9 * c.speed ** 1.6 + 0.012 * c.sense) * (0.8 + p.cold * 1.1);
    for (let i = sim.food.length - 1; i >= 0; i--) {
      const f = sim.food[i];
      if ((f.x - c.x) ** 2 + (f.y - c.y) ** 2 < (4 + c.size * 3) ** 2) { c.e += 34; sim.food.splice(i, 1); break; }
    }
  }
  if (sim.hunter) {
    const hu = sim.hunter;
    let prey = null, pd = Infinity;
    for (const c of sim.pop) { const d = (c.x - hu.x) ** 2 + (c.y - hu.y) ** 2; if (d < pd) { pd = d; prey = c; } }
    if (prey) { hu.a = Math.atan2(prey.y - hu.y, prey.x - hu.x); const v = (45 + p.hunter * 25) * dt; hu.x = (hu.x + Math.cos(hu.a) * v + W) % W; hu.y = (hu.y + Math.sin(hu.a) * v + H) % H; hu.cool -= dt; if (pd < 100 && hu.cool <= 0) { prey.e = -1; hu.cool = 1.2 - p.hunter * 0.7; } }
  }
  // Rození a umírání
  const kids = [];
  for (const c of sim.pop) {
    if (c.e > 110 && sim.pop.length + kids.length < CAP) {
      c.e /= 2;
      const m = () => 1 + (rnd() - 0.5) * 0.2;
      kids.push({ ...c, age: 0, a: rnd() * 6.283, size: clampGene('size', c.size * m()), speed: clampGene('speed', c.speed * m()), sense: clampGene('sense', c.sense * m()) });
      sim.born++;
    }
  }
  const before = sim.pop.length;
  sim.pop = sim.pop.filter(c => c.e > 0).concat(kids);
  sim.died += before - (sim.pop.length - kids.length);
  // Vymřelou kapku zachrání pár nových nálezců, ať se dá pokračovat
  if (sim.pop.length < 4) for (let i = 0; i < 6; i++) sim.pop.push(creature(sim, rnd() * W, rnd() * H, { size: 1.2, speed: 1.2, sense: 55 }));
}

export function means(sim) {
  const n = Math.max(1, sim.pop.length);
  return Object.fromEntries(GENES.map(([k]) => [k, sim.pop.reduce((s, c) => s + c[k], 0) / n]));
}

export default {
  mount(host, api) {
    const sim = makeSim((Date.now() >>> 0) % 99991), p = { food: 0.5, hunter: 0, cold: 0.3 };
    let speed = 2, raf = 0, last = performance.now(), acc = 0, sample = 0;
    const canvas = h('canvas', { width: W * 2, height: H * 2 }), stat = h('p', { class: 'stat' }), chart = h('canvas', { width: 600, height: 120 });
    const slider = (label, key) => h('label', { class: 'row' }, h('span', { class: 'stat', style: { width: '78px' } }, label), h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: p[key], oninput: e => (p[key] = +e.target.value) }));
    const hue = c => Math.round(210 - (c.sense - 20) * 1.3);
    const COLORS = ['#7fd6ff', '#ffd27a', '#c79bff'];

    function draw() {
      const g = canvas.getContext('2d'), k = 2;
      g.fillStyle = '#05080e'; g.fillRect(0, 0, W * k, H * k);
      g.fillStyle = 'rgba(120,230,150,0.8)';
      for (const f of sim.food) g.fillRect(f.x * k - 2, f.y * k - 2, 4, 4);
      for (const c of sim.pop) {
        g.fillStyle = `hsl(${hue(c)},80%,${50 + c.speed * 8}%)`; g.beginPath(); g.arc(c.x * k, c.y * k, 3 + c.size * 3.2, 0, 6.283); g.fill();
        g.strokeStyle = 'rgba(255,255,255,0.15)'; g.beginPath(); g.moveTo(c.x * k, c.y * k); g.lineTo(c.x * k + Math.cos(c.a) * (4 + c.speed * 6), c.y * k + Math.sin(c.a) * (4 + c.speed * 6)); g.stroke();
      }
      if (sim.hunter) { g.fillStyle = '#ff5a4d'; g.beginPath(); g.arc(sim.hunter.x * k, sim.hunter.y * k, 11, 0, 6.283); g.fill(); }
      const c = chart.getContext('2d'); c.fillStyle = '#05080e'; c.fillRect(0, 0, 600, 120);
      GENES.forEach(([key, name, lo, hi], gi) => {
        c.strokeStyle = COLORS[gi]; c.lineWidth = 2; c.beginPath();
        sim.history.forEach((m, i) => { const x = (i / 120) * 600, y = 112 - ((m[key] - lo) / (hi - lo)) * 104; i ? c.lineTo(x, y) : c.moveTo(x, y); });
        c.stroke(); c.fillStyle = COLORS[gi]; c.font = '12px sans-serif'; c.fillText(name, 8 + gi * 90, 14);
      });
    }

    function loop(now) {
      raf = requestAnimationFrame(loop);
      acc += Math.min(0.1, (now - last) / 1000) * speed; last = now;
      while (acc > 1 / 30) { step(sim, 1 / 30, p); acc -= 1 / 30; sample += 1 / 30; }
      if (sample > 1.5) { sample = 0; sim.history.push(means(sim)); if (sim.history.length > 120) sim.history.shift(); }
      const m = means(sim);
      stat.textContent = `Tvorů: ${sim.pop.length} · narozeno ${sim.born} · zahynulo ${sim.died} · průměr: velikost ${m.size.toFixed(2)}, rychlost ${m.speed.toFixed(2)}, zrak ${Math.round(m.sense)}`;
      draw();
    }

    host.append(canvas, stat, slider('Potrava', 'food'), slider('Dravec', 'hunter'), slider('Zima', 'cold'),
      h('div', { class: 'row' }, ...[1, 2, 6].map(s => h('button', { type: 'button', class: s === speed ? 'on' : '', onclick: e => { speed = s; e.currentTarget.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e.currentTarget)); } }, `${s}×`)), h('span', { class: 'stat' }, 'rychlost')),
      chart,
      h('p', { class: 'stat' }, 'Zkuste málo potravy a dravce: přežijí menší, rychlejší nebo dalekozrakější. Barva = zrak, velikost = velikost těla.'));
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }
};
