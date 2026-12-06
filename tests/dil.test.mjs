import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Dil, CHAPTERS, LOCATIVE, GAP, plural, num, compass } from '../src/dil.js';
import { SHED_M } from '../src/cinema.js';

const require = createRequire(import.meta.url);
globalThis.window = globalThis;
globalThis.KZO = {};
require('../core/routes.js');
const route = globalThis.KZO.getRoute('olomouc-praha');

const sample = distM => ({
  routeId: 'olomouc-praha', routeName: 'Olomouc – Praha', points: route.points, tunnels: route.tunnels, lengthM: route.lengthM,
  distM, onRoute: true, stationary: false, speedKmh: 130, inTunnel: false, sunAlt: 12.34, sunAz: 200, weather: { kind: 'clear', tempC: 14.2, source: 'live' },
  ridge: { az: 95, alt: 2.6 }, antipode: { lat: -49.6, lon: -162.7, chord: 12742, onLand: false, sun: -20 }
});

/** Projede celou trať rychlostí 130 km/h a zapíše, co kdy zaznělo. */
function ride(options = {}) {
  const dil = new Dil(), lines = [], v = 130 / 3.6;
  for (let t = 0, d = options.from ?? 0; d < route.lengthM; t += 0.5, d += v * 0.5) {
    const line = dil.pick(0.5, { ...sample(d), ...options.over }, false);
    if (line) { dil.confirm(line); lines.push({ ...line, distM: d, t }); }
  }
  return lines;
}

test('česká čísla a skloňování', () => {
  assert.equal(plural(1, 'minutu', 'minuty', 'minut'), 'minutu');
  assert.equal(plural(3, 'minutu', 'minuty', 'minut'), 'minuty');
  assert.equal(plural(11, 'minutu', 'minuty', 'minut'), 'minut');
  assert.equal(num(2.5, 1), '2,5');
  assert.equal(num(3, 1), '3');
  assert.equal(compass(95), 'východ');
  assert.equal(compass(359), 'sever');
});

test('všechny zastávky trati mají 6. pád', () => {
  for (const p of route.points.filter((p, k) => p.stop && k > 0 && k < route.points.length - 1)) assert.ok(LOCATIVE[p.name], p.name);
});

test('díl má začátek, tunely, rozvodí a konec v pořadí trati', () => {
  const lines = ride(), ids = lines.map(l => l.id);
  assert.equal(ids[0], 'uvod');
  assert.equal(ids.filter(i => i === 'tunel').length, 3);
  assert.equal(ids.filter(i => i === 'rozvodi').length, 1);
  assert.equal(ids.at(-1), 'zaver');
  for (const id of ['svetlo', 'hrebeny', 'rychlost', 'skrz']) assert.equal(ids.filter(i => i === id).length, 1, id);
  assert.equal(ids.filter(i => i === 'stanice').length, 4);
  assert.ok(lines.every((l, i) => i === 0 || l.distM >= lines[i - 1].distM));
});

test('mezi větami je ticho, jen tunel a rozvodí smějí přeskočit', () => {
  const lines = ride();
  lines.forEach((l, i) => {
    if (i && !['tunel', 'rozvodi'].includes(l.id)) assert.ok(l.t - lines[i - 1].t >= GAP - 0.01, `${l.id} po ${lines[i - 1].id}`);
  });
});

test('tunel se ohlásí před vjezdem a rozvodí těsně před přejezdem', () => {
  const lines = ride();
  for (const t of route.tunnels) {
    const l = lines.find(l => l.id === 'tunel' && l.tunnel.name === t.name);
    assert.ok(l && l.distM < t.startM && t.startM - l.distM < 1000, t.name);
  }
  const shed = lines.find(l => l.id === 'rozvodi');
  assert.ok(Math.abs(shed.distM - SHED_M) < 800);
});

test('věty nesou naměřená čísla, ne vymyšlená', () => {
  const lines = ride(), text = id => lines.find(l => l.id === id).text;
  assert.match(text('uvod'), /Olomouc – Praha/);
  assert.match(text('uvod'), new RegExp(`${num(route.lengthM / 1000)} kilometr`));
  assert.match(text('svetlo'), /12,3° nad obzorem a míří na jih/);
  assert.match(text('hrebeny'), /2,6° nad obzor/);
  assert.match(text('rychlost'), /130 kilometrů za hodinu.*36 metrů za sekundu/);
  assert.match(text('skrz'), /12742 kilometrech|12742/);
  assert.match(text('skrz'), /oceán/);
  assert.ok(lines.every(l => !/undefined|NaN|\[object/.test(l.text)), 'v textu jsou chyby');
});

test('kdo se připojí uprostřed trati, dostane krátký vstup a nic z minulosti', () => {
  const lines = ride({ from: 100000 });
  assert.equal(lines[0].id, 'vstup');
  assert.ok(!lines.some(l => l.id === 'uvod'));
  assert.ok(!lines.some(l => l.id === 'tunel' && l.tunnel.startM < 100000));
});

test('mimo trať, na místě a při mluvení nic nezazní', () => {
  const dil = new Dil();
  assert.equal(dil.pick(1, { ...sample(500), stationary: true }), null);
  assert.equal(dil.pick(1, { ...sample(500), onRoute: false }), null);
  assert.equal(dil.pick(1, { ...sample(500), routeId: 'breclav-olomouc' }), null);
  assert.equal(dil.pick(1, sample(500), true), null);
  assert.ok(dil.pick(1, sample(500)));
});

test('v tichu bez události se připomene další stanice', () => {
  const dil = new Dil();
  for (const id of ['uvod', 'svetlo', 'hrebeny', 'rychlost', 'skrz']) dil.said.add(id);
  dil.quiet = 0;
  assert.equal(dil.pick(100, sample(20000)), null);
  const line = dil.pick(60, sample(20000));
  assert.equal(line.id, 'dalsi');
  assert.match(line.text, /Další stanice: Červenka/);
  dil.confirm(line);
  assert.equal(dil.pick(1, sample(20100)), null);
});

test('kapitoly mají jedinečná jména', () => {
  assert.equal(new Set(CHAPTERS.map(c => c.id)).size, CHAPTERS.length);
});
