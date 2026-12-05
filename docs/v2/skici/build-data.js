#!/usr/bin/env node
// Vytvoří data.js pro skici. Dotazuje se jen na veřejná místa z js/routes.js.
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

async function around(name, lat, lon) {
  const dists = []; for (let d = 150; d < 45000; d *= 1.05) dists.push(d);
  const ground = await elevation([lat, lon], 12), eye = ground + 12;
  const cols = [];
  for (let az = 0; az < 360; az++) {
    const h = await Promise.all(dists.map(d => elevation(dest(lat, lon, az, d), d < 8000 ? 12 : 10)));
    const ang = h.map((v, k) => Math.atan2(v - eye - 0.87 * dists[k] ** 2 / (2 * R), dists[k]) / RAD);
    // [near, middle, far] horizon angle + distance and height of the skyline
    const band = (a, b) => +Math.max(-30, ...ang.filter((_, k) => dists[k] >= a && dists[k] < b)).toFixed(2);
    const top = ang.indexOf(Math.max(...ang));
    cols.push([band(0, 3000), band(3000, 12000), band(12000, 45000), Math.round(dists[top]), Math.round(h[top])]);
  }
  // Square relief grid 30 x 30 km for the time layers
  const N = 90, grid = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const la = lat + (0.5 - j / (N - 1)) * 30000 / 111320;
    const lo = lon + (i / (N - 1) - 0.5) * 30000 / (111320 * Math.cos(lat * RAD));
    grid.push(Math.round(await elevation([la, lo], 11)));
  }
  return { name, lat, lon, ground: Math.round(ground), cols, grid, gridN: N };
}

(async () => {
  const r = routes.getRoute('olomouc-praha'), profile = [];
  for (let m = 0; m <= r.lengthM; m += 400) {
    const p = r.posAt(m);
    profile.push([Math.round(m), Math.round(await elevation([p.lat, p.lon], 11)), +p.heading.toFixed(0), +p.lat.toFixed(4), +p.lon.toFixed(4)]);
  }
  const data = {
    profile,
    stations: r.points.map(p => [p.name, Math.round(p.distM), p.stop]),
    tunnels: r.tunnels.map(t => [t.name, Math.round(t.startM), Math.round(t.endM)]),
    places: [await around('Olomouc', 49.5938, 17.2509), await around('Praděd', 50.0830, 17.2310)]
  };
  fs.writeFileSync(path.join(__dirname, 'data.js'), 'window.DATA=' + JSON.stringify(data) + ';\n');
  console.log('profil', profile.length, 'výšky', Math.min(...profile.map(p => p[1])), Math.max(...profile.map(p => p[1])));
  data.places.forEach(p => console.log(p.name, p.ground, 'm, mřížka', Math.min(...p.grid), Math.max(...p.grid)));
})();
