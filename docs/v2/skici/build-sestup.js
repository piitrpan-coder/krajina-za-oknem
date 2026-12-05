#!/usr/bin/env node
// Data pro sestup.html: obzor každé 4 km podél trasy a pevniny Natural Earth (public domain).
const fs = require('fs'), path = require('path');
const { elevation } = require('./tiles.js');
const routes = require('../../../core/routes.js');
const RAD = Math.PI / 180, R = 6371000;

function dest(lat, lon, az, d) {
  const a = d / R, p = lat * RAD, t = az * RAD;
  const p2 = Math.asin(Math.sin(p) * Math.cos(a) + Math.cos(p) * Math.sin(a) * Math.cos(t));
  const l2 = lon * RAD + Math.atan2(Math.sin(t) * Math.sin(a) * Math.cos(p), Math.cos(a) - Math.sin(p) * Math.sin(p2));
  return [p2 / RAD, l2 / RAD];
}

const BANDS = [[0, 1500], [1500, 5000], [5000, 15000], [15000, 45000]];
async function skyline(lat, lon) {
  const dists = []; for (let d = 150; d < 45000; d *= 1.07) dists.push(d);
  const eye = (await elevation([lat, lon], 12)) + 12;
  const bands = BANDS.map(() => []);
  for (let az = 0; az < 360; az += 2) {
    const h = await Promise.all(dists.map(d => elevation(dest(lat, lon, az, d), d < 8000 ? 12 : 10)));
    const ang = h.map((v, k) => Math.atan2(v - eye - 0.87 * dists[k] ** 2 / (2 * R), dists[k]) / RAD);
    BANDS.forEach(([a, b], i) => bands[i].push(+Math.max(-20, ...ang.filter((_, k) => dists[k] >= a && dists[k] < b)).toFixed(2)));
  }
  return bands;
}

function land() {
  const geo = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../assets/land.geojson'), 'utf8'));
  const rings = geo.features.flatMap(f => f.geometry.coordinates);
  const inside = (lon, lat) => {
    let c = false;
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      if ((r[i][1] > lat) !== (r[j][1] > lat) && lon < (r[j][0] - r[i][0]) * (lat - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
    }
    return c;
  };
  const dots = [];
  for (let lat = -88.5; lat < 89; lat += 1.5) {
    const step = 1.5 / Math.max(0.12, Math.cos(lat * RAD));
    for (let lon = -180 + step / 2; lon < 180; lon += step) if (inside(lon, lat)) dots.push([+lat.toFixed(1), +lon.toFixed(1)]);
  }
  // Coastlines, densified so that long edges stay curved in projection
  const coast = rings.map(r => {
    const out = [];
    for (let i = 0; i < r.length - 1; i++) {
      const [a, b] = [r[i], r[i + 1]];
      const artificial = (Math.abs(a[0]) > 179.9 && Math.abs(b[0]) > 179.9) || (a[1] < -89 && b[1] < -89);
      if (artificial) { out.push(null); continue; }
      const n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / 2) || 1;
      for (let k = 0; k <= n; k++) out.push([+(a[1] + (b[1] - a[1]) * k / n).toFixed(2), +(a[0] + (b[0] - a[0]) * k / n).toFixed(2)]);
    }
    return out;
  });
  return { dots, coast };
}

(async () => {
  const r = routes.getRoute('olomouc-praha'), stops = [];
  for (let m = 0; m < r.lengthM + 4000; m += 4000) {
    const d = Math.min(m, r.lengthM), p = r.posAt(d);
    stops.push({ m: Math.round(d), lat: p.lat, lon: p.lon, sky: await skyline(p.lat, p.lon) });
  }
  const data = { stops, ...land() };
  fs.writeFileSync(path.join(__dirname, 'sestup-data.js'), 'window.SESTUP=' + JSON.stringify(data) + ';\n');
  console.log('zastávek', stops.length, 'teček pevniny', data.dots.length, 'pobřeží', data.coast.length);
})();
