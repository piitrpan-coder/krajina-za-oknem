// Syntezátory a efekty vytvořené přímo ve Web Audio. Fungují v živém i v offline kontextu.

const hz = midi => 440 * 2 ** ((midi - 69) / 12);

function noiseBuffer(ctx, seconds, seed) {
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate), d = buf.getChannelData(0);
  let a = seed;
  for (let i = 0; i < d.length; i++) { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; d[i] = a / 2147483648 - 1; }
  return buf;
}

function impulse(ctx, seconds) {
  const len = Math.ceil(ctx.sampleRate * seconds), buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const src = noiseBuffer(ctx, seconds, 11 + ch * 97).getChannelData(0), d = buf.getChannelData(ch);
    let low = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      low += (src[i] - low) * (0.7 - 0.6 * t);
      d[i] = low * Math.pow(1 - t, 3) * Math.min(1, i / (ctx.sampleRate * 0.02));
    }
  }
  return buf;
}

// úroveň, podíl dozvuku, podíl ozvěny
const MIX = {
  warm: [0.55, 0.5, 0.1], glass: [1.25, 0.65, 0.45], choir: [0.95, 0.8, 0.2], seq: [1.15, 0.22, 0.34],
  sub: [0.3, 0.02, 0], kick: [0.36, 0.04, 0], hat: [0.55, 0.12, 0.12], click: [0.6, 0.3, 0.35],
  drone: [0.55, 0.45, 0], strike: [0.6, 0.8, 0.4], signal: [0.65, 0.6, 0.7], grain: [0.55, 0.75, 0.3],
  lead: [0.65, 0.55, 0.4], swell: [0.6, 0.6, 0.2], air: [1, 0.3, 0]
};

export const createBand = (ctx, destination, space) => createRoom(ctx, destination, space).voices();

/**
 * Prostor (dozvuk, ozvěna, komprese) je společný a trvá. Hlasy v něm lze za běhu vyměnit:
 * staré se zeslabí, nové nastoupí a zvuk se nikde neutne.
 */
export function createRoom(ctx, destination, space) {
  const gain = (value, to) => { const g = ctx.createGain(); g.gain.value = value; g.connect(to); return g; };
  const filter = (type, freq, to, q = 0.7) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; f.connect(to); return f; };
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -20; comp.ratio.value = 3; comp.attack.value = 0.015; comp.release.value = 0.3;
  comp.connect(destination);
  const air = ctx.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 3000; air.gain.value = 3; air.connect(comp);
  const master = filter('highpass', 34, air);

  const verb = ctx.createConvolver();
  verb.buffer = impulse(ctx, space.reverb);
  verb.connect(gain(0.8, master));

  // Pásková ozvěna křížem zleva doprava; s každým návratem ztrácí výšky
  const send = ctx.createGain(), left = ctx.createDelay(3), right = ctx.createDelay(3);
  left.delayTime.value = right.delayTime.value = space.delay;
  const merge = ctx.createChannelMerger(2);
  const toRight = gain(space.feedback, right), toLeft = gain(space.feedback, left);
  send.connect(left);
  left.connect(filter('lowpass', 2600, toRight));
  right.connect(filter('lowpass', 2600, toLeft));
  left.connect(merge, 0, 0); right.connect(merge, 0, 1);
  merge.connect(gain(0.75, master)); merge.connect(gain(0.25, verb));

  const wetIn = {}, echoIn = {};
  for (const [name, [, wet, echo]] of Object.entries(MIX)) {
    if (wet) wetIn[name] = gain(wet, verb);
    if (echo) echoIn[name] = gain(echo, send);
  }
  const noise = noiseBuffer(ctx, 3, 5);

  const voices = (fadeIn = 0) => {
    const bus = {}, faders = [], running = [];
    const now = ctx.currentTime;
    for (const [name, [level]] of Object.entries(MIX)) {
      const input = ctx.createGain(), fader = ctx.createGain();
      input.gain.value = level; input.connect(fader);
      if (fadeIn) { fader.gain.setValueAtTime(0, now); fader.gain.linearRampToValueAtTime(1, now + fadeIn); }
      fader.connect(master);
      if (wetIn[name]) fader.connect(wetIn[name]);
      if (echoIn[name]) fader.connect(echoIn[name]);
      bus[name] = input; faders.push(fader);
    }

    // Společné kolísání rychlosti pásku
    const wow = ctx.createGain(); wow.gain.value = 5;
    for (const f of [0.31, 0.53]) { const o = ctx.createOscillator(); o.frequency.value = f; o.connect(wow); o.start(0); running.push(o); }
    const out = (inst, pan) => {
      if (!ctx.createStereoPanner || !pan) return bus[inst];
      const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(bus[inst]); return p;
    };
    const osc = (type, freq, t, stop, to, detune = 0, tape = false) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = detune;
      if (tape) wow.connect(o.detune);
      o.connect(to); o.start(t); o.stop(stop); return o;
    };
    const env = (t, level, attack, hold, release, to) => {
      const g = ctx.createGain(), top = t + Math.max(attack, hold);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + attack);
      g.gain.setValueAtTime(level, top); g.gain.linearRampToValueAtTime(0, top + release);
      g.connect(to); return g;
    };
    const pluck = (t, level, length, to) => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
      g.connect(to); return g;
    };
    const noiseHit = (t, type, freq, q, level, length, to) => {
      const src = ctx.createBufferSource(); src.buffer = noise;
      src.connect(filter(type, freq, pluck(t, level, length, to), q));
      src.start(t, (t * 0.37) % 2, length + 0.02);
    };
    // Dvojoperátorová FM: poměr a hloubka modulace dělají barvu od skla po kov
    const fm = (t, f, ratio, index, level, attack, length, to) => {
      const stop = t + length + 0.1, g = ctx.createGain(), depth = ctx.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
      g.connect(to);
      depth.gain.setValueAtTime(f * index, t); depth.gain.exponentialRampToValueAtTime(f * 0.05, t + length * 0.7);
      const carrier = osc('sine', f, t, stop, g, 0, true);
      osc('sine', f * ratio, t, stop, depth); depth.connect(carrier.frequency);
    };

    const play = {
      warm(e, t) {
        const f = hz(e.midi), stop = t + e.dur + 4, g = env(t, e.vel * 0.075, 3.2, e.dur - 1, 3.8, out('warm', e.pan));
        const lp = filter('lowpass', 300, g, 1.8);
        lp.frequency.setValueAtTime(260 + e.color * 400, t);
        lp.frequency.linearRampToValueAtTime(500 + e.color * 2800, t + e.dur * 0.55);
        lp.frequency.linearRampToValueAtTime(300 + e.color * 500, stop);
        osc('sawtooth', f, t, stop, lp, -8, true); osc('sawtooth', f, t, stop, lp, 9, true); osc('square', f / 2, t, stop, lp, 2);
      },
      glass(e, t) { fm(t, hz(e.midi), 3.007, 0.5 + e.color * 1.3, e.vel * 0.13, 0.03, e.dur + 1.5, out('glass', e.pan)); },
      choir(e, t) {
        const f = hz(e.midi), stop = t + e.dur + 3, g = env(t, e.vel * 0.17, 3, e.dur - 1, 3, out('choir', e.pan)), mix = ctx.createGain();
        for (const [formant, level] of [[640, 1], [1080, 0.55], [2650, 0.18]]) { const to = ctx.createGain(); to.gain.value = level; to.connect(g); mix.connect(filter('bandpass', formant, to, 7)); }
        for (const d of [-11, 0, 12]) osc('sawtooth', f, t, stop, mix, d, true);
      },
      seq(e, t) {
        const f = hz(e.midi), stop = t + e.dur + 0.25, g = pluck(t, e.vel * 0.12, e.dur + 0.18, out('seq', e.pan));
        const lp = filter('lowpass', 200, g, 9);
        lp.frequency.setValueAtTime(700 + e.color ** 1.5 * 8500, t); lp.frequency.exponentialRampToValueAtTime(320 + e.color * 900, t + e.dur + 0.15);
        osc('sawtooth', f, t, stop, lp); osc('square', f, t, stop, lp, 7);
      },
      sub(e, t) {
        const f = hz(e.midi), stop = t + e.dur + 0.2, g = env(t, e.vel * 0.2, 0.012, e.dur * 0.7, 0.14, out('sub', 0));
        osc('sine', f, t, stop, g); const soft = ctx.createGain(); soft.gain.value = 0.35; soft.connect(filter('lowpass', 420, g)); osc('square', f, t, stop, soft);
      },
      kick(e, t) {
        const o = ctx.createOscillator(); o.frequency.setValueAtTime(135, t); o.frequency.exponentialRampToValueAtTime(43, t + 0.11);
        o.connect(pluck(t, e.vel * 0.42, 0.38, out('kick', 0))); o.start(t); o.stop(t + 0.42);
      },
      hat(e, t) { noiseHit(t, 'highpass', e.midi > 95 ? 9500 : 7200, 0.9, e.vel * 0.16, e.dur + 0.02, out('hat', e.pan)); },
      click(e, t) { noiseHit(t, 'bandpass', hz(e.midi) * 4, 6, e.vel * 0.34, e.dur + 0.015, out('click', e.pan)); },
      drone(e, t) {
        const f = hz(e.midi), stop = t + e.dur + 3, g = env(t, e.vel * 0.12, Math.min(4, e.dur * 0.4), e.dur - 1, 3, out('drone', 0));
        const lp = filter('lowpass', 220 + e.color * 1100, g, 7), lfo = ctx.createOscillator(), depth = ctx.createGain();
        lfo.frequency.value = 0.09; depth.gain.value = 130 + e.color * 600; lfo.connect(depth); depth.connect(lp.frequency); lfo.start(t); lfo.stop(stop);
        for (const [mult, d] of [[1, -5], [1, 6], [2.003, 0], [3, -3]]) osc('sawtooth', f * mult, t, stop, lp, d);
        const low = ctx.createGain(); low.gain.value = 0.55; low.connect(g); osc('sine', f, t, stop, low);
      },
      strike(e, t) { fm(t, hz(e.midi), Math.SQRT2, 3.2, e.vel * 0.11, 0.006, e.dur, out('strike', e.pan)); },
      signal(e, t) {
        const f = hz(e.midi), to = out('signal', e.pan);
        [0, 0.19].concat(e.dur > 1.2 ? [0.38] : []).forEach(at => fm(t + at, f, 2, e.color, e.vel * 0.12, 0.008, 0.16 + (at ? 0 : e.dur * 0.3), to));
      },
      grain(e, t) { const f = hz(e.midi), g = env(t, e.vel * 0.09, e.dur * 0.45, e.dur * 0.5, e.dur * 0.55, out('grain', e.pan)); osc('sine', f, t, t + e.dur * 1.2, g, 0, true); },
      lead(e, t) {
        const stop = t + e.dur + 1.4, g = env(t, e.vel * 0.13, 0.35, e.dur, 1.2, out('lead', e.pan)), soft = ctx.createGain();
        soft.gain.value = 0.35; soft.connect(g);
        for (const [type, to, d] of [['sine', g, 0], ['triangle', soft, 7]]) {
          const o = osc(type, hz(e.from ?? e.midi), t, stop, to, d, true);
          o.frequency.setValueAtTime(hz(e.from ?? e.midi), t); o.frequency.exponentialRampToValueAtTime(hz(e.midi), t + 0.45);
        }
      },
      swell(e, t) {
        const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
        const g = env(t, e.vel * 0.13, e.dur * 0.92, e.dur * 0.92, 0.25, out('swell', 0)), bp = filter('bandpass', 200, g, 2.5);
        bp.frequency.setValueAtTime(180, t); bp.frequency.exponentialRampToValueAtTime(hz(e.midi) * 9, t + e.dur);
        src.connect(bp); src.start(t); src.stop(t + e.dur + 0.3);
      }
    };

    const bed = (start, length, type, freq, q, level, rate) => {
      const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true; src.playbackRate.value = rate;
      const g = ctx.createGain(); g.connect(bus.air);
      g.gain.setValueAtTime(0, start); g.gain.linearRampToValueAtTime(level, start + 6);
      g.gain.setValueAtTime(level, start + length - 10); g.gain.linearRampToValueAtTime(0, start + length);
      const f = filter(type, freq, g, q), lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.frequency.value = 0.07; depth.gain.value = freq * 0.4; lfo.connect(depth); depth.connect(f.frequency); lfo.start(start); lfo.stop(start + length);
      src.connect(f); src.start(start); src.stop(start + length);
      running.push(src, lfo);
    };

    return {
      play: (event, offset = 0) => play[event.inst](event, offset + event.t),
      /** Šumové podloží: vzduch krajiny a případně déšť. */
      weather(start, length, air = 0, rain = 0) {
        if (air) bed(start, length, 'bandpass', 420, 0.8, 0.022 * air, 0.5);
        if (rain) bed(start, length, 'highpass', 5200, 0.5, 0.012 * rain, 1);
      },
      /** Zeslabí tyto hlasy do ticha. Vrácená funkce je pak odpojí. */
      release(fade = 0.5) {
        const t = ctx.currentTime;
        for (const { gain: g } of faders) { const v = g.value; g.cancelScheduledValues(t); g.setValueAtTime(v, t); g.linearRampToValueAtTime(0, t + fade); }
        for (const source of running) source.stop(t + fade + 0.05);
        return () => faders.forEach(f => f.disconnect());
      }
    };
    };

  return { voices };
}
