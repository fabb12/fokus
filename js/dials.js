/**
 * Fokus — stili del quadrante. Dal più essenziale al più creativo:
 * ognuno mostra il tempo che RESTA, ma con un linguaggio visivo diverso.
 * Gli stili "Essenziale" e "Anello" usano l'anello di base (in app.js);
 * gli altri disegnano un proprio volto dentro l'SVG del quadrante.
 */
(function (F) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const C = 170; // centro del viewBox 340×340

  F.DIAL_STYLES = [
    { id: 'minimal',  name: 'Essenziale', hint: 'Una linea sottile e le cifre. Nient’altro tra te e il lavoro.' },
    { id: 'classic',  name: 'Anello',     hint: 'L’anello luminoso con le tacche dei minuti.' },
    { id: 'segments', name: 'Segmenti',   hint: 'Sessanta barre che si spengono una alla volta, come un display.' },
    { id: 'orbit',    name: 'Orbite',     hint: 'Un piccolo sistema solare: un pianeta segna i secondi, una luna gira veloce.' },
    { id: 'liquid',   name: 'Liquido',    hint: 'Il quadrante è un’ampolla che si svuota piano, con le sue bollicine.' },
    { id: 'bloom',    name: 'Fioritura',  hint: 'Dodici petali che si chiudono man mano che il tempo passa.' },
    // Scene 3D realistiche, disegnate in WebGL (vedi gl.js)
    { id: 'planet',    name: 'Pianeta',   gl: true, hint: 'Un pianeta in 3D con continenti, nuvole e atmosfera: il suo anello si spegne col passare del tempo.' },
    { id: 'sunset',    name: 'Orizzonte', gl: true, hint: 'Il mare al tramonto: il sole scende e tocca l’acqua allo scadere, poi spuntano le stelle.' },
    { id: 'blackhole', name: 'Buco nero', gl: true, hint: 'Un disco di gas incandescente piegato dalla gravità: la parte accesa è il tempo che resta.' },
    { id: 'hourglass', name: 'Clessidra', gl: true, hint: 'Vetro, legno e sabbia vera che scende: il volume della sabbia è il tempo che resta.' },
    { id: 'orb',       name: 'Ampolla',   gl: true, hint: 'Una sfera di vetro con un liquido luminoso che cala piano, tra riflessi, caustiche e bollicine.' },
  ];

  const pt = (r, deg) => {
    const a = (deg - 90) * Math.PI / 180;
    return [(C + r * Math.cos(a)).toFixed(2), (C + r * Math.sin(a)).toFixed(2)];
  };

  function make(tag, attrs = {}, parent) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  /* ---------------- Segmenti ---------------- */
  const SEG = 60;
  const segEls = [];
  let segLit = -1;

  function buildSegments(g) {
    for (let i = 0; i < SEG; i++) {
      const deg = (i + 0.5) * (360 / SEG);
      const [x1, y1] = pt(122, deg);
      const [x2, y2] = pt(i % 5 === 0 ? 154 : 148, deg);
      const l = make('line', { x1, y1, x2, y2, class: 'seg' }, g);
      l.style.setProperty('--k', `${Math.round((i / (SEG - 1)) * 100)}%`);
      l.style.setProperty('--i', i);
      segEls.push(l);
    }
  }

  /* ---------------- Orbite ---------------- */
  const ORBIT_R = 150;
  const ORBIT_CIRC = 2 * Math.PI * ORBIT_R;
  let orbitArc, orbitComet, planet, moon;

  function buildOrbit(g, defs) {
    const pg = make('radialGradient', { id: 'planetGrad', cx: '35%', cy: '30%', r: '75%' }, defs);
    make('stop', { offset: 0, class: 'pl-hi' }, pg);
    make('stop', { offset: 0.45, class: 'pl-mid' }, pg);
    make('stop', { offset: 1, class: 'pl-dark' }, pg);
    // Stelle di sfondo, disposte in modo deterministico.
    let seed = 7;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const stars = make('g', { class: 'stars' }, g);
    for (let i = 0; i < 26; i++) {
      const r = 20 + rnd() * 150;
      const [x, y] = pt(r, rnd() * 360);
      const s = make('circle', { cx: x, cy: y, r: (0.6 + rnd() * 1.2).toFixed(2), class: 'star' }, stars);
      s.style.animationDelay = `${(-rnd() * 4).toFixed(2)}s`;
    }
    [ORBIT_R, 122, 98].forEach((r) => make('circle', { cx: C, cy: C, r, class: 'orbit-track' }, g));
    orbitArc = make('circle', { cx: C, cy: C, r: ORBIT_R, class: 'orbit-arc' }, g);
    orbitArc.style.strokeDasharray = ORBIT_CIRC;
    orbitComet = make('circle', { cx: C, cy: C - ORBIT_R, r: 5, class: 'orbit-comet' }, g);

    // Pianeta dei secondi (un giro al minuto) con la sua scia.
    planet = make('g', { class: 'orb' }, g);
    const [tx, ty] = pt(122, -50);
    make('path', { d: `M${tx} ${ty} A122 122 0 0 1 ${C} ${C - 122}`, class: 'orb-trail' }, planet);
    make('circle', { cx: C, cy: C - 122, r: 16, class: 'planet-glow' }, planet);
    make('circle', { cx: C, cy: C - 122, r: 8, class: 'planet' }, planet);
    make('circle', { cx: C, cy: C - 122, r: 14, class: 'planet-ring' }, planet);

    // Luna veloce in senso opposto (un giro ogni 10 s).
    moon = make('g', { class: 'orb' }, g);
    make('circle', { cx: C, cy: C - 98, r: 3.5, class: 'moon' }, moon);
  }

  /* ---------------- Liquido ---------------- */
  const LIQ_R = 146;
  let liqLevel, liqFace, lastTop = null, sloshTimer = null;

  function wavePath(amp) {
    let d = `M0 0 Q42.5 ${-amp} 85 0`;
    for (let x = 170; x <= 680; x += 85) d += ` T${x} 0`;
    return `${d} L680 420 L0 420 Z`;
  }

  function buildLiquid(g, defs) {
    const clip = make('clipPath', { id: 'liqClip' }, defs);
    make('circle', { cx: C, cy: C, r: LIQ_R }, clip);
    const grad = make('linearGradient', { id: 'liqGrad', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    make('stop', { offset: 0, class: 'stop-b' }, grad);
    make('stop', { offset: 1, class: 'stop-a' }, grad);

    const shade = make('radialGradient', { id: 'liqShade', cx: '50%', cy: '45%', r: '55%' }, defs);
    make('stop', { offset: 0.6, 'stop-color': '#000', 'stop-opacity': 0 }, shade);
    make('stop', { offset: 1, 'stop-color': '#000', 'stop-opacity': 0.45 }, shade);
    const caustic = make('radialGradient', { id: 'liqCaustic' }, defs);
    make('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': 0.22 }, caustic);
    make('stop', { offset: 1, 'stop-color': '#fff', 'stop-opacity': 0 }, caustic);

    liqFace = g;
    make('circle', { cx: C, cy: C, r: LIQ_R, class: 'liq-glass' }, g);
    const inner = make('g', { 'clip-path': 'url(#liqClip)' }, g);
    liqLevel = make('g', { class: 'liq-level' }, inner);
    make('path', { d: wavePath(10), class: 'wave w3' }, liqLevel);
    make('path', { d: wavePath(9), class: 'wave w2' }, liqLevel);
    make('path', { d: wavePath(7), class: 'wave w1' }, liqLevel);
    // Riflessi di luce che danzano nel liquido (caustiche).
    const caustics = make('g', { class: 'caustics' }, liqLevel);
    [[60, 40, 70, 22, 0], [190, 70, 90, 26, -3], [120, 120, 60, 18, -6], [250, 30, 55, 16, -2]].forEach(([x, y, rx, ry, d]) => {
      const e = make('ellipse', { cx: x, cy: y, rx, ry, fill: 'url(#liqCaustic)', class: 'caustic' }, caustics);
      e.style.animationDelay = `${d}s`;
    });
    make('circle', { cx: C, cy: C, r: LIQ_R, fill: 'url(#liqShade)', class: 'liq-depth' }, inner);
    make('circle', { cx: C, cy: C, r: LIQ_R + 6, class: 'liq-rim' }, g);
    make('path', { d: 'M78 104 A110 110 0 0 1 130 58', class: 'liq-shine' }, g);
  }

  /* ---------------- Fioritura ---------------- */
  const PETALS = 12;
  const petalEls = [];
  let lastPetals = '';

  function buildBloom(g) {
    const flower = make('g', { class: 'flower' }, g);
    const d = 'M170 74 C144 60 144 32 170 18 C196 32 196 60 170 74 Z';
    for (let i = 0; i < PETALS; i++) {
      const rot = make('g', { transform: `rotate(${i * (360 / PETALS)} ${C} ${C})` }, flower);
      const pg = make('g', { class: 'sway' }, rot);           // ogni petalo ondeggia per conto suo
      pg.style.animationDelay = `${(-i * 0.73) % 5}s`;
      pg.style.animationDuration = `${4 + (i % 4) * 0.7}s`;
      make('path', { d, class: 'petal-ghost' }, pg);
      make('path', { d, class: 'petal' }, pg);
      make('path', { d: 'M170 72 L170 30', class: 'petal-vein' }, pg);
      petalEls.push(pg);
    }
    make('circle', { cx: C, cy: C, r: 92, class: 'bloom-core' }, g);
    for (let i = 0; i < 24; i++) {
      const [x, y] = pt(84, i * 15 + 7.5);
      make('circle', { cx: x, cy: y, r: 1.6, class: 'pollen' }, g);
    }
  }

  /* ---------------- API ---------------- */

  function build(svg) {
    const defs = svg.querySelector('defs');
    const before = svg.querySelector('.ring-track');
    const faces = {
      segments: buildSegments,
      orbit: (g) => buildOrbit(g, defs),
      liquid: (g) => buildLiquid(g, defs),
      bloom: buildBloom,
    };
    for (const id in faces) {
      const g = make('g', { class: `face face-${id}` });
      svg.insertBefore(g, before);
      faces[id](g);
    }
    // Alone luminoso che pulsa attorno al punto dell'anello classico.
    const hg = make('radialGradient', { id: 'haloGrad' }, defs);
    make('stop', { offset: 0, class: 'halo-in' }, hg);
    make('stop', { offset: 1, class: 'halo-out' }, hg);
    halo = make('circle', { cx: C, cy: 30, r: 22, fill: 'url(#haloGrad)', class: 'ring-halo' });
    svg.insertBefore(halo, svg.querySelector('.ring-knob'));
  }

  /**
   * @param {string} style  stile attivo
   * @param {number} frac   frazione di tempo che resta (1 → 0)
   * @param {number} elapsed secondi trascorsi nella fase
   */
  let halo = null;

  function render(style, frac, elapsed) {
    if (style === 'classic' && halo) {
      const [x, y] = pt(140, frac * 360);
      halo.setAttribute('cx', x);
      halo.setAttribute('cy', y);
      halo.style.opacity = frac > 0.003 ? '' : 0;
    }
    if (style === 'segments') {
      const lit = Math.ceil(frac * SEG);
      if (lit !== segLit) {
        segEls.forEach((s, i) => {
          s.classList.toggle('on', i < lit);
          s.classList.toggle('head', i === lit - 1);
        });
        segLit = lit;
      }
    } else if (style === 'orbit') {
      orbitArc.style.strokeDashoffset = ORBIT_CIRC * (1 - frac);
      const [x, y] = pt(ORBIT_R, frac * 360);
      orbitComet.setAttribute('cx', x);
      orbitComet.setAttribute('cy', y);
      orbitComet.style.opacity = frac > 0.003 ? 1 : 0;
      planet.style.transform = `rotate(${elapsed * 6}deg)`;
      moon.style.transform = `rotate(${-elapsed * 36}deg)`;
    } else if (style === 'liquid') {
      const top = C + LIQ_R - frac * LIQ_R * 2;
      liqLevel.style.transform = `translateY(${top.toFixed(2)}px)`;
      // Un salto di livello (tempo spostato a mano) fa ondeggiare il liquido.
      if (lastTop !== null && Math.abs(top - lastTop) > 6) {
        liqFace.classList.remove('slosh');
        void liqFace.getBoundingClientRect();
        liqFace.classList.add('slosh');
        clearTimeout(sloshTimer);
        sloshTimer = setTimeout(() => liqFace.classList.remove('slosh'), 1800);
      }
      lastTop = top;
    } else if (style === 'bloom') {
      const key = (frac * PETALS).toFixed(2);
      if (key !== lastPetals) {
        lastPetals = key;
        petalEls.forEach((p, i) => {
          const v = Math.max(0, Math.min(1, frac * PETALS - i));
          p.style.setProperty('--p', v.toFixed(3));
          p.classList.toggle('open', v > 0);
        });
      }
    }
  }

  function reset() { segLit = -1; lastPetals = ''; }

  /** Piccola anteprima statica per il selettore nelle impostazioni. */
  function preview(id) {
    const v = 'viewBox="0 0 40 40"';
    switch (id) {
      case 'minimal':
        return `<svg ${v}><circle cx="20" cy="20" r="15" class="pv-faint" stroke-width="1"/><path d="M20 5 A15 15 0 1 1 6 25" class="pv-ink" stroke-width="1.4"/></svg>`;
      case 'classic':
        return `<svg ${v}><circle cx="20" cy="20" r="14" class="pv-faint" stroke-width="3"/><path d="M20 6 A14 14 0 1 1 7 25" class="pv-grad" stroke-width="3"/><circle cx="7" cy="25" r="2.2" class="pv-dot"/></svg>`;
      case 'segments': {
        let s = '';
        for (let i = 0; i < 20; i++) {
          const a = ((i + 0.5) * 18 - 90) * Math.PI / 180;
          const p = (r) => `${(20 + r * Math.cos(a)).toFixed(1)} ${(20 + r * Math.sin(a)).toFixed(1)}`;
          s += `<path d="M${p(10)} L${p(17)}" class="${i < 14 ? 'pv-grad' : 'pv-faint'}" stroke-width="2"/>`;
        }
        return `<svg ${v}>${s}</svg>`;
      }
      case 'orbit':
        return `<svg ${v}><circle cx="20" cy="20" r="16" class="pv-faint" stroke-width="1"/><circle cx="20" cy="20" r="11" class="pv-faint" stroke-width="1"/><circle cx="20" cy="20" r="6" class="pv-faint" stroke-width="1"/><path d="M20 4 A16 16 0 1 1 5 25" class="pv-grad" stroke-width="1.6"/><circle cx="28" cy="12" r="2.6" class="pv-dot"/><circle cx="15" cy="23" r="1.4" class="pv-dot"/><circle cx="31" cy="30" r=".7" class="pv-dot"/><circle cx="9" cy="10" r=".6" class="pv-dot"/></svg>`;
      case 'liquid':
        return `<svg ${v}><circle cx="20" cy="20" r="16" class="pv-faint" stroke-width="1.4"/><path d="M5 21 Q9 18 13 21 T21 21 T29 21 T37 21 L37 30 A16 16 0 0 1 3 30 Z" class="pv-fill"/><circle cx="15" cy="28" r="1.2" class="pv-dot"/><circle cx="24" cy="25" r=".9" class="pv-dot"/></svg>`;
      case 'bloom': {
        let s = '';
        for (let i = 0; i < 8; i++) {
          s += `<path d="M20 13 C16 11 16 6 20 3 C24 6 24 11 20 13 Z" transform="rotate(${i * 45} 20 20)" class="${i < 6 ? 'pv-fill' : 'pv-faint'}" stroke-width="1"/>`;
        }
        return `<svg ${v}>${s}<circle cx="20" cy="20" r="5" class="pv-faint" stroke-width="1"/></svg>`;
      }
      case 'planet':
        return `<svg ${v}><ellipse cx="20" cy="21" rx="18" ry="7" class="pv-faint" stroke-width="2.2" transform="rotate(-8 20 21)"/><circle cx="20" cy="20" r="8.5" class="pv-fill"/><path d="M11.5 18 A8.5 8.5 0 0 1 28.5 18" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.2"/><path d="M2.2 23.4 A18 7 -8 0 0 37.6 18.4" class="pv-grad" stroke-width="2.2" transform="rotate(-8 20 21)"/></svg>`;
      case 'sunset':
        return `<svg ${v}><circle cx="20" cy="20" r="17" class="pv-faint" stroke-width="1.4"/><path d="M20 3 A17 17 0 1 1 4 26" class="pv-grad" stroke-width="1.6"/><path d="M14 23 A6 6 0 0 1 26 23 Z" class="pv-fill"/><path d="M5 23 H35 M11 27 H29 M15 31 H25" class="pv-ink" stroke-width="1"/></svg>`;
      case 'blackhole':
        return `<svg ${v}><ellipse cx="20" cy="22" rx="18" ry="4.5" class="pv-faint" stroke-width="2"/><path d="M8 19 A12 12 0 0 1 32 19" class="pv-grad" stroke-width="2.4"/><path d="M2 22 A18 4.5 0 0 0 38 22" class="pv-grad" stroke-width="2.4"/><circle cx="20" cy="20" r="6.5" fill="#000" stroke="rgba(255,255,255,.5)" stroke-width=".8"/></svg>`;
      case 'hourglass':
        return `<svg ${v}><path d="M8 4 H32 M8 36 H32" class="pv-ink" stroke-width="2"/><path d="M11 5 C11 14 18 17 19.2 20 C18 23 11 26 11 35 H29 C29 26 22 23 20.8 20 C22 17 29 14 29 5 Z" class="pv-faint" stroke-width="1.2"/><path d="M14 13 H26 C24 16.5 21 18 20 20 C19 18 16 16.5 14 13 Z" class="pv-fill"/><path d="M13 34 C15 29 18 27.5 20 27 C22 27.5 25 29 27 34 Z" class="pv-fill"/><path d="M20 20 V27" class="pv-grad" stroke-width="1"/></svg>`;
      case 'orb':
        return `<svg ${v}><circle cx="20" cy="20" r="16" class="pv-faint" stroke-width="1.4"/><path d="M4.6 23 Q12 21 20 23 T35.4 23 A16 16 0 0 1 4.6 23 Z" class="pv-fill"/><path d="M10 12 A11 11 0 0 1 17 7" fill="none" stroke="rgba(255,255,255,.6)" stroke-width="1.6" stroke-linecap="round"/><circle cx="16" cy="29" r="1.1" class="pv-dot"/><circle cx="24" cy="27" r=".8" class="pv-dot"/></svg>`;
      default: return '';
    }
  }

  F.dials = { build, render, reset, preview };
})(window.Fokus);
