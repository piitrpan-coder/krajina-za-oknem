import test from 'node:test';
import assert from 'node:assert/strict';
import { arcLevel, lifted, gate, CYCLE, FLOOR } from '../src/deska/arc.js';
import { Director, liveData } from '../src/deska/endless.js';
import { isDrum } from '../src/deska/journey.js';

const layers = [Array.from({ length: 180 }, (_, i) => 3 + 3 * Math.sin(i / 17))];
const ground = liveData({ layers, az: 90, lat: 49.6, lon: 17.2, speedKmh: 120 });
const sky = { weather: 'clear', sunAlt: 20, speedKmh: 120, stationary: false, rough: ground.rough, tunnel: false, shift: 0, data: ground.data, blank: false };

test('oblouk začíná tiše, vrcholí a zase se rozpouští', () => {
  const at = f => arcLevel(f * CYCLE);
  const samples = Array.from({ length: 200 }, (_, i) => arcLevel(i * CYCLE / 200));
  assert.ok(at(0) < 0.2, String(at(0)));
  assert.ok(Math.max(...samples) > 0.99);
  assert.ok(Math.min(...samples) >= FLOOR - 1e-9);
  const peak = samples.indexOf(Math.max(...samples));
  assert.ok(peak > 40 && peak < 160);
  assert.ok(Math.abs(arcLevel(0) - arcLevel(CYCLE)) < 1e-9, 'oblouk se musí uzavřít');
  for (let i = 1; i < 2000; i++) assert.ok(Math.abs(arcLevel(i * 0.3) - arcLevel((i - 1) * 0.3)) < 0.03, 'bez skoků');
});

test('terén zvedá, ale neutlumí', () => {
  for (const l of [0.12, 0.5, 1]) { assert.ok(lifted(l, 0.2) >= l); assert.ok(lifted(l, 0.2) <= 1); }
  assert.equal(lifted(0.4, 0), 0.4);
});

test('hradlo: podklad zůstává, bicí a ozdoby přibývají s obloukem', () => {
  const note = inst => ({ inst, t: 12.3, midi: 60, pan: 0.2 });
  assert.ok(gate(note('drone'), 0.12) > 0.7);
  assert.equal(gate(note('kick'), 0.2), 0);
  assert.ok(gate(note('kick'), 0.5) > 0);
  assert.equal(gate(note('hat'), 0.5), 0);
  assert.ok(gate(note('hat'), 0.9) > 0);
  const many = level => Array.from({ length: 400 }, (_, i) => gate({ inst: 'glass', t: i * 0.37, midi: 50 + (i % 24), pan: 0 }, level)).filter(Boolean).length;
  assert.ok(many(0.12) < many(0.6) && many(0.6) < many(1));
  assert.equal(many(1), 400);
  assert.equal(gate(note('glass'), 0.3), gate(note('glass'), 0.3), 'deterministické');
});

test('Director: ticho na začátku je řidší než vrchol, ale nikdy prázdné', () => {
  const calm = { ...sky, rough: 1.2 }, director = new Director({ seed: 3 }), counts = { quiet: 0, peak: 0, qDrums: 0, pDrums: 0 };
  for (let now = 0; now < CYCLE; now += 0.5) {
    director.advance(now, calm);
    for (const e of director.take(now + 3)) {
      const w = arcLevel(e.t) < 0.3 ? 'quiet' : arcLevel(e.t) > 0.9 ? 'peak' : null;
      if (!w) continue;
      counts[w]++;
      if (isDrum(e)) counts[w === 'quiet' ? 'qDrums' : 'pDrums']++;
    }
  }
  assert.ok(counts.quiet > 0, 'i v tichu něco zní');
  assert.ok(counts.peak > counts.quiet, JSON.stringify(counts));
  assert.equal(counts.qDrums, 0, 'v tichu bez bicích');
  assert.ok(counts.pDrums > 0);
});

test('členitý obzor a tunel zvedají úroveň', () => {
  const d = new Director({ seed: 3 });
  for (let n = 0; n < 200; n++) d.advance(n * 0.2, { ...sky, rough: 8, tunnel: true });
  assert.ok(d.lift > 0.25, String(d.lift));
  assert.ok(d.level(0) > arcLevel(0));
});
