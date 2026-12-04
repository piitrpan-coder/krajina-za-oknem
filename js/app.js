(function (root) {
  'use strict';

  var KZO = root.KZO = root.KZO || {};
  var SETTINGS_KEY = 'kzo.settings';

  function loadSettings() {
    var defaults = {
      view: 'cinema',
      routeId: 'olomouc-praha',
      musicVol: 80,
      ambientVol: 70,
      theme: 'amber',
      autoBoost: true
    };
    try {
      var raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return defaults;
      return Object.assign(defaults, JSON.parse(raw));
    } catch (_) {
      return defaults;
    }
  }

  function saveSettings(s) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    } catch (_) {}
  }

  function formatHour(h) {
    var totalMin = Math.round(((h % 24 + 24) % 24) * 60) % 1440;
    var hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
    var mm = String(totalMin % 60).padStart(2, '0');
    return hh + ':' + mm;
  }

  function init() {
    var settings = loadSettings();
    var canvas = document.getElementById('stage');
    var captionEl = document.getElementById('caption');
    var tapHint = document.getElementById('tap-hint');
    var panel = document.getElementById('panel');
    var btnPanel = document.getElementById('btn-panel');
    var btnFs = document.getElementById('btn-fullscreen');
    var badgeSource = document.getElementById('badge-source');
    var badgeSpeed = document.getElementById('badge-speed');
    var badgeWake = document.getElementById('badge-wakelock');

    var selectRoute = document.getElementById('select-route');
    var btnRestart = document.getElementById('btn-restart');
    var chkAutoSpeed = document.getElementById('chk-auto-speed');
    var rngSpeed = document.getElementById('rng-speed');
    var lblSpeed = document.getElementById('lbl-speed');

    var chkRealTime = document.getElementById('chk-real-time');
    var rngTime = document.getElementById('rng-time');
    var lblSun = document.getElementById('lbl-sun');
    var btnDayTimelapse = document.getElementById('btn-day-timelapse');

    var selectWeather = document.getElementById('select-weather');
    var lblWeatherMeta = document.getElementById('lbl-weather-meta');

    var rngVolMusic = document.getElementById('rng-vol-music');
    var lblVolMusic = document.getElementById('lbl-vol-music');
    var rngVolAmbient = document.getElementById('rng-vol-ambient');
    var lblVolAmbient = document.getElementById('lbl-vol-ambient');
    var chkAutoBoost = document.getElementById('chk-auto-boost');
    var fileAudio = document.getElementById('file-audio');
    var playlistEl = document.getElementById('playlist');
    var btnPrev = document.getElementById('btn-prev');
    var btnPlay = document.getElementById('btn-play');
    var btnNext = document.getElementById('btn-next');

    var telemetry = new KZO.Telemetry(settings.routeId);
    var visualizer = new KZO.Visualizer(canvas);
    var audio = new KZO.AudioEngine();

    // Populate routes
    KZO.ROUTES.forEach(function (r) {
      var opt = document.createElement('option');
      opt.value = r.id;
      opt.textContent = r.name;
      selectRoute.appendChild(opt);
    });
    selectRoute.value = telemetry.route.id;

    // Apply initial saved UI settings
    function applyView(v) {
      settings.view = v;
      document.body.dataset.view = v;
      visualizer.setView(v);
      document.querySelectorAll('.tab-btn').forEach(function (btn) {
        btn.classList.toggle('active', btn.dataset.view === v);
      });
      saveSettings(settings);
    }

    function applyTheme(t) {
      settings.theme = t;
      visualizer.setTheme(t);
      document.querySelectorAll('.theme-btn').forEach(function (btn) {
        btn.classList.toggle('active', btn.dataset.theme === t);
      });
      saveSettings(settings);
    }

    applyView(settings.view);
    applyTheme(settings.theme);

    rngVolMusic.value = settings.musicVol;
    lblVolMusic.textContent = settings.musicVol + ' %';
    audio.setMusicVolume(settings.musicVol / 100);

    rngVolAmbient.value = settings.ambientVol;
    lblVolAmbient.textContent = settings.ambientVol + ' %';
    audio.setAmbientVolume(settings.ambientVol / 100);

    chkAutoBoost.checked = settings.autoBoost;
    audio.setAutoBoost(settings.autoBoost);

    // WakeLock management
    var wakeLock = null;
    function updateWakeBadge() {
      var active = !!wakeLock;
      badgeWake.textContent = active ? '☀︎' : '◐';
      badgeWake.classList.toggle('on', active);
    }

    function requestWakeLock() {
      if (!('wakeLock' in navigator) || wakeLock) return;
      navigator.wakeLock.request('screen').then(function (lock) {
        wakeLock = lock;
        updateWakeBadge();
        lock.addEventListener('release', function () {
          wakeLock = null;
          updateWakeBadge();
        });
      }).catch(function () {});
    }

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && gestureDone) {
        requestWakeLock();
      }
    });

    // On narrow mobile screens, start with panel collapsed so the full window/radar is visible
    if (window.innerWidth < 720) {
      panel.classList.add('collapsed');
      btnPanel.classList.remove('active');
    }

    // Gesture unlock (Audio + WakeLock + DeviceMotion) — iOS Safari requires click/touchend
    var gestureDone = false;
    function syncTapHint() {
      tapHint.classList.toggle('hidden', audio.isRunning());
    }

    function unlockByGesture() {
      audio.start();
      if (!gestureDone) {
        gestureDone = true;
        requestWakeLock();
        telemetry.enableMotion();
      }
      syncTapHint();
      setTimeout(syncTapHint, 180);
    }

    // Idle auto-hide (4 s when panel collapsed, 10 s when panel open)
    var idleTimer = null;
    function wakeUi() {
      document.body.classList.remove('idle');
      if (idleTimer) clearTimeout(idleTimer);
      var panelOpen = !panel.classList.contains('collapsed');
      var delay = panelOpen ? 10000 : 4000;
      idleTimer = setTimeout(function () {
        if (document.activeElement && panel.contains(document.activeElement) &&
            (document.activeElement.tagName === 'SELECT' || document.activeElement.tagName === 'INPUT')) {
          wakeUi();
          return;
        }
        document.body.classList.add('idle');
      }, delay);
    }
    wakeUi();

    panel.addEventListener('scroll', wakeUi, { passive: true });
    panel.addEventListener('input', wakeUi, { passive: true });
    panel.addEventListener('change', wakeUi, { passive: true });
    panel.addEventListener('focusin', wakeUi, { passive: true });

    canvas.addEventListener('pointerdown', function (ev) {
      var wasIdle = document.body.classList.contains('idle');
      wakeUi();
      unlockByGesture();
      if (wasIdle) {
        ev.stopPropagation();
      }
    });

    ['pointermove', 'touchstart'].forEach(function (evt) {
      window.addEventListener(evt, wakeUi, { passive: true });
    });

    ['touchend', 'click'].forEach(function (evt) {
      window.addEventListener(evt, function () {
        wakeUi();
        unlockByGesture();
      }, { capture: true, passive: true });
    });

    tapHint.addEventListener('click', function () {
      unlockByGesture();
      wakeUi();
    });

    // View tabs
    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyView(btn.dataset.view);
      });
    });

    // Theme buttons
    document.querySelectorAll('.theme-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyTheme(btn.dataset.theme);
      });
    });

    // Panel & Fullscreen
    btnPanel.addEventListener('click', function () {
      var col = panel.classList.toggle('collapsed');
      btnPanel.classList.toggle('active', !col);
    });

    function toggleFullscreen() {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(function () {});
      } else {
        document.exitFullscreen().catch(function () {});
      }
    }
    btnFs.addEventListener('click', toggleFullscreen);

    // Drive mode & route controls
    document.querySelectorAll('input[name="drive-mode"]').forEach(function (radio) {
      radio.addEventListener('change', function () {
        if (radio.checked) {
          telemetry.setMode(radio.value);
        }
      });
    });

    selectRoute.addEventListener('change', function () {
      settings.routeId = selectRoute.value;
      saveSettings(settings);
      telemetry.setRoute(selectRoute.value);
    });

    btnRestart.addEventListener('click', function () {
      telemetry.restart();
    });

    document.querySelectorAll('.scale-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.scale-btn').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        telemetry.setTimeScale(Number(btn.dataset.scale));
      });
    });

    function syncSpeedSliderState() {
      rngSpeed.classList.toggle('auto-mode', chkAutoSpeed.checked);
      if (chkAutoSpeed.checked) {
        telemetry.setManualSpeed(null);
      } else {
        telemetry.setManualSpeed(Number(rngSpeed.value));
      }
    }
    chkAutoSpeed.addEventListener('change', syncSpeedSliderState);
    rngSpeed.addEventListener('input', function () {
      chkAutoSpeed.checked = false;
      rngSpeed.classList.remove('auto-mode');
      telemetry.setManualSpeed(Number(rngSpeed.value));
      lblSpeed.textContent = Math.round(Number(rngSpeed.value)) + ' km/h';
    });
    syncSpeedSliderState();

    // Sun & Time controls
    var timelapseActive = false;
    var timelapseHour = 0;

    function syncTimeControls() {
      rngTime.classList.toggle('auto-mode', chkRealTime.checked && !timelapseActive);
      if (chkRealTime.checked && !timelapseActive) {
        telemetry.setTimeOverride(null);
      } else {
        telemetry.setTimeOverride(Number(rngTime.value));
      }
    }

    chkRealTime.addEventListener('change', function () {
      if (chkRealTime.checked) {
        timelapseActive = false;
        btnDayTimelapse.classList.remove('active');
        btnDayTimelapse.textContent = '▶ Den za 3 min';
      }
      syncTimeControls();
    });

    rngTime.addEventListener('input', function () {
      timelapseActive = false;
      btnDayTimelapse.classList.remove('active');
      btnDayTimelapse.textContent = '▶ Den za 3 min';
      chkRealTime.checked = false;
      rngTime.classList.remove('auto-mode');
      telemetry.setTimeOverride(Number(rngTime.value));
    });

    btnDayTimelapse.addEventListener('click', function () {
      timelapseActive = !timelapseActive;
      if (timelapseActive) {
        timelapseHour = 0;
        chkRealTime.checked = false;
        rngTime.classList.remove('auto-mode');
        btnDayTimelapse.classList.add('active');
        btnDayTimelapse.textContent = '⏹ Zastavit den';
      } else {
        btnDayTimelapse.classList.remove('active');
        btnDayTimelapse.textContent = '▶ Den za 3 min';
      }
    });
    syncTimeControls();

    // Weather controls
    selectWeather.addEventListener('change', function () {
      var val = selectWeather.value;
      telemetry.setWeatherOverride(val === 'auto' ? null : val);
    });

    // Audio controls
    rngVolMusic.addEventListener('input', function () {
      settings.musicVol = Number(rngVolMusic.value);
      lblVolMusic.textContent = settings.musicVol + ' %';
      audio.setMusicVolume(settings.musicVol / 100);
      saveSettings(settings);
    });

    rngVolAmbient.addEventListener('input', function () {
      settings.ambientVol = Number(rngVolAmbient.value);
      lblVolAmbient.textContent = settings.ambientVol + ' %';
      audio.setAmbientVolume(settings.ambientVol / 100);
      saveSettings(settings);
    });

    chkAutoBoost.addEventListener('change', function () {
      settings.autoBoost = chkAutoBoost.checked;
      audio.setAutoBoost(settings.autoBoost);
      saveSettings(settings);
    });

    function renderPlaylist() {
      playlistEl.innerHTML = '';
      if (audio.tracks.length === 0) {
        var empty = document.createElement('li');
        empty.style.opacity = '0.5';
        empty.style.cursor = 'default';
        empty.textContent = 'Žádné vlastní skladby – hraje generativní krajina';
        playlistEl.appendChild(empty);
      } else {
        audio.tracks.forEach(function (tr, i) {
          var li = document.createElement('li');
          if (i === audio.trackIndex) li.classList.add('active');
          var title = document.createElement('span');
          title.className = 'track-title';
          title.textContent = (i + 1) + '. ' + tr.name;
          var icon = document.createElement('span');
          icon.textContent = (i === audio.trackIndex && audio.isPlaying) ? '❚❚' : '▸';
          li.appendChild(title);
          li.appendChild(icon);
          li.addEventListener('click', function () {
            unlockByGesture();
            audio.playTrack(i);
          });
          playlistEl.appendChild(li);
        });
      }
      btnPlay.textContent = audio.isPlaying ? '❚❚' : '▶';
    }
    audio.onchange = renderPlaylist;
    renderPlaylist();

    fileAudio.addEventListener('change', function () {
      unlockByGesture();
      audio.addFiles(fileAudio.files);
      fileAudio.value = '';
    });

    btnPlay.addEventListener('click', function () {
      unlockByGesture();
      audio.togglePlay();
    });
    btnNext.addEventListener('click', function () {
      unlockByGesture();
      audio.next();
    });
    btnPrev.addEventListener('click', function () {
      unlockByGesture();
      audio.prev();
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', function (ev) {
      if (ev.target && (ev.target.tagName === 'INPUT' && ev.target.type !== 'range' && ev.target.type !== 'checkbox')) return;
      wakeUi();
      unlockByGesture();

      if (ev.key === '1') applyView('cinema');
      else if (ev.key === '2') applyView('radar');
      else if (ev.key === '3') applyView('hybrid');
      else if (ev.code === 'Space') {
        ev.preventDefault();
        audio.togglePlay();
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
        ev.preventDefault();
        chkAutoSpeed.checked = false;
        rngSpeed.disabled = false;
        var cur = Number(rngSpeed.value);
        var next = Math.max(0, Math.min(160, cur + (ev.key === 'ArrowRight' ? 10 : -10)));
        rngSpeed.value = next;
        telemetry.setManualSpeed(next);
      } else if (ev.key === 'f' || ev.key === 'F') {
        toggleFullscreen();
      } else if (ev.key === 't' || ev.key === 'T') {
        applyTheme(settings.theme === 'amber' ? 'ice' : 'amber');
      } else if (ev.key === 'p' || ev.key === 'P') {
        var col = panel.classList.toggle('collapsed');
        btnPanel.classList.toggle('active', !col);
      }
    });

    // Cinema waypoint captions
    var capShowTimer = null;
    var capHideTimer = null;
    function showWaypointCaption(detail) {
      if (!detail || !detail.state) return;
      var st = detail.state;
      var spd = Math.round(st.speedKmh);
      var sign = st.sunAlt < 0 ? '−' : '+';
      var altStr = sign + Math.abs(st.sunAlt).toFixed(1) + '°';
      var wStr = KZO.WEATHER_CZ[(st.weather && st.weather.kind) || 'clear'] || 'jasno';

      captionEl.innerHTML = '';
      var nameSpan = document.createElement('span');
      nameSpan.className = 'cap-name';
      nameSpan.textContent = detail.name.toUpperCase();
      captionEl.appendChild(nameSpan);
      captionEl.appendChild(document.createTextNode(
        ' · ' + spd + ' km/h · ' + st.phase.short + ' (' + altStr + ') · ' + wStr
      ));

      if (capShowTimer) clearTimeout(capShowTimer);
      if (capHideTimer) clearTimeout(capHideTimer);
      captionEl.classList.remove('show', 'hide');
      void captionEl.offsetWidth;
      captionEl.classList.add('show');

      // 2.5s fade in + 6s hold = 8.5s
      capShowTimer = setTimeout(function () {
        captionEl.classList.remove('show');
        captionEl.classList.add('hide');
      }, 8500);
      capHideTimer = setTimeout(function () {
        captionEl.classList.remove('hide');
      }, 11600);
    }

    KZO.bus.addEventListener('waypoint', function (ev) {
      showWaypointCaption(ev.detail);
    });

    // Resize listener
    window.addEventListener('resize', function () {
      visualizer.resize();
    });

    // Register Service Worker only over HTTP/HTTPS
    if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }

    // Main loop
    var lastTime = performance.now();
    var audioAccum = 0;
    var uiAccum = 0;

    function frame(now) {
      var dt = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (timelapseActive) {
        timelapseHour = (timelapseHour + (24 / 180) * dt) % 24;
        rngTime.value = timelapseHour.toFixed(2);
        telemetry.setTimeOverride(timelapseHour);
      }

      var state = telemetry.update(dt);

      audioAccum += dt;
      if (audioAccum >= 0.1) {
        audioAccum = 0;
        audio.update(state);
      }

      var audioFrame = audio.getFrame();
      visualizer.render(state, audioFrame, dt);

      uiAccum += dt;
      if (uiAccum >= 0.15) {
        uiAccum = 0;
        var spdRounded = Math.round(state.speedKmh);
        badgeSpeed.textContent = spdRounded + ' km/h';
        if (chkAutoSpeed.checked) {
          rngSpeed.value = spdRounded;
          lblSpeed.textContent = spdRounded + ' km/h';
        }

        badgeSource.className = 'badge';
        if (state.gpsStatus === 'sim') {
          badgeSource.textContent = 'SIM';
        } else if (state.gpsStatus === 'live') {
          badgeSource.textContent = 'GPS';
          badgeSource.classList.add('live');
        } else if (state.gpsStatus === 'dead-reckoning') {
          badgeSource.textContent = state.inTunnel ? 'TUNEL' : ('DR ' + Math.round(state.drSec) + 's');
          badgeSource.classList.add('dr');
        } else if (state.gpsStatus === 'lost') {
          badgeSource.textContent = 'LOST';
          badgeSource.classList.add('lost');
        } else {
          badgeSource.textContent = 'ČEKÁM';
        }

        var solarH = state.timeOverride !== null
          ? state.timeOverride
          : KZO.Sun.localSolarHour(state.lon, state.simDate);
        if (chkRealTime.checked && !timelapseActive) {
          rngTime.value = solarH.toFixed(2);
        }
        var altSign = state.sunAlt < 0 ? '−' : '+';
        lblSun.textContent = formatHour(solarH) + ' · ' + altSign + Math.abs(state.sunAlt).toFixed(1) + '° · ' + state.phase.short;

        var srcCz = { live: 'živě', cache: 'cache', override: 'ručně', default: 'výchozí' }[state.weather.source] || 'offline';
        lblWeatherMeta.textContent = srcCz + ' · ' + Math.round(state.weather.tempC) + ' °C · vítr ' + Math.round(state.weather.windKmh) + ' km/h';
      }

      requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
