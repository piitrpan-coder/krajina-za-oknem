(function (root) {
  'use strict';

  var KZO = root.KZO = root.KZO || {};
  var Sun = KZO.Sun;
  var RAD = Math.PI / 180;

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function hexToRgb(hex) {
    var h = hex.replace('#', '');
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16)
    ];
  }

  function lerpRgb(c1, c2, t) {
    var k = clamp(t, 0, 1);
    return [
      Math.round(lerp(c1[0], c2[0], k)),
      Math.round(lerp(c1[1], c2[1], k)),
      Math.round(lerp(c1[2], c2[2], k))
    ];
  }

  function rgbStr(c, a) {
    if (a === undefined || a >= 1) {
      return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
    }
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(3) + ')';
  }

  var SKY_STOPS = [
    { alt: -18, zen: hexToRgb('#02030a'), hor: hexToRgb('#05070f') },
    { alt: -12, zen: hexToRgb('#050817'), hor: hexToRgb('#0c1024') },
    { alt: -6,  zen: hexToRgb('#0b1433'), hor: hexToRgb('#2a2a4f') },
    { alt: -3,  zen: hexToRgb('#1a2a5a'), hor: hexToRgb('#b0607a') },
    { alt: 0,   zen: hexToRgb('#2c3f7a'), hor: hexToRgb('#f08a4b') },
    { alt: 5,   zen: hexToRgb('#4a6fa8'), hor: hexToRgb('#f6b26b') },
    { alt: 10,  zen: hexToRgb('#5d8fcf'), hor: hexToRgb('#f3d9a4') },
    { alt: 30,  zen: hexToRgb('#4f8fdc'), hor: hexToRgb('#bcd7ee') }
  ];

  var CLOUD_DAY_RGB = hexToRgb('#6b7280');
  var CLOUD_NIGHT_RGB = hexToRgb('#1a1c22');
  var NIGHT_SIL_RGB = [8, 10, 15];

  var WEATHER_CZ = {
    clear: 'jasno',
    cloudy: 'oblačno',
    fog: 'mlha',
    rain: 'déšť',
    snow: 'sněžení',
    storm: 'bouřka'
  };

  function sampleSkyColors(alt, cloud) {
    var zen, hor;
    if (alt <= SKY_STOPS[0].alt) {
      zen = SKY_STOPS[0].zen;
      hor = SKY_STOPS[0].hor;
    } else if (alt >= SKY_STOPS[SKY_STOPS.length - 1].alt) {
      zen = SKY_STOPS[SKY_STOPS.length - 1].zen;
      hor = SKY_STOPS[SKY_STOPS.length - 1].hor;
    } else {
      for (var i = 0; i < SKY_STOPS.length - 1; i++) {
        var a = SKY_STOPS[i];
        var b = SKY_STOPS[i + 1];
        if (alt >= a.alt && alt <= b.alt) {
          var t = (alt - a.alt) / (b.alt - a.alt);
          zen = lerpRgb(a.zen, b.zen, t);
          hor = lerpRgb(a.hor, b.hor, t);
          break;
        }
      }
    }

    var daylight = clamp((alt + 6) / 16, 0, 1);
    var cloudRgb = lerpRgb(CLOUD_NIGHT_RGB, CLOUD_DAY_RGB, daylight);
    var cloudMix = clamp((cloud || 0) / 100 * 0.7, 0, 0.75);
    return {
      zen: lerpRgb(zen, cloudRgb, cloudMix),
      hor: lerpRgb(hor, cloudRgb, cloudMix),
      daylight: daylight
    };
  }

  function hashSeed(i, seed) {
    var s = Math.sin(i * 127.1 + seed) * 43758.5453123;
    return s - Math.floor(s);
  }

  function valueNoise1D(x, seed) {
    var i = Math.floor(x);
    var f = x - i;
    var u = f * f * (3 - 2 * f);
    return lerp(hashSeed(i, seed), hashSeed(i + 1, seed), u);
  }

  function fbm1D(x, seed, octaves) {
    var v = 0;
    var amp = 0.5;
    var freq = 1;
    var norm = 0;
    var n = octaves || 4;
    for (var o = 0; o < n; o++) {
      v += amp * valueNoise1D(x * freq, seed + o * 19.31);
      norm += amp;
      amp *= 0.5;
      freq *= 2.02;
    }
    return v / norm;
  }

  function routeSeed(routeId) {
    var sum = 13.7;
    var s = routeId || 'olomouc-praha';
    for (var i = 0; i < s.length; i++) {
      sum += s.charCodeAt(i) * (i + 1) * 0.37;
    }
    return sum;
  }

  function Visualizer(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.sceneCanvas = document.createElement('canvas');
    this.sceneCtx = this.sceneCanvas.getContext('2d', { alpha: false });

    this.grainCanvas = this.createGrainCanvas();

    this.specCanvas = document.createElement('canvas');
    this.specCanvas.width = 240;
    this.specCanvas.height = 64;
    this.specCtx = this.specCanvas.getContext('2d');
    this.specCtx.fillStyle = '#000';
    this.specCtx.fillRect(0, 0, 240, 64);

    this.view = 'cinema';
    this.theme = 'amber';
    this.dpr = 1;
    this.w = 1280;
    this.h = 720;
    this.time = 0;

    // Sky cache
    this.skyGrad = null;
    this.lastSkyAlt = -999;
    this.lastSkyCloud = -999;

    // Tunnel & lightning transitions
    this.tunnelBlend = 0;
    this.lightningAlpha = 0;
    this.lightningTimer = 25;

    // Weather particles
    this.drops = [];
    this.flakes = [];
    this.stars = this.createStars(250);

    // Radar telemetry histories
    this.speedHistory = [];
    this.swayHistory = [];
    this.historySampleAccum = 0;
    this.cachedDayCurveKey = '';
    this.cachedDayCurve = [];

    this.resize();
  }

  Visualizer.prototype.createGrainCanvas = function () {
    var c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    var gctx = c.getContext('2d');
    var img = gctx.createImageData(256, 256);
    var d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var v = (hashSeed(i * 0.25, 91.3) * 255) | 0;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
    gctx.putImageData(img, 0, 0);
    return c;
  };

  Visualizer.prototype.createStars = function (count) {
    var arr = [];
    for (var i = 0; i < count; i++) {
      arr.push({
        x: hashSeed(i, 1.1),
        y: hashSeed(i, 2.7) * 0.62,
        r: 0.5 + hashSeed(i, 4.3) * 1.2,
        phase: hashSeed(i, 7.9) * Math.PI * 2,
        bright: 0.4 + hashSeed(i, 11.3) * 0.6
      });
    }
    return arr;
  };

  Visualizer.prototype.setView = function (view) {
    if (view === 'cinema' || view === 'radar' || view === 'hybrid') {
      this.view = view;
    }
  };

  Visualizer.prototype.setTheme = function (theme) {
    if (theme === 'amber' || theme === 'ice') {
      this.theme = theme;
    }
  };

  Visualizer.prototype.resize = function () {
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.w = Math.max(320, window.innerWidth || 1280);
    this.h = Math.max(240, window.innerHeight || 720);

    var pw = Math.round(this.w * this.dpr);
    var ph = Math.round(this.h * this.dpr);
    this.canvas.width = pw;
    this.canvas.height = ph;
    this.sceneCanvas.width = pw;
    this.sceneCanvas.height = ph;

    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.sceneCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.skyGrad = null;
  };

  Visualizer.prototype.nearestTownDensity = function (state) {
    var pts = state.route ? state.route.points : [];
    var minD = Infinity;
    for (var i = 0; i < pts.length; i++) {
      var d = Math.abs(pts[i].distM - state.distM);
      if (d < minD) minD = d;
    }
    return clamp(1 - minD / 1500, 0, 1);
  };

  Visualizer.prototype.drawSky = function (ctx, state, audio, sky) {
    var W = this.w;
    var H = this.h;
    var cloud = state.weather ? state.weather.cloud : 20;

    if (!this.skyGrad || Math.abs(state.sunAlt - this.lastSkyAlt) > 0.05 || Math.abs(cloud - this.lastSkyCloud) > 1) {
      var g = ctx.createLinearGradient(0, 0, 0, H * 0.72);
      g.addColorStop(0, rgbStr(sky.zen));
      g.addColorStop(1, rgbStr(sky.hor));
      this.skyGrad = g;
      this.lastSkyAlt = state.sunAlt;
      this.lastSkyCloud = cloud;
    }

    ctx.fillStyle = this.skyGrad;
    ctx.fillRect(0, 0, W, H);

    // Stars
    if (state.sunAlt < -4) {
      var starBaseAlpha = clamp((-4 - state.sunAlt) / 8, 0, 1) * (1 - clamp(cloud / 100, 0, 0.92));
      if (starBaseAlpha > 0.01) {
        var twinkleBoost = 0.25 + (audio ? audio.treble : 0) * 0.75;
        ctx.fillStyle = '#f8f6ee';
        for (var i = 0; i < this.stars.length; i++) {
          var st = this.stars[i];
          var tw = 0.55 + 0.45 * Math.sin(this.time * (1.2 + st.bright) + st.phase) * twinkleBoost;
          ctx.globalAlpha = clamp(starBaseAlpha * st.bright * tw, 0, 0.95);
          ctx.fillRect(st.x * W, st.y * H, st.r, st.r);
        }
        ctx.globalAlpha = 1;
      }
    }

    // Procedural Aurora in northern latitudes (Iceland or lat > 60) when dark & clear
    var isNorth = (state.lat > 60) ||
      (state.isStationary && state.place && state.place.region === 'is') ||
      (!state.isStationary && state.route && state.route.region === 'is');
    if (isNorth && state.sunAlt < -10 && cloud < 40) {
      var auAlpha = clamp((-10 - state.sunAlt) / 6, 0, 1) * (1 - cloud / 40) * 0.26;
      if (auAlpha > 0.01) {
        this.drawAurora(ctx, W, H, auAlpha);
      }
    }

    // Sun disc
    if (state.sunAlt > -2) {
      var relAz = ((state.sunAz - state.heading - 90 + 540) % 360) - 180;
      if (Math.abs(relAz) < 110) {
        var sx = W * 0.5 + Math.sin(relAz * RAD) * W * 0.6;
        var sy = H * 0.62 - Math.sin(clamp(state.sunAlt, -2, 65) * RAD) * H * 0.78;
        var sunVis = clamp((state.sunAlt + 2) / 6, 0, 1) * (1 - clamp(cloud / 120, 0, 0.85));
        var sunColor = state.sunAlt < 8 ? 'rgba(255, 185, 110,' : 'rgba(255, 244, 215,';
        var rad = Math.min(W, H) * 0.16;
        var sg = ctx.createRadialGradient(sx, sy, rad * 0.05, sx, sy, rad);
        sg.addColorStop(0, sunColor + (0.85 * sunVis).toFixed(3) + ')');
        sg.addColorStop(0.25, sunColor + (0.32 * sunVis).toFixed(3) + ')');
        sg.addColorStop(1, sunColor + '0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(sx, sy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Clouds (parallax 0.004)
    this.drawClouds(ctx, state, sky, cloud);
  };

  Visualizer.prototype.drawAurora = function (ctx, W, H, alpha) {
    ctx.save();
    var ribbons = 3;
    for (var r = 0; r < ribbons; r++) {
      var baseY = H * (0.14 + r * 0.075);
      var cols = 42;
      var stepX = W / cols;
      for (var c = 0; c <= cols; c++) {
        var x = c * stepX;
        var wave = Math.sin(c * 0.22 + this.time * 0.24 + r * 2.1) * 28 +
                   (valueNoise1D(c * 0.18 + this.time * 0.08, 40 + r * 7) - 0.5) * 44;
        var h = 55 + valueNoise1D(c * 0.25 + this.time * 0.12, 70 + r) * 75;
        var yTop = baseY + wave - h;
        var yBot = baseY + wave + 24;
        var g = ctx.createLinearGradient(x, yTop, x, yBot);
        g.addColorStop(0, 'rgba(150, 95, 255, 0)');
        g.addColorStop(0.35, 'rgba(130, 100, 245, ' + (alpha * 0.55).toFixed(3) + ')');
        g.addColorStop(0.75, 'rgba(77, 255, 176, ' + alpha.toFixed(3) + ')');
        g.addColorStop(1, 'rgba(77, 255, 176, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - stepX * 0.5, yTop, stepX * 1.35, yBot - yTop);
      }
    }
    ctx.restore();
  };

  Visualizer.prototype.drawClouds = function (ctx, state, sky, cloud) {
    var count = Math.round(clamp(cloud / 100, 0, 1) * 14);
    if (count <= 0) return;
    var W = this.w;
    var H = this.h;
    var pxPerM = this.pxPerMeter();
    var windDrift = state.isStationary ? (3 + ((state.weather && state.weather.windKmh) || 10) * 0.45) : 4;
    var offPx = state.odometerM * pxPerM * 0.004 + this.time * windDrift;
    var cellW = 320;
    var startCell = Math.floor(offPx / cellW) - 1;
    var endCell = Math.ceil((offPx + W) / cellW) + 1;
    var seed = routeSeed(state.routeId) + 211;
    var cRgb = lerpRgb(NIGHT_SIL_RGB, [228, 232, 240], sky.daylight);
    cRgb = lerpRgb(cRgb, sky.hor, 0.35);

    for (var k = startCell; k <= endCell; k++) {
      var h0 = hashSeed(k, seed);
      if (h0 > cloud / 105) continue;
      var x = k * cellW - offPx + hashSeed(k, seed + 1) * 180;
      var y = H * (0.1 + hashSeed(k, seed + 2) * 0.32);
      var rx = 120 + hashSeed(k, seed + 3) * 170;
      var ry = 22 + hashSeed(k, seed + 4) * 32;
      var a = (0.08 + 0.14 * (cloud / 100)) * (0.7 + 0.3 * hashSeed(k, seed + 5));
      var g = ctx.createRadialGradient(x, y, rx * 0.1, x, y, rx);
      g.addColorStop(0, rgbStr(cRgb, a));
      g.addColorStop(1, rgbStr(cRgb, 0));
      ctx.fillStyle = g;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, ry / rx);
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  Visualizer.prototype.layerColor = function (dayRgb, sky, depthMix, fogAmount) {
    var col = lerpRgb(NIGHT_SIL_RGB, dayRgb, sky.daylight);
    col = lerpRgb(col, sky.hor, depthMix);
    if (fogAmount > 0) {
      var fogRgb = lerpRgb([30, 34, 42], [198, 206, 214], sky.daylight);
      col = lerpRgb(col, fogRgb, clamp(fogAmount * depthMix * 1.45, 0, 0.92));
    }
    return rgbStr(col);
  };

  Visualizer.prototype.pxPerMeter = function () {
    return Math.max(24, Math.min(this.w, this.h) * 0.034);
  };

  Visualizer.prototype.isPortrait = function () {
    return this.h > this.w * 1.05;
  };

  Visualizer.prototype.drawDistantHorizon = function (ctx, state, sky, fogAmount) {
    var W = this.w;
    var H = this.h;
    var portrait = this.isPortrait();
    var terrain = state.isStationary && state.place ? state.place.terrain : null;
    var isMountain = terrain === 'mountains' || (!state.isStationary && state.route && state.route.region === 'is');
    var pxPerM = this.pxPerMeter();
    var offPx = state.isStationary ? 0 : state.odometerM * pxPerM * 0.01;
    var seed = routeSeed(state.isStationary && state.place ? state.place.name : state.routeId) + 17;
    var baseY = H * (portrait ? 0.50 : 0.62);
    var amp = H * (isMountain ? (portrait ? 0.14 : 0.16) : (terrain === 'coast' ? 0.045 : (portrait ? 0.075 : 0.08)));
    var freq = isMountain ? 0.0036 : 0.0022;

    var dayCol = isMountain ? [64, 72, 84] : [58, 72, 82];
    ctx.fillStyle = this.layerColor(dayCol, sky, 0.55, fogAmount);

    ctx.beginPath();
    ctx.moveTo(0, H);
    var step = 12;
    for (var x = 0; x <= W + step; x += step) {
      var wx = (x + offPx) * freq;
      var n = fbm1D(wx, seed, 4);
      if (isMountain) {
        n = Math.pow(Math.abs(n * 2 - 1), 0.72);
      }
      var y = baseY - n * amp;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();

    // Snow caps on mountains in daylight
    if (isMountain && sky.daylight > 0.35) {
      var snowAlpha = clamp((sky.daylight - 0.35) / 0.5, 0, 0.55) * (1 - fogAmount * 0.7);
      ctx.strokeStyle = 'rgba(235, 242, 250, ' + snowAlpha.toFixed(3) + ')';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      var started = false;
      for (var xs = 0; xs <= W + step; xs += step) {
        var wxs = (xs + offPx) * freq;
        var ns = Math.pow(Math.abs(fbm1D(wxs, seed, 4) * 2 - 1), 0.72);
        var ys = baseY - ns * amp;
        if (ns > 0.58) {
          if (!started) {
            ctx.moveTo(xs, ys + 2);
            started = true;
          } else {
            ctx.lineTo(xs, ys + 2);
          }
        } else {
          started = false;
        }
      }
      ctx.stroke();
    }
  };

  Visualizer.prototype.drawMidHills = function (ctx, state, sky, fogAmount) {
    var W = this.w;
    var H = this.h;
    var portrait = this.isPortrait();
    var isIceland = state.route && state.route.region === 'is';
    var pxPerM = this.pxPerMeter();
    var offPx = state.odometerM * pxPerM * 0.05;
    var seed = routeSeed(state.routeId) + 53;
    var baseY = H * (portrait ? 0.58 : 0.69);
    var amp = H * (isIceland ? 0.07 : (portrait ? 0.075 : 0.09));

    var dayCol = isIceland ? [56, 62, 52] : [42, 58, 44];
    ctx.fillStyle = this.layerColor(dayCol, sky, 0.32, fogAmount);

    ctx.beginPath();
    ctx.moveTo(0, H);
    var step = 12;
    for (var x = 0; x <= W + step; x += step) {
      var n = fbm1D((x + offPx) * 0.0032, seed, 4);
      var y = baseY - n * amp;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();

    // Ridge silhouettes: trees in CZ, lava/farmsteads in IS
    var cellW = 24;
    var startCell = Math.floor(offPx / cellW) - 1;
    var endCell = Math.ceil((offPx + W) / cellW) + 1;

    if (!isIceland) {
      ctx.fillStyle = this.layerColor([32, 48, 34], sky, 0.28, fogAmount);
      for (var k = startCell; k <= endCell; k++) {
        var h0 = hashSeed(k, seed + 9);
        if (h0 < 0.28) continue;
        var sx = k * cellW - offPx + hashSeed(k, seed + 10) * 10;
        var ridgeY = baseY - fbm1D((sx + offPx) * 0.0032, seed, 4) * amp;
        var size = 8 + hashSeed(k, seed + 11) * 14;
        if (h0 > 0.62) {
          // Conifer triangle
          ctx.beginPath();
          ctx.moveTo(sx, ridgeY - size * 1.4);
          ctx.lineTo(sx - size * 0.48, ridgeY + 3);
          ctx.lineTo(sx + size * 0.48, ridgeY + 3);
          ctx.closePath();
          ctx.fill();
        } else {
          // Deciduous crown
          ctx.beginPath();
          ctx.arc(sx, ridgeY - size * 0.45, size * 0.55, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else {
      // Sparse lava boulders / isolated Icelandic farmhouses on ridge
      for (var ki = startCell; ki <= endCell; ki++) {
        var hi = hashSeed(ki, seed + 33);
        if (hi < 0.92) continue;
        var fx = ki * cellW - offPx;
        var fy = baseY - fbm1D((fx + offPx) * 0.0032, seed, 4) * amp;
        ctx.fillStyle = this.layerColor([78, 72, 68], sky, 0.28, fogAmount);
        ctx.fillRect(fx, fy - 7, 16, 8);
        if (sky.daylight < 0.5) {
          ctx.fillStyle = 'rgba(255, 207, 122, 0.8)';
          ctx.fillRect(fx + 4, fy - 5, 3, 3);
          ctx.fillRect(fx + 10, fy - 5, 3, 3);
        }
      }
    }
  };

  Visualizer.prototype.drawMidground = function (ctx, state, audio, sky, fogAmount) {
    var W = this.w;
    var H = this.h;
    var portrait = this.isPortrait();
    var isIceland = state.route && state.route.region === 'is';
    var pxPerM = this.pxPerMeter();
    var offPx = state.odometerM * pxPerM * 0.25;
    var seed = routeSeed(state.routeId) + 101;
    var horizonY = H * (portrait ? 0.63 : 0.72);

    // Ground & fields base
    var groundCol = isIceland ? [48, 52, 42] : [45, 58, 38];
    ctx.fillStyle = this.layerColor(groundCol, sky, 0.14, fogAmount);
    ctx.fillRect(0, horizonY - 4, W, H - horizonY + 4);

    // Subtle field bands
    var fieldCell = 220;
    var fStart = Math.floor(offPx / fieldCell) - 1;
    var fEnd = Math.ceil((offPx + W) / fieldCell) + 1;
    for (var f = fStart; f <= fEnd; f++) {
      var fx = f * fieldCell - offPx;
      var hf = hashSeed(f, seed + 1);
      var shade = isIceland
        ? (hf > 0.5 ? [54, 58, 46] : [40, 44, 38])
        : (hf > 0.6 ? [62, 74, 42] : (hf > 0.3 ? [46, 62, 38] : [56, 52, 40]));
      ctx.fillStyle = this.layerColor(shade, sky, 0.12, fogAmount);
      ctx.fillRect(fx, horizonY, fieldCell + 2, H * 0.12);
    }

    // Towns & trees
    var townDensity = this.nearestTownDensity(state);
    var cellW = 72;
    var cStart = Math.floor(offPx / cellW) - 1;
    var cEnd = Math.ceil((offPx + W) / cellW) + 1;
    var glowBoost = 1 + (audio ? audio.bass : 0) * 0.22;

    for (var k = cStart; k <= cEnd; k++) {
      var x = k * cellW - offPx;
      var h0 = hashSeed(k, seed + 5);
      var h1 = hashSeed(k, seed + 6);
      var h2 = hashSeed(k, seed + 7);
      var yBase = horizonY + 8 + h2 * 10;

      // Tree cluster
      if (!isIceland && h0 < 0.45) {
        var tx = x + h1 * 30;
        var tr = 14 + h2 * 18;
        ctx.fillStyle = this.layerColor([30, 44, 28], sky, 0.12, fogAmount);
        ctx.beginPath();
        ctx.arc(tx, yBase - tr * 0.7, tr, 0, Math.PI * 2);
        ctx.arc(tx + tr * 0.7, yBase - tr * 0.5, tr * 0.75, 0, Math.PI * 2);
        ctx.fill();
      }

      // House or church
      var houseChance = isIceland ? 0.12 + townDensity * 0.35 : 0.18 + townDensity * 0.65;
      if (h1 < houseChance) {
        var hw = 26 + h2 * 24;
        var hh = 18 + h0 * 16;
        var hx = x + 12;
        var hy = yBase - hh;

        ctx.fillStyle = this.layerColor([64, 58, 54], sky, 0.12, fogAmount);
        ctx.fillRect(hx, hy, hw, hh);

        // Pitched roof
        ctx.fillStyle = this.layerColor([78, 42, 38], sky, 0.12, fogAmount);
        ctx.beginPath();
        ctx.moveTo(hx - 3, hy);
        ctx.lineTo(hx + hw * 0.5, hy - 11 - h2 * 5);
        ctx.lineTo(hx + hw + 3, hy);
        ctx.closePath();
        ctx.fill();

        // Occasional church spire
        if (!isIceland && hashSeed(k, seed + 19) > 0.92 && townDensity > 0.35) {
          ctx.fillStyle = this.layerColor([56, 52, 50], sky, 0.12, fogAmount);
          ctx.fillRect(hx + hw * 0.35, hy - 34, 9, 34);
          ctx.beginPath();
          ctx.moveTo(hx + hw * 0.33, hy - 34);
          ctx.lineTo(hx + hw * 0.35 + 4.5, hy - 54);
          ctx.lineTo(hx + hw * 0.35 + 11, hy - 34);
          ctx.closePath();
          ctx.fill();
        }

        // Warm lit windows when dark
        if (sky.daylight < 0.5) {
          var nightVis = clamp((0.5 - sky.daylight) / 0.35, 0, 1);
          var cols = hw > 36 ? 3 : 2;
          for (var w = 0; w < cols; w++) {
            var wh = hashSeed(k * 7 + w, seed + 31);
            if (wh < 0.25) continue;
            var alpha = clamp((0.45 + 0.55 * wh) * nightVis * glowBoost, 0, 1);
            ctx.fillStyle = 'rgba(255, 207, 122, ' + alpha.toFixed(3) + ')';
            ctx.fillRect(hx + 5 + w * (hw / cols), hy + 5, 4, 5);
          }
        }
      }

      // Oncoming car headlights on Ring Road at night
      if (!state.route.catenary && sky.daylight < 0.45) {
        var carChance = hashSeed(k, seed + 88);
        if (carChance > 0.93) {
          var cx = ((k * cellW - offPx + this.time * 48) % (W + 200)) - 100;
          var cy = horizonY + 12;
          var cg = ctx.createRadialGradient(cx, cy, 1, cx, cy, 24);
          cg.addColorStop(0, 'rgba(255, 246, 210, 0.85)');
          cg.addColorStop(1, 'rgba(255, 246, 210, 0)');
          ctx.fillStyle = cg;
          ctx.beginPath();
          ctx.arc(cx, cy, 24, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  };

  Visualizer.prototype.drawEmbankment = function (ctx, state, sky, fogAmount) {
    var W = this.w;
    var H = this.h;
    var portrait = this.isPortrait();
    var pxPerM = this.pxPerMeter();
    var offPx = state.odometerM * pxPerM * 1.0;
    var seed = routeSeed(state.routeId) + 307;
    var bankY = H * (portrait ? 0.77 : 0.81);

    ctx.fillStyle = this.layerColor([26, 30, 24], sky, 0.05, fogAmount);
    ctx.fillRect(0, bankY, W, H - bankY);

    // Ballast / trackside shoulder line
    ctx.fillStyle = this.layerColor([42, 40, 38], sky, 0.03, fogAmount);
    ctx.fillRect(0, bankY + H * 0.07, W, H * 0.12);

    var cellW = 68;
    var cStart = Math.floor(offPx / cellW) - 1;
    var cEnd = Math.ceil((offPx + W) / cellW) + 1;
    ctx.fillStyle = this.layerColor([20, 28, 18], sky, 0.04, fogAmount);

    for (var k = cStart; k <= cEnd; k++) {
      var h0 = hashSeed(k, seed);
      if (h0 < 0.45) continue;
      var bx = k * cellW - offPx + hashSeed(k, seed + 1) * 34;
      var bw = 20 + hashSeed(k, seed + 2) * 34;
      var bh = 12 + hashSeed(k, seed + 3) * 24;
      ctx.beginPath();
      ctx.ellipse(bx, bankY + 4, bw, bh, 0, Math.PI, 0);
      ctx.fill();
    }
  };

  Visualizer.prototype.drawCatenary = function (ctx, state, sky) {
    var W = this.w;
    var H = this.h;
    var pxPerM = this.pxPerMeter();
    var parallax = 2.2;
    var offPx = state.odometerM * pxPerM * parallax;
    var hasCatenary = !state.route || state.route.catenary;
    var spacingPx = (hasCatenary ? 60 : 35) * pxPerM;

    var startIdx = Math.floor(offPx / spacingPx) - 1;
    var endIdx = Math.ceil((offPx + W) / spacingPx) + 1;
    var poleCol = lerpRgb(NIGHT_SIL_RGB, [28, 30, 34], sky.daylight);

    if (!hasCatenary) {
      // Roadside reflector bollards / wooden posts for Iceland
      var postH = H * 0.14;
      var baseY = H * 0.87;
      for (var i = startIdx; i <= endIdx; i++) {
        var px = i * spacingPx - offPx;
        ctx.fillStyle = rgbStr(poleCol, 0.88);
        ctx.fillRect(px - 2, baseY - postH, 4, postH);
        if (sky.daylight < 0.55) {
          ctx.fillStyle = 'rgba(255, 195, 95, 0.72)';
          ctx.fillRect(px - 1.5, baseY - postH + 4, 3, 5);
        }
      }
      return;
    }

    // Catenary wires (2-3 parabolic catenary spans with gentle railSway wave)
    var poleTopY = H * 0.12;
    var poleBottomY = H * 0.92;
    var armY = poleTopY + H * 0.08;
    var swayWave = Math.sin(this.time * Math.PI * 2 * 1.1) * state.railSway * 6;
    var wireAlpha = lerp(0.45, 0.65, sky.daylight);

    ctx.strokeStyle = rgbStr(poleCol, wireAlpha);
    ctx.lineWidth = 1.3;

    for (var w = startIdx; w < endIdx; w++) {
      var x1 = w * spacingPx - offPx;
      var x2 = (w + 1) * spacingPx - offPx;
      var xm = (x1 + x2) * 0.5;

      // Messenger wire (top)
      ctx.beginPath();
      ctx.moveTo(x1, armY - 18);
      ctx.quadraticCurveTo(xm, armY + 14 + swayWave, x2, armY - 18);
      ctx.stroke();

      // Contact wire (lower)
      ctx.beginPath();
      ctx.moveTo(x1, armY + 12);
      ctx.quadraticCurveTo(xm, armY + 18 + swayWave * 0.7, x2, armY + 12);
      ctx.stroke();

      // Secondary wire
      ctx.beginPath();
      ctx.moveTo(x1, armY + 26);
      ctx.quadraticCurveTo(xm, armY + 36 + swayWave * 0.5, x2, armY + 26);
      ctx.stroke();
    }

    // Poles with soft speed motion blur (> 60 km/h)
    var blurWidth = state.speedKmh > 60 ? clamp((state.speedKmh - 60) / 100, 0, 1) * 24 : 0;
    var copies = blurWidth > 2 ? 4 : 1;

    for (var p = startIdx; p <= endIdx; p++) {
      var x = p * spacingPx - offPx;
      for (var c = 0; c < copies; c++) {
        var dx = copies > 1 ? ((c / (copies - 1)) - 0.5) * blurWidth : 0;
        var a = copies > 1 ? 0.34 : 0.92;
        ctx.fillStyle = rgbStr(poleCol, a);
        ctx.fillRect(x + dx - 3.5, poleTopY, 7, poleBottomY - poleTopY);
        // Cantilever arm
        ctx.fillRect(x + dx - 3.5, armY - 20, 32, 3);
        ctx.fillRect(x + dx - 3.5, armY + 10, 26, 2.5);
      }
    }
  };

  Visualizer.prototype.drawFogVeil = function (ctx, state, audio, sky, fogAmount) {
    if (fogAmount <= 0.02) return;
    var W = this.w;
    var H = this.h;
    var bassMod = 1 + (audio ? audio.bass : 0) * 0.1;
    var a = clamp(fogAmount * 0.52 * bassMod, 0, 0.78);
    var fogRgb = lerpRgb([32, 36, 44], [210, 216, 222], sky.daylight);

    var g = ctx.createLinearGradient(0, H * 0.2, 0, H);
    g.addColorStop(0, rgbStr(fogRgb, a * 0.25));
    g.addColorStop(0.55, rgbStr(fogRgb, a * 0.85));
    g.addColorStop(1, rgbStr(fogRgb, a));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  };

  Visualizer.prototype.updateAndDrawWeather = function (ctx, sceneCanvas, state, audio, dt) {
    var w = state.weather || { kind: 'clear', intensity: 0 };
    var W = this.w;
    var H = this.h;

    if (w.kind === 'rain' || w.kind === 'storm') {
      var targetDrops = w.kind === 'storm'
        ? 140
        : Math.round(lerp(60, 120, clamp(w.intensity || 0.6, 0, 1)));

      while (this.drops.length < targetDrops) {
        var big = Math.random() < 0.32;
        this.drops.push({
          x: Math.random() * W,
          y: Math.random() * H,
          r: big ? (3.5 + Math.random() * 4.5) : (1.3 + Math.random() * 1.8),
          big: big,
          vy: big ? (45 + Math.random() * 85) : 0,
          trail: []
        });
      }
      if (this.drops.length > targetDrops) {
        this.drops.length = targetDrops;
      }

      var speedFactor = clamp(state.speedKmh / 160, 0, 1);
      var glareBoost = 1 + (audio ? audio.bass : 0) * 0.45;
      var dpr = this.dpr;

      for (var i = 0; i < this.drops.length; i++) {
        var d = this.drops[i];
        if (d.big) {
          d.trail.push({ x: d.x, y: d.y });
          if (d.trail.length > 7) d.trail.shift();

          var vy = d.vy * (0.7 + speedFactor * 0.6);
          var windSlant = state.isStationary ? -(((w.windKmh || 10) / 60) * 0.45) : -(speedFactor * 2.0);
          var vx = vy * windSlant;
          d.x += vx * dt;
          d.y += vy * dt;

          if (d.y > H + 20 || d.x < -20) {
            d.x = Math.random() * (W + 120);
            d.y = -10;
            d.trail.length = 0;
          }
        } else {
          var tremble = 0.3 + state.railSway * 0.9;
          d.x += (Math.random() - 0.5) * tremble;
          d.y += (Math.random() - 0.5) * tremble;
          if (d.x < 0) d.x += W;
          if (d.x > W) d.x -= W;
          if (d.y < 0) d.y += H;
          if (d.y > H) d.y -= H;
        }

        // Wet trail
        if (d.big && d.trail.length > 1) {
          ctx.strokeStyle = 'rgba(210, 225, 240, 0.16)';
          ctx.lineWidth = Math.max(1, d.r * 0.45);
          ctx.beginPath();
          ctx.moveTo(d.trail[0].x, d.trail[0].y);
          for (var t = 1; t < d.trail.length; t++) {
            ctx.lineTo(d.trail[t].x, d.trail[t].y);
          }
          ctx.stroke();
        }

        // Refraction inside drop
        if (d.r >= 2.2) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
          ctx.clip();

          var srcSize = Math.max(8, d.r * 3.5) * dpr;
          var sx = clamp((d.x - d.r * 1.75) * dpr, 0, sceneCanvas.width - srcSize);
          var sy = clamp((d.y - d.r * 1.75) * dpr, 0, sceneCanvas.height - srcSize);
          ctx.translate(d.x, d.y);
          ctx.scale(1, -1);
          ctx.drawImage(sceneCanvas, sx, sy, srcSize, srcSize, -d.r, -d.r, d.r * 2, d.r * 2);
          ctx.restore();
        }

        // Dark rim & specular highlight
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.32)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 255, 255, ' + clamp(0.42 * glareBoost, 0, 0.85).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(d.x - d.r * 0.32, d.y - d.r * 0.32, Math.max(0.7, d.r * 0.28), 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      this.drops.length = 0;
    }

    if (w.kind === 'snow') {
      var targetFlakes = Math.round(lerp(50, 120, clamp(w.intensity || 0.6, 0, 1)));
      while (this.flakes.length < targetFlakes) {
        this.flakes.push({
          x: Math.random() * W,
          y: Math.random() * H,
          r: 1 + Math.random() * 2.2,
          vy: 28 + Math.random() * 48,
          phase: Math.random() * Math.PI * 2
        });
      }
      if (this.flakes.length > targetFlakes) {
        this.flakes.length = targetFlakes;
      }

      var vxSnow = -(state.speedKmh * 2.6 + (w.windKmh || 10) * 1.2);
      ctx.fillStyle = 'rgba(240, 246, 255, 0.72)';
      for (var s = 0; s < this.flakes.length; s++) {
        var fl = this.flakes[s];
        fl.x += (vxSnow + Math.sin(this.time * 2 + fl.phase) * 14) * dt;
        fl.y += fl.vy * dt;
        if (fl.x < -10) fl.x += W + 20;
        if (fl.y > H + 10) {
          fl.y = -10;
          fl.x = Math.random() * (W + 40);
        }
        ctx.beginPath();
        ctx.arc(fl.x, fl.y, fl.r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      this.flakes.length = 0;
    }

    // Soft storm lightning flash (max 0.18 alpha, 400ms envelope, every 20-60s)
    if (w.kind === 'storm') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningAlpha = 0.4; // counts down from 0.4s
        this.lightningTimer = 20 + Math.random() * 40;
      }
      if (this.lightningAlpha > 0) {
        var norm = 1 - Math.abs(this.lightningAlpha - 0.2) / 0.2;
        var flashA = clamp(norm, 0, 1) * 0.18;
        ctx.fillStyle = 'rgba(215, 228, 255, ' + flashA.toFixed(3) + ')';
        ctx.fillRect(0, 0, W, H);
        this.lightningAlpha = Math.max(0, this.lightningAlpha - dt);
      }
    } else {
      this.lightningAlpha = 0;
    }
  };

  Visualizer.prototype.drawTunnelOverlay = function (ctx, state, dt) {
    var target = state.inTunnel ? 1 : 0;
    var rate = dt / 1.0;
    if (this.tunnelBlend < target) {
      this.tunnelBlend = Math.min(1, this.tunnelBlend + rate);
    } else if (this.tunnelBlend > target) {
      this.tunnelBlend = Math.max(0, this.tunnelBlend - rate);
    }
    if (this.tunnelBlend <= 0.01) return;

    var W = this.w;
    var H = this.h;
    ctx.fillStyle = 'rgba(2, 2, 4, ' + (this.tunnelBlend * 0.96).toFixed(3) + ')';
    ctx.fillRect(0, 0, W, H);

    // Passing orange tunnel lights every 25 m
    var pxPerM = Math.max(24, W * 0.025);
    var offPx = state.odometerM * pxPerM * 1.8;
    var spacing = 25 * pxPerM;
    var startI = Math.floor(offPx / spacing) - 1;
    var endI = Math.ceil((offPx + W) / spacing) + 1;
    var streakW = clamp(40 + state.speedKmh * 1.1, 40, 220);

    for (var i = startI; i <= endI; i++) {
      var lx = i * spacing - offPx;
      var ly = H * 0.34;
      var lg = ctx.createLinearGradient(lx - streakW, ly, lx + streakW, ly);
      lg.addColorStop(0, 'rgba(255, 145, 45, 0)');
      lg.addColorStop(0.5, 'rgba(255, 160, 60, ' + (0.45 * this.tunnelBlend).toFixed(3) + ')');
      lg.addColorStop(1, 'rgba(255, 145, 45, 0)');
      ctx.fillStyle = lg;
      ctx.fillRect(lx - streakW, ly - 5, streakW * 2, 10);
    }
  };

  Visualizer.prototype.drawStationaryMidground = function (ctx, state, audio, sky, fogAmount) {
    var W = this.w;
    var H = this.h;
    var portrait = this.isPortrait();
    var place = state.place || { name: 'Olomouc', terrain: 'city', region: 'cz', lat: 49.6, lon: 17.2 };
    var terrain = place.terrain || 'valley';
    var seed = routeSeed(place.name + '_' + (place.lat || 0).toFixed(2) + '_' + (place.lon || 0).toFixed(2)) + 223;
    var wind = (state.weather && state.weather.windKmh) || 10;
    var swayFactor = clamp(wind / 28, 0.18, 1.5);
    var bass = audio ? audio.bass : 0;
    var treble = audio ? audio.treble : 0;
    var glowBoost = 1 + bass * 0.32;
    var horizonY = H * (portrait ? 0.58 : 0.66);

    // 1. COAST: open bay, sun/moon water reflection, distant lighthouse, volcanic shore
    if (terrain === 'coast') {
      var seaGrad = ctx.createLinearGradient(0, horizonY, 0, H);
      seaGrad.addColorStop(0, rgbStr(lerpRgb(sky.hor, [24, 40, 62], 0.42)));
      seaGrad.addColorStop(1, rgbStr(lerpRgb(NIGHT_SIL_RGB, [14, 24, 38], sky.daylight)));
      ctx.fillStyle = seaGrad;
      ctx.fillRect(0, horizonY, W, H - horizonY);

      // Vertical reflection pillar on water
      var reflX = W * 0.55;
      var reflCol = lerpRgb([140, 175, 220], sky.hor, 0.78);
      for (var r = 0; r < 30; r++) {
        var frac = r / 30;
        var ry = horizonY + 5 + Math.pow(frac, 1.55) * (H - horizonY - 36);
        var rw = (18 + frac * 110) * (0.7 + 0.5 * hashSeed(r, seed));
        var rx = reflX + Math.sin(this.time * (0.6 + r * 0.05) + r) * (8 + frac * 24);
        ctx.fillStyle = rgbStr(reflCol, (0.14 + 0.14 * sky.daylight + treble * 0.08) * (1 - frac * 0.45));
        ctx.fillRect(rx - rw * 0.5, ry, rw, 1.6);
      }

      // Distant headland & lighthouse with slow rotating beam at dusk/night
      var lhX = W * 0.22;
      var lhY = horizonY + 4;
      ctx.fillStyle = this.layerColor([36, 40, 48], sky, 0.25, fogAmount);
      ctx.beginPath();
      ctx.moveTo(0, lhY + 8);
      ctx.lineTo(W * 0.32, lhY + 8);
      ctx.quadraticCurveTo(W * 0.2, lhY - 12, 0, lhY - 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(lhX - 3, lhY - 24, 6, 22);

      if (sky.daylight < 0.6) {
        var beamPulse = Math.pow(Math.max(0, Math.sin(this.time * 0.85)), 4);
        var beamA = clamp((0.6 - sky.daylight) * 0.9 * (0.25 + 0.75 * beamPulse), 0, 0.75);
        var bg = ctx.createRadialGradient(lhX, lhY - 23, 1, lhX, lhY - 23, 28 + beamPulse * 34);
        bg.addColorStop(0, 'rgba(255, 238, 175, ' + beamA.toFixed(3) + ')');
        bg.addColorStop(1, 'rgba(255, 238, 175, 0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(lhX, lhY - 23, 28 + beamPulse * 34, 0, Math.PI * 2);
        ctx.fill();
      }

      // Dark rocky foreground shore
      ctx.fillStyle = this.layerColor([20, 22, 26], sky, 0.04, fogAmount);
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (var x = 0; x <= W + 24; x += 24) {
        var yn = H * 0.86 - fbm1D(x * 0.008, seed + 5, 3) * H * 0.075;
        ctx.lineTo(x, yn);
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
      return;
    }

    // 2. CITY: historic skyline, spires/towers, night city glow dome, lit windows
    if (terrain === 'city') {
      // Warm night city light-dome above skyline
      if (sky.daylight < 0.55) {
        var domeA = clamp((0.55 - sky.daylight) / 0.55, 0, 1) * (0.22 + bass * 0.08);
        var dg = ctx.createRadialGradient(W * 0.5, horizonY + 20, W * 0.08, W * 0.5, horizonY + 20, W * 0.65);
        dg.addColorStop(0, 'rgba(255, 178, 92, ' + domeA.toFixed(3) + ')');
        dg.addColorStop(1, 'rgba(255, 178, 92, 0)');
        ctx.fillStyle = dg;
        ctx.fillRect(0, horizonY - H * 0.25, W, H * 0.45);
      }

      // Base city ground
      ctx.fillStyle = this.layerColor([36, 38, 42], sky, 0.16, fogAmount);
      ctx.fillRect(0, horizonY, W, H - horizonY);

      // Back skyline row with historic towers & domes
      var blocks = Math.max(18, Math.round(W / 44));
      var bwStep = W / blocks;
      for (var bi = 0; bi < blocks; bi++) {
        var bh0 = hashSeed(bi, seed + 11);
        var bh1 = hashSeed(bi, seed + 12);
        var bw = bwStep * (0.85 + bh0 * 0.45);
        var bh = 32 + bh1 * 64;
        var bx = bi * bwStep - 4;
        var by = horizonY + 26 - bh;

        ctx.fillStyle = this.layerColor([50, 48, 52], sky, 0.22, fogAmount);
        ctx.fillRect(bx, by, bw, bh + 30);

        // Pitched historic roof
        if (bh0 > 0.35) {
          ctx.fillStyle = this.layerColor([74, 42, 38], sky, 0.20, fogAmount);
          ctx.beginPath();
          ctx.moveTo(bx - 2, by);
          ctx.lineTo(bx + bw * 0.5, by - 10 - bh1 * 8);
          ctx.lineTo(bx + bw + 2, by);
          ctx.closePath();
          ctx.fill();
        }

        // Occasional historic church spire / town hall tower
        if (hashSeed(bi, seed + 29) > 0.84) {
          var tw = 12 + bh0 * 8;
          var th = 42 + bh1 * 38;
          var tx = bx + bw * 0.35;
          ctx.fillStyle = this.layerColor([46, 44, 50], sky, 0.20, fogAmount);
          ctx.fillRect(tx, by - th, tw, th);
          ctx.beginPath();
          ctx.moveTo(tx - 2, by - th);
          ctx.lineTo(tx + tw * 0.5, by - th - 28);
          ctx.lineTo(tx + tw + 2, by - th);
          ctx.closePath();
          ctx.fill();
          if (sky.daylight < 0.6) {
            // Tower clock glow
            ctx.fillStyle = 'rgba(255, 224, 150, 0.85)';
            ctx.beginPath();
            ctx.arc(tx + tw * 0.5, by - th + 12, 2.4, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Warm lit apartment windows
        if (sky.daylight < 0.62) {
          var wVis = clamp((0.62 - sky.daylight) / 0.4, 0, 1);
          var wCols = Math.max(2, Math.floor(bw / 10));
          var wRows = Math.max(2, Math.floor(bh / 12));
          for (var wr = 0; wr < wRows; wr++) {
            for (var wc = 0; wc < wCols; wc++) {
              var wh = hashSeed(bi * 53 + wr * 11 + wc, seed + 47);
              if (wh < 0.38) continue;
              var wa = clamp((0.4 + 0.55 * wh) * wVis * glowBoost, 0, 1);
              ctx.fillStyle = wh > 0.82
                ? 'rgba(255, 232, 178, ' + wa.toFixed(3) + ')'
                : 'rgba(255, 198, 110, ' + wa.toFixed(3) + ')';
              ctx.fillRect(bx + 4 + wc * (bw / wCols), by + 6 + wr * 11, 4, 5);
            }
          }
        }
      }

      // Near dark rooftop / park silhouette in foreground
      var fgCityY = H * (portrait ? 0.82 : 0.84);
      ctx.fillStyle = this.layerColor([16, 18, 22], sky, 0.03, fogAmount);
      ctx.fillRect(0, fgCityY, W, H - fgCityY);
      for (var pt = 0; pt < 6; pt++) {
        var px = (pt + 0.25) * (W / 6) + (hashSeed(pt, seed + 88) - 0.5) * 40;
        var pr = 24 + hashSeed(pt, seed + 89) * 26;
        var wb = Math.sin(this.time * 0.9 * swayFactor + pt) * 4 * swayFactor;
        ctx.beginPath();
        ctx.arc(px + wb, fgCityY - pr * 0.3, pr, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    // 3. MOUNTAINS: secondary jagged ridge + valley mist + alpine pine forest + lone cabin
    if (terrain === 'mountains') {
      // Mid mountain ridge
      ctx.fillStyle = this.layerColor([40, 50, 48], sky, 0.30, fogAmount);
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (var mx = 0; mx <= W + 16; mx += 16) {
        var mn = Math.pow(Math.abs(fbm1D(mx * 0.0045, seed + 61, 4) * 2 - 1), 0.78);
        ctx.lineTo(mx, horizonY + 14 - mn * H * 0.13);
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();

      // Soft valley mist layer between ridges
      var mistRgb = lerpRgb([36, 44, 56], [220, 228, 236], sky.daylight);
      var mg = ctx.createLinearGradient(0, horizonY - 24, 0, horizonY + 56);
      mg.addColorStop(0, rgbStr(mistRgb, 0));
      mg.addColorStop(0.5, rgbStr(mistRgb, 0.22 + bass * 0.06));
      mg.addColorStop(1, rgbStr(mistRgb, 0));
      ctx.fillStyle = mg;
      ctx.fillRect(0, horizonY - 24, W, 80);

      // Lone mountain chalet with warm light
      var cx = W * 0.68;
      var cy = horizonY + 34;
      ctx.fillStyle = this.layerColor([52, 42, 36], sky, 0.10, fogAmount);
      ctx.fillRect(cx, cy - 16, 28, 16);
      ctx.beginPath();
      ctx.moveTo(cx - 5, cy - 16);
      ctx.lineTo(cx + 14, cy - 28);
      ctx.lineTo(cx + 33, cy - 16);
      ctx.closePath();
      ctx.fill();
      if (sky.daylight < 0.75) {
        ctx.fillStyle = 'rgba(255, 212, 128, ' + clamp(0.88 * glowBoost, 0, 1).toFixed(3) + ')';
        ctx.fillRect(cx + 6, cy - 11, 5, 5);
        ctx.fillRect(cx + 16, cy - 11, 5, 5);
      }

      // Foreground swaying pine forest
      var fgMtnY = H * (portrait ? 0.78 : 0.80);
      ctx.fillStyle = this.layerColor([16, 24, 18], sky, 0.04, fogAmount);
      ctx.fillRect(0, fgMtnY, W, H - fgMtnY);
      var pines = Math.max(14, Math.round(W / 48));
      for (var pi = 0; pi < pines; pi++) {
        var ph0 = hashSeed(pi, seed + 71);
        var ptx = (pi + 0.15 + ph0 * 0.7) * (W / pines);
        var pth = 48 + hashSeed(pi, seed + 72) * 76;
        var pwb = Math.sin(this.time * (0.9 + ph0 * 0.5) * swayFactor + pi * 1.4) * 5 * swayFactor;
        ctx.beginPath();
        ctx.moveTo(ptx + pwb, fgMtnY + 12 - pth);
        ctx.lineTo(ptx - pth * 0.24, fgMtnY + 18);
        ctx.lineTo(ptx + pth * 0.24, fgMtnY + 18);
        ctx.closePath();
        ctx.fill();
      }
      return;
    }

    // 4. VALLEY / VILLAGE: rolling meadow, reflective river band, village & church, swaying trees
    ctx.fillStyle = this.layerColor([42, 56, 38], sky, 0.14, fogAmount);
    ctx.fillRect(0, horizonY, W, H - horizonY);

    // Reflective river / lake ribbon in the valley
    var rivY = horizonY + 26;
    var rivH = H * 0.075;
    var rivGrad = ctx.createLinearGradient(0, rivY, 0, rivY + rivH);
    rivGrad.addColorStop(0, rgbStr(lerpRgb(sky.hor, [32, 48, 62], 0.35), 0.75));
    rivGrad.addColorStop(1, rgbStr(lerpRgb(sky.zen, [20, 32, 42], 0.45), 0.65));
    ctx.fillStyle = rivGrad;
    ctx.fillRect(0, rivY, W, rivH);

    // Peaceful village silhouettes + church spire
    var houseCount = 9;
    var spacing = W / houseCount;
    for (var i = 0; i < houseCount; i++) {
      var h0 = hashSeed(i, seed + 3);
      var h1 = hashSeed(i, seed + 4);
      var h2 = hashSeed(i, seed + 5);
      if (h0 < 0.32) continue;
      var hw = 20 + h1 * 22;
      var hh = 14 + h2 * 16;
      var hx = i * spacing + h0 * 14;
      var hy = horizonY + 14 - hh;

      ctx.fillStyle = this.layerColor([56, 52, 50], sky, 0.14, fogAmount);
      ctx.fillRect(hx, hy, hw, hh);
      ctx.fillStyle = this.layerColor([74, 40, 36], sky, 0.14, fogAmount);
      ctx.beginPath();
      ctx.moveTo(hx - 2, hy);
      ctx.lineTo(hx + hw * 0.5, hy - 10);
      ctx.lineTo(hx + hw + 2, hy);
      ctx.closePath();
      ctx.fill();

      if (i === 4) {
        ctx.fillStyle = this.layerColor([50, 48, 48], sky, 0.14, fogAmount);
        ctx.fillRect(hx + hw * 0.35, hy - 30, 8, 30);
        ctx.beginPath();
        ctx.moveTo(hx + hw * 0.35 - 1, hy - 30);
        ctx.lineTo(hx + hw * 0.35 + 4, hy - 46);
        ctx.lineTo(hx + hw * 0.35 + 9, hy - 30);
        ctx.closePath();
        ctx.fill();
      }

      if (sky.daylight < 0.58) {
        var nVis = clamp((0.58 - sky.daylight) / 0.38, 0, 1);
        var cols = Math.max(2, Math.floor(hw / 11));
        for (var cl = 0; cl < cols; cl++) {
          var wh = hashSeed(i * 31 + cl, seed + 19);
          if (wh < 0.25) continue;
          var a = clamp((0.45 + 0.5 * wh) * nVis * glowBoost, 0, 1);
          ctx.fillStyle = 'rgba(255, 207, 122, ' + a.toFixed(3) + ')';
          ctx.fillRect(hx + 4 + cl * (hw / cols), hy + 5, 4, 5);
        }
      }
    }

    // Wind-swaying foreground trees
    var fgY = H * (portrait ? 0.80 : 0.82);
    ctx.fillStyle = this.layerColor([20, 26, 20], sky, 0.04, fogAmount);
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (var fx = 0; fx <= W + 20; fx += 20) {
      ctx.lineTo(fx, fgY - fbm1D(fx * 0.004, seed + 41, 3) * 24);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();

    var treeCount = Math.max(8, Math.round(W / 80));
    for (var ti = 0; ti < treeCount; ti++) {
      var th0 = hashSeed(ti, seed + 71);
      if (th0 < 0.25) continue;
      var ttx = (ti + 0.2 + th0 * 0.6) * (W / treeCount);
      var tty = fgY + 6;
      var treeH = 38 + hashSeed(ti, seed + 72) * 58;
      var windBend = Math.sin(this.time * (0.9 + th0 * 0.5) * swayFactor + ti * 1.7) * 5 * swayFactor;

      ctx.fillStyle = this.layerColor([16, 22, 16], sky, 0.03, fogAmount);
      ctx.beginPath();
      ctx.moveTo(ttx + windBend, tty - treeH);
      ctx.lineTo(ttx - treeH * 0.26, tty + 8);
      ctx.lineTo(ttx + treeH * 0.26, tty + 8);
      ctx.closePath();
      ctx.fill();
    }
  };

  Visualizer.prototype.drawWindowFinish = function (ctx, sky) {
    var W = this.w;
    var H = this.h;

    // Subtle interior warm glass reflection at night
    if (sky.daylight < 0.45) {
      var refA = clamp((0.45 - sky.daylight) / 0.45, 0, 1) * 0.05;
      var rg = ctx.createLinearGradient(0, H * 0.55, 0, H);
      rg.addColorStop(0, 'rgba(255, 195, 120, 0)');
      rg.addColorStop(1, 'rgba(255, 195, 120, ' + refA.toFixed(3) + ')');
      ctx.fillStyle = rg;
      ctx.fillRect(0, H * 0.55, W, H * 0.45);
    }

    // Film grain
    ctx.save();
    ctx.globalAlpha = 0.035;
    var ox = Math.floor(Math.random() * 256);
    var oy = Math.floor(Math.random() * 256);
    for (var gx = -ox; gx < W; gx += 256) {
      for (var gy = -oy; gy < H; gy += 256) {
        ctx.drawImage(this.grainCanvas, gx, gy);
      }
    }
    ctx.restore();

    // Window vignette & dark frame
    var maxR = Math.hypot(W, H) * 0.56;
    var vg = ctx.createRadialGradient(W * 0.5, H * 0.5, maxR * 0.55, W * 0.5, H * 0.5, maxR);
    vg.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vg.addColorStop(1, 'rgba(0, 0, 0, 0.56)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  };

  Visualizer.prototype.renderCinema = function (state, audio, dt) {
    var sctx = this.sceneCtx;
    var mctx = this.ctx;
    var W = this.w;
    var H = this.h;
    var cloud = state.weather ? state.weather.cloud : 20;
    var sky = sampleSkyColors(state.sunAlt, cloud);
    var fogAmount = state.weather && state.weather.kind === 'fog' ? 0.85 : 0;

    var swayY = state.isStationary ? 0 : Math.sin(this.time * Math.PI * 2 * 1.3) * state.railSway * 3;
    sctx.save();
    sctx.fillStyle = '#000';
    sctx.fillRect(0, 0, W, H);
    sctx.translate(0, swayY);

    this.drawSky(sctx, state, audio, sky);
    this.drawDistantHorizon(sctx, state, sky, fogAmount);
    if (state.isStationary) {
      this.drawStationaryMidground(sctx, state, audio, sky, fogAmount);
      this.drawFogVeil(sctx, state, audio, sky, fogAmount);
    } else {
      this.drawMidHills(sctx, state, sky, fogAmount);
      this.drawMidground(sctx, state, audio, sky, fogAmount);
      this.drawFogVeil(sctx, state, audio, sky, fogAmount);
      this.drawEmbankment(sctx, state, sky, fogAmount);
      this.drawCatenary(sctx, state, sky);
    }
    sctx.restore();

    if (!state.isStationary) {
      this.drawTunnelOverlay(sctx, state, dt);
    }

    // Copy scene to main canvas and render glass refraction + frame
    mctx.drawImage(this.sceneCanvas, 0, 0, this.sceneCanvas.width, this.sceneCanvas.height, 0, 0, W, H);
    this.updateAndDrawWeather(mctx, this.sceneCanvas, state, audio, dt);
    this.drawWindowFinish(mctx, sky);
  };

  // --- Night Radar & Telemetry HUD ---
  Visualizer.prototype.updateSpectrogram = function (audio) {
    var sc = this.specCtx;
    var sw = this.specCanvas.width;
    var sh = this.specCanvas.height;
    sc.drawImage(this.specCanvas, 1, 0, sw - 1, sh, 0, 0, sw - 1, sh);
    sc.fillStyle = '#000';
    sc.fillRect(sw - 1, 0, 1, sh);

    if (!audio || !audio.active || !audio.spectrum) return;
    var spec = audio.spectrum;
    var n = spec.length;
    var isAmber = this.theme === 'amber';

    for (var row = 0; row < sh; row++) {
      var frac = 1 - row / (sh - 1); // low freqs at bottom
      var idx = Math.min(n - 1, Math.floor(Math.pow(frac, 2.2) * (n * 0.75)));
      var val = spec[idx] / 255;
      if (val < 0.04) continue;
      if (isAmber) {
        sc.fillStyle = 'rgba(255, ' + Math.round(120 + val * 100) + ', ' + Math.round(val * 40) + ', ' + clamp(val * 1.2, 0.1, 1).toFixed(2) + ')';
      } else {
        sc.fillStyle = 'rgba(' + Math.round(90 + val * 130) + ', ' + Math.round(185 + val * 60) + ', 255, ' + clamp(val * 1.2, 0.1, 1).toFixed(2) + ')';
      }
      sc.fillRect(sw - 1, row, 1, 1);
    }
  };

  Visualizer.prototype.drawRadar = function (ctx, state, audio, opts) {
    var transparent = opts && opts.transparent;
    var W = this.w;
    var H = this.h;
    var isAmber = this.theme === 'amber';
    var pri = isAmber ? '#ffb000' : '#8fd8ff';
    var dim = isAmber ? 'rgba(255, 176, 0, 0.22)' : 'rgba(143, 216, 255, 0.22)';
    var grid = isAmber ? 'rgba(255, 176, 0, 0.07)' : 'rgba(143, 216, 255, 0.07)';
    var mono = 'ui-monospace, "SF Mono", Menlo, "Roboto Mono", monospace';

    if (!transparent) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
    }

    // Subtle radar grid
    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    var step = 48;
    ctx.beginPath();
    for (var gx = step; gx < W; gx += step) {
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, H);
    }
    for (var gy = step; gy < H; gy += step) {
      ctx.moveTo(0, gy);
      ctx.lineTo(W, gy);
    }
    ctx.stroke();

    var pad = Math.max(12, Math.min(22, W * 0.025));
    var topY = 70;
    var statusH = 34;
    var availH = H - topY - statusH - pad;

    if (W < 680 || this.isPortrait()) {
      // Portrait / narrow mobile: clean vertical stack across full width
      var boxW = W - pad * 2;
      var gap = 10;
      var mapH = Math.max(130, availH * 0.35);
      var sunH = Math.max(92, availH * 0.20);
      var speedH = Math.max(115, availH * 0.25);
      var specH = Math.max(70, availH - mapH - sunH - speedH - gap * 3);

      var y1 = topY;
      var y2 = y1 + mapH + gap;
      var y3 = y2 + sunH + gap;
      var y4 = y3 + speedH + gap;

      if (state.isStationary) {
        this.drawRadarPlaceCompass(ctx, state, pad, y1, boxW, mapH, pri, dim, mono);
        this.drawRadarSun(ctx, state, pad, y2, boxW, sunH, pri, dim, mono);
        this.drawRadarAtmosphere(ctx, state, audio, pad, y3, boxW, speedH, pri, dim, mono);
      } else {
        this.drawRadarMap(ctx, state, pad, y1, boxW, mapH, pri, dim, mono);
        this.drawRadarSun(ctx, state, pad, y2, boxW, sunH, pri, dim, mono);
        this.drawRadarSpeed(ctx, state, pad, y3, boxW, speedH, pri, dim, mono);
      }
      this.drawRadarSpectrogram(ctx, audio, pad, y4, boxW, specH, pri, dim, mono);
    } else {
      // Landscape: route map / place compass on left (~56%), telemetry stack on right
      var mapW = W * 0.56 - pad * 1.5;
      var rightX = pad + mapW + pad;
      var rightW = W - rightX - pad;

      if (state.isStationary) {
        this.drawRadarPlaceCompass(ctx, state, pad, topY, mapW, availH, pri, dim, mono);
      } else {
        this.drawRadarMap(ctx, state, pad, topY, mapW, availH, pri, dim, mono);
      }

      var panelGap = 12;
      var sunH2 = Math.max(96, availH * 0.28);
      var speedH2 = Math.max(115, availH * 0.36);
      var specH2 = Math.max(76, availH - sunH2 - speedH2 - panelGap * 2);

      this.drawRadarSun(ctx, state, rightX, topY, rightW, sunH2, pri, dim, mono);
      if (state.isStationary) {
        this.drawRadarAtmosphere(ctx, state, audio, rightX, topY + sunH2 + panelGap, rightW, speedH2, pri, dim, mono);
      } else {
        this.drawRadarSpeed(ctx, state, rightX, topY + sunH2 + panelGap, rightW, speedH2, pri, dim, mono);
      }
      this.drawRadarSpectrogram(ctx, audio, rightX, topY + sunH2 + speedH2 + panelGap * 2, rightW, specH2, pri, dim, mono);
    }

    // Bottom status bar
    this.drawRadarStatus(ctx, state, pad, H - statusH + 4, W - pad * 2, pri, dim, mono);
  };

  Visualizer.prototype.drawRadarBox = function (ctx, x, y, w, h, dim) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = dim;
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);
  };

  Visualizer.prototype.drawRadarMap = function (ctx, state, x, y, w, h, pri, dim, mono) {
    this.drawRadarBox(ctx, x, y, w, h, dim);
    var route = state.route;
    if (!route || !route.points || route.points.length < 2) return;

    var pts = route.points;
    var minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    for (var i = 0; i < pts.length; i++) {
      if (pts[i].lat < minLat) minLat = pts[i].lat;
      if (pts[i].lat > maxLat) maxLat = pts[i].lat;
      if (pts[i].lon < minLon) minLon = pts[i].lon;
      if (pts[i].lon > maxLon) maxLon = pts[i].lon;
    }

    var midLat = (minLat + maxLat) * 0.5;
    var cosLat = Math.cos(midLat * RAD);
    var spanLon = Math.max(0.05, (maxLon - minLon) * cosLat);
    var spanLat = Math.max(0.05, maxLat - minLat);

    var innerPad = 36;
    var availW = Math.max(60, w - innerPad * 2);
    var availH = Math.max(60, h - innerPad * 2 - 22);
    var scale = Math.min(availW / spanLon, availH / spanLat);
    var ox = x + (w - spanLon * scale) * 0.5;
    var oy = y + (h - 22 - spanLat * scale) * 0.5;

    function toXY(lat, lon) {
      return {
        x: ox + (lon - minLon) * cosLat * scale,
        y: oy + (maxLat - lat) * scale
      };
    }

    // Remaining route (dim)
    ctx.strokeStyle = dim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (var j = 0; j < pts.length; j++) {
      var pj = toXY(pts[j].lat, pts[j].lon);
      if (j === 0) ctx.moveTo(pj.x, pj.y);
      else ctx.lineTo(pj.x, pj.y);
    }
    ctx.stroke();

    // Traveled route (bright + glow)
    ctx.save();
    ctx.strokeStyle = pri;
    ctx.lineWidth = 2.6;
    ctx.shadowColor = pri;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    var trainXY = toXY(state.lat, state.lon);
    var started = false;
    for (var k = 0; k < pts.length; k++) {
      if (pts[k].distM <= state.distM) {
        var pk = toXY(pts[k].lat, pts[k].lon);
        if (!started) {
          ctx.moveTo(pk.x, pk.y);
          started = true;
        } else {
          ctx.lineTo(pk.x, pk.y);
        }
      } else {
        break;
      }
    }
    var curRoutePos = route.posAt(state.distM);
    var curXY = toXY(curRoutePos.lat, curRoutePos.lon);
    if (started) {
      ctx.lineTo(curXY.x, curXY.y);
      ctx.stroke();
    }
    ctx.restore();

    // GPS trail
    if (state.mode === 'gps' && state.trail && state.trail.length > 1) {
      ctx.strokeStyle = pri;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (var t = 0; t < state.trail.length; t++) {
        var tp = toXY(state.trail[t].lat, state.trail[t].lon);
        if (t === 0) ctx.moveTo(tp.x, tp.y);
        else ctx.lineTo(tp.x, tp.y);
      }
      ctx.stroke();
    }

    // Stations & non-overlapping labels (prioritize major stops first)
    ctx.font = '11px ' + mono;
    ctx.textBaseline = 'middle';
    for (var s = 0; s < pts.length; s++) {
      var sp = toXY(pts[s].lat, pts[s].lon);
      var passed = pts[s].distM <= state.distM;
      ctx.fillStyle = passed ? pri : dim;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, pts[s].stop ? 3.5 : 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    var order = [];
    for (var s1 = 0; s1 < pts.length; s1++) {
      if (pts[s1].stop || s1 === 0 || s1 === pts.length - 1) order.push(s1);
    }
    for (var s2 = 0; s2 < pts.length; s2++) {
      if (!pts[s2].stop && s2 !== 0 && s2 !== pts.length - 1) order.push(s2);
    }

    var placedBoxes = [];
    for (var oi = 0; oi < order.length; oi++) {
      var idx = order[oi];
      var pt = pts[idx];
      var pxy = toXY(pt.lat, pt.lon);
      var tw = ctx.measureText(pt.name).width;
      var th = 14;
      var candidates = [
        { dx: 8, dy: -10, align: 'left' },
        { dx: 8, dy: 12, align: 'left' },
        { dx: -8, dy: -10, align: 'right' },
        { dx: -8, dy: 12, align: 'right' }
      ];
      for (var ci = 0; ci < candidates.length; ci++) {
        var c = candidates[ci];
        var lx = pxy.x + c.dx;
        var ly = pxy.y + c.dy;
        var bx1 = c.align === 'left' ? lx - 2 : lx - tw - 2;
        var bx2 = c.align === 'left' ? lx + tw + 2 : lx + 2;
        var by1 = ly - th * 0.5;
        var by2 = ly + th * 0.5;
        if (bx1 < x + 6 || bx2 > x + w - 6 || by1 < y + 24 || by2 > y + h - 24) continue;
        var hit = false;
        for (var bi = 0; bi < placedBoxes.length; bi++) {
          var b = placedBoxes[bi];
          if (bx1 < b[2] && bx2 > b[0] && by1 < b[3] && by2 > b[1]) {
            hit = true;
            break;
          }
        }
        if (!hit) {
          placedBoxes.push([bx1, by1, bx2, by2]);
          ctx.textAlign = c.align;
          ctx.fillStyle = pt.distM <= state.distM ? pri : 'rgba(255,255,255,0.62)';
          ctx.fillText(pt.name, lx, ly);
          break;
        }
      }
    }

    // Pulsing train position + heading arrow
    var pulse = 6 + Math.sin(this.time * 4) * 3.5;
    ctx.strokeStyle = pri;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(trainXY.x, trainXY.y, pulse, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.translate(trainXY.x, trainXY.y);
    ctx.rotate(state.heading * RAD);
    ctx.fillStyle = pri;
    ctx.shadowColor = pri;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Header + next waypoint footer
    ctx.fillStyle = pri;
    ctx.font = '11px ' + mono;
    ctx.textAlign = 'left';
    ctx.fillText(route.name.toUpperCase(), x + 12, y + 16);

    if (state.nextWp) {
      ctx.fillStyle = pri;
      ctx.fillText(
        'DALŠÍ: ' + state.nextWp.name.toUpperCase() + ' · ' + (state.nextWp.distM / 1000).toFixed(1) + ' km',
        x + 12,
        y + h - 14
      );
    }
  };

  Visualizer.prototype.drawRadarSun = function (ctx, state, x, y, w, h, pri, dim, mono) {
    this.drawRadarBox(ctx, x, y, w, h, dim);
    var dayKey = Math.round(state.lat * 2) + '_' + Math.round(state.lon * 2) + '_' + state.simDate.getUTCDate();
    if (dayKey !== this.cachedDayCurveKey) {
      this.cachedDayCurveKey = dayKey;
      this.cachedDayCurve = Sun.dayCurve(state.lat, state.lon, state.simDate, 15);
    }

    var padX = 12;
    var padY = 24;
    var gw = w - padX * 2;
    var gh = h - padY - 12;

    var minAlt = -18;
    var maxAlt = 22;
    for (var m = 0; m < this.cachedDayCurve.length; m++) {
      var ca = this.cachedDayCurve[m].altitude;
      if (ca - 6 < minAlt) minAlt = ca - 6;
      if (ca + 6 > maxAlt) maxAlt = ca + 6;
    }
    var altSpan = Math.max(20, maxAlt - minAlt);

    function altToY(alt) {
      var frac = clamp((alt - minAlt) / altSpan, 0, 1);
      return y + padY + gh * (1 - frac);
    }

    // Horizon 0°, -6°, -12°
    var y0 = altToY(0);
    ctx.strokeStyle = dim;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + padX, y0);
    ctx.lineTo(x + padX + gw, y0);
    ctx.stroke();

    ctx.save();
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(x + padX, altToY(-6));
    ctx.lineTo(x + padX + gw, altToY(-6));
    ctx.moveTo(x + padX, altToY(-12));
    ctx.lineTo(x + padX + gw, altToY(-12));
    ctx.stroke();
    ctx.restore();

    // Curve
    ctx.save();
    ctx.strokeStyle = pri;
    ctx.lineWidth = 1.6;
    ctx.shadowColor = pri;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    for (var i = 0; i < this.cachedDayCurve.length; i++) {
      var pt = this.cachedDayCurve[i];
      var cx = x + padX + (pt.hour / 24) * gw;
      var cy = altToY(pt.altitude);
      if (i === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    }
    ctx.stroke();
    ctx.restore();

    // Current dot
    var solarH = state.timeOverride !== null
      ? state.timeOverride
      : Sun.localSolarHour(state.lon, state.simDate);
    var dotX = x + padX + (solarH / 24) * gw;
    var dotY = altToY(state.sunAlt);
    ctx.fillStyle = pri;
    ctx.beginPath();
    ctx.arc(dotX, dotY, 4, 0, Math.PI * 2);
    ctx.fill();

    var altSign = state.sunAlt < 0 ? '−' : '+';
    ctx.font = '11px ' + mono;
    ctx.textAlign = 'left';
    ctx.fillStyle = pri;
    ctx.fillText(
      'SLUNCE ' + altSign + Math.abs(state.sunAlt).toFixed(1) + '° · ' + state.phase.label.toUpperCase(),
      x + 12,
      y + 14
    );
  };

  Visualizer.prototype.drawRadarSpeed = function (ctx, state, x, y, w, h, pri, dim, mono) {
    this.drawRadarBox(ctx, x, y, w, h, dim);

    ctx.fillStyle = pri;
    ctx.font = '600 28px ' + mono;
    ctx.textAlign = 'left';
    ctx.fillText(Math.round(state.speedKmh) + ' km/h', x + 12, y + 26);

    ctx.font = '11px ' + mono;
    ctx.textAlign = 'right';
    ctx.fillText('KOLÉBÁNÍ ' + Math.round(state.railSway * 100) + '%', x + w - 12, y + 22);

    var gx = x + 12;
    var gw = w - 24;
    var speedGy = y + 52;
    var speedGh = Math.max(24, (h - 66) * 0.62);
    var swayGy = speedGy + speedGh + 10;
    var swayGh = Math.max(14, (h - 66) * 0.34);

    // Speed history (0..160 km/h)
    if (this.speedHistory.length > 1) {
      ctx.save();
      ctx.strokeStyle = pri;
      ctx.lineWidth = 1.6;
      ctx.shadowColor = pri;
      ctx.shadowBlur = 6;
      ctx.beginPath();
      for (var i = 0; i < this.speedHistory.length; i++) {
        var sx = gx + (i / 299) * gw;
        var sy = speedGy + speedGh * (1 - clamp(this.speedHistory[i] / 160, 0, 1));
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Sway history
    ctx.strokeStyle = dim;
    ctx.beginPath();
    ctx.moveTo(gx, swayGy);
    ctx.lineTo(gx + gw, swayGy);
    ctx.stroke();

    if (this.swayHistory.length > 1) {
      ctx.strokeStyle = pri;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (var j = 0; j < this.swayHistory.length; j++) {
        var rx = gx + (j / 299) * gw;
        var ry = swayGy + swayGh * (1 - clamp(this.swayHistory[j], 0, 1));
        if (j === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.stroke();
    }
  };

  Visualizer.prototype.drawRadarSpectrogram = function (ctx, audio, x, y, w, h, pri, dim, mono) {
    this.drawRadarBox(ctx, x, y, w, h, dim);
    if (audio && audio.active) {
      ctx.drawImage(this.specCanvas, x + 2, y + 18, w - 4, Math.max(10, h - 20));
      ctx.fillStyle = pri;
      ctx.font = '10px ' + mono;
      ctx.textAlign = 'left';
      ctx.fillText('SPEKTROGRAM', x + 10, y + 11);
    } else {
      ctx.fillStyle = dim;
      ctx.font = '12px ' + mono;
      ctx.textAlign = 'center';
      ctx.fillText('AUDIO OFF', x + w * 0.5, y + h * 0.54);
    }
  };

  Visualizer.prototype.drawRadarPlaceCompass = function (ctx, state, x, y, w, h, pri, dim, mono) {
    this.drawRadarBox(ctx, x, y, w, h, dim);
    var place = state.place || { name: 'Místo', elevationM: 0 };
    var cx = x + w * 0.5;
    var cy = y + h * 0.52;
    var r = Math.max(36, Math.min(w, h) * 0.34);

    // Concentric compass rings
    ctx.strokeStyle = dim;
    ctx.lineWidth = 1;
    for (var ring = 1; ring <= 3; ring++) {
      ctx.beginPath();
      ctx.arc(cx, cy, (r * ring) / 3, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crosshair + cardinal points
    ctx.beginPath();
    ctx.moveTo(cx - r - 6, cy); ctx.lineTo(cx + r + 6, cy);
    ctx.moveTo(cx, cy - r - 6); ctx.lineTo(cx, cy + r + 6);
    ctx.stroke();

    ctx.font = '11px ' + mono;
    ctx.fillStyle = dim;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('S', cx, cy - r - 14);
    ctx.fillText('J', cx, cy + r + 14);
    ctx.fillText('V', cx + r + 14, cy);
    ctx.fillText('Z', cx - r - 14, cy);

    // Wind vector (dashed)
    var windDir = (state.weather && typeof state.weather.windDir === 'number') ? state.weather.windDir : 240;
    var wRad = (windDir - 90) * RAD;
    var wLen = r * clamp(((state.weather && state.weather.windKmh) || 10) / 45, 0.25, 0.95);
    ctx.save();
    ctx.strokeStyle = pri;
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(wRad) * wLen, cy + Math.sin(wRad) * wLen);
    ctx.stroke();
    ctx.restore();

    // Sun azimuth ray + marker
    var azRad = (state.sunAz - 90) * RAD;
    var sunDist = r * clamp(1 - Math.max(0, state.sunAlt) / 90, 0.22, 1.0);
    var sx = cx + Math.cos(azRad) * sunDist;
    var sy = cy + Math.sin(azRad) * sunDist;

    ctx.save();
    ctx.strokeStyle = pri;
    ctx.lineWidth = 1.8;
    ctx.shadowColor = pri;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(sx, sy);
    ctx.stroke();
    ctx.fillStyle = pri;
    ctx.beginPath();
    ctx.arc(sx, sy, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Header & footer
    var elevStr = typeof place.elevationM === 'number' ? (' · ' + place.elevationM + ' M N. M.') : '';
    ctx.fillStyle = pri;
    ctx.font = '11px ' + mono;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('MÍSTO: ' + place.name.toUpperCase() + elevStr, x + 12, y + 18, w - 24);
    ctx.fillText(
      'AZIMUT SLUNCE ' + Math.round(state.sunAz) + '° · VÍTR ' + Math.round(windDir) + '°',
      x + 12,
      y + h - 12,
      w - 24
    );
  };

  Visualizer.prototype.drawRadarAtmosphere = function (ctx, state, audio, x, y, w, h, pri, dim, mono) {
    this.drawRadarBox(ctx, x, y, w, h, dim);
    var wt = state.weather || { tempC: 10, windKmh: 10, cloud: 20 };

    ctx.fillStyle = pri;
    ctx.font = '600 28px ' + mono;
    ctx.textAlign = 'left';
    ctx.fillText(Math.round(wt.tempC) + ' °C', x + 12, y + 32);

    ctx.font = '11px ' + mono;
    ctx.textAlign = 'right';
    ctx.fillText('VÍTR ' + Math.round(wt.windKmh) + ' KM/H · OBLAČNO ' + Math.round(wt.cloud) + '%', x + w - 12, y + 26, w * 0.62);

    // 3 Audio reactivity bars (Bass / Mid / Treble)
    var bars = [
      { label: 'BASY', val: audio ? audio.bass : 0 },
      { label: 'STŘEDY', val: audio ? audio.mid : 0 },
      { label: 'VÝŠKY', val: audio ? audio.treble : 0 }
    ];
    var barStartY = y + 52;
    var rowH = Math.min(22, (h - 62) / 3);
    var labelW = 54;
    var maxBarW = Math.max(40, w - 24 - labelW);

    ctx.textAlign = 'left';
    for (var i = 0; i < bars.length; i++) {
      var by = barStartY + i * rowH;
      ctx.fillStyle = dim;
      ctx.fillText(bars[i].label, x + 12, by + 10);
      ctx.fillRect(x + 12 + labelW, by + 2, maxBarW, 8);
      ctx.fillStyle = pri;
      ctx.fillRect(x + 12 + labelW, by + 2, maxBarW * clamp(bars[i].val * 1.4, 0, 1), 8);
    }

    if (audio && audio.externalActive) {
      ctx.fillStyle = pri;
      ctx.font = '10px ' + mono;
      ctx.textAlign = 'right';
      ctx.fillText('● EXTERNÍ ZVUK', x + w - 12, y + h - 8);
    }
  };

  Visualizer.prototype.drawRadarStatus = function (ctx, state, x, y, w, pri, dim, mono) {
    var statusLabel = state.isStationary ? (state.gpsStatus === 'live' ? 'GPS MÍSTO' : 'MÍSTO')
      : state.gpsStatus === 'sim' ? 'SIM'
      : state.gpsStatus === 'live' ? 'LIVE'
      : state.gpsStatus === 'dead-reckoning' ? ('DR ' + Math.round(state.drSec) + ' s')
      : state.gpsStatus === 'lost' ? 'LOST'
      : 'ČEKÁM GPS';

    var wLabel = WEATHER_CZ[(state.weather && state.weather.kind) || 'clear'] || 'jasno';
    var temp = state.weather ? Math.round(state.weather.tempC) + '°C' : '--°C';
    var wind = state.weather ? Math.round(state.weather.windKmh) + ' km/h' : '--';
    var tunnelPart = state.inTunnel ? (' · TUNEL: ' + state.tunnelName) : '';
    var trackPart = state.nowPlaying ? (' · ♪ ' + state.nowPlaying) : '';

    var line = statusLabel +
      ' · ' + state.lat.toFixed(4) + '°N ' + state.lon.toFixed(4) + '°E' +
      ' · ' + wLabel.toUpperCase() + ' ' + temp + ' · VÍTR ' + wind + tunnelPart + trackPart;

    ctx.fillStyle = pri;
    ctx.font = (w < 460 ? '10px ' : '11px ') + mono;
    ctx.textAlign = 'left';
    ctx.fillText(line, x, y + 14, w);
  };

  Visualizer.prototype.render = function (state, audio, dt) {
    var safeDt = clamp(dt || 0.016, 0, 0.1);
    this.time += safeDt;

    this.historySampleAccum += safeDt;
    if (this.historySampleAccum >= 1) {
      this.historySampleAccum -= 1;
      this.speedHistory.push(state.speedKmh);
      this.swayHistory.push(state.railSway);
      if (this.speedHistory.length > 300) this.speedHistory.shift();
      if (this.swayHistory.length > 300) this.swayHistory.shift();
    }

    if (audio && audio.active && (this.view === 'radar' || this.view === 'hybrid')) {
      this.updateSpectrogram(audio);
    }

    if (this.view === 'cinema') {
      this.renderCinema(state, audio, safeDt);
    } else if (this.view === 'radar') {
      this.drawRadar(this.ctx, state, audio, { transparent: false });
    } else {
      this.renderCinema(state, audio, safeDt);
      this.ctx.save();
      this.ctx.globalAlpha = 0.55;
      this.drawRadar(this.ctx, state, audio, { transparent: true });
      this.ctx.restore();
    }
  };

  KZO.Visualizer = Visualizer;
  KZO.WEATHER_CZ = WEATHER_CZ;
})(typeof window !== 'undefined' ? window : globalThis);
