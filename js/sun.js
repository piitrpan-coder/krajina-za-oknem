(function (root) {
  'use strict';

  var KZO = root.KZO = root.KZO || {};
  var RAD = Math.PI / 180;
  var DEG = 180 / Math.PI;

  function normDeg(deg) {
    var r = deg % 360;
    return r < 0 ? r + 360 : r;
  }

  function position(lat, lon, date) {
    var dt = date instanceof Date ? date : new Date(date);
    var d = dt.getTime() / 86400000 + 2440587.5 - 2451545.0;

    var g = normDeg(357.529 + 0.98560028 * d);
    var q = normDeg(280.459 + 0.98564736 * d);
    var gRad = g * RAD;

    var L = normDeg(q + 1.915 * Math.sin(gRad) + 0.020 * Math.sin(2 * gRad));
    var e = 23.439 - 0.00000036 * d;

    var lRad = L * RAD;
    var eRad = e * RAD;

    var raRad = Math.atan2(Math.cos(eRad) * Math.sin(lRad), Math.cos(lRad));
    var decRad = Math.asin(Math.sin(eRad) * Math.sin(lRad));
    var raDeg = normDeg(raRad * DEG);

    var gmstH = ((18.697374558 + 24.06570982441908 * d) % 24 + 24) % 24;
    var haDeg = gmstH * 15 + lon - raDeg;
    var haRad = haDeg * RAD;
    var phiRad = lat * RAD;

    var sinAlt = Math.sin(phiRad) * Math.sin(decRad) +
                 Math.cos(phiRad) * Math.cos(decRad) * Math.cos(haRad);
    sinAlt = Math.max(-1, Math.min(1, sinAlt));
    var altitude = Math.asin(sinAlt) * DEG;

    var azRad = Math.atan2(
      -Math.sin(haRad),
      Math.tan(decRad) * Math.cos(phiRad) - Math.sin(phiRad) * Math.cos(haRad)
    );
    var azimuth = normDeg(azRad * DEG);

    return { altitude: altitude, azimuth: azimuth };
  }

  function phase(alt) {
    if (alt > 10) {
      return { id: 'day', label: 'Den', short: 'den' };
    }
    if (alt >= 0) {
      return { id: 'golden', label: 'Zlatá hodinka', short: 'zlatá hodinka' };
    }
    if (alt >= -6) {
      return { id: 'blue', label: 'Modrá hodinka', short: 'soumrak' };
    }
    if (alt >= -12) {
      return { id: 'nautical', label: 'Nautický soumrak', short: 'nautický soumrak' };
    }
    return { id: 'night', label: 'Hluboká noc', short: 'noc' };
  }

  function dateForLocalHour(baseDate, hour) {
    var ref = baseDate instanceof Date ? baseDate : new Date();
    var localMidnight = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate(), 0, 0, 0, 0).getTime();
    return new Date(localMidnight + hour * 3600000);
  }

  function localClockHour(date) {
    var dt = date instanceof Date ? date : new Date(date);
    return dt.getHours() + dt.getMinutes() / 60 + dt.getSeconds() / 3600;
  }

  function dateForLocalSolarHour(lon, baseDate, hour) {
    return dateForLocalHour(baseDate, hour);
  }

  function localSolarHour(lon, date) {
    return localClockHour(date);
  }

  function dayCurve(lat, lon, date, stepMin) {
    var step = stepMin || 10;
    var ref = date instanceof Date ? date : new Date();
    var out = [];
    for (var m = 0; m <= 1440; m += step) {
      var h = m / 60;
      var d = dateForLocalHour(ref, h);
      var pos = position(lat, lon, d);
      out.push({ hour: h, altitude: pos.altitude, azimuth: pos.azimuth });
    }
    return out;
  }

  KZO.Sun = {
    position: position,
    phase: phase,
    dayCurve: dayCurve,
    dateForLocalHour: dateForLocalHour,
    localClockHour: localClockHour,
    dateForLocalSolarHour: dateForLocalSolarHour,
    localSolarHour: localSolarHour
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = KZO.Sun;
  }
})(typeof window !== 'undefined' ? window : globalThis);
