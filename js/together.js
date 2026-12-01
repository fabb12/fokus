/**
 * Fokus — "Focus insieme": sessioni sincronizzate tramite un link, senza server.
 *
 * Il link contiene l'orario di partenza e le durate, es.
 *   https://…/fokus/#insieme=lq3k2a0.25.5.15.4
 * Chiunque lo apre calcola la stessa fase nello stesso istante, quindi focus
 * e pause iniziano e finiscono insieme per tutti (body doubling a distanza).
 */
(function (F) {
  'use strict';

  const PREFIX = '#insieme=';
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  function parse(hash) {
    if (!hash || !hash.startsWith(PREFIX)) return null;
    const [e, f, s, l, r] = hash.slice(PREFIX.length).split('.');
    const epoch = parseInt(e, 36);
    const nums = [f, s, l, r].map(Number);
    if (!Number.isFinite(epoch) || nums.some((n) => !Number.isInteger(n) || n < 1)) return null;
    return {
      epoch,
      focus: clamp(nums[0], 1, 180),
      short: clamp(nums[1], 1, 60),
      long: clamp(nums[2], 1, 90),
      rounds: clamp(nums[3], 1, 8),
    };
  }

  function link(cfg) {
    const base = location.href.split('#')[0];
    return `${base}${PREFIX}${[cfg.epoch.toString(36), cfg.focus, cfg.short, cfg.long, cfg.rounds].join('.')}`;
  }

  /** Crea una nuova sessione condivisa che parte adesso (arrotondato al minuto). */
  function create(d) {
    const epoch = Math.floor(Date.now() / 60000) * 60000;
    return { epoch, focus: d.focus, short: d.short, long: d.long, rounds: d.rounds };
  }

  /** Fase in corso all'istante `now`: { mode, start, end, done } (done = focus completati nel ciclo). */
  function phaseAt(cfg, now = Date.now()) {
    const phases = [];
    for (let i = 0; i < cfg.rounds; i++) {
      phases.push(['focus', cfg.focus, i]);
      phases.push(i < cfg.rounds - 1 ? ['short', cfg.short, i + 1] : ['long', cfg.long, cfg.rounds]);
    }
    const cycle = phases.reduce((s, p) => s + p[1], 0) * 60000;
    const elapsed = now - cfg.epoch;
    const cycleStart = cfg.epoch + Math.floor(elapsed / cycle) * cycle;
    let t = cycleStart;
    for (const [mode, minutes, done] of phases) {
      const end = t + minutes * 60000;
      if (now < end) return { mode, start: t, end, done };
      t = end;
    }
    return { mode: 'focus', start: t, end: t + cfg.focus * 60000, done: 0 };
  }

  const same = (a, b) => !!a && !!b && ['epoch', 'focus', 'short', 'long', 'rounds'].every((k) => a[k] === b[k]);

  F.together = { parse, link, create, phaseAt, same };
})(window.Fokus);
