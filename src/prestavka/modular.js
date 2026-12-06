// Modulár: zapojte moduly kabely tak, aby váš zvuk odpovídal cíli. Hodnotí se vlastnosti zapojení, ne nahrávka.
import { h } from './util.js';

const LABEL = { osc: 'Oscilátor', lfo: 'LFO (pomalá vlna)', filtr: 'Filtr', vca: 'Zesilovač', out: 'Výstup' };
const PORTS = { osc: { out: true }, lfo: { out: true }, filtr: { in: true, mod: true, out: true }, vca: { in: true, mod: true, out: true }, out: { in: true } };
const WAVES = { sine: 'sinus', triangle: 'trojúhelník', sawtooth: 'pila', square: 'obdélník' };

const mk = (type, id, extra = {}) => ({ type, id, wave: 'sine', freq: 220, rate: 1, cutoff: 1200, ...extra });
const octave = (a, b) => Math.abs(Math.log2(a / b));

/** Popis zapojení: co se dostane z oscilátoru na výstup a jak se mění. Bez zvuku, jen z grafu. */
export function describe(modules, wires) {
  const by = Object.fromEntries(modules.map(m => [m.id, m]));
  const src = (id, port) => wires.filter(w => w.to === id && w.port === port).map(w => by[w.from]).filter(Boolean);
  const out = modules.find(m => m.type === 'out');
  const d = { connected: false, wave: null, freq: null, cutoff: null, ampLfo: null, filterLfo: null };
  let node = out && src(out.id, 'in')[0], guard = 0;
  while (node && guard++ < 8) {
    if (node.type === 'vca') { const l = src(node.id, 'mod').find(m => m.type === 'lfo'); if (l) d.ampLfo = l.rate; }
    if (node.type === 'filtr') { d.cutoff = node.cutoff; const l = src(node.id, 'mod').find(m => m.type === 'lfo'); if (l) d.filterLfo = l.rate; }
    if (node.type === 'osc') { d.connected = true; d.wave = node.wave; d.freq = node.freq; break; }
    node = src(node.id, 'in')[0];
  }
  return d;
}

/** Úrovně: popis, dostupné moduly, referenční zvuk a kontrola. */
export const LEVELS = [
  {
    name: 'Hluboký tón', text: 'Jeden nízký, měkký tón. Stačí oscilátor a výstup.',
    modules: [mk('osc', 'o1'), mk('out', 'v')], ref: { wave: 'sine', freq: 82 },
    check: d => [!d.connected && 'Oscilátor není spojený s výstupem.', d.connected && d.freq > 160 && 'Tón je moc vysoký, cíl je hluboký.', d.connected && d.wave !== 'sine' && d.wave !== 'triangle' && 'Cíl je měkký: zkuste sinus nebo trojúhelník.']
  },
  {
    name: 'Temná pila', text: 'Ostrá vlna zahalená do tmy: pila a filtr, který ubere výšky.',
    modules: [mk('osc', 'o1', { wave: 'sine' }), mk('filtr', 'f1', { cutoff: 6000 }), mk('out', 'v')], ref: { wave: 'sawtooth', freq: 110, cutoff: 500 },
    check: d => [!d.connected && 'Oscilátor není spojený s výstupem.', d.connected && d.wave !== 'sawtooth' && 'Cíl je pila.', d.connected && d.cutoff === null && 'Chybí filtr na cestě k výstupu.', d.cutoff !== null && d.cutoff > 900 && 'Filtr je moc otevřený, cíl je temný.']
  },
  {
    name: 'Nádech', text: 'Tón, jehož hlasitost se velmi pomalu zvedá a klesá jako dech.',
    modules: [mk('osc', 'o1', { freq: 196 }), mk('lfo', 'l1', { rate: 3 }), mk('vca', 'a1'), mk('out', 'v')], ref: { wave: 'sine', freq: 196, ampLfo: 0.2 },
    check: d => [!d.connected && 'Oscilátor není spojený s výstupem.', d.connected && d.ampLfo === null && 'Hlasitost se nemění: připojte LFO do vstupu „mod“ zesilovače.', d.ampLfo !== null && d.ampLfo > 0.6 && 'Dech je moc rychlý, cíl se mění pomalu (pod 0,6 Hz).']
  },
  {
    name: 'Zvlnění', text: 'Jasná pila, jejíž barva se pomalu vlní: LFO řídí filtr.',
    modules: [mk('osc', 'o1', { wave: 'sawtooth', freq: 130 }), mk('filtr', 'f1', { cutoff: 800 }), mk('lfo', 'l1', { rate: 6 }), mk('out', 'v')], ref: { wave: 'sawtooth', freq: 130, cutoff: 900, filterLfo: 0.5 },
    check: d => [!d.connected && 'Oscilátor není spojený s výstupem.', d.connected && d.cutoff === null && 'Chybí filtr.', d.cutoff !== null && d.filterLfo === null && 'Barva se nemění: LFO patří do vstupu „mod“ filtru.', d.filterLfo !== null && (d.filterLfo > 1.6 || d.filterLfo < 0.15) && 'Rychlost vlnění neladí, cíl je zhruba půl kmitu za sekundu.']
  },
  {
    name: 'Tep', text: 'Nízký obdélníkový tón, který tepe dvakrát za sekundu.',
    modules: [mk('osc', 'o1', { wave: 'sine', freq: 400 }), mk('lfo', 'l1', { rate: 0.3 }), mk('vca', 'a1'), mk('out', 'v')], ref: { wave: 'square', freq: 65, ampLfo: 2 },
    check: d => [!d.connected && 'Oscilátor není spojený s výstupem.', d.connected && d.wave !== 'square' && 'Cíl je obdélník.', d.connected && d.freq > 130 && 'Tón je moc vysoký.', d.ampLfo === null ? 'Chybí tep: LFO do „mod“ zesilovače.' : (octave(d.ampLfo, 2) > 0.7 && 'Tep nesedí, cíl jsou asi dva údery za sekundu.')]
  },
  {
    name: 'Siréna', text: 'Pronikavá pila vysoko, jejíž barva rychle kmitá. Filtr otevřený, LFO rychlé.',
    modules: [mk('osc', 'o1', { wave: 'sine', freq: 220 }), mk('filtr', 'f1', { cutoff: 400 }), mk('lfo', 'l1', { rate: 0.5 }), mk('vca', 'a1'), mk('out', 'v')], ref: { wave: 'sawtooth', freq: 660, cutoff: 3500, filterLfo: 5 },
    check: d => [!d.connected && 'Oscilátor není spojený s výstupem.', d.connected && d.wave !== 'sawtooth' && 'Cíl je pila.', d.freq < 400 && 'Tón je moc nízký.', d.cutoff === null && 'Chybí filtr.', d.cutoff !== null && d.cutoff < 2000 && 'Filtr je moc zavřený.', d.cutoff !== null && (d.filterLfo === null || d.filterLfo < 2.5) && 'LFO do filtru musí být rychlejší než 2,5 Hz.']
  }
];

/** Postaví zvukový graf podle zapojení. Vrací funkci pro zastavení. */
export function build(ctx, modules, wires, destination) {
  const nodes = {}, stop = [];
  for (const m of modules) {
    if (m.type === 'osc') { const o = ctx.createOscillator(); o.type = m.wave; o.frequency.value = m.freq; nodes[m.id] = { out: o, param: o }; o.start(); stop.push(o); }
    if (m.type === 'lfo') { const o = ctx.createOscillator(); o.frequency.value = m.rate; const g = ctx.createGain(); g.gain.value = 1; o.connect(g); nodes[m.id] = { out: g, param: o }; o.start(); stop.push(o); }
    if (m.type === 'filtr') { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = m.cutoff; f.Q.value = 4; nodes[m.id] = { in: f, out: f, mod: f.frequency, depth: m.cutoff * 0.85 }; }
    if (m.type === 'vca') { const g = ctx.createGain(); g.gain.value = 0.55; nodes[m.id] = { in: g, out: g, mod: g.gain, depth: 0.45 }; }
    if (m.type === 'out') { const g = ctx.createGain(); g.gain.value = 0.16; g.connect(destination); nodes[m.id] = { in: g }; }
  }
  for (const w of wires) {
    const a = nodes[w.from], b = nodes[w.to];
    if (!a || !b) continue;
    if (w.port === 'mod') { const depth = ctx.createGain(); depth.gain.value = b.depth; a.out.connect(depth); depth.connect(b.mod); stop.push(depth); }
    else a.out.connect(b.in);
  }
  return () => { const t = ctx.currentTime; stop.forEach(n => { try { n.stop?.(t + 0.05); } catch {} n.disconnect?.(); }); Object.values(nodes).forEach(n => { try { n.in?.disconnect?.(); } catch {} }); };
}

const logMap = (v, lo, hi) => lo * (hi / lo) ** v, logBack = (x, lo, hi) => Math.log(x / lo) / Math.log(hi / lo);

export default {
  mount(host, api) {
    const memo = api.store, saved = memo.load({ level: 0, done: [] });
    let level = Math.min(saved.level, LEVELS.length - 1), modules, wires, pick = null, stopSound = null, stopRef = null;
    const info = h('div', { class: 'panel' }), rack = h('div'), cables = h('div', { class: 'stat' }), verdict = h('p', {});

    function sound(on, ref = false) {
      stopSound?.(); stopSound = null;
      if (!on) return;
      const z = api.zvuk; z.ensure();
      const ctx = z.ctx;
      if (ref) {
        const r = LEVELS[level].ref, mod = [mk('osc', 'o', { wave: r.wave, freq: r.freq }), mk('out', 'v')], w = [];
        let prev = 'o';
        if (r.cutoff) { mod.push(mk('filtr', 'f', { cutoff: r.cutoff })); w.push({ from: prev, to: 'f', port: 'in' }); prev = 'f'; if (r.filterLfo) { mod.push(mk('lfo', 'l', { rate: r.filterLfo })); w.push({ from: 'l', to: 'f', port: 'mod' }); } }
        if (r.ampLfo) { mod.push(mk('vca', 'a'), mk('lfo', 'l2', { rate: r.ampLfo })); w.push({ from: prev, to: 'a', port: 'in' }, { from: 'l2', to: 'a', port: 'mod' }); prev = 'a'; }
        w.push({ from: prev, to: 'v', port: 'in' });
        stopSound = build(ctx, mod, w, api.deska.limit);
      } else stopSound = build(ctx, modules, wires, api.deska.limit);
    }

    function start() {
      const L = LEVELS[level];
      modules = L.modules.map(m => ({ ...m })); wires = []; pick = null; verdict.textContent = '';
      info.replaceChildren(h('h3', {}, `${level + 1}. ${L.name}`), h('p', {}, L.text), h('p', { class: 'stat' }, 'Klepněte na „Výstup ▶“ zdroje a pak na „◀ vstup“ cíle. Cestu zvuku vede od oscilátoru k výstupu.'));
      draw();
    }

    function draw() {
      rack.replaceChildren(...modules.map(m => {
        const p = PORTS[m.type], box = h('div', { class: 'panel' }, h('strong', {}, LABEL[m.type]));
        const sl = (label, key, lo, hi, fmt, log = true) => box.append(h('label', { class: 'row' }, h('span', { class: 'stat' }, label), h('input', { type: 'range', min: 0, max: 1, step: 0.001, value: log ? logBack(m[key], lo, hi) : m[key], oninput: e => { m[key] = log ? logMap(+e.target.value, lo, hi) : e.target.value; e.target.nextSibling.textContent = fmt(m[key]); sound(false); } }), h('span', { class: 'stat' }, fmt(m[key]))));
        if (m.type === 'osc') {
          box.append(h('div', { class: 'row' }, ...Object.entries(WAVES).map(([w, n]) => h('button', { type: 'button', class: m.wave === w ? 'on' : '', onclick: () => { m.wave = w; draw(); } }, n))));
          sl('Výška', 'freq', 40, 1200, v => `${Math.round(v)} Hz`);
        }
        if (m.type === 'lfo') sl('Rychlost', 'rate', 0.05, 12, v => `${v.toFixed(2).replace('.', ',')} Hz`);
        if (m.type === 'filtr') sl('Otevření', 'cutoff', 120, 8000, v => `${Math.round(v)} Hz`);
        const row = h('div', { class: 'row' });
        if (p.in) row.append(h('button', { type: 'button', class: 'in', onclick: () => link(m, 'in') }, '◀ vstup'));
        if (p.mod) row.append(h('button', { type: 'button', onclick: () => link(m, 'mod') }, '◀ mod'));
        if (p.out) row.append(h('button', { type: 'button', class: pick === m.id ? 'on' : '', onclick: () => { pick = pick === m.id ? null : m.id; draw(); } }, 'Výstup ▶'));
        box.append(row);
        return box;
      }));
      const name = id => LABEL[modules.find(m => m.id === id).type];
      cables.replaceChildren(h('strong', {}, 'Zapojení: '), ...(wires.length ? wires.map((w, i) => h('button', { type: 'button', onclick: () => { wires.splice(i, 1); sound(false); draw(); } }, `${name(w.from)} → ${name(w.to)}${w.port === 'mod' ? ' (mod)' : ''} ✕`)) : ['zatím nic']));
    }

    function link(m, port) {
      if (!pick || pick === m.id) return;
      wires = wires.filter(w => !(w.to === m.id && w.port === port));
      wires.push({ from: pick, to: m.id, port });
      pick = null; sound(false); draw();
    }

    function check() {
      const L = LEVELS[level], fails = L.check(describe(modules, wires)).filter(Boolean);
      if (fails.length) { verdict.textContent = fails[0]; return; }
      verdict.textContent = 'Sedí. Zvuk odpovídá cíli.';
      if (!saved.done.includes(level)) saved.done.push(level);
      saved.level = Math.min(LEVELS.length - 1, level + 1); memo.save(saved);
    }

    host.append(info, rack, cables,
      h('div', { class: 'row' },
        h('button', { type: 'button', onclick: () => sound(true, true) }, '▶ Poslech cíle'),
        h('button', { type: 'button', onclick: () => sound(true) }, '▶ Poslech mého zvuku'),
        h('button', { type: 'button', onclick: () => sound(false) }, '■ Ticho'),
        h('button', { type: 'button', onclick: check }, 'Zkontrolovat')),
      verdict,
      h('div', { class: 'row' }, ...LEVELS.map((L, i) => h('button', { type: 'button', class: saved.done.includes(i) ? 'on' : '', onclick: () => { level = i; sound(false); start(); } }, `${i + 1}`)),
        h('span', { class: 'stat' }, 'Úrovně')));
    start();
    return () => sound(false);
  }
};
