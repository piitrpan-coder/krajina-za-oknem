// Dnes ve světě: dnešní výročí a náhodné články z české Wikipedie. Po stažení zůstává zásoba pro offline.
import { h, pick, random } from './util.js';

const API = 'https://cs.wikipedia.org/api/rest_v1';
const STOCK = 14; // tolik náhodných článků se drží v zásobě

/** Z odpovědi „dnes před lety“ vybere to, co se dá číst: rok, věta, případně obrázek. */
export function parseEvents(json) {
  return (json?.events || []).filter(e => e.text && e.year).map(e => {
    const page = (e.pages || []).find(p => p.extract || p.thumbnail) || {};
    return { year: e.year, text: e.text, title: page.titles?.normalized || '', extract: page.extract || '', image: page.thumbnail?.source || '' };
  });
}

export function parseSummary(json) {
  if (!json || !json.extract || json.type === 'disambiguation') return null;
  return { title: json.title, extract: json.extract, image: json.thumbnail?.source || '', url: json.content_urls?.desktop?.page || '' };
}

async function get(path) {
  const res = await fetch(API + path, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(res.status);
  return res.json();
}

export default {
  mount(host, api) {
    const memo = api.store, today = new Date(), key = `${today.getMonth() + 1}-${today.getDate()}`;
    let cache = memo.load({ events: { key: '', list: [] }, articles: [], textOnly: false });
    let tab = 'events', shown = null;
    const card = h('div', { class: 'panel' }), status = h('p', { class: 'stat' });
    const rnd = random(Date.now() >>> 0);

    const save = () => memo.save(cache);
    async function refill() {
      if (!navigator.onLine) return;
      try {
        if (cache.events.key !== key) {
          const mm = String(today.getMonth() + 1).padStart(2, '0'), dd = String(today.getDate()).padStart(2, '0');
          const list = parseEvents(await get(`/feed/onthisday/events/${mm}/${dd}`));
          if (list.length) cache.events = { key, list: list.slice(0, 40) };
        }
        // Zásoba článků se doplňuje po jednom, aby to nezatěžovalo spojení
        for (let i = 0; i < 4 && cache.articles.length < STOCK; i++) {
          const a = parseSummary(await get('/page/random/summary'));
          if (a && !cache.articles.some(x => x.title === a.title)) cache.articles.push(a);
        }
        save();
      } catch { /* bez spojení zůstává zásoba */ }
    }

    function render() {
      card.replaceChildren();
      const online = navigator.onLine;
      const list = tab === 'events' ? cache.events.list : cache.articles;
      status.textContent = `${online ? 'Online' : 'Offline'} · v zásobě: ${tab === 'events' ? cache.events.list.length + ' výročí' : cache.articles.length + ' článků'}`;
      if (!list.length) { card.append(h('p', {}, online ? 'Zásobu právě stahuji, zkuste to za chvíli.' : 'Zásoba je prázdná a spojení chybí. Otevřete tuto aktivitu někdy s připojením.')); return; }
      shown = pick(list, rnd);
      if (tab === 'events') {
        card.append(h('h3', {}, `${shown.year}`), h('p', {}, shown.text), shown.title ? h('p', { class: 'stat' }, `${shown.title}: ${shown.extract.slice(0, 280)}${shown.extract.length > 280 ? '…' : ''}`) : null);
      } else {
        card.append(h('h3', {}, shown.title), h('p', {}, shown.extract.length > 700 ? shown.extract.slice(0, 700) + '…' : shown.extract), shown.url ? h('p', { class: 'stat' }, h('a', { href: shown.url, target: '_blank', rel: 'noopener' }, 'Celý článek na Wikipedii')) : null);
      }
      if (shown.image && online && !cache.textOnly) card.prepend(h('img', { src: shown.image, alt: '', style: { maxWidth: '100%', borderRadius: '8px', maxHeight: '220px', objectFit: 'cover' }, loading: 'lazy', referrerpolicy: 'no-referrer' }));
    }

    const tabs = h('div', { class: 'row' },
      h('button', { type: 'button', class: 'on', onclick: e => { tab = 'events'; mark(e); render(); } }, 'Dnes před lety'),
      h('button', { type: 'button', onclick: e => { tab = 'articles'; mark(e); render(); } }, 'Náhodný článek'),
      h('button', { type: 'button', onclick: () => render() }, 'Další'));
    const mark = e => tabs.querySelectorAll('button').forEach((b, i) => i < 2 && b.classList.toggle('on', b === e.currentTarget));
    host.append(tabs, card, status,
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: cache.textOnly, onchange: e => { cache.textOnly = e.target.checked; save(); render(); } }), ' Jen text, bez obrázků (méně dat)'),
      h('p', { class: 'stat' }, 'Zdroj: česká Wikipedie, otevřená licence. Žádné údaje o vás se neposílají.'));
    render();
    refill().then(render);
  }
};
