/**
 * Fokus — logica dell'interfaccia: collega timer, quadrante, ciclo di sessioni,
 * dialog, scorciatoie da tastiera, notifiche e statistiche.
 */
(function (F) {
  'use strict';

  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
  const pad = (n) => String(n).padStart(2, '0');
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  const RADIUS = 140;
  const CIRC = 2 * Math.PI * RADIUS;
  const CENTER = 170;
  const TICKS = 60;

  const state = F.store.load();
  const S = () => state.settings;

  const el = {
    body: document.body,
    time: $('#time'),
    modeLabel: $('#modeLabel'),
    endsAt: $('#endsAt'),
    ring: $('#ringProgress'),
    knob: $('#ringKnob'),
    ticks: $('#ticks'),
    top: $('#topProgress'),
    rounds: $('#rounds'),
    start: $('#startBtn'),
    startLabel: $('#startLabel'),
    task: $('#taskInput'),
    tip: $('#tip'),
    favicon: $('#favicon'),
    toast: $('#toast'),
    done: $('#doneDialog'),
    settings: $('#settingsDialog'),
    stats: $('#statsDialog'),
  };

  let mode = 'focus';
  let lastSecond = -1;
  let litTicks = -1;
  let tickEls = [];
  let wakeLock = null;
  let toastTimer = null;

  const timer = new F.Timer({ onTick: render, onComplete: complete });

  /* =====================================================================
     Rendering del quadrante
     ===================================================================== */

  function buildTicks() {
    const ns = 'http://www.w3.org/2000/svg';
    for (let i = 0; i < TICKS; i++) {
      const a = (i / TICKS) * Math.PI * 2 - Math.PI / 2;
      const major = i % 5 === 0;
      const r1 = major ? 150 : 155;
      const r2 = 163;
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', (CENTER + r1 * Math.cos(a)).toFixed(2));
      line.setAttribute('y1', (CENTER + r1 * Math.sin(a)).toFixed(2));
      line.setAttribute('x2', (CENTER + r2 * Math.cos(a)).toFixed(2));
      line.setAttribute('y2', (CENTER + r2 * Math.sin(a)).toFixed(2));
      line.setAttribute('class', major ? 'tick major' : 'tick');
      el.ticks.appendChild(line);
      tickEls.push(line);
    }
    el.ring.style.strokeDasharray = CIRC;
  }

  function fmt(totalSeconds) {
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return `${pad(m)}:${pad(s)}`;
  }

  function render(remaining, duration) {
    const frac = duration > 0 ? remaining / duration : 0;

    // Anello: mostra il tempo che RESTA, si svuota in senso antiorario verso le 12.
    el.ring.style.strokeDashoffset = CIRC * (1 - frac);
    const ang = frac * Math.PI * 2 - Math.PI / 2;
    el.knob.setAttribute('cx', (CENTER + RADIUS * Math.cos(ang)).toFixed(2));
    el.knob.setAttribute('cy', (CENTER + RADIUS * Math.sin(ang)).toFixed(2));
    el.knob.style.opacity = frac > 0.003 ? 1 : 0;

    const lit = Math.ceil(frac * TICKS);
    if (lit !== litTicks) {
      tickEls.forEach((t, i) => t.classList.toggle('on', i < lit));
      litTicks = lit;
    }

    el.top.style.width = `${(1 - frac) * 100}%`;
    el.body.classList.toggle('final-minute', timer.running && remaining > 0 && remaining < 60000);

    const secs = Math.ceil(remaining / 1000);
    if (secs !== lastSecond) {
      lastSecond = secs;
      const txt = fmt(secs);
      el.time.textContent = txt;
      const icon = timer.running ? '▶ ' : timer.started ? '❚❚ ' : '';
      document.title = `${icon}${txt} · ${F.MODES[mode].title} — Fokus`;
      updateEndsAt();
      drawFavicon(frac);
    }
  }

  function updateEndsAt() {
    if (timer.running && timer.endAt) {
      const d = new Date(timer.endAt);
      el.endsAt.textContent = `Finisce alle ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    } else if (timer.started && timer.remaining > 0) {
      el.endsAt.textContent = 'In pausa';
    } else {
      el.endsAt.textContent = `${Math.round(timer.duration / 60000)} minuti`;
    }
  }

  // Favicon dinamica: il progresso si vede anche dalla linguetta del browser.
  const favCanvas = document.createElement('canvas');
  favCanvas.width = favCanvas.height = 64;
  const fctx = favCanvas.getContext('2d');

  function drawFavicon(frac) {
    if (!fctx) return;
    const color = getComputedStyle(el.body).getPropertyValue('--a').trim() || '#8b5cf6';
    fctx.clearRect(0, 0, 64, 64);
    fctx.lineCap = 'round';
    fctx.lineWidth = 9;
    fctx.strokeStyle = 'rgba(128,128,140,.35)';
    fctx.beginPath(); fctx.arc(32, 32, 25, 0, Math.PI * 2); fctx.stroke();
    fctx.strokeStyle = color;
    fctx.beginPath(); fctx.arc(32, 32, 25, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); fctx.stroke();
    if (timer.running) {
      fctx.fillStyle = color;
      fctx.beginPath(); fctx.arc(32, 32, 8, 0, Math.PI * 2); fctx.fill();
    }
    el.favicon.type = 'image/png';
    el.favicon.href = favCanvas.toDataURL('image/png');
  }

  function renderRounds() {
    const n = S().rounds;
    const cycle = Math.min(state.cycle, n);
    let html = '';
    for (let i = 0; i < n; i++) {
      const cls = i < cycle ? 'done' : (i === cycle && mode === 'focus' ? 'current' : '');
      html += `<span class="round-dot ${cls}"></span>`;
    }
    const label = mode === 'focus'
      ? `Sessione ${Math.min(cycle + 1, n)} di ${n}`
      : `${cycle} di ${n} completate`;
    el.rounds.innerHTML = `${html}<span class="rounds-label">${label}</span>`;
  }

  function updateControls() {
    el.body.classList.toggle('running', timer.running);
    el.startLabel.textContent = timer.running ? 'Pausa' : (timer.started && timer.remaining > 0 ? 'Riprendi' : 'Inizia');
    lastSecond = -1;
    render(timer.remaining, timer.duration);
  }

  function setTip() {
    el.tip.style.opacity = 0;
    setTimeout(() => { el.tip.textContent = pick(F.TIPS[mode]); el.tip.style.opacity = 1; }, 200);
  }

  /* =====================================================================
     Flusso delle fasi
     ===================================================================== */

  const minutesFor = (m) => S()[m];

  function setMode(next, { autostart = false } = {}) {
    mode = next;
    el.body.dataset.mode = next;
    $$('.mode-tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.mode === next)));
    el.modeLabel.textContent = F.MODES[next].label;
    lastSecond = -1;
    timer.set(minutesFor(next) * 60000);
    renderRounds();
    setTip();
    if (autostart) start({ silent: true });
    else { updateControls(); releaseWakeLock(); persist(); }
  }

  function nextMode() {
    if (mode !== 'focus') return 'focus';
    return state.cycle >= S().rounds ? 'long' : 'short';
  }

  function start({ silent = false } = {}) {
    if (timer.remaining <= 0) timer.set(timer.duration);
    if (mode === 'focus' && !el.task.value.trim()) nudgeTask();
    F.sound.unlock();
    timer.start();
    if (!silent) F.sound.play('start', S());
    updateControls();
    requestWakeLock();
    persist();
  }

  function pause() {
    timer.pause();
    F.sound.play('pause', S());
    updateControls();
    releaseWakeLock();
    persist();
  }

  const toggle = () => (timer.running ? pause() : start());

  function reset() {
    timer.set(minutesFor(mode) * 60000);
    updateControls();
    releaseWakeLock();
    persist();
  }

  function skip() {
    if (timer.running) timer.pause();
    const was = mode;
    const next = nextMode();
    if (was === 'long') state.cycle = 0;
    setMode(next);
    toast(was === 'focus' ? 'Sessione saltata: non conta nelle statistiche.' : 'Pausa saltata. Si torna al lavoro!');
  }

  function complete() {
    const finished = mode;
    const minutes = Math.round(timer.duration / 60000);
    const task = el.task.value.trim();

    if (finished === 'focus') {
      F.store.record(state, minutes, task);
      state.cycle = Math.min(state.cycle + 1, S().rounds);
    }

    F.sound.play(finished === 'focus' ? 'focusEnd' : 'breakEnd', S());
    const next = nextMode();
    if (finished === 'long') state.cycle = 0;

    notify(finished, next, task);

    const auto = finished === 'focus' ? S().autoBreak : S().autoFocus;
    setMode(next, { autostart: auto });

    if (auto) {
      toast(finished === 'focus'
        ? `Ottimo lavoro! Pausa di ${minutesFor(next)} minuti.`
        : 'Pausa finita: si riparte!');
    } else {
      showDone(finished, next, minutes, task);
    }
  }

  function showDone(finished, next, minutes, task) {
    const title = $('#doneTitle');
    const text = $('#doneText');
    const primary = $('#donePrimary');
    const secondary = $('#doneSecondary');
    const taskTxt = task ? ` a «${task}»` : '';

    if (finished === 'focus') {
      title.textContent = next === 'long' ? 'Ciclo completato!' : 'Sessione completata!';
      text.textContent = next === 'long'
        ? `Hai chiuso ${S().rounds} sessioni di fila. Ti meriti una pausa lunga di ${minutesFor('long')} minuti: allontanati dallo schermo.`
        : `Hai dedicato ${minutes} minuti${taskTxt}. Ora stacca davvero per ${minutesFor(next)} minuti.`;
      primary.textContent = 'Inizia la pausa';
      secondary.textContent = 'Salta la pausa';
      secondary.onclick = () => { el.done.close(); if (next === 'long') state.cycle = 0; setMode('focus'); };
    } else {
      title.textContent = 'Pausa finita';
      text.textContent = `Pronto a ripartire? Prossima sessione: ${minutesFor('focus')} minuti${taskTxt}.`;
      primary.textContent = 'Inizia il focus';
      secondary.textContent = 'Più tardi';
      secondary.onclick = () => el.done.close();
    }
    primary.onclick = () => { el.done.close(); start(); };
    if (!el.done.open) el.done.showModal();
  }

  /** Dialog di conferma interno (al posto di window.confirm). Restituisce una Promise<boolean>. */
  function askConfirm(title, text, okLabel = 'Conferma') {
    const d = $('#confirmDialog');
    $('#confirmTitle').textContent = title;
    $('#confirmText').textContent = text;
    $('#confirmOk').textContent = okLabel;
    d.returnValue = '';
    d.showModal();
    return new Promise((resolve) => {
      d.addEventListener('close', () => resolve(d.returnValue === 'ok'), { once: true });
    });
  }

  function nudgeTask() {
    el.task.classList.remove('nudge');
    void el.task.offsetWidth; // riavvia l'animazione
    el.task.classList.add('nudge');
    toast('Suggerimento: scrivi su cosa ti stai concentrando.');
  }

  /* =====================================================================
     Servizi del browser: notifiche, wake lock, toast, persistenza
     ===================================================================== */

  function notify(finished, next, task) {
    if (!S().notify || !('Notification' in window) || Notification.permission !== 'granted') return;
    if (!document.hidden) return;
    const title = finished === 'focus' ? 'Sessione completata ✓' : 'Pausa finita';
    const body = finished === 'focus'
      ? `${task ? `«${task}» · ` : ''}Ora ${F.MODES[next].label.toLowerCase()} di ${minutesFor(next)} min.`
      : `Si riparte: ${minutesFor('focus')} minuti di focus.`;
    try { new Notification(title, { body, icon: 'assets/icon.svg', tag: 'fokus' }); } catch (_) { /* es. mobile */ }
  }

  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } catch (_) { /* non supportato o negato */ }
  }

  function releaseWakeLock() {
    if (wakeLock) wakeLock.release().catch(() => {});
    wakeLock = null;
  }

  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), 3200);
  }

  function persist() {
    state.task = el.task.value;
    state.timer = {
      mode,
      duration: timer.duration,
      remaining: timer.remaining,
      endAt: timer.running ? timer.endAt : null,
    };
    F.store.save(state);
  }

  function restore() {
    el.task.value = state.task || '';
    const t = state.timer;
    if (!t || !F.MODES[t.mode]) { setMode('focus'); return; }

    setMode(t.mode);
    // Ripristina solo se nel frattempo le durate non sono cambiate.
    if (t.duration !== minutesFor(t.mode) * 60000) return;

    if (t.endAt) {
      const left = t.endAt - Date.now();
      if (left > 0) {
        timer.restore(left, t.duration);
        timer.start();
        updateControls();
      } else {
        timer.restore(0, t.duration);
        complete(); // la fase è finita mentre la pagina era chiusa
      }
    } else if (t.remaining > 0 && t.remaining < t.duration) {
      timer.restore(t.remaining, t.duration);
      updateControls();
    }
  }

  /* =====================================================================
     Impostazioni
     ===================================================================== */

  function buildPresets() {
    $('#presets').innerHTML = F.PRESETS.map((p) => `
      <button type="button" class="preset" data-preset="${p.id}">
        <strong>${p.name}</strong>
        <span>${p.focus} · ${p.short} · ${p.long}</span>
      </button>`).join('');
  }

  function fillSettings() {
    const s = S();
    $$('[data-preset]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.preset === s.preset)));
    const preset = F.PRESETS.find((p) => p.id === s.preset);
    $('#presetHint').textContent = preset
      ? preset.hint
      : 'Ritmo personalizzato. Ricorda: la concentrazione media cala dopo 25–50 minuti, non esagerare.';
    $$('#settingsDialog [data-key]').forEach((input) => {
      const v = s[input.dataset.key];
      if (input.type === 'checkbox') input.checked = !!v;
      else input.value = v;
    });
  }

  function matchPreset(s) {
    const p = F.PRESETS.find((x) => x.focus === s.focus && x.short === s.short && x.long === s.long && x.rounds === s.rounds);
    return p ? p.id : 'custom';
  }

  function applySettings() {
    state.cycle = Math.min(state.cycle, S().rounds);
    if (timer.running || timer.started) {
      renderRounds();
      persist();
    } else {
      setMode(mode); // aggiorna subito la durata mostrata
    }
  }

  function bindSettings() {
    $('#presets').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-preset]');
      if (!btn) return;
      const p = F.PRESETS.find((x) => x.id === btn.dataset.preset);
      Object.assign(S(), { preset: p.id, focus: p.focus, short: p.short, long: p.long, rounds: p.rounds });
      fillSettings();
      applySettings();
      if (timer.started) toast('Le nuove durate valgono dalla prossima fase.');
    });

    $$('#settingsDialog [data-key]').forEach((input) => {
      input.addEventListener('change', async () => {
        const key = input.dataset.key;
        if (input.type === 'checkbox') {
          S()[key] = input.checked;
          if (key === 'notify' && input.checked) {
            const ok = await askNotificationPermission();
            if (!ok) { S().notify = false; input.checked = false; toast('Le notifiche sono bloccate dal browser.'); }
          }
          F.store.save(state);
          return;
        }
        if (key === 'volume') { S().volume = Number(input.value); F.store.save(state); return; }

        const min = Number(input.min), max = Number(input.max);
        let v = Math.round(Number(input.value));
        if (!Number.isFinite(v)) v = S()[key];
        v = Math.max(min, Math.min(max, v));
        input.value = v;
        S()[key] = v;
        S().preset = matchPreset(S());
        fillSettings();
        applySettings();
      });
    });

    $('#testSound').addEventListener('click', () => {
      F.sound.unlock();
      F.sound.play('focusEnd', { ...S(), sound: true });
    });
  }

  async function askNotificationPermission() {
    if (!('Notification' in window)) return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;
    try { return (await Notification.requestPermission()) === 'granted'; } catch (_) { return false; }
  }

  /* =====================================================================
     Statistiche
     ===================================================================== */

  function renderStats() {
    const today = state.stats[F.store.dayKey()] || { sessions: 0, minutes: 0, tasks: [] };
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
    today.tasks.forEach(({ t, m }) => { byTask[t] = (byTask[t] || 0) + m; });
    const rows = Object.entries(byTask).sort((a, b) => b[1] - a[1]);
    $('#taskList').innerHTML = rows.length
      ? rows.map(([t, m]) => `<li><span>${escapeHtml(t)}</span><span>${m} min</span></li>`).join('')
      : '<li class="empty">Nessuna sessione completata oggi. Il primo cerchio è il più difficile!</li>';
  }

  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* =====================================================================
     Modalità zen
     ===================================================================== */

  function setZen(on) {
    el.body.classList.toggle('zen', on);
    try {
      if (on && document.fullscreenEnabled && !document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else if (!on && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    } catch (_) { /* fullscreen non disponibile */ }
  }

  /* =====================================================================
     Eventi
     ===================================================================== */

  function bindEvents() {
    el.start.addEventListener('click', toggle);
    $('#resetBtn').addEventListener('click', reset);
    $('#skipBtn').addEventListener('click', skip);
    $('#zenBtn').addEventListener('click', () => setZen(!el.body.classList.contains('zen')));

    $$('.mode-tab').forEach((tab) => tab.addEventListener('click', async () => {
      const target = tab.dataset.mode;
      if (target === mode) return;
      if (timer.started && timer.remaining > 0) {
        const ok = await askConfirm('Interrompere la fase?', 'Il tempo trascorso andrà perso e non conterà nelle statistiche.', 'Interrompi');
        if (!ok) return;
      }
      setMode(target);
    }));

    el.task.addEventListener('input', () => { state.task = el.task.value; F.store.save(state); });

    $('#settingsBtn').addEventListener('click', () => { fillSettings(); el.settings.showModal(); });
    $('#statsBtn').addEventListener('click', () => { renderStats(); el.stats.showModal(); });
    $('#resetStats').addEventListener('click', async () => {
      el.stats.close();
      const ok = await askConfirm('Azzerare le statistiche?', 'Tutte le sessioni registrate verranno cancellate. Non si può annullare.', 'Azzera');
      if (ok) { state.stats = {}; F.store.save(state); }
      renderStats();
      el.stats.showModal();
    });

    // Clic sullo sfondo scuro chiude i dialog
    [el.settings, el.stats, el.done, $('#confirmDialog')].forEach((d) => d.addEventListener('click', (e) => {
      if (e.target === d) d.close();
    }));

    document.addEventListener('keydown', (e) => {
      if (e.target.matches('input, textarea')) {
        if (e.key === 'Enter' || e.key === 'Escape') e.target.blur();
        return;
      }
      if ($('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.closest('button') && (e.key === ' ' || e.key === 'Enter')) return;

      switch (e.key.toLowerCase()) {
        case ' ': e.preventDefault(); toggle(); break;
        case 'r': reset(); break;
        case 's': skip(); break;
        case 'z': setZen(!el.body.classList.contains('zen')); break;
        case 'escape': if (el.body.classList.contains('zen')) setZen(false); break;
        case '1': case '2': case '3': {
          const m = ['focus', 'short', 'long'][Number(e.key) - 1];
          $(`.mode-tab[data-mode="${m}"]`).click();
          break;
        }
        default:
      }
    });

    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && el.body.classList.contains('zen')) el.body.classList.remove('zen');
    });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && timer.running) requestWakeLock();
    });

    window.addEventListener('pagehide', persist);
  }

  /* =====================================================================
     Avvio
     ===================================================================== */

  buildTicks();
  buildPresets();
  bindEvents();
  bindSettings();
  restore();
})(window.Fokus);
