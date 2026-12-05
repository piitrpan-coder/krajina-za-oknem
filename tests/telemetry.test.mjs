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

// Napodobená poloha: hodiny i měření řídí zkouška
function riding() {
  const real = Date.now;
  let clock = real();
  Date.now = () => clock;
  const t = new KZO.Telemetry('olomouc-praha', 'gps');
  t.gps.active = true;
  const fix = (lat, lon, accuracy = 20, speed = null) => t.gps.onFix({ coords: { latitude: lat, longitude: lon, accuracy, speed, heading: null } });
  const wait = seconds => { let s; for (let i = 0; i < seconds * 10; i++) { clock += 100; s = t.update(0.1); } return s; };
  return { t, fix, wait, done: () => (Date.now = real) };
}

test('GPS bez polohy: stojíme na posledním známém místě', () => {
  const { t, wait, done } = riding();
  try { const s = wait(1); assert.ok(s.isStationary && s.speedKmh === 0 && s.mode === 'gps'); assert.equal(t.gps.hasFix, false); } finally { done(); }
});

test('GPS na místě: šum polohy obrazem nepohne', () => {
  const { fix, wait, done } = riding();
  try {
    fix(49.6, 17.25, 30);
    const first = wait(1);
    for (let i = 0; i < 60; i++) { fix(49.6 + Math.sin(i * 7) * 0.00025, 17.25 + Math.cos(i * 3) * 0.0003, 30 + (i % 4) * 10); wait(2); }
    const s = wait(1);
    assert.ok(s.isStationary);
    assert.deepEqual([s.lat, s.lon, s.speedKmh, s.heading], [first.lat, first.lon, 0, 180]);
  } finally { done(); }
});

test('GPS na cestě: jede, na zastávce stojí a po delší době jde o místo', () => {
  const { fix, wait, done } = riding();
  try {
    let lat = 49.6, s;
    fix(lat, 17.25, 15, 0);
    wait(2);
    for (let i = 0; i < 40; i++) { lat += 0.00027; fix(lat, 17.25, 15, 30); s = wait(1); }
    assert.ok(!s.isStationary && s.speedKmh > 80, String(s.speedKmh));
    assert.ok(Math.abs(s.lat - lat) < 1e-6);
    for (let i = 0; i < 40; i++) { fix(lat + (i % 2) * 0.00004, 17.25, 15, 0); s = wait(1); }
    assert.ok(!s.isStationary && s.speedKmh < 1, 'zastávka patří k cestě');
    const held = s.lat;
    fix(lat + 0.0001, 17.2501, 20, 0);
    assert.equal(wait(5).lat, held);
    s = wait(320);
    assert.ok(s.isStationary);
  } finally { done(); }
});

test('GPS bez údaje o rychlosti se rozjede podle posunu', () => {
  const { fix, wait, done } = riding();
  try {
    let lat = 49.6, s;
    fix(lat, 17.25, 25);
    for (let i = 0; i < 20; i++) { lat += 0.00025; wait(1); fix(lat, 17.25, 25); }
    s = wait(1);
    assert.ok(!s.isStationary && s.speedKmh > 20);
  } finally { done(); }
});

test('hrubá poloha poslouží, dokud není přesná', () => {
  const { fix, wait, done } = riding();
  try {
    fix(50.08, 14.43, 1500);
    assert.equal(wait(1).lat, 50.08);
    fix(50.09, 14.44, 25);
    assert.equal(wait(1).lat, 50.09);
    fix(50.2, 14.6, 900);
    assert.equal(wait(1).lat, 50.09);
  } finally { done(); }
});
