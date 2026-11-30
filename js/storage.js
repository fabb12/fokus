/**
 * Fokus — salvataggio locale (localStorage) di impostazioni, stato e statistiche.
 * Nessun dato lascia il browser.
 */
(function (F) {
  'use strict';

  const KEY = 'fokus:v1';
  const KEEP_DAYS = 90;
  const pad = (n) => String(n).padStart(2, '0');

  /** Chiave del giorno in ora locale, es. "2026-11-30". */
  function dayKey(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function load() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { /* dati corrotti: si riparte */ }
    return {
      cycle: 0,
      task: '',
      timer: null,
      ...saved,
      settings: { ...F.DEFAULT_SETTINGS, ...(saved.settings || {}) },
      stats: saved.stats || {},
    };
  }

  function save(state) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) { /* storage pieno o disabilitato */ }
  }

  /** Registra una sessione di focus completata. */
  function record(state, minutes, task) {
    const k = dayKey();
    const day = state.stats[k] || (state.stats[k] = { sessions: 0, minutes: 0, tasks: [] });
    day.sessions += 1;
    day.minutes += minutes;
    day.tasks.push({ t: task || 'Senza titolo', m: minutes, at: Date.now() });
    prune(state);
    save(state);
  }

  function prune(state) {
    const limit = new Date();
    limit.setDate(limit.getDate() - KEEP_DAYS);
    const min = dayKey(limit);
    Object.keys(state.stats).forEach((k) => { if (k < min) delete state.stats[k]; });
  }

  /** Ultimi n giorni, dal più vecchio a oggi. */
  function lastDays(state, n) {
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const v = state.stats[dayKey(d)];
      out.push({ date: d, minutes: v ? v.minutes : 0, sessions: v ? v.sessions : 0, today: i === 0 });
    }
    return out;
  }

  /** Giorni consecutivi con almeno una sessione (oggi incluso, o fino a ieri). */
  function streak(state) {
    const has = (d) => (state.stats[dayKey(d)] || {}).sessions > 0;
    const d = new Date();
    if (!has(d)) d.setDate(d.getDate() - 1);
    let n = 0;
    while (has(d)) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  F.store = { load, save, record, lastDays, streak, dayKey };
})(window.Fokus);
