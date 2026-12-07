// Spojuje telemetrii (core/), krajinu, obraz, zvuk a ovládání.
import { World } from './world.js';
import { View, DEPTHS, depthForPitch } from './view.js';
import { Sound } from './sound.js';
import { EndlessPlayer, liveData, wishLive, TRAIL } from './deska/endless.js';
import { Cinema, newLook, blendLook, WAIT, SHED_M, peakAz } from './cinema.js';
import { Dil } from './dil.js';
import { initBreak } from './prestavka/index.js';
import { initRadio } from './radio.js';
import { Narrator } from './narrator.js';
import { clamp, wrap, norm, distanceKm, ringSample, exitPoint } from './geo.js';

const KZO = window.KZO;
const $ = id => document.getElementById(id);
const SETTINGS = 'kzo2.settings';

KZO.PLACES.push(
  { id: 'snezka', name: 'Sněžka', lat: 50.736, lon: 15.7398, region: 'cz', terrain: 'mountains', elevationM: 1603 },
  { id: 'lomnicky', name: 'Lomnický štít', lat: 49.1953, lon: 20.2132, region: 'sk', terrain: 'mountains', elevationM: 2634 },
  { id: 'zermatt', name: 'Zermatt', lat: 46.0207, lon: 7.7491, region: 'ch', terrain: 'mountains', elevationM: 1608 }
);

const defaults = { where: 'gps', placeId: 'olomouc', routeId: 'olomouc-praha', side: -1, scale: 1, volume: 70, melody: true, weather: 'auto', custom: null, sound: true, audio: 'deska', rhythm: 2, cinema: true, dil: false, saver: 'auto' };
let settings = { ...defaults };
try { Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS) || '{}')); } catch {}
settings.where = 'gps'; // aplikace vždy začíná podle skutečné polohy; jízdu nanečisto i místa volí nastavení
const save = () => { try { localStorage.setItem(SETTINGS, JSON.stringify(settings)); } catch {} };

function addCustomPlace(c) {
  const i = KZO.PLACES.findIndex(p => p.id === 'custom');
  if (i >= 0) KZO.PLACES.splice(i, 1);
  KZO.PLACES.push({ id: 'custom', name: `${c.lat.toFixed(3)}, ${c.lon.toFixed(3)}`, lat: c.lat, lon: c.lon, region: 'cz', terrain: 'valley', elevationM: 0 });
}
if (settings.custom) addCustomPlace(settings.custom);

const telemetry = new KZO.Telemetry(settings.routeId, 'sim', settings.placeId);
const world = new World();
const view = new View($('stage'));
const sound = new Sound();
const deska = new EndlessPlayer(conditions);
deska.rhythm = settings.rhythm;
deska.volume = settings.volume / 100;

const dil = new Dil();
let subsTimer = 0;
const narrator = new Narrator({
  onStart: text => {
    const el = $('subs');
    el.textContent = text; el.classList.add('show');
    clearTimeout(subsTimer);
    deska.duck(true);
  },
  onEnd: () => {
    deska.duck(false);
    clearTimeout(subsTimer);
    subsTimer = setTimeout(() => $('subs').classList.remove('show'), 1500);
  }
});

const cinema = new Cinema({ still: matchMedia('(prefers-reduced-motion: reduce)').matches });
const look = newLook();
let breakOpen = false, demo = false, latest = null, lastControl = performance.now(), directing = false, zoom = 1, ownBeat = 0;
let depth = 0, depthTarget = 0, az = null, userAz = 0, placeAz = 180;
let playing = true, hourOverride = null, compass = null, flash = 0, notice = '', noticeUntil = 0;

function say(msg, ms = 6000) { notice = msg; noticeUntil = performance.now() + ms; }

// --- Zvuk: Deska, nebo jen krajina ------------------------------------------
const baseAz = st => (compass?.seen ? compass.heading : st.isStationary ? placeAz : st.heading + settings.side * 90);

/** Co se zrovna děje za oknem; z toho Deska skládá. */
function conditions() {
  const st = latest.state;
  // Režijní kamera hudbu nemění: dokud točí ona, skládá se z pohledu z okna
  const dir = directing ? baseAz(st) : latest.az;
  const layers = world.layers();
  const here = layers && distanceKm(world.sky.lat, world.sky.lon, st.lat, st.lon) < 8 ? layers : null;
  const onShed = !st.isStationary && st.routeId === 'olomouc-praha' && st.distM > SHED_M &&
    (st.mode === 'sim' || st.route.project(st.lat, st.lon).offM < 3000);
  const { data, rough } = liveData({ layers: here, az: dir, lat: st.lat, lon: st.lon, speedKmh: st.speedKmh });
  return {
    data, rough, blank: !here, weather: st.weather.kind, sunAlt: st.sunAlt, speedKmh: st.speedKmh,
    stationary: st.isStationary, tunnel: st.inTunnel, shift: onShed ? 5 : 0, depth: directing ? 0 : depth
  };
}

function refresh(dt = 0.016) {
  const state = telemetry.update(dt), want = baseAz(state) + (compass?.seen ? 0 : userAz);
  latest = { state, az: az ?? want };
}

const radio = initRadio({
  onPlay: () => { deska.stop(); sound.ctx?.suspend().catch(() => {}); },
  onStop: byUser => { if (byUser && settings.sound) startAudio().then(syncUi); },
  onChange: () => syncUi()
});
const audible = () => deska.playing || sound.running || radio.playing;

// Musí proběhnout přímo v obsluze dotyku, jinak telefon zvuk nepustí
function startAudio() {
  radio.stop(false);
  if (settings.audio === 'ticho') return stopAudio();
  if (settings.audio === 'deska') {
    sound.ctx?.suspend().catch(() => {});
    if (deska.playing) return deska.ctx.resume().catch(() => {});
    refresh();
    deska.start();
    return Promise.resolve();
  }
  deska.stop();
  sound.start();
  sound.setVolume(settings.volume / 100);
  return sound.ctx?.resume().catch(() => {}) ?? Promise.resolve();
}

function stopAudio() {
  radio.stop(false);
  deska.stop();
  return sound.ctx?.suspend().catch(() => {}) ?? Promise.resolve();
}

function setVolume() {
  sound.setVolume(settings.volume / 100);
  deska.setVolume(settings.volume / 100);
}

// Ovládání ze zamčené obrazovky, pokud ho telefon pro tento zvuk nabídne
let mediaKey = '';
function updateMedia() {
  const media = navigator.mediaSession;
  if (!media || typeof MediaMetadata === 'undefined') return;
  const title = radio.playing ? radio.station.name : deska.playing ? `Deska: ${deska.styleName}` : sound.running ? 'Zvuk krajiny' : '';
  const place = $('title').textContent.split(' · ')[0];
  const key = `${title}|${place}`;
  if (key === mediaKey) return;
  mediaKey = key;
  if (title) media.metadata = new MediaMetadata({ title, artist: place, album: 'Krajina za oknem', artwork: [{ src: './icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
  media.playbackState = title ? 'playing' : 'paused';
}
for (const [action, run] of [['play', () => startAudio()], ['pause', () => stopAudio()], ['nexttrack', () => deska.playing && deska.start()]]) {
  try { navigator.mediaSession?.setActionHandler(action, async () => { await run(); syncUi(); }); } catch {}
}

// Se zhasnutým displejem se obraz nekreslí, ale cesta a hudba musí běžet dál
let hiddenSince = 0;
setInterval(() => {
  if (!document.hidden || !deska.playing) return (hiddenSince = 0);
  const now = performance.now();
  let left = hiddenSince ? Math.min(120, (now - hiddenSince) / 1000) : 0;
  hiddenSince = now;
  while (left > 0.001) { refresh(Math.min(0.1, left)); left -= 0.1; }
  world.follow(latest.state.lat, latest.state.lon, !latest.state.isStationary, now);
}, 1000);

// --- Nastavení -------------------------------------------------------------
function fill(select, items) {
  select.replaceChildren(...items.map(i => new Option(i.name, i.id)));
}
function fillPlaces() { fill($('sel-place'), KZO.PLACES); $('sel-place').value = settings.placeId; }
fill($('sel-route'), KZO.ROUTES);
fillPlaces();

function mark(segment, key, value) {
  document.querySelectorAll(`#${segment} button`).forEach(b => {
    const on = b.dataset[key] === String(value);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
  });
}

function syncUi() {
  mark('seg-where', 'where', settings.where);
  mark('seg-side', 'side', settings.side);
  mark('seg-scale', 'scale', settings.scale);
  document.querySelectorAll('[data-show]').forEach(e => (e.hidden = !e.dataset.show.split(' ').includes(settings.where)));
  $('btn-play').hidden = settings.where !== 'sim';
  $('btn-play').textContent = playing ? '❚❚ Stát' : '▶ Jet';
  $('sel-route').value = settings.routeId;
  $('sel-place').value = settings.placeId;
  $('sel-weather').value = settings.weather;
  $('rng-volume').value = settings.volume;
  $('chk-melody').checked = settings.melody;
  mark('seg-audio', 'audio', settings.audio);
  mark('seg-rhythm', 'rhythm', settings.rhythm);
  document.querySelectorAll('[data-sound]').forEach(e => (e.hidden = e.dataset.sound !== settings.audio));
  $('chk-cinema').checked = settings.cinema;
  mark('seg-saver', 'saver', settings.saver);
  $('chk-dil').checked = settings.dil;
  $('dil-tools').hidden = !settings.dil;
  $('lbl-voice').textContent = narrator.hasVoice ? `Hlas: ${narrator.voiceName}` : 'Český hlas v tomto zařízení není, ukážou se jen titulky.';
  $('btn-sound').classList.toggle('on', audible());
  $('btn-sound').textContent = audible() ? 'Zvuk zapnutý' : 'Zvuk vypnutý';
  $('btn-compass').classList.toggle('on', !!compass);
}

async function watchPermission() {
  try {
    const status = await navigator.permissions.query({ name: 'geolocation' });
    if (status.state === 'denied') say('Poloha je zakázaná. Povolte ji v nastavení prohlížeče, nebo vyberte místo ručně.', 12000);
  } catch {}
}

function apply() {
  if (telemetry.route.id !== settings.routeId) telemetry.setRoute(settings.routeId);
  telemetry.setTimeScale(settings.scale);
  telemetry.setWeatherOverride(settings.weather === 'auto' ? null : settings.weather);
  telemetry.setTimeOverride(hourOverride);
  if (settings.where === 'place') {
    telemetry.placeTracker.placeId = settings.placeId;
    if (telemetry.mode === 'place') telemetry.setPlace(settings.placeId);
    else telemetry.setMode('place');
  } else telemetry.setMode(settings.where);
  if (settings.where === 'gps' || (settings.where === 'place' && settings.placeId === 'gps')) watchPermission();
  setVolume();
  sound.melody = settings.melody;
  userAz = 0;
  az = null;
  save();
  syncUi();
}

function change(patch) { Object.assign(settings, patch); apply(); }

document.querySelectorAll('#seg-where button').forEach(b => (b.onclick = () => change({ where: b.dataset.where })));
document.querySelectorAll('#seg-side button').forEach(b => (b.onclick = () => { settings.side = Number(b.dataset.side); userAz = 0; save(); syncUi(); }));
document.querySelectorAll('#seg-scale button').forEach(b => (b.onclick = () => { settings.scale = Number(b.dataset.scale); telemetry.setTimeScale(settings.scale); save(); syncUi(); }));
$('sel-route').onchange = e => change({ routeId: e.target.value });
$('sel-place').onchange = e => { placeAz = e.target.value === 'vik' ? 330 : 180; change({ placeId: e.target.value }); };
$('sel-weather').onchange = e => { settings.weather = e.target.value; telemetry.setWeatherOverride(settings.weather === 'auto' ? null : settings.weather); save(); };
$('rng-volume').oninput = e => { settings.volume = Number(e.target.value); setVolume(); save(); };
document.querySelectorAll('#seg-audio button').forEach(b => (b.onclick = async () => { settings.audio = b.dataset.audio; settings.sound = true; save(); await startAudio(); syncUi(); }));
document.querySelectorAll('#seg-rhythm button').forEach(b => (b.onclick = () => { settings.rhythm = Number(b.dataset.rhythm); save(); deska.setRhythm(settings.rhythm); syncUi(); }));
$('btn-new').onclick = () => { refresh(); deska.start(); syncUi(); };
document.querySelectorAll('#seg-saver button').forEach(b => (b.onclick = () => { settings.saver = b.dataset.saver; save(); syncUi(); }));
$('btn-demo').onclick = () => {
  settings.cinema = true; save();
  demo = true; lastControl = -Infinity;
  toggleSheet(false); showCaption('Ukázka režie: dotykem ji ukončíte'); syncUi();
};
$('chk-cinema').onchange = e => { settings.cinema = e.target.checked; save(); };
$('chk-dil').onchange = e => {
  settings.dil = e.target.checked;
  if (settings.dil) narrator.prime(); else { narrator.stop(); $('subs').classList.remove('show'); }
  dil.reset();
  save(); syncUi();
};
$('btn-voice').onclick = () => { narrator.stop(); narrator.say('Tohle je hlas telefonu. Takhle bude vyprávět první díl.'); };
$('btn-dil-reset').onclick = () => { narrator.stop(); dil.reset(); };
$('chk-melody').onchange = e => { settings.melody = sound.melody = e.target.checked; save(); };
$('rng-hour').oninput = e => { hourOverride = Number(e.target.value); telemetry.setTimeOverride(hourOverride); };
$('btn-now').onclick = () => { hourOverride = null; telemetry.setTimeOverride(null); };
$('rng-pos').oninput = e => {
  const physics = telemetry.physics, m = (e.target.value / 1000) * telemetry.route.lengthM;
  physics.distM = physics.passedM = m;
  physics.speedMs = 25; physics.dwellTimer = 0; physics.finished = false;
  physics.stoppedAtIdx = telemetry.route.points.reduce((last, p, i) => (p.distM <= m ? i : last), 0);
  telemetry.route.points.forEach((p, i) => (physics.triggeredWp[i] = p.distM <= m));
};
$('btn-coords').onclick = () => {
  const m = $('inp-coords').value.trim().match(/^(-?\d+(?:\.\d+)?)[\s,;]+(-?\d+(?:\.\d+)?)$/);
  const lat = m && Number(m[1]), lon = m && Number(m[2]);
  if (!m || Math.abs(lat) > 84 || Math.abs(lon) > 180) return say('Zadejte šířku a délku, například 49.5938, 17.2509');
  settings.custom = { lat, lon };
  addCustomPlace(settings.custom);
  settings.placeId = 'custom';
  fillPlaces();
  change({ where: 'place' });
};
$('btn-offline').onclick = async () => {
  const btn = $('btn-offline');
  btn.disabled = true;
  try {
    await world.prefetchRoute(telemetry.route, (i, n) => (btn.textContent = `Stahuji ${i} / ${n}`));
    btn.textContent = 'Trasa je uložená v zařízení';
  } catch (err) {
    btn.textContent = 'Stažení se nezdařilo, zkusit znovu';
  }
  btn.disabled = false;
};

// --- Kompas: zařízení jako průzor -------------------------------------------
function onOrientation(e) {
  let heading = typeof e.webkitCompassHeading === 'number' ? e.webkitCompassHeading : e.absolute && e.alpha !== null ? 360 - e.alpha : null;
  if (heading === null || e.beta === null) return;
  heading = norm(heading + (screen.orientation?.angle || 0));
  compass.heading = heading;
  compass.seen = true;
  const landscape = Math.abs(screen.orientation?.angle || 0) === 90;
  const tilt = landscape ? Math.abs(e.gamma) : e.beta;
  depthTarget = depthForPitch(clamp(tilt - 90, -90, 0));
}
$('btn-compass').onclick = async () => {
  const events = ['deviceorientationabsolute', 'deviceorientation'];
  if (compass) { events.forEach(n => removeEventListener(n, onOrientation)); compass = null; userAz = 0; return syncUi(); }
  try {
    if (typeof DeviceOrientationEvent?.requestPermission === 'function' && (await DeviceOrientationEvent.requestPermission()) !== 'granted') return say('Přístup ke kompasu byl zamítnut.');
  } catch { return say('Kompas není dostupný.'); }
  compass = { heading: 0, seen: false };
  events.forEach(n => addEventListener(n, onOrientation));
  setTimeout(() => { if (compass && !compass.seen) say('Toto zařízení neposílá údaje z kompasu.'); }, 2500);
  syncUi();
};

// --- Ovládání ---------------------------------------------------------------
function setDepth(v) { depthTarget = clamp(v, -1, 1); }
for (const [name, value] of DEPTHS) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = name; b.dataset.depth = value;
  b.onclick = () => setDepth(value);
  $('depths').append(b);
}

let idleTimer = 0;
// Jakýkoli zásah vrací obraz do ruky: zůstane tam, kde právě je
function takeOver() {
  lastControl = performance.now();
  demo = false;
  if (!directing) return;
  directing = false;
  userAz = wrap(az - baseAz(latest.state));
  depthTarget = depth;
  cinema.reset();
}
['pointerdown', 'keydown', 'wheel'].forEach(n => addEventListener(n, takeOver, { capture: true, passive: true }));

function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if ($('sheet').hidden) { document.body.classList.add('idle'); document.activeElement?.blur(); }
  }, 7000);
}
['pointerdown', 'pointermove', 'keydown', 'wheel'].forEach(n => addEventListener(n, wake, { passive: true }));

const stage = $('stage');
let drag = null;
stage.onpointerdown = e => { drag = { x: e.clientX, y: e.clientY }; stage.setPointerCapture(e.pointerId); if (!$('sheet').hidden) toggleSheet(false); };
stage.onpointerup = stage.onpointercancel = () => (drag = null);
stage.onpointermove = e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  lastControl = performance.now();
  const turn = -dx * (view.fov / view.W);
  userAz = wrap(userAz + turn);
  if (az !== null) az += turn;
  if (!compass) setDepth(depthTarget - dy / (view.H * 0.8));
  drag = { x: e.clientX, y: e.clientY };
};
stage.addEventListener('wheel', e => setDepth(depthTarget + e.deltaY * 0.0008), { passive: true });

function toggleSheet(open = $('sheet').hidden) {
  $('sheet').hidden = !open;
  $('btn-menu').setAttribute('aria-expanded', open);
  wake();
}
$('btn-menu').onclick = () => toggleSheet();
$('btn-close').onclick = () => toggleSheet(false);
$('btn-play').onclick = () => { playing = !playing; syncUi(); };
$('btn-sound').onclick = async () => {
  settings.sound = !audible();
  if (settings.sound) {
    if (settings.audio === 'ticho') settings.audio = 'deska';
    await startAudio();
  } else await stopAudio();
  save();
  syncUi();
};
$('btn-card').onclick = () => {
  const out = document.createElement('canvas');
  out.width = $('stage').width; out.height = $('stage').height;
  const g = out.getContext('2d');
  g.drawImage($('stage'), 0, 0);
  const r = out.width / view.W;
  g.font = `${18 * r}px "Avenir Next", Roboto, sans-serif`; g.fillStyle = '#eee8da'; g.shadowColor = '#000'; g.shadowBlur = 8;
  g.fillText(`${$('title').textContent} · ${new Date().toLocaleDateString('cs')}`, 20 * r, out.height - 22 * r);
  out.toBlob(blob => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'krajina-za-oknem.png'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
};

addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'Escape') return toggleSheet(false);
  if (e.target.closest?.('input, select, button, a, #sheet')) return;
  if (e.key === 'ArrowDown') setDepth(depthTarget + 0.08);
  else if (e.key === 'ArrowUp') setDepth(depthTarget - 0.08);
  else if (e.key === 'ArrowLeft') userAz = wrap(userAz - 8);
  else if (e.key === 'ArrowRight') userAz = wrap(userAz + 8);
  else if (e.key === ' ') { e.preventDefault(); playing = !playing; syncUi(); }
  else if (e.key === 'f') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
});

// --- Spuštění ---------------------------------------------------------------
function begin() {
  apply();
  wake();
}

let wakeLock = null;
async function requestWake() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch {}
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') requestWake(); });

// Prohlížeč pustí zvuk až po dotyku, proto se spustí s prvním z nich
const GESTURES = ['pointerup', 'touchend', 'keydown'];
let unlocked = false;
function unlock(e) {
  if (unlocked) return;
  unlocked = true;
  GESTURES.forEach(n => removeEventListener(n, unlock, true));
  requestWake();
  narrator.prime();
  // Ovládání zvuku si poradí samo, jinak by ho první dotyk hned zase vypnul
  if (!settings.sound || e.target.closest?.('#btn-sound, #seg-audio, #btn-radio, #radio')) return;
  startAudio().then(syncUi);
  syncUi();
}
GESTURES.forEach(n => addEventListener(n, unlock, true));

let captionTimer = 0;
function showCaption(text) {
  const el = $('caption');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(captionTimer);
  captionTimer = setTimeout(() => el.classList.remove('show'), 8000);
}
KZO.bus.addEventListener('waypoint', ({ detail }) => {
  if (settings.where === 'gps' && !telemetry.gps.hasFix) return;
  if (settings.where === 'place' && settings.placeId === 'gps' && !telemetry.placeTracker.gpsLocked) return;
  showCaption(detail.name);
});

/** Záběr od režie, pokud je zapnutá a obrazu se nikdo nedotýká. */
function direct(state, dt, now) {
  // Kdo stojí tam, kde opravdu je, má mít obraz v klidu
  const resting = state.mode === 'gps' && state.isStationary;
  const free = settings.cinema && !compass && (!resting || demo) && $('sheet').hidden && now - lastControl > WAIT * 1000;
  if (!free) { if (directing) takeOver(); return null; }
  const base = baseAz(state), layers = world.layers();
  const onRoute = !state.isStationary && (state.mode === 'sim' || state.route.project(state.lat, state.lon).offM < 3000);
  ownBeat += dt;
  const style = deska.style || wishLive({
    weather: state.weather.kind, sunAlt: state.sunAlt, speedKmh: state.speedKmh, stationary: state.isStationary
  }, settings.rhythm);
  const shot = cinema.update(dt, {
    beat: deska.playing ? deska.position : ownBeat, style, base, layers, onRoute,
    heading: state.heading, side: settings.side, stationary: state.isStationary, speedKmh: state.speedKmh,
    distM: state.distM, routeId: state.routeId, tunnels: state.route?.tunnels,
    sunAlt: state.sunAlt, sunAz: state.sunAz, cloud: state.weather.cloud ?? 20,
    points: state.route?.points, weather: state.weather.kind, morning: KZO.Sun.localSolarHour(state.lon, state.simDate) < 12
  });
  if (!directing) { directing = true; shot.cut = true; }
  return shot;
}

sound.onThunder = delay => setTimeout(() => (flash = 1), Math.max(0, delay));
addEventListener('resize', () => view.resize());

// --- Smyčka -----------------------------------------------------------------
const sunAltAt = (lat, lon, date) => KZO.Sun.position(lat, lon, date).altitude;
let last = performance.now(), slow = 1, dayKey = '', dayCurve = [];

// Úsporný obraz: ručně, nebo sám při pomalém kreslení či slabé baterii
const saver = { slow: false, battery: false, frame: 1000 / 60, trouble: 0 };
const saverOn = () => settings.saver === 'on' || (settings.saver === 'auto' && (saver.slow || saver.battery));
function watchLoad(raw) {
  // Probuzení z uspání a první snímky se nepočítají
  if (raw > 250) return (saver.trouble = 0);
  saver.frame += (raw - saver.frame) * 0.05;
  saver.trouble = saver.frame > 30 ? saver.trouble + raw / 1000 : 0;
  if (!saver.slow && saver.trouble > 8) {
    saver.slow = true;
    if (settings.saver === 'auto') say('Obraz se kreslí pomalu, zapnul jsem úsporný obraz.', 8000);
  }
}
navigator.getBattery?.().then(b => {
  const check = () => {
    const low = !b.charging && b.level < 0.2;
    if (low && !saver.battery && settings.saver === 'auto') say('Slabá baterie, zapnul jsem úsporný obraz.', 8000);
    saver.battery = low;
  };
  ['levelchange', 'chargingchange'].forEach(n => b.addEventListener(n, check)); check();
}).catch(() => {});

function frame(now) {
  requestAnimationFrame(frame);
  watchLoad(now - last);
  const dt = clamp((now - last) / 1000, 0, 0.1);
  last = now;
  const moving = settings.where === 'sim' ? playing : true;
  telemetry.physics.paused = !playing;
  const state = telemetry.update(dt);

  const waitingGps = state.mode === 'gps' ? !telemetry.gps.hasFix : state.isStationary && settings.placeId === 'gps' && !telemetry.placeTracker.gpsLocked;
  world.follow(state.lat, state.lon, !state.isStationary && moving, now);

  const shot = direct(state, dt, now);
  const want = shot ? shot.az : baseAz(state) + (compass?.seen ? 0 : userAz);
  az = az === null ? want : az + wrap(want - az) * (1 - Math.exp(-dt * (compass ? 6 : 1.6)));
  if (shot) {
    depthTarget = shot.depth;
    if (shot.cut) { view.dissolve(3.5); az = shot.az; depth = shot.depth; zoom = shot.zoom; }
    if (shot.caption) showCaption(shot.caption);
  }
  // Režie sestupuje mezi patry pomalu, ruka hned
  depth += (depthTarget - depth) * (1 - Math.exp(-dt * (shot ? 0.7 : 4)));
  zoom += ((shot ? shot.zoom : 1) - zoom) * (1 - Math.exp(-dt * (shot ? 1.5 : 3)));
  blendLook(look, settings.cinema ? deska.style : null, dt);
  flash = Math.max(0, flash - dt * 2.5);

  const key = `${state.lat.toFixed(1)}/${state.lon.toFixed(1)}/${state.simDate.toDateString()}`;
  if (key !== dayKey) { dayKey = key; dayCurve = KZO.Sun.dayCurve(state.lat, state.lon, state.simDate, 15); }

  latest = { state, az };

  let routeProfile = null;
  if (!state.isStationary) {
    const onRoute = state.mode === 'sim' || state.route.project(state.lat, state.lon).offM < 3000;
    if (onRoute) routeProfile = world.routeProfile(state.route);
  }

  const glints = deska.sounding(saverOn() ? 2.5 : TRAIL);
  const pulse = glints.reduce((p, n) => (n.inst === 'kick' ? Math.max(p, Math.exp(-n.age * 7)) : p), 0);
  const scene = {
    look, pulse, zoom, state, depth, az, side: settings.side, flash, dayCurve, sunAltAt, routeProfile,
    layers: world.layers(), sky: world.sky, land: world.land, worldError: world.error,
    arc: deska.arc, saver: saverOn(),
    scan: sound.scan(), fov: view.fov, cities: depth > 0.4 ? view.far?.cities : null, glints
  };
  if (!breakOpen) view.render(scene, dt); // při přestávce se krajina nekreslí, šetří se baterie

  slow += dt;
  if (slow < 0.2) return;
  slow = 0;
  sound.update(scene);
  narrate(state, scene.layers, now);
  describe(scene, waitingGps, now);
  updateMedia();
}

// --- Přestávka ---------------------------------------------------------------
const prestavka = initBreak({ deska, say, onToggle: open => { breakOpen = open; if (!open) view.resize(); } });

// --- Pilotní díl --------------------------------------------------------------
/** Popis okamžiku pro vypravěče; jen to, co aplikace ví. */
function episodeInput(st, layers) {
  const route = st.route, base = baseAz(st);
  const onRoute = !st.isStationary && (st.mode === 'sim' || route.project(st.lat, st.lon).offM < 3000);
  let ridge = null;
  if (layers && distanceKm(world.sky.lat, world.sky.lon, st.lat, st.lon) < 8) {
    const peak = peakAz(layers, base);
    ridge = { az: peak, alt: Math.max(...layers.map(l => ringSample(l, peak))) };
  }
  let antipode = null;
  if (world.land) {
    const lat = -st.lat, lon = wrap(st.lon + 180);
    antipode = {
      lat, lon, chord: 12742,
      onLand: world.land.dots.some(([la, lo]) => Math.abs(la - lat) < 0.9 && Math.abs(wrap(lo - lon)) * Math.cos(lat * Math.PI / 180) < 0.9),
      sun: sunAltAt(lat, lon, st.simDate)
    };
  }
  return {
    routeId: st.routeId, routeName: route.name.replace(/^[^:]*:\s*/, '').replace('→', '–'), points: route.points, tunnels: route.tunnels,
    lengthM: route.lengthM, distM: st.distM, onRoute, stationary: st.isStationary, speedKmh: st.speedKmh, inTunnel: st.inTunnel,
    sunAlt: st.sunAlt, sunAz: st.sunAz, weather: st.weather, ridge, antipode
  };
}

let lastDil = performance.now();
function narrate(state, layers, now) {
  const dt = Math.min(2, (now - lastDil) / 1000);
  lastDil = now;
  if (!settings.dil || !settings.sound || settings.audio === 'ticho') return;
  const line = dil.pick(dt, episodeInput(state, layers), narrator.busy);
  if (line && narrator.say(line.text, { volume: Math.min(1, settings.volume / 70) })) dil.confirm(line);
}

function describe(scene, waitingGps, now) {
  const st = scene.state, w = st.weather;
  let title;
  if (st.isStationary) title = st.place.name;
  else {
    const next = st.route.points.find(p => p.distM > st.distM + 50) || st.route.points.at(-1);
    title = st.mode === 'gps' && !scene.routeProfile ? 'Na cestě' : `Směr ${next.name} · ${((next.distM - st.distM) / 1000).toFixed(1)} km`;
  }
  $('title').textContent = title;
  const kind = { clear: 'jasno', cloudy: 'oblačno', fog: 'mlha', rain: 'déšť', snow: 'sněžení', storm: 'bouřka' }[w.kind];
  const weatherNote = w.source === 'default' ? 'počasí neznámé' : `${kind} ${Math.round(w.tempC)} °C${w.source === 'cache' ? ' (uložené)' : ''}`;
  const bits = [st.phase.short, weatherNote];
  if (!st.isStationary) bits.unshift(`${Math.round(st.speedKmh)} km/h${settings.where === 'sim' && settings.scale > 1 ? ` · čas ${settings.scale}×` : ''}`);
  if (st.inTunnel) bits.push(st.tunnelName);
  if (deska.playing) bits.push(`Deska: ${deska.styleName}`);
  $('meta').textContent = bits.join(' · ');

  const t = view.centreTarget(scene);
  $('target').textContent = t
    ? `Skrz Zemi ${Math.round(t.chord).toLocaleString('cs')} km: ${t.onLand ? 'pevnina' : 'oceán'} ${Math.abs(t.lat).toFixed(0)}° ${t.lat < 0 ? 'j. š.' : 's. š.'} ${Math.abs(t.lon).toFixed(0)}° ${t.lon < 0 ? 'z. d.' : 'v. d.'}, ${t.sun > 0 ? 'je tam den' : t.sun > -12 ? 'je tam soumrak' : 'je tam noc'}`
    : '';

  let msg = now < noticeUntil ? notice : '';
  if (!msg && waitingGps) msg = 'Čekám na polohu. Zatím ukazuji poslední známé místo.';
  if (!msg && world.error) msg = world.error + '. Zkusím to znovu.';
  $('notice').textContent = msg;
  $('unlock').textContent = !unlocked && settings.sound && settings.audio !== 'ticho' ? 'Zvuk spustíte dotykem' : '';

  const solar = hourOverride ?? KZO.Sun.localSolarHour(st.lon, st.simDate);
  const minutes = Math.round(solar * 60) % 1440;
  $('lbl-hour').textContent = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')} (čas zařízení)`;
  if (document.activeElement !== $('rng-hour')) $('rng-hour').value = solar;
  if (document.activeElement !== $('rng-pos') && !st.isStationary) $('rng-pos').value = (st.distM / st.route.lengthM) * 1000;
  document.querySelectorAll('#depths button').forEach(b => b.classList.toggle('on', Math.abs(depthTarget - Number(b.dataset.depth)) < 0.1));
}

// Parametry v adrese otevřou konkrétní pohled, např. ?where=place&place=snezka&depth=0.66&hour=19
const query = new URLSearchParams(location.search);
if (query.has('where')) {
  settings.where = query.get('where');
  if (query.has('place')) settings.placeId = query.get('place');
  if (query.has('route')) settings.routeId = query.get('route');
  if (query.has('weather')) settings.weather = query.get('weather');
  if (query.has('hour')) hourOverride = Number(query.get('hour'));
  if (query.has('az')) placeAz = Number(query.get('az'));
  // Zadaná hloubka se drží, dokud se obrazu někdo nedotkne; do nastavení se to neukládá
  if (query.has('depth')) { depth = depthTarget = clamp(Number(query.get('depth')), -1, 1); lastControl = Infinity; }
}
begin();
if (query.has('pos')) { $('rng-pos').value = Number(query.get('pos')) * 1000; $('rng-pos').oninput({ target: $('rng-pos') }); }
playing = query.get('paused') !== '1';
syncUi();
requestAnimationFrame(frame);

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
  // Pro hledání chyb: která verze se skutečně načetla
  caches.keys().then(keys => ($('version').textContent = `Verze ${keys.find(k => k.startsWith('kzo-shell-'))?.replace('kzo-shell-', '') ?? '?'}`)).catch(() => {});
}
// Pro ladění a automatické zkoušky
window.__kzo = { prestavka, saver, saverOn, dil, narrator, settings, telemetry, world, view, sound, deska, cinema, look, conditions, setDepth, change, get depth() { return depth; } };
