/**
 * Fokus — suoni di notifica.
 * Sono campanelle registrate (generate con ElevenLabs, audio/ui/<nome>.mp3).
 * Finché i file non sono caricati, o se non si possono caricare, si usa una
 * "campana" sintetizzata con la Web Audio API: più armoniche che sfumano.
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

  /* Campioni registrati: caricati una volta, alla prima interazione. */
  const SAMPLE_GAIN = { start: 0.32, pause: 0.3, focusEnd: 0.4, breakEnd: 0.4 };
  const samples = {};
  let loading = false;

  function loadSamples(c) {
    if (loading || location.protocol === 'file:' || !window.fetch) return;
    loading = true;
    Object.keys(SEQUENCES).forEach((name) => {
      fetch(`audio/ui/${name}.mp3`)
        .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })
        .then((b) => new Promise((res, rej) => c.decodeAudioData(b, res, rej)))
        .then((buf) => { samples[name] = buf; })
        .catch(() => { /* resta la campana sintetizzata */ });
    });
  }

  function play(name, settings) {
    if (!settings || !settings.sound) return;
    const c = audio();
    if (!c) return;
    loadSamples(c);
    const now = c.currentTime + 0.03;
    const volume = settings.volume ?? 0.7;
    const buf = samples[name];
    if (buf) {
      const s = c.createBufferSource();
      const g = c.createGain();
      s.buffer = buf;
      g.gain.value = volume * (SAMPLE_GAIN[name] ?? 0.35);
      s.connect(g);
      g.connect(c.destination);
      s.start(now);
      return;
    }
    const base = volume * 0.22;
    (SEQUENCES[name] || []).forEach(([f, dt, dur, v = 1]) => bell(c, f, now + dt, dur, base * v));
  }

  /** Va chiamata dentro un gesto dell'utente: i browser bloccano l'audio prima. */
  function unlock() { const c = audio(); if (c) loadSamples(c); }

  F.sound = { play, unlock, context: audio };
})(window.Fokus);
