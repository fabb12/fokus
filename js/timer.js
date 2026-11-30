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
      this._interval = null;
      this._timeout = null;
    }

    get running() { return this._interval !== null; }
    get started() { return this.remaining < this.duration; }

    /** Imposta una nuova durata e ferma il timer. */
    set(ms) {
      this._clear();
      this.duration = ms;
      this.remaining = ms;
      this.endAt = null;
      this._emit();
    }

    /** Ripristina uno stato salvato (senza avviare). */
    restore(remaining, duration) {
      this._clear();
      this.duration = duration;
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
