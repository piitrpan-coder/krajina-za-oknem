// Laboratoř: dotykový nástroj. Prst na plátně hraje tóny ve zvolené stupnici, obraz se rozsvěcí a doznívá.
import { h } from './util.js';
import { degreeNote, SCALE_NAMES } from './zvuk.js';

const VOICES = { glass: 'Sklo', choir: 'Sbor', lead: 'Lead', strike: 'Úder', seq: 'Sekvence' };
const ROOT = 45;

export default {
  mount(host, api) {
    let scale = 'pentatonika', inst = 'glass', echo = true, raf = 0, last = performance.now();
    const blooms = [], trail = [];
    const canvas = h('canvas', { height: 360 });
    const status = h('p', { class: 'stat' }, 'Dotkněte se plátna. Vodorovně se mění výška, svisle síla a barva. Tažením hrajete plynule.');
    const seg = (items, current, on) => h('div', { class: 'row' }, ...Object.entries(items).map(([id, label]) =>
      h('button', { type: 'button', class: id === current ? 'on' : '', onclick: e => { on(id); e.currentTarget.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e.currentTarget)); } }, label)));

    const pitch = x => {
      const steps = 16, d = Math.floor(x * steps) - 4;
      return degreeNote(ROOT, scale, d);
    };

    function play(x, y) {
      const w = canvas.width, hgt = canvas.height, nx = x / w, ny = 1 - y / hgt;
      const midi = pitch(nx);
      const vel = 0.25 + 0.6 * ny;
      api.zvuk.note(midi, { inst, vel, dur: inst === 'choir' ? 6 : 3.5, pan: nx * 1.6 - 0.8, color: ny });
      if (echo) { api.zvuk.note(midi, { inst, vel: vel * 0.4, delay: 0.45, pan: -(nx * 1.6 - 0.8), color: ny }); }
      blooms.push({ x, y, r: 6, life: 1, hue: 190 + nx * 150, v: vel });
    }

    let down = false, lastNote = 0;
    const pos = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height]; };
    canvas.onpointerdown = e => { down = true; canvas.setPointerCapture(e.pointerId); const [x, y] = pos(e); play(x, y); lastNote = performance.now(); };
    canvas.onpointermove = e => {
      if (!down) return;
      const [x, y] = pos(e); trail.push({ x, y, life: 1 });
      if (performance.now() - lastNote > 110) { play(x, y); lastNote = performance.now(); }
    };
    canvas.onpointerup = canvas.onpointercancel = () => (down = false);

    function draw(now) {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
      g.fillStyle = 'rgba(5,6,11,0.22)'; g.fillRect(0, 0, W, H);
      // Svislé vodítka: každá čára jeden stupeň stupnice
      g.strokeStyle = 'rgba(255,255,255,0.05)'; g.lineWidth = 1;
      for (let i = 1; i < 16; i++) { g.beginPath(); g.moveTo((i / 16) * W, 0); g.lineTo((i / 16) * W, H); g.stroke(); }
      g.globalCompositeOperation = 'lighter';
      for (let i = blooms.length - 1; i >= 0; i--) {
        const b = blooms[i]; b.life -= dt * 0.55; b.r += dt * 70 * b.v;
        if (b.life <= 0) { blooms.splice(i, 1); continue; }
        const grad = g.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
        grad.addColorStop(0, `hsla(${b.hue},90%,70%,${0.5 * b.life})`); grad.addColorStop(1, `hsla(${b.hue},90%,50%,0)`);
        g.fillStyle = grad; g.beginPath(); g.arc(b.x, b.y, b.r, 0, 6.283); g.fill();
        g.strokeStyle = `hsla(${b.hue},90%,80%,${0.35 * b.life})`; g.beginPath(); g.arc(b.x, b.y, b.r * 0.55, 0, 6.283); g.stroke();
      }
      for (let i = trail.length - 1; i >= 0; i--) { const p = trail[i]; p.life -= dt * 1.5; if (p.life <= 0) trail.splice(i, 1); else { g.fillStyle = `rgba(255,240,210,${p.life * 0.5})`; g.fillRect(p.x - 1, p.y - 1, 2, 2); } }
      g.globalCompositeOperation = 'source-over';
    }

    function resize() { const r = canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); canvas.width = Math.round(r.width * d); canvas.height = Math.round(360 * d); canvas.getContext('2d').fillStyle = '#05060b'; canvas.getContext('2d').fillRect(0, 0, canvas.width, canvas.height); }
    host.append(canvas, status,
      seg(SCALE_NAMES, scale, v => (scale = v)),
      seg(VOICES, inst, v => (inst = v)),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: true, onchange: e => (echo = e.target.checked) }), ' Ozvěna'));
    resize();
    addEventListener('resize', resize);
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', resize); };
  }
};
