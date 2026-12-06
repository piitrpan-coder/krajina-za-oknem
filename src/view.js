// Jedna svislá osa pohledu: Shora (-1) → Obzor (0) → Řez → Průhled → Pod nohama (1).
import { RAD, AZ_COUNT, AZ_STEP, EYE_M, clamp, mix, smooth, wrap, norm, bearing, distanceKm, through, exitPoint, ringSample, heightAlong, offsetM } from './geo.js';

export const DEPTHS = [['Shora', -1], ['Obzor', 0], ['Řez', 0.31], ['Průhled', 0.66], ['Pod nohama', 1]];
const PITCH = [[0, 4], [0.31, -7], [0.66, -32], [1, -89.9]];

export const CITIES = [['Brno', 49.195, 16.608], ['Praha', 50.083, 14.435], ['Vídeň', 48.208, 16.373], ['Řím', 41.9, 12.5], ['Reykjavík', 64.147, -21.943], ['Káhira', 30.04, 31.24], ['Kapské Město', -33.92, 18.42], ['Dakar', 14.7, -17.45], ['Dillí', 28.61, 77.21], ['Peking', 39.9, 116.4], ['Tokio', 35.68, 139.69], ['Singapur', 1.35, 103.82], ['Sydney', -33.87, 151.21], ['Auckland', -36.85, 174.76], ['Havaj', 21.3, -157.86], ['San Francisco', 37.77, -122.42], ['New York', 40.71, -74.01], ['Mexiko', 19.43, -99.13], ['Rio', -22.9, -43.17], ['Buenos Aires', -34.6, -58.38]];
const LANDMARKS = [['Sněžka', 50.736, 15.74], ['Praděd', 50.083, 17.231], ['Lysá hora', 49.546, 18.447], ['Gerlach', 49.164, 20.134], ['Říp', 50.386, 14.29], ['Hekla', 63.992, -19.666], ['Mont Blanc', 45.833, 6.865]];

function keyframes(k, s) {
  for (let i = 1; i < k.length; i++) if (s <= k[i][0]) return mix(k[i - 1][1], k[i][1], smooth(k[i - 1][0], k[i][0], s));
  return k[k.length - 1][1];
}
export const pitchFor = depth => keyframes(PITCH, clamp(depth));
/** Hloubka odpovídající náklonu zařízení (pro „držet jako průzor“). */
export function depthForPitch(p) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; pitchFor(m) > p ? (lo = m) : (hi = m); }
  return lo;
}

const TRAIL_VOICES = new Set(['glass', 'seq', 'lead', 'signal', 'strike', 'choir', 'grain']);
const TRAIL_SECONDS = 36;
const hash = (i, s) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

const SKY = [[-16, [3, 5, 14], [11, 16, 36]], [-7, [11, 18, 48], [62, 50, 92]], [-2, [28, 42, 90], [184, 96, 108]], [3, [52, 82, 144], [242, 160, 94]], [12, [86, 140, 204], [226, 214, 190]], [35, [70, 134, 216], [188, 214, 236]]];
function skyColors(alt, cloud) {
  let i = 1; while (i < SKY.length - 1 && alt > SKY[i][0]) i++;
  const t = clamp((alt - SKY[i - 1][0]) / (SKY[i][0] - SKY[i - 1][0]));
  const grey = blend([24, 27, 36], [150, 158, 170], smooth(-8, 12, alt));
  return [1, 2].map(n => blend(blend(SKY[i - 1][n], SKY[i][n], t), grey, (cloud / 100) * 0.7));
}

export class View {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.ex = 2.5;
    this.particles = Array.from({ length: 260 }, (_, i) => ({ x: hash(i, 1), y: hash(i, 2), z: 0.35 + hash(i, 3) * 0.65 }));
    this.farKey = '';
    this.far = null;
    this.time = 0;
    this.zoom = 1;
    this.track = null;
    this.ghost = null;
    this.fade = 0;
    this.resize();
  }

  resize() {
    const r = Math.min(2, window.devicePixelRatio || 1);
    this.W = window.innerWidth; this.H = window.innerHeight;
    this.lens = Math.max(this.W, this.H) * 0.62;
    this.F = this.lens * this.zoom;
    this.fade = 0;
    this.canvas.width = Math.round(this.W * r); this.canvas.height = Math.round(this.H * r);
    this.g.setTransform(r, 0, 0, r, 0, 0);
  }

  project(az, alt) {
    const d = (az - this.az) * RAD, e = alt * RAD, p = this.pitch * RAD;
    const x = Math.cos(e) * Math.sin(d), y0 = Math.sin(e), z0 = Math.cos(e) * Math.cos(d);
    const y = y0 * Math.cos(p) - z0 * Math.sin(p), z = z0 * Math.cos(p) + y0 * Math.sin(p);
    return z < 0.2 ? null : [this.W / 2 + (this.F * x) / z, this.H / 2 - (this.F * y) / z];
  }

  /** Vodorovné zorné pole ve stupních. */
  get fov() { return (2 * Math.atan(this.W / 2 / this.F)) / RAD; }

  /** Prolnutí: poslední snímek zůstane navrchu a pomalu zmizí. */
  dissolve(seconds = 3) {
    this.ghost ||= document.createElement('canvas');
    this.ghost.width = this.canvas.width; this.ghost.height = this.canvas.height;
    this.ghost.getContext('2d').drawImage(this.canvas, 0, 0);
    this.fade = 1;
    this.fadeSeconds = seconds;
  }

  text(s, x, y, color = '#eee8da', size = 13, align = 'center', keep = false) {
    const g = this.g;
    g.font = `${size}px "Avenir Next", "Segoe UI", Roboto, sans-serif`;
    const w = g.measureText(s).width, left = align === 'left' ? 0 : align === 'right' ? w : w / 2;
    if (keep) x = clamp(x, left + 6, Math.max(left + 6, this.W - (w - left) - 6));
    g.textAlign = align; g.fillStyle = color; g.shadowColor = 'rgba(0,0,0,.9)'; g.shadowBlur = 6;
    g.fillText(s, x, y);
    g.shadowBlur = 0;
  }

  line(points, color, width = 1) {
    const g = this.g;
    g.strokeStyle = color; g.lineWidth = width; g.beginPath();
    let pen = null;
    for (const p of points) {
      if (!p) { pen = null; continue; }
      if (pen && Math.hypot(p[0] - pen[0], p[1] - pen[1]) < 260) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]);
      pen = p;
    }
    g.stroke();
  }

  disc(x, y, r, color) { const g = this.g; g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }

  render(s, dt) {
    const g = this.g, { W, H } = this;
    this.time += dt;
    this.az = s.az;
    this.zoom = s.zoom || 1;
    this.F = this.lens * this.zoom;
    // Při přiblížení kamera lehce vzhlédne, aby popředí nezabralo celý obraz
    this.pitch = pitchFor(s.depth) + (this.zoom - 1) * 8 * (1 - smooth(0, 0.2, s.depth));
    g.fillStyle = '#04050a'; g.fillRect(0, 0, W, H);

    const below = smooth(-0.55, -0.1, s.depth);
    if (below > 0.01) {
      g.globalAlpha = below;
      this.drawHorizonScene(s, dt);
      g.globalAlpha = 1;
    }
    if (s.depth < -0.05) this.drawRing(s, smooth(0.05, 0.75, -s.depth));
    if (s.look) this.drawLook(s);
    if (s.look && !s.saver) this.drawGrade(s);
    if (this.fade > 0) {
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = smooth(0, 1, this.fade);
      g.drawImage(this.ghost, 0, 0);
      g.restore();
      this.fade -= dt / this.fadeSeconds;
    }
  }

  /** Jemné zrno: malá dlaždice šumu, která se jen posouvá, takže nic nepočítá po bodech. */
  grain() {
    if (this._grain) return this._grain;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d'), img = g.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = hash(i, 71) > 0.5 ? 255 : 0;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = Math.floor(hash(i, 72) * 30);
    }
    g.putImageData(img, 0, 0);
    return (this._grain = this.g.createPattern(c, 'repeat'));
  }

  /**
   * Barva a světlo podle síly hudby (arc 0–1): v tichu chladno a zrnitě, na vrcholu teplo a záře.
   * Měkké plochy se kreslí na malé plátno a jedním tahem natáhnou, jen zrno jde přímo; v úsporném obrazu nic z toho.
   */
  drawGrade(s) {
    const g = this.g, { W, H } = this, arc = clamp(s.arc ?? 0), st = s.state, depth = Math.max(0, s.depth);
    const above = 1 - smooth(0.1, 0.5, depth); // pod povrch se barva už nevtírá
    if (above < 0.02) return;
    const k = 0.25, w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k));
    this.soft ||= document.createElement('canvas');
    if (this.soft.width !== w || this.soft.height !== h) { this.soft.width = w; this.soft.height = h; }
    const q = this.soft.getContext('2d');
    q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, w, h);
    const X = v => v * k;
    const cool = (1 - arc) * above, warm = smooth(0.45, 1, arc) * above;

    // Chlad nahoře a v tichu, teplo dole a na vrcholu: jeden přechod
    const tone = q.createLinearGradient(0, 0, 0, h);
    tone.addColorStop(0, `rgba(66,92,150,${0.14 * cool})`); tone.addColorStop(0.35, `rgba(66,92,150,${0.1 * cool})`);
    tone.addColorStop(1, `rgba(255,150,80,${0.2 * warm + 0.04 * cool})`);
    q.fillStyle = tone; q.fillRect(0, 0, w, h);

    // Opar nad obzorem: vzdálenost se zjemní, v tichu víc
    const hz = this.project(this.az, 0);
    if (hz) {
      const y = X(hz[1]), span = h * 0.2, c = st.sunAlt > -4 ? '224,214,200' : '120,140,190', haze = (0.05 + 0.1 * (1 - arc)) * above;
      const v = q.createLinearGradient(0, y - span, 0, y + span * 0.6);
      v.addColorStop(0, `rgba(${c},0)`); v.addColorStop(0.7, `rgba(${c},${haze})`); v.addColorStop(1, `rgba(${c},0)`);
      q.fillStyle = v; q.fillRect(0, y - span, w, span * 1.6);
    }

    // Záře kolem Slunce: roste s hudbou, přes mraky slábne, nízko nad obzorem je nejsilnější
    if (st.sunAlt > -4) {
      const p = this.project(st.sunAz, st.sunAlt);
      if (p && p[0] > -W * 0.4 && p[0] < W * 1.4) {
        const clear = 1 - 0.75 * clamp((st.weather?.cloud ?? 20) / 100);
        const low = 1 + 0.8 * (1 - smooth(0, 14, Math.max(0, st.sunAlt)));
        const a = Math.min(0.5, 0.2 * (0.3 + 0.7 * arc) * clear * low * above), r = X(Math.min(W, H) * (0.4 + 0.35 * arc) * Math.sqrt(this.zoom));
        const v = q.createRadialGradient(X(p[0]), X(p[1]), 0, X(p[0]), X(p[1]), r);
        v.addColorStop(0, `rgba(255,226,170,${a})`); v.addColorStop(1, 'rgba(255,226,170,0)');
        q.fillStyle = v; q.fillRect(0, 0, w, h);
      }
    }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = true;
    g.drawImage(this.soft, 0, 0, w, h, 0, 0, this.canvas.width, this.canvas.height); g.restore();

    // Zrno jen v tišších místech; každé tři snímky jiný posun
    const grain = smooth(0.75, 0.15, arc) * above * 0.8;
    if (grain > 0.03) {
      this.grainFrame = (this.grainFrame ?? 0) + 1;
      if (this.grainFrame % 3 === 1 || !this.grainAt) this.grainAt = [Math.floor(hash(this.grainFrame, 5) * 128), Math.floor(hash(this.grainFrame, 6) * 128)];
      const [dx, dy] = this.grainAt;
      g.save(); g.translate(-dx, -dy); g.globalAlpha = grain; g.fillStyle = this.grain();
      g.fillRect(dx, dy, W, H); g.restore();
    }
  }

  /** Světlo a pohyb podle stylu Desky; váhy se prolínají spolu s hudbou. */
  drawLook(s) {
    const g = this.g, { W, H } = this, look = s.look, t = this.time;
    const vignette = (a, color = '0,0,0') => {
      const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.58);
      v.addColorStop(0, `rgba(${color},0)`); v.addColorStop(1, `rgba(${color},${a})`);
      g.fillStyle = v; g.fillRect(0, 0, W, H);
    };
    const rise = (a, color, from = 0.35) => {
      const v = g.createLinearGradient(0, H * from, 0, H);
      v.addColorStop(0, `rgba(${color},0)`); v.addColorStop(1, `rgba(${color},${a})`);
      g.fillStyle = v; g.fillRect(0, 0, W, H);
    };

    if (look.smycky > 0.01) {
      g.globalCompositeOperation = 'screen';
      rise(look.smycky * (0.11 + 0.03 * Math.sin(t / 9)), '255,168,104', 0.2);
      g.globalCompositeOperation = 'source-over';
      vignette(look.smycky * 0.3, '40,12,8');
    }

    if (look.koleje > 0.01) {
      const a = look.koleje;
      vignette(a * 0.34);
      if (s.pulse > 0.02) { g.globalCompositeOperation = 'screen'; rise(a * s.pulse * 0.13, '255,196,120', 0.45); g.globalCompositeOperation = 'source-over'; }
      // Čáry rychlosti v popředí
      const speed = clamp(s.state.speedKmh / 140), dir = s.side < 0 ? -1 : 1;
      if (speed > 0.05 && s.depth > -0.2 && s.depth < 0.2) {
        g.strokeStyle = `rgba(255,224,180,${a * speed * 0.2})`; g.lineWidth = 1; g.beginPath();
        for (let i = 0; i < 30; i++) {
          const depth = hash(i, 21), y = H * (0.68 + depth * 0.3), len = 20 + depth * 130 * speed;
          const x = ((((hash(i, 22) + dir * t * speed * (0.15 + depth * 0.7)) % 1) + 1) % 1) * (W + len * 2) - len;
          g.moveTo(x, y); g.lineTo(x + len, y);
        }
        g.stroke();
      }
    }

    if (look.hlubina > 0.01) {
      // V hloubce je tma sama, přitmívá se jen nad zemí
      const a = look.hlubina, dim = 1 - 0.8 * smooth(0.15, 0.55, s.depth);
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = `rgba(88,112,205,${a * 0.5 * dim})`; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
      vignette(a * 0.6 * dim, '0,2,14');
      for (let i = 0; i < 70; i++) {
        const y = (((hash(i, 31) - t * (0.004 + hash(i, 32) * 0.012)) % 1) + 1) % 1;
        const x = hash(i, 33) * W + Math.sin(t * 0.2 + i) * 14;
        this.disc(x, y * H, 0.7 + hash(i, 34) * 1.4, `rgba(150,190,255,${a * 0.4 * Math.sin(y * Math.PI)})`);
      }
    }

    if (look.mlha > 0.01) {
      const a = look.mlha;
      g.fillStyle = `rgba(150,170,176,${a * 0.13})`; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 5; i++) {
        const rx = W * (0.5 + hash(i, 41) * 0.5), ry = H * (0.035 + hash(i, 42) * 0.05);
        const x = ((((hash(i, 43) + t * (0.004 + hash(i, 44) * 0.006) * (i % 2 ? 1 : -1)) % 1) + 1) % 1) * (W + rx * 2) - rx;
        const y = H * (0.42 + i * 0.11);
        g.save(); g.translate(x, y); g.scale(1, ry / rx);
        const band = g.createRadialGradient(0, 0, 0, 0, 0, rx);
        band.addColorStop(0, `rgba(214,226,228,${a * 0.2})`); band.addColorStop(1, 'rgba(214,226,228,0)');
        this.disc(0, 0, rx, band); g.restore();
      }
      const frame = Math.floor(t * 8);
      g.fillStyle = `rgba(255,255,255,${a * 0.2})`;
      for (let i = 0; i < 170; i++) g.fillRect(hash(i, frame % 97) * W, hash(i + 500, frame % 89) * H, 1.4, 1.4);
      vignette(a * 0.28, '24,34,40');
    }
  }

  drawHorizonScene(s, dt) {
    const g = this.g, { W, H } = this, st = s.state, depth = Math.max(0, s.depth);
    const alpha = g.globalAlpha;
    const solid = 1 - 0.94 * smooth(0.13, 0.55, depth);
    const globe = smooth(0.36, 0.68, depth);
    const w = st.weather || { kind: 'clear', cloud: 20, windKmh: 10 };
    const cloud = w.cloud ?? 20;
    const [zen, hor] = skyColors(st.sunAlt, cloud);

    const hz = this.project(this.az, 0), hzY = hz ? hz[1] : -H;
    if (hzY > 0) {
      const grad = g.createLinearGradient(0, hzY - H * 0.75, 0, hzY);
      grad.addColorStop(0, rgb(zen)); grad.addColorStop(1, rgb(hor));
      g.fillStyle = grad; g.fillRect(0, 0, W, hzY + 2);
      this.drawSkyObjects(s, cloud, hor, solid, alpha);
    }
    if (hzY < H && solid > 0.07) {
      const top = Math.max(0, hzY);
      const haze = g.createLinearGradient(0, top, 0, top + H * 0.4);
      const mist = blend(hor, blend([16, 22, 40], [108, 130, 164], smooth(-9, 14, st.sunAlt)), 0.45);
      haze.addColorStop(0, rgb(blend(hor, mist, 0.5), solid)); haze.addColorStop(1, rgb(blend(mist, [5, 7, 12], 0.55), solid));
      g.fillStyle = haze; g.fillRect(0, top, W, H - top);
    }

    if (globe > 0.01) this.drawFarSide(s, globe * alpha);

    // Slunce svítí dál i pod nohama
    if (st.sunAlt < -1 && depth > 0.3) {
      const p = this.project(st.sunAz, st.sunAlt);
      if (p) {
        const glow = g.createRadialGradient(p[0], p[1], 2, p[0], p[1], 110);
        glow.addColorStop(0, `rgba(255,214,130,${globe})`); glow.addColorStop(1, 'rgba(255,180,80,0)');
        this.disc(p[0], p[1], 110, glow);
        this.text(`Slunce, ${Math.round(-st.sunAlt)}° pod obzorem`, p[0], p[1] + 28, `rgba(255,226,170,${globe})`);
      }
    }

    if (s.layers && depth < 0.92) this.drawLayers(s, hor, solid, alpha, dt);
    else if (!s.layers && depth < 0.5) this.text(s.worldError || 'Skládám krajinu…', W / 2, H * 0.66, '#cfc8b6', 15);
    if (depth < 0.2) this.drawGround(s, dt, alpha);
    if (depth < 0.55) this.drawWeather(s, dt, (1 - smooth(0.15, 0.5, depth)) * alpha);

    const section = smooth(0.08, 0.27, depth) * (1 - smooth(0.4, 0.58, depth));
    if (section > 0.01) this.drawSection(s, section * alpha);

    if (globe > 0.2) this.drawFarLabels(s, globe * alpha);

    if (depth < 0.5) {
      for (const [a, n] of [[0, 'S'], [45, 'SV'], [90, 'V'], [135, 'JV'], [180, 'J'], [225, 'JZ'], [270, 'Z'], [315, 'SZ']]) {
        const p = this.project(a, 15);
        if (p && p[1] > 90) this.text(n, p[0], p[1], `rgba(255,255,255,${0.45 * (1 - depth * 2)})`, 14);
      }
    }
    if (s.scan !== null && s.layers) this.drawScan(s, alpha);
    if (s.glints?.length && s.layers) { this.drawGlints(s, alpha); if (!s.saver) this.drawTrails(s, alpha); }
    if (s.flash > 0) { g.fillStyle = `rgba(220,230,255,${s.flash * 0.22})`; g.fillRect(0, 0, W, H); }
  }

  drawSkyObjects(s, cloud, hor, solid, alpha) {
    const g = this.g, st = s.state;
    const stars = clamp((-4 - st.sunAlt) / 8);
    if (stars > 0.02 && cloud < 90) {
      // Hvězdy jsou dekorativní, nejde o katalog
      for (let i = 0; i < 420; i++) {
        const p = this.project(hash(i, 4) * 360, 1 + hash(i, 5) ** 1.4 * 55);
        if (!p || p[0] < 0 || p[0] > this.W || p[1] < 0) continue;
        g.fillStyle = `rgba(248,244,232,${stars * (1 - cloud / 100) * (0.25 + 0.7 * hash(i, 6))})`;
        const r = 0.6 + hash(i, 7) * 1.3;
        g.fillRect(p[0], p[1], r, r);
      }
    }
    if (st.sunAlt > -2) {
      const p = this.project(st.sunAz, st.sunAlt * this.ex);
      if (p) {
        const vis = clamp((st.sunAlt + 2) / 4) * (1 - cloud / 125) * solid;
        const glow = g.createRadialGradient(p[0], p[1], 4, p[0], p[1], 190);
        glow.addColorStop(0, `rgba(255,222,160,${0.75 * vis})`); glow.addColorStop(1, 'rgba(255,200,130,0)');
        this.disc(p[0], p[1], 190, glow);
        this.disc(p[0], p[1], 15, `rgba(255,238,200,${vis})`);
      }
    }
    const count = Math.round((cloud / 100) * 46);
    const drift = (this.time * (st.weather?.windKmh || 8)) / 60;
    const tone = blend([40, 44, 60], [236, 236, 240], smooth(-8, 10, st.sunAlt));
    for (let i = 0; i < count; i++) {
      const p = this.project(hash(i, 11) * 360 + drift * (0.4 + hash(i, 12)), 5 + hash(i, 13) * 26);
      if (!p) continue;
      const rx = 70 + hash(i, 14) * 190, ry = rx * (0.09 + hash(i, 15) * 0.09);
      g.fillStyle = rgb(blend(tone, hor, 0.35), 0.17 * solid * alpha);
      g.globalAlpha = 1;
      for (let k = 0; k < 3; k++) {
        g.beginPath(); g.ellipse(p[0] + (k - 1) * rx * 0.42, p[1] + (k % 2) * ry * 0.45, rx * (0.7 - k * 0.08), ry, 0, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = alpha;
    }
  }

  drawLayers(s, hor, solid, alpha, dt) {
    const g = this.g, { H } = this, st = s.state, depth = Math.max(0, s.depth);
    const w = st.weather || {};
    // Svislé zvětšení: v rovině hřebeny zvedne, v horách a na vrcholech skoro nechá být
    let max = 1.2, low = 0, count = 0;
    for (let d = -45; d <= 45; d += 3, count++) {
      for (const l of s.layers) max = Math.max(max, ringSample(l, this.az + d));
      low += ringSample(s.layers[4], this.az + d);
    }
    const target = clamp(Math.min(11 / max, 6 / Math.max(1, -low / count)), 1.1, 3.6);
    this.ex = mix(this.ex, target, clamp(dt * 1.5));
    const ex = mix(this.ex, 1, smooth(0.05, 0.5, depth));

    const light = smooth(-9, 14, st.sunAlt);
    const cold = w.kind === 'snow';
    const winter = [10, 11, 0, 1, 2].includes(st.simDate.getMonth());
    const nearDay = cold ? [74, 86, 112] : winter ? [66, 56, 42] : [40, 68, 38];
    const near = blend([7, 9, 15], nearDay, light);
    const far = blend(hor, blend([28, 36, 62], [76, 104, 150], light), 0.52);
    const fog = w.kind === 'fog' ? 0.8 : w.kind === 'rain' || w.kind === 'storm' ? 0.35 : w.kind === 'snow' ? 0.28 : 0;
    const half = this.fov / 2 + 14;
    const n = s.layers.length;

    for (let l = n - 1; l >= 0; l--) {
      const t = l / (n - 1);
      const color = blend(blend(near, far, t ** 0.8), blend([34, 38, 50], [196, 202, 210], light), fog * (0.25 + 0.75 * t));
      const pts = [];
      for (let d = -half; d <= half; d += 0.8) {
        const p = this.project(this.az + d, ringSample(s.layers[l], this.az + d) * ex);
        if (p) pts.push(p);
      }
      if (pts.length < 2) continue;
      const trace = off => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1] + off) : g.moveTo(p[0], p[1] + off))); };
      trace(0);
      g.lineTo(pts[pts.length - 1][0], H + 40); g.lineTo(pts[0][0], H + 40); g.closePath();
      g.fillStyle = rgb(color, solid); g.fill();
      // Rytecké linky: hřeben a jeho dvě ozvěny
      const edge = blend(color, st.sunAlt > -4 ? [255, 216, 164] : [130, 156, 220], 0.5);
      trace(0); g.strokeStyle = rgb(edge, (0.55 - t * 0.2) * Math.max(solid, 0.45 * (1 - smooth(0.6, 0.9, depth)))); g.lineWidth = 1.1; g.stroke();
      for (const [off, a] of [[5, 0.13], [12, 0.07]]) { trace(off * (1.6 - t)); g.strokeStyle = rgb(edge, a * solid); g.lineWidth = 0.8; g.stroke(); }
    }

    if (depth < 0.12) this.drawLandmarks(s, ex, 1 - depth / 0.12);
  }

  /**
   * Popředí: značky pevně usazené v krajině (stébla, keře, v noci světla). Hřebeny se
   * v rovině hýbou nepatrně, teprve na nich je vidět, že se jede.
   */
  drawGround(s, dt, alpha) {
    const st = s.state;
    if (!this.track) this.track = { lat: st.lat, lon: st.lon, east: 0, north: 0 };
    const t = this.track, [de, dn] = offsetM(t.lat, t.lon, st.lat, st.lon), step = Math.hypot(de, dn);
    t.lat = st.lat; t.lon = st.lon;
    if (step < 500) { t.east += de; t.north += dn; }
    // Při zrychleném čase by značky jen blikaly
    const pace = dt > 0 ? step / dt : 0;
    const fade = (1 - smooth(0.08, 0.2, Math.max(0, s.depth))) * (1 - smooth(90, 160, pace)) * alpha;
    if (st.isStationary || st.inTunnel || fade < 0.02) return;

    const g = this.g, { W, H } = this, CELL = 24, REACH = 420;
    const light = smooth(-9, 8, st.sunAlt), half = this.fov / 2 + 4;
    const colour = blend([120, 138, 190], [255, 220, 168], light);
    for (let i = Math.floor((t.east - REACH) / CELL); i <= (t.east + REACH) / CELL; i++) {
      for (let j = Math.floor((t.north - REACH) / CELL); j <= (t.north + REACH) / CELL; j++) {
        const kind = hash(i * 0.731 + j * 0.113, 61);
        if (kind > 0.62) continue;
        const east = (i + hash(i + j * 57.3, 62)) * CELL - t.east, north = (j + hash(i * 31.7 + j, 63)) * CELL - t.north;
        const d = Math.hypot(east, north);
        if (d < 22 || d > REACH) continue;
        const az = Math.atan2(east, north) / RAD;
        if (Math.abs(wrap(az - this.az)) > half) continue;
        const foot = this.project(az, -Math.atan(EYE_M / d) / RAD);
        if (!foot || foot[1] > H + 40 || foot[0] < -40 || foot[0] > W + 40) continue;
        const a = fade * smooth(22, 45, d) * (1 - smooth(REACH * 0.5, REACH, d));
        if (st.sunAlt < -3 && kind < 0.07) {
          const r = clamp(130 / d, 0.9, 3.4);
          this.disc(foot[0], foot[1], r * 3, `rgba(255,190,110,${a * 0.16})`); this.disc(foot[0], foot[1], r, `rgba(255,210,140,${a * 0.95})`);
          continue;
        }
        const tall = 1 + hash(i + j * 13.1, 64) * (kind < 0.1 ? 7 : 2.2);
        const top = this.project(az, Math.atan((tall - EYE_M) / d) / RAD);
        if (top) this.line([foot, top], `rgba(${colour[0] | 0},${colour[1] | 0},${colour[2] | 0},${a * 0.55})`, clamp(90 / d, 0.8, 3.2));
      }
    }
  }

  /** Jména vrcholů ve směru pohledu, s poznámkou, jestli jsou schované. */
  drawLandmarks(s, ex, a) {
    const st = s.state;
    for (const [name, lat, lon] of LANDMARKS) {
      const km = distanceKm(st.lat, st.lon, lat, lon);
      if (km < 2 || km > 220) continue;
      const az = bearing(st.lat, st.lon, lat, lon);
      if (Math.abs(wrap(az - this.az)) > this.fov / 2) continue;
      const top = Math.max(...s.layers.map(l => ringSample(l, az)));
      const p = this.project(az, top * ex);
      if (!p) continue;
      this.line([[p[0], p[1] - 6], [p[0], p[1] - 46]], `rgba(255,255,255,${0.35 * a})`);
      this.text(name, p[0], p[1] - 66, `rgba(255,248,228,${a})`, 13);
      this.text(`${Math.round(km)} km${km > 48 ? ' · za obzorem' : ''}`, p[0], p[1] - 51, `rgba(210,200,180,${a})`, 11);
    }
  }

  drawWeather(s, dt, a) {
    const g = this.g, { W, H } = this, st = s.state, w = st.weather;
    if (!w || a <= 0.01) return;
    const rain = w.kind === 'rain' || w.kind === 'storm', snow = w.kind === 'snow';
    if (w.kind === 'fog') {
      const fg = g.createLinearGradient(0, H * 0.35, 0, H);
      const c = blend([40, 44, 56], [206, 212, 218], smooth(-8, 10, st.sunAlt));
      fg.addColorStop(0, rgb(c, 0)); fg.addColorStop(0.55, rgb(c, 0.4 * a)); fg.addColorStop(1, rgb(c, 0.55 * a));
      g.fillStyle = fg; g.fillRect(0, 0, W, H);
    }
    if (!rain && !snow) return;
    const count = Math.round(this.particles.length * clamp(w.intensity || 0.6, 0.25, 1));
    const drift = -(st.speedKmh / 160) * (s.side < 0 ? 1 : -1) * 1.4 - (w.windKmh || 8) / 220;
    g.strokeStyle = `rgba(190,210,240,${0.42 * a})`; g.fillStyle = `rgba(240,246,255,${0.8 * a})`;
    g.lineWidth = 1; g.beginPath();
    for (let i = 0; i < count; i++) {
      const p = this.particles[i], vy = rain ? 1.15 * p.z : 0.09 * p.z;
      p.y = (p.y + vy * dt) % 1;
      p.x = (((p.x + drift * p.z * dt * (rain ? 1 : 0.35) + (snow ? Math.sin(this.time + i) * 0.012 * dt : 0)) % 1) + 1) % 1;
      const x = p.x * W, y = p.y * H;
      if (rain) { g.moveTo(x, y); g.lineTo(x + drift * 22 * p.z, y + 22 * p.z); }
      else g.fillRect(x, y, 3 * p.z, 3 * p.z);
    }
    if (rain) g.stroke();
  }

  drawSection(s, a) {
    const g = this.g, { W, H } = this, st = s.state, depth = s.depth;
    const top = mix(H * 0.92, H * 0.4, smooth(0.1, 0.5, depth));
    const alongRoute = s.routeProfile && !st.isStationary;
    let height, span, X, here;
    if (alongRoute) {
      const m = st.distM, { heights, step } = s.routeProfile;
      span = 40000;
      height = d => { const f = clamp(d / step, 0, heights.length - 1.001), i = f | 0; return mix(heights[i], heights[i + 1], f - i); };
      // Z levého okna je směr jízdy vpravo
      const dir = -s.side;
      X = d => W / 2 + (dir * (d - m) * W) / span;
      here = height(m);
    } else if (s.sky) {
      span = 30000;
      height = d => (d >= 0 ? heightAlong(s.sky.heights, this.az, d) : heightAlong(s.sky.heights, this.az + 180, -d));
      X = d => W / 2 + (d * W) / span;
      here = s.sky.ground;
    } else return;

    const base = alongRoute ? st.distM : 0;
    const pts = [], values = [];
    for (let x = -4; x <= W + 4; x += 4) {
      const dir = alongRoute ? -s.side : 1;
      let d = base + (dir * (x - W / 2) / W) * span;
      if (alongRoute) d = clamp(d, 0, st.route.lengthM);
      values.push(height(d)); pts.push([x, 0]);
    }
    const range = Math.max(250, ...values.map(v => Math.abs(v - here)));
    const scale = (H * 0.2) / range;
    const Y = h => top - (h - here) * scale;
    pts.forEach((p, i) => (p[1] = Y(values[i])));

    const soil = g.createLinearGradient(0, top - H * 0.15, 0, H);
    soil.addColorStop(0, `rgba(112,86,62,${a})`); soil.addColorStop(0.4, `rgba(60,45,40,${a * 0.92})`); soil.addColorStop(1, `rgba(18,14,20,${a * 0.25})`);
    g.fillStyle = soil; g.beginPath(); g.moveTo(-4, H); pts.forEach(p => g.lineTo(p[0], p[1])); g.lineTo(W + 4, H); g.fill();
    for (let k = 1; k <= 5; k++) this.line(pts.map((p, i) => [p[0], p[1] + k * k * 7 + Math.sin(i * 0.11 + k * 2) * k * 2]), `rgba(240,214,170,${a * (0.17 - k * 0.025)})`);
    this.line(pts, `rgba(246,222,178,${a})`, 1.6);

    if (alongRoute) {
      for (const p of st.route.points) {
        const x = X(p.distM); if (x < -60 || x > W + 60) continue;
        const y = Y(height(p.distM));
        this.line([[x, y], [x, y - 36]], `rgba(200,190,170,${a})`);
        this.text(p.name, x, y - 43, `rgba(238,232,218,${a})`, 12);
        if (p.name.startsWith('Třebovice')) {
          this.line([[x, y], [x, H]], `rgba(130,200,240,${a * 0.8})`, 2);
          this.text('hlavní evropské rozvodí', x, y - 62, `rgba(150,215,255,${a})`, 12);
        }
      }
      for (const t of st.route.tunnels) {
        const x1 = X(t.startM), x2 = X(t.endM);
        if (Math.max(x1, x2) < 0 || Math.min(x1, x2) > W) continue;
        g.fillStyle = `rgba(232,176,74,${a})`;
        g.fillRect(Math.min(x1, x2), Y(height((t.startM + t.endM) / 2)) + 9, Math.max(4, Math.abs(x2 - x1)), 5);
      }
    } else {
      for (const km of [-10, -5, 5, 10]) {
        const x = X(km * 1000), y = Y(height(km * 1000));
        this.line([[x, y], [x, y - 20]], `rgba(200,190,170,${a * 0.7})`);
        this.text(`${Math.abs(km)} km · ${Math.round(height(km * 1000))} m`, x, y - 27, `rgba(220,212,195,${a})`, 11);
      }
      this.text('← za vámi', 18, top + 70, `rgba(210,200,180,${a})`, 12, 'left');
      this.text('před vámi →', W - 18, top + 70, `rgba(210,200,180,${a})`, 12, 'right');
    }
    this.disc(W / 2, Y(here) - 5, 5, `rgba(255,248,228,${a})`);
    this.text(`${Math.round(here)} m n. m.`, W / 2, Y(here) + 54, `rgba(255,248,228,${a})`, 24);
    this.text(`svisle zvětšeno ${Math.max(1, Math.round(scale / (W / span)))}×`, W / 2, Y(here) + 74, `rgba(190,180,160,${a})`, 11);
  }

  farSide(s) {
    const st = s.state;
    const key = `${st.lat.toFixed(1)}/${st.lon.toFixed(1)}/${Math.round(st.simDate.getTime() / 600000)}/${!!s.land}`;
    if (key === this.farKey) return this.far;
    this.farKey = key;
    const o = { lat: st.lat, lon: st.lon };
    const sunAlt = s.sunAltAt;
    this.far = {
      dots: s.land ? s.land.dots.map(([lat, lon]) => ({ ...through(o, lat, lon), day: sunAlt(lat, lon, st.simDate) })) : [],
      coast: s.land ? s.land.coast.map(r => r.map(p => p && through(o, p[0], p[1]))) : [],
      cities: CITIES.map(([name, lat, lon]) => ({ name, lat, lon, ...through(o, lat, lon) })).filter(c => c.chord > 30),
      meridians: []
    };
    for (let lat = -60; lat <= 60; lat += 30) this.far.meridians.push(Array.from({ length: 121 }, (_, i) => through(o, lat, -180 + i * 3)));
    for (let lon = -180; lon < 180; lon += 30) this.far.meridians.push(Array.from({ length: 59 }, (_, i) => through(o, -87 + i * 3, lon)));
    return this.far;
  }

  drawFarSide(s, a) {
    const g = this.g, { W, H } = this, f = this.farSide(s);
    for (const m of f.meridians) this.line(m.map(c => this.project(c.az, c.alt)), `rgba(140,165,220,${0.1 * a})`);
    for (const d of f.dots) {
      const p = this.project(d.az, d.alt);
      if (!p || p[0] < -5 || p[0] > W + 5 || p[1] < -5 || p[1] > H + 5) continue;
      const r = 1.3 + (1 - d.chord / 12742) * 2.8;
      g.fillStyle = d.day > 0 ? `rgba(238,182,92,${0.8 * a})` : d.day > -12 ? `rgba(180,106,142,${0.66 * a})` : `rgba(82,114,176,${0.66 * a})`;
      g.fillRect(p[0] - r / 2, p[1] - r / 2, r, r);
    }
    for (const ring of f.coast) this.line(ring.map(c => c && this.project(c.az, c.alt)), `rgba(238,232,218,${0.45 * a})`);
  }

  drawFarLabels(s, a) {
    const { W, H } = this, narrow = W <= 640, placed = [];
    for (const c of this.farSide(s).cities) {
      const p = this.project(c.az, c.alt);
      if (!p || p[0] < 40 || p[0] > W - (narrow ? 70 : 130) || p[1] < 96 || p[1] > H - 120) continue;
      let y = p[1];
      while (placed.some(q => Math.abs(q[0] - p[0]) < 120 && Math.abs(q[1] - y) < 34)) y += 34;
      placed.push([p[0], y]);
      this.disc(p[0], p[1], 3.5, `rgba(255,248,228,${a})`);
      this.line([p, [p[0], y]], 'rgba(255,255,255,.22)');
      this.text(c.name, p[0], y - 10, `rgba(255,248,228,${a})`, 15);
      this.text(`${Math.round(c.chord).toLocaleString('cs')} km skrz`, p[0], y + 17, `rgba(186,178,160,${a})`, 11);
    }
    if (this.pitch < -4 && s.depth > 0.5) {
      this.line([[W / 2 - 12, H / 2], [W / 2 + 12, H / 2]], `rgba(255,255,255,${a})`);
      this.line([[W / 2, H / 2 - 12], [W / 2, H / 2 + 12]], `rgba(255,255,255,${a})`);
    }
  }

  /** Popis bodu uprostřed pohledu, když míříme skrz Zemi. */
  centreTarget(s) {
    if (s.depth < 0.5 || !s.land) return null;
    const e = exitPoint({ lat: s.state.lat, lon: s.state.lon }, s.az, pitchFor(s.depth));
    const onLand = s.land.dots.some(([la, lo]) => Math.abs(la - e.lat) < 0.9 && Math.abs(wrap(lo - e.lon)) * Math.cos(e.lat * RAD) < 0.9);
    return { ...e, onLand, sun: s.sunAltAt(e.lat, e.lon, s.state.simDate) };
  }

  /** Svislá čtecí linka: ukazuje, který kus obzoru právě zní. */
  drawScan(s, alpha) {
    const depth = Math.max(0, s.depth);
    if (depth > 0.2) return;
    const az = this.az + s.scan * this.fov * 0.45;
    const ex = mix(this.ex, 1, smooth(0.05, 0.5, depth));
    const top = Math.max(...s.layers.map(l => ringSample(l, az)));
    const p = this.project(az, top * ex);
    if (!p) return;
    const a = (1 - depth * 5) * alpha;
    this.line([[p[0], p[1] - 90], [p[0], this.H]], `rgba(255,238,200,${0.22 * a})`);
    this.disc(p[0], p[1], 4.5, `rgba(255,244,214,${a})`);
  }

  /** Tóny Desky se rozsvěcují na hřebeni: strana podle sterea, drobný posun podle výšky tónu. */
  drawGlints(s, alpha) {
    if (s.depth > 0.2 || s.depth < -0.2) return;
    const g = this.g, ex = mix(this.ex, 1, smooth(0.05, 0.5, Math.max(0, s.depth)));
    for (const n of s.glints) {
      if (n.age > 2.5) continue;
      if (n.inst === 'kick' || n.inst === 'hat' || n.inst === 'sub' || n.inst === 'swell') continue;
      const az = this.az + (n.pan * 0.4 + ((n.midi % 12) / 12 - 0.5) * 0.3) * this.fov;
      const p = this.project(az, Math.max(...s.layers.map(l => ringSample(l, az))) * ex);
      const a = n.vel * Math.exp(-n.age * 1.7) * (1 - Math.abs(s.depth) * 5) * alpha;
      if (!p || a < 0.02) continue;
      const size = n.inst === 'grain' ? 1.6 : 2.5 + n.vel * 3;
      this.disc(p[0], p[1], size * 3.5, `rgba(255,236,196,${a * 0.14})`);
      this.disc(p[0], p[1], size, `rgba(255,244,214,${Math.min(1, a * 1.5)})`);
      if (n.inst === 'glass' || n.inst === 'strike' || n.inst === 'signal') {
        g.strokeStyle = `rgba(255,238,200,${a * 0.7})`; g.lineWidth = 1;
        g.beginPath(); g.arc(p[0], p[1], 5 + n.age * 26, 0, Math.PI * 2); g.stroke();
      }
    }
  }

  /**
   * Stopa tónů: tón zanechá na hřebeni značku, která zůstane na svém místě krajiny a pomalu se vzdaluje
   * po vrstvách k obzoru, až zmizí. Obraz tak ukazuje, co se hrálo před chvílí.
   */
  drawTrails(s, alpha) {
    if (s.depth > 0.2 || s.depth < -0.2) return;
    const g = this.g, layers = s.layers, ex = mix(this.ex, 1, smooth(0.05, 0.5, Math.max(0, s.depth)));
    const fade = (1 - Math.abs(s.depth) * 5) * alpha;
    this.marks ||= new Map();
    const live = [];
    for (const n of s.glints) {
      if (!TRAIL_VOICES.has(n.inst)) continue;
      const key = `${n.at}|${n.midi}|${n.inst}`;
      let mark = this.marks.get(key);
      if (!mark) {
        // Značku zachytíme, jakmile tón zazní; co vidíme poprvé pozdě, se nekreslí
        if (n.age > 1.5) continue;
        const az = this.az + (n.pan * 0.4 + ((n.midi % 12) / 12 - 0.5) * 0.3) * this.fov;
        // Výšky hřebene po vrstvách se zjistí jednou; značka pak jen putuje po nich
        const heights = layers.map(l => ringSample(l, az));
        mark = { az, heights, top: Math.max(...heights) };
        this.marks.set(key, mark);
      }
      live.push([mark, n]);
    }
    if (this.marks.size > live.length + 40) {
      const keep = new Set(live.map(([, n]) => `${n.at}|${n.midi}|${n.inst}`));
      for (const k of this.marks.keys()) if (!keep.has(k)) this.marks.delete(k);
    }
    const pos = (m, age) => {
      const u = clamp(age / TRAIL_SECONDS), f = u * (m.heights.length - 1), i = Math.min(m.heights.length - 2, Math.floor(f));
      return this.project(m.az, mix(m.top, mix(m.heights[i], m.heights[i + 1], f - i), smooth(0, 0.15, u)) * ex);
    };
    g.lineWidth = 1; g.lineCap = 'round';
    for (const [m, n] of live.slice(-48)) {
      const u = clamp(n.age / TRAIL_SECONDS);
      const a = n.vel * (1 - u) ** 1.6 * smooth(0.3, 1.2, n.age) * fade;
      if (a < 0.015) continue;
      const p = pos(m, n.age), q = pos(m, Math.max(0, n.age - 1.6));
      if (!p) continue;
      const rgb3 = `${Math.round(mix(255, 150, u))},${Math.round(mix(244, 190, u))},${Math.round(mix(214, 255, u))}`;
      if (q) { g.strokeStyle = `rgba(${rgb3},${a * 0.5})`; g.beginPath(); g.moveTo(q[0], q[1]); g.lineTo(p[0], p[1]); g.stroke(); }
      this.disc(p[0], p[1], mix(2.4, 0.8, u) * (0.6 + n.vel), `rgba(${rgb3},${a})`);
    }
  }

  drawRing(s, a) {
    const { W, H } = this, st = s.state, g = this.g;
    const cx = W / 2, cy = H / 2, S = Math.min(W < 640 ? W - 40 : W, H - 220) / 2;
    const P = (az, r) => [cx + Math.sin(az * RAD) * r, cy - Math.cos(az * RAD) * r];
    g.globalAlpha = a;
    if (s.layers) {
      const rings = [[[7, 8, 9, 10], 0.64, [104, 120, 168]], [[4, 5, 6], 0.47, [150, 130, 146]], [[0, 1, 2, 3], 0.3, [196, 164, 118]]];
      for (const [ids, r, color] of rings) {
        const edge = [];
        for (let i = 0; i <= AZ_COUNT; i++) {
          const az = i * AZ_STEP, h = Math.max(0, Math.max(...ids.map(k => s.layers[k][i % AZ_COUNT])) + 1.5);
          edge.push(P(az, S * (r + 0.015 + Math.min(0.15, Math.sqrt(h) * 0.05))));
        }
        g.fillStyle = rgb(color, 0.7); g.beginPath();
        edge.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
        for (let i = AZ_COUNT; i >= 0; i--) g.lineTo(...P(i * AZ_STEP, S * r));
        g.fill();
        this.line(edge, 'rgba(255,240,214,.6)');
      }
    }
    for (const [az, n] of [[0, 'S'], [90, 'V'], [180, 'J'], [270, 'Z']]) this.text(n, ...P(az, S * 0.23), '#8c8778', 15);
    // Kam se dívám
    g.fillStyle = 'rgba(232,176,74,.13)'; g.beginPath(); g.moveTo(cx, cy);
    g.arc(cx, cy, S * 0.84, (this.az - this.fov / 2 - 90) * RAD, (this.az + this.fov / 2 - 90) * RAD); g.fill();
    // Dráha Slunce a jeho poloha
    const sunR = alt => S * (0.97 - (clamp(alt, 0, 90) / 90) * 0.55);
    this.line(s.dayCurve.filter(p => p.altitude > -6).map(p => P(p.azimuth, sunR(p.altitude))), 'rgba(232,176,74,.55)', 1.5);
    this.disc(...P(st.sunAz, sunR(st.sunAlt)), st.sunAlt > 0 ? 10 : 6, st.sunAlt > 0 ? '#ffd27a' : '#6677aa');
    // Vítr: odkud fouká
    const wd = st.weather?.windDir ?? 0, ws = st.weather?.windKmh ?? 0;
    this.line([P(wd, S * 0.84), P(wd, S * 0.18)], 'rgba(143,216,255,.7)', 1.5);
    this.disc(...P(wd, S * 0.18), 3.5, '#8fd8ff');
    this.text(`vítr ${Math.round(ws)} km/h`, ...P(wd, S * 0.9), '#8fd8ff', 11);
    // Co leží za obzorem
    const placed = [];
    for (const [name, lat, lon] of [...CITIES.slice(0, 3), ...LANDMARKS]) {
      const km = distanceKm(st.lat, st.lon, lat, lon);
      if (km < 5 || km > 900) continue;
      const az = bearing(st.lat, st.lon, lat, lon), p = P(az, S * 1.06);
      if (placed.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 30)) continue;
      placed.push(p);
      this.line([P(az, S * 0.99), P(az, S * 1.02)], '#8c8778');
      const side = norm(az);
      this.text(`${name} ${Math.round(km)} km`, p[0], p[1] + 4, '#cfc8b8', 12, W < 640 ? 'center' : side > 25 && side < 155 ? 'left' : side > 205 && side < 335 ? 'right' : 'center', true);
    }
    this.text(s.sky ? `${Math.round(s.sky.ground)} m` : '', cx, cy + 5, '#fff6df', 17);
    g.globalAlpha = 1;
  }
}
