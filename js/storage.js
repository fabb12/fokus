/**
 * Fokus — salvataggio locale (localStorage).
 *
 * Lo STORICO delle sessioni (`state.history`) è l'unica fonte dei dati:
 * statistiche, ritmo ideale e mappa dell'energia sono calcolati da lì.
 * Ogni voce è una sessione di focus, completata o interrotta:
 *
 *   { id, start, end, planned, actual, task, intention,
 *     outcome: 'done' | 'partial' | 'no' | null, note,
 *     pauses, distractions, completed, u }
 *
 * `u` è l'orario dell'ultima modifica: serve a unire i dati con GitHub e tra
 * schede aperte. Un azzeramento (`resetAt`) elimina le voci modificate prima di
 * quel momento, ovunque: su questo browser, sugli altri dispositivi e su GitHub.
 */
(function (F) {
  'use strict';

  const KEY = 'fokus:v1';
  const MAX_HISTORY = 6000; // ~ 2 anni di uso intenso; il resto resta su GitHub
  const pad = (n) => String(n).padStart(2, '0');

  /** Chiave del giorno in ora locale, es. "2026-11-30". Accetta Date o timestamp. */
  function dayKey(d = new Date()) {
    if (typeof d === 'number') d = new Date(d);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  const monthKey = (ts) => dayKey(ts).slice(0, 7);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  function load() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { /* dati corrotti: si riparte */ }
    const state = {
      cycle: 0,
      task: '',
      intention: '',
      timer: null,
      current: null,   // sessione di focus in corso (id, inizio, pause, distrazioni)
      resume: null,    // nota "riparti da qui"
      together: null,  // sessione condivisa via link
      ...saved,
      settings: { ...F.DEFAULT_SETTINGS, ...(saved.settings || {}) },
      history: Array.isArray(saved.history) ? saved.history : [],
      inbox: Array.isArray(saved.inbox) ? saved.inbox : [],
      dirty: Array.isArray(saved.dirty) ? saved.dirty : [], // mesi da inviare a GitHub
      resetAt: saved.resetAt || 0,
    };
    if (saved.stats) { migrate(state, saved.stats); delete state.stats; save(state); }
    return state;
  }

  /** Converte le statistiche della prima versione (aggregate per giorno) in storico. */
  function migrate(state, stats) {
    Object.values(stats).forEach((day) => (day.tasks || []).forEach(({ t, m, at }) => {
      if (!at || !m) return;
      state.history.push({
        id: `m${at.toString(36)}`, start: at - m * 60000, end: at, planned: m, actual: m,
        task: t || 'Senza titolo', intention: '', outcome: null, note: '',
        pauses: 0, distractions: 0, completed: true, u: at,
      });
      markDirty(state, at);
    }));
    sortAndTrim(state);
  }

  function save(state) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) { /* storage pieno o disabilitato */ }
  }

  const changed = () => document.dispatchEvent(new CustomEvent('fokus:history'));

  function markDirty(state, ts) {
    const m = monthKey(ts);
    if (!state.dirty.includes(m)) state.dirty.push(m);
  }

  function sortAndTrim(state) {
    state.history.sort((a, b) => a.start - b.start);
    if (state.history.length > MAX_HISTORY) state.history.splice(0, state.history.length - MAX_HISTORY);
  }

  /** Aggiunge una sessione allo storico. */
  function record(state, entry) {
    entry.id = entry.id || uid();
    entry.u = Date.now();
    state.history.push(entry);
    markDirty(state, entry.end);
    sortAndTrim(state);
    save(state);
    changed();
    return entry;
  }

  /** Aggiorna una sessione (es. esito e nota inseriti dopo la fine). */
  function update(state, id, patch) {
    const e = state.history.find((x) => x.id === id);
    if (!e) return null;
    Object.assign(e, patch, { u: Date.now() });
    markDirty(state, e.end);
    save(state);
    changed();
    return e;
  }

  /**
   * Unisce sessioni arrivate da GitHub o da un backup.
   * Vince la versione modificata più di recente. Restituisce quante voci sono cambiate.
   */
  function merge(state, entries) {
    const byId = new Map(state.history.map((e) => [e.id, e]));
    let n = 0;
    (entries || []).forEach((e) => {
      if (!e || !e.id || !e.end || (e.u || 0) < state.resetAt) return;
      const mine = byId.get(e.id);
      if (!mine) { state.history.push(e); byId.set(e.id, e); n++; }
      else if ((e.u || 0) > (mine.u || 0)) { Object.assign(mine, e); n++; }
    });
    if (n) { sortAndTrim(state); save(state); }
    return n;
  }

  /** Cancella lo storico. `resetAt` viene propagato anche a GitHub. */
  function resetHistory(state) {
    state.history.forEach((e) => markDirty(state, e.end));
    state.resetAt = Date.now();
    state.history = [];
    save(state);
    changed();
  }

  /** Applica un azzeramento arrivato da un altro dispositivo. */
  function applyReset(state) {
    state.history = state.history.filter((e) => (e.u || 0) >= state.resetAt);
    save(state);
  }

  /**
   * Un'altra scheda ha salvato: ne assorbe storico, taccuino e impostazioni,
   * così una scheda rimasta aperta non sovrascrive i dati più recenti.
   */
  function absorb(state, raw) {
    let other;
    try { other = JSON.parse(raw); } catch (_) { return false; }
    if (!other || typeof other !== 'object') return false;
    if ((other.resetAt || 0) > state.resetAt) {
      state.resetAt = other.resetAt;
      state.history = state.history.filter((e) => (e.u || 0) >= state.resetAt);
    }
    const byId = new Map(state.history.map((e) => [e.id, e]));
    (other.history || []).forEach((e) => {
      const mine = byId.get(e.id);
      if (!mine) { if ((e.u || 0) >= state.resetAt) state.history.push(e); }
      else if ((e.u || 0) > (mine.u || 0)) Object.assign(mine, e);
    });
    sortAndTrim(state);
    if (Array.isArray(other.inbox)) state.inbox = other.inbox;
    if (other.settings) Object.assign(state.settings, other.settings);
    if ('resume' in other) state.resume = other.resume;
    (other.dirty || []).forEach((m) => { if (!state.dirty.includes(m)) state.dirty.push(m); });
    return true;
  }

  const monthEntries = (state, month) => state.history.filter((e) => monthKey(e.end) === month);
  const completed = (state) => state.history.filter((e) => e.completed);

  /** Sessioni completate in un giorno. */
  function day(state, key = dayKey()) {
    const list = completed(state).filter((e) => dayKey(e.end) === key);
    return { sessions: list.length, minutes: list.reduce((s, e) => s + e.actual, 0), list };
  }

  /** Ultimi n giorni, dal più vecchio a oggi. */
  function lastDays(state, n) {
    const map = {};
    completed(state).forEach((e) => {
      const k = dayKey(e.end);
      const v = map[k] || (map[k] = { minutes: 0, sessions: 0 });
      v.minutes += e.actual; v.sessions += 1;
    });
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const v = map[dayKey(d)] || { minutes: 0, sessions: 0 };
      out.push({ date: d, ...v, today: i === 0 });
    }
    return out;
  }

  /** Giorni consecutivi con almeno una sessione (oggi incluso, o fino a ieri). */
  function streak(state) {
    const days = new Set(completed(state).map((e) => dayKey(e.end)));
    const d = new Date();
    if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
    let n = 0;
    while (days.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  /* ---------- Taccuino delle distrazioni ---------- */

  function addInbox(state, text, task) {
    const item = { id: uid(), text, task: task || '', at: Date.now(), status: 'open' };
    state.inbox.push(item);
    save(state);
    return item;
  }

  function setInbox(state, id, status) {
    const i = state.inbox.findIndex((x) => x.id === id);
    if (i < 0) return;
    if (status === 'remove') state.inbox.splice(i, 1);
    else state.inbox[i].status = status;
    save(state);
  }

  /* ---------- Backup ---------- */

  function exportData(state) {
    return {
      app: 'fokus',
      version: 2,
      exportedAt: new Date().toISOString(),
      settings: state.settings,
      history: state.history,
      inbox: state.inbox,
    };
  }

  /** Importa un backup di Fokus o un file mensile di GitHub. Restituisce le sessioni aggiunte. */
  function importData(state, data) {
    if (!data || typeof data !== 'object') throw new Error('File non valido');
    const list = data.history || data.sessions;
    if (!Array.isArray(list)) throw new Error('Nel file non ci sono sessioni di Fokus');
    // Un'importazione esplicita vince su un azzeramento precedente: le voci diventano "recenti".
    const now = Date.now();
    const n = merge(state, list.filter((e) => e && e.id && e.end).map((e) => ({ ...e, u: Math.max(e.u || 0, now) })));
    list.forEach((e) => e && e.end && markDirty(state, e.end));
    if (Array.isArray(data.inbox)) {
      const ids = new Set(state.inbox.map((x) => x.id));
      data.inbox.forEach((x) => { if (x && x.id && !ids.has(x.id)) state.inbox.push(x); });
    }
    save(state);
    changed();
    return n;
  }

  F.store = {
    KEY, load, save, record, update, merge, absorb, resetHistory, applyReset,
    monthEntries, day, lastDays, streak, dayKey, monthKey, uid,
    addInbox, setInbox, exportData, importData,
  };
})(window.Fokus);
