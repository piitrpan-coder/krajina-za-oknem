// Pilotní díl: dokument z dat. Říká jen to, co aplikace zná nebo spočítala; o nic jiného se neopírá.
// O zvuku a obrazu nic neví, vstupem je popis okamžiku a výstupem věta, která má zaznít.
import { norm } from './geo.js';
import { SHED_M } from './cinema.js';

export const ROUTE = 'olomouc-praha';
export const GAP = 26;          // s ticha mezi dvěma větami, pokud nespěchá tunel nebo rozvodí
export const IDLE = 150;        // s, po kterých se místo ticha připomene další zastávka
const JOIN_M = 15000;           // do kolika metrů od začátku platí úvod; dál se divák „připojuje“
const THUMB = 2;                // ° šířka palce na natažené paži

const COMPASS = ['sever', 'severovýchod', 'východ', 'jihovýchod', 'jih', 'jihozápad', 'západ', 'severozápad'];
export const compass = az => COMPASS[Math.round(norm(az) / 45) % 8];

/** České skloňování podle počtu: plural(5, 'kilometr', 'kilometry', 'kilometrů'). */
export const plural = (n, one, few, many) => {
  const k = Math.round(n);
  return k === 1 ? one : k >= 2 && k <= 4 ? few : many;
};

export const num = (x, digits = 0) => {
  const s = x.toFixed(digits);
  return (digits ? s.replace(/0+$/, '').replace(/\.$/, '') : s).replace('.', ',');
};

const km = m => {
  const v = m < 10000 ? num(m / 1000, 1) : num(m / 1000);
  return `${v} ${v.includes(',') ? 'kilometru' : plural(Number(v), 'kilometr', 'kilometry', 'kilometrů')}`;
};
const minutes = s => {
  const m = Math.max(1, Math.round(s / 60));
  return `${m} ${plural(m, 'minutu', 'minuty', 'minut')}`;
};
const seconds = s => { const n = Math.max(1, Math.round(s)); return `${n} ${plural(n, 'sekundu', 'sekundy', 'sekund')}`; };

/** Kde se stanice vyslovují v 6. pádu; zbytek se skládá z dat. */
export const LOCATIVE = {
  'Zábřeh na Moravě': 'v Zábřehu na Moravě',
  'Česká Třebová': 've České Třebové',
  'Pardubice hl.n.': 'v Pardubicích',
  'Kolín': 'v Kolíně'
};

const spoken = name => name.replace(/ hl\.n\./, '');

const WEATHER = { clear: 'jasno', cloudy: 'oblačno', fog: 'mlha', rain: 'déšť', snow: 'sněžení', storm: 'bouřka' };

const temperature = t => { const n = Math.round(t); return `${n < 0 ? 'minus ' : ''}${Math.abs(n)} ${plural(Math.abs(n), 'stupeň', 'stupně', 'stupňů')} Celsia`; };
const kmh = v => Math.round(v);

/** Časový odhad do cíle z aktuální rychlosti; bez rychlosti se neodhaduje. */
const eta = (m, v) => (v > 20 ? ` Touto rychlostí to je asi ${minutes(m / (v / 3.6))}.` : '');

/**
 * Kapitoly v pořadí důležitosti. `when` říká, zda je ta pravá chvíle, `say` větu složí z dat.
 * `urgent` smí přerušit ticho mezi větami, protože věc se stane hned.
 */
export const CHAPTERS = [
  {
    id: 'tunel', urgent: true, repeat: 'tunnel',
    when: i => i.tunnel && !i.inTunnel && i.distM < i.tunnel.startM && i.tunnel.startM - i.distM < Math.max(300, (i.speedKmh / 3.6) * 20),
    say: i => {
      const first = !i.said.has('tunel-prvni');
      const t = i.tunnel, len = Math.round(t.lengthM);
      return first
        ? `Blíží se ${t.name}. Má ${len} metrů, takže v něm při téhle rychlosti strávíme asi ${seconds(t.lengthM / Math.max(1, i.speedKmh / 3.6))}. Hudba se přivře.`
        : `Další tunel: ${t.name}, ${len} metrů.`;
    }
  },
  {
    id: 'rozvodi', urgent: true,
    when: i => i.distM >= SHED_M - 600 && i.distM <= SHED_M + 3000,
    say: () => 'Přejíždíme hlavní evropské rozvodí. Voda, která spadla za námi, odteče Moravou a Dunajem do Černého moře. Voda před vlakem odteče Labem do Severního moře. Také hudba od této chvíle změní tóninu.'
  },
  {
    id: 'uvod',
    when: i => i.distM < JOIN_M,
    say: i => {
      const stops = i.points.filter((p, k) => p.stop && k > 0 && k < i.points.length - 1).map(p => LOCATIVE[p.name]).filter(Boolean);
      const list = stops.length > 1 ? `${stops.slice(0, -1).join(', ')} a ${stops.at(-1)}` : stops[0];
      return `První díl: ${i.routeName}. Trať měří ${km(i.lengthM)}. Cestou se zastaví ${list}. Všechno, co uslyšíte, aplikace buď změřila, nebo spočítala.`;
    }
  },
  {
    id: 'vstup',
    when: i => i.distM >= JOIN_M && !i.said.has('uvod'),
    say: i => `První díl: ${i.routeName}. Připojujeme se na ${num(i.distM / 1000)}. kilometru trati. Do cíle zbývá ${km(i.lengthM - i.distM)}.`
  },
  {
    id: 'svetlo',
    when: i => i.said.has('uvod') || i.said.has('vstup'),
    say: i => {
      const alt = Math.abs(i.sunAlt);
      const sun = i.sunAlt >= 0
        ? `Slunce stojí ${num(alt, 1)}° nad obzorem a míří na ${compass(i.sunAz)}`
        : `Slunce je ${num(alt, 1)}° pod obzorem; naposledy zapadalo na ${compass(i.sunAz)}`;
      const sky = i.weather && i.weather.source !== 'default' ? ` Venku je ${WEATHER[i.weather.kind] || 'nejasno'}, ${temperature(i.weather.tempC)}.` : '';
      return sun + '.' + sky;
    }
  },
  {
    id: 'hrebeny',
    when: i => i.ridge && i.distM > 8000 && i.said.has('svetlo'),
    say: i => {
      const { alt, az } = i.ridge, rounded = num(alt, 1);
      return alt < 0.6
        ? `Krajina je tu plochá: nejvyšší hřeben, který z okna vidíme, vystupuje jen ${rounded}° nad obzor. Šířka palce na natažené paži je kolem ${THUMB}°.`
        : `Nejvyšší hřeben, který z okna vidíme, leží směrem na ${compass(az)} a vystupuje ${rounded}° nad obzor. Šířka palce na natažené paži je kolem ${THUMB}°.`;
    }
  },
  {
    id: 'rychlost',
    when: i => i.speedKmh > 60 && i.said.has('hrebeny'),
    say: i => `Jedeme ${kmh(i.speedKmh)} kilometrů za hodinu. To je ${num(i.speedKmh / 3.6)} metrů za sekundu, za minutu ${num(i.speedKmh / 60, 1)} kilometru.`
  },
  {
    id: 'stanice', repeat: 'stop',
    when: i => i.stop,
    say: i => `${spoken(i.stop.name)}. Za sebou máme ${km(i.stop.distM)}, před sebou ${km(i.lengthM - i.stop.distM)}.${eta(i.lengthM - i.stop.distM, i.speedKmh)}`
  },
  {
    id: 'skrz',
    when: i => i.antipode && i.distM > 30000 && i.said.has('hrebeny'),
    say: i => {
      const a = i.antipode, lat = `${num(Math.abs(a.lat), 1)}° ${a.lat < 0 ? 'jižní' : 'severní'} šířky`, lon = `${num(Math.abs(a.lon), 1)}° ${a.lon < 0 ? 'západní' : 'východní'} délky`;
      const where = a.onLand ? 'pevnina' : 'oceán';
      const time = a.sun > 0 ? 'právě tam je den' : a.sun > -12 ? 'právě tam je soumrak' : 'právě tam je noc';
      return `Kdyby se vrtalo rovně dolů, vynořili bychom se po ${num(a.chord)} kilometrech na ${lat} a ${lon}. Je tam ${where} a ${time}.`;
    }
  },
  {
    id: 'zaver',
    when: i => i.lengthM - i.distM < 6000,
    say: i => `Do cíle zbývá ${km(i.lengthM - i.distM)}. Díl končí. Okno zůstává.`
  },
  {
    id: 'dalsi', repeat: 'idle',
    when: i => i.next && i.idle,
    say: i => `Další stanice: ${spoken(i.next.name)}, za ${km(i.next.distM - i.distM)}.${eta(i.next.distM - i.distM, i.speedKmh)}`
  }
];

/** Dokud nezazní, drží si, co už řekl. */
export class Dil {
  constructor() { this.reset(); }

  reset() {
    this.said = new Set();
    this.quiet = GAP;   // první věta nemá čekat
    this.last = 0;
    this.stops = new Set();
    this.seenTunnels = new Set();
  }

  get done() { return this.said.has('zaver'); }

  /** Co by teď mělo zaznít; `busy` = hlas právě mluví. Větu pak potvrdí `confirm`. */
  pick(dt, s, busy = false) {
    this.quiet += dt;
    if (busy || this.done || s.routeId !== ROUTE || !s.onRoute || s.stationary) return null;
    const near = s.points.find((p, k) => p.stop && k > 0 && Math.abs(p.distM - s.distM) < 400);
    const upcoming = (s.tunnels || []).find(t => s.distM <= t.endM);
    const input = {
      ...s, said: this.said,
      stop: near && !this.stops.has(near.name) ? near : null,
      tunnel: upcoming && !this.seenTunnels.has(upcoming.name) ? upcoming : null,
      idle: this.quiet >= IDLE,
      next: s.points.find(p => p.distM > s.distM + 500)
    };
    for (const c of CHAPTERS) {
      if (!c.repeat && this.said.has(c.id)) continue;
      if (!c.urgent && this.quiet < GAP) continue;
      if (c.id === 'dalsi' && this.quiet < IDLE) continue;
      if (c.when(input)) return { id: c.id, text: c.say(input), stop: input.stop, tunnel: input.tunnel };
    }
    return null;
  }

  confirm(line) {
    this.quiet = 0;
    if (line.id === 'tunel') { this.seenTunnels.add(line.tunnel.name); this.said.add('tunel-prvni'); }
    else if (line.id === 'stanice') this.stops.add(line.stop.name);
    else if (!['dalsi'].includes(line.id)) this.said.add(line.id);
  }
}
