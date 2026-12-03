/**
 * Fokus — effetti animati del quadrante su <canvas>: scintille che si staccano
 * dal punto dell'anello, bolle che salgono nel liquido, petali che cadono,
 * stelle cadenti e polvere di cometa. Usa i colori del tema in tempo reale,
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
  const acc = {}; // accumulatori di emissione (particelle per secondo → frazioni)

  function init(dial) {
    canvas = document.createElement('canvas');
    canvas.className = 'fx';
    canvas.setAttribute('aria-hidden', 'true');
    dial.insertBefore(canvas, dial.querySelector('.dial-center'));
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

    if (style === 'liquid') {
      const surface = C + 146 - frac * 292;
      if (surface < 300) {
        emit('bubble', running ? 7 : 1.5, dt, () => {
          const x = C + (rnd() - 0.5) * 200;
          add({
            kind: 'bubble', x, y: 312 + rnd() * 10, x0: x, vx: 0, vy: -(18 + rnd() * 30),
            life: 20, size: 1 + rnd() ** 2 * 4.5, phase: rnd() * TAU, wob: 2 + rnd() * 5, surface,
          });
        });
      }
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

  /* ---------- Disegno ---------- */

  function drawPetal(p, alpha) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.scale(0.9, 0.9 * (0.55 + 0.45 * Math.abs(Math.cos(p.phase + p.age * 2.2)))); // si gira nell'aria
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
        if (p.y <= surface + p.size) {             // arriva in superficie: piccolo luccichio
          add({ kind: 'spark', x: p.x, y: surface, vx: (rnd() - 0.5) * 10, vy: -6, life: 0.35, size: 0.8 + p.size * 0.3, color: '#ffffff', drag: 2 });
          continue;
        }
        p.vy -= 6 * dt;                            // accelera salendo
        p.y += p.vy * dt;
        p.x = p.x0 + Math.sin(p.phase + p.age * 3) * p.wob;
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.5;
        ctx.strokeStyle = 'rgba(255,255,255,.75)';
        ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.stroke();
        ctx.globalAlpha = 0.6;
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(p.x - p.size * 0.35, p.y - p.size * 0.35, Math.max(0.4, p.size * 0.28), 0, TAU); ctx.fill();
      } else if (p.kind === 'petal') {
        p.vy = Math.min(p.vy + 26 * dt, 34);       // cade piano, con resistenza dell'aria
        p.x += (p.vx + Math.sin(p.phase + p.age * 1.8) * 22) * dt;
        p.y += p.vy * dt;
        p.rot += p.spin * dt;
        const k = p.age / p.life;
        drawPetal(p, k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25);
      } else if (p.kind === 'star') {
        p.x += p.vx * dt; p.y += p.vy * dt;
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
    if (off && !parts.length) {
      if (canvas.dataset.dirty) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); delete canvas.dataset.dirty; }
      return;
    }
    if (t - colorAt > 300) { readColors(); colorAt = t; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, PAD * scale, PAD * scale);
    if (!off) spawn(dt);
    step(dt);
    canvas.dataset.dirty = '1';
  }

  function update(style, frac, elapsed) {
    if (style !== st.style) { parts = []; openPetals = -1; }
    st.style = style;
    st.frac = frac;
    st.elapsed = elapsed;
    st.running = document.body.classList.contains('running');
  }

  F.fx = { init, update };
})(window.Fokus);
