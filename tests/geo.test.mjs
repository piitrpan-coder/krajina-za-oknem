import test from 'node:test';
import assert from 'node:assert/strict';
import { AZ_COUNT, DISTANCES, LAYER_EDGES, bearing, distanceKm, destination, through, exitPoint, elevationAngle, buildLayers, ringSample, heightAlong, tileAt, terrarium, reconcile, wrap, AZ_STEP, EYE_M, shiftLayers, offsetM } from '../src/geo.js';

const olomouc = { lat: 49.5938, lon: 17.2509 };
const near = (a, b, eps) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b} (±${eps})`);

test('azimut a vzdálenost Olomouc → Praha', () => {
  near(distanceKm(olomouc.lat, olomouc.lon, 50.083, 14.435), 209, 4);
  near(bearing(olomouc.lat, olomouc.lon, 50.083, 14.435), 287, 3);
});

test('destination je opakem azimutu a vzdálenosti', () => {
  const [lat, lon] = destination(olomouc.lat, olomouc.lon, 123, 250000);
  near(distanceKm(olomouc.lat, olomouc.lon, lat, lon), 250, 0.5);
  near(bearing(olomouc.lat, olomouc.lon, lat, lon), 123, 0.2);
});

test('pohled skrz Zemi se vrátí do stejného bodu', () => {
  const t = through(olomouc, -36.85, 174.76);
  assert.ok(t.alt < -75 && t.chord > 12500 && t.chord < 12742);
  const back = exitPoint(olomouc, t.az, t.alt);
  near(back.lat, -36.85, 0.01);
  near(wrap(back.lon - 174.76), 0, 0.01);
});

test('přímo pod nohama jsou protinožci', () => {
  const e = exitPoint(olomouc, 0, -90);
  near(e.lat, -olomouc.lat, 0.01);
  near(Math.abs(wrap(e.lon - olomouc.lon)), 180, 0.01);
});

test('zakřivení Země schová vzdálenou rovinu pod obzor', () => {
  assert.ok(elevationAngle(200, 200, 40000) < 0);
  assert.ok(elevationAngle(1500, 200, 40000) > 1.5);
});

test('vrstvy obzoru řadí kopec do správné vzdálenosti', () => {
  const heights = new Float32Array(AZ_COUNT * DISTANCES.length);
  const k = DISTANCES.findIndex(d => d > 10000);
  heights[45 * DISTANCES.length + k] = 1000;
  const layers = buildLayers(heights, 12);
  assert.equal(layers.length, LAYER_EDGES.length - 1);
  const hit = layers.findIndex(l => l[45] > 4);
  assert.ok(LAYER_EDGES[hit] <= DISTANCES[k] && DISTANCES[k] < LAYER_EDGES[hit + 1]);
  near(ringSample(layers[hit], 90), layers[hit][45], 1e-6);
  near(heightAlong(heights, 90, DISTANCES[k]), 1000, 1);
});

test('ringSample interpoluje i přes sever', () => {
  const ring = new Float32Array(AZ_COUNT);
  ring[0] = 2; ring[AZ_COUNT - 1] = 4;
  near(ringSample(ring, 359), 3, 1e-6);
  near(ringSample(ring, -1), 3, 1e-6);
});

test('dlaždice a výška z barvy', () => {
  const t = tileAt(olomouc.lat, olomouc.lon, 12);
  assert.deepEqual([t.x, t.y], [2244, 1396]);
  assert.equal(terrarium(128, 219, 0), 219);
});

test('falešná špička v podrobné dlaždici ustoupí hrubší úrovni', () => {
  assert.equal(reconcile(864, -1), -1);
  assert.equal(reconcile(56, 9), 9);
  assert.equal(reconcile(1480, 1410), 1480);
  assert.equal(reconcile(3612, 3340), 3612);
});

test('posunutý obzor: v místě výpočtu se shoduje, po popojetí se blízký svah přiblíží', () => {
  const n = DISTANCES.length, heights = new Float32Array(AZ_COUNT * n);
  // Hřbet 100 m vysoký ve vzdálenosti kolem 2 km přímo na severu
  for (let a = 0; a < AZ_COUNT; a++) for (let k = 0; k < n; k++) {
    const north = DISTANCES[k] * Math.cos(a * AZ_STEP * Math.PI / 180);
    heights[a * n + k] = 200 + 100 * Math.exp(-(((north - 2000) / 250) ** 2));
  }
  const sky = { heights, ground: 200 };
  const here = shiftLayers(sky, 0, 0), exact = buildLayers(heights, 200 + EYE_M);
  here.forEach((l, i) => l.forEach((v, a) => assert.ok(Math.abs(v - exact[i][a]) < 0.02, `${i}/${a}: ${v} × ${exact[i][a]}`)));
  const top = layers => Math.max(...layers.map(l => l[0]));
  const nearer = shiftLayers(sky, 0, 500), farther = shiftLayers(sky, 0, -500);
  assert.ok(top(nearer) > top(here) * 1.2 && top(farther) < top(here) * 0.9, [top(farther), top(here), top(nearer)].join());
  // Po sobě jdoucí malé posuny nesmí skákat
  let last = top(here);
  for (let m = 5; m <= 400; m += 5) { const v = top(shiftLayers(sky, 0, m)); assert.ok(Math.abs(v - last) < 0.15, `skok v ${m}: ${v - last}`); last = v; }
});

test('posun v metrech', () => {
  const [east, north] = offsetM(50, 15, 50.001, 15.001);
  assert.ok(Math.abs(north - 111.2) < 1 && Math.abs(east - 71.5) < 1, `${east} ${north}`);
});
