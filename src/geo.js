// Čistá geometrie bez závislosti na prohlížeči (sdílí ji aplikace, worker i testy).
export const RAD = Math.PI / 180;
export const EARTH_KM = 6371;
export const EARTH_M = 6371000;

export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const wrap = d => ((((d + 180) % 360) + 360) % 360) - 180;
export const norm = d => ((d % 360) + 360) % 360;

/** Vzdálenosti vzorků paprsku od pozorovatele v metrech. */
export const DISTANCES = (() => { const out = []; for (let d = 120; d < 48000; d *= 1.065) out.push(d); return out; })();
export const AZ_STEP = 2;
export const AZ_COUNT = 360 / AZ_STEP;

export function bearing(lat1, lon1, lat2, lon2) {
  const y = Math.sin((lon2 - lon1) * RAD) * Math.cos(lat2 * RAD);
  const x = Math.cos(lat1 * RAD) * Math.sin(lat2 * RAD) - Math.sin(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.cos((lon2 - lon1) * RAD);
  return norm(Math.atan2(y, x) / RAD);
}

export function centralAngle(lat1, lon1, lat2, lon2) {
  const h = Math.sin((lat2 - lat1) * RAD / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin((lon2 - lon1) * RAD / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const distanceKm = (a, b, c, d) => centralAngle(a, b, c, d) * EARTH_KM;

export function destination(lat, lon, az, metres) {
  const s = metres / EARTH_M, p = lat * RAD, t = az * RAD;
  const p2 = Math.asin(Math.sin(p) * Math.cos(s) + Math.cos(p) * Math.sin(s) * Math.cos(t));
  const l2 = lon * RAD + Math.atan2(Math.sin(t) * Math.sin(s) * Math.cos(p), Math.cos(s) - Math.sin(p) * Math.sin(p2));
  return [p2 / RAD, wrap(l2 / RAD)];
}

/** Přímka skrz planetu: kam se dívat, abych mířil na dané místo povrchu. */
export function through(o, lat, lon) {
  const sigma = centralAngle(o.lat, o.lon, lat, lon);
  return { az: bearing(o.lat, o.lon, lat, lon), alt: -sigma / 2 / RAD, chord: 2 * EARTH_KM * Math.sin(sigma / 2) };
}

/** Opačně: který bod povrchu leží na paprsku mířícím pod obzor. */
export function exitPoint(o, az, alt) {
  const sigma = -2 * Math.min(0, alt) * RAD;
  const [lat, lon] = destination(o.lat, o.lon, az, sigma * EARTH_M);
  return { lat, lon, chord: 2 * EARTH_KM * Math.sin(sigma / 2) };
}

/** Úhel nad obzorem se zakřivením Země a běžnou refrakcí. */
export function elevationAngle(height, eye, d) {
  return Math.atan2(height - eye - 0.87 * d * d / (2 * EARTH_M), d) / RAD;
}

/** Hranice vrstev obrazu (od nejbližší). */
export const LAYER_EDGES = [0, 500, 900, 1500, 2400, 3800, 6000, 9500, 15000, 23000, 34000, 48001];

/** Z matice výšek [azimut][vzdálenost] udělá obzor po vrstvách. */
export function buildLayers(heights, eye) {
  const n = DISTANCES.length;
  return LAYER_EDGES.slice(0, -1).map((from, l) => {
    const to = LAYER_EDGES[l + 1], out = new Float32Array(AZ_COUNT).fill(-30);
    for (let a = 0; a < AZ_COUNT; a++) {
      for (let k = 0; k < n; k++) {
        const d = DISTANCES[k];
        if (d < from || d >= to) continue;
        const ang = elevationAngle(heights[a * n + k], eye, d);
        if (ang > out[a]) out[a] = ang;
      }
    }
    return out;
  });
}

const STEP_LOG = Math.log(1.065);
const LAYER_OF = DISTANCES.map(d => LAYER_EDGES.findIndex(e => e > d) - 1);
export const EYE_M = 12; // oči o něco výš: trať bývá na náspu a nejbližší domy výškový model nezná

/**
 * Obzor viděný z místa posunutého o (east, north) metrů od bodu výpočtu. Převzorkuje
 * známé výšky, takže blízké hřebeny ubíhají rychle a vzdálené skoro stojí, i se zakrýváním.
 */
export function shiftLayers(sky, east, north) {
  const { heights, ground } = sky, n = DISTANCES.length, first = DISTANCES[0];
  const height = (x, y) => {
    const r = Math.hypot(x, y), f = norm(Math.atan2(x, y) / RAD) / AZ_STEP, i = Math.floor(f), u = f - i;
    const a = (i % AZ_COUNT) * n, b = ((i + 1) % AZ_COUNT) * n;
    if (r <= first) return mix(ground, mix(heights[a], heights[b], u), r / first);
    const k = Math.min(n - 2, Math.floor(Math.log(r / first) / STEP_LOG));
    const t = Math.min(1, (r - DISTANCES[k]) / (DISTANCES[k + 1] - DISTANCES[k]));
    return mix(mix(heights[a + k], heights[a + k + 1], t), mix(heights[b + k], heights[b + k + 1], t), u);
  };
  const eye = height(east, north) + EYE_M;
  const layers = LAYER_EDGES.slice(0, -1).map(() => new Float32Array(AZ_COUNT).fill(-30));
  for (let a = 0; a < AZ_COUNT; a++) {
    const sin = Math.sin(a * AZ_STEP * RAD), cos = Math.cos(a * AZ_STEP * RAD);
    for (let k = 0; k < n; k++) {
      const d = DISTANCES[k], angle = elevationAngle(height(east + d * sin, north + d * cos), eye, d), out = layers[LAYER_OF[k]];
      if (angle > out[a]) out[a] = angle;
    }
  }
  return layers;
}

/** Posun v metrech na východ a na sever mezi dvěma blízkými body. */
export const offsetM = (lat0, lon0, lat, lon) => [wrap(lon - lon0) * RAD * EARTH_M * Math.cos(lat0 * RAD), (lat - lat0) * RAD * EARTH_M];

/** Lineární interpolace v kruhovém poli po AZ_STEP stupních. */
export function ringSample(arr, az) {
  const f = norm(az) / AZ_STEP, i = Math.floor(f), t = f - i;
  return mix(arr[i % AZ_COUNT], arr[(i + 1) % AZ_COUNT], t);
}

/** Výška terénu ve směru az a vzdálenosti d (m). */
export function heightAlong(heights, az, d) {
  const a = Math.round(norm(az) / AZ_STEP) % AZ_COUNT, n = DISTANCES.length;
  if (d <= DISTANCES[0]) return heights[a * n];
  let k = 1;
  while (k < n - 1 && DISTANCES[k] < d) k++;
  const t = clamp((d - DISTANCES[k - 1]) / (DISTANCES[k] - DISTANCES[k - 1]));
  return mix(heights[a * n + k - 1], heights[a * n + k], t);
}

/** Dlaždice a pixel (Web Mercator) pro daný bod. */
export function tileAt(lat, lon, z) {
  const n = 2 ** z, fx = (norm(lon + 180) / 360) * n;
  const fy = clamp((1 - Math.asinh(Math.tan(clamp(lat, -85, 85) * RAD)) / Math.PI) / 2, 0, 0.999999) * n;
  return { x: Math.floor(fx) % n, y: Math.floor(fy), px: (fx % 1) * 256, py: (fy % 1) * 256 };
}

export const terrarium = (r, g, b) => r * 256 + g + b / 256 - 32768;

/**
 * Podrobné dlaždice mají místy (hlavně u islandského pobřeží) falešné stovkové skvrny ve vodě.
 * Když se výrazně rozejdou s hrubší úrovní, platí ta hrubší.
 */
export const reconcile = (fine, coarse) => (Math.abs(fine - coarse) > Math.max(30, 0.15 * Math.abs(coarse)) ? coarse : fine);

export function pointInRings(rings, lon, lat) {
  let inside = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      if ((r[i][1] > lat) !== (r[j][1] > lat) && lon < ((r[j][0] - r[i][0]) * (lat - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
    }
  }
  return inside;
}
