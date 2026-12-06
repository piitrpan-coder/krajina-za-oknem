import test from 'node:test';
import assert from 'node:assert/strict';
import { Cinema, REELS, SHED_M, peakAz, openOffset, eventFor, newLook, blendLook } from '../src/cinema.js';
import { GRID } from '../src/deska/endless.js';
import { wrap } from '../src/geo.js';

const hill = Array.from({ length: 180 }, (_, i) => (Math.abs(i * 2 - 200) < 3 ? 8 : 1)); // krok po 2°
const tunnels = [{ name: 'Zkušební tunel', startM: 5000, endM: 5450 }];
const view = over => ({ style: 'koleje', base: 90, heading: 180, side: -1, stationary: false, layers: [hill], onRoute: true, speedKmh: 108, distM: 0, routeId: 'olomouc-praha', tunnels: [], sunAlt: 25, sunAz: 200, cloud: 10, ...over });

function run(seconds, input, options) {
  const cinema = new Cinema(options), frames = [], cuts = [];
  let name = null;
  for (let t = 0; t < seconds; t += 0.1) {
    const f = cinema.update(0.1, { beat: t, ...input(t) });
    frames.push({ ...f, t });
    if (f.name !== name) { cuts.push({ ...f, t }); name = f.name; }
  }
  return { cinema, frames, cuts };
}

test('záběry se střídají na hranicích taktů a mají platné hodnoty', () => {
  const { frames, cuts } = run(600, () => view());
  for (const f of frames) assert.ok([f.depth, f.az, f.zoom].every(Number.isFinite) && Math.abs(f.depth) <= 1 && f.zoom >= 1 && f.zoom <= 2);
  assert.deepEqual([...new Set(cuts.map(c => c.name))].sort(), REELS.koleje.map(s => s.name).sort());
  for (const c of cuts.slice(1)) assert.ok(c.t % GRID < 0.11 || GRID - (c.t % GRID) < 0.11, `střih mimo takt v ${c.t}`);
  cuts.slice(1).forEach((c, i) => assert.ok(c.t - cuts[i].t > 6 && c.t - cuts[i].t < 7 * GRID));
});

test('nový styl přinese své záběry brzy, ale ne okamžitě', () => {
  const { cuts } = run(60, t => view({ style: t > 21 ? 'hlubina' : 'koleje' }));
  const first = cuts.find(c => REELS.hlubina.some(s => s.name === c.name && c.t > 21));
  assert.ok(first.t > 21 && first.t <= 21 + 2 * GRID, String(first.t));
});

test('blížící se tunel dostane řez s popiskem a drží se do výjezdu', () => {
  const { frames } = run(240, t => view({ tunnels, distM: t * 30 }));
  const inside = frames.filter(f => f.t * 30 >= 5000 && f.t * 30 <= 5450);
  assert.ok(inside.every(f => f.name === 'tunel' && f.depth === 0.31), [...new Set(inside.map(f => f.name))].join());
  assert.equal(frames.filter(f => f.caption === 'Blíží se Zkušební tunel').length, 1);
});

test('rozvodí a nízké slunce', () => {
  assert.equal(eventFor(view({ distM: SHED_M - 300 })).id, 'rozvodí');
  assert.equal(eventFor(view({ distM: SHED_M - 300, routeId: 'jina' })), null);
  assert.equal(eventFor(view({ sunAlt: 2 })).id, 'slunce');
  assert.equal(eventFor(view({ sunAlt: 2, cloud: 95 })), null);
  assert.equal(eventFor(view({ tunnels, distM: 4900, stationary: true })), null);
  const { cuts } = run(200, () => view({ sunAlt: 2 }));
  const sun = cuts.filter(c => c.name === 'slunce');
  assert.equal(sun.length, 1, 'slunce se neopakuje hned');
  assert.ok(Math.abs(wrap(sun[0].az - 200)) < 1);
});

test('kamera najde nejvyšší hřeben', () => {
  assert.ok(Math.abs(wrap(peakAz([hill], 150) - 200)) <= 4);
});

test('pohled vpřed uhne blízkému svahu', () => {
  const wall = Array.from({ length: 180 }, (_, i) => (i * 2 >= 90 && i * 2 <= 130 ? 12 : 0));
  assert.ok(openOffset([wall], 100) <= -25);
  assert.equal(openOffset([wall], 250), 0);
});

test('bez dat o terénu se vrchol přeskočí', () => {
  const { cuts } = run(200, () => view({ layers: null, style: 'mlha' }));
  assert.ok(!cuts.some(c => c.name === 'blizko'));
});

test('omezený pohyb: kamera stojí a záběry se jen prolínají', () => {
  const { frames, cuts } = run(120, () => view(), { still: true });
  assert.ok(frames.every(f => f.zoom === 1));
  assert.ok(cuts.slice(1).every(c => c.cut));
});

test('světlo stylu se prolíná', () => {
  const look = newLook();
  blendLook(look, 'mlha', 5);
  assert.equal(look.mlha, 0.5);
  blendLook(look, 'koleje', 2);
  assert.ok(look.mlha < 0.5 && look.koleje > 0);
  blendLook(look, null, 60);
  assert.ok(Object.values(look).every(v => v === 0));
});

test('stanice, počasí a východ či západ Slunce mají vlastní scény', () => {
  const points = [{ name: 'Start', stop: true, distM: 0 }, { name: 'Zábřeh', stop: true, distM: 8000 }, { name: 'Cíl', stop: true, distM: 20000 }];
  assert.equal(eventFor(view({ points, distM: 7800, sunAlt: 30 })).id, 'stanice Zábřeh');
  assert.equal(eventFor(view({ points, distM: 7800, sunAlt: 30 })).caption, 'Zábřeh');
  assert.equal(eventFor(view({ points, distM: 5000, sunAlt: 30 })), null);
  assert.equal(eventFor(view({ points, distM: 0, sunAlt: 30 })), null, 'z výchozí stanice se nic nehlásí');
  assert.equal(eventFor(view({ points, distM: 7800, sunAlt: 30, onRoute: false })), null);
  assert.equal(eventFor(view({ weather: 'fog', sunAlt: 30 })).caption, 'Mlha nad krajem');
  assert.equal(eventFor(view({ weather: 'rain', sunAlt: 30 })).id, 'počasí rain');
  assert.equal(eventFor(view({ weather: 'clear', sunAlt: 30 })), null);
  assert.equal(eventFor(view({ sunAlt: 2, morning: true })).caption, 'Slunce vychází');
  assert.equal(eventFor(view({ sunAlt: 2, morning: false })).caption, 'Slunce zapadá');
  // tunel má přednost před počasím
  assert.equal(eventFor(view({ tunnels, distM: 4900, weather: 'fog' })).id, 'tunel Zkušební tunel');
});

test('scéna s počasím se neopakuje hned a nahradí běžný záběr jen jednou', () => {
  const { cuts } = run(300, () => view({ weather: 'rain', sunAlt: 30 }));
  assert.equal(cuts.filter(c => c.caption === 'Prší').length, 1);
});
