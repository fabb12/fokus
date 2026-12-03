/**
 * Fokus — motore del conto alla rovescia.
 * Il tempo è calcolato rispetto all'orario di fine (endAt), non contando i tick:
 * così resta preciso anche se il browser rallenta i timer nelle schede in background.
 */
(function (F) {
  'use strict';

  class Timer {
    constructor({ onTick = () => {}, onComplete = () => {} } = {}) {
      this.onTick = onTick;
      this.onComplete = onComplete;
      this.duration = 0;   // ms totali della fase
      this.remaining = 0;  // ms rimanenti
      this.endAt = null;   // timestamp di fine, solo mentre scorre
      this.adjusted = 0;   // ms aggiunti (+) o tolti (−) a mano: elapsed = duration − remaining + adjusted
      this._interval = null;
      this._timeout = null;
    }

    get running() { return this._interval !== null; }
    get started() { return this.remaining < this.duration; }
    /** Tempo davvero trascorso nella fase, al netto dei minuti aggiunti o tolti. */
    get elapsed() { return Math.max(0, this.duration - this.remaining + this.adjusted); }

    /** Imposta una nuova durata e ferma il timer. */
    set(ms) {
      this._clear();
      this.duration = ms;
      this.remaining = ms;
      this.adjusted = 0;
      this.endAt = null;
      this._emit();
    }

    /** Ripristina uno stato salvato (senza avviare). */
    restore(remaining, duration, adjusted = 0) {
      this._clear();
      this.duration = duration;
      this.adjusted = adjusted || 0;
      this.remaining = Math.max(0, Math.min(remaining, duration));
      this.endAt = null;
      this._emit();
    }

    start() {
      if (this.running || this.remaining <= 0) return;
      this.endAt = Date.now() + this.remaining;
      this._interval = setInterval(() => this._tick(), 200);
      // Timeout singolo e preciso per la fine: non subisce il throttling dei timer a catena.
      this._timeout = setTimeout(() => this._tick(), this.remaining + 25);
      this._tick();
    }

    /**
     * Sposta il tempo che resta (aggiungere/togliere minuti, trascinare il quadrante)
     * senza falsare il tempo già trascorso. Se si supera la durata della fase,
     * il quadrante si riscala sul nuovo totale.
     */
    setRemaining(ms) {
      if (this.running) this.remaining = Math.max(0, this.endAt - Date.now());
      const spent = this.elapsed;
      ms = Math.max(0, Math.round(ms));
      this.remaining = ms;
      if (ms > this.duration) {
        this.duration = spent + ms;
        this.adjusted = 0;
      } else {
        this.adjusted = spent - (this.duration - ms);
      }
      if (this.running) {
        this.endAt = Date.now() + ms;
        clearTimeout(this._timeout);
        this._timeout = setTimeout(() => this._tick(), ms + 25);
        this._tick();
      } else {
        this._emit();
      }
    }

    pause() {
      if (!this.running) return;
      this.remaining = Math.max(0, this.endAt - Date.now());
      this._clear();
      this.endAt = null;
      this._emit();
    }

    _tick() {
      if (!this.running) return;
      this.remaining = Math.max(0, this.endAt - Date.now());
      this._emit();
      if (this.remaining <= 0) {
        this._clear();
        this.endAt = null;
        this.onComplete();
      }
    }

    _clear() {
      clearInterval(this._interval);
      clearTimeout(this._timeout);
      this._interval = null;
      this._timeout = null;
    }

    _emit() { this.onTick(this.remaining, this.duration); }
  }

  F.Timer = Timer;
})(window.Fokus);
