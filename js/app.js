/**
 * Fokus — logica dell'interfaccia: collega timer, quadrante, ciclo di sessioni,
 * storico, distrazioni, revisione di fine sessione, pausa attiva, suoni
 * d'ambiente, sessioni condivise, backup e sincronizzazione con GitHub.
 */
(function (F) {
  'use strict';

  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
  const pad = (n) => String(n).padStart(2, '0');
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const esc = (s) => F.panels.escapeHtml(s);
  const min = (n) => `${n} ${n === 1 ? 'minuto' : 'minuti'}`;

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
    intent: $('#intentInput'),
    resume: $('#resume'),
    resumeText: $('#resumeText'),
    goal: $('#goal'),
    goalBar: $('#goalBar'),
    goalText: $('#goalText'),
    distractCount: $('#distractCount'),
    routine: $('#routine'),
    routineList: $('#routineList'),
    routineSub: $('#routineSub'),
    inbox: $('#inbox'),
    inboxList: $('#inboxList'),
    inboxCount: $('#inboxCount'),
    tip: $('#tip'),
    favicon: $('#favicon'),
    toast: $('#toast'),
    review: $('#review'),
    note: $('#noteInput'),
    done: $('#doneDialog'),
    settings: $('#settingsDialog'),
    stats: $('#statsDialog'),
    distract: $('#distractDialog'),
    ambient: $('#ambientDialog'),
    together: $('#togetherDialog'),
    checkin: $('#checkinDialog'),
    checkChip: $('#checkChip'),
    project: $('#projectChip'),
  };

  let mode = 'focus';
  let lastSecond = -1;
  let litTicks = -1;
  const tickEls = [];
  let wakeLock = null;
  let toastTimer = null;
  let adaptiveFocus = null;   // durata calcolata dal ritmo adattivo
  let routineSteps = [];
  let reviewId = null;        // sessione in revisione nel dialog di fine focus
  let reviewOutcome = null;
  let ambientPreview = false; // la finestra dei suoni è aperta: si sente subito
  let historyLimit = 60;
  let syncTimer = null;

  const timer = new F.Timer({ onTick: render, onComplete: complete });

  /* =====================================================================
     Durate: impostazioni, ritmo adattivo o sessione condivisa
     ===================================================================== */

  function durations() {
    if (state.together) return state.together;
    const s = S();
    if (s.adaptive && adaptiveFocus) {
      return { focus: adaptiveFocus, short: Math.max(3, Math.round(adaptiveFocus / 5)), long: s.long, rounds: s.rounds };
    }
    return s;
  }
  const minutesFor = (m) => durations()[m];
  const rounds = () => durations().rounds;

  function refreshAdaptive() {
    const r = S().adaptive ? F.insights.suggestionNow(state) : null;
    adaptiveFocus = r ? r.suggest : null;
  }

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

    const elapsedS = Math.max(0, (duration - remaining) / 1000);
    F.dials.render(dialStyle(), frac, elapsedS);
    F.fx.update(dialStyle(), frac, elapsedS);
    F.gl.update(dialStyle(), frac, elapsedS);

    el.top.style.width = `${(1 - frac) * 100}%`;
    maybeCheckin();
    el.body.classList.toggle('final-minute', timer.running && remaining > 0 && remaining < 60000);
    // Negli ultimi 30 s di pausa ricompare la nota "riparti da".
    el.body.classList.toggle('resume-soon', mode !== 'focus' && timer.running && remaining > 0 && remaining < 30000);

    const secs = Math.ceil(remaining / 1000);
    if (secs !== lastSecond) {
      lastSecond = secs;
      const txt = fmt(secs);
      el.time.textContent = txt;
      const icon = timer.running ? '▶ ' : timer.started ? '❚❚ ' : '';
      document.title = `${checkin ? '❓ Ci sei? · ' : ''}${icon}${txt} · ${F.MODES[mode].title} — Fokus`;
      updateEndsAt();
      drawFavicon(frac);
      updateRoutine(remaining, duration);
    }
  }

  function updateEndsAt() {
    if (timer.running && timer.endAt) {
      const d = new Date(timer.endAt);
      el.endsAt.textContent = `Finisce alle ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    } else if (timer.started && timer.remaining > 0) {
      el.endsAt.textContent = 'In pausa';
    } else {
      const adaptive = mode === 'focus' && !state.together && S().adaptive && adaptiveFocus;
      el.endsAt.textContent = `${min(Math.round(timer.duration / 60000))}${adaptive ? ' · su misura' : ''}`;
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
    const n = rounds();
    const cycle = Math.min(state.cycle, n);
    let html = '';
    for (let i = 0; i < n; i++) {
      const cls = i < cycle ? 'done' : (i === cycle && mode === 'focus' ? 'current' : '');
      html += `<span class="round-dot ${cls}"></span>`;
    }
    const label = mode === 'focus'
      ? `Sessione ${Math.min(cycle + 1, n)} di ${n}`
      : `${cycle} di ${n} completate`;
    el.rounds.innerHTML = `${html}<span class="rounds-label">${state.together ? 'Insieme · ' : ''}${label}</span>`;
  }

  function renderGoal() {
    const goal = S().dailyGoal;
    el.goal.hidden = !goal;
    if (!goal) return;
    const n = F.store.day(state).sessions;
    el.goalBar.style.width = `${Math.min(100, (n / goal) * 100)}%`;
    el.goalText.textContent = n >= goal ? `Obiettivo di oggi raggiunto: ${n} di ${goal} ✓` : `Oggi ${n} di ${goal} sessioni`;
    el.goal.classList.toggle('reached', n >= goal);
  }

  function renderResume() {
    el.resume.hidden = !state.resume;
    if (state.resume) {
      el.resumeText.textContent = state.resume.text;
      el.resume.title = state.resume.task ? `Nota lasciata su «${state.resume.task}»` : '';
    }
  }

  function renderDistract() {
    const n = (mode === 'focus' && state.current) ? state.current.distractions : 0;
    el.distractCount.hidden = !n;
    el.distractCount.textContent = n;
  }

  function updateControls() {
    el.body.classList.toggle('running', timer.running);
    el.startLabel.textContent = timer.running ? 'Pausa' : (timer.started && timer.remaining > 0 ? 'Riprendi' : 'Inizia');
    lastSecond = -1;
    render(timer.remaining, timer.duration);
    renderInbox();
    updateAmbient();
  }

  function setTip() {
    el.tip.style.opacity = 0;
    setTimeout(() => { el.tip.textContent = pick(F.TIPS[mode]); el.tip.style.opacity = 1; }, 200);
  }

  /* =====================================================================
     Pausa attiva
     ===================================================================== */

  const fmtDur = (s) => (s < 60 ? `${s} s` : `${Math.round(s / 60)} min`);

  function buildRoutine() {
    if (mode === 'focus') { routineSteps = []; el.routine.hidden = true; return; }
    const sitting = F.insights.sittingMinutes(state);
    routineSteps = F.insights.routine(minutesFor(mode), sitting, mode === 'long');
    el.routineSub.textContent = sitting ? `dopo ${sitting} min di lavoro` : '';
    el.routineList.innerHTML = routineSteps.map((s) => `<li><span>${esc(s.text)}</span><small>${fmtDur(s.s)}</small></li>`).join('');
    el.routine.hidden = !routineSteps.length;
  }

  function updateRoutine(remaining, duration) {
    if (!routineSteps.length) return;
    const elapsed = (duration - remaining) / 1000;
    let current = -1;
    if (timer.started) routineSteps.forEach((s, i) => { if (elapsed >= s.from) current = i; });
    $$('li', el.routineList).forEach((li, i) => {
      li.classList.toggle('done', i < current);
      li.classList.toggle('current', i === current && timer.running);
    });
  }

  /* =====================================================================
     Flusso delle fasi
     ===================================================================== */

  /** Aggiorna l'interfaccia per una fase, senza toccare il timer. */
  function applyMode(next) {
    mode = next;
    el.body.dataset.mode = next;
    $$('.mode-tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.mode === next)));
    el.modeLabel.textContent = F.MODES[next].label;
    lastSecond = -1;
    renderRounds();
    setTip();
    buildRoutine();
    renderDistract();
    renderCheckChip();
  }

  function setMode(next, { autostart = false } = {}) {
    if (next === 'focus') refreshAdaptive();
    applyMode(next);
    timer.set(minutesFor(next) * 60000);
    if (autostart) start({ silent: true });
    else { updateControls(); releaseWakeLock(); persist(); }
  }

  function nextMode() {
    if (mode !== 'focus') return 'focus';
    return state.cycle >= rounds() ? 'long' : 'short';
  }

  function newSession(startAt = Date.now()) {
    state.current = { id: F.store.uid(), start: startAt, pauses: 0, distractions: 0 };
  }

  function start({ silent = false } = {}) {
    if (timer.remaining <= 0) timer.set(timer.duration);
    if (mode === 'focus') {
      if (!el.task.value.trim()) nudgeTask();
      else if (S().checkins && !el.intent.value.trim() && !state.current) toast('Scrivi anche l’obiettivo: i controlli ti chiederanno se ci stai lavorando.');
      if (!state.current) newSession();
    }
    F.sound.unlock();
    timer.start();
    if (!silent) F.sound.play('start', S());
    updateControls();
    requestWakeLock();
    persist();
  }

  function pause() {
    timer.pause();
    if (mode === 'focus' && state.current) state.current.pauses += 1;
    F.sound.play('pause', S());
    updateControls();
    releaseWakeLock();
    persist();
  }

  function lockedTogether() {
    if (!state.together) return false;
    toast('Sessione condivisa: il ritmo è uguale per tutti. Esci da «Insieme» per gestirlo da solo.');
    return true;
  }

  let starting = false;
  const toggle = async () => {
    if (lockedTogether() || starting) return;
    if (timer.running) { pause(); return; }
    if (mode === 'focus' && !timer.started) {
      starting = true;
      try {
        await askCheckinPermission();
        await askProject();
      } finally { starting = false; }
    }
    start();
  };

  /* ---------- Spostare il tempo: ±minuti e trascinamento del quadrante ---------- */

  const MAX_MS = 180 * 60000;

  function announceTime() {
    const m = Math.ceil(timer.remaining / 60000);
    const d = new Date(Date.now() + timer.remaining);
    toast(timer.running
      ? `Mancano ${min(m)} · finisce alle ${pad(d.getHours())}:${pad(d.getMinutes())}`
      : `Mancano ${min(m)}`);
  }

  /** Aggiunge (delta > 0) o toglie minuti alla fase, anche mentre scorre. */
  function adjustTime(deltaMin) {
    if (lockedTogether()) return;
    const delta = deltaMin * 60000;
    if (!timer.started && !timer.running) {
      // Fase non ancora iniziata: cambia semplicemente la durata.
      const ms = Math.max(60000, Math.min(MAX_MS, Math.round((timer.remaining + delta) / 60000) * 60000));
      timer.set(ms);
    } else {
      const ms = Math.max(0, Math.min(MAX_MS, timer.remaining + delta));
      timer.setRemaining(ms);
      if (ms === 0 && !timer.running) { complete(); return; }
    }
    lastSecond = -1;
    render(timer.remaining, timer.duration);
    updateControls();
    persist();
    if (timer.remaining > 0) announceTime();
  }

  /**
   * Il quadrante risponde alle dita.
   * - Un tocco (o un dito che scorre) fa reagire la grafica: il liquido si increspa,
   *   i petali ondeggiano, le orbite accelerano… (fx.js, dials.js, gl.js).
   * - Il tempo si sposta solo dopo un DOPPIO tocco sul quadrante: si entra in
   *   «modifica del tempo» e si trascina l'anello. Si esce con un altro doppio
   *   tocco, con Esc, toccando fuori o dopo qualche secondo senza toccare nulla.
   *   Così non si aggiunge o toglie tempo per sbaglio.
   */
  const EDIT_IDLE_MS = 6000;
  const DOUBLE_MS = 380;

  function bindDialDrag() {
    const svg = $('.ring');
    let drag = null, stir = null, edit = false, editTimer = null, lastTap = null, press = null;

    const local = (e) => {
      const r = svg.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * 340;
      const y = ((e.clientY - r.top) / r.height) * 340;
      let deg = Math.atan2(x - CENTER, -(y - CENTER)) * 180 / Math.PI;
      if (deg < 0) deg += 360;
      return { x, y, f: deg / 360, dist: Math.hypot(x - CENTER, y - CENTER) };
    };
    const onRing = (p) => p.dist >= 100 && p.dist <= 185;

    const poke = (p, kind, vx = 0, vy = 0) => {
      const style = dialStyle();
      F.fx.poke(style, p.x, p.y, kind, vx, vy);
      F.dials.poke(style, p.x, p.y, kind, vx, vy);
      F.gl.poke(style, p.x, p.y, kind, vx, vy);
    };

    const armEdit = () => {
      clearTimeout(editTimer);
      editTimer = setTimeout(() => { if (!drag) setEdit(false); }, EDIT_IDLE_MS);
    };

    function setEdit(on) {
      if (on === edit) return;
      if (on && state.together) { lockedTogether(); return; }
      edit = on;
      el.body.classList.toggle('time-edit', on);
      svg.classList.remove('grab');
      clearTimeout(editTimer);
      if (on) {
        armEdit();
        toast('Modifica del tempo: trascina l’anello. Doppio tocco, Esc o un tocco fuori per finire.');
      } else {
        if (drag) endDrag();
        toast('Tempo confermato.');
      }
    }

    const apply = (f) => {
      const scale = drag.scale;
      const ms = Math.max(60000, Math.min(scale, Math.round((f * scale) / 60000) * 60000));
      if (ms !== timer.remaining) timer.setRemaining(ms);
    };

    svg.addEventListener('pointerdown', (e) => {
      const p = local(e);
      if (p.dist > 185) return;
      e.preventDefault();
      const now = performance.now();
      press = { id: e.pointerId, t: now, x: p.x, y: p.y, far: false };
      svg.setPointerCapture(e.pointerId);
      if (edit && onRing(p)) {
        // In modifica: il tempo segue il dito solo quando si muove davvero.
        clearTimeout(editTimer);
        drag = { id: e.pointerId, last: p.f, scale: timer.duration, x: p.x, y: p.y, moved: false };
        return;
      }
      stir = { id: e.pointerId, x: p.x, y: p.y, t: now };
      poke(p, 'tap');
    });

    svg.addEventListener('pointermove', (e) => {
      const p = local(e);
      if (press && e.pointerId === press.id && Math.hypot(p.x - press.x, p.y - press.y) > 10) press.far = true;
      if (drag && e.pointerId === drag.id) {
        if (!drag.moved) {
          if (Math.hypot(p.x - drag.x, p.y - drag.y) < 4) return;
          drag.moved = true;
          el.body.classList.add('dragging-dial');
        }
        let v = p.f;
        // Niente salti oltre le 12: ci si ferma a pieno o a vuoto.
        if (drag.last > 0.75 && p.f < 0.25) v = 1;
        else if (drag.last < 0.25 && p.f > 0.75) v = 0;
        else drag.last = p.f;
        apply(v);
        return;
      }
      if (stir && e.pointerId === stir.id) {
        const now = performance.now();
        const dt = Math.max(8, now - stir.t) / 1000;
        const vx = (p.x - stir.x) / dt, vy = (p.y - stir.y) / dt;
        if (Math.hypot(p.x - stir.x, p.y - stir.y) > 3 && p.dist <= 185) {
          poke(p, 'move', vx, vy);
          stir.x = p.x; stir.y = p.y; stir.t = now;
        }
        return;
      }
      svg.classList.toggle('grab', edit && onRing(p));
    });

    function endDrag() {
      const moved = drag && drag.moved;
      drag = null;
      el.body.classList.remove('dragging-dial');
      if (moved) {
        updateControls();
        persist();
        announceTime();
      }
      if (edit) armEdit();
    }

    // Doppio tocco = due tocchi brevi e fermi, vicini nel tempo e nello spazio.
    // Un tocco seguito da un dito che scorre (per giocare con la grafica) non conta.
    function tapUp(e) {
      if (!press || e.pointerId !== press.id) return false;
      const now = performance.now();
      const tap = !press.far && now - press.t < 300;
      const double = tap && lastTap && press.t - lastTap.t < DOUBLE_MS && Math.hypot(press.x - lastTap.x, press.y - lastTap.y) < 40;
      lastTap = tap && !double ? { t: now, x: press.x, y: press.y } : null;
      press = null;
      return double;
    }

    const end = (e) => {
      const double = e.type === 'pointerup' && tapUp(e);
      if (e.type !== 'pointerup' && press && e.pointerId === press.id) press = null;
      if (stir && e.pointerId === stir.id) stir = null;
      if (drag && e.pointerId === drag.id) endDrag();
      if (double) setEdit(!edit);
    };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    svg.addEventListener('pointerleave', () => { if (!drag) svg.classList.remove('grab'); });
    svg.addEventListener('dblclick', (e) => e.preventDefault());

    // Un tocco fuori dal quadrante, o Esc, conferma il tempo.
    document.addEventListener('pointerdown', (e) => {
      if (edit && !svg.contains(e.target)) setEdit(false);
    }, true);
    document.addEventListener('keydown', (e) => {
      if (edit && e.key === 'Escape') { e.stopImmediatePropagation(); setEdit(false); }
    }, true);
    F.dialEdit = { set: setEdit, get on() { return edit; } };
  }

  /* ---------- Installazione come app (PWA) ----------
   * Il pulsante compare solo quando il browser offre l'installazione
   * (beforeinstallprompt) o su iPhone/iPad in Safari, e mai se Fokus
   * è già aperta come app installata.
   */
  function bindInstall() {
    const btn = $('#installBtn');
    let deferred = null;
    const standalone = () => ['standalone', 'window-controls-overlay', 'fullscreen', 'minimal-ui']
      .some((m) => window.matchMedia && matchMedia(`(display-mode: ${m})`).matches) || navigator.standalone === true;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const show = (on) => { btn.hidden = !on || standalone(); };

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();          // niente banner automatico: decide l'utente
      deferred = e;
      show(true);
    });
    window.addEventListener('appinstalled', () => {
      deferred = null;
      show(false);
      toast('Fokus è installata: la trovi tra le tue app.');
    });
    btn.addEventListener('click', async () => {
      if (deferred) {
        const e = deferred;
        deferred = null;
        show(false);
        e.prompt();
        try {
          const { outcome } = await e.userChoice;
          if (outcome !== 'accepted') toast('Puoi installarla quando vuoi dal menu del browser.');
        } catch (_) { /* ignorato */ }
      } else if (ios) {
        toast('In Safari tocca Condividi, poi «Aggiungi alla schermata Home».');
      }
    });
    // Safari su iOS non ha beforeinstallprompt: lì mostriamo le istruzioni.
    if (ios && !standalone()) show(true);
    // Se l'app viene aperta come finestra installata, il pulsante sparisce.
    if (window.matchMedia) matchMedia('(display-mode: standalone)').addEventListener?.('change', () => show(!!deferred || ios));
  }

  /* ---------- Tutto in una schermata ----------
   * Al 100% di zoom la pagina deve stare nella finestra senza barra di scorrimento:
   * il quadrante si adatta all'altezza libera e, solo se non basta, si nascondono
   * per gradi gli elementi accessori (scorciatoie, consiglio, etichette).
   * Se si ingrandisce molto (zoom) e non c'è più spazio, torna lo scorrimento.
   */
  const FIT_LEVELS = 4;      // 0 = tutto visibile … 3 = più compatto
  const DIAL_COMFORT = 360;  // sotto questa misura conviene togliere gli accessori
  const DIAL_MIN = 160;
  let fitQueued = false;

  function fitLayout() {
    fitQueued = false;
    const dial = $('.dial');
    const root = document.documentElement;
    dial.style.transition = 'none';
    let width = 0;
    for (let level = 0; level < FIT_LEVELS; level++) {
      el.body.dataset.fit = String(level);
      dial.style.width = '';
      const natural = dial.getBoundingClientRect().width;
      const over = root.scrollHeight - window.innerHeight;
      width = over > 0 ? natural - over - 2 : natural;
      if (width >= Math.min(DIAL_COMFORT, natural)) break;
    }
    dial.style.width = `${Math.max(DIAL_MIN, Math.floor(width))}px`;
    requestAnimationFrame(() => { dial.style.transition = ''; });
  }

  function queueFit() {
    if (fitQueued) return;
    fitQueued = true;
    requestAnimationFrame(fitLayout);
  }

  function bindFit() {
    window.addEventListener('resize', queueFit);
    // Pannelli che compaiono o spariscono (pausa attiva, taccuino, nota, obiettivo…)
    new MutationObserver(queueFit).observe($('main'), {
      subtree: true, attributes: true, attributeFilter: ['hidden'], childList: true,
    });
    new MutationObserver(queueFit).observe(el.body, { attributes: true, attributeFilter: ['class', 'data-mode'] });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(queueFit);
    fitLayout();
  }

  function reset() {
    if (lockedTogether()) return;
    abandonFocus();
    timer.set(minutesFor(mode) * 60000);
    updateControls();
    releaseWakeLock();
    persist();
  }

  function skip() {
    if (lockedTogether()) return;
    if (timer.running) timer.pause();
    const was = mode;
    abandonFocus();
    const next = nextMode();
    if (was === 'long') state.cycle = 0;
    setMode(next);
    toast(was === 'focus' ? 'Sessione interrotta: resta nello storico, ma non conta nelle statistiche.' : 'Pausa saltata. Si torna al lavoro!');
  }

  /**
   * Chiude la sessione di focus in corso e la salva nello storico.
   * Le sessioni interrotte sotto il minuto non vengono registrate.
   */
  function finishFocus(completed) {
    dropCheckin();
    const now = Date.now();
    const elapsed = timer.elapsed;
    const cur = state.current || { id: null, start: now - elapsed, pauses: 0, distractions: 0 };
    state.current = null;
    let actual;
    if (state.together) actual = (now - cur.start) / 60000;
    else actual = elapsed / 60000;
    actual = Math.round(actual);
    if (actual < 1) { persist(); return null; }

    if (completed) state.resume = null; // la nota precedente ha fatto il suo lavoro
    const entry = F.store.record(state, {
      id: cur.id,
      start: cur.start,
      end: now,
      planned: Math.round((timer.duration + timer.adjusted) / 60000),
      actual,
      task: el.task.value.trim() || 'Senza titolo',
      intention: el.intent.value.trim(),
      outcome: null,
      note: '',
      pauses: cur.pauses,
      distractions: cur.distractions,
      completed,
      ...(project() ? { project: project(), onProject: onProject() } : {}),
      ...(cur.checks ? { checks: cur.checks } : {}),
    });
    renderGoal();
    renderResume();
    renderPlan();
    return entry;
  }

  /** Se c'è un focus iniziato e non finito, lo registra come interrotto. */
  function abandonFocus() {
    if (mode === 'focus' && timer.started && timer.remaining > 0) finishFocus(false);
    else if (mode === 'focus') { dropCheckin(); state.current = null; }
  }

  function complete() {
    const finished = mode;
    const task = el.task.value.trim();
    let entry = null;

    if (finished === 'focus') {
      entry = finishFocus(true);
      state.cycle = Math.min(state.cycle + 1, rounds());
    }
    F.sound.play(finished === 'focus' ? 'focusEnd' : 'breakEnd', S());

    if (state.together) {
      syncPhase();
      notify(finished, mode, task);
      if (entry) showReview(entry, mode, true);
      else if (finished !== 'focus') toast('Pausa finita: si riparte insieme!');
      return;
    }

    const next = nextMode();
    if (finished === 'long') state.cycle = 0;
    notify(finished, next, task);

    const auto = finished === 'focus' ? S().autoBreak : S().autoFocus;
    setMode(next, { autostart: auto });

    if (entry) showReview(entry, next, auto);
    else if (auto) toast('Pausa finita: si riparte!');
    else showBreakDone(task);
  }

  /* ---------- Revisione di fine focus: obiettivo e nota di ripartenza ---------- */

  function showReview(entry, next, breakRunning) {
    const goal = S().dailyGoal;
    const today = F.store.day(state).sessions;
    const taskTxt = entry.task !== 'Senza titolo' ? ` a «${entry.task}»` : '';

    $('#doneTitle').textContent = goal && today === goal
      ? 'Obiettivo di oggi raggiunto!'
      : (next === 'long' ? 'Ciclo completato!' : 'Sessione completata!');
    let breakTxt;
    if (breakRunning) breakTxt = `La pausa di ${min(minutesFor(next))} è già partita.`;
    else if (next === 'long') breakTxt = `Ti meriti una pausa lunga di ${min(minutesFor('long'))}: allontanati dallo schermo.`;
    else breakTxt = `Ora stacca davvero per ${min(minutesFor(next))}.`;
    $('#doneText').textContent = `Hai dedicato ${min(entry.actual)}${taskTxt}. ${breakTxt}`;

    el.review.hidden = false;
    $('#reviewQ').textContent = entry.intention
      ? `Hai raggiunto l’obiettivo «${entry.intention}»?`
      : 'Com’è andata la sessione?';
    reviewId = entry.id;
    reviewOutcome = null;
    const item = F.plan.byTask(state, entry.task);
    const nb = $('#planNext');
    nb.hidden = !item;
    if (item) {
      const nx = F.plan.next(state, item);
      nb.innerHTML = nx ? `✓ Fatta, passa a <b>«${esc(nx.text)}»</b>` : '✓ Fatta: era l’ultima di oggi';
    }
    paintOutcome();
    el.note.value = '';

    const primary = $('#donePrimary');
    const secondary = $('#doneSecondary');
    primary.textContent = breakRunning ? 'Salva' : 'Salva e inizia la pausa';
    secondary.textContent = 'Salta la pausa';
    secondary.hidden = breakRunning;
    primary.onclick = () => { el.done.close(); if (!breakRunning) start(); };
    secondary.onclick = () => { el.done.close(); if (next === 'long') state.cycle = 0; setMode('focus'); };
    if (!el.done.open) el.done.showModal();
  }

  function showBreakDone(task) {
    el.review.hidden = true;
    reviewId = null;
    const taskTxt = task ? ` a «${task}»` : '';
    $('#doneTitle').textContent = 'Pausa finita';
    $('#doneText').textContent = `Pronto a ripartire? Prossima sessione: ${min(minutesFor('focus'))}${taskTxt}.`
      + (state.resume ? ` Riparti da: «${state.resume.text}».` : '');
    const primary = $('#donePrimary');
    const secondary = $('#doneSecondary');
    primary.textContent = 'Inizia il focus';
    secondary.textContent = 'Più tardi';
    secondary.hidden = false;
    primary.onclick = () => { el.done.close(); start(); };
    secondary.onclick = () => el.done.close();
    if (!el.done.open) el.done.showModal();
  }

  function paintOutcome() {
    $$('.outcome').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.outcome === reviewOutcome)));
    $('#planNext').classList.toggle('on', reviewOutcome === 'done');
  }

  /** Salva esito e nota (chiamata alla chiusura del dialog, in qualunque modo avvenga). */
  function commitReview() {
    if (!reviewId) return;
    const id = reviewId;
    reviewId = null;
    const note = el.note.value.trim();
    if (!reviewOutcome && !note) return;
    const entry = F.store.update(state, id, { outcome: reviewOutcome, note });
    if (note && entry) state.resume = { text: note, task: entry.task, at: Date.now() };
    if (reviewOutcome === 'done') { el.intent.value = ''; state.intention = ''; }
    F.store.save(state);
    renderResume();
    if (reviewOutcome === 'done' && entry) finishPlanItem(F.plan.byTask(state, entry.task), { quiet: true });
  }

  /** Dialog di conferma interno (al posto di window.confirm). Restituisce una Promise<boolean>. */
  function askConfirm(title, text, okLabel = 'Conferma', cancelLabel = 'Annulla') {
    const d = $('#confirmDialog');
    $('#confirmTitle').textContent = title;
    $('#confirmText').textContent = text;
    $('#confirmOk').textContent = okLabel;
    $('#confirmCancel').textContent = cancelLabel;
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
     Restare sul progetto: progetto principale e controlli durante il focus
     ===================================================================== */

  const CHECK_ANSWER_MS = 120000;   // tempo per rispondere, poi conta come «nessuna risposta»
  const CHECK_FIRST_MS = 2 * 60000; // mai nei primi minuti del focus…
  const CHECK_TAIL_MS = 2 * 60000;  // …né negli ultimi
  const CHECK_NEVER = Number.MAX_SAFE_INTEGER;
  let checkin = null;               // controllo in attesa di risposta: { at, tick, note, practice }

  const project = () => (S().mainProject || '').trim();
  const taskKey = (t) => (t || '').trim().toLowerCase();

  /** L'attività fa parte del progetto principale? true, false o null (non si sa ancora). */
  function onProject(task = el.task.value) {
    const p = project().toLowerCase();
    const k = taskKey(task);
    if (!p || !k) return null;
    const known = (state.projectTasks || {})[k];
    if (typeof known === 'boolean') return known;
    return k.includes(p) || p.includes(k) ? true : null;
  }

  /** Ricorda la risposta per questa attività (le ultime 200). */
  function setOnProject(task, value) {
    const k = taskKey(task);
    if (!k) return;
    const map = state.projectTasks || (state.projectTasks = {});
    delete map[k];
    map[k] = value;
    const keys = Object.keys(map);
    if (keys.length > 200) keys.slice(0, keys.length - 200).forEach((x) => delete map[x]);
    F.store.save(state);
    renderProject();
  }

  function renderProject() {
    const p = project();
    el.project.hidden = !p;
    if (!p) return;
    const v = onProject();
    el.project.dataset.on = v === null ? '' : String(v);
    const tag = v === false ? 'fuori' : v === null ? '?' : '';
    el.project.innerHTML = `<i aria-hidden="true"></i><strong>${esc(p)}</strong>${tag ? `<span>${tag}</span>` : ''}`;
    const what = v === true ? 'fa parte del progetto principale' : v === false ? 'non fa parte del progetto principale' : 'non hai ancora detto se fa parte del progetto principale';
    el.project.title = taskKey(el.task.value)
      ? `Questa attività ${what} «${p}». Clicca per cambiare.`
      : `Progetto principale: «${p}». Scrivi su cosa lavori: Fokus ti chiederà se ne fa parte.`;
    el.project.setAttribute('aria-label', el.project.title);
  }

  function toggleOnProject() {
    const task = el.task.value.trim();
    if (!task) { el.task.focus(); toast('Scrivi prima su cosa ti concentri.'); return; }
    const next = onProject() !== true;
    setOnProject(task, next);
    toast(next ? `«${task}» conta per «${project()}».` : `«${task}» non conta per «${project()}».`);
  }

  /** Prima di un nuovo focus: l'attività fa parte del progetto principale? */
  async function askProject() {
    const p = project();
    if (!p) return;
    const task = el.task.value.trim();
    if (!task) {
      // Nessuna attività scritta: si lavora al progetto principale.
      el.task.value = p;
      state.task = p;
      renderProject();
      toast(`Attività: «${p}», il tuo progetto principale.`);
      return;
    }
    if (onProject() !== null) return;
    const yes = await askConfirm(
      `«${task}» fa parte di «${p}»?`,
      'Fokus se lo ricorda per questa attività, così sa quanto tempo dedichi davvero al progetto principale.',
      'Sì, fa parte',
      'No, è altro',
    );
    setOnProject(task, yes);
    if (!yes) toast(`Va bene: questa sessione non conta per «${p}».`);
  }

  /** La prima volta chiede il permesso per le notifiche: servono se lavori in un'altra finestra. */
  async function askCheckinPermission() {
    if (!S().checkins || state.checkinAsked || !('Notification' in window) || Notification.permission !== 'default') return;
    state.checkinAsked = true;
    F.store.save(state);
    try { await Notification.requestPermission(); } catch (_) { /* ignorato */ }
  }

  /**
   * Il prossimo controllo cade in un momento a caso intorno alla media scelta.
   * Il primo arriva presto (tra 2 e 6 minuti circa) così si capisce subito che è attivo.
   */
  function planCheckin(fromElapsed) {
    const cur = state.current;
    if (!cur) return;
    const every = Math.max(5, S().checkinEvery || 15) * 60000;
    const first = !cur.checks || !(cur.checks.ok + cur.checks.off + cur.checks.missed);
    const wait = first
      ? Math.min(every, 6 * 60000) * (0.35 + Math.random() * 0.65)
      : every * (0.5 + Math.random());
    cur.checkAt = Math.round(Math.max(CHECK_FIRST_MS, fromElapsed + Math.max(60000, wait)));
  }

  /** Il chip «controlli» accanto all'obiettivo: si vede solo se i controlli sono attivi. */
  function renderCheckChip() {
    el.checkChip.hidden = !(S().checkins && mode === 'focus');
    el.checkChip.classList.toggle('asking', !!checkin);
  }

  /** Controllo a richiesta (chip) o di prova (impostazioni). */
  function checkNow() {
    if (checkin) return;
    if (mode === 'focus' && timer.running && state.current) { showCheckin(); return; }
    toast('I controlli arrivano durante un focus in corso. Avvia il timer: il primo arriverà entro pochi minuti.');
  }

  function checkinStatus() {
    const box = $('#checkinStatus');
    if (!box) return;
    const cur = state.current;
    if (!S().checkins) { box.textContent = ''; return; }
    if (mode === 'focus' && timer.running && cur && typeof cur.checkAt === 'number' && cur.checkAt !== CHECK_NEVER) {
      const m = Math.max(1, Math.round((cur.checkAt - timer.elapsed) / 60000));
      box.textContent = `Attivi. Il prossimo controllo arriverà a sorpresa, più o meno entro ${m + 2} min.`;
    } else {
      box.textContent = 'Attivi. Il primo controllo arriva qualche minuto dopo l’avvio del focus.';
    }
  }

  function maybeCheckin() {
    const cur = state.current;
    if (!S().checkins || mode !== 'focus' || !timer.running || !cur || checkin) return;
    if (typeof cur.checkAt !== 'number') { planCheckin(timer.elapsed); F.store.save(state); return; }
    if (timer.elapsed < cur.checkAt) return;
    if (timer.remaining < CHECK_TAIL_MS) { cur.checkAt = CHECK_NEVER; F.store.save(state); return; }
    showCheckin();
  }

  function checkinSubject() {
    const task = el.task.value.trim();
    const p = project();
    if (task && p && taskKey(task) !== taskKey(p) && onProject() === true) return `«${task}» (${p})`;
    return task || p ? `«${task || p}»` : '';
  }

  function showCheckin({ practice = false } = {}) {
    const what = checkinSubject();
    const goal = el.intent.value.trim();
    const text = 'Sei concentrato?';
    $('#checkinTitle').textContent = practice ? 'Prova: sei concentrato?' : 'Sei concentrato?';
    $('#checkinGoal').hidden = !(goal || what);
    $('#checkinGoal').innerHTML = goal ? `<small>Obiettivo</small>◎ ${esc(goal)}` : what ? `<small>Attività</small>${esc(what)}` : '';
    $('#checkinText').hidden = true;
    el.checkin.returnValue = '';
    checkin = { at: Date.now(), tick: null, note: null, practice, text: '' };
    renderCheckChip();
    F.sound.play('start', S());
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try {
        const n = new Notification('Sei concentrato?', {
          body: `${text} Torna su Fokus per rispondere.`, icon: 'assets/icon.svg', tag: 'fokus-checkin', requireInteraction: true,
        });
        n.onclick = () => { window.focus(); n.close(); };
        checkin.note = n;
      } catch (_) { /* es. mobile: resta il dialog */ }
    }
    if (!el.checkin.open) el.checkin.showModal();
    setTimeout(() => $('#checkinOk').focus(), 50);
    lastSecond = -1;
    countCheckin();
    checkin.tick = setInterval(countCheckin, 1000);
  }

  function countCheckin() {
    if (!checkin) return;
    const left = Math.ceil((checkin.at + CHECK_ANSWER_MS - Date.now()) / 1000);
    if (left <= 0) { el.checkin.close('missed'); return; }
    $('#checkinLeft').textContent = `Senza risposta si chiude da solo tra ${left} s.`;
  }

  /** Chiude il controllo senza contarlo (es. la fase è finita). */
  function dropCheckin() {
    if (checkin && el.checkin.open) el.checkin.close('drop');
    clearCheckin();
  }

  function clearCheckin() {
    if (!checkin) return;
    clearInterval(checkin.tick);
    if (checkin.note) checkin.note.close();
    checkin = null;
    lastSecond = -1;
    renderCheckChip();
  }

  function answerCheckin() {
    const v = el.checkin.returnValue;
    const practice = checkin && checkin.practice;
    if (!checkin || v === 'drop') { clearCheckin(); return; }
    clearCheckin();
    if (practice) {
      toast(v === 'ok'
        ? `Perfetto. Durante il focus arriverà così, a sorpresa, circa ogni ${Math.max(5, S().checkinEvery || 15)} min.`
        : 'Questo era solo una prova: non viene contato.');
      return;
    }
    const cur = state.current;
    if (cur) {
      const c = cur.checks || (cur.checks = { ok: 0, off: 0, missed: 0 });
      if (v === 'ok') c.ok += 1;
      else if (v === 'off') c.off += 1;
      else c.missed += 1;
      const log = c.log || (c.log = []);
      if (log.length < 30) log.push({ m: Math.round(timer.elapsed / 60000), a: v === 'ok' || v === 'off' ? v : 'missed' });
      planCheckin(timer.elapsed);
      F.store.save(state);
    }
    if (v === 'ok') toast('Annotato. Avanti così!');
    else if (v === 'off') {
      const what = checkinSubject();
      toast(`Succede. Chiudi quello che ti ha distratto e torna${what ? ` a ${what}` : ' al compito'}. Se è importante, premi D e annotalo.`);
    }
  }

  /* =====================================================================
     La lista di oggi (plan.js)
     ===================================================================== */

  const planEl = { dialog: $('#planDialog'), list: $('#planList'), line: $('#planLine') };
  const hhmm = (ts) => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const hoursTxt = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
  const planKey = (t) => (t || '').trim().toLowerCase();

  /** Pallini: pieni i focus fatti, vuoti quelli stimati che mancano. */
  function planDots(done, est) {
    let h = '';
    for (let i = 0; i < Math.max(done, est); i++) h += `<i class="${i < done ? 'on' : ''}${i >= est ? ' over' : ''}"></i>`;
    return h;
  }

  /** Cambia l'attività su cui ti concentri (e azzera l'obiettivo, che era per l'altra). */
  function setTask(text) {
    if (planKey(text) !== planKey(el.task.value)) { el.intent.value = ''; state.intention = ''; }
    el.task.value = text;
    state.task = text;
    F.store.save(state);
    renderProject();
    renderPlan();
  }

  function renderPlan() {
    const p = F.plan.get(state);
    const open = p.items.filter((x) => !x.done);
    const cur = F.plan.byTask(state, el.task.value);
    const txt = $('#planLineText');
    const dots = $('#planDots');
    dots.innerHTML = '';
    if (cur) {
      const pos = p.items.filter((x) => x.done).length + open.indexOf(cur) + 1;
      const done = F.plan.spent(state, cur);
      txt.textContent = `Oggi ${pos} di ${p.items.length} · ${done} di ≈ ${Math.max(cur.est, done)} focus`;
      dots.innerHTML = planDots(done, cur.est);
    } else if (open.length) {
      txt.textContent = `Oggi: ${open.length} da fare · prossima «${open[0].text}»`;
    } else if (p.items.length) {
      txt.textContent = 'Oggi: lista finita ✓';
    } else {
      txt.textContent = 'Oggi: scrivi cosa vuoi finire';
    }
    planEl.line.classList.toggle('empty', !open.length);
    planEl.line.classList.toggle('cur', !!cur);
    if (planEl.dialog.open) renderPlanList();
  }

  function renderPlanList() {
    const p = F.plan.get(state);
    const curKey = planKey(el.task.value);
    planEl.list.innerHTML = p.items.map((x) => {
      const done = F.plan.spent(state, x);
      const meta = x.done
        ? `fatta${done ? ` · ${done} focus` : ''}`
        : `${done} di ≈ ${Math.max(x.est, done)} focus${x.auto ? ' · stima di Fokus' : ''}${x.carried ? ' · da ieri' : ''}`;
      const cur = !x.done && curKey && planKey(x.text) === curKey;
      return `<li data-id="${x.id}" class="${x.done ? 'done' : ''}${cur ? ' cur' : ''}">
        <button type="button" class="pl-check" data-act="done" aria-pressed="${x.done}" title="${x.done ? 'Rimetti da fare' : 'Segna come fatta'}" aria-label="${x.done ? 'Rimetti da fare' : 'Segna come fatta'}">✓</button>
        <button type="button" class="pl-text" data-act="work" ${x.done ? 'disabled' : ''} title="${cur ? 'Ci stai lavorando' : 'Lavora a questa adesso'}">${esc(x.text)}${cur ? ' <em>adesso</em>' : ''}<small><span class="plan-dots">${planDots(done, x.done ? done : x.est)}</span>${meta}</small></button>
        ${x.done ? '' : '<span class="pl-est"><button type="button" data-act="less" aria-label="Un focus in meno" title="Un focus in meno">−</button><button type="button" data-act="more" aria-label="Un focus in più" title="Un focus in più">+</button></span>'}
        <button type="button" class="pl-x" data-act="remove" aria-label="Elimina" title="Elimina">✕</button>
      </li>`;
    }).join('');

    const open = p.items.filter((x) => !x.done);
    const sum = $('#planSummary');
    if (!p.items.length) {
      sum.textContent = 'Scrivi le cose che vuoi chiudere oggi. Fokus stima quanti focus servono per ognuna e, quando ne finisci una, ti fa passare alla successiva con un tocco.';
    } else if (!open.length) {
      sum.textContent = `Tutto fatto: ${p.items.length} ${p.items.length === 1 ? 'attività chiusa' : 'attività chiuse'} oggi.`;
    } else {
      const d = durations();
      const f = F.plan.finishAt(state, { focus: d.focus, short: d.short, long: d.long, rounds: d.rounds }, state.cycle);
      sum.innerHTML = `<b>${open.length} da fare</b> · ≈ ${f.focus} focus, ${hoursTxt(f.minutes)} con le pause · finisci verso le <b>${hhmm(f.at)}</b>`;
    }
    $('#planForm').hidden = p.items.length >= F.plan.MAX;
  }

  function openPlan() {
    renderPlanList();
    if (!planEl.dialog.open) planEl.dialog.showModal();
    if (!F.plan.get(state).items.length) setTimeout(() => $('#planInput').focus(), 50);
  }

  /** L'attività è finita: si segna e, se era quella in corso, si passa alla prossima. */
  function finishPlanItem(item, { quiet = false } = {}) {
    if (!item || item.done) return;
    const wasCurrent = planKey(item.text) === planKey(el.task.value);
    F.plan.setDone(state, item.id, true);
    const nx = F.plan.next(state);
    if (wasCurrent) setTask(nx ? nx.text : '');
    else renderPlan();
    if (!quiet || wasCurrent) {
      toast(nx ? (wasCurrent ? `Fatta! Prossima: «${nx.text}».` : `«${item.text}» fatta.`) : 'Lista di oggi finita. Ottimo lavoro!');
    }
  }

  function bindPlan() {
    planEl.line.addEventListener('click', openPlan);
    $('#planClose').addEventListener('click', () => planEl.dialog.close());
    $('#planForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('#planInput');
      const text = input.value.trim();
      if (!text) return;
      const item = F.plan.add(state, text);
      if (!item) { toast(`Al massimo ${F.plan.MAX} attività: meglio poche e chiare.`); return; }
      input.value = '';
      // la prima attività della lista diventa quella su cui lavori, se non ne avevi un'altra
      if (!el.task.value.trim() && !(mode === 'focus' && timer.running)) setTask(item.text);
      renderPlan();
      renderPlanList();
      input.focus();
    });
    planEl.list.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]');
      const li = e.target.closest('li[data-id]');
      if (!b || !li) return;
      const item = F.plan.find(state, li.dataset.id);
      if (!item) return;
      switch (b.dataset.act) {
        case 'done':
          if (item.done) { F.plan.setDone(state, item.id, false); renderPlan(); } else finishPlanItem(item);
          break;
        case 'work':
          F.plan.toTop(state, item.id);
          setTask(item.text);
          planEl.dialog.close();
          toast(mode === 'focus' && timer.running ? `Questo focus ora conta per «${item.text}».` : `Su cosa ti concentri: «${item.text}».`);
          break;
        case 'less': F.plan.setEst(state, item.id, item.est - 1); renderPlan(); break;
        case 'more': F.plan.setEst(state, item.id, item.est + 1); renderPlan(); break;
        case 'remove': F.plan.remove(state, item.id); renderPlan(); break;
        default:
      }
      renderPlanList();
    });
    $('#planNext').addEventListener('click', () => {
      reviewOutcome = 'done';
      paintOutcome();
    });
    document.addEventListener('fokus:history', renderPlan);
  }

  /* =====================================================================
     Taccuino delle distrazioni
     ===================================================================== */

  function openDistract() {
    if (el.distract.open) return;
    $('#distractInput').value = '';
    el.distract.returnValue = '';
    el.distract.showModal();
  }

  function saveDistraction() {
    if (el.distract.returnValue !== 'ok') return;
    const text = $('#distractInput').value.trim();
    if (!text) return;
    F.store.addInbox(state, text, el.task.value.trim());
    if (mode === 'focus' && state.current) { state.current.distractions += 1; F.store.save(state); }
    renderDistract();
    renderInbox();
    toast(mode === 'focus' && timer.running ? 'Annotato. Lo ritrovi in pausa: ora torna al compito.' : 'Annotato.');
  }

  function renderInbox() {
    const items = [...state.inbox].sort((a, b) => (a.status === b.status ? a.at - b.at : a.status === 'open' ? -1 : 1));
    // Durante il focus il taccuino resta nascosto: è proprio il punto.
    el.inbox.hidden = !items.length || (mode === 'focus' && timer.running);
    if (el.inbox.hidden) return;
    const open = items.filter((x) => x.status === 'open').length;
    el.inboxCount.textContent = open ? `${open} da gestire` : 'tutte rimandate';
    const time = (ts) => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
    el.inboxList.innerHTML = items.map((x) => `
      <li class="${x.status}" data-id="${x.id}">
        <span class="ib-text">${esc(x.text)}<small>${x.task ? `${esc(x.task)} · ` : ''}${time(x.at)}${x.status === 'later' ? ' · rimandata' : ''}</small></span>
        <span class="ib-actions">
          <button type="button" data-act="done" title="Fatto" aria-label="Fatto">✓</button>
          <button type="button" data-act="later" title="${x.status === 'later' ? 'Rimetti in cima' : 'Più tardi'}" aria-label="Più tardi">↷</button>
          <button type="button" data-act="remove" title="Elimina" aria-label="Elimina">✕</button>
        </span>
      </li>`).join('');
  }

  /* =====================================================================
     Suoni d'ambiente
     ===================================================================== */

  function buildAmbients() {
    $('#ambients').innerHTML = F.AMBIENT_GROUPS.map((g) => `
      <h4 class="amb-group">${esc(g.name)}</h4>
      ${F.AMBIENTS.filter((a) => a.group === g.id).map((a) => `
      <button type="button" class="ambient" data-ambient="${a.id}">
        <span class="amb-icon amb-${a.id}" aria-hidden="true"><i></i><i></i><i></i></span>
        <strong>${a.name}</strong><small>${a.hint}</small>
      </button>`).join('')}`).join('');
  }

  function paintAmbients() {
    $$('[data-ambient]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ambient === S().ambient)));
  }

  function updateAmbient() {
    const s = S();
    const want = s.ambient !== 'off'
      && (ambientPreview || (timer.running && (mode === 'focus' || s.ambientAlways)));
    if (want) F.ambient.play(s.ambient, s.ambientVolume);
    else F.ambient.stop();
    $('#ambientBtn').classList.toggle('active', s.ambient !== 'off');
    el.body.classList.toggle('ambient-on', want);
  }

  /* =====================================================================
     Focus insieme (sessione condivisa via link)
     ===================================================================== */

  function enterTogether(cfg) {
    if (timer.running) timer.pause();
    abandonFocus();
    state.together = cfg;
    el.body.classList.add('together');
    history.replaceState(null, '', `#${F.together.link(cfg).split('#')[1]}`);
    syncPhase();
    renderTogether();
    toast('Sei in sincronia: focus e pause partono insieme per tutti.');
  }

  /** Allinea fase e timer all'orario condiviso. */
  function syncPhase() {
    const now = Date.now();
    const p = F.together.phaseAt(state.together, now + 50);
    state.cycle = p.done;
    if (p.mode === 'focus' && (!state.current || state.current.start < p.start)) newSession(Math.max(p.start, now));
    if (p.mode !== 'focus') state.current = null;
    applyMode(p.mode);
    timer.restore(p.end - now, p.end - p.start);
    F.sound.unlock();
    timer.start();
    updateControls();
    requestWakeLock();
    persist();
  }

  function leaveTogether() {
    if (!state.together) return;
    abandonFocus();
    state.together = null;
    state.current = null;
    state.cycle = 0;
    el.body.classList.remove('together');
    history.replaceState(null, '', location.pathname + location.search);
    setMode('focus');
    renderTogether();
    toast('Sei uscito dalla sessione condivisa.');
  }

  function renderTogether() {
    const t = state.together;
    $('#togetherBadge').hidden = !t;
    $('#togetherOff').hidden = !!t;
    $('#togetherOn').hidden = !t;
    $('#togetherBtn').classList.toggle('active', !!t);
    if (t) {
      $('#togetherInfo').textContent = `Focus ${t.focus} min · pausa ${t.short} min · pausa lunga ${t.long} min ogni ${t.rounds} sessioni. Manda questo link a chi vuole lavorare con te:`;
      $('#togetherLink').value = F.together.link(t);
    }
  }

  function askJoin(cfg) {
    if (!cfg || F.together.same(cfg, state.together)) return;
    askConfirm(
      'Entrare nella sessione condivisa?',
      `Focus ${cfg.focus} min, pausa ${cfg.short} min, pausa lunga ${cfg.long} min. Il timer si allinea a quello di chi ti ha mandato il link.`,
      'Entra',
    ).then((ok) => {
      if (ok) enterTogether(cfg);
      else history.replaceState(null, '', state.together ? `#${F.together.link(state.together).split('#')[1]}` : location.pathname + location.search);
    });
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); toast('Link copiato: mandalo a chi vuoi.'); } catch (_) {
      $('#togetherLink').select();
      toast('Seleziona e copia il link.');
    }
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
      : `Si riparte: ${minutesFor('focus')} minuti di focus.${state.resume ? ` Riparti da: ${state.resume.text}` : ''}`;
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
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), 3600);
  }

  function persist() {
    state.task = el.task.value;
    state.intention = el.intent.value;
    state.timer = {
      mode,
      duration: timer.duration,
      remaining: timer.remaining,
      adjusted: timer.adjusted,
      endAt: timer.running ? timer.endAt : null,
    };
    F.store.save(state);
  }

  function restore() {
    el.task.value = state.task || '';
    el.intent.value = state.intention || '';
    renderProject();
    renderResume();
    renderGoal();
    renderPlan();
    renderTogether();

    if (state.together) {
      el.body.classList.add('together');
      syncPhase();
      return;
    }

    const t = state.timer;
    if (!t || !F.MODES[t.mode]) { setMode('focus'); return; }
    setMode(t.mode);
    if (!t.duration) return;

    if (t.endAt) {
      const left = t.endAt - Date.now();
      if (left > 0) {
        timer.restore(left, t.duration, t.adjusted);
        timer.start();
        updateControls();
      } else {
        timer.restore(0, t.duration, t.adjusted);
        complete(); // la fase è finita mentre la pagina era chiusa
      }
    } else if (t.remaining > 0 && t.remaining < t.duration) {
      timer.restore(t.remaining, t.duration, t.adjusted);
      updateControls();
    } else if (mode === 'focus') {
      state.current = null;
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
    $$('[data-key]').forEach((input) => {
      const v = s[input.dataset.key];
      if (input.type === 'checkbox') input.checked = !!v;
      else input.value = v;
    });
    refreshAdaptive();
    $('#adaptiveHint').textContent = !s.adaptive
      ? 'Fokus calibra la durata del focus sul tuo storico, per fascia oraria.'
      : adaptiveFocus
        ? `Adesso: ${adaptiveFocus} min di focus e ${Math.max(3, Math.round(adaptiveFocus / 5))} di pausa, calcolati sulle tue sessioni.`
        : 'Attivo. Servono almeno 4 sessioni in questa fascia oraria: intanto valgono le durate qui sopra.';
    $('#setProject').value = s.mainProject || '';
    $('#setCheckinEvery').closest('.fields').classList.toggle('off', !s.checkins);
    paintDialStyles();
    paintThemes();
    fillGitHub();
    checkinStatus();
  }

  /* ---------- Stile del quadrante ---------- */

  function dialStyle() {
    const id = S().dialStyle;
    return F.DIAL_STYLES.some((d) => d.id === id) ? id : 'classic';
  }

  function buildDialStyles() {
    $('#dialStyles').innerHTML = F.DIAL_STYLES.map((d) => `
      <button type="button" class="dial-style" role="radio" data-dial="${d.id}" title="${esc(d.hint)}">
        ${F.dials.preview(d.id)}
        <span>${esc(d.name)}</span>${d.gl ? '<em class="tag-3d">3D</em>' : ''}
      </button>`).join('');
  }

  function paintDialStyles() {
    const id = dialStyle();
    $$('#dialStyles [data-dial]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.dial === id)));
    $('#dialHint').textContent = F.DIAL_STYLES.find((d) => d.id === id).hint;
  }

  function applyDialStyle(id, announce) {
    S().dialStyle = id;
    F.store.save(state);
    el.body.dataset.dial = dialStyle();
    F.dials.reset();
    render(timer.remaining, timer.duration);
    paintDialStyles();
    if (announce) toast(`Stile: ${F.DIAL_STYLES.find((d) => d.id === dialStyle()).name}`);
  }

  function cycleDialStyle() {
    const i = F.DIAL_STYLES.findIndex((d) => d.id === dialStyle());
    applyDialStyle(F.DIAL_STYLES[(i + 1) % F.DIAL_STYLES.length].id, true);
  }

  /* ---------- Tema colori ---------- */

  const MODE_KEYS = [['f', 'focus'], ['s', 'short'], ['l', 'long']];

  function mixHex(a, b) {
    const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const x = rgb(a), y = rgb(b);
    return `#${x.map((v, i) => Math.round((v + y[i]) / 2).toString(16).padStart(2, '0')).join('')}`;
  }

  function customTheme() {
    const base = F.THEMES[0];
    const c = S().customTheme || {};
    const t = { id: 'custom', name: 'Personalizzato', bg: c.bg || base.bg };
    MODE_KEYS.forEach(([, k]) => {
      const [a, b] = Array.isArray(c[k]) && c[k].length === 2 ? c[k] : base[k];
      t[k] = [a, b, mixHex(a, b)];
    });
    return t;
  }

  function currentTheme() {
    const id = S().theme;
    if (id === 'custom') return customTheme();
    return F.THEMES.find((t) => t.id === id) || F.THEMES[0];
  }

  function applyTheme() {
    const t = currentTheme();
    const root = document.documentElement.style;
    MODE_KEYS.forEach(([p, k]) => ['a', 'b', 'c'].forEach((x, i) => root.setProperty(`--${p}${x}`, t[k][i])));
    root.setProperty('--bg', t.bg);
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t.bg);
    lastSecond = -1;
    setTimeout(() => { lastSecond = -1; render(timer.remaining, timer.duration); }, 1300); // favicon a transizione finita
  }

  function buildThemes() {
    const swatch = (t) => `<span class="swatch" style="--s0:${t.bg};--s1:${t.focus[0]};--s2:${t.focus[1]};--s3:${t.short[0]};--s4:${t.long[0]}"><i></i><i></i></span>`;
    $('#themes').innerHTML = F.THEMES.map((t) => `
      <button type="button" class="theme" role="radio" data-theme-id="${t.id}">${swatch(t)}<span>${esc(t.name)}</span></button>`).join('')
      + `<button type="button" class="theme" role="radio" data-theme-id="custom"><span class="swatch custom"><i></i><i></i></span><span>Personalizzato</span></button>`;
  }

  function paintThemes() {
    const t = currentTheme();
    $$('#themes [data-theme-id]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.themeId === t.id)));
    const box = $('#customTheme');
    box.hidden = t.id !== 'custom';
    if (t.id !== 'custom') return;
    $$('[data-color]', box).forEach((input) => {
      const [k, i] = input.dataset.color.split('.');
      input.value = i === undefined ? t[k] : t[k][Number(i)];
    });
    $$('[data-grad]', box).forEach((g) => {
      const k = g.dataset.grad;
      g.style.background = `linear-gradient(90deg, ${t[k][0]}, ${t[k][1]})`;
    });
  }

  function setTheme(id, announce) {
    if (id === 'custom' && !S().customTheme) {
      // Il tema personalizzato parte dai colori di quello in uso.
      const from = currentTheme();
      S().customTheme = { bg: from.bg, focus: from.focus.slice(0, 2), short: from.short.slice(0, 2), long: from.long.slice(0, 2) };
    }
    S().theme = id;
    F.store.save(state);
    applyTheme();
    paintThemes();
    if (announce) toast(`Tema: ${currentTheme().name}`);
  }

  function cycleTheme() {
    const ids = F.THEMES.map((t) => t.id).concat('custom');
    setTheme(ids[(ids.indexOf(currentTheme().id) + 1) % ids.length], true);
  }

  function bindThemes() {
    $('#themes').addEventListener('click', (e) => {
      const b = e.target.closest('[data-theme-id]');
      if (b) setTheme(b.dataset.themeId);
    });
    $$('#customTheme [data-color]').forEach((input) => {
      input.addEventListener('input', () => {
        const c = S().customTheme || customTheme();
        const [k, i] = input.dataset.color.split('.');
        if (i === undefined) c[k] = input.value;
        else { c[k] = (c[k] || customTheme()[k]).slice(0, 2); c[k][Number(i)] = input.value; }
        S().customTheme = c;
        applyTheme();
        paintThemes();
      });
      input.addEventListener('change', () => F.store.save(state));
    });
  }

  function matchPreset(s) {
    const p = F.PRESETS.find((x) => x.focus === s.focus && x.short === s.short && x.long === s.long && x.rounds === s.rounds);
    return p ? p.id : 'custom';
  }

  function applySettings() {
    if (state.together) { F.store.save(state); return; } // in sessione condivisa valgono le durate del link
    state.cycle = Math.min(state.cycle, rounds());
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

    $$('[data-key]').forEach((input) => {
      const evt = input.type === 'range' ? 'input' : 'change';
      input.addEventListener(evt, async () => {
        const key = input.dataset.key;
        if (input.type === 'checkbox') {
          S()[key] = input.checked;
          if (key === 'notify' && input.checked) {
            const ok = await askNotificationPermission();
            if (!ok) { S().notify = false; input.checked = false; toast('Le notifiche sono bloccate dal browser.'); }
          }
          if (key === 'checkins' && input.checked && 'Notification' in window && Notification.permission === 'default') {
            state.checkinAsked = true;
            try { await Notification.requestPermission(); } catch (_) { /* ignorato */ }
          }
          if (key === 'checkins' && !input.checked) dropCheckin();
          if (key === 'checkins' && input.checked) {
            if (state.current && mode === 'focus') { state.current.checkAt = undefined; planCheckin(timer.elapsed); }
            toast(mode === 'focus' && timer.running
              ? 'Controlli attivi: il primo arriverà a sorpresa entro pochi minuti.'
              : 'Controlli attivi: il primo arriva pochi minuti dopo l’avvio del focus. Premi «Prova un controllo» per vederne uno.');
          }
          if (key === 'checkins') { renderCheckChip(); checkinStatus(); }
          F.store.save(state);
          if (key === 'checkins') fillSettings();
          if (key === 'adaptive') { fillSettings(); applySettings(); }
          if (key === 'ambientAlways') updateAmbient();
          return;
        }
        if (input.type === 'range') {
          S()[key] = Number(input.value);
          F.store.save(state);
          if (key === 'ambientVolume') updateAmbient();
          return;
        }

        const min = Number(input.min), max = Number(input.max);
        let v = Math.round(Number(input.value));
        if (!Number.isFinite(v)) v = S()[key];
        v = Math.max(min, Math.min(max, v));
        input.value = v;
        S()[key] = v;
        if (key === 'dailyGoal') { F.store.save(state); renderGoal(); return; }
        if (key === 'checkinEvery') { F.store.save(state); return; }
        S().preset = matchPreset(S());
        fillSettings();
        applySettings();
      });
    });

    $('#dialStyles').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-dial]');
      if (btn) applyDialStyle(btn.dataset.dial);
    });

    $('#setProject').addEventListener('change', (e) => {
      S().mainProject = e.target.value.trim().slice(0, 60);
      e.target.value = S().mainProject;
      F.store.save(state);
      renderProject();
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
     Backup e GitHub
     ===================================================================== */

  function exportJson() {
    const blob = new Blob([JSON.stringify(F.store.exportData(state), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `fokus-backup-${F.store.dayKey()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast(`Backup scaricato: ${state.history.length} sessioni.`);
  }

  async function importJson(file) {
    try {
      const data = JSON.parse(await file.text());
      const n = F.store.importData(state, data);
      renderGoal();
      renderInbox();
      toast(n ? `Importate ${n} sessioni.` : 'Nessuna sessione nuova nel file.');
    } catch (err) {
      toast(`Importazione non riuscita: ${err.message}`);
    }
  }

  const ago = (ts) => {
    const m = Math.round((Date.now() - ts) / 60000);
    if (m < 1) return 'adesso';
    if (m < 60) return `${m} min fa`;
    const d = new Date(ts);
    return `${d.toLocaleDateString('it-IT')} alle ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  function ghStatus(text) {
    const cfg = F.github.config();
    const on = F.github.configured(cfg);
    let msg = text;
    if (!msg) {
      if (!on) msg = 'Non collegato';
      else if (cfg.last) msg = `Collegato a ${cfg.repo} · ultima sincronizzazione ${ago(cfg.last)}`;
      else msg = `Pronto per ${cfg.repo}`;
      if (on && state.dirty.length) msg += ' · modifiche da inviare';
    }
    $('#ghStatus').textContent = msg;
    $('.gh').classList.toggle('connected', on && !!cfg.last);
  }

  function fillGitHub() {
    const cfg = F.github.config();
    $('#ghRepo').value = cfg.repo;
    $('#ghBranch').value = cfg.branch;
    $('#ghDir').value = cfg.dir;
    $('#ghToken').value = cfg.token;
    $('#ghAuto').checked = cfg.auto;
    const on = F.github.configured(cfg) && cfg.last;
    $('#ghForget').hidden = !F.github.configured(cfg);
    $('#ghSync').textContent = on ? 'Sincronizza ora' : 'Collega e sincronizza';
    ghStatus();
  }

  /** Legge il modulo; se cambia la destinazione, riparte da zero e reinvia tutto. */
  function readGitHubForm() {
    const cfg = F.github.config();
    const next = {
      repo: $('#ghRepo').value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/+$/, ''),
      branch: $('#ghBranch').value.trim() || 'main',
      dir: $('#ghDir').value.trim().replace(/^\/+|\/+$/g, '') || 'fokus-data',
      token: $('#ghToken').value.trim(),
      auto: $('#ghAuto').checked,
    };
    const moved = next.repo !== cfg.repo || next.branch !== cfg.branch || next.dir !== cfg.dir;
    Object.assign(cfg, next);
    if (moved) {
      Object.assign(cfg, { shas: {}, last: 0, pushedReset: 0, remoteReset: 0 });
      state.history.forEach((e) => {
        const m = F.store.monthKey(e.end);
        if (!state.dirty.includes(m)) state.dirty.push(m);
      });
      F.store.save(state);
    }
    F.github.saveConfig(cfg);
    return cfg;
  }

  async function syncNow() {
    const cfg = readGitHubForm();
    const btn = $('#ghSync');
    btn.disabled = true;
    try {
      if (!cfg.last) {
        ghStatus('Verifica del repository…');
        const info = await F.github.check(cfg);
        if (!info.private) {
          const ok = await askConfirm('Il repository è pubblico', `Chiunque potrà leggere le tue sessioni in ${info.name}. Ti consigliamo un repository privato. Vuoi continuare lo stesso?`, 'Continua');
          if (!ok) { ghStatus(); return; }
        }
      }
      ghStatus('Sincronizzazione in corso…');
      const r = await F.github.sync(state);
      renderGoal();
      toast(`GitHub aggiornato: ${r.pushed} file inviati, ${r.pulled} sessioni ricevute.`);
    } catch (err) {
      ghStatus(err.message);
      toast(`GitHub: ${err.message}`);
      btn.disabled = false;
      return;
    }
    btn.disabled = false;
    fillGitHub();
  }

  function scheduleSync(delay = 4000) {
    const cfg = F.github.config();
    if (!cfg.auto || !F.github.configured(cfg) || !cfg.last) return; // il primo collegamento è sempre manuale
    clearTimeout(syncTimer);
    syncTimer = setTimeout(autoSync, delay);
  }

  async function autoSync() {
    if (navigator.onLine === false) return;
    try {
      const r = await F.github.sync(state);
      if (r.pulled) { renderGoal(); toast(`Ricevute ${r.pulled} sessioni da GitHub.`); }
    } catch (err) {
      if (err.status) toast(`GitHub: ${err.message}`);
    }
    if (el.settings.open) ghStatus();
  }

  function bindData() {
    $('#exportBtn').addEventListener('click', exportJson);
    $('#importBtn').addEventListener('click', () => $('#importFile').click());
    $('#importFile').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) importJson(file);
      e.target.value = '';
    });
    ['#ghRepo', '#ghBranch', '#ghDir', '#ghToken', '#ghAuto'].forEach((s) => $(s).addEventListener('change', () => { readGitHubForm(); fillGitHub(); }));
    $('#ghSync').addEventListener('click', syncNow);
    $('#ghForget').addEventListener('click', async () => {
      const ok = await askConfirm('Scollegare GitHub?', 'Il token viene cancellato da questo browser. I file già salvati nel repository restano dove sono.', 'Scollega');
      if (!ok) return;
      F.github.forget();
      fillGitHub();
      toast('GitHub scollegato.');
    });
    document.addEventListener('fokus:history', () => scheduleSync());
    window.addEventListener('online', () => scheduleSync(1000));
  }

  /* =====================================================================
     Statistiche e storico
     ===================================================================== */

  function showTab(name) {
    $$('#statsDialog .tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
    $$('#statsDialog .tab-panel').forEach((p) => { p.hidden = p.dataset.panel !== name; });
    if (name === 'overview') F.panels.overview(state);
    if (name === 'history') $('#historyMore').hidden = !F.panels.history(state, $('#historySearch').value, historyLimit);
    if (name === 'rhythm') F.panels.rhythm(state, S().adaptive ? null : S().focus);
  }

  function bindStats() {
    $$('#statsDialog .tab').forEach((t) => t.addEventListener('click', () => showTab(t.dataset.tab)));
    $('#historySearch').addEventListener('input', () => { historyLimit = 60; showTab('history'); });
    $('#historyMore').addEventListener('click', () => { historyLimit += 60; showTab('history'); });
    $('#rhythmList').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-minutes]');
      if (!btn) return;
      const m = Number(btn.dataset.minutes);
      Object.assign(S(), { focus: m, adaptive: false });
      S().preset = matchPreset(S());
      applySettings();
      showTab('rhythm');
      toast(`Focus impostato a ${m} minuti.`);
    });
    $('#resetStats').addEventListener('click', async () => {
      el.stats.close();
      const gh = F.github.configured() ? ' Verranno rimosse anche dal repository GitHub alla prossima sincronizzazione.' : '';
      const ok = await askConfirm('Azzerare lo storico?', `Tutte le sessioni registrate verranno cancellate.${gh} Non si può annullare.`, 'Azzera');
      if (ok) { F.store.resetHistory(state); renderGoal(); }
      showTab('overview');
      el.stats.showModal();
    });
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

  function openAmbient() {
    paintAmbients();
    fillSettings();
    el.ambient.showModal();
    ambientPreview = true;
    updateAmbient();
  }

  function bindEvents() {
    el.start.addEventListener('click', toggle);
    $('#resetBtn').addEventListener('click', reset);
    $('#skipBtn').addEventListener('click', skip);
    bindDialDrag();
    $('#zenBtn').addEventListener('click', () => setZen(!el.body.classList.contains('zen')));

    $$('.mode-tab').forEach((tab) => tab.addEventListener('click', async () => {
      const target = tab.dataset.mode;
      if (target === mode || lockedTogether()) return;
      if (timer.started && timer.remaining > 0) {
        const msg = mode === 'focus'
          ? 'La sessione verrà salvata nello storico come interrotta e non conterà nelle statistiche.'
          : 'Il tempo di pausa trascorso andrà perso.';
        const ok = await askConfirm('Interrompere la fase?', msg, 'Interrompi');
        if (!ok) return;
        if (timer.running) timer.pause();
        abandonFocus();
      }
      setMode(target);
    }));

    el.task.addEventListener('input', () => { state.task = el.task.value; F.store.save(state); renderProject(); renderPlan(); });
    el.project.addEventListener('click', toggleOnProject);
    el.checkin.addEventListener('close', answerCheckin);
    el.checkChip.addEventListener('click', checkNow);
    $('#checkinTry').addEventListener('click', () => { if (!checkin) showCheckin({ practice: true }); });
    el.intent.addEventListener('input', () => { state.intention = el.intent.value; F.store.save(state); });
    $('#resumeClear').addEventListener('click', () => { state.resume = null; F.store.save(state); renderResume(); });

    // Revisione
    $$('.outcome').forEach((b) => b.addEventListener('click', () => {
      reviewOutcome = reviewOutcome === b.dataset.outcome ? null : b.dataset.outcome;
      paintOutcome();
    }));
    el.done.addEventListener('close', commitReview);

    // Distrazioni
    $('#distractBtn').addEventListener('click', openDistract);
    el.distract.addEventListener('close', saveDistraction);
    $('#distractCancel').addEventListener('click', () => el.distract.close());
    el.inboxList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const id = btn.closest('[data-id]').dataset.id;
      const item = state.inbox.find((x) => x.id === id);
      if (!item) return;
      if (btn.dataset.act === 'done') { F.store.setInbox(state, id, 'remove'); toast('Una cosa in meno.'); }
      if (btn.dataset.act === 'remove') F.store.setInbox(state, id, 'remove');
      if (btn.dataset.act === 'later') F.store.setInbox(state, id, item.status === 'later' ? 'open' : 'later');
      renderInbox();
    });

    // Suoni d'ambiente
    $('#ambientBtn').addEventListener('click', openAmbient);
    $('#ambients').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ambient]');
      if (!btn) return;
      F.sound.unlock();
      S().ambient = btn.dataset.ambient;
      F.store.save(state);
      paintAmbients();
      updateAmbient();
    });
    el.ambient.addEventListener('close', () => { ambientPreview = false; updateAmbient(); });

    // Focus insieme
    $('#togetherBtn').addEventListener('click', () => { renderTogether(); el.together.showModal(); });
    $('#togetherBadge').addEventListener('click', () => { renderTogether(); el.together.showModal(); });
    $('#togetherCreate').addEventListener('click', () => {
      const cfg = F.together.create(durations());
      enterTogether(cfg);
      copyText(F.together.link(cfg));
    });
    $('#togetherJoin').addEventListener('click', () => {
      const v = $('#togetherJoinInput').value.trim();
      const cfg = F.together.parse(v.slice(Math.max(0, v.indexOf('#'))));
      if (!cfg) { toast('Link non valido: deve contenere #insieme=…'); return; }
      el.together.close();
      enterTogether(cfg);
    });
    $('#togetherCopy').addEventListener('click', () => copyText($('#togetherLink').value));
    $('#togetherLeave').addEventListener('click', () => { el.together.close(); leaveTogether(); });
    window.addEventListener('hashchange', () => askJoin(F.together.parse(location.hash)));

    $('#settingsBtn').addEventListener('click', () => { fillSettings(); el.settings.showModal(); });
    $('#statsBtn').addEventListener('click', () => { historyLimit = 60; showTab('overview'); el.stats.showModal(); });

    // Clic sullo sfondo scuro chiude i dialog
    $$('dialog').forEach((d) => d.addEventListener('click', (e) => {
      if (e.target === d) d.close();
    }));

    document.addEventListener('keydown', (e) => {
      if (e.target.closest && e.target.closest('dialog')) return;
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
        case 'd': e.preventDefault(); openDistract(); break;
        case 'l': e.preventDefault(); openPlan(); break;
        case 'a': openAmbient(); break;
        case 'v': cycleDialStyle(); break;
        case 't': cycleTheme(); break;
        case '+': case '=': adjustTime(1); break;
        case '-': case '_': adjustTime(-1); break;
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

    // Più schede aperte: ognuna assorbe ciò che salvano le altre.
    window.addEventListener('storage', (e) => {
      if (e.key !== F.store.KEY || !e.newValue) return;
      if (!F.store.absorb(state, e.newValue)) return;
      renderGoal();
      renderInbox();
      renderResume();
      renderProject();
      renderPlan();
      paintAmbients();
    });
  }

  /* =====================================================================
     Avvio
     ===================================================================== */

  buildTicks();
  F.dials.build($('.ring'));
  F.fx.init($('.dial'));
  F.gl.init($('.dial'));
  // Se la scheda grafica non riesce a disegnare uno stile 3D, si torna all'anello.
  F.gl.onfail = () => { applyDialStyle('classic'); toast('Questo stile 3D non è supportato qui: torno all’anello'); };
  el.body.dataset.dial = dialStyle();
  buildDialStyles();
  buildThemes();
  applyTheme();
  buildPresets();
  buildAmbients();
  bindEvents();
  bindSettings();
  bindThemes();
  bindData();
  bindStats();
  bindPlan();
  restore();
  bindFit();
  bindInstall();
  askJoin(F.together.parse(location.hash));
  scheduleSync(1500);

  // Funziona anche offline, una volta aperta la prima volta (solo via http/https).
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    // Quando arriva una versione nuova, la pagina si ricarica una volta da sola
    // (solo se il timer non sta andando: lo stato comunque viene ripristinato).
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloaded || timer.running) return;
      reloaded = true;
      location.reload();
    });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
  }
})(window.Fokus);
