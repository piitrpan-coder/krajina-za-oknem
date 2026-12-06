// Jiné světy: nekonečný atlas vymyšlených planet. Z jednoho čísla vznikne krajina, obloha, údaje i hudba.
import { h, random, pick, store } from './util.js';
import { liveData } from '../deska/endless.js';
import { clamp, mix, smooth, norm, AZ_COUNT, AZ_STEP } from '../geo.js';

const START = ['Kor', 'Vel', 'Ta', 'Ryn', 'Mi', 'Zar', 'Os', 'Len', 'Ur', 'Ka', 'Dra', 'Ner', 'Syl', 'Bo', 'Ix', 'Fa', 'Hel', 'Ume', 'Tor', 'Ali'];
const MIDDLE = ['ve', 'ta', 'ri', 'no', 'la', 'dum', 'sa', 'ki', 'mo', 'ze', ''];
const END = ['a', 'is', 'on', 'ea', 'ar', 'os', 'ia', 'um', 'eth', 'ana'];

/** Druhy světů: barvy oblohy a hor, počasí a nálada hudby. */
const KINDS = [
  { id: 'pousten', name: 'pouštní svět', sky: [[28, 20, 52], [214, 106, 82], [255, 186, 110]], rock: [[92, 52, 44], [214, 140, 96]], weather: 'clear', mood: 'smycky', gases: ['oxid uhličitý', 'dusík', 'argon', 'neon'], flora: [255, 190, 120] },
  { id: 'led', name: 'ledový svět', sky: [[14, 24, 56], [86, 128, 178], [196, 226, 240]], rock: [[70, 92, 126], [216, 232, 246]], weather: 'snow', mood: 'mlha', gases: ['dusík', 'metan', 'argon', 'helium'], flora: [220, 240, 255] },
  { id: 'ocean', name: 'oceánský svět', sky: [[10, 36, 64], [30, 130, 150], [150, 220, 210]], rock: [[16, 70, 90], [90, 180, 170]], weather: 'clear', mood: 'smycky', gases: ['dusík', 'kyslík', 'vodní pára', 'argon'], flora: [150, 255, 220] },
  { id: 'dzungle', name: 'svět fialových lesů', sky: [[22, 12, 54], [110, 60, 150], [226, 146, 180]], rock: [[44, 26, 74], [150, 90, 170]], weather: 'fog', mood: 'mlha', gases: ['dusík', 'kyslík', 'oxid uhličitý', 'neon'], flora: [210, 140, 255] },
  { id: 'sopka', name: 'sopečný svět', sky: [[24, 8, 12], [140, 44, 22], [255, 150, 56]], rock: [[40, 18, 16], [196, 72, 36]], weather: 'clear', mood: 'koleje', gases: ['oxid siřičitý', 'dusík', 'oxid uhličitý', 'argon'], flora: [255, 130, 50] },
  { id: 'noc', name: 'svět věčné noci', sky: [[2, 3, 14], [14, 22, 62], [40, 70, 130]], rock: [[8, 12, 30], [60, 92, 160]], weather: 'clear', mood: 'hlubina', gases: ['dusík', 'argon', 'xenon', 'kyslík'], flora: [120, 220, 255], night: true }
];

const lerp3 = (a, b, t) => a.map((v, i) => Math.round(mix(v, b[i], t)));
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const cs = (x, d = 1) => x.toFixed(d).replace('.', ',');

/** Celý svět z jednoho čísla; vše je deterministické, takže se dá znovu najít. */
export function makeWorld(n) {
  const rnd = random((n * 2654435761 + 12345) >>> 0);
  const kind = KINDS[Math.floor(rnd() * KINDS.length)];
  const name = pick(START, rnd) + pick(MIDDLE, rnd) + pick(END, rnd);
  const rough = 1.2 + rnd() * 5.5;
  const layers = Array.from({ length: 6 }, (_, i) => {
    const waves = Array.from({ length: 5 }, (_, k) => ({ f: 1 + Math.floor(rnd() * (3 + k * 3)) * (k + 1) % 14 + k, a: (rough * (0.9 - i * 0.1)) / (k + 1.3), p: rnd() * 6.283 }));
    const heights = Array.from({ length: AZ_COUNT }, (_, j) => {
      const x = (j / AZ_COUNT) * 6.283;
      return Math.max(0, (rough * 0.5 + waves.reduce((s, w) => s + w.a * Math.sin(w.f * x + w.p), 0)) * (1 - i * 0.07));
    });
    return heights;
  });
  const suns = kind.night ? [] : Array.from({ length: rnd() < 0.3 ? 2 : 1 }, (_, i) => ({ az: rnd() * 360, alt: 4 + rnd() * 34, size: 0.6 + rnd() * 0.9, color: pick([[255, 236, 180], [255, 200, 140], [210, 230, 255], [255, 170, 120]], rnd) }));
  const ring = rnd() < 0.35, moons = Math.floor(rnd() * 4);
  const gas = kind.gases.map((g, i) => ({ g, w: i === 0 ? 55 + rnd() * 30 : 2 + rnd() * 25 })), sum = gas.reduce((s, x) => s + x.w, 0);
  const air = gas.map(x => `${x.g} ${Math.round((x.w / sum) * 100)} %`).join(', ');
  const gravity = 0.25 + rnd() * 1.95, day = 6 + rnd() * 62, year = 80 + Math.floor(rnd() * 820);
  const temp = Math.round(kind.id === 'led' ? -120 + rnd() * 90 : kind.id === 'sopka' ? 60 + rnd() * 150 : -30 + rnd() * 80);
  return {
    n, name, kind, rough, layers, suns, ring, moons, stars: kind.night || rnd() < 0.5,
    gravity, day, year, temp, air,
    facts: [
      `${cs(gravity, 2)} g`, `den ${cs(day, 0)} h`, `rok ${year} dní`, `${temp} °C`
    ],
    lore: [
      `Vymyšlený ${kind.name}. Z povrchu jsou vidět ${suns.length === 2 ? 'dvě slunce' : suns.length === 1 ? 'jedno slunce' : 'jen hvězdy'}${ring ? ' a prstenec' : ''}.`,
      `Hory sahají až ${cs(rough * 1.8, 1)} stupně nad obzor${gravity > 1.4 ? '; v tak silné gravitaci jsou ploché a hustě zvrásněné' : gravity < 0.6 ? '; v slabé gravitaci vyrostly neobvykle štíhlé' : ''}.`,
      `Atmosféra: ${air}.`
    ]
  };
}

/** Výška hřebene vrstvy `i` ve směru `az` (°), s plynulým přechodem mezi vzorky. */
export function ridge(world, i, az) {
  const f = norm(az) / AZ_STEP, a = Math.floor(f) % AZ_COUNT, b = (a + 1) % AZ_COUNT, t = f - Math.floor(f);
  return mix(world.layers[i][a], world.layers[i][b], t);
}

export default {
  mount(host, api) {
    const memo = api.store, saved = memo.load({ n: Math.floor(Math.random() * 9000) + 1 });
    let n = saved.n, world, cam = 0, drag = null, raf = 0, last = performance.now(), t = 0;
    const canvas = h('canvas', { height: 340 }), info = h('div', { class: 'panel' });
    const name = h('h3'), lore = h('div'), facts = h('p', { class: 'stat' });
    info.append(name, facts, lore);

    const load = k => {
      n = Math.max(1, k);
      world = makeWorld(n);
      memo.save({ n });
      name.textContent = `${world.name} · svět č. ${n}`;
      facts.textContent = world.facts.join(' · ');
      lore.replaceChildren(...world.lore.map(x => h('p', {}, x)));
      cam = (world.suns[0]?.az ?? 0) + 40;
      api.conditions(() => conditions());
    };

    // Hudba se skládá z reliéfu tohoto světa, ne ze skutečné krajiny
    const conditions = () => {
      const ridges = world.layers;
      const { data, rough } = liveData({ layers: ridges, az: cam, lat: 0, lon: 0, speedKmh: world.kind.mood === 'koleje' ? 110 : 60 });
      return {
        data, rough, blank: false, weather: world.kind.weather, sunAlt: world.kind.night ? -12 : 20,
        speedKmh: world.kind.mood === 'koleje' ? 110 : 60, stationary: world.kind.mood === 'smycky', tunnel: false, shift: 0, depth: 0
      };
    };

    function draw() {
      const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, k = world.kind, horizon = H * 0.64, ppd = W / 100;
      const [top, mid, low] = k.sky;
      const sky = g.createLinearGradient(0, 0, 0, horizon);
      sky.addColorStop(0, rgb(top)); sky.addColorStop(0.65, rgb(mid)); sky.addColorStop(1, rgb(low));
      g.fillStyle = sky; g.fillRect(0, 0, W, H);

      if (world.stars) {
        const r = random(n + 99);
        for (let i = 0; i < 90; i++) { const x = r() * W, y = r() * horizon * 0.8, tw = 0.45 + 0.4 * Math.sin(t * 1.3 + i); g.fillStyle = `rgba(255,255,255,${tw * (k.night ? 1 : 0.4)})`; g.fillRect(x, y, 1.4, 1.4); }
      }
      const px = az => W / 2 + ((((az - cam + 540) % 360) - 180)) * ppd;
      for (const s of world.suns) {
        const x = px(s.az), y = horizon - s.alt * ppd * 0.7, r = s.size * 26 * (W / 700);
        const glow = g.createRadialGradient(x, y, 0, x, y, r * 6);
        glow.addColorStop(0, rgb(s.color, 0.65)); glow.addColorStop(1, rgb(s.color, 0));
        g.fillStyle = glow; g.fillRect(x - r * 6, y - r * 6, r * 12, r * 12);
        g.fillStyle = rgb(s.color); g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
      }
      for (let i = 0; i < world.moons; i++) {
        const r = random(n * 31 + i), x = px(r() * 360), y = horizon * (0.15 + r() * 0.4), s = (6 + r() * 14) * (W / 700);
        g.fillStyle = 'rgba(232,230,240,0.85)'; g.beginPath(); g.arc(x, y, s, 0, 6.283); g.fill();
        g.fillStyle = 'rgba(0,0,0,0.28)'; g.beginPath(); g.arc(x + s * 0.35, y, s * 0.95, 0, 6.283); g.fill();
      }
      if (world.ring) {
        g.save(); g.translate(W * 0.5, horizon * 0.5); g.rotate(-0.25); g.scale(1, 0.18);
        g.strokeStyle = 'rgba(235,225,205,0.4)'; g.lineWidth = 16; g.beginPath(); g.arc(0, 0, W * 0.55, Math.PI, 0); g.stroke();
        g.lineWidth = 5; g.strokeStyle = 'rgba(235,225,205,0.25)'; g.beginPath(); g.arc(0, 0, W * 0.62, Math.PI, 0); g.stroke(); g.restore();
      }
      // Hory od nejvzdálenějších; vzdálené se rozplývají do barvy oblohy
      for (let i = world.layers.length - 1; i >= 0; i--) {
        const near = 1 - i / (world.layers.length - 1), parallax = 0.35 + near * 0.65;
        const col = lerp3(lerp3(k.rock[1], low, 0.5), k.rock[0], near);
        g.fillStyle = rgb(col); g.beginPath(); g.moveTo(0, H);
        for (let x = 0; x <= W; x += 5) {
          const az = cam + (x - W / 2) / ppd * parallax * 0.6 + i * 37;
          g.lineTo(x, horizon + i * 6 * (H / 340) + 10 - ridge(world, i, az) * ppd * 1.9);
        }
        g.lineTo(W, H); g.fill();
        // Mlha mezi vrstvami
        const fog = g.createLinearGradient(0, horizon - 40, 0, horizon + 60 + i * 10);
        fog.addColorStop(0, rgb(low, 0)); fog.addColorStop(1, rgb(low, 0.18 * (1 - near) + 0.04));
        g.fillStyle = fog; g.fillRect(0, horizon - 40, W, H);
      }
      // Rostlinná světélka nebo prach: pomalu plují
      const r = random(n + 5);
      for (let i = 0; i < 46; i++) {
        const bx = r() * W, by = horizon + 6 + r() * (H - horizon - 10), sp = 4 + r() * 10, tw = 0.5 + 0.5 * Math.sin(t * (0.6 + r()) + i);
        const x = (bx + t * sp) % W, y = by + Math.sin(t * 0.5 + i) * 4;
        g.fillStyle = rgb(k.flora, 0.25 + 0.5 * tw); g.beginPath(); g.arc(x, y, 1 + r() * 2, 0, 6.283); g.fill();
      }
      if (k.weather === 'snow') { for (let i = 0; i < 70; i++) { const x = (r() * W + t * 8) % W, y = (r() * H + t * (20 + r() * 20)) % H; g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(x, y, 2, 2); } }
    }

    function resize() { const r = canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); canvas.width = Math.round(r.width * d); canvas.height = Math.round(340 * d); }
    function loop(now) { raf = requestAnimationFrame(loop); const dt = Math.min(0.1, (now - last) / 1000); last = now; t += dt; if (!drag) cam = norm(cam + dt * 1.4); draw(); }

    canvas.onpointerdown = e => { drag = e.clientX; canvas.setPointerCapture(e.pointerId); };
    canvas.onpointermove = e => { if (drag != null) { cam = norm(cam - (e.clientX - drag) * 0.18); drag = e.clientX; } };
    canvas.onpointerup = canvas.onpointercancel = () => (drag = null);

    host.append(canvas, info, h('div', { class: 'row' },
      h('button', { type: 'button', onclick: () => load(n - 1) }, '← Předchozí'),
      h('button', { type: 'button', onclick: () => load(Math.floor(Math.random() * 99999) + 1) }, 'Náhodný svět'),
      h('button', { type: 'button', onclick: () => load(n + 1) }, 'Další →')),
      h('p', { class: 'stat' }, 'Světy jsou vymyšlené. Tažením prstem se rozhlédnete; hudba se skládá z tvaru zdejších hor.'));
    addEventListener('resize', resize);
    resize(); load(n);
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', resize); };
  }
};
