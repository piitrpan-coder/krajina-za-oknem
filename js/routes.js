(function (root) {
  'use strict';

  var KZO = root.KZO = root.KZO || {};
  var RAD = Math.PI / 180;
  var DEG = 180 / Math.PI;
  var EARTH_R = 6371000;

  function haversine(a, b) {
    var lat1 = a.lat * RAD;
    var lat2 = b.lat * RAD;
    var dLat = (b.lat - a.lat) * RAD;
    var dLon = (b.lon - a.lon) * RAD;
    var s1 = Math.sin(dLat / 2);
    var s2 = Math.sin(dLon / 2);
    var h = s1 * s1 + Math.cos(lat1) * Math.cos(lat2) * s2 * s2;
    return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function bearing(a, b) {
    var lat1 = a.lat * RAD;
    var lat2 = b.lat * RAD;
    var dLon = (b.lon - a.lon) * RAD;
    var y = Math.sin(dLon) * Math.cos(lat2);
    var x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
    var deg = Math.atan2(y, x) * DEG;
    return (deg + 360) % 360;
  }

  var RAW_ROUTES = [
    {
      id: 'olomouc-praha',
      name: 'Koridor: Olomouc → Praha',
      region: 'cz',
      catenary: true,
      points: [
        { name: 'Olomouc hl.n.', lat: 49.5925, lon: 17.2784, stop: true, dwell: 45 },
        { name: 'Štěpánov', lat: 49.6840, lon: 17.2210, stop: false, dwell: 0 },
        { name: 'Červenka', lat: 49.7160, lon: 17.0720, stop: false, dwell: 0 },
        { name: 'Mohelnice', lat: 49.7770, lon: 16.9180, stop: false, dwell: 0 },
        { name: 'Zábřeh na Moravě', lat: 49.8826, lon: 16.8722, stop: true, dwell: 45 },
        { name: 'Hoštejn', lat: 49.8890, lon: 16.7770, stop: false, dwell: 0 },
        { name: 'Třebovice v Čechách', lat: 49.8780, lon: 16.4660, stop: false, dwell: 0 },
        { name: 'Česká Třebová', lat: 49.9020, lon: 16.4470, stop: true, dwell: 45 },
        { name: 'Ústí nad Orlicí', lat: 49.9733, lon: 16.3955, stop: false, dwell: 0 },
        { name: 'Choceň', lat: 49.9970, lon: 16.2236, stop: false, dwell: 0 },
        { name: 'Pardubice hl.n.', lat: 50.0325, lon: 15.7568, stop: true, dwell: 45 },
        { name: 'Přelouč', lat: 50.0396, lon: 15.5592, stop: false, dwell: 0 },
        { name: 'Kolín', lat: 50.0270, lon: 15.2069, stop: true, dwell: 45 },
        { name: 'Pečky', lat: 50.0900, lon: 15.0300, stop: false, dwell: 0 },
        { name: 'Český Brod', lat: 50.0745, lon: 14.8608, stop: false, dwell: 0 },
        { name: 'Úvaly', lat: 50.0740, lon: 14.7310, stop: false, dwell: 0 },
        { name: 'Praha hl.n.', lat: 50.0833, lon: 14.4353, stop: true, dwell: 45 }
      ],
      // Segments i -> i+1
      segments: [
        { vmax: 160 }, // Olomouc -> Štěpánov
        { vmax: 160 }, // Štěpánov -> Červenka
        { vmax: 160 }, // Červenka -> Mohelnice
        { vmax: 160 }, // Mohelnice -> Zábřeh
        { vmax: 110 }, // Zábřeh -> Hoštejn
        { vmax: 110 }, // Hoštejn -> Třebovice
        { vmax: 110 }, // Třebovice -> Česká Třebová
        { vmax: 160 }, // Česká Třebová -> Ústí n/O
        { vmax: 160 }, // Ústí n/O -> Choceň
        { vmax: 160 }, // Choceň -> Pardubice
        { vmax: 160 }, // Pardubice -> Přelouč
        { vmax: 160 }, // Přelouč -> Kolín
        { vmax: 140 }, // Kolín -> Pečky
        { vmax: 140 }, // Pečky -> Český Brod
        { vmax: 140 }, // Český Brod -> Úvaly
        { vmax: 80 }   // Úvaly -> Praha
      ],
      tunnels: [
        { from: 'Zábřeh na Moravě', to: 'Třebovice v Čechách', at: 0.15, lengthM: 450, name: 'Hněvkovský tunel' },
        { from: 'Zábřeh na Moravě', to: 'Třebovice v Čechách', at: 0.55, lengthM: 380, name: 'Krasíkovský tunel' },
        { from: 'Zábřeh na Moravě', to: 'Třebovice v Čechách', at: 0.80, lengthM: 320, name: 'Tatenický tunel' }
      ]
    },
    {
      id: 'breclav-olomouc',
      name: 'Moravský koridor: Břeclav → Olomouc',
      region: 'cz',
      catenary: true,
      points: [
        { name: 'Břeclav', lat: 48.7590, lon: 16.8820, stop: true, dwell: 45 },
        { name: 'Hodonín', lat: 48.8560, lon: 17.1290, stop: true, dwell: 45 },
        { name: 'Staré Město u UH', lat: 49.0750, lon: 17.4430, stop: true, dwell: 45 },
        { name: 'Otrokovice', lat: 49.2070, lon: 17.5310, stop: false, dwell: 0 },
        { name: 'Hulín', lat: 49.3170, lon: 17.4630, stop: false, dwell: 0 },
        { name: 'Přerov', lat: 49.4470, lon: 17.4470, stop: true, dwell: 45 },
        { name: 'Olomouc hl.n.', lat: 49.5925, lon: 17.2784, stop: true, dwell: 45 }
      ],
      segments: [
        { vmax: 160 },
        { vmax: 160 },
        { vmax: 160 },
        { vmax: 160 },
        { vmax: 160 },
        { vmax: 160, finalSlowM: 3000, finalVmax: 60 }
      ],
      tunnels: []
    },
    {
      id: 'island-ring-road',
      name: 'Island: Reykjavík → Vík (Ring Road)',
      region: 'is',
      catenary: false,
      points: [
        { name: 'Reykjavík', lat: 64.1466, lon: -21.9426, stop: true, dwell: 30 },
        { name: 'Hveragerði', lat: 64.0000, lon: -21.1860, stop: false, dwell: 0 },
        { name: 'Selfoss', lat: 63.9330, lon: -20.9970, stop: true, dwell: 30 },
        { name: 'Hella', lat: 63.8355, lon: -20.4000, stop: false, dwell: 0 },
        { name: 'Hvolsvöllur', lat: 63.7530, lon: -20.2240, stop: false, dwell: 0 },
        { name: 'Seljalandsfoss', lat: 63.6156, lon: -19.9886, stop: false, dwell: 0 },
        { name: 'Skógafoss', lat: 63.5321, lon: -19.5114, stop: true, dwell: 30 },
        { name: 'Vík', lat: 63.4186, lon: -19.0060, stop: true, dwell: 30 }
      ],
      segments: [
        { vmax: 90, townStartM: 2500, townVmax: 50 },
        { vmax: 90, townEndM: 1500, townVmax: 50 },
        { vmax: 90, townStartM: 1500, townVmax: 50 },
        { vmax: 90 },
        { vmax: 90 },
        { vmax: 90 },
        { vmax: 90, finalSlowM: 1500, finalVmax: 50 }
      ],
      tunnels: []
    }
  ];

  function buildRoute(raw) {
    var pts = raw.points.map(function (p) {
      return {
        name: p.name,
        lat: p.lat,
        lon: p.lon,
        stop: !!p.stop,
        dwell: p.dwell || 0,
        distM: 0
      };
    });

    var segs = [];
    var total = 0;
    for (var i = 0; i < pts.length - 1; i++) {
      var len = haversine(pts[i], pts[i + 1]);
      var rawSeg = (raw.segments && raw.segments[i]) || { vmax: 120 };
      segs.push({
        startM: total,
        endM: total + len,
        lenM: len,
        heading: bearing(pts[i], pts[i + 1]),
        vmax: rawSeg.vmax || 120,
        finalSlowM: rawSeg.finalSlowM || 0,
        finalVmax: rawSeg.finalVmax || rawSeg.vmax || 120,
        townStartM: rawSeg.townStartM || 0,
        townEndM: rawSeg.townEndM || 0,
        townVmax: rawSeg.townVmax || rawSeg.vmax || 120
      });
      total += len;
      pts[i + 1].distM = total;
    }

    var tunnels = [];
    if (raw.tunnels) {
      for (var t = 0; t < raw.tunnels.length; t++) {
        var tn = raw.tunnels[t];
        var fromPt = pts.find(function (p) { return p.name === tn.from; });
        var toPt = pts.find(function (p) { return p.name === tn.to; });
        if (fromPt && toPt) {
          var span = toPt.distM - fromPt.distM;
          var centerM = fromPt.distM + span * tn.at;
          var half = tn.lengthM / 2;
          tunnels.push({
            name: tn.name,
            startM: centerM - half,
            endM: centerM + half,
            lengthM: tn.lengthM
          });
        }
      }
    }

    function posAt(distM) {
      var d = Math.max(0, Math.min(total, distM));
      if (pts.length === 0) return { lat: 0, lon: 0, heading: 0 };
      if (d <= 0) {
        return { lat: pts[0].lat, lon: pts[0].lon, heading: segs[0] ? segs[0].heading : 0 };
      }
      if (d >= total) {
        var last = pts[pts.length - 1];
        var lastSeg = segs[segs.length - 1];
        return { lat: last.lat, lon: last.lon, heading: lastSeg ? lastSeg.heading : 0 };
      }
      for (var i = 0; i < segs.length; i++) {
        var s = segs[i];
        if (d <= s.endM || i === segs.length - 1) {
          var frac = s.lenM > 0 ? (d - s.startM) / s.lenM : 0;
          var a = pts[i];
          var b = pts[i + 1];
          return {
            lat: a.lat + (b.lat - a.lat) * frac,
            lon: a.lon + (b.lon - a.lon) * frac,
            heading: s.heading
          };
        }
      }
      return { lat: pts[0].lat, lon: pts[0].lon, heading: 0 };
    }

    function vmaxAt(distM) {
      var d = Math.max(0, Math.min(total, distM));
      for (var i = 0; i < segs.length; i++) {
        var s = segs[i];
        if (d <= s.endM || i === segs.length - 1) {
          var v = s.vmax;
          if (s.townStartM && d - s.startM < s.townStartM) {
            v = Math.min(v, s.townVmax);
          }
          if (s.townEndM && s.endM - d < s.townEndM) {
            v = Math.min(v, s.townVmax);
          }
          if (s.finalSlowM && total - d < s.finalSlowM) {
            v = Math.min(v, s.finalVmax);
          }
          return v;
        }
      }
      return 90;
    }

    function project(lat, lon) {
      if (pts.length < 2) return { distM: 0, offM: 0 };
      var refLatRad = lat * RAD;
      var cosLat = Math.cos(refLatRad);
      var mPerDegLat = 111320;
      var mPerDegLon = 111320 * cosLat;

      var bestDist = Infinity;
      var bestRouteM = 0;

      for (var i = 0; i < segs.length; i++) {
        var a = pts[i];
        var b = pts[i + 1];
        var ax = (a.lon - lon) * mPerDegLon;
        var ay = (a.lat - lat) * mPerDegLat;
        var bx = (b.lon - lon) * mPerDegLon;
        var by = (b.lat - lat) * mPerDegLat;
        var dx = bx - ax;
        var dy = by - ay;
        var len2 = dx * dx + dy * dy;
        var t = len2 > 0 ? -(ax * dx + ay * dy) / len2 : 0;
        t = Math.max(0, Math.min(1, t));
        var px = ax + dx * t;
        var py = ay + dy * t;
        var d = Math.hypot(px, py);
        if (d < bestDist) {
          bestDist = d;
          bestRouteM = segs[i].startM + segs[i].lenM * t;
        }
      }
      return { distM: bestRouteM, offM: bestDist };
    }

    return {
      id: raw.id,
      name: raw.name,
      region: raw.region,
      catenary: !!raw.catenary,
      points: pts,
      segments: segs,
      tunnels: tunnels,
      lengthM: total,
      posAt: posAt,
      vmaxAt: vmaxAt,
      project: project
    };
  }

  var BUILT_ROUTES = RAW_ROUTES.map(buildRoute);

  var PLACES = [
    { id: 'gps', name: 'Moje aktuální poloha (GPS)', lat: 49.5938, lon: 17.2509, region: 'cz', terrain: 'valley', elevationM: 219, isGps: true },
    { id: 'olomouc', name: 'Olomouc', lat: 49.5938, lon: 17.2509, region: 'cz', terrain: 'valley', elevationM: 219 },
    { id: 'jeseniky', name: 'Jeseníky · Praděd', lat: 50.0830, lon: 17.2310, region: 'cz', terrain: 'mountains', elevationM: 1491 },
    { id: 'praha', name: 'Praha', lat: 50.0833, lon: 14.4353, region: 'cz', terrain: 'city', elevationM: 235 },
    { id: 'reykjavik', name: 'Reykjavík · pobřeží', lat: 64.1466, lon: -21.9426, region: 'is', terrain: 'coast', elevationM: 14 },
    { id: 'vik', name: 'Vík í Mýrdal · Island', lat: 63.4186, lon: -19.0060, region: 'is', terrain: 'mountains', elevationM: 15 }
  ];

  function getPlace(id) {
    for (var i = 0; i < PLACES.length; i++) {
      if (PLACES[i].id === id) return PLACES[i];
    }
    return PLACES[0];
  }

  function getRoute(id) {
    for (var i = 0; i < BUILT_ROUTES.length; i++) {
      if (BUILT_ROUTES[i].id === id) return BUILT_ROUTES[i];
    }
    return BUILT_ROUTES[0];
  }

  KZO.ROUTES = BUILT_ROUTES;
  KZO.PLACES = PLACES;
  KZO.getPlace = getPlace;
  KZO.getRoute = getRoute;
  KZO.haversine = haversine;
  KZO.buildRoute = buildRoute;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      ROUTES: BUILT_ROUTES,
      PLACES: PLACES,
      getPlace: getPlace,
      getRoute: getRoute,
      haversine: haversine,
      buildRoute: buildRoute
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
