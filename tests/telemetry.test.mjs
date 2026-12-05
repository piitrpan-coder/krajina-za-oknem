import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.fetch = () => Promise.reject(new Error('bez sítě'));
for (const f of ['bus', 'sun', 'routes', 'telemetry']) await import(`../core/${f}.js`);
const KZO = globalThis.KZO;

const run = (t, seconds) => { let s; for (let i = 0; i < seconds * 10; i++) s = t.update(0.1); return s; };

test('jízda nanečisto postupuje po trati', () => {
  const t = new KZO.Telemetry('olomouc-praha', 'sim');
  const start = t.update(0.1).distM;
  assert.ok(run(t, 10).distM > start + 100);
});

test('pozastavená jízda stojí a po spuštění pokračuje', () => {
  const t = new KZO.Telemetry('olomouc-praha', 'sim');
  const before = run(t, 2);
  t.physics.paused = true;
  const paused = run(t, 5);
  assert.equal(paused.distM, before.distM);
  assert.equal(paused.speedKmh, 0);
  t.physics.paused = false;
  const after = run(t, 2);
  assert.ok(after.distM > paused.distM && after.speedKmh > 50);
});

test('na místě se stojí a poloha odpovídá výběru', () => {
  const t = new KZO.Telemetry('olomouc-praha', 'place', 'praha');
  const s = t.update(0.1);
  assert.ok(s.isStationary);
  assert.equal(s.place.name, 'Praha');
  assert.equal(s.speedKmh, 0);
});
