/**
 * Fokus — la lista di attività di oggi.
 * Poche cose (3–5 consigliate), in ordine. Per ognuna Fokus stima quanti focus
 * servono, guardando quante sessioni ti sono servite in passato per arrivare
 * in fondo a un'attività (la stessa, se l'hai già fatta, o in generale).
 * I focus già fatti si contano dallo storico: le sessioni completate con lo
 * stesso nome di attività da quando l'hai messa in lista.
 * Il giorno dopo le attività finite spariscono e quelle aperte restano.
 *
 * Stato: state.plan = { day, items: [{ id, text, est, at, done, doneAt, auto }] }
 *   est  focus stimati; auto = true finché è la stima di Fokus (non l'hai cambiata tu)
 */
(function (F) {
  'use strict';

  const MAX = 8;
  const key = (t) => (t || '').trim().toLowerCase();
  const median = (xs) => {
    if (!xs.length) return null;
    const s = [...xs].sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };

  function get(state) {
    const today = F.store.dayKey();
    if (!state.plan || !Array.isArray(state.plan.items)) state.plan = { day: today, items: [] };
    const p = state.plan;
    if (p.day !== today) {                     // nuovo giorno: restano solo le attività aperte
      p.items = p.items.filter((x) => !x.done).map((x) => ({ ...x, carried: true }));
      p.day = today;
      F.store.save(state);
    }
    return p;
  }

  /**
   * Quanti focus servono di solito per finire un'attività.
   * Per ogni attività dello storico che hai segnato «fatto» conta le sessioni
   * completate con lo stesso nome nei 3 giorni prima. Mediana, da 1 a 8.
   * @returns {{ n: number, from: 'same'|'all'|'default' }}
   */
  function estimate(state, text) {
    const done = state.history.filter((e) => e.completed && e.outcome === 'done' && e.task && e.task !== 'Senza titolo');
    const count = (d) => state.history.filter((e) => e.completed && key(e.task) === key(d.task)
      && e.end <= d.end && e.end > d.end - 3 * 86400000).length;
    const same = done.filter((d) => key(d.task) === key(text)).map(count);
    const clamp = (n) => Math.max(1, Math.min(MAX, Math.round(n)));
    if (same.length) return { n: clamp(median(same)), from: 'same' };
    const all = done.slice(-60).map(count);
    if (all.length >= 3) return { n: clamp(median(all)), from: 'all' };
    return { n: 2, from: 'default' };
  }

  /** Focus completati per questa attività da quando è in lista. */
  function spent(state, item) {
    const k = key(item.text);
    const from = item.at - 12 * 3600000;       // anche quelli fatti poco prima di metterla in lista
    return state.history.filter((e) => e.completed && e.end >= from && key(e.task) === k).length;
  }

  function add(state, text) {
    const p = get(state);
    text = text.trim().slice(0, 80);
    if (!text) return null;
    if (p.items.length >= MAX) return null;
    const dup = p.items.find((x) => key(x.text) === key(text) && !x.done);
    if (dup) return dup;
    const item = { id: F.store.uid(), text, est: estimate(state, text).n, auto: true, at: Date.now(), done: false };
    p.items.push(item);
    F.store.save(state);
    return item;
  }

  const find = (state, id) => get(state).items.find((x) => x.id === id);
  const byTask = (state, text) => get(state).items.find((x) => !x.done && key(x.text) === key(text) && key(text));
  const next = (state, after) => {
    const items = get(state).items.filter((x) => !x.done && (!after || x.id !== after.id));
    return items[0] || null;
  };

  function setDone(state, id, done = true) {
    const x = find(state, id);
    if (!x) return;
    x.done = done;
    x.doneAt = done ? Date.now() : undefined;
    // le finite scendono in fondo, nell'ordine in cui le hai finite
    const items = get(state).items;
    items.splice(items.indexOf(x), 1);
    if (done) items.push(x);
    else items.splice(items.filter((i) => !i.done).length, 0, x);
    F.store.save(state);
  }

  function remove(state, id) {
    const p = get(state);
    p.items = p.items.filter((x) => x.id !== id);
    F.store.save(state);
  }

  function move(state, id, dir) {
    const items = get(state).items;
    const i = items.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= items.length || items[j].done !== items[i].done) return;
    [items[i], items[j]] = [items[j], items[i]];
    F.store.save(state);
  }

  /** Diventa la prossima: in cima alle attività aperte. */
  function toTop(state, id) {
    const items = get(state).items;
    const i = items.findIndex((x) => x.id === id);
    if (i <= 0) return;
    const [x] = items.splice(i, 1);
    items.unshift(x);
    F.store.save(state);
  }

  function setEst(state, id, n) {
    const x = find(state, id);
    if (!x) return;
    x.est = Math.max(1, Math.min(MAX, n));
    x.auto = false;
    F.store.save(state);
  }

  /** Focus che restano per finire la lista (almeno 1 per ogni attività aperta). */
  function remaining(state) {
    return get(state).items.filter((x) => !x.done)
      .reduce((n, x) => n + Math.max(1, x.est - spent(state, x)), 0);
  }

  /**
   * Quando finiresti la lista partendo adesso, con le pause del tuo ritmo.
   * @param {{focus:number, short:number, long:number, rounds:number}} d durate in minuti
   * @param {number} cycle focus già fatti nel ciclo in corso
   */
  function finishAt(state, d, cycle = 0) {
    const n = remaining(state);
    if (!n) return null;
    let mins = 0;
    let c = cycle;
    for (let i = 0; i < n; i++) {
      mins += d.focus;
      c++;
      if (i < n - 1) {
        if (c >= d.rounds) { mins += d.long; c = 0; } else mins += d.short;
      }
    }
    return { focus: n, minutes: mins, at: Date.now() + mins * 60000 };
  }

  F.plan = { MAX, get, add, estimate, spent, find, byTask, next, setDone, remove, move, toTop, setEst, remaining, finishAt };
})(window.Fokus);
