/**
 * Fokus — effetti animati del quadrante su <canvas>: scintille che si staccano
 * dal punto dell'anello, bolle che salgono nel liquido, petali che cadono,
 * stelle cadenti e polvere di cometa; con alcuni suoni d'ambiente anche neve e
 * foglie secche (vedi «Il tempo del suono d'ambiente»). Le particelle interagiscono con le cifre
 * dell'ora (glyphs.js): le scintille ci rimbalzano e le fanno brillare, i petali
 * ci si posano e poi scivolano giù. Usa i colori del tema in tempo reale,
 * si ferma quando la scheda non è visibile e rispetta "riduci movimento".
 */
(function (F) {
  'use strict';

  const C = 170;          // centro del viewBox del quadrante (340×340)
  const PAD = 34;         // il canvas sborda un po' oltre il quadrante (inset −10%)
  const SPAN = 340 + PAD * 2;
  const TAU = Math.PI * 2;
  const rnd = Math.random;
  const reduce = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  const pt = (r, deg) => {
    const a = (deg - 90) * Math.PI / 180;
    return [C + r * Math.cos(a), C + r * Math.sin(a)];
  };

  let canvas = null, ctx = null, scale = 1;
  let parts = [];
  let colorA = '#8b5cf6', colorB = '#ec4899';
  let last = 0, colorAt = 0;
  const st = { style: 'classic', frac: 1, elapsed: 0, running: false };
  let openPetals = -1, nextStar = 4, lastPetalAt = 0;

  /* ---------- Le cifre dell'ora come ostacolo ---------- */
  const TEXT_FX = { classic: 1, segments: 1, orbit: 1, bloom: 1 };

  /* ---------- Il tempo del suono d'ambiente ----------
   * Con alcuni suoni la scena si accorda: col Nevischio cade la neve e si posa
   * sui bordi superiori delle cifre, sempre più alta, finché il tempo non cambia
   * la cifra (e la neve scivola giù) o finché non smetti; con Foglie e canneto
   * cadono foglie secche che si posano sulle cifre e poi scivolano via.
   * Vale per tutti gli stili del quadrante.
   */
  const WEATHER = { sleet: 'snow', leaves: 'leaves' };
  const weather = () => (F.ambient && WEATHER[F.ambient.playing]) || null;
  const BIN = 3, BINS = Math.ceil(340 / BIN);
  const cap = new Float32Array(BINS).fill(NaN);   // bordo superiore della cifra, per colonna
  const snow = new Float32Array(BINS);            // altezza della neve posata, per colonna
  let capVersion = -1, snowLeft = false;
  const LEAF_COLORS = ['#c9792b', '#b5562a', '#d9a441', '#8f5a2b', '#a8712f', '#c0623a'];

  // Inclinazione del telefono (tilt.js): il pelo del liquido resta orizzontale,
  // gocce, granelli e petali cadono verso il basso vero, le bolle salgono verso l'alto vero.
  const tilted = () => !!(F.tilt && F.tilt.active);
  const tiltLevel = () => (tilted() ? F.tilt.level : 0);
  const fallDir = () => (tilted() ? [Math.sin(F.tilt.fall), Math.cos(F.tilt.fall)] : [0, 1]);
  function surfaceAt(style, x) {
    const a = tiltLevel();
    const mid = style === 'orb' ? C + (112 - st.frac * 226) / Math.cos(a) : C + (146 - st.frac * 292) / Math.cos(a);
    const w = style === 'liquid' && F.gl && F.gl.waveAt ? F.gl.waveAt(style, x) : 0;   // le onde mosse dal dito
    return mid - Math.tan(a) * (x - C) - w;
  }
  let textOn = false;
  const glyphAt = (x, y) => F.glyphs.sample((x + PAD) / SPAN, (y + PAD) / SPAN);
  function glyphNormal(x, y) {           // verso l'esterno della cifra
    const e = 3;
    const gx = glyphAt(x + e, y)[1] - glyphAt(x - e, y)[1];
    const gy = glyphAt(x, y + e)[1] - glyphAt(x, y - e)[1];
    const l = Math.hypot(gx, gy);
    return l > 1e-4 ? [-gx / l, -gy / l] : [0, -1];
  }
  /** Una particella che entra in una cifra rimbalza fuori e la fa luccicare. */
  function bounce(p, glint) {
    if (!textOn || glyphAt(p.x, p.y)[0] < 0.5) return;
    const [nx, ny] = glyphNormal(p.x, p.y);
    const vn = p.vx * nx + p.vy * ny;
    if (vn < 0) { p.vx -= 1.7 * vn * nx; p.vy -= 1.7 * vn * ny; }
    p.vx *= 0.55; p.vy *= 0.55;
    p.x += nx * 1.5; p.y += ny * 1.5;
    if (glint && !p.hit) {
      p.hit = true;
      add({ kind: 'glint', x: p.x, y: p.y, life: 0.3 + rnd() * 0.3, size: 3 + p.size * 2.2, color: p.color || colorB });
    }
  }

  /* ---------- La luce della grafica sulle cifre ---------- */
  // La testa dell'anello (o la cometa) illumina il lato delle cifre rivolto verso di lei.
  let timeEl = null, rectAt = -1e9, tRect = null, dRect = null, lightOn = false;
  function light(t) {
    const on = !!TEXT_FX[st.style] && st.style !== 'bloom' && st.frac > 0.003;
    if (!timeEl) timeEl = document.getElementById('time');
    if (!timeEl) return;
    if (!on) { if (lightOn) { timeEl.style.removeProperty('--gx'); timeEl.style.removeProperty('--gy'); lightOn = false; } return; }
    if (t - rectAt > 500 || !tRect) { tRect = timeEl.getBoundingClientRect(); dRect = canvas.parentNode.getBoundingClientRect(); rectAt = t; }
    if (!tRect.width || !dRect.width) return;
    const [x, y] = pt(140, st.frac * 360);
    const px = dRect.left + x / 340 * dRect.width, py = dRect.top + y / 340 * dRect.height;
    timeEl.style.setProperty('--gx', `${((px - tRect.left) / tRect.width * 100).toFixed(1)}%`);
    timeEl.style.setProperty('--gy', `${((py - tRect.top) / tRect.height * 100).toFixed(1)}%`);
    lightOn = true;
  }
  const acc = {}; // accumulatori di emissione (particelle per secondo → frazioni)

  function init(dial) {
    canvas = document.createElement('canvas');
    canvas.className = 'fx';
    canvas.setAttribute('aria-hidden', 'true');
    dial.appendChild(canvas);                       // sopra le cifre: le particelle ci si posano
    ctx = canvas.getContext('2d');
    resize();
    if ('ResizeObserver' in window) new ResizeObserver(resize).observe(dial);
    requestAnimationFrame(loop);
  }

  function resize() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    scale = canvas.width / SPAN;
  }

  function readColors() {
    const cs = getComputedStyle(document.body);
    colorA = cs.getPropertyValue('--a').trim() || colorA;
    colorB = cs.getPropertyValue('--b').trim() || colorB;
  }

  /** Emette `rate` particelle al secondo in modo regolare anche a frame variabili. */
  function emit(key, rate, dt, fn) {
    acc[key] = (acc[key] || 0) + rate * dt;
    while (acc[key] >= 1) { acc[key] -= 1; fn(); }
  }

  function add(p) {
    p.age = 0;
    if (parts.length < 400) parts.push(p);
  }

  /* ---------- Emissione, per stile ---------- */

  function spawn(dt) {
    const { style, frac, running } = st;
    const finalMinute = document.body.classList.contains('final-minute');

    if (style === 'classic' && frac > 0.003) {
      const deg = frac * 360;
      const [x, y] = pt(140, deg);
      const rate = running ? (finalMinute ? 70 : 34) : 4;
      emit('spark', rate, dt, () => {
        // Scintille: escono dal punto, scivolano dietro il suo moto e si spengono.
        const a = (deg - 90) * Math.PI / 180;
        const out = 6 + rnd() * 26;
        const back = 10 + rnd() * 30;
        add({
          kind: 'spark', x, y,
          vx: Math.cos(a) * out - Math.sin(a) * back * (running ? 1 : 0.2),
          vy: Math.sin(a) * out + Math.cos(a) * back * (running ? 1 : 0.2),
          life: 0.5 + rnd() * 0.9, size: 0.8 + rnd() * 1.8, color: rnd() < 0.5 ? colorA : colorB, drag: 1.8,
        });
      });
    }

    if ((style === 'classic' || style === 'segments') && running && textOn && frac > 0.003) {
      const [x, y] = pt(style === 'classic' ? 140 : 135, style === 'classic' ? frac * 360 : (Math.ceil(frac * 60) - 0.5) * 6);
      emit('dart', finalMinute ? 4 : 1.6, dt, () => {
        // una scintilla parte dalla testa e va a colpire le cifre
        const tx = C + (rnd() - 0.5) * 150, ty = C + (rnd() - 0.5) * 36;
        const l = Math.hypot(tx - x, ty - y) || 1, sp = 120 + rnd() * 70;
        add({ kind: 'spark', x, y, vx: (tx - x) / l * sp, vy: (ty - y) / l * sp, life: 2.4, size: 1 + rnd() * 1.1, color: rnd() < 0.5 ? colorA : colorB, drag: 0.35, dart: true });
      });
    }

    if (style === 'segments' && running && frac > 0.003) {
      const [x, y] = pt(150, (Math.ceil(frac * 60) - 0.5) * 6);
      emit('glint', 10, dt, () => add({
        kind: 'spark', x, y, vx: (rnd() - 0.5) * 20, vy: -8 - rnd() * 18,
        life: 0.6 + rnd() * 0.6, size: 0.7 + rnd() * 1.2, color: colorB, drag: 1.2,
      }));
    }

    if (style === 'orbit') {
      if (frac > 0.003) {
        const [x, y] = pt(150, frac * 360);
        emit('comet', running ? 28 : 5, dt, () => add({
          kind: 'spark', x: x + (rnd() - 0.5) * 3, y: y + (rnd() - 0.5) * 3,
          vx: (rnd() - 0.5) * 8, vy: (rnd() - 0.5) * 8,
          life: 0.8 + rnd() * 1.2, size: 0.6 + rnd() * 1.4, color: rnd() < 0.6 ? colorB : '#ffffff', drag: 0.6,
        }));
      }
      if (running) {
        const [px, py] = pt(122, st.elapsed * 6);
        emit('planet', 9, dt, () => add({
          kind: 'spark', x: px, y: py, vx: (rnd() - 0.5) * 4, vy: (rnd() - 0.5) * 4,
          life: 1.2 + rnd(), size: 0.6 + rnd() * 0.8, color: colorB, drag: 0.5,
        }));
      }
      nextStar -= dt;
      if (nextStar <= 0) {
        nextStar = 4 + rnd() * 9;
        const a = (200 + rnd() * 50) * Math.PI / 180; // da in alto a destra verso il basso a sinistra
        const sp = 260 + rnd() * 160;
        add({ kind: 'star', x: 120 + rnd() * 180, y: 20 + rnd() * 80, vx: Math.cos(a) * sp, vy: -Math.sin(a) * sp, life: 0.7 + rnd() * 0.4, size: 1.4 });
      }
    }

    if (style === 'liquid' && !document.body.classList.contains('gl-on')) {
      const x = C + (rnd() - 0.5) * 200;
      if (surfaceAt('liquid', x) < 300) {
        emit('bubble', running ? 7 : 1.5, dt, () => {
          add({
            kind: 'bubble', x, y: 312 + rnd() * 10, x0: x, vx: 0, vy: -(18 + rnd() * 30),
            life: 20, size: 1 + rnd() ** 2 * 4.5, phase: rnd() * TAU, wob: 2 + rnd() * 5, surface: 1,
          });
        });
      }
    }

    if (style === 'bloom' && running && textOn) {
      emit('drift', 0.22, dt, () => add({
        kind: 'petal', x: 90 + rnd() * 160, y: 18 + rnd() * 30, vx: (rnd() - 0.5) * 10, vy: 4,
        rot: rnd() * Math.PI * 2, spin: (rnd() - 0.5) * 2, life: 9, size: 0.38 + rnd() * 0.22, phase: rnd() * TAU,
      }));
    }

    if (style === 'bloom') {
      emit('pollen', running ? 5 : 1.5, dt, () => {
        const deg = rnd() * 360;
        const [x, y] = pt(70 + rnd() * 25, deg);
        const a = (deg - 90) * Math.PI / 180;
        add({
          kind: 'spark', x, y, vx: Math.cos(a) * (4 + rnd() * 8), vy: Math.sin(a) * (4 + rnd() * 8) - 4,
          life: 2 + rnd() * 2, size: 0.6 + rnd(), color: rnd() < 0.5 ? colorB : '#fff6d8', drag: 0.3, twinkle: true,
        });
      });
      // Un petalo si chiude: si stacca e cade, ondeggiando.
      const open = Math.ceil(st.frac * 12);
      const now = performance.now();
      if (openPetals !== -1 && open < openPetals && running && now - lastPetalAt > 250) {
        lastPetalAt = now;
        const flower = document.querySelector('.flower');
        let rot = 0;
        if (flower) {
          const m = getComputedStyle(flower).transform;
          if (m && m !== 'none') {
            const v = m.match(/-?[\d.e]+/g).map(Number);
            rot = Math.atan2(v[1], v[0]) * 180 / Math.PI;
          }
        }
        const deg = open * 30 + rot;
        const [x, y] = pt(118, deg);
        add({
          kind: 'petal', x, y, vx: (rnd() - 0.5) * 20, vy: -10, rot: deg * Math.PI / 180,
          spin: (rnd() - 0.5) * 2.4, life: 4.5, size: 1, phase: rnd() * TAU,
        });
      }
      openPetals = open;
    } else {
      openPetals = -1;
    }
  }

  function spawnWeather(w, dt) {
    const [gdx] = fallDir();
    if (w === 'snow') {
      emit('snow', st.running ? 13 : 9, dt, () => {
        const sz = 0.5 + rnd() ** 2 * 1.6;
        add({
          kind: 'flake', x: -40 + rnd() * 420 - gdx * 120, y: -PAD - 4, vx: 0, vy: 16 + sz * 10 + rnd() * 10,
          size: sz, phase: rnd() * TAU, wob: 4 + rnd() * 10, life: 40,
        });
      });
    } else if (w === 'leaves') {
      emit('leaf', st.running ? 0.6 : 0.4, dt, () => add({
        kind: 'petal', leaf: true, x: 20 + rnd() * 300, y: -PAD, vx: 6 + rnd() * 10, vy: 4,
        rot: rnd() * TAU, spin: (rnd() - 0.5) * 3, life: 16, size: 0.4 + rnd() * 0.25, phase: rnd() * TAU,
        color: LEAF_COLORS[(rnd() * LEAF_COLORS.length) | 0],
      }));
    }
  }

  /** Il bordo superiore delle cifre, colonna per colonna (si ricalcola quando cambia l'ora). */
  function updateCaps(gv) {
    if (gv === capVersion) return;
    capVersion = gv;
    for (let i = 0; i < BINS; i++) {
      const x = i * BIN + BIN / 2;
      let top = NaN;
      for (let y = 70; y < 280; y += 1.5) if (glyphAt(x, y)[0] > 0.5) { top = y + 1; break; }
      // la cifra è cambiata sotto la neve: quella neve scivola giù
      if (snow[i] > 0.05 && !(Math.abs(top - cap[i]) <= 2.5)) {
        if (snow[i] > 0.8 && rnd() < 0.6) {
          add({ kind: 'flake', x, y: cap[i] - snow[i], vx: (rnd() - 0.5) * 14, vy: 8, size: 0.8 + rnd() * 0.8, phase: rnd() * TAU, wob: 2, life: 6, loose: true });
        }
        snow[i] = 0;
      }
      cap[i] = top;
    }
  }

  /** Un fiocco tocca la neve o il bordo di una cifra: si posa. */
  function settle(p) {
    if (!textOn || p.loose) return false;
    const i = Math.floor(p.x / BIN);
    if (i < 0 || i >= BINS || !(cap[i] > 0)) return false;
    const top = cap[i] - snow[i];
    if (p.y < top - 0.5 || p.y > cap[i] + 5) return false;
    snow[i] = Math.min(10, snow[i] + 0.45 + p.size * 0.45);
    // la neve non regge pareti ripide: l'eccesso scivola ai lati
    for (let k = 0; k < 3; k++) {
      for (const j of [i - 1, i + 1]) {
        if (j < 0 || j >= BINS || !(cap[j] > 0) || Math.abs(cap[j] - cap[i]) > 4) continue;
        const d = (cap[i] - snow[i]) - (cap[j] - snow[j]);
        if (d < -1.6) { const m = (-d - 1.6) / 2; snow[i] -= m; snow[j] += m; }
      }
    }
    snowLeft = true;
    return true;
  }

  /** Disegna la neve posata e la fa sciogliere piano (più in fretta se ha smesso di nevicare). */
  function snowCaps(dt, w, gv) {
    if (!snowLeft) return;
    if (textOn) updateCaps(gv);
    const melt = (w === 'snow' ? 0.006 : 0.35) * dt;
    let any = false;
    ctx.globalCompositeOperation = 'source-over';
    let run = [];
    const flush = () => {
      if (run.length < 1) { run = []; return; }
      const first = run[0], lastI = run[run.length - 1];
      const shape = () => {
        ctx.beginPath();
        ctx.moveTo(first * BIN, cap[first] + 1);
        ctx.lineTo(first * BIN, cap[first] - snow[first] * 0.6);
        run.forEach((i) => ctx.lineTo(i * BIN + BIN / 2, cap[i] - snow[i]));
        ctx.lineTo((lastI + 1) * BIN, cap[lastI] - snow[lastI] * 0.6);
        ctx.lineTo((lastI + 1) * BIN, cap[lastI] + 1);
        ctx.closePath();
      };
      // ombra azzurra sotto la neve, così si stacca dalle cifre chiare
      ctx.save();
      ctx.shadowColor = 'rgba(40,60,130,.75)';
      ctx.shadowBlur = 2.5 * scale;
      ctx.shadowOffsetY = 1.2 * scale;
      ctx.globalAlpha = 0.97;
      const g = ctx.createLinearGradient(0, cap[first] - 10, 0, cap[first] + 1);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(1, '#c9d8f5');
      ctx.fillStyle = g;
      shape();
      ctx.fill();
      ctx.restore();
      ctx.globalAlpha = 0.6;
      ctx.strokeStyle = 'rgba(120,145,205,.9)';
      ctx.lineWidth = 0.7;
      shape();
      ctx.stroke();
      run = [];
    };
    for (let i = 0; i < BINS; i++) {
      if (snow[i] > 0) snow[i] = Math.max(0, snow[i] - melt);
      const ok = snow[i] > 0.05 && cap[i] > 0;
      if (ok) {
        any = true;
        if (run.length && Math.abs(cap[i] - cap[run[run.length - 1]]) > 4) flush();
        run.push(i);
      } else flush();
    }
    flush();
    ctx.globalAlpha = 1;
    snowLeft = any;
  }

  /* ---------- Disegno ---------- */

  function drawLeaf(p, alpha) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    const sz = 0.9 * (p.size || 1);
    const turn = p.landed ? 0.5 : 0.35 + 0.65 * Math.abs(Math.cos(p.phase + p.age * 2.6)); // gira nell'aria
    ctx.scale(sz, sz * turn);
    ctx.globalAlpha = alpha * 0.95;
    ctx.fillStyle = p.color;
    ctx.beginPath();                                  // foglia appuntita, un po' asimmetrica
    ctx.moveTo(0, 30);
    ctx.bezierCurveTo(-22, 16, -20, -12, 0, -30);
    ctx.bezierCurveTo(18, -10, 24, 14, 0, 30);
    ctx.fill();
    ctx.globalAlpha = alpha * 0.5;
    ctx.strokeStyle = 'rgba(60,30,10,.8)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 38); ctx.lineTo(0, -24);          // gambo e nervatura
    ctx.moveTo(0, 8); ctx.lineTo(-11, -4);
    ctx.moveTo(0, 0); ctx.lineTo(10, -11);
    ctx.moveTo(0, 16); ctx.lineTo(11, 6);
    ctx.stroke();
    ctx.restore();
  }

  function drawPetal(p, alpha) {
    if (p.leaf) { drawLeaf(p, alpha); return; }
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    const sz = 0.9 * (p.size || 1);
    const turn = p.landed ? 0.42 : 0.55 + 0.45 * Math.abs(Math.cos(p.phase + p.age * 2.2)); // si gira nell'aria; posato sta piatto
    ctx.scale(sz, sz * turn);
    const g = ctx.createLinearGradient(0, -28, 0, 28);
    g.addColorStop(0, colorB);
    g.addColorStop(1, colorA);
    ctx.globalAlpha = alpha * 0.9;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 28);
    ctx.bezierCurveTo(-26, 14, -26, -14, 0, -28);
    ctx.bezierCurveTo(26, -14, 26, 14, 0, 28);
    ctx.fill();
    ctx.globalAlpha = alpha * 0.35;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(0, 24); ctx.lineTo(0, -18); ctx.stroke();
    ctx.restore();
  }

  function step(dt) {
    let clipped = false;
    if (st.style === 'liquid') {
      ctx.save();
      ctx.beginPath(); ctx.arc(C, C, 146, 0, TAU); ctx.clip();
      clipped = true;
    }
    const surface = C + 146 - st.frac * 292;
    const keep = [];
    for (const p of parts) {
      p.age += dt;
      if (p.age >= p.life) continue;

      if (p.kind === 'bubble') {
        const top = p.surface && (st.style === 'liquid' || st.style === 'orb') ? surfaceAt(st.style, p.x) : surface;
        if (p.y <= top + p.size) {                 // arriva in superficie: piccolo luccichio
          add({ kind: 'spark', x: p.x, y: top, vx: (rnd() - 0.5) * 10, vy: -6, life: 0.35, size: 0.8 + p.size * 0.3, color: '#ffffff', drag: 2 });
          continue;
        }
        p.vy -= 6 * dt;                            // accelera salendo
        p.y += p.vy * dt;
        p.x0 += Math.tan(tiltLevel()) * p.vy * dt;  // verso l'alto vero, se il telefono è inclinato
        p.x = p.x0 + Math.sin(p.phase + p.age * 3) * p.wob;
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.5;
        ctx.strokeStyle = 'rgba(255,255,255,.75)';
        ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.stroke();
        ctx.globalAlpha = 0.6;
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(p.x - p.size * 0.35, p.y - p.size * 0.35, Math.max(0.4, p.size * 0.28), 0, TAU); ctx.fill();
      } else if (p.kind === 'flake') {              // fiocco di neve: scende piano, ondeggiando
        const [gdx, gdy] = fallDir();
        const side = Math.sin(p.phase + p.age * 1.3) * p.wob + p.vx;
        p.x += (side * gdy + p.vy * gdx) * dt;
        p.y += (p.vy * gdy - side * gdx) * dt;
        if (p.y > 340 + PAD || p.x < -PAD || p.x > 340 + PAD) continue;
        if ((st.style === 'liquid' || st.style === 'orb') && Math.hypot(p.x - C, p.y - C) < (st.style === 'orb' ? 128 : 146)
          && p.y >= surfaceAt(st.style, p.x)) {      // cade nel liquido: si scioglie con un cerchio
          if (rnd() < 0.35) add({ kind: 'ripple', x: p.x, y: p.y, r0: 1, r1: 5 + p.size * 3, life: 0.6, width: 0.6, alpha: 0.35, color: '#ffffff', flat: true });
          continue;
        }
        if (settle(p)) continue;
        const k = p.age / p.life;
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = (p.loose ? 1 - k : Math.min(1, p.age * 2)) * 0.25;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 2.2, 0, TAU); ctx.fill();
        ctx.globalAlpha *= 3.4;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
      } else if (p.kind === 'ripple') {              // anello che si allarga dal punto toccato
        const k = p.age / p.life;
        const r = p.r0 + (p.r1 - p.r0) * (1 - (1 - k) ** 2.2);
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.width * (1 - k * 0.6);
        ctx.globalAlpha = (1 - k) ** 1.5 * p.alpha;
        if (p.flat) {                               // sul pelo del liquido: un'ellisse schiacciata
          ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.22, -tiltLevel(), 0, TAU); ctx.stroke();
        } else {
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke();
        }
      } else if (p.kind === 'drop') {                // goccia o granello che vola e ricade
        const [gdx, gdy] = fallDir();
        p.vx += (p.g || 260) * gdx * dt;
        p.vy += (p.g || 260) * gdy * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        const floor = p.floor !== undefined && (st.style === 'liquid' || st.style === 'orb') ? surfaceAt(st.style, p.x) : p.floor;
        if (floor !== undefined && p.vx * gdx + p.vy * gdy > 0 && p.y >= floor) {
          if (p.splash) add({ kind: 'ripple', x: p.x, y: floor, r0: 1, r1: 7 + p.size * 3, life: 0.5, width: 0.8, alpha: 0.6, color: '#ffffff', flat: true });
          continue;
        }
        const k = p.age / p.life;
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = (k < 0.8 ? 1 : 1 - (k - 0.8) / 0.2) * (p.alpha || 0.9);
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
        if (p.shine) {
          ctx.globalAlpha *= 0.9;
          ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.arc(p.x - p.size * 0.3, p.y - p.size * 0.3, p.size * 0.35, 0, TAU); ctx.fill();
        }
      } else if (p.kind === 'glint') {               // luccichio sulle cifre
        const k = p.age / p.life;
        const a = Math.sin(Math.PI * Math.min(1, k));
        const s = p.size * (0.5 + 0.5 * a);
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = p.color;
        ctx.globalAlpha = a * 0.35;
        ctx.beginPath(); ctx.arc(p.x, p.y, s * 0.9, 0, TAU); ctx.fill();
        ctx.globalAlpha = a;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(p.x - s, p.y); ctx.lineTo(p.x + s, p.y);
        ctx.moveTo(p.x, p.y - s * 0.7); ctx.lineTo(p.x, p.y + s * 0.7);
        ctx.stroke();
      } else if (p.kind === 'petal' && p.landed) {   // posato su una cifra: aspetta, poi scivola giù
        p.rest -= dt;
        if (p.rest <= 0) {
          p.x += p.slide * dt;
          p.y += 5 * dt;
          if (glyphAt(p.x, p.y + 4 * (p.size || 1))[0] < 0.5) { p.landed = false; p.vy = 6; p.vx = p.slide; }
        }
        p.rot += (Math.round(p.rot / Math.PI) * Math.PI + Math.PI / 2 - p.rot) * Math.min(1, dt * 3);
        const k = p.age / p.life;
        drawPetal(p, k < 0.8 ? 1 : 1 - (k - 0.8) / 0.2);
      } else if (p.kind === 'petal') {
        p.vy = Math.min(p.vy + 26 * dt, 34);       // cade piano, con resistenza dell'aria
        const [gdx, gdy] = fallDir();              // verso il basso vero; di lato ondeggia
        const side = p.vx + Math.sin(p.phase + p.age * 1.8) * 22;
        p.x += (side * gdy + p.vy * gdx) * dt;
        p.y += (p.vy * gdy - side * gdx) * dt;
        p.rot += p.spin * dt;
        if (textOn && (p.landings || 0) < 2 && glyphAt(p.x, p.y + 4 * (p.size || 1))[0] > 0.5) {
          p.landed = true;
          p.landings = (p.landings || 0) + 1;
          p.rest = 1.5 + rnd() * 2.5;
          p.slide = (glyphNormal(p.x, p.y + 4)[0] >= 0 ? 1 : -1) * (6 + rnd() * 8);
          p.life = Math.max(p.life, p.age + p.rest + 4);
          add({ kind: 'glint', x: p.x, y: p.y, life: 0.4, size: 4, color: p.leaf ? '#ffd9a0' : colorB });
        }
        const k = p.age / p.life;
        drawPetal(p, k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25);
      } else if (p.kind === 'star') {
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (textOn && p.age - (p.lg || 0) > 0.03 && glyphAt(p.x, p.y)[0] > 0.5) {
          p.lg = p.age;
          add({ kind: 'glint', x: p.x, y: p.y, life: 0.5, size: 4 + rnd() * 3, color: '#ffffff' });
        }
        const k = p.age / p.life;
        const a = Math.sin(Math.PI * k);
        const tx = p.x - p.vx * 0.12, ty = p.y - p.vy * 0.12;
        const g = ctx.createLinearGradient(p.x, p.y, tx, ty);
        g.addColorStop(0, 'rgba(255,255,255,1)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a;
        ctx.strokeStyle = g;
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(tx, ty); ctx.stroke();
      } else {                                      // scintilla / polvere / polline
        const damp = Math.exp(-(p.drag || 1) * dt);
        p.vx *= damp; p.vy *= damp;
        p.x += p.vx * dt; p.y += p.vy * dt;
        bounce(p, p.dart || rnd() < 0.15);
        const k = p.age / p.life;
        let a = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
        if (p.twinkle) a *= 0.6 + 0.4 * Math.sin(p.age * 9 + p.x);
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = p.color;
        ctx.globalAlpha = a * 0.22;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 3.2, 0, TAU); ctx.fill();
        ctx.globalAlpha = a * 0.95;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
      }
      keep.push(p);
    }
    parts = keep;
    if (clipped) ctx.restore();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function loop(t) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016);
    last = t;
    if (!canvas || document.hidden) return;
    const off = reduce.matches || st.style === 'minimal' || document.body.classList.contains('dragging-dial');
    const w = reduce.matches ? null : weather();
    if (off && !parts.length && !w && !snowLeft) {
      if (canvas.dataset.dirty) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); delete canvas.dataset.dirty; }
      return;
    }
    if (t - colorAt > 300) { readColors(); colorAt = t; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, PAD * scale, PAD * scale);
    const gv = F.glyphs && (TEXT_FX[st.style] || w || snowLeft) && !reduce.matches ? F.glyphs.update() : -1;
    textOn = gv >= 0;
    light(t);
    if (!off) spawn(dt);
    if (w) spawnWeather(w, dt);
    if (w === 'snow' && textOn) updateCaps(gv);
    step(dt);
    snowCaps(dt, w, gv);
    canvas.dataset.dirty = '1';
  }

  function update(style, frac, elapsed) {
    if (style !== st.style) { parts = []; openPetals = -1; }
    st.style = style;
    st.frac = frac;
    st.elapsed = elapsed;
    st.running = document.body.classList.contains('running');
  }

  /* ---------- Al tocco ----------
   * Ogni stile risponde a modo suo al dito (x, y nel viewBox del quadrante):
   * il liquido schizza e fa bolle, la clessidra sputa granelli di sabbia,
   * i petali perdono polline e qualche petalo, le orbite si riempiono di polvere di stelle,
   * l'anello manda scintille e un'onda di luce.
   */
  let lastMoveAt = 0;
  function burst(x, y, n, opts) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, sp = opts.speed * (0.35 + rnd() * 0.65);
      add({
        kind: 'spark', x, y, vx: Math.cos(a) * sp + (opts.vx || 0), vy: Math.sin(a) * sp + (opts.vy || 0) - (opts.up || 0),
        life: opts.life * (0.6 + rnd() * 0.6), size: opts.size * (0.5 + rnd()), color: opts.colors[i % opts.colors.length],
        drag: opts.drag || 2.2, twinkle: opts.twinkle,
      });
    }
  }

  /** Il dito scuote la neve dalle cifre e fa volare le foglie posate. */
  function pokeWeather(x, y, tap, vx) {
    if (snowLeft) {
      for (let i = 0; i < BINS; i++) {
        const bx = i * BIN + BIN / 2;
        if (snow[i] < 0.3 || Math.abs(bx - x) > (tap ? 34 : 16) || Math.abs(cap[i] - y) > 50) continue;
        const n = Math.min(3, Math.ceil(snow[i] / 2));
        for (let k = 0; k < n; k++) {
          add({
            kind: 'flake', loose: true, x: bx + (rnd() - 0.5) * 3, y: cap[i] - snow[i] * rnd(), vx: (bx - x) * 0.8 + vx * 0.05 + (rnd() - 0.5) * 16,
            vy: 10 + rnd() * 30, size: 0.6 + rnd() * 0.9, phase: rnd() * TAU, wob: 3, life: 2.5 + rnd() * 1.5,
          });
        }
        snow[i] = 0;
      }
    }
    for (const p of parts) {
      if (p.leaf && p.landed && Math.hypot(p.x - x, p.y - y) < (tap ? 45 : 22)) {
        p.landed = false; p.landings = 9; p.vy = -18 - rnd() * 14; p.vx = (p.x - x) * 0.9 + vx * 0.05;
        p.spin = (rnd() - 0.5) * 6;
        p.life = Math.max(p.life, p.age + 5);
      }
    }
  }

  function poke(style, x, y, kind, vx = 0, vy = 0) {
    // Un tocco è un gesto voluto: la grafica risponde anche con «riduci movimento».
    if (!canvas) return;
    const tap = kind === 'tap';
    const now = performance.now();
    if (!tap) {                                   // il dito che scorre: non più di ~30 effetti al secondo
      if (now - lastMoveAt < 33) return;
      lastMoveAt = now;
    }
    const speed = Math.min(900, Math.hypot(vx, vy));
    pokeWeather(x, y, tap, vx);
    const ring = (r1, alpha = 0.7, color = colorB, width = 1.6) => add({ kind: 'ripple', x, y, r0: 2, r1, life: 0.9, width, alpha, color });

    if (style === 'liquid' || style === 'orb') {
      const R = style === 'orb' ? 128 : 146;
      if (Math.hypot(x - C, y - C) > R) return;
      // pelo del liquido sullo schermo (per l'ampolla, in prospettiva, è una stima)
      const surface = surfaceAt(style, x);
      const inLiquid = y > surface + 4;
      if (inLiquid) {
        // bolle che si staccano dal dito e salgono
        const n = tap ? 7 + Math.round(rnd() * 5) : Math.min(4, 1 + Math.round(speed / 200));
        for (let i = 0; i < n; i++) {
          const bx = x + (rnd() - 0.5) * (tap ? 16 : 8);
          add({
            kind: 'bubble', x: bx, x0: bx, y: y + (rnd() - 0.5) * 10, vx: 0, vy: -(14 + rnd() * 34),
            life: 10, size: 0.8 + rnd() ** 2 * (tap ? 4.2 : 2.6), phase: rnd() * TAU, wob: 1.5 + rnd() * 3.5, surface,
          });
        }
        if (tap) ring(26, 0.35, '#ffffff', 1.1);
      } else if (style === 'orb' && tap) ring(30, 0.4, '#ffffff', 1);
      if (style === 'liquid' && (!inLiquid || y - surface < 40)) {
        // vicino al pelo del liquido: schizzi che ricadono e cerchi sulla superficie
        const n = tap ? 9 + Math.round(rnd() * 6) : Math.min(6, Math.round(speed / 120));
        for (let i = 0; i < n; i++) {
          const a = -Math.PI / 2 + (rnd() - 0.5) * 1.5;
          const sp = (tap ? 70 : 40 + speed * 0.12) * (0.5 + rnd() * 0.8);
          add({
            kind: 'drop', x: x + (rnd() - 0.5) * 8, y: surface - 1, vx: Math.cos(a) * sp + vx * 0.05, vy: Math.sin(a) * sp,
            g: 300, life: 2, size: 0.8 + rnd() * 1.8, color: rnd() < 0.5 ? colorB : colorA, alpha: 0.95, shine: true, floor: surface, splash: true,
          });
        }
        if (tap) {
          add({ kind: 'ripple', x, y: surface, r0: 3, r1: 60, life: 1.3, width: 1.4, alpha: 0.55, color: '#ffffff', flat: true });
          add({ kind: 'ripple', x, y: surface, r0: 2, r1: 34, life: 1.0, width: 1, alpha: 0.45, color: colorB, flat: true });
        }
      }
      return;
    }

    if (style === 'hourglass') {
      // granelli di sabbia che saltano via dal vetro
      const n = tap ? 14 : 3;
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (rnd() - 0.5) * 2.2;
        const sp = (tap ? 60 : 30) * (0.4 + rnd());
        add({
          kind: 'drop', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 240, life: 0.9 + rnd() * 0.6,
          size: 0.5 + rnd() * 0.9, color: rnd() < 0.6 ? '#e8c58f' : '#fff1d2', alpha: 0.9,
        });
      }
      if (tap) ring(30, 0.35, '#ffffff', 1);
      return;
    }

    if (style === 'bloom') {
      burst(x, y, tap ? 16 : 3, { speed: tap ? 60 : 25, life: 2.2, size: 1, colors: [colorB, '#fff6d8'], drag: 1.2, up: 10, twinkle: true, vx: vx * 0.05, vy: vy * 0.05 });
      if (tap && Math.hypot(x - C, y - C) > 60) {
        // un petalo si stacca dove hai toccato
        const n = 1 + (rnd() < 0.4 ? 1 : 0);
        for (let i = 0; i < n; i++) {
          add({
            kind: 'petal', x: x + (rnd() - 0.5) * 12, y, vx: (x - C) * 0.2 + (rnd() - 0.5) * 20, vy: -18 - rnd() * 10,
            rot: Math.atan2(y - C, x - C) + Math.PI / 2, spin: (rnd() - 0.5) * 3, life: 5, size: 0.55 + rnd() * 0.25, phase: rnd() * TAU,
          });
        }
      }
      return;
    }

    if (style === 'orbit') {
      burst(x, y, tap ? 22 : 4, { speed: tap ? 90 : 30, life: 1.6, size: 0.9, colors: ['#ffffff', colorB, colorA], drag: 1.1, twinkle: true, vx: vx * 0.08, vy: vy * 0.08 });
      if (tap) {
        ring(44, 0.5, '#ffffff', 1);
        // una stella cadente parte dal dito
        const a = (200 + rnd() * 50) * Math.PI / 180, sp = 260 + rnd() * 120;
        add({ kind: 'star', x, y, vx: Math.cos(a) * sp, vy: -Math.sin(a) * sp, life: 0.6, size: 1.3 });
      }
      return;
    }

    // Essenziale, Anello, Segmenti: scintille e un'onda di luce
    const minimal = style === 'minimal';
    burst(x, y, tap ? (minimal ? 8 : 18) : 3, {
      speed: tap ? 110 : 40, life: 0.9, size: minimal ? 0.7 : 1.1, colors: minimal ? ['#ffffff'] : [colorA, colorB, '#ffffff'],
      drag: 2.4, vx: vx * 0.1, vy: vy * 0.1,
    });
    if (tap) {
      ring(minimal ? 40 : 56, minimal ? 0.4 : 0.75, minimal ? '#ffffff' : colorB, minimal ? 1 : 1.8);
      if (!minimal) ring(30, 0.4, colorA, 1.2);
    }
  }

  F.fx = { init, update, poke };
})(window.Fokus);
