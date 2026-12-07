// Internetové rádio: obyčejný <audio>, takže hraje i při zamčené obrazovce. S Deskou se střídá, nemíchá.
// Stálá nabídka je v kódu, další stanice jdou najít ve veřejném adresáři Radio Browser; oblíbené a poslední stanice si pamatuje telefon.
const API = ['https://de1.api.radio-browser.info', 'https://de2.api.radio-browser.info', 'https://at1.api.radio-browser.info'];
const KEY = 'kzo2.radio';

/** Stálá nabídka: hudba bez (nebo téměř bez) moderátorů a dvě stanice na přání. */
export const BUILTIN = [
  { group: 'Jazz', name: 'FIP Jazz', url: 'https://icecast.radiofrance.fr/fipjazz-hifi.aac' },
  { group: 'Jazz', name: 'Radio Swiss Jazz', url: 'https://stream.srg-ssr.ch/srgssr/rsj/mp3/128' },
  { group: 'Jazz', name: '101 Smooth Jazz', url: 'https://jking.cdnstream1.com/b22139_128mp3' },
  { group: 'Ambient a chillout', name: 'Ambient Sleeping Pill', url: 'https://radio.stereoscenic.com/asp-h' },
  { group: 'Ambient a chillout', name: 'Ambient Modern', url: 'https://radio.stereoscenic.com/mod-h' },
  { group: 'Ambient a chillout', name: '0N Chillout', url: 'https://0n-chillout.radionetz.de/0n-chillout.aac' },
  { group: 'Elektronika', name: 'FIP Electro', url: 'https://icecast.radiofrance.fr/fipelectro-hifi.aac' },
  { group: 'Elektronika', name: 'Nightride FM', url: 'https://stream.nightride.fm/nightride.mp3' },
  { group: 'Elektronika', name: 'Chillsynth FM', url: 'https://stream.nightride.fm/chillsynth.mp3' },
  { group: 'Elektronika', name: 'Radio Meuh', url: 'https://radiomeuh.ice.infomaniak.ch/radiomeuh-128.mp3' },
  { group: 'Stanice', name: 'FM4 (Rakousko)', url: 'https://orf-live.ors-shoutcast.at/fm4-q2a' },
  { group: 'Stanice', name: 'Sveriges Radio P3', url: 'https://live1.sr.se/p3-aac-320' }
];

/** Z odpovědi adresáře vybere stanice, které telefon na https přehraje. */
export function parseStations(list) {
  const seen = new Set(), out = [];
  for (const s of Array.isArray(list) ? list : []) {
    const url = s.url_resolved || s.url || '', name = (s.name || '').trim();
    if (!name || !/^https:\/\//i.test(url) || /\.m3u8?(\?|$)|\.flac(\?|$)/i.test(url)) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name, url, bitrate: s.bitrate || 0 });
  }
  return out;
}

const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const write = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };

/** Hledání v celosvětovém adresáři podle názvu. */
async function fetchStations(query) {
  const path = `/json/stations/search?name=${encodeURIComponent(query)}&hidebroken=true&order=clickcount&reverse=true&limit=40`;
  let last;
  for (const base of API) {
    try {
      const r = await fetch(base + path, { signal: AbortSignal.timeout(6000) });
      if (r.ok) return parseStations(await r.json());
    } catch (e) { last = e; }
  }
  throw last || new Error('adresář neodpovídá');
}

/**
 * onPlay(): zavolá se těsně před spuštěním, hlavní aplikace při něm ztiší Desku.
 * onStop(byUser): po zastavení; hlavní aplikace může Desku vrátit.
 * onChange(): obraz tlačítek.
 */
export function initRadio({ onPlay = () => {}, onStop = () => {}, onChange = () => {} } = {}) {
  const $ = id => document.getElementById(id);
  const root = $('radio'), list = $('radio-list'), status = $('radio-status'), search = $('radio-search'), stopBtn = $('radio-stop'), btn = $('btn-radio');
  const audio = new Audio();
  audio.preload = 'none';
  let saved = read(), current = null, stations = [], playing = false, loadId = 0;
  saved.fav ||= [];

  const isFav = s => saved.fav.some(f => f.url === s.url);
  const say = t => { status.textContent = t; };

  function refreshUi() {
    btn.classList.toggle('on', playing);
    btn.textContent = playing ? 'Rádio ▶' : 'Rádio';
    stopBtn.hidden = !playing;
    say(playing && current ? `Hraje: ${current.name}` : status.dataset.note || '');
    onChange();
  }

  function render() {
    const favs = saved.fav, searching = !!search.value.trim();
    const row = s => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'radio-row' + (playing && current?.url === s.url ? ' on' : '');
      const name = document.createElement('span'); name.textContent = s.name + (s.bitrate ? ` · ${s.bitrate} kb/s` : '');
      const star = document.createElement('span'); star.className = 'radio-star'; star.textContent = isFav(s) ? '★' : '☆'; star.setAttribute('role', 'button'); star.setAttribute('aria-label', isFav(s) ? 'Odebrat z oblíbených' : 'Přidat do oblíbených');
      star.onclick = e => { e.stopPropagation(); saved.fav = isFav(s) ? saved.fav.filter(f => f.url !== s.url) : [...saved.fav, { name: s.name, url: s.url, bitrate: s.bitrate }]; write(saved); render(); };
      b.append(name, star);
      b.onclick = () => play(s);
      return b;
    };
    const head = t => { const h = document.createElement('h3'); h.textContent = t; return h; };
    const empty = () => Object.assign(document.createElement('p'), { className: 'hint', textContent: 'Nic nenalezeno.' });
    const groups = searching
      ? [head('Výsledky hledání'), ...(stations.length ? stations.map(row) : [empty()])]
      : [...new Set(BUILTIN.map(s => s.group))].flatMap(g => [head(g), ...BUILTIN.filter(s => s.group === g).map(row)]);
    list.replaceChildren(...(favs.length ? [head('Oblíbené'), ...favs.map(row)] : []), ...groups);
  }

  async function load(query) {
    const mine = ++loadId;
    if (!query) { stations = []; status.dataset.note = ''; render(); refreshUi(); return; }
    status.dataset.note = 'Hledám…'; if (!playing) say(status.dataset.note);
    let found = [], note = '';
    try { found = await fetchStations(query); } catch { note = 'Adresář stanic není dostupný.'; }
    if (mine !== loadId) return;
    stations = found; status.dataset.note = note;
    render(); refreshUi();
  }

  function play(s) {
    // Musí proběhnout přímo v obsluze klepnutí, jinak telefon zvuk nepustí
    onPlay();
    current = s; playing = true;
    audio.src = s.url;
    const p = audio.play();
    saved.last = s; write(saved);
    status.dataset.note = ''; say(`Připojuji: ${s.name}…`);
    p?.catch(() => fail('Stanici se nepodařilo spustit.'));
    render(); refreshUi();
    if (navigator.mediaSession && typeof MediaMetadata !== 'undefined') {
      navigator.mediaSession.metadata = new MediaMetadata({ title: s.name, artist: 'Internetové rádio', album: 'Krajina za oknem', artwork: [{ src: './icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
      navigator.mediaSession.playbackState = 'playing';
    }
  }

  function stop(byUser = true) {
    if (!playing && !audio.src) return;
    const was = playing;
    playing = false;
    audio.pause(); audio.removeAttribute('src'); audio.load();
    render(); refreshUi();
    if (was) onStop(byUser);
  }

  function fail(text) {
    status.dataset.note = text + ' Vracím se k hudbě.';
    stop(true);
    say(status.dataset.note);
  }

  audio.addEventListener('playing', () => { if (playing) say(`Hraje: ${current.name}`); });
  audio.addEventListener('waiting', () => { if (playing) say(`Načítám: ${current.name}…`); });
  audio.addEventListener('error', () => { if (playing) fail('Spojení se stanicí se přerušilo.'); });
  audio.addEventListener('ended', () => { if (playing) fail('Stanice skončila.'); });

  let timer = 0;
  search.oninput = () => { clearTimeout(timer); timer = setTimeout(() => load(search.value.trim()), 350); };
  stopBtn.onclick = () => stop(true);
  $('radio-done').onclick = () => { root.hidden = true; };
  btn.onclick = () => {
    root.hidden = !root.hidden;
    if (!root.hidden) render();
  };
  addEventListener('keydown', e => { if (e.key === 'Escape' && !root.hidden) root.hidden = true; });

  return { get playing() { return playing; }, get station() { return current; }, stop, play };
}
