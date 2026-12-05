// Vykreslí celou skladbu najednou do zvukového bufferu a zabalí ji jako WAV.
import { compose } from './composer.js';
import { composeJourney } from './journey.js';
import { createBand } from './instruments.js';

export const TAIL = 8;

async function bounce(piece, beds, rate) {
  const length = piece.duration + TAIL;
  const ctx = new OfflineAudioContext(2, Math.ceil(length * rate), rate);
  const band = createBand(ctx, ctx.destination, piece.space);
  for (const bed of beds) band.weather(bed.start, bed.length, bed.air, bed.rain);
  for (const e of piece.events) band.play(e, 0.15);
  const buffer = await ctx.startRendering();

  // Vyrovnání na −1 dB, jemný nástup a doznění
  const channels = [buffer.getChannelData(0), buffer.getChannelData(1)];
  let peak = 0;
  for (const d of channels) for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  const k = 0.89 / (peak || 1), head = rate * 0.5, tail = rate * 6;
  for (const d of channels) for (let i = 0; i < d.length; i++) d[i] *= k * Math.min(1, i / head, (d.length - i) / tail);
  return { piece, buffer, peak };
}

export function render(data, style, seed, rate = 44100) {
  const piece = compose(data, style, seed);
  return bounce(piece, [{ start: 0, length: piece.duration + TAIL, air: piece.air, rain: piece.rain }], rate);
}

export function renderJourney(data, options, rate = 44100) {
  const piece = composeJourney(data, options);
  return bounce(piece, piece.beds, rate);
}

export function wav(buffer) {
  const n = buffer.length, view = new DataView(new ArrayBuffer(44 + n * 4));
  const text = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + n * 4, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true);
  view.setUint32(24, buffer.sampleRate, true); view.setUint32(28, buffer.sampleRate * 4, true);
  view.setUint16(32, 4, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, n * 4, true);
  const l = buffer.getChannelData(0), r = buffer.getChannelData(1);
  for (let i = 0; i < n; i++) {
    view.setInt16(44 + i * 4, Math.max(-1, Math.min(1, l[i])) * 32767, true);
    view.setInt16(46 + i * 4, Math.max(-1, Math.min(1, r[i])) * 32767, true);
  }
  return new Blob([view.buffer], { type: 'audio/wav' });
}
