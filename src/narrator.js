// Vypravěč: čte věty hlasem telefonu a drží titulky. Nic se nestahuje, jen se používá hlas, který systém má.
const CHARS_PER_SECOND = 13;

export class Narrator {
  constructor({ onStart, onEnd } = {}) {
    this.synth = typeof speechSynthesis !== 'undefined' ? speechSynthesis : null;
    this.onStart = onStart; this.onEnd = onEnd;
    this.busy = false;
    this.voice = null;
    this.rate = 0.96;
    this.watchdog = 0;
    this.synth?.addEventListener?.('voiceschanged', () => (this.voice = null));
  }

  get hasVoice() { return !!this.pick(); }
  get voiceName() { return this.pick()?.name || ''; }

  /** Nejlepší český hlas: kvalitnější (rozšířené, prémiové) mají přednost. */
  pick() {
    if (this.voice) return this.voice;
    const czech = (this.synth?.getVoices() || []).filter(v => /^cs([-_]|$)/i.test(v.lang));
    const score = v => (/premium|enhanced|rozšířen|vylepšen/i.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0);
    return (this.voice = czech.sort((a, b) => score(b) - score(a))[0] || null);
  }

  /** Musí proběhnout v obsluze dotyku, jinak iPhone pozdější mluvení nepustí. */
  prime() {
    if (!this.synth) return;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    this.synth.speak(u);
  }

  say(text, { volume = 1 } = {}) {
    if (this.busy) return false;
    this.busy = true;
    const voice = this.pick();
    const seconds = Math.max(3, text.length / CHARS_PER_SECOND + 1);
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(this.watchdog);
      this.busy = false;
      this.onEnd?.(text);
    };
    this.onStart?.(text, seconds);
    if (!this.synth || !voice) {
      // Bez českého hlasu zůstanou titulky; čas na přečtení se odhadne
      this.watchdog = setTimeout(finish, seconds * 1000);
      return true;
    }
    // iOS někdy konec nenahlásí
    this.watchdog = setTimeout(finish, (seconds * 2 + 4) * 1000);
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.voice = voice; u.lang = voice.lang; u.rate = this.rate; u.volume = volume;
      u.onend = u.onerror = finish;
      this.synth.cancel();
      this.synth.speak(u);
    } catch {
      // Hlas selhal: zbývají titulky
      clearTimeout(this.watchdog);
      this.watchdog = setTimeout(finish, seconds * 1000);
    }
    return true;
  }

  stop() {
    this.synth?.cancel();
    clearTimeout(this.watchdog);
    if (this.busy) { this.busy = false; this.onEnd?.(''); }
  }
}
