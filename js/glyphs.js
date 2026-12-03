/**
 * Fokus — la forma delle cifre dell'ora, perché la grafica possa interagire con loro.
 *
 * Ridisegna il testo di #time in un canvas nascosto, nella stessa posizione in cui
 * appare sul quadrante. Il canvas copre la stessa area dei canvas degli effetti
 * (il quadrante più il 10% per lato) e ha tre canali:
 *   rosso  le cifre, nitide
 *   verde  le cifre sfocate poco (i bordi, per rilievo e collisioni)
 *   blu    le cifre sfocate molto (un alone attorno alla loro forma)
 * gl.js lo usa come texture; fx.js ne legge una versione ridotta per far
 * rimbalzare, posare o scivolare le particelle sulle cifre.
 */
(function (F) {
  'use strict';

  const cv = document.createElement('canvas');
  const cx = cv.getContext('2d');
  const MASK = 136;                       // risoluzione della maschera per le collisioni
  const small = document.createElement('canvas');
  small.width = small.height = MASK;
  const sx = small.getContext('2d', { willReadFrequently: true });
  const canBlur = !!cx && typeof cx.filter === 'string' && (() => { cx.filter = 'blur(2px)'; return cx.filter === 'blur(2px)'; })();

  let key = '', version = 0, text = '', rectAt = -1e9, rects = null;
  let mask = null, maskVersion = -1;

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { key = ''; rectAt = -1e9; });
  window.addEventListener('resize', () => { rectAt = -1e9; });

  function measure() {
    const el = document.getElementById('time'), dial = document.querySelector('.dial');
    if (!el || !dial) return null;
    const d = dial.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (!d.width || !r.width) return null;
    // area dei canvas degli effetti: il quadrante più il 10% per lato
    return { el, left: d.left - d.width * 0.1, top: d.top - d.height * 0.1, w: d.width * 1.2, r };
  }

  function draw(m, size) {
    const cs = getComputedStyle(m.el);
    const s = size / m.w;
    const fs = parseFloat(cs.fontSize) * s;
    if (cv.width !== size) { cv.width = size; cv.height = size; }
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.globalCompositeOperation = 'source-over';
    cx.globalAlpha = 1;
    if (canBlur) cx.filter = 'none';
    cx.fillStyle = '#000';
    cx.fillRect(0, 0, size, size);
    cx.font = `${cs.fontStyle} ${cs.fontWeight} ${fs}px ${cs.fontFamily}`;
    cx.textAlign = 'center';
    cx.textBaseline = 'alphabetic';
    const ls = (parseFloat(cs.letterSpacing) || 0) * s;

    // cifre a larghezza fissa, come nell'HTML (tabular-nums)
    const chars = [...text];
    let dw = 0;
    for (let d = 0; d < 10; d++) dw = Math.max(dw, cx.measureText(String(d)).width);
    const ws = chars.map((ch) => (/\d/.test(ch) ? dw : cx.measureText(ch).width));
    const total = ws.reduce((a, b) => a + b, 0) + ls * Math.max(0, ws.length - 1);
    const mz = cx.measureText('0');
    const asc = mz.actualBoundingBoxAscent || fs * 0.7, desc = mz.actualBoundingBoxDescent || 0;
    const cxp = (m.r.left + m.r.width / 2 - m.left) * s;
    const cyp = (m.r.top + m.r.height / 2 - m.top) * s;
    const base = cyp + (asc - desc) / 2;
    const xs = [];
    let x = cxp - total / 2;
    ws.forEach((w) => { xs.push(x + w / 2); x += w + ls; });
    const fill = (dx, dy) => chars.forEach((ch, i) => cx.fillText(ch, xs[i] + dx, base + dy));

    const paint = (color, blur) => {
      cx.fillStyle = color;
      if (blur <= 0) { fill(0, 0); return; }
      if (canBlur) { cx.filter = `blur(${blur.toFixed(1)}px)`; fill(0, 0); cx.filter = 'none'; return; }
      // senza ctx.filter (vecchi Safari): tante copie spostate approssimano la sfocatura
      const pts = [[0, 0]];
      [0.55, 1.25].forEach((k, j) => { for (let i = 0; i < 12; i++) { const a = (i + j * 0.5) * Math.PI / 6; pts.push([Math.cos(a) * blur * k, Math.sin(a) * blur * k]); } });
      cx.globalAlpha = 1 / pts.length;
      pts.forEach(([dx, dy]) => fill(dx, dy));
      cx.globalAlpha = 1;
    };
    cx.globalCompositeOperation = 'lighter';
    paint('#0000ff', fs * 0.2);
    paint('#00ff00', fs * 0.055);
    paint('#ff0000', 0);
    cx.globalCompositeOperation = 'source-over';
  }

  /**
   * Aggiorna il disegno se il testo, la posizione o il font sono cambiati.
   * @returns {number} la versione del disegno (cambia a ogni ridisegno), −1 se non disponibile
   */
  function update() {
    if (!cx) return -1;
    const el = document.getElementById('time');
    const now = performance.now();
    const t = el ? el.textContent : '';
    if (t !== text || now - rectAt > 500 || !rects) { rects = measure(); rectAt = now; }
    if (!rects) return -1;
    text = t;
    const cs = getComputedStyle(rects.el);
    const size = Math.max(64, Math.min(1024, Math.round(rects.w * Math.min(2, window.devicePixelRatio || 1))));
    const r = rects.r;
    const k = [text, size, Math.round(r.left - rects.left), Math.round(r.top - rects.top), Math.round(r.width), Math.round(rects.w),
      cs.fontSize, cs.fontWeight, cs.fontFamily, cs.letterSpacing].join('|');
    if (k !== key) { key = k; draw(rects, size); version++; }
    return version;
  }

  /** Legge la maschera (r: cifre, g: bordi sfocati) in coordinate del canvas effetti, 0..1. */
  function sample(u, v) {
    if (maskVersion !== version) {
      sx.clearRect(0, 0, MASK, MASK);
      sx.drawImage(cv, 0, 0, MASK, MASK);
      mask = sx.getImageData(0, 0, MASK, MASK).data;
      maskVersion = version;
    }
    const x = Math.floor(u * MASK), y = Math.floor(v * MASK);
    if (!mask || x < 0 || y < 0 || x >= MASK || y >= MASK) return [0, 0];
    const i = (y * MASK + x) * 4;
    return [mask[i] / 255, mask[i + 1] / 255];
  }

  F.glyphs = { update, sample, canvas: cv };
})(window.Fokus);
