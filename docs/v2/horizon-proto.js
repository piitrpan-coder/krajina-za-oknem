#!/usr/bin/env node
// Prototyp: skutečný obzor z výškového modelu (Terrain Tiles na AWS Open Data).
// Použití: node horizon-proto.js <lat> <lon> <azimut> "<popisek>" <výstup.svg>
const fs = require('fs'), zlib = require('zlib');
const [lat, lon, az0, label, out] = process.argv.slice(2).map((v, i) => (i < 3 ? Number(v) : v));
const RAD = Math.PI / 180, R = 6371000, FOV = 120, COLS = 481, EYE = 12;
const dists = [];
for (let d = 150; d < 45000; d *= 1.04) dists.push(d);

function dest(az, d) {
  const a = d / R, p = lat * RAD, t = az * RAD;
  const p2 = Math.asin(Math.sin(p) * Math.cos(a) + Math.cos(p) * Math.sin(a) * Math.cos(t));
  const l2 = lon * RAD + Math.atan2(Math.sin(t) * Math.sin(a) * Math.cos(p), Math.cos(a) - Math.sin(p) * Math.sin(p2));
  return [p2 / RAD, l2 / RAD];
}

// Dlaždice terrarium (AWS Open Data „Terrain Tiles“), bez klíče. Zůstávají jen v paměti.
const tiles = new Map();

function decodePng(buf) {
  let pos = 8, width = 0, channels = 3;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      if (data[8] !== 8 || (data[9] !== 2 && data[9] !== 6) || data[12] !== 0) throw new Error('Nečekaný formát PNG');
      channels = data[9] === 6 ? 4 : 3;
    }
    if (type === 'IDAT') idat.push(data);
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = width * channels;
  const px = Buffer.alloc(stride * width);
  for (let y = 0; y < width; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? px[y * stride + x - channels] : 0;
      const up = y ? px[(y - 1) * stride + x] : 0;
      const diag = y && x >= channels ? px[(y - 1) * stride + x - channels] : 0;
      let pred = 0;
      if (filter === 1) pred = left;
      else if (filter === 2) pred = up;
      else if (filter === 3) pred = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - diag, pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - diag);
        pred = pa <= pb && pa <= pc ? left : pb <= pc ? up : diag;
      }
      px[y * stride + x] = (raw[y * (stride + 1) + 1 + x] + pred) & 255;
    }
  }
  return { px, width, channels };
}

function tile(z, x, y) {
  const key = z + '/' + x + '/' + y;
  if (!tiles.has(key)) {
    tiles.set(key, fetch('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' + key + '.png').then(async r => {
      if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + key);
      return decodePng(Buffer.from(await r.arrayBuffer()));
    }));
  }
  return tiles.get(key);
}

async function elevation([la, lo], z) {
  const n = 2 ** z, fx = ((lo + 180) / 360) * n, fy = ((1 - Math.asinh(Math.tan(la * RAD)) / Math.PI) / 2) * n;
  const t = await tile(z, Math.floor(fx), Math.floor(fy));
  const i = (Math.floor((fy % 1) * t.width) * t.width + Math.floor((fx % 1) * t.width)) * t.channels;
  return Math.max(0, t.px[i] * 256 + t.px[i + 1] + t.px[i + 2] / 256 - 32768);
}

(async () => {
  const t0 = Date.now();
  const jobs = [elevation([lat, lon], 12)];
  for (let c = 0; c < COLS; c++) {
    const az = az0 - FOV / 2 + (c * FOV) / (COLS - 1);
    for (const d of dists) jobs.push(elevation(dest(az, d), d < 8000 ? 12 : 10));
  }
  const h = await Promise.all(jobs);
  const eye = h[0] + EYE;
  // Elevation angle per column and distance, corrected for earth curvature and refraction
  const ang = Array.from({ length: COLS }, (_, c) => dists.map((d, k) =>
    Math.atan2(h[1 + c * dists.length + k] - eye - (0.87 * d * d) / (2 * R), d) / RAD));
  const bands = [[20000, 45000], [10000, 20000], [5000, 10000], [2500, 5000], [1000, 2500], [0, 1000]];
  const colors = ['#8d93ad', '#6f7692', '#545c76', '#3d445a', '#282e3f', '#161a26'];
  const all = ang.flat(), top = Math.max(2, ...all), bottom = Math.max(-12, Math.min(...ang.map(a => Math.max(...a))) - 3);
  const W = 1200, H = 520, HZ = H * 0.2;
  const y = a => HZ + ((top - a) / (top - bottom)) * (H * 0.68);
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    '<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c3f7a"/><stop offset="0.7" stop-color="#f0a56b"/></linearGradient></defs>' +
    `<rect width="${W}" height="${H}" fill="url(#s)"/>`;
  bands.forEach(([a, b], i) => {
    const line = ang.map((col, c) => {
      const v = col.filter((_, k) => dists[k] >= a && dists[k] < b);
      return `${((c * W) / (COLS - 1)).toFixed(1)},${Math.min(H, y(Math.max(...v))).toFixed(1)}`;
    });
    svg += `<polygon points="0,${H} ${line.join(' ')} ${W},${H}" fill="${colors[i]}"/>`;
  });
  svg += `<text x="24" y="${H - 22}" fill="#fff" font-family="Menlo,monospace" font-size="15">${label} · ${Math.round(h[0])} m · pohled ${az0}° · zorné pole ${FOV}°</text></svg>`;
  fs.writeFileSync(out, svg);
  console.log(label, 'výška', Math.round(h[0]), 'bodů', h.length, 'dlaždic', tiles.size, 'ms', Date.now() - t0, 'úhly', Math.min(...all).toFixed(1), Math.max(...all).toFixed(1));
})().catch(e => { console.error(e.message); process.exit(1); });
