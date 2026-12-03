/**
 * Fokus — analisi dello storico:
 *  - ritmo ideale per fascia oraria (durata del focus calibrata su di te)
 *  - mappa dell'energia (giorno della settimana × ora)
 *  - obiettivi rispettati e distrazioni
 *  - pausa attiva su misura (in base a quanto sei stato seduto)
 */
(function (F) {
  'use strict';

  const DAY = 864e5;
  const MIN_SAMPLES = 4;
  const median = (arr) => {
    const s = [...arr].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const round5 = (x) => Math.max(10, Math.round(x / 5) * 5);

  function bandOf(ts) {
    const h = new Date(ts).getHours();
    return F.BANDS.find((b) => h >= b.from && h < b.to).id;
  }

  /** Una sessione "tiene" se è arrivata in fondo, con al massimo una pausa e un obiettivo non mancato. */
  const solid = (e) => e.completed && (e.pauses || 0) <= 1 && e.outcome !== 'no';

  /**
   * Per ogni fascia oraria degli ultimi 30 giorni:
   *  - tieni ≥ 85% delle sessioni → prova ad allungare del 20%
   *  - tieni < 60% → accorcia verso la durata a cui in genere ti fermi
   *  - altrimenti il ritmo attuale va bene
   */
  function rhythm(state, now = Date.now()) {
    const recent = state.history.filter((e) => e.start >= now - 30 * DAY && e.planned);
    return F.BANDS.map((band) => {
      const s = recent.filter((e) => bandOf(e.start) === band.id);
      if (s.length < MIN_SAMPLES) return { band, n: s.length, suggest: null };
      const rate = s.filter(solid).length / s.length;
      const typical = round5(median(s.map((e) => e.planned)));
      let suggest = typical;
      let reason = 'Il ritmo attuale funziona: mantienilo.';
      if (rate >= 0.85) {
        suggest = Math.min(90, Math.max(typical + 5, round5(typical * 1.2)));
        reason = 'Arrivi in fondo quasi sempre: puoi allungare un po’.';
      } else if (rate < 0.6) {
        const held = s.map((e) => (solid(e) ? e.planned : e.actual || 0)).filter((x) => x > 0);
        suggest = Math.min(round5(median(held)), Math.max(10, typical - 5));
        reason = 'Spesso ti fermi prima: blocchi più corti renderanno di più.';
      }
      return { band, n: s.length, rate, typical, suggest, reason };
    });
  }

  /** Durata consigliata adesso (o null se non ci sono abbastanza dati). */
  function suggestionNow(state, now = Date.now()) {
    const r = rhythm(state, now).find((x) => x.band.id === bandOf(now));
    return r && r.suggest ? r : null;
  }

  /** Minuti di focus per giorno della settimana (lun = 0) e ora, ultime 8 settimane. */
  function heatmap(state, now = Date.now()) {
    const grid = Array.from({ length: 7 }, () => new Array(24).fill(0));
    const count = Array.from({ length: 7 }, () => new Array(24).fill(0));
    state.history
      .filter((e) => e.completed && e.start >= now - 56 * DAY)
      .forEach((e) => {
        const d = new Date(e.start);
        const wd = (d.getDay() + 6) % 7;
        grid[wd][d.getHours()] += e.actual;
        count[wd][d.getHours()] += 1;
      });
    const max = Math.max(0, ...grid.flat());

    // La finestra di 2 ore più produttiva, con almeno 2 sessioni.
    let best = null;
    for (let wd = 0; wd < 7; wd++) {
      for (let h = 0; h < 23; h++) {
        const minutes = grid[wd][h] + grid[wd][h + 1];
        const n = count[wd][h] + count[wd][h + 1];
        if (n >= 2 && (!best || minutes > best.minutes)) best = { wd, h, minutes, n };
      }
    }
    return { grid, max, best };
  }

  /** Obiettivi rispettati, distrazioni e sessioni interrotte negli ultimi 30 giorni. */
  function habits(state, now = Date.now()) {
    const recent = state.history.filter((e) => e.start >= now - 30 * DAY);
    const rated = recent.filter((e) => e.outcome);
    const outcome = (o) => rated.filter((e) => e.outcome === o).length;
    const distractions = recent.reduce((s, e) => s + (e.distractions || 0), 0);
    return {
      sessions: recent.length,
      rated: rated.length,
      done: outcome('done'),
      partial: outcome('partial'),
      no: outcome('no'),
      interrupted: recent.filter((e) => !e.completed).length,
      distractions,
      perSession: recent.length ? distractions / recent.length : 0,
      clean: recent.length ? recent.filter((e) => !e.distractions).length / recent.length : 0,
      checks: recent.reduce((c, e) => {
        if (e.checks) { c.ok += e.checks.ok || 0; c.off += e.checks.off || 0; c.missed += e.checks.missed || 0; }
        return c;
      }, { ok: 0, off: 0, missed: 0 }),
    };
  }

  /** Minuti passati a lavorare quasi senza interruzioni (pause < 15 min tra una sessione e l'altra). */
  function sittingMinutes(state, now = Date.now()) {
    let total = 0;
    let edge = now;
    for (let i = state.history.length - 1; i >= 0; i--) {
      const e = state.history[i];
      if (edge - e.end > 15 * 60000) break;
      total += e.actual || 0;
      edge = e.start;
    }
    return total;
  }

  /** Costruisce la routine della pausa adatta alla sua durata e a quanto sei stato seduto. */
  function routine(breakMinutes, sitting, isLong) {
    let ids;
    if (sitting >= 60) ids = ['stand', 'back', 'neck', 'shoulders', 'wrists', 'eyes', 'water', 'breathe'];
    else if (sitting >= 30) ids = ['eyes', 'stand', 'neck', 'shoulders', 'water', 'breathe'];
    else ids = ['eyes', 'breathe', 'water', 'neck'];
    if (isLong) ids.splice(1, 0, 'outside');

    const budget = breakMinutes * 60;
    const steps = [];
    let used = 0;
    ids.forEach((id) => {
      const s = F.ROUTINE[id].s;
      if (used + s <= budget) { steps.push({ id, ...F.ROUTINE[id], from: used }); used += s; }
    });
    if (budget - used >= 30) steps.push({ id: 'free', s: budget - used, from: used, text: 'Tempo libero: lontano dallo schermo.' });
    return steps;
  }

  F.insights = { rhythm, suggestionNow, heatmap, habits, sittingMinutes, routine, bandOf };
})(window.Fokus);
