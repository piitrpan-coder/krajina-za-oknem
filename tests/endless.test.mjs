import test from 'node:test';
import assert from 'node:assert/strict';
import { Director, wishLive, liveData, GRID, STRIDE, OVER } from '../src/deska/endless.js';
import { isDrum } from '../src/deska/journey.js';

const AZ = 360;
const layers = [Array.from({ length: AZ * 2 }, (_, i) => 3 + 3 * Math.sin(i / 17))];
const ground = liveData({ layers, az: 90, lat: 49.6, lon: 17.2, speedKmh: 120 });
const sky = over => ({ weather: 'clear', sunAlt: 20, speedKmh: 120, stationary: false, rough: ground.rough, tunnel: false, shift: 0, data: ground.data, blank: false, ...over });

/** Odehraje dirigenta po půlvteřinách; conditions se mohou měnit v čase. */
function run(seconds, conditions, options) {
  const director = new Director({ seed: 3, ...options }), events = [], styles = [], starts = [];
  for (let now = 0; now < seconds; now += 0.5) {
    director.advance(now, conditions(now));
    const s = director.section;
    if (starts.at(-1)?.start !== s.start) starts.push({ ...s });
    for (const e of director.take(now + 3)) events.push({ ...e, taken: now });
    styles.push(director.styleAt(now));
  }
  return { director, events, styles, starts };
}

const pitched = e => !isDrum(e) && e.inst !== 'swell';

test('volba stylu podle podmínek', () => {
  assert.equal(wishLive(sky(), 2), 'koleje');
  assert.equal(wishLive(sky({ weather: 'rain' }), 2), 'mlha');
  assert.equal(wishLive(sky({ sunAlt: -12 }), 2), 'hlubina');
  assert.equal(wishLive(sky({ stationary: true }), 2), 'smycky');
  assert.equal(wishLive(sky({ speedKmh: 25 }), 2), 'smycky');
  assert.equal(wishLive(sky({ speedKmh: 25 }), 2, 'koleje'), 'koleje');
  assert.equal(wishLive(sky(), 0), 'smycky');
  assert.equal(wishLive(sky({ rough: undefined }), 2), 'koleje');
});

test('data z obzoru mají tvar, který skladatelé čekají', () => {
  assert.equal(ground.data.points.length, 9);
  assert.ok(ground.data.points.every(p => p.horizon.length === 31 && p.horizon.every(Number.isFinite)));
  assert.ok(ground.rough > 1);
  assert.equal(liveData({ layers: null, az: 0, lat: 0, lon: 0, speedKmh: 0 }).rough, undefined);
});

for (const [name, over] of Object.entries({ Koleje: {}, Smyčky: { stationary: true, speedKmh: 0 }, Mlha: { weather: 'rain' }, Hlubina: { sunAlt: -20 } })) {
  test(`${name}: dvacet minut bez díry a bez opakování událostí`, () => {
    const { events, starts } = run(1200, () => sky(over));
    for (let t = 15; t < 1190; t += 5) assert.ok(events.some(e => pitched(e) && e.t <= t + 5 && e.t + e.dur >= t), `ticho v ${t}`);
    const seen = new Set();
    for (const e of events) {
      const key = `${e.inst} ${e.t.toFixed(3)} ${e.midi} ${e.pan.toFixed(3)}`;
      // Při novém nápadu se starý a nový krátce překrývají, jinde se nic nesmí zdvojit
      const crossing = starts.some(s => s.run === 1 && e.t >= s.start && e.t < s.start + OVER);
      assert.ok(crossing || !seen.has(key), `dvakrát ${key}`);
      seen.add(key);
      assert.ok(e.t >= e.taken - 0.6, `pozdě: ${key} vydáno v ${e.taken}`);
      assert.ok(e.vel > 0 && e.vel <= 1 && Number.isFinite(e.dur) && e.dur > 0);
    }
    for (const s of starts) assert.ok(Math.abs(s.start / GRID - Math.round(s.start / GRID)) < 1e-6);
    assert.ok(new Set(starts.map(s => s.seed)).size >= 3, 'po čase přijde nový nápad');
    assert.ok(starts.some(s => s.run === 4));
  });
}

test('navazující úsek drží puls i na švu', () => {
  const { events, starts } = run(200, () => sky());
  assert.equal(starts[1].runStart, 0);
  const kicks = events.filter(e => e.inst === 'kick' && e.t > STRIDE - 10 && e.t < STRIDE + 10).map(e => e.t);
  kicks.slice(1).forEach((t, i) => assert.ok(Math.abs(t - kicks[i] - 60 / 108) < 1e-6, `mezera ${t - kicks[i]}`));
});

test('změna počasí přeruší styl dřív, ale ne okamžitě', () => {
  const { starts, styles } = run(150, now => sky({ weather: now >= 60 ? 'rain' : 'clear' }));
  const change = starts.find(s => s.style === 'mlha');
  assert.ok(change.start >= 70 && change.start <= 80, String(change.start));
  assert.equal(styles[2 * 65], 'koleje');
  assert.equal(styles.at(-1), 'mlha');
});

test('krátký výkyv styl nezmění', () => {
  const { starts } = run(90, now => sky({ speedKmh: now >= 25 && now < 29 ? 0 : 120 }));
  assert.ok(starts.every(s => s.style === 'koleje'));
});

test('přechod: staré odeznívá v přesahu a pak mlčí', () => {
  const { events, starts } = run(150, now => sky({ weather: now >= 60 ? 'rain' : 'clear' }));
  const at = starts.find(s => s.style === 'mlha').start;
  assert.ok(events.some(e => e.inst === 'seq' && e.t > at && e.t < at + OVER));
  assert.ok(!events.some(e => e.inst === 'seq' && e.t >= at + OVER));
});

test('bez bicích: žádný kopák ani činely', () => {
  for (const over of [{}, { weather: 'rain' }]) assert.equal(run(200, () => sky(over), { rhythm: 0 }).events.filter(isDrum).length, 0);
});

test('tunel ztiší bicí a přinese prodlevu', () => {
  const { events } = run(90, now => sky({ tunnel: now >= 50 && now < 62 }));
  assert.equal(events.filter(e => isDrum(e) && e.t > 54 && e.t < 62).length, 0);
  assert.ok(events.some(e => e.inst === 'drone' && e.t > 50 && e.t < 51));
  assert.ok(events.some(e => isDrum(e) && e.t > 66));
});

test('rozvodí změní tóninu', () => {
  const { events, starts } = run(150, now => sky({ shift: now >= 60 ? 5 : 0 }));
  const at = starts.find(s => s.shift === 5).start;
  const G = [7, 9, 11, 0, 2, 4, 6];
  for (const e of events.filter(e => pitched(e) && e.t > at + OVER)) assert.ok(G.includes(e.midi % 12), `${e.inst} ${e.midi}`);
});

test('prázdná krajina se po načtení brzy nahradí skutečnou', () => {
  const { starts } = run(40, now => sky({ blank: now < 3 }));
  assert.ok(starts[1].start <= 20 && !starts[1].blank, JSON.stringify(starts[1]));
});
