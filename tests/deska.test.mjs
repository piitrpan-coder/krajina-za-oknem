import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compose, shape, STYLES, SECONDS } from '../src/deska/composer.js';
import { composeJourney } from '../src/deska/journey.js';

const load = name => JSON.parse(fs.readFileSync(new URL(`../docs/v2/deska/${name}.json`, import.meta.url)));
const PLAYED = ['warm', 'glass', 'choir', 'seq', 'sub', 'kick', 'hat', 'click', 'drone', 'strike', 'signal', 'grain', 'lead', 'swell'];

for (const [id, style] of Object.entries(STYLES)) {
  test(`${style.name}: platné události, opakovatelné, variabilní`, () => {
    const data = load(style.data), piece = compose(data, id, 7);
    assert.ok(piece.events.length > 20);
    for (const e of piece.events) {
      assert.ok(PLAYED.includes(e.inst), e.inst);
      for (const v of [e.t, e.dur, e.vel, e.midi, e.pan, e.color]) assert.ok(Number.isFinite(v), JSON.stringify(e));
      assert.ok(e.t >= 0 && e.t < SECONDS && e.dur > 0 && e.vel >= 0 && e.vel <= 1 && Math.abs(e.pan) <= 1);
      assert.ok(e.midi >= 20 && e.midi <= 115, JSON.stringify(e));
    }
    assert.deepEqual(compose(data, id, 7).events, piece.events);
    assert.notDeepEqual(compose(data, id, 8).events, piece.events);
  });
}

test('v tunelu ztichnou bicí', () => {
  const piece = compose(load(STYLES.koleje.data), 'koleje');
  assert.equal(piece.tunnels.length, 3);
  for (const x of piece.tunnels) assert.equal(piece.events.filter(e => (e.inst === 'kick' || e.inst === 'hat') && e.t >= x.from && e.t < x.to).length, 0);
});

test('obzor se převádí na rozsah 0 až 1', () => {
  for (const v of shape(load('misto-vik'), 0.5, 11)) assert.ok(v >= 0 && v <= 1);
});

const trip = load('cesta-olomouc-trebova');
const pitched = e => !['kick', 'hat', 'click', 'swell'].includes(e.inst);

test('cesta: úseky na sebe navazují a styly se střídají', () => {
  const { sections, duration } = composeJourney(trip);
  assert.equal(sections[0].from, 0);
  assert.equal(sections.at(-1).to, duration);
  sections.slice(1).forEach((s, i) => assert.equal(s.from, sections[i].to));
  assert.ok(new Set(sections.map(s => s.style)).size === 4, sections.map(s => s.style).join());
});

test('cesta: všechny tóny sdílejí jednu řadu, za rozvodím posunutou', () => {
  const piece = composeJourney(trip), shed = piece.sections.find(s => s.watershed).from;
  const D = [2, 4, 6, 7, 9, 11, 1], G = D.map(n => (n + 5) % 12);
  for (const e of piece.events.filter(pitched)) {
    const section = piece.beds.findIndex(b => e.t >= b.start && e.t <= b.start + b.length);
    assert.ok(section >= 0);
    if (e.t < shed - 8) assert.ok(D.includes(e.midi % 12), `${e.inst} ${e.midi} v ${e.t}`);
    if (e.t > shed + 8) assert.ok(G.includes(e.midi % 12), `${e.inst} ${e.midi} v ${e.t}`);
  }
});

test('cesta: v každém přechodu znějí obě strany a nikde není díra', () => {
  const piece = composeJourney(trip);
  for (let t = 0; t < piece.duration - 5; t += 5) assert.ok(piece.events.some(e => pitched(e) && e.t <= t + 5 && e.t + e.dur >= t), `ticho v ${t}`);
});

test('cesta: volba rytmu', () => {
  const calm = composeJourney(trip, { rhythm: 0 }), full = composeJourney(trip, { rhythm: 2 });
  assert.equal(calm.events.filter(e => ['kick', 'hat', 'click'].includes(e.inst)).length, 0);
  assert.ok(!calm.sections.some(s => s.style === 'koleje'));
  assert.ok(full.events.some(e => e.inst === 'kick'));
});
