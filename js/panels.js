/**
 * Fokus — viste della finestra "I tuoi progressi": oggi, storico, il tuo ritmo.
 * Funzioni pure di rendering: ricevono lo stato e scrivono HTML.
 */
(function (F) {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const pad = (n) => String(n).padStart(2, '0');
  const hhmm = (ts) => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const pct = (x) => `${Math.round(x * 100)}%`;
  const DAYS = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
  const DAYS_LONG = ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'];
  const OUTCOME = {
    done: ['✓', 'Obiettivo raggiunto'],
    partial: ['<svg viewBox="0 0 16 16" class="half" aria-hidden="true"><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 1.8a6.2 6.2 0 0 1 0 12.4z" fill="currentColor"/></svg>', 'Obiettivo raggiunto in parte'],
    no: ['✕', 'Obiettivo non raggiunto'],
  };

  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ---------- Oggi ---------- */

  function overview(state) {
    const today = F.store.day(state);
    $('#statSessions').textContent = today.sessions;
    $('#statMinutes').textContent = today.minutes;
    $('#statStreak').textContent = F.store.streak(state);

    const days = F.store.lastDays(state, 7);
    const max = Math.max(60, ...days.map((d) => d.minutes));
    const fmtDay = new Intl.DateTimeFormat('it-IT', { weekday: 'short' });
    $('#week').innerHTML = days.map((d) => `
      <div class="day ${d.minutes ? 'has' : ''} ${d.today ? 'today' : ''}" title="${d.minutes} min · ${d.sessions} sessioni">
        <i style="height:${Math.max(3, (d.minutes / max) * 100)}%"></i>
        <small>${d.today ? 'oggi' : fmtDay.format(d.date).replace('.', '')}</small>
      </div>`).join('');

    const byTask = {};
    today.list.forEach(({ task, actual }) => { byTask[task] = (byTask[task] || 0) + actual; });
    const rows = Object.entries(byTask).sort((a, b) => b[1] - a[1]);
    $('#taskList').innerHTML = rows.length
      ? rows.map(([t, m]) => `<li><span>${escapeHtml(t)}</span><span>${m} min</span></li>`).join('')
      : '<li class="empty">Nessuna sessione completata oggi. Il primo cerchio è il più difficile!</li>';

    project(state, today);
  }

  /* ---------- Progetto principale e controlli ---------- */

  function project(state, today) {
    const name = (state.settings.mainProject || '').trim();
    const { checks } = F.insights.habits(state);
    const asked = checks.ok + checks.off + checks.missed;
    const box = $('#projectStats');
    box.hidden = !name && !asked;
    if (box.hidden) return;

    const mins = today.list.filter((e) => e.onProject === true).reduce((s, e) => s + e.actual, 0);
    $('#projectName').textContent = name ? `«${name}»` : '';
    $('#projectGrid').innerHTML = `
      <div class="stat"><b>${name ? mins : '–'}</b><span>minuti sul progetto oggi</span></div>
      <div class="stat"><b>${name && today.minutes ? pct(mins / today.minutes) : '–'}</b><span>del focus di oggi</span></div>
      <div class="stat"><b>${asked ? pct(checks.ok / asked) : '–'}</b><span>«ci sono» ai controlli (30 giorni)</span></div>`;

    let hint;
    if (!asked) hint = 'Durante il focus Fokus ti chiederà, ogni tanto, se sei ancora sul compito.';
    else {
      hint = `Su ${asked} ${asked === 1 ? 'controllo' : 'controlli'}: ${checks.ok} sul pezzo, ${checks.off} ${checks.off === 1 ? 'distrazione' : 'distrazioni'}, ${checks.missed} senza risposta.`;
      if (checks.off + checks.missed > checks.ok) hint += ' Prova sessioni più brevi o chiudi le app che ti distraggono prima di iniziare.';
    }
    if (!name) hint += ' Imposta un progetto principale per vedere quanto tempo gli dedichi.';
    $('#projectHint').textContent = hint;
  }

  /* ---------- Storico ---------- */

  function projectMeta(e) {
    if (!e.project || typeof e.onProject !== 'boolean') return '';
    return e.onProject
      ? ` · <span class="h-project">◆ ${escapeHtml(e.project)}</span>`
      : ' · fuori progetto';
  }

  function checksMeta(e) {
    const c = e.checks;
    const n = c ? (c.ok || 0) + (c.off || 0) + (c.missed || 0) : 0;
    if (!n) return '';
    return ` · <span title="${c.ok || 0} sul pezzo, ${c.off || 0} distrazioni, ${c.missed || 0} senza risposta">controlli ${c.ok || 0}/${n}</span>`;
  }

  /** Le risposte ai controlli: minuto, esito e cosa stavi facendo. */
  function checksLog(e) {
    const log = e.checks && e.checks.log;
    if (!log || !log.length) return '';
    const mark = { ok: '✓', off: '✕', missed: '…' };
    const word = { ok: '', off: 'distratto', missed: 'nessuna risposta' };
    return `<span class="h-checks">${log.map((x) => `<span class="${x.a}"><b>${x.m}′ ${mark[x.a] || ''}</b> ${escapeHtml(x.t || word[x.a] || '')}</span>`).join('')}</span>`;
  }

  /** Disegna lo storico filtrato. Restituisce true se ci sono altre voci da mostrare. */
  function history(state, query = '', limit = 60) {
    const q = query.trim().toLowerCase();
    const all = [...state.history].reverse().filter((e) => !q
      || [e.task, e.intention, e.note].some((x) => (x || '').toLowerCase().includes(q)));
    const list = all.slice(0, limit);

    if (!list.length) {
      $('#historyList').innerHTML = `<p class="empty-msg">${q ? 'Nessuna sessione trovata.' : 'Lo storico è vuoto: completa la prima sessione di focus.'}</p>`;
      return false;
    }

    const fmtDay = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
    const todayKey = F.store.dayKey();
    let html = '';
    let lastKey = '';
    list.forEach((e) => {
      const key = F.store.dayKey(e.end);
      if (key !== lastKey) {
        const done = all.filter((x) => x.completed && F.store.dayKey(x.end) === key);
        const mins = done.reduce((s, x) => s + x.actual, 0);
        html += `${lastKey ? '</ul>' : ''}<h4 class="h-day"><span>${key === todayKey ? 'Oggi' : fmtDay.format(new Date(e.end))}</span><small>${done.length} ${done.length === 1 ? 'sessione' : 'sessioni'} · ${mins} min</small></h4><ul class="h-list">`;
        lastKey = key;
      }
      const o = OUTCOME[e.outcome];
      const status = e.completed
        ? `${e.actual} min`
        : `interrotta dopo ${e.actual} di ${e.planned} min`;
      html += `
        <li class="h-item ${e.completed ? '' : 'interrupted'}">
          <div class="h-time">${hhmm(e.start)}</div>
          <div class="h-main">
            <strong>${escapeHtml(e.task)}</strong>
            ${e.intention ? `<span class="h-intent">◎ ${escapeHtml(e.intention)}</span>` : ''}
            ${e.note ? `<span class="h-note">↪ ${escapeHtml(e.note)}</span>` : ''}
            <span class="h-meta">${status}${e.pauses ? ` · ${e.pauses} ${e.pauses === 1 ? 'pausa' : 'pause'}` : ''}${e.distractions ? ` · ${e.distractions} ${e.distractions === 1 ? 'distrazione' : 'distrazioni'}` : ''}${projectMeta(e)}${checksMeta(e)}</span>
            ${checksLog(e)}
          </div>
          ${o ? `<span class="h-outcome ${e.outcome}" title="${o[1]}">${o[0]}</span>` : ''}
        </li>`;
    });
    $('#historyList').innerHTML = `${html}</ul>`;
    return all.length > limit;
  }

  /* ---------- Il tuo ritmo ---------- */

  function rhythm(state, current) {
    const rows = F.insights.rhythm(state);
    const nowBand = F.insights.bandOf(Date.now());
    $('#rhythmList').innerHTML = rows.map((r) => {
      const isNow = r.band.id === nowBand ? '<em class="now">adesso</em>' : '';
      if (!r.suggest) {
        return `<div class="r-row muted"><div><strong>${r.band.label} ${isNow}</strong>
          <small>Servono ancora ${4 - r.n} ${4 - r.n === 1 ? 'sessione' : 'sessioni'} in questa fascia per un consiglio.</small></div></div>`;
      }
      const using = current === r.suggest;
      return `<div class="r-row"><div><strong>${r.band.label} ${isNow}</strong>
          <small>${r.reason} Tieni ${pct(r.rate)} di ${r.n} sessioni.</small></div>
          <button type="button" class="chip r-use" data-minutes="${r.suggest}" ${using ? 'aria-pressed="true"' : ''}>${r.suggest} min</button></div>`;
    }).join('');

    // Mappa dell'energia
    const { grid, max, best } = F.insights.heatmap(state);
    let html = '<span></span>';
    for (let h = 0; h < 24; h++) html += `<span class="hm-h">${h % 3 === 0 ? h : ''}</span>`;
    grid.forEach((row, wd) => {
      html += `<span class="hm-d">${DAYS[wd]}</span>`;
      row.forEach((m, h) => {
        const v = max ? m / max : 0;
        html += `<i style="--v:${v.toFixed(3)}" class="${m ? 'on' : ''}" title="${DAYS_LONG[wd]} ${pad(h)}:00 · ${m} min"></i>`;
      });
    });
    $('#heatmap').innerHTML = html;
    $('#heatBest').textContent = best
      ? `Il tuo momento migliore: il ${DAYS_LONG[best.wd]} tra le ${best.h} e le ${best.h + 2}. Tienilo per il lavoro più difficile.`
      : 'La mappa si riempie con le sessioni completate: più ne fai, più diventa precisa.';

    // Abitudini
    const h = F.insights.habits(state);
    const rated = h.rated || 1;
    $('#habits').innerHTML = `
      <div class="stat"><b>${h.rated ? pct(h.done / rated) : '–'}</b><span>obiettivi raggiunti${h.rated ? ` (+${pct(h.partial / rated)} in parte)` : ''}</span></div>
      <div class="stat"><b>${h.sessions ? h.perSession.toFixed(1) : '–'}</b><span>distrazioni per sessione</span></div>
      <div class="stat"><b>${h.sessions ? pct(h.clean) : '–'}</b><span>sessioni senza distrazioni</span></div>`;
  }

  F.panels = { overview, history, rhythm, escapeHtml };
})(window.Fokus);
