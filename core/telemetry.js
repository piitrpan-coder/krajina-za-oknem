(function (root) {
  'use strict';

  var KZO = root.KZO = root.KZO || {};
  var Sun = KZO.Sun;
  var getRoute = KZO.getRoute;
  var getPlace = KZO.getPlace;
  var haversine = KZO.haversine;
  var RAD = Math.PI / 180;

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  function hash1(x) {
    var s = Math.sin(x * 127.1 + 31.7) * 43758.5453;
    return s - Math.floor(s);
  }

  function noise1D(x) {
    var i = Math.floor(x);
    var f = x - i;
    var u = f * f * (3 - 2 * f);
    return hash1(i) * (1 - u) + hash1(i + 1) * u;
  }

  // --- TrainPhysics (Simulation along a route) ---
  function TrainPhysics(route) {
    this.route = route;
    this.distM = 0;
    this.speedMs = 0;
    this.dwellTimer = 0;
    this.stoppedAtIdx = -1;
    this.endWaitTimer = 0;
    this.finished = false;
    this.manualSpeedKmh = null;
    this.timeScale = 1;
    this.paused = false;
    this.triggeredWp = {};
    this.reset(true);
  }

  TrainPhysics.prototype.setRoute = function (route) {
    this.route = route;
    this.reset(true);
  };

  TrainPhysics.prototype.reset = function (initialStart) {
    this.distM = initialStart ? Math.min(2000, this.route.lengthM * 0.1) : 0;
    var startKmh = this.route.region === 'is' ? 70 : 110;
    this.speedMs = initialStart ? startKmh / 3.6 : 0;
    this.dwellTimer = 0;
    this.stoppedAtIdx = initialStart ? 0 : -1;
    this.passedM = this.distM;
    this.endWaitTimer = 0;
    this.finished = false;
    this.triggeredWp = {};
    if (initialStart && this.route.points.length > 0) {
      this.triggeredWp[0] = true;
    }
  };

  TrainPhysics.prototype.nextStopDist = function () {
    var pts = this.route.points;
    for (var i = 0; i < pts.length; i++) {
      if (pts[i].stop && i > this.stoppedAtIdx && pts[i].distM > this.passedM) {
        return { idx: i, dist: Math.max(0, pts[i].distM - this.distM), dwell: pts[i].dwell || 30 };
      }
    }
    var lastIdx = pts.length - 1;
    return { idx: lastIdx, dist: Math.max(0, this.route.lengthM - this.distM), dwell: 20 };
  };

  TrainPhysics.prototype.arriveAt = function (stop) {
    this.distM = this.route.points[stop.idx].distM;
    this.speedMs = 0;
    if (stop.idx === this.route.points.length - 1) {
      this.finished = true;
      this.endWaitTimer = 20;
    } else {
      this.stoppedAtIdx = stop.idx;
      this.dwellTimer = stop.dwell;
    }
  };

  TrainPhysics.prototype.step = function (realDt) {
    if (this.paused) return {};
    var total = realDt * this.timeScale;
    var n = Math.max(1, Math.ceil(total / 0.25));
    var result = {};
    for (var i = 0; i < n; i++) {
      if (this.advance(total / n).restartLoop) result.restartLoop = true;
    }
    return result;
  };

  TrainPhysics.prototype.advance = function (simDt) {
    var pts = this.route.points;

    if (this.finished) {
      this.speedMs = 0;
      this.endWaitTimer -= simDt;
      if (this.endWaitTimer <= 0) {
        this.reset(false);
        return { restartLoop: true };
      }
      return {};
    }

    if (this.dwellTimer > 0) {
      this.speedMs = 0;
      this.dwellTimer -= simDt;
      if (this.dwellTimer <= 0) {
        this.dwellTimer = 0;
      }
      return {};
    }

    var targetMs;
    var accel;
    var decel;

    var ns = null;
    if (this.manualSpeedKmh !== null) {
      // Stations driven through under manual control are not revisited
      this.passedM = this.distM;
      targetMs = this.manualSpeedKmh / 3.6;
      accel = 1.2;
      decel = 1.5;
    } else {
      var vmaxMs = this.route.vmaxAt(this.distM) / 3.6;
      ns = this.nextStopDist();
      var brakeMs = Math.sqrt(Math.max(0, 2 * 0.5 * ns.dist));
      targetMs = Math.min(vmaxMs, brakeMs);
      if (ns.dist < 15 && this.speedMs < 3) {
        this.arriveAt(ns);
        return {};
      }
      accel = 0.45;
      decel = 0.6;
    }

    var diff = targetMs - this.speedMs;
    if (diff > 0) {
      this.speedMs = Math.min(targetMs, this.speedMs + accel * simDt);
    } else if (diff < 0) {
      this.speedMs = Math.max(targetMs, this.speedMs - decel * simDt);
    }

    var travelM = this.speedMs * simDt;
    // At high time scales one step can jump past the platform
    if (ns && travelM >= ns.dist) {
      if (this.speedMs < 15) {
        this.arriveAt(ns);
        return {};
      }
      if (ns.idx < pts.length - 1) this.passedM = pts[ns.idx].distM;
    }
    this.distM += travelM;

    if (this.distM >= this.route.lengthM) {
      if (this.manualSpeedKmh !== null) {
        this.distM = 0;
        this.passedM = 0;
        this.stoppedAtIdx = 0;
        this.triggeredWp = {};
      } else {
        this.distM = this.route.lengthM;
        this.speedMs = 0;
        this.finished = true;
        this.endWaitTimer = 20;
      }
    }

    return {};
  };

  // --- GpsTracker (Live GPS + Inertial Dead-Reckoning) ---
  // Routes are straight lines between stations, so real track can lie a few km off
  var DR_SNAP_M = 5000;

  function GpsTracker() {
    this.watchId = null;
    this.active = false;
    this.hasFix = false;
    this.lat = 0;
    this.lon = 0;
    this.heading = 0;
    this.speedMs = 0;
    this.rawSpeedMs = 0;
    this.lastFixTime = 0;
    this.prevFix = null;
    this.lowSpeedSince = 0;
    this.status = 'waiting';
    this.drSec = 0;
    this.dr = null;
    this.trail = [];
    this.wpCooldown = {};
  }

  var REST_AFTER_MS = 12000;     // tak dlouho bez posunu znamená, že stojíme
  var SETTLED_AFTER_MS = 300000; // po delším stání už nejde o zastávku na cestě, ale o místo

  GpsTracker.prototype.start = function (fallbackPos) {
    if (this.active) return;
    this.active = true;
    this.hasFix = false;
    this.accurate = false;
    this.moving = false;
    this.travelled = false;
    this.stoppedAt = 0;
    this.anchor = null;
    this.ref = null;
    this.prevFix = null;
    this.speedMs = this.rawSpeedMs = 0;
    this.lowSpeedSince = 0;
    this.lat = fallbackPos.lat;
    this.lon = fallbackPos.lon;
    this.heading = fallbackPos.heading || 0;
    this.status = 'waiting';

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      this.status = 'lost';
      return;
    }

    var self = this;
    this.watchId = navigator.geolocation.watchPosition(
      function (pos) { self.onFix(pos); },
      function () {
        if (!self.hasFix) self.status = 'waiting';
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 }
    );
  };

  GpsTracker.prototype.stop = function () {
    this.active = false;
    if (this.watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
  };

  // Místo, na kterém stojíme. Dokud se nehneme, poloha se od něj neodchýlí.
  GpsTracker.prototype.settle = function (c, accuracy, now) {
    this.anchor = { lat: c.latitude, lon: c.longitude, accuracy: accuracy };
    this.lat = c.latitude;
    this.lon = c.longitude;
    this.moving = false;
    this.rawSpeedMs = 0;
    this.lowSpeedSince = 0;
    this.hasFix = true;
    this.lastFixTime = now;
    this.drSec = 0;
    this.dr = null;
  };

  /** Rozhodne, zda jedeme. Šum polohy na místě nesmí obrazem pohnout. */
  GpsTracker.prototype.updateMotion = function (c, accuracy, now) {
    var here = { lat: c.latitude, lon: c.longitude };
    var speed = typeof c.speed === 'number' && c.speed >= 0 ? c.speed : null;
    if (!this.moving) {
      var away = haversine(this.anchor, here);
      if (!((speed !== null && speed > 3 && away > 15) || away > Math.max(80, 2 * accuracy))) return false;
      this.moving = this.travelled = true;
      this.ref = { lat: here.lat, lon: here.lon, time: now };
    } else if ((speed !== null && speed > 3) || haversine(this.ref, here) > Math.max(30, accuracy)) {
      this.ref = { lat: here.lat, lon: here.lon, time: now };
    } else if (now - this.ref.time >= REST_AFTER_MS) {
      this.stoppedAt = now;
      this.settle(c, accuracy, now);
      return false;
    }
    return true;
  };

  /** Stojíme někde delší dobu, nebo ještě nevíme kde. Zastávka na cestě se nepočítá. */
  GpsTracker.prototype.isResting = function () {
    if (!this.hasFix) return true;
    return !this.moving && (!this.travelled || Date.now() - this.stoppedAt > SETTLED_AFTER_MS);
  };

  GpsTracker.prototype.onFix = function (pos) {
    var c = pos.coords;
    if (!c) return;
    var accuracy = typeof c.accuracy === 'number' ? c.accuracy : 20;
    var now = Date.now();

    // Hrubá poloha (počítač, uvnitř budovy) poslouží, jen dokud nemáme přesnou
    if (accuracy > 100) {
      if (!this.accurate && accuracy <= 10000 && (!this.anchor || accuracy <= this.anchor.accuracy)) this.settle(c, accuracy, now);
      return;
    }
    if (!this.accurate) {
      this.accurate = true;
      this.settle(c, accuracy, now);
      this.prevFix = { lat: c.latitude, lon: c.longitude, time: now };
      return;
    }

    var measuredMs = null;

    if (typeof c.speed === 'number' && !isNaN(c.speed) && c.speed >= 0) {
      measuredMs = c.speed;
    } else if (this.prevFix) {
      var dt = (now - this.prevFix.time) / 1000;
      if (dt > 0.4) {
        var d = haversine({ lat: this.prevFix.lat, lon: this.prevFix.lon }, { lat: c.latitude, lon: c.longitude });
        measuredMs = d / dt;
      }
    }

    if (measuredMs !== null && measuredMs * 3.6 > 250) {
      return;
    }

    if (this.prevFix && (now - this.prevFix.time) > 200) {
      var jumpDist = haversine({ lat: this.prevFix.lat, lon: this.prevFix.lon }, { lat: c.latitude, lon: c.longitude });
      var jumpDt = (now - this.prevFix.time) / 1000;
      if (jumpDt > 0 && (jumpDist / jumpDt) * 3.6 > 250) {
        return;
      }
    }

    if (typeof c.heading === 'number' && !isNaN(c.heading) && (measuredMs === null || measuredMs > 1.0)) {
      this.heading = c.heading;
    } else if (this.prevFix) {
      var moved = haversine({ lat: this.prevFix.lat, lon: this.prevFix.lon }, { lat: c.latitude, lon: c.longitude });
      if (moved > 5) {
        var lat1 = this.prevFix.lat * RAD;
        var lat2 = c.latitude * RAD;
        var dLon = (c.longitude - this.prevFix.lon) * RAD;
        var y = Math.sin(dLon) * Math.cos(lat2);
        var x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
        this.heading = ((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360;
      }
    }

    if (!this.updateMotion(c, accuracy, now)) {
      this.lastFixTime = now;
      this.rawSpeedMs = 0;
      // Výrazně přesnější měření smí místo upřesnit
      if (accuracy < this.anchor.accuracy * 0.6) this.settle(c, accuracy, now);
      this.prevFix = { lat: c.latitude, lon: c.longitude, time: now };
      return;
    }

    this.lat = c.latitude;
    this.lon = c.longitude;
    this.hasFix = true;
    this.lastFixTime = now;
    this.drSec = 0;
    this.dr = null;

    if (measuredMs !== null) {
      this.rawSpeedMs = this.rawSpeedMs * 0.7 + measuredMs * 0.3;
      if (this.rawSpeedMs * 3.6 < 3) {
        if (!this.lowSpeedSince) this.lowSpeedSince = now;
      } else {
        this.lowSpeedSince = 0;
      }
    }

    this.prevFix = { lat: c.latitude, lon: c.longitude, time: now };

    var lastTrail = this.trail[this.trail.length - 1];
    if (!lastTrail || haversine(lastTrail, { lat: this.lat, lon: this.lon }) > 25) {
      this.trail.push({ lat: this.lat, lon: this.lon });
      if (this.trail.length > 500) this.trail.shift();
    }
  };

  // Remember where we are relative to the route and which way we travel. The offset
  // is kept constant, so entering dead reckoning never moves the position by itself.
  GpsTracker.prototype.anchorToRoute = function (route) {
    var proj = route ? route.project(this.lat, this.lon) : null;
    if (!proj || proj.offM > DR_SNAP_M) return { route: route, onRoute: false };
    var base = route.posAt(proj.distM);
    return {
      route: route,
      onRoute: true,
      distM: proj.distM,
      dir: Math.cos((this.heading - base.heading) * RAD) < 0 ? -1 : 1,
      dLat: this.lat - base.lat,
      dLon: this.lon - base.lon
    };
  };

  GpsTracker.prototype.step = function (dt, route) {
    if (!this.hasFix) {
      this.status = 'waiting';
      this.speedMs = 0;
      this.drSec = 0;
      return;
    }

    var now = Date.now();
    var ageSec = (now - this.lastFixTime) / 1000;

    if (!this.moving) {
      // Na místě telefon posílá polohu zřídka; mlčení tu není výpadek signálu
      this.status = 'live';
      this.drSec = 0;
      this.speedMs = Math.max(0, this.speedMs - 2 * dt);
    } else if (ageSec <= 3) {
      this.status = 'live';
      this.drSec = 0;

      var targetMs = this.rawSpeedMs;
      var maxDecel = 1.0;
      if (this.lowSpeedSince && (now - this.lowSpeedSince) >= 4000) {
        targetMs = 0;
        maxDecel = 0.8;
      }

      var diff = targetMs - this.speedMs;
      if (diff > 0) {
        this.speedMs = Math.min(targetMs, this.speedMs + 1.2 * dt);
      } else if (diff < 0) {
        this.speedMs = Math.max(targetMs, this.speedMs - maxDecel * dt);
      }
    } else if (ageSec <= 90) {
      this.status = 'dead-reckoning';
      this.drSec = ageSec;
      this.speedMs *= Math.pow(0.998, dt);

      if (!this.dr || this.dr.route !== route) this.dr = this.anchorToRoute(route);
      var dr = this.dr;
      if (dr.onRoute) {
        dr.distM += dr.dir * this.speedMs * dt;
        var nextPos = route.posAt(dr.distM);
        this.lat = nextPos.lat + dr.dLat;
        this.lon = nextPos.lon + dr.dLon;
        this.heading = dr.dir > 0 ? nextPos.heading : (nextPos.heading + 180) % 360;
      } else {
        var dist = this.speedMs * dt;
        var headRad = this.heading * RAD;
        this.lat += (dist * Math.cos(headRad)) / 111320;
        this.lon += (dist * Math.sin(headRad)) / (111320 * Math.cos(this.lat * RAD));
      }
    } else {
      this.status = 'lost';
      this.drSec = ageSec;
      this.speedMs = Math.max(0, this.speedMs - 0.3 * dt);
    }
  };

  // --- MotionSensor (1-8 Hz bandpass on DeviceMotion) ---
  function MotionSensor() {
    this.enabled = false;
    this.lastEventAt = 0;
    this.rmsEma = 0;
    this.railSway = 0;
    this.gravY = 0;
    this.gravZ = 0;
    this.hpY = { prevIn: 0, prevOut: 0 };
    this.hpZ = { prevIn: 0, prevOut: 0 };
    this.lpY = 0;
    this.lpZ = 0;
    this.synthTime = 0;
    this._onMotion = this.handleMotion.bind(this);
  }

  MotionSensor.prototype.enable = function () {
    if (this.enabled || typeof window === 'undefined') return;
    var self = this;
    function attach() {
      if (self.enabled) return;
      self.enabled = true;
      window.addEventListener('devicemotion', self._onMotion, { passive: true });
    }
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      DeviceMotionEvent.requestPermission().then(function (res) {
        if (res === 'granted') attach();
      }).catch(function () {});
    } else if (typeof DeviceMotionEvent !== 'undefined') {
      attach();
    }
  };

  MotionSensor.prototype.handleMotion = function (ev) {
    var acc = ev.acceleration;
    var y = 0;
    var z = 0;
    var rawDt = typeof ev.interval === 'number' && ev.interval > 0 ? ev.interval : 0.016;
    if (rawDt > 1) rawDt /= 1000;
    var dt = clamp(rawDt, 0.005, 0.1);

    if (acc && acc.y !== null && acc.z !== null) {
      y = acc.y || 0;
      z = acc.z || 0;
    } else if (ev.accelerationIncludingGravity) {
      var ag = ev.accelerationIncludingGravity;
      var gy = ag.y || 0;
      var gz = ag.z || 0;
      var gAlpha = dt / (0.5 + dt);
      this.gravY = this.gravY * (1 - gAlpha) + gy * gAlpha;
      this.gravZ = this.gravZ * (1 - gAlpha) + gz * gAlpha;
      y = gy - this.gravY;
      z = gz - this.gravZ;
    } else {
      return;
    }

    // 1 Hz high-pass
    var rcHp = 1 / (2 * Math.PI * 1);
    var aHp = rcHp / (rcHp + dt);
    var hy = aHp * (this.hpY.prevOut + y - this.hpY.prevIn);
    this.hpY.prevIn = y;
    this.hpY.prevOut = hy;

    var hz = aHp * (this.hpZ.prevOut + z - this.hpZ.prevIn);
    this.hpZ.prevIn = z;
    this.hpZ.prevOut = hz;

    // 8 Hz low-pass
    var rcLp = 1 / (2 * Math.PI * 8);
    var aLp = dt / (rcLp + dt);
    this.lpY += aLp * (hy - this.lpY);
    this.lpZ += aLp * (hz - this.lpZ);

    var mag = Math.hypot(this.lpY, this.lpZ);
    var eAlpha = dt / (1.5 + dt);
    this.rmsEma = this.rmsEma * (1 - eAlpha) + mag * eAlpha;
    this.railSway = clamp((this.rmsEma - 0.03) / 0.4, 0, 1);
    this.lastEventAt = Date.now();
  };

  MotionSensor.prototype.getSway = function (dt, speedKmh, nearStationDistM, isSim) {
    this.synthTime += dt;
    var liveRecent = this.enabled && !isSim && (Date.now() - this.lastEventAt) < 3000;
    if (liveRecent) {
      return this.railSway;
    }
    var base = 0.35 * (speedKmh / 160) + 0.15 * noise1D(this.synthTime * 0.7);
    if (nearStationDistM < 800 && speedKmh > 10) {
      var jolt = Math.pow(noise1D(this.synthTime * 3.1), 4) * 0.45 * (1 - nearStationDistM / 800);
      base += jolt;
    }
    return clamp(base, 0, 1);
  };

  // --- WeatherService (Open-Meteo + localStorage cache) ---
  function mapWmoCode(code) {
    if (code === 0 || code === 1) return { kind: 'clear', intensity: 0 };
    if (code === 2 || code === 3) return { kind: 'cloudy', intensity: 0 };
    if (code === 45 || code === 48) return { kind: 'fog', intensity: 0.6 };
    if (code >= 51 && code <= 57) return { kind: 'rain', intensity: 0.3 };
    if (code === 61 || code === 80) return { kind: 'rain', intensity: 0.5 };
    if (code === 63 || code === 81) return { kind: 'rain', intensity: 0.7 };
    if ((code >= 65 && code <= 67) || code === 82) return { kind: 'rain', intensity: 1.0 };
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
      var snowInt = (code === 75 || code === 86) ? 0.9 : (code === 73 ? 0.65 : 0.45);
      return { kind: 'snow', intensity: snowInt };
    }
    if (code >= 95 && code <= 99) return { kind: 'storm', intensity: 1.0 };
    return { kind: 'clear', intensity: 0 };
  }

  function WeatherService() {
    this.CACHE_KEY = 'kzo.weather';
    this.overrideKind = null;
    this.lastFetchAt = 0;
    this.lastFetchPos = null;
    this.dataPos = null;
    this.inFlight = false;
    this.realWeather = {
      kind: 'clear',
      code: 0,
      tempC: 10,
      windKmh: 12,
      windDir: 240,
      cloud: 20,
      elevationM: null,
      intensity: 0,
      source: 'default'
    };
    this.loadCache();
  }

  WeatherService.prototype.loadCache = function () {
    try {
      var raw = localStorage.getItem(this.CACHE_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (parsed && parsed.data) {
        this.realWeather = Object.assign({}, parsed.data, { source: 'cache' });
        this.lastFetchAt = parsed.ts || 0;
        if (typeof parsed.lat === 'number' && typeof parsed.lon === 'number') {
          this.lastFetchPos = { lat: parsed.lat, lon: parsed.lon };
          this.dataPos = this.lastFetchPos;
        }
      }
    } catch (_) {}
  };

  WeatherService.prototype.saveCache = function (lat, lon, data) {
    try {
      localStorage.setItem(this.CACHE_KEY, JSON.stringify({
        ts: Date.now(),
        lat: lat,
        lon: lon,
        data: data
      }));
    } catch (_) {}
  };

  WeatherService.prototype.maybeFetch = function (lat, lon, precise) {
    if (this.inFlight || typeof fetch !== 'function') return;
    var now = Date.now();
    var ageOk = (now - this.lastFetchAt) < 15 * 60 * 1000;
    var maxMoveM = precise ? 2000 : 15000;
    var distOk = this.lastFetchPos ? haversine(this.lastFetchPos, { lat: lat, lon: lon }) < maxMoveM : false;
    if (this.lastFetchAt > 0 && ageOk && distOk) return;

    this.inFlight = true;
    this.lastFetchAt = now;
    this.lastFetchPos = { lat: lat, lon: lon };

    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' +
      lat.toFixed(4) + '&longitude=' + lon.toFixed(4) +
      '&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,cloud_cover';

    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 8000) : null;
    var self = this;

    fetch(url, ctrl ? { signal: ctrl.signal } : undefined)
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (json) {
        if (timer) clearTimeout(timer);
        self.inFlight = false;
        if (!json || !json.current) return;
        var cur = json.current;
        var code = typeof cur.weather_code === 'number' ? cur.weather_code : 0;
        var mapped = mapWmoCode(code);
        var data = {
          kind: mapped.kind,
          code: code,
          tempC: typeof cur.temperature_2m === 'number' ? cur.temperature_2m : 10,
          windKmh: typeof cur.wind_speed_10m === 'number' ? cur.wind_speed_10m : 10,
          windDir: typeof cur.wind_direction_10m === 'number' ? cur.wind_direction_10m : 240,
          cloud: typeof cur.cloud_cover === 'number' ? cur.cloud_cover : 20,
          elevationM: typeof json.elevation === 'number' ? Math.round(json.elevation) : null,
          intensity: mapped.intensity,
          source: 'live'
        };
        var prevKind = self.get().kind;
        self.realWeather = data;
        self.dataPos = { lat: lat, lon: lon };
        self.saveCache(lat, lon, data);
        if (self.get().kind !== prevKind) {
          KZO.emit('weather', self.get());
        }
      })
      .catch(function (err) {
        if (timer) clearTimeout(timer);
        self.inFlight = false;
        console.info('Open-Meteo nedostupné, používá se offline stav:', err && err.message ? err.message : err);
      });
  };

  // Elevation only counts if the last successful fetch was made close to this spot
  WeatherService.prototype.elevationNear = function (lat, lon) {
    if (!this.dataPos || haversine(this.dataPos, { lat: lat, lon: lon }) > 2000) return null;
    return this.realWeather.elevationM;
  };

  WeatherService.prototype.setOverride = function (kind) {
    var prevKind = this.get().kind;
    this.overrideKind = kind || null;
    if (this.get().kind !== prevKind) {
      KZO.emit('weather', this.get());
    }
  };

  WeatherService.prototype.get = function () {
    if (!this.overrideKind) {
      return this.realWeather;
    }
    var cloudMap = {
      clear: 10,
      cloudy: 85,
      fog: 100,
      rain: 90,
      snow: 90,
      storm: 100
    };
    var intMap = {
      clear: 0,
      cloudy: 0,
      fog: 0.7,
      rain: 0.7,
      snow: 0.7,
      storm: 1.0
    };
    return {
      kind: this.overrideKind,
      code: this.realWeather.code,
      tempC: this.overrideKind === 'snow' && this.realWeather.tempC > 0 ? -1 : this.realWeather.tempC,
      windKmh: this.realWeather.windKmh || 15,
      windDir: typeof this.realWeather.windDir === 'number' ? this.realWeather.windDir : 240,
      cloud: cloudMap[this.overrideKind] !== undefined ? cloudMap[this.overrideKind] : 50,
      elevationM: this.realWeather.elevationM,
      intensity: intMap[this.overrideKind] !== undefined ? intMap[this.overrideKind] : 0.7,
      source: 'override'
    };
  };

  // --- PlaceTracker (Stationary GPS + Reverse Geocoding) ---
  function PlaceTracker() {
    this.CACHE_KEY = 'kzo.lastPlace';
    this.placeId = 'gps';
    this.watchId = null;
    this.gpsLocked = false;
    this.lat = 49.5938;
    this.lon = 17.2509;
    this.name = 'Olomouc';
    this.region = 'cz';
    this.terrain = 'city';
    this.terrainOverride = null;
    this.isUrban = true;
    this.elevationM = 219;
    this.lastGeoPos = null;
    this.geoInFlight = false;
    this.geoSeq = 0;
    this.fromPreset = false;
    this.identityChanged = false;
    this.loadCache();
  }

  PlaceTracker.prototype.loadCache = function () {
    try {
      var raw = localStorage.getItem(this.CACHE_KEY);
      if (!raw) return;
      var p = JSON.parse(raw);
      if (p && typeof p.lat === 'number' && typeof p.lon === 'number') {
        this.lat = p.lat;
        this.lon = p.lon;
        this.name = p.name || this.name;
        this.region = p.region || (p.lat > 60 ? 'is' : 'cz');
        this.terrain = p.terrain || 'valley';
        this.isUrban = typeof p.isUrban === 'boolean' ? p.isUrban : this.terrain === 'city';
        if (typeof p.elevationM === 'number') this.elevationM = p.elevationM;
      }
    } catch (_) {}
  };

  PlaceTracker.prototype.saveCache = function () {
    try {
      localStorage.setItem(this.CACHE_KEY, JSON.stringify({
        lat: this.lat,
        lon: this.lon,
        name: this.name,
        region: this.region,
        terrain: this.terrain,
        isUrban: this.isUrban,
        elevationM: this.elevationM
      }));
    } catch (_) {}
  };

  PlaceTracker.prototype.setPlace = function (placeId) {
    this.placeId = placeId || 'gps';
    var preset = getPlace ? getPlace(this.placeId) : null;
    // Identity is about to change: re-geocode and ignore answers still in flight
    this.lastGeoPos = null;
    this.geoInFlight = false;
    this.geoSeq++;
    if (preset && !preset.isGps) {
      this.stopGps();
      this.gpsLocked = false;
      this.lat = preset.lat;
      this.lon = preset.lon;
      this.name = preset.name;
      this.region = preset.region;
      this.terrain = preset.terrain;
      this.elevationM = preset.elevationM;
      this.isUrban = preset.terrain === 'city';
      this.fromPreset = true;
    } else {
      if (this.fromPreset) {
        this.name = 'Moje poloha';
        this.fromPreset = false;
      }
      this.startGps();
    }
  };

  PlaceTracker.prototype.startGps = function () {
    if (this.watchId !== null || typeof navigator === 'undefined' || !navigator.geolocation) return;
    var self = this;
    function onPos(pos) {
      if (!pos || !pos.coords) return;
      self.lat = pos.coords.latitude;
      self.lon = pos.coords.longitude;
      self.gpsLocked = true;
      self.region = self.lat > 60 ? 'is' : 'cz';
      if (typeof pos.coords.altitude === 'number' && !isNaN(pos.coords.altitude)) {
        self.elevationM = Math.round(pos.coords.altitude);
      }
      self.maybeReverseGeocode();
      self.saveCache();
    }
    navigator.geolocation.getCurrentPosition(onPos, function () {}, {
      enableHighAccuracy: false,
      timeout: 8000,
      maximumAge: 60000
    });
    this.watchId = navigator.geolocation.watchPosition(onPos, function () {}, {
      enableHighAccuracy: false,
      maximumAge: 30000,
      timeout: 15000
    });
  };

  PlaceTracker.prototype.stopGps = function () {
    if (this.watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
  };

  PlaceTracker.prototype.maybeReverseGeocode = function () {
    if (this.geoInFlight || typeof fetch !== 'function') return;
    if (this.lastGeoPos && haversine(this.lastGeoPos, { lat: this.lat, lon: this.lon }) < 1500) return;
    this.geoInFlight = true;
    this.lastGeoPos = { lat: this.lat, lon: this.lon };
    var url = 'https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=' +
      this.lat.toFixed(4) + '&lon=' + this.lon.toFixed(4) + '&zoom=12&accept-language=cs';
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 6000) : null;
    var self = this;
    var seq = this.geoSeq;
    fetch(url, ctrl ? { signal: ctrl.signal } : undefined)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (json) {
        if (timer) clearTimeout(timer);
        if (seq !== self.geoSeq) return;
        self.geoInFlight = false;
        if (!json) return;
        var a = json.address || {};
        var city = a.city || a.town || a.village || a.municipality || a.county || json.name;
        if (city) {
          var prevName = self.name;
          self.name = city;
          self.isUrban = !!(a.city || a.city_district || a.suburb || a.borough);
          self.terrain = self.deriveTerrain();
          if (prevName !== self.name) {
            self.identityChanged = true;
          }
          self.saveCache();
        }
      })
      .catch(function () {
        if (timer) clearTimeout(timer);
        if (seq === self.geoSeq) self.geoInFlight = false;
      });
  };

  /** Převezme polohu, kterou sleduje někdo jiný, a doplní k ní jméno místa. */
  PlaceTracker.prototype.follow = function (lat, lon) {
    this.useDevice();
    var moved = lat !== this.lat || lon !== this.lon || !this.gpsLocked;
    this.lat = lat;
    this.lon = lon;
    this.region = lat > 60 ? 'is' : 'cz';
    this.gpsLocked = true;
    if (!moved && this.lastGeoPos) return;
    this.maybeReverseGeocode();
    this.saveCache();
  };

  /** Po vybraném místě se vrátí k poslední známé poloze zařízení. */
  PlaceTracker.prototype.useDevice = function () {
    if (this.placeId === 'gps' && !this.fromPreset) return;
    this.placeId = 'gps';
    this.fromPreset = false;
    this.gpsLocked = false;
    this.name = 'Moje poloha';
    this.lastGeoPos = null;
    this.geoInFlight = false;
    this.geoSeq++;
    this.loadCache();
  };

  PlaceTracker.prototype.setTerrainOverride = function (terrain) {
    this.terrainOverride = terrain || null;
  };

  PlaceTracker.prototype.deriveTerrain = function () {
    if (this.isUrban) return 'city';
    if (this.elevationM >= 600) return 'mountains';
    if (this.lat > 60 && this.elevationM < 60) return 'coast';
    return 'valley';
  };

  PlaceTracker.prototype.getInfo = function (weatherElevationM) {
    var elev = this.elevationM;
    if (this.placeId === 'gps' && typeof weatherElevationM === 'number') {
      if (weatherElevationM !== elev) {
        elev = weatherElevationM;
        this.elevationM = elev;
        this.terrain = this.deriveTerrain();
      }
    }
    return {
      id: this.placeId,
      name: this.name,
      lat: this.lat,
      lon: this.lon,
      region: this.region,
      terrain: this.terrainOverride || this.terrain,
      autoTerrain: this.terrain,
      elevationM: elev,
      gpsLocked: this.gpsLocked
    };
  };

  // --- Main Telemetry controller ---
  function Telemetry(initialRouteId, initialMode, initialPlaceId) {
    this.mode = initialMode || 'sim';
    this.route = getRoute(initialRouteId || 'olomouc-praha');
    this.physics = new TrainPhysics(this.route);
    this.gps = new GpsTracker();
    this.placeTracker = new PlaceTracker();
    this.motion = new MotionSensor();
    this.weather = new WeatherService();

    this.timeOverride = null;
    this.odometerM = 0;
    this.lastPhaseId = null;
    this.lastTunnelName = null;
    this.prevWp = this.route.points[0] || null;
    this._startupWpEmitted = false;

    if (initialPlaceId) {
      this.placeTracker.placeId = initialPlaceId;
    }
    if (this.mode === 'place') {
      this.placeTracker.setPlace(this.placeTracker.placeId);
    } else if (this.mode === 'gps') {
      this.startTravel();
    }
  }

  // Do první polohy ukazujeme poslední známé místo
  Telemetry.prototype.startTravel = function () {
    this.placeTracker.stopGps();
    this.placeTracker.useDevice();
    this.gps.start({ lat: this.placeTracker.lat, lon: this.placeTracker.lon, heading: 0 });
  };

  Telemetry.prototype.setMode = function (mode) {
    var nextMode = (mode === 'gps' || mode === 'place') ? mode : 'sim';
    if (nextMode === this.mode) return;
    this.mode = nextMode;
    this._startupWpEmitted = false;

    if (this.mode === 'gps') {
      this.startTravel();
    } else if (this.mode === 'place') {
      this.gps.stop();
      this.placeTracker.setPlace(this.placeTracker.placeId);
    } else {
      this.gps.stop();
      this.placeTracker.stopGps();
    }
  };

  Telemetry.prototype.setPlace = function (placeId) {
    this.placeTracker.setPlace(placeId);
    this._startupWpEmitted = false;
  };

  Telemetry.prototype.setTerrainOverride = function (terrain) {
    this.placeTracker.setTerrainOverride(terrain);
  };

  Telemetry.prototype.setRoute = function (routeId) {
    this.route = getRoute(routeId);
    this.physics.setRoute(this.route);
    this.prevWp = this.route.points[0] || null;
    this.lastTunnelName = null;
    this._startupWpEmitted = false;
  };

  Telemetry.prototype.restart = function () {
    this.physics.reset(true);
    this.prevWp = this.route.points[0] || null;
    this.lastTunnelName = null;
    this._startupWpEmitted = false;
  };

  Telemetry.prototype.setTimeScale = function (scale) {
    this.physics.timeScale = Math.max(1, Number(scale) || 1);
  };

  Telemetry.prototype.setManualSpeed = function (kmh) {
    this.physics.manualSpeedKmh = kmh === null || kmh === undefined ? null : clamp(Number(kmh), 0, 160);
  };

  Telemetry.prototype.setTimeOverride = function (hour) {
    this.timeOverride = hour === null || hour === undefined ? null : clamp(Number(hour), 0, 24);
  };

  Telemetry.prototype.setWeatherOverride = function (kind) {
    this.weather.setOverride(kind);
  };

  Telemetry.prototype.enableMotion = function () {
    this.motion.enable();
  };

  Telemetry.prototype.nearestStationDist = function (distM) {
    var best = Infinity;
    var pts = this.route.points;
    for (var i = 0; i < pts.length; i++) {
      var d = Math.abs(pts[i].distM - distM);
      if (d < best) best = d;
    }
    return best;
  };

  Telemetry.prototype.computeNextPrevWp = function (distM) {
    var pts = this.route.points;
    var next = pts[pts.length - 1];
    var prev = pts[0];
    for (var i = 0; i < pts.length; i++) {
      if (pts[i].distM <= distM) {
        prev = pts[i];
      } else {
        next = pts[i];
        break;
      }
    }
    return {
      prevWp: prev,
      nextWp: {
        name: next.name,
        distM: Math.max(0, next.distM - distM)
      }
    };
  };

  Telemetry.prototype.update = function (dt) {
    var safeDt = clamp(dt || 0.016, 0, 0.1);
    var lat, lon, heading, speedMs, distM, gpsStatus, drSec;
    var isStationary = this.mode === 'place';
    var placeInfo = null;

    if (isStationary) {
      placeInfo = this.placeTracker.getInfo(
        this.weather.elevationNear(this.placeTracker.lat, this.placeTracker.lon));
      lat = placeInfo.lat;
      lon = placeInfo.lon;
      heading = 180; // Facing South horizon in stationary window
      speedMs = 0;
      distM = 0;
      gpsStatus = placeInfo.id === 'gps' ? (placeInfo.gpsLocked ? 'live' : 'waiting') : 'place';
      drSec = 0;
    } else if (this.mode === 'sim') {
      var stepRes = this.physics.step(safeDt);
      if (stepRes.restartLoop) {
        this.prevWp = this.route.points[0] || null;
      }
      distM = this.physics.distM;
      var pos = this.route.posAt(distM);
      lat = pos.lat;
      lon = pos.lon;
      heading = pos.heading;
      speedMs = this.physics.paused ? 0 : this.physics.speedMs;
      gpsStatus = 'sim';
      drSec = 0;
    } else {
      this.gps.step(safeDt, this.route);
      lat = this.gps.lat;
      lon = this.gps.lon;
      heading = this.gps.heading;
      speedMs = this.gps.speedMs;
      gpsStatus = this.gps.status;
      drSec = this.gps.drSec;
      var proj = this.route.project(lat, lon);
      distM = proj.offM <= 20000 ? proj.distM : 0;
      // Kdo stojí, má před sebou místo, ne cestu
      if (this.gps.isResting()) {
        if (this.gps.hasFix) this.placeTracker.follow(lat, lon);
        isStationary = true;
        placeInfo = this.placeTracker.getInfo(this.weather.elevationNear(lat, lon));
        heading = 180;
        speedMs = 0;
        distM = 0;
      }
    }

    var speedKmh = speedMs * 3.6;
    if (!isStationary) {
      this.odometerM += speedMs * safeDt;
    }

    var inTunnel = false;
    var tunnelName = null;
    if (!isStationary) {
      var tunnels = this.route.tunnels || [];
      for (var t = 0; t < tunnels.length; t++) {
        if (distM >= tunnels[t].startM && distM <= tunnels[t].endM) {
          inTunnel = true;
          tunnelName = tunnels[t].name;
          break;
        }
      }
    }
    if (inTunnel && this.mode === 'sim') {
      gpsStatus = 'dead-reckoning';
    }
    if (tunnelName !== this.lastTunnelName) {
      this.lastTunnelName = tunnelName;
      KZO.emit('tunnel', { inTunnel: inTunnel, tunnelName: tunnelName });
    }

    this.weather.maybeFetch(lat, lon, isStationary);
    var w = this.weather.get();

    var now = new Date();
    var simDate = this.timeOverride === null
      ? now
      : Sun.dateForLocalSolarHour(lon, now, this.timeOverride);

    var sunPos = Sun.position(lat, lon, simDate);
    var sunPhase = Sun.phase(sunPos.altitude);
    var phaseChanged = this.lastPhaseId !== null && this.lastPhaseId !== sunPhase.id;
    if (this.lastPhaseId !== sunPhase.id) {
      this.lastPhaseId = sunPhase.id;
      KZO.emit('phase', sunPhase);
    }

    var nearDist = isStationary ? 9999 : this.nearestStationDist(distM);
    var railSway = isStationary ? 0 : this.motion.getSway(safeDt, speedKmh, nearDist, this.mode === 'sim');
    var wpInfo = this.computeNextPrevWp(distM);
    this.prevWp = wpInfo.prevWp;

    var state = {
      mode: this.mode,
      isStationary: isStationary,
      place: placeInfo,
      routeId: this.route.id,
      route: this.route,
      lat: lat,
      lon: lon,
      heading: heading,
      speedKmh: speedKmh,
      distM: distM,
      odometerM: this.odometerM,
      gpsStatus: gpsStatus,
      drSec: drSec,
      inTunnel: inTunnel,
      tunnelName: tunnelName,
      railSway: railSway,
      sunAlt: sunPos.altitude,
      sunAz: sunPos.azimuth,
      phase: sunPhase,
      simDate: simDate,
      timeOverride: this.timeOverride,
      weather: w,
      nextWp: wpInfo.nextWp,
      prevWp: wpInfo.prevWp,
      trail: this.gps.trail
    };

    // Waypoint / Place events
    if (isStationary) {
      if (!this._startupWpEmitted || phaseChanged || this.placeTracker.identityChanged) {
        this._startupWpEmitted = true;
        this.placeTracker.identityChanged = false;
        KZO.emit('waypoint', {
          name: placeInfo.name,
          km: 0,
          state: state
        });
      }
    } else if (this.mode === 'sim') {
      if (!this._startupWpEmitted && this.route.points.length > 0) {
        this._startupWpEmitted = true;
        KZO.emit('waypoint', {
          name: this.route.points[0].name,
          km: this.route.points[0].distM / 1000,
          state: state
        });
      }
      var pts = this.route.points;
      for (var i = 0; i < pts.length; i++) {
        if (!this.physics.triggeredWp[i] && distM >= Math.max(0, pts[i].distM - 400)) {
          this.physics.triggeredWp[i] = true;
          KZO.emit('waypoint', {
            name: pts[i].name,
            km: pts[i].distM / 1000,
            state: state
          });
        }
      }
    } else if (this.gps.hasFix) {
      var nowMs = Date.now();
      var gPts = this.route.points;
      for (var j = 0; j < gPts.length; j++) {
        var dWp = haversine({ lat: lat, lon: lon }, gPts[j]);
        var lastHit = this.gps.wpCooldown[j] || 0;
        if (dWp <= 3000 && (nowMs - lastHit) > 30 * 60 * 1000) {
          this.gps.wpCooldown[j] = nowMs;
          KZO.emit('waypoint', {
            name: gPts[j].name,
            km: gPts[j].distM / 1000,
            state: state
          });
        }
      }
    }

    return state;
  };

  KZO.TrainPhysics = TrainPhysics;
  KZO.GpsTracker = GpsTracker;
  KZO.MotionSensor = MotionSensor;
  KZO.WeatherService = WeatherService;
  KZO.Telemetry = Telemetry;
})(typeof window !== 'undefined' ? window : globalThis);
