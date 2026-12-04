(function (root) {
  'use strict';

  var KZO = root.KZO = root.KZO || {};

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  var CHORDS = {
    day:      [0, 7, 12, 16, 19, 26],
    golden:   [0, 7, 11, 16, 21, 23],
    blue:     [0, 7, 10, 15, 17, 22],
    nautical: [0, 7, 12, 15, 19, 24],
    night:    [0, 7, 12, 19, 24, 31]
  };

  var ROOT_HZ = 73.42; // D2
  var CHIME_SEMITONES = [12, 14, 16, 19, 21, 24, 26, 28, 31];

  function semiToHz(semi) {
    return ROOT_HZ * Math.pow(2, semi / 12);
  }

  function AudioEngine() {
    this.ctx = null;
    this.started = false;
    this.onchange = null;

    this.musicVol = 0.8;
    this.ambientVol = 0.7;
    this.autoBoost = true;

    // Playlist & dual decks
    this.tracks = [];
    this.trackIndex = -1;
    this.isPlaying = false;
    this.activeDeck = 0;
    this.crossfading = false;
    this.decks = [];
    this.deckSources = [];
    this.deckGains = [];

    // Graph nodes
    this.master = null;
    this.compressor = null;
    this.analyser = null;
    this.musicBus = null;
    this.musicAnalyser = null;
    this.ambientBus = null;
    this.ambientBoost = null;
    this.ambientFilter = null;

    // Generative voices
    this.padVoices = [];
    this.padFilter = null;
    this.padMasterGain = null;
    this.lfoGain = null;
    this.vibratoLfo = null;
    this.vibratoGain = null;

    this.rainGain = null;
    this.windFilter = null;
    this.windGain = null;
    this.rumbleGain = null;

    // Timing & state
    this.state = {
      speedKmh: 0,
      phase: { id: 'day' },
      weather: { kind: 'clear', windKmh: 10, intensity: 0 },
      inTunnel: false,
      railSway: 0
    };
    this.lastPhaseId = null;
    this.quietTimer = 0;
    this.nextChimeAt = 8;
    this.nextThunderAt = 18;
    this.nextDropAt = 0.3;
    this.nextPulseAt = 0;
    this.pulseTimerId = null;

    // Analysis buffers
    this.freqBuf = null;
    this.musicTimeBuf = null;
    this.emaBass = 0;
    this.emaMid = 0;
    this.emaTreble = 0;
    this.emaLevel = 0;
  }

  AudioEngine.prototype.createWhiteNoiseBuffer = function (sec) {
    var len = Math.floor(this.ctx.sampleRate * sec);
    var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  };

  AudioEngine.prototype.createBrownNoiseBuffer = function (sec) {
    var len = Math.floor(this.ctx.sampleRate * sec);
    var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    var data = buf.getChannelData(0);
    var last = 0;
    for (var i = 0; i < len; i++) {
      var w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      data[i] = last * 3.5;
    }
    return buf;
  };

  AudioEngine.prototype.isRunning = function () {
    return !!(this.started && this.ctx && this.ctx.state === 'running');
  };

  AudioEngine.prototype.unlockIOSAudio = function () {
    // Allow Web Audio even when iPhone physical mute switch is on (iOS 17+)
    if (typeof navigator !== 'undefined' && navigator.audioSession) {
      try {
        navigator.audioSession.type = 'playback';
      } catch (_) {}
    }
    if (!this.ctx) return;
    try {
      var silentBuf = this.ctx.createBuffer(1, 1, 22050);
      var src = this.ctx.createBufferSource();
      src.buffer = silentBuf;
      src.connect(this.ctx.destination);
      src.start(0);
    } catch (_) {}
    if (this.ctx.state !== 'running') {
      this.ctx.resume().catch(function () {});
    }
  };

  AudioEngine.prototype.start = function () {
    if (this.started) {
      this.unlockIOSAudio();
      return this.isRunning();
    }

    if (typeof navigator !== 'undefined' && navigator.audioSession) {
      try {
        navigator.audioSession.type = 'playback';
      } catch (_) {}
    }

    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;

    this.ctx = new AC();
    this.started = true;
    this.unlockIOSAudio();
    var now = this.ctx.currentTime;

    // Master chain
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.95;

    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -14;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 4;
    this.compressor.attack.value = 0.01;
    this.compressor.release.value = 0.25;

    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.8;
    this.freqBuf = new Uint8Array(this.analyser.frequencyBinCount);

    this.master.connect(this.compressor);
    this.compressor.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);

    // Music bus
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = this.musicVol;
    this.musicAnalyser = this.ctx.createAnalyser();
    this.musicAnalyser.fftSize = 1024;
    this.musicTimeBuf = new Uint8Array(this.musicAnalyser.fftSize);
    this.musicBus.connect(this.musicAnalyser);
    this.musicAnalyser.connect(this.master);

    // Ambient bus
    this.ambientBus = this.ctx.createGain();
    this.ambientBus.gain.value = this.ambientVol;
    this.ambientBoost = this.ctx.createGain();
    this.ambientBoost.gain.value = 1.0;
    this.ambientFilter = this.ctx.createBiquadFilter();
    this.ambientFilter.type = 'lowpass';
    this.ambientFilter.frequency.value = 18000;
    this.ambientFilter.Q.value = 0.6;

    this.ambientBus.connect(this.ambientBoost);
    this.ambientBoost.connect(this.ambientFilter);
    this.ambientFilter.connect(this.master);

    this.initDecks();
    this.initGenerative(now);

    var self = this;
    this.pulseTimerId = setInterval(function () {
      self.tickScheduler();
    }, 50);

    this.nextPulseAt = now + 0.1;
    this.nextChimeAt = now + 3;
    this.nextThunderAt = now + 15;
    this.nextDropAt = now + 0.2;
    this.update(this.state);
    return this.isRunning();
  };

  AudioEngine.prototype.initDecks = function () {
    var self = this;
    for (var i = 0; i < 2; i++) {
      var el = document.createElement('audio');
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      var src = this.ctx.createMediaElementSource(el);
      var gain = this.ctx.createGain();
      gain.gain.value = i === 0 ? 1 : 0;
      src.connect(gain);
      gain.connect(this.musicBus);

      (function (deckIdx, audioEl) {
        audioEl.addEventListener('timeupdate', function () {
          if (deckIdx !== self.activeDeck || !self.isPlaying || self.crossfading) return;
          if (audioEl.duration && isFinite(audioEl.duration) && audioEl.duration > 12) {
            var rem = audioEl.duration - audioEl.currentTime;
            if (rem > 0 && rem < 6) {
              self.crossfadeToNext();
            }
          }
        });
        audioEl.addEventListener('ended', function () {
          if (deckIdx === self.activeDeck && !self.crossfading) {
            self.next();
          }
        });
      })(i, el);

      this.decks.push(el);
      this.deckSources.push(src);
      this.deckGains.push(gain);
    }
  };

  AudioEngine.prototype.initGenerative = function (now) {
    // 1. Harmonic 6-voice Pad
    this.padFilter = this.ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 600;
    this.padFilter.Q.value = 0.7;

    this.padMasterGain = this.ctx.createGain();
    this.padMasterGain.gain.value = 0.04;
    this.padFilter.connect(this.padMasterGain);
    this.padMasterGain.connect(this.ambientBus);

    // Filter LFO 0.05 Hz
    var filterLfo = this.ctx.createOscillator();
    filterLfo.type = 'sine';
    filterLfo.frequency.value = 0.05;
    this.lfoGain = this.ctx.createGain();
    this.lfoGain.gain.value = 90;
    filterLfo.connect(this.lfoGain);
    this.lfoGain.connect(this.padFilter.frequency);
    filterLfo.start(now);

    // Vibrato LFO for railSway
    this.vibratoLfo = this.ctx.createOscillator();
    this.vibratoLfo.type = 'sine';
    this.vibratoLfo.frequency.value = 3.2;
    this.vibratoGain = this.ctx.createGain();
    this.vibratoGain.gain.value = 0;
    this.vibratoLfo.connect(this.vibratoGain);
    this.vibratoLfo.start(now);

    var chord = CHORDS.day;
    for (var i = 0; i < 6; i++) {
      var vGain = this.ctx.createGain();
      vGain.gain.value = i < 2 ? 0.18 : 0;

      var osc1 = this.ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = semiToHz(chord[i]);
      osc1.detune.value = -7;

      var osc2 = this.ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = semiToHz(chord[i]);
      osc2.detune.value = 7;

      this.vibratoGain.connect(osc1.detune);
      this.vibratoGain.connect(osc2.detune);

      osc1.connect(vGain);
      osc2.connect(vGain);
      vGain.connect(this.padFilter);

      osc1.start(now);
      osc2.start(now);

      this.padVoices.push({ osc1: osc1, osc2: osc2, gain: vGain });
    }

    // 2. Weather layers (Rain + Wind)
    this.whiteBuf = this.createWhiteNoiseBuffer(2.0);
    this.brownBuf = this.createBrownNoiseBuffer(3.0);

    var rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = this.whiteBuf;
    rainSrc.loop = true;
    var rainHp = this.ctx.createBiquadFilter();
    rainHp.type = 'highpass';
    rainHp.frequency.value = 1000;
    var rainBp = this.ctx.createBiquadFilter();
    rainBp.type = 'bandpass';
    rainBp.frequency.value = 4000;
    rainBp.Q.value = 0.65;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(rainHp);
    rainHp.connect(rainBp);
    rainBp.connect(this.rainGain);
    this.rainGain.connect(this.ambientBus);
    rainSrc.start(now);

    var windSrc = this.ctx.createBufferSource();
    windSrc.buffer = this.brownBuf;
    windSrc.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 500;
    this.windFilter.Q.value = 1.2;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.02;

    var windLfo = this.ctx.createOscillator();
    windLfo.type = 'sine';
    windLfo.frequency.value = 0.09;
    var windLfoGain = this.ctx.createGain();
    windLfoGain.gain.value = 210;
    windLfo.connect(windLfoGain);
    windLfoGain.connect(this.windFilter.frequency);
    windLfo.start(now);

    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.ambientBus);
    windSrc.start(now);

    // 3. Rolling rumble
    var rumbleSrc = this.ctx.createBufferSource();
    rumbleSrc.buffer = this.brownBuf;
    rumbleSrc.loop = true;
    var rumbleLp = this.ctx.createBiquadFilter();
    rumbleLp.type = 'lowpass';
    rumbleLp.frequency.value = 120;
    this.rumbleGain = this.ctx.createGain();
    this.rumbleGain.gain.value = 0;
    rumbleSrc.connect(rumbleLp);
    rumbleLp.connect(this.rumbleGain);
    this.rumbleGain.connect(this.ambientBus);
    rumbleSrc.start(now);
  };

  AudioEngine.prototype.triggerRailBeat = function (time, kmh) {
    var gainVal = 0.11 * Math.min(1, kmh / 40);
    var osc = this.ctx.createOscillator();
    var lp = this.ctx.createBiquadFilter();
    var g = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(75, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);

    lp.type = 'lowpass';
    lp.frequency.value = 260;

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(gainVal, time + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.12);

    osc.connect(lp);
    lp.connect(g);
    g.connect(this.ambientBus);
    osc.start(time);
    osc.stop(time + 0.14);
  };

  AudioEngine.prototype.triggerChime = function (time) {
    var semi = CHIME_SEMITONES[Math.floor(Math.random() * CHIME_SEMITONES.length)];
    var osc = this.ctx.createOscillator();
    var g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = semiToHz(semi);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.052, time + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 3.0);

    osc.connect(g);
    g.connect(this.ambientBus);
    osc.start(time);
    osc.stop(time + 3.1);
  };

  AudioEngine.prototype.triggerRainTick = function (time, intensity) {
    var src = this.ctx.createBufferSource();
    src.buffer = this.whiteBuf;
    var bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2400 + Math.random() * 2600;
    bp.Q.value = 4.0;
    var g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.03 * intensity, time + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.035);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.ambientBus);
    src.start(time, Math.random() * 1.5, 0.04);
  };

  AudioEngine.prototype.triggerThunder = function (time) {
    var src = this.ctx.createBufferSource();
    src.buffer = this.brownBuf;
    var lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 120;
    var g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.24, time + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 4.0);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.ambientBus);
    src.start(time, 0, 4.1);
  };

  AudioEngine.prototype.tickScheduler = function () {
    if (!this.started || !this.ctx || this.ctx.state !== 'running') return;
    var now = this.ctx.currentTime;
    var horizon = now + 0.2;
    var kmh = this.state.speedKmh || 0;

    // 1. Rail pulse (two bogie axle clicks per 25 m rail section)
    if (kmh >= 5) {
      var v = kmh / 3.6;
      var period = clamp(25 / v, 0.35, 18);
      var axleGap = clamp(2.5 / v, 0.04, 1.5);
      if (this.nextPulseAt < now) this.nextPulseAt = now + 0.05;
      while (this.nextPulseAt < horizon) {
        this.triggerRailBeat(this.nextPulseAt, kmh);
        this.triggerRailBeat(this.nextPulseAt + axleGap, kmh);
        this.nextPulseAt += period;
      }
    } else {
      this.nextPulseAt = now + 0.2;
    }

    // 2. Pentatonic chimes
    var phaseId = (this.state.phase && this.state.phase.id) || 'day';
    var freqMult = (phaseId === 'golden' || phaseId === 'night') ? 0.75 : 1.15;
    if (now >= this.nextChimeAt) {
      this.triggerChime(now + 0.05);
      this.nextChimeAt = now + (8 + Math.random() * 12) * freqMult;
    }

    // 3. Rain ticks & storm thunder
    var w = this.state.weather || { kind: 'clear', intensity: 0 };
    if (w.kind === 'rain' || w.kind === 'storm') {
      var inten = clamp(w.intensity || 0.7, 0.2, 1);
      if (now >= this.nextDropAt) {
        this.triggerRainTick(now + 0.02, inten);
        this.nextDropAt = now + (0.09 + Math.random() * 0.26) / inten;
      }
    }
    if (w.kind === 'storm' && now >= this.nextThunderAt) {
      this.triggerThunder(now + 0.1);
      this.nextThunderAt = now + 22 + Math.random() * 38;
    }

    // 4. Auto-boost ambient during quiet music passages
    this.updateAutoBoost();
  };

  AudioEngine.prototype.updateAutoBoost = function () {
    if (!this.started || !this.ambientBoost) return;
    var now = this.ctx.currentTime;
    var targetBoost = 1.0;

    if (this.autoBoost) {
      var rms = 0;
      if (this.isPlaying && this.musicAnalyser && this.musicTimeBuf) {
        this.musicAnalyser.getByteTimeDomainData(this.musicTimeBuf);
        var sum = 0;
        for (var i = 0; i < this.musicTimeBuf.length; i++) {
          var v = (this.musicTimeBuf[i] - 128) / 128;
          sum += v * v;
        }
        rms = Math.sqrt(sum / this.musicTimeBuf.length);
      }

      if (!this.isPlaying || this.tracks.length === 0) {
        targetBoost = 1.8;
      } else if (rms < 0.02) {
        this.quietTimer += 0.05;
        if (this.quietTimer >= 1.5) {
          targetBoost = 1.8;
        }
      } else {
        this.quietTimer = 0;
      }
    }

    this.ambientBoost.gain.setTargetAtTime(targetBoost, now, 1.5);
  };

  AudioEngine.prototype.update = function (state) {
    this.state = state || this.state;
    if (!this.started || !this.ctx) return;

    var now = this.ctx.currentTime;
    var kmh = this.state.speedKmh || 0;
    var vNorm = clamp(kmh / 160, 0, 1);
    var phaseId = (this.state.phase && this.state.phase.id) || 'day';
    var w = this.state.weather || { kind: 'clear', windKmh: 10, intensity: 0 };

    // Retune chord smoothly when sun phase changes
    var chord = CHORDS[phaseId] || CHORDS.day;
    if (phaseId !== this.lastPhaseId) {
      this.lastPhaseId = phaseId;
      for (var i = 0; i < this.padVoices.length; i++) {
        var hz = semiToHz(chord[i]);
        this.padVoices[i].osc1.frequency.setTargetAtTime(hz, now, 4.0);
        this.padVoices[i].osc2.frequency.setTargetAtTime(hz, now, 4.0);
      }
    }

    // Voice presence by speed (voices 0-2 softly audible so phone speakers hear warm harmony)
    for (var vi = 0; vi < this.padVoices.length; vi++) {
      var active = vi < 3 || vNorm > vi / 6;
      var vg = vi < 3 ? 0.22 : (active ? clamp((vNorm - vi / 6) * 2.5, 0, 0.20) : 0);
      this.padVoices[vi].gain.gain.setTargetAtTime(vg, now, 0.8);
    }

    this.padMasterGain.gain.setTargetAtTime(0.08 + 0.16 * vNorm, now, 0.6);

    var cutoff = 280 + Math.pow(vNorm, 1.35) * 2500;
    this.padFilter.frequency.setTargetAtTime(cutoff, now, 0.6);
    this.lfoGain.gain.setTargetAtTime(cutoff * 0.15, now, 0.6);

    // Rail sway vibrato
    this.vibratoGain.gain.setTargetAtTime((this.state.railSway || 0) * 8, now, 0.3);

    // Weather sound
    var rainTarget = (w.kind === 'rain' || w.kind === 'storm') ? clamp(w.intensity || 0.7, 0, 1) * 0.25 : 0;
    this.rainGain.gain.setTargetAtTime(rainTarget, now, 0.8);

    var windGainTarget = clamp((w.windKmh || 10) / 60 * 0.2 + vNorm * 0.05, 0, 0.32);
    var windCutTarget = clamp(400 + (w.windKmh || 10) * 8, 400, 900);
    this.windGain.gain.setTargetAtTime(windGainTarget, now, 0.8);
    this.windFilter.frequency.setTargetAtTime(windCutTarget, now, 0.8);

    // Rolling rumble & tunnel filter
    var rumbleTarget = vNorm * 0.1 * (this.state.inTunnel ? 2.0 : 1.0);
    this.rumbleGain.gain.setTargetAtTime(rumbleTarget, now, 0.4);
    this.ambientFilter.frequency.setTargetAtTime(this.state.inTunnel ? 700 : 18000, now, 0.35);
  };

  AudioEngine.prototype.addFiles = function (fileList) {
    if (!fileList || !fileList.length) return;
    var wasEmpty = this.tracks.length === 0;
    for (var i = 0; i < fileList.length; i++) {
      var f = fileList[i];
      var url = URL.createObjectURL(f);
      this.tracks.push({
        name: f.name.replace(/\.[^/.]+$/, ''),
        url: url
      });
    }
    if (wasEmpty && this.tracks.length > 0) {
      this.playTrack(0);
    } else if (this.onchange) {
      this.onchange();
    }
  };

  AudioEngine.prototype.playTrack = function (idx) {
    if (idx < 0 || idx >= this.tracks.length) return;
    this.start();
    if (!this.started || !this.decks.length) return;

    var curDeck = this.decks[this.activeDeck];
    var otherIdx = 1 - this.activeDeck;
    var otherDeck = this.decks[otherIdx];
    otherDeck.pause();
    this.deckGains[otherIdx].gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);

    this.trackIndex = idx;
    this.crossfading = false;
    curDeck.src = this.tracks[idx].url;
    curDeck.currentTime = 0;
    this.deckGains[this.activeDeck].gain.setTargetAtTime(1, this.ctx.currentTime, 0.1);
    curDeck.play().catch(function () {});
    this.isPlaying = true;
    if (this.onchange) this.onchange();
  };

  AudioEngine.prototype.crossfadeToNext = function () {
    if (this.tracks.length === 0 || this.crossfading) return;
    this.crossfading = true;
    var nextTrack = (this.trackIndex + 1) % this.tracks.length;
    var oldDeckIdx = this.activeDeck;
    var newDeckIdx = 1 - oldDeckIdx;
    var newDeck = this.decks[newDeckIdx];

    this.trackIndex = nextTrack;
    this.activeDeck = newDeckIdx;
    newDeck.src = this.tracks[nextTrack].url;
    newDeck.currentTime = 0;
    var now = this.ctx.currentTime;
    this.deckGains[newDeckIdx].gain.setValueAtTime(0.0001, now);
    this.deckGains[newDeckIdx].gain.setTargetAtTime(1.0, now, 1.8);
    this.deckGains[oldDeckIdx].gain.setTargetAtTime(0.0001, now, 1.8);
    newDeck.play().catch(function () {});

    var self = this;
    setTimeout(function () {
      self.decks[oldDeckIdx].pause();
      self.crossfading = false;
    }, 6200);

    if (this.onchange) this.onchange();
  };

  AudioEngine.prototype.togglePlay = function () {
    this.start();
    if (!this.tracks.length) return;
    if (this.trackIndex < 0) {
      this.playTrack(0);
      return;
    }
    var deck = this.decks[this.activeDeck];
    if (this.isPlaying) {
      deck.pause();
      this.isPlaying = false;
    } else {
      deck.play().catch(function () {});
      this.isPlaying = true;
    }
    if (this.onchange) this.onchange();
  };

  AudioEngine.prototype.next = function () {
    if (!this.tracks.length) return;
    this.playTrack((this.trackIndex + 1) % this.tracks.length);
  };

  AudioEngine.prototype.prev = function () {
    if (!this.tracks.length) return;
    this.playTrack((this.trackIndex - 1 + this.tracks.length) % this.tracks.length);
  };

  AudioEngine.prototype.setMusicVolume = function (val) {
    this.musicVol = clamp(val, 0, 1);
    if (this.started && this.musicBus) {
      this.musicBus.gain.setTargetAtTime(this.musicVol, this.ctx.currentTime, 0.1);
    }
  };

  AudioEngine.prototype.setAmbientVolume = function (val) {
    this.ambientVol = clamp(val, 0, 1);
    if (this.started && this.ambientBus) {
      this.ambientBus.gain.setTargetAtTime(this.ambientVol, this.ctx.currentTime, 0.1);
    }
  };

  AudioEngine.prototype.setAutoBoost = function (enabled) {
    this.autoBoost = !!enabled;
  };

  AudioEngine.prototype.getFrame = function () {
    if (!this.started || !this.analyser || !this.ctx || this.ctx.state !== 'running') {
      return { bass: 0, mid: 0, treble: 0, level: 0, spectrum: null, active: false };
    }

    this.analyser.getByteFrequencyData(this.freqBuf);
    var sr = this.ctx.sampleRate || 44100;
    var binHz = sr / this.analyser.fftSize;

    var bassSum = 0, bassN = 0;
    var midSum = 0, midN = 0;
    var trebSum = 0, trebN = 0;
    var totalSum = 0;

    for (var i = 0; i < this.freqBuf.length; i++) {
      var hz = i * binHz;
      var val = this.freqBuf[i] / 255;
      totalSum += val;
      if (hz >= 20 && hz < 250) {
        bassSum += val; bassN++;
      } else if (hz >= 250 && hz < 2000) {
        midSum += val; midN++;
      } else if (hz >= 2000 && hz <= 10000) {
        trebSum += val; trebN++;
      }
    }

    var bass = bassN ? bassSum / bassN : 0;
    var mid = midN ? midSum / midN : 0;
    var treble = trebN ? trebSum / trebN : 0;
    var level = this.freqBuf.length ? totalSum / this.freqBuf.length : 0;

    this.emaBass = this.emaBass * 0.78 + bass * 0.22;
    this.emaMid = this.emaMid * 0.78 + mid * 0.22;
    this.emaTreble = this.emaTreble * 0.78 + treble * 0.22;
    this.emaLevel = this.emaLevel * 0.78 + level * 0.22;

    return {
      bass: this.emaBass,
      mid: this.emaMid,
      treble: this.emaTreble,
      level: this.emaLevel,
      spectrum: this.freqBuf,
      active: true
    };
  };

  KZO.AudioEngine = AudioEngine;
})(typeof window !== 'undefined' ? window : globalThis);
