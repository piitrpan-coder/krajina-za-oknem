// Zvuk vzniká z krajiny: obzor se čte jako melodie, hloubka mění prostor.
import { ringSample, smooth, clamp, mix, wrap } from './geo.js';

const SCALE = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24, 27];
const ROOT = 146.83; // D3
const SWEEP = 24;    // s na jedno přečtení pohledu tam a zpět
const AHEAD = 1.4;   // plánujeme dopředu, aby zvuk přežil zpomalený časovač na pozadí

/** Tón podle úhlu hřebene: čím výš nad obzorem, tím výš zní. */
export function noteFor(angle) {
  const i = Math.round(clamp((angle + 2) / 14) * (SCALE.length - 1));
  return ROOT * 2 ** (SCALE[i] / 12);
}

export class Sound {
  constructor() {
    this.ctx = null;
    this.scene = null;
    this.volume = 0.7;
    this.melody = true;
    this.onThunder = null;
    this.next = { note: 0, rail: 0, thunder: 0, drop: 0, bird: 0 };
  }

  get running() { return this.ctx?.state === 'running'; }

  /** Poloha čtecí linky -1…1 (trojúhelníkový průběh). */
  scan() {
    if (!this.running || !this.melody) return null;
    const t = (this.ctx.currentTime / SWEEP) % 1;
    return t < 0.5 ? t * 4 - 1 : 3 - t * 4;
  }

  start() {
    if (navigator.audioSession) { try { navigator.audioSession.type = 'playback'; } catch {} }
    if (this.ctx) { this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    ctx.resume().catch(() => {});
    const comp = ctx.createDynamicsCompressor();
    comp.connect(ctx.destination);
    this.master = this.gain(this.volume, comp);
    this.space = ctx.createBiquadFilter();
    this.space.type = 'lowpass'; this.space.frequency.value = 16000;
    this.space.connect(this.master);

    // Ozvěna krajiny
    const delay = ctx.createDelay(2), feedback = this.gain(0.38, delay), wet = this.gain(0.35, this.space);
    delay.delayTime.value = 0.47;
    delay.connect(feedback); delay.connect(wet);
    this.echo = delay;

    this.pad = this.gain(0.05, this.space);
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass'; soft.frequency.value = 700; soft.connect(this.pad);
    this.padOsc = [0, 7, 12, 19].map((semi, i) => {
      const o = ctx.createOscillator();
      o.type = i % 2 ? 'triangle' : 'sawtooth';
      o.frequency.value = (ROOT / 2) * 2 ** (semi / 12);
      o.detune.value = i * 3 - 5;
      o.connect(soft); o.start();
      return o;
    });

    this.deep = this.gain(0, this.master);
    for (const f of [36.7, 55.2, 73.4]) { const o = ctx.createOscillator(); o.frequency.value = f; o.connect(this.deep); o.start(); }

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    this.brown = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const white = this.noise.getChannelData(0), brown = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < white.length; i++) { white[i] = Math.random() * 2 - 1; last = (last + 0.02 * white[i]) / 1.02; brown[i] = last * 3.5; }
    this.wind = this.loop(this.brown, 'lowpass', 480);
    this.rain = this.loop(this.noise, 'bandpass', 4200);
    this.road = this.loop(this.brown, 'lowpass', 130);

    setInterval(() => this.schedule(), 120);
  }

  gain(value, to) { const g = this.ctx.createGain(); g.gain.value = value; g.connect(to); return g; }

  loop(buffer, type, freq) {
    const src = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter(), g = this.gain(0, this.space);
    src.buffer = buffer; src.loop = true; filter.type = type; filter.frequency.value = freq;
    src.connect(filter); filter.connect(g); src.start();
    return { g, filter };
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1); }

  update(scene) {
    this.scene = scene;
    if (!this.ctx) return;
    const t = this.ctx.currentTime, st = scene.state, w = st.weather || {}, depth = Math.max(0, scene.depth);
    const set = (param, v, tc = 0.6) => param.setTargetAtTime(v, t, tc);
    const surface = 1 - smooth(0.1, 0.4, depth);
    const speed = clamp(st.speedKmh / 160);
    const cut = st.inTunnel ? 420 : depth < 0.31 ? mix(16000, 420, smooth(0.04, 0.31, depth)) : mix(420, 2600, smooth(0.31, 0.7, depth));
    set(this.space.frequency, cut, 0.25);
    set(this.wind.g.gain, (0.04 + clamp((w.windKmh || 6) / 50) * 0.22 + smooth(0, 1, -scene.depth) * 0.08) * surface);
    set(this.wind.filter.frequency, 330 + (w.windKmh || 6) * 11);
    set(this.rain.g.gain, (w.kind === 'rain' || w.kind === 'storm' ? (w.intensity || 0.6) * 0.14 : 0) * surface);
    set(this.road.g.gain, speed * 0.22 * (st.inTunnel ? 2 : 1) * (1 - smooth(0.4, 0.8, depth)));
    set(this.road.filter.frequency, st.route?.catenary ? 130 : 420);
    set(this.deep.gain, smooth(0.15, 0.9, depth) * 0.1, 1.2);
    set(this.pad.gain, 0.035 + smooth(-10, 20, st.sunAlt) * 0.02, 2);
    const minor = st.sunAlt < 0;
    set(this.padOsc[3].frequency, (ROOT / 2) * 2 ** ((minor ? 15 : 19) / 12), 4);
  }

  tone(time, freq, level, length, pan, type = 'sine') {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(level, time + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, time + length);
    o.connect(g);
    let out = g;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); out = p; }
    out.connect(this.space); out.connect(this.echo);
    o.start(time); o.stop(time + length + 0.05);
  }

  burst(time, buffer, type, freq, level, attack, length) {
    const src = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.gain(0, this.space);
    src.buffer = buffer; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(level, time + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, time + length);
    src.connect(f); f.connect(g);
    src.start(time, Math.random(), Math.min(length + 0.05, 1.9));
  }

  schedule() {
    const s = this.scene;
    if (!this.running || !s) return;
    const now = this.ctx.currentTime, horizon = now + AHEAD, st = s.state, n = this.next;
    for (const k of Object.keys(n)) if (n[k] < now) n[k] = now + (k === 'thunder' ? 8 : 0.05);

    // Melodie: každý krok přečte jeden kus obzoru, v hloubce místa na druhé straně
    while (n.note < horizon) {
      const phase = (n.note / SWEEP) % 1, pos = phase < 0.5 ? phase * 4 - 1 : 3 - phase * 4;
      if (this.melody && s.depth < 0.2 && s.layers) {
        const az = s.az + pos * s.fov * 0.45;
        let top = -30, layer = 0;
        s.layers.forEach((l, i) => { const v = ringSample(l, az); if (v > top) { top = v; layer = i; } });
        const nearness = 1 - layer / s.layers.length;
        if (top !== this.lastTop) this.tone(n.note, noteFor(top) * 2, 0.025 + nearness * 0.045, 1.8, pos, nearness > 0.6 ? 'triangle' : 'sine');
        this.lastTop = top;
      } else if (this.melody && s.depth > 0.5 && s.cities) {
        const az = s.az + pos * s.fov * 0.5;
        const hit = s.cities.find(c => Math.abs(wrap(c.az - az)) < s.fov / 30);
        if (hit) this.tone(n.note, ROOT * 2 ** (SCALE[Math.round(clamp(1 - hit.chord / 12742) * 10)] / 12), 0.09, 3.5, pos);
      }
      n.note += 0.75;
    }

    // Koleje: dvě nápravy na styk, jen na železnici
    const v = st.speedKmh / 3.6;
    if (v > 1.4 && st.route?.catenary && !st.isStationary && s.depth < 0.45) {
      while (n.rail < horizon) {
        for (const off of [0, clamp(2.5 / v, 0.05, 1.2)]) this.burst(n.rail + off, this.brown, 'lowpass', 240, 0.22 * Math.min(1, v / 12), 0.008, 0.12);
        n.rail += clamp(25 / v, 0.36, 12);
      }
    } else n.rail = now + 0.3;

    const w = st.weather || {};
    if ((w.kind === 'rain' || w.kind === 'storm') && s.depth < 0.2) {
      while (n.drop < horizon) { this.burst(n.drop, this.noise, 'bandpass', 2500 + Math.random() * 2500, 0.05, 0.003, 0.04); n.drop += 0.07 + Math.random() * 0.25; }
    }
    if (w.kind === 'storm' && n.thunder < horizon) {
      this.burst(n.thunder + 1.2, this.brown, 'lowpass', 140, 0.5, 0.3, 1.8);
      this.onThunder?.((n.thunder - now) * 1000);
      n.thunder += 20 + Math.random() * 35;
    }
    // Ptáci za svítání a přes den mimo zimu a mimo déšť
    const month = st.simDate.getMonth();
    if (n.bird < horizon) {
      if (st.sunAlt > -4 && st.sunAlt < 25 && month > 1 && month < 8 && w.kind !== 'rain' && w.kind !== 'storm' && st.speedKmh < 20 && s.depth < 0.1) {
        const base = 2400 + Math.random() * 1400, pan = Math.random() * 2 - 1;
        for (let i = 0; i < 2 + Math.random() * 3; i++) this.tone(n.bird + i * 0.13, base * (1 + i * 0.07), 0.012, 0.11, pan);
      }
      n.bird += (st.sunAlt < 6 ? 2 : 7) + Math.random() * 5;
    }
  }
}
