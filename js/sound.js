/**
 * Fokus — suoni generati con la Web Audio API (nessun file audio da scaricare).
 * Ogni nota è una piccola "campana" composta da più armoniche che sfumano.
 */
(function (F) {
  'use strict';

  let ctx = null;

  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  const PARTIALS = [[1, 1], [2, 0.32], [3, 0.12], [4.2, 0.05]];

  function bell(c, freq, t, dur, vol) {
    const master = c.createGain();
    master.gain.value = vol;
    master.connect(c.destination);
    PARTIALS.forEach(([h, amp]) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq * h;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(amp, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur / Math.sqrt(h));
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    });
  }

  // [frequenza Hz, ritardo s, durata s, volume relativo]
  const SEQUENCES = {
    start:    [[880, 0, 0.6, 0.35]],
    pause:    [[587.33, 0, 0.5, 0.3]],
    focusEnd: [[523.25, 0, 1.6], [659.25, 0.18, 1.6], [783.99, 0.36, 2], [1046.5, 0.54, 2.6]],
    breakEnd: [[783.99, 0, 1.4], [659.25, 0.22, 1.4], [987.77, 0.44, 2.4]],
  };

  function play(name, settings) {
    if (!settings || !settings.sound) return;
    const c = audio();
    if (!c) return;
    const now = c.currentTime + 0.03;
    const base = (settings.volume ?? 0.7) * 0.22;
    (SEQUENCES[name] || []).forEach(([f, dt, dur, v = 1]) => bell(c, f, now + dt, dur, base * v));
  }

  /** Va chiamata dentro un gesto dell'utente: i browser bloccano l'audio prima. */
  function unlock() { audio(); }

  F.sound = { play, unlock, context: audio };
})(window.Fokus);
