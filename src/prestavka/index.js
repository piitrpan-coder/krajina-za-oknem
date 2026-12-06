// Přestávka: tlačítko, které na chvíli odvede pozornost od okna a pak se jedním klepnutím vrátí k hudbě.
import { AKTIVITY } from './seznam.js';
import { Zvuk } from './zvuk.js';
import { h, store } from './util.js';

/**
 * ctx: { deska, onToggle(open), say(text) }
 * Aktivita exportuje `default { mount(host, api) }` a mount vrací volitelně funkci pro úklid.
 */
export function initBreak({ deska, onToggle = () => {}, say = () => {} }) {
  const root = document.getElementById('break'), body = document.getElementById('break-body'), title = document.getElementById('break-title'), back = document.getElementById('break-back');
  const original = deska.conditions, zvuk = new Zvuk(deska);
  let current = null, cleanup = null, token = 0;

  const state = { open: false };

  function leave() {
    token++;
    try { cleanup?.(); } catch (e) { console.error(e); }
    cleanup = null; current = null;
    zvuk.close();
    deska.conditions = original; // hudba se vrací k okolí
    body.replaceChildren();
  }

  function menu() {
    leave();
    title.textContent = 'Přestávka';
    back.hidden = true;
    body.className = 'break-menu';
    const groups = [...new Set(AKTIVITY.map(a => a.group))];
    body.append(h('p', { class: 'hint' }, 'Vyberte si, čím se na chvíli odpojit. Hudba hraje dál a tlačítkem Hotovo se vrátíte k obrazu.'),
      ...groups.map(g => h('section', {}, h('h3', {}, g), h('div', { class: 'break-grid' },
        ...AKTIVITY.filter(a => a.group === g).map(a => h('button', { type: 'button', class: 'break-card', onclick: () => open(a) },
          h('strong', {}, a.name), h('span', {}, a.blurb), a.online ? h('em', {}, 'online') : null))))));
    body.scrollTop = 0;
  }

  async function open(activity) {
    leave();
    const mine = ++token;
    title.textContent = activity.name;
    back.hidden = false;
    body.className = 'break-activity';
    body.append(h('p', { class: 'hint' }, 'Načítám…'));
    try {
      const mod = (await activity.load()).default;
      if (mine !== token) return;
      body.replaceChildren();
      zvuk.ensure();
      current = activity;
      const api = {
        zvuk, deska, say, store: store(activity.id), close: () => close(), menu,
        /** Hudba se na dobu aktivity řídí vlastními podmínkami místo okolní krajiny. */
        conditions: fn => { deska.conditions = fn || original; }
      };
      cleanup = await mod.mount(body, api) || null;
    } catch (e) {
      console.error(e);
      body.replaceChildren(h('p', { class: 'hint' }, `Tuto aktivitu se nepodařilo spustit: ${e.message}`));
    }
  }

  function show(on = !state.open) {
    state.open = on;
    root.hidden = !on;
    document.body.classList.toggle('break-open', on);
    onToggle(on);
    if (on) menu(); else leave();
  }
  const close = () => show(false);

  document.getElementById('btn-break').onclick = () => show(true);
  document.getElementById('break-done').onclick = close;
  back.onclick = menu;
  addEventListener('keydown', e => { if (e.key === 'Escape' && state.open) close(); });
  return { show, get open() { return state.open; }, zvuk };
}
