'use strict';
// Čtení výškových dlaždic pro skici (stejný postup jako v horizon-proto.js)
const zlib = require('zlib');
const RAD = Math.PI / 180;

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

module.exports = { elevation };
