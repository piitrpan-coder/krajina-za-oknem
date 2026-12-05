// Drží to, co víme o okolí: obzor v místě, profil trasy, pevniny. Počítá worker.
import { distanceKm, mix, clamp } from './geo.js';

export class World {
  constructor() {
    this.worker = new Worker(new URL('./terrain-worker.js', import.meta.url), { type: 'module' });
    this.pending = new Map();
    this.seq = 0;
    this.sky = null;          // aktuální obzor
    this.prevSky = null;      // předchozí, pro plynulé prolnutí
    this.skyAt = 0;
    this.busy = false;
    this.error = '';
    this.retryAt = 0;
    this.routeProfiles = new Map();
    this.land = null;
    this.worker.onmessage = ({ data }) => {
      const p = this.pending.get(data.id);
      if (!p) return;
      this.pending.delete(data.id);
      data.error ? p.reject(new Error(data.error)) : p.resolve(data.result);
    };
    this.worker.onerror = () => { this.error = 'Výpočet krajiny se nepodařilo spustit'; };
    this.call('land').then(l => (this.land = l)).catch(() => {});
  }

  call(job, args) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ id, job, args });
    });
  }

  /** Obzor přepočítá, jen když jsme se dost posunuli. */
  follow(lat, lon, moving, now) {
    if (this.busy || now < this.retryAt) return;
    const limitKm = moving ? 1.2 : 0.15;
    if (this.sky && distanceKm(this.sky.lat, this.sky.lon, lat, lon) < limitKm) return;
    this.busy = true;
    this.call('skyline', { lat, lon })
      .then(sky => {
        const jumped = !this.sky || distanceKm(this.sky.lat, this.sky.lon, lat, lon) > 8;
        this.prevSky = jumped ? null : this.sky;
        this.sky = sky;
        this.skyAt = performance.now();
        this.error = '';
      })
      .catch(err => {
        this.error = err.message;
        this.retryAt = performance.now() + 8000;
      })
      .finally(() => (this.busy = false));
  }

  /** Vrstvy obzoru s prolnutím mezi dvěma polohami. */
  layers() {
    if (!this.sky) return null;
    const t = clamp((performance.now() - this.skyAt) / 2500);
    if (!this.prevSky || t >= 1) return this.sky.layers;
    return this.sky.layers.map((l, i) => l.map((v, a) => mix(this.prevSky.layers[i][a], v, t)));
  }

  routeProfile(route) {
    let p = this.routeProfiles.get(route.id);
    if (p) return p.heights ? p : null;
    p = { step: 300, heights: null };
    this.routeProfiles.set(route.id, p);
    const points = [];
    for (let m = 0; m <= route.lengthM; m += p.step) { const q = route.posAt(m); points.push([q.lat, q.lon]); }
    this.call('profile', { points })
      .then(r => (p.heights = r.heights))
      .catch(() => setTimeout(() => this.routeProfiles.delete(route.id), 8000));
    return null;
  }

  /** Stáhne do mezipaměti dlaždice podél celé trasy. */
  async prefetchRoute(route, onProgress) {
    const stepM = 4000, total = Math.ceil(route.lengthM / stepM) + 1;
    for (let i = 0; i < total; i++) {
      const q = route.posAt(Math.min(i * stepM, route.lengthM));
      await this.call('skyline', { lat: q.lat, lon: q.lon });
      onProgress(i + 1, total);
    }
    const points = [];
    for (let m = 0; m <= route.lengthM; m += 300) { const q = route.posAt(m); points.push([q.lat, q.lon]); }
    await this.call('profile', { points });
  }
}
