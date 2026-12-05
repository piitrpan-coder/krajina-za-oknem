// Výpočty mimo hlavní vlákno: výšky z dlaždic „Terrain Tiles“ (AWS Open Data) a pevniny.
import { DISTANCES, AZ_STEP, AZ_COUNT, RAD, destination, tileAt, terrarium, buildLayers, pointInRings, reconcile } from './geo.js';

const TILE_CACHE = 'kzo2-tiles';
const BASE = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/';
const memory = new Map(); // klíč -> Promise<Uint8ClampedArray>
const MEMORY_LIMIT = 120;

async function fetchTile(key) {
  const url = BASE + key + '.png';
  const cache = self.caches ? await caches.open(TILE_CACHE) : null;
  let res = cache && (await cache.match(url));
  if (!res) {
    res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    if (cache) await cache.put(url, res.clone()).catch(() => {});
  }
  const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const ctx = new OffscreenCanvas(256, 256).getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return ctx.getImageData(0, 0, 256, 256).data;
}

function tile(z, x, y) {
  const key = z + '/' + x + '/' + y;
  let p = memory.get(key);
  if (p) { memory.delete(key); memory.set(key, p); return p; }
  p = fetchTile(key);
  p.catch(() => memory.delete(key));
  memory.set(key, p);
  if (memory.size > MEMORY_LIMIT) memory.delete(memory.keys().next().value);
  return p;
}

const CHECK_ZOOM = 10;

/** Výšky s kontrolou podrobných dlaždic proti hrubším. */
async function elevations(points) {
  const finer = points.map((p, i) => (p[2] > CHECK_ZOOM ? i : -1)).filter(i => i >= 0);
  const all = await sample(points.concat(finer.map(i => [points[i][0], points[i][1], CHECK_ZOOM])));
  const out = all.slice(0, points.length);
  finer.forEach((i, k) => (out[i] = reconcile(out[i], all[points.length + k])));
  return out;
}

/** Hromadné čtení výšek: nejdřív stáhne potřebné dlaždice, pak vzorkuje bilineárně. */
async function sample(points) {
  const refs = points.map(([lat, lon, z]) => ({ z, ...tileAt(lat, lon, z) }));
  const needed = new Map();
  for (const r of refs) needed.set(r.z + '/' + r.x + '/' + r.y, r);
  const data = new Map();
  let failed = 0;
  await Promise.all([...needed].map(async ([key, r]) => {
    try { data.set(key, await tile(r.z, r.x, r.y)); } catch { failed++; }
  }));
  if (failed > needed.size / 4) throw new Error('Výšková data nejsou dostupná');
  const out = new Float32Array(points.length);
  refs.forEach((r, i) => {
    const px = data.get(r.z + '/' + r.x + '/' + r.y);
    if (!px) return;
    const x = Math.min(254.999, Math.max(0, r.px - 0.5)), y = Math.min(254.999, Math.max(0, r.py - 0.5));
    const x0 = x | 0, y0 = y | 0, u = x - x0, v = y - y0;
    const at = (cx, cy) => { const j = (cy * 256 + cx) * 4; return terrarium(px[j], px[j + 1], px[j + 2]); };
    out[i] = Math.max(0, (at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u) * (1 - v) + (at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u) * v);
  });
  return out;
}

const zoomFor = d => (d < 7000 ? 12 : d < 20000 ? 11 : 10);

async function skyline({ lat, lon }) {
  const points = [[lat, lon, 12]];
  for (let a = 0; a < AZ_COUNT; a++) {
    for (const d of DISTANCES) points.push([...destination(lat, lon, a * AZ_STEP, d), zoomFor(d)]);
  }
  const h = await elevations(points);
  const ground = h[0], heights = h.slice(1);
  // Oči o 12 m výš: trať bývá na náspu a nejbližší domy výškový model nezná
  const layers = buildLayers(heights, ground + 12);
  return { lat, lon, ground, heights, layers };
}

async function profile({ points }) {
  return { heights: await elevations(points.map(([lat, lon]) => [lat, lon, 11])) };
}

async function land() {
  const geo = await (await fetch(new URL('../assets/land.geojson', import.meta.url))).json();
  const rings = geo.features.flatMap(f => f.geometry.coordinates);
  const dots = [];
  for (let lat = -88.5; lat < 89; lat += 1.5) {
    const step = 1.5 / Math.max(0.12, Math.cos(lat * RAD));
    for (let lon = -180 + step / 2; lon < 180; lon += step) if (pointInRings(rings, lon, lat)) dots.push([lat, lon]);
  }
  const coast = rings.map(r => {
    const out = [];
    for (let i = 0; i < r.length - 1; i++) {
      const a = r[i], b = r[i + 1];
      if ((Math.abs(a[0]) > 179.9 && Math.abs(b[0]) > 179.9) || (a[1] < -89 && b[1] < -89)) { out.push(null); continue; }
      const n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / 2) || 1;
      for (let k = 0; k <= n; k++) out.push([a[1] + ((b[1] - a[1]) * k) / n, a[0] + ((b[0] - a[0]) * k) / n]);
    }
    return out;
  });
  return { dots, coast };
}

const JOBS = { skyline, profile, land };

self.onmessage = async ({ data }) => {
  const { id, job, args } = data;
  try {
    self.postMessage({ id, result: await JOBS[job](args || {}) });
  } catch (err) {
    self.postMessage({ id, error: String((err && err.message) || err) });
  }
};
