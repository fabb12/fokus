/**
 * Fokus — inclinazione e scossoni del dispositivo (giroscopio e accelerometro).
 *
 * Sul telefono (o su un tablet) il quadrante "sente" la gravità:
 * - Liquido e Ampolla: il pelo del liquido resta orizzontale quando inclini
 *   il telefono, ondeggia con un po' d'inerzia e sciaborda se lo scuoti.
 * - Clessidra: uno scossone la fa girare; i granelli cadono verso il basso vero.
 * - Fioritura: i petali pendono verso il basso, quelli che cadono seguono la gravità.
 * - Orbite: il cielo stellato si sposta un poco, come visto in prospettiva.
 *
 * Senza sensori (computer) non succede nulla. Su iPhone/iPad serve il permesso:
 * viene chiesto al primo tocco, solo con uno stile che lo usa.
 *
 * Coordinate dello schermo: x verso destra, y verso il basso.
 *   F.tilt.gx, gy   gravità nel piano dello schermo (0 a telefono piatto, ~1 in verticale)
 *   F.tilt.fall     direzione della gravità sullo schermo (radianti, 0 = giù, + = verso destra)
 *   F.tilt.level    inclinazione del pelo del liquido (con inerzia e ondeggiamento)
 *   F.tilt.onJolt(fn)  fn(ax, ay, forza): uno scossone (accelerazione del telefono)
 */
(function (F) {
  'use strict';

  const STYLES = { liquid: 1, orb: 1, hourglass: 1, bloom: 1, orbit: 1 };
  const MAX_LEVEL = 0.95;                // il liquido non si inclina oltre ~55°
  const reduce = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  const T = {
    active: false,                       // arrivano dati veri dai sensori
    gx: 0, gy: 0, fall: 0, level: 0, levelVel: 0,
    onJolt(fn) { jolts.push(fn); },
    onFrame(fn) { frames.push(fn); },
    wants: (style) => !!STYLES[style],
  };
  const jolts = [], frames = [];
  let rawX = 0, rawY = 0, have = false;  // gravità grezza (dall'orientamento)
  let ax = 0, ay = 0;                    // accelerazione del telefono, sullo schermo
  let lastJolt = 0, raf = 0, last = 0;

  // Angolo dello schermo rispetto al telefono (verticale, orizzontale…)
  const screenAngle = () => {
    const o = screen.orientation;
    const a = o && typeof o.angle === 'number' ? o.angle : (typeof window.orientation === 'number' ? window.orientation : 0);
    return a * Math.PI / 180;
  };
  // Dal riferimento del telefono (x a destra, y verso l'alto) a quello dello schermo (y verso il basso).
  function toScreen(dx, dy) {
    const a = screenAngle(), c = Math.cos(a), s = Math.sin(a);
    return [dx * c - dy * s, -(dx * s + dy * c)];
  }

  function onOrientation(e) {
    if (e.beta == null || e.gamma == null) return;
    const b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180;
    // la gravità vista dal telefono: x = sin γ cos β, y (verso l'alto) = −sin β
    [rawX, rawY] = toScreen(Math.sin(g) * Math.cos(b), -Math.sin(b));
    if (!have) { have = true; T.gx = rawX; T.gy = rawY; }
    start();
  }

  function onMotion(e) {
    const a = e.acceleration;
    if (!a || a.x == null) return;
    const [sx, sy] = toScreen(a.x, a.y);
    ax = sx; ay = sy;
    const m = Math.hypot(sx, sy);
    const now = performance.now();
    if (m > 3.5 && now - lastJolt > 280 && T.active && !reduce.matches) {
      lastJolt = now;
      const k = Math.min(1, (m - 3.5) / 9);
      jolts.forEach((fn) => { try { fn(sx / m, sy / m, k); } catch (err) { /* niente */ } });
    }
  }

  function start() {
    if (raf) return;
    T.active = true;
    last = 0;
    raf = requestAnimationFrame(tick);
  }

  function tick(t) {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016);
    last = t;
    if (document.hidden) return;
    // gravità addolcita (i sensori tremano un po')
    const k = 1 - Math.exp(-dt * 10);
    T.gx += (rawX - T.gx) * k;
    T.gy += (rawY - T.gy) * k;
    const m = Math.hypot(T.gx, T.gy);
    // a telefono quasi piatto la direzione non conta: si torna al "giù" normale
    const w = m < 0.12 ? 0 : m > 0.4 ? 1 : (m - 0.12) / 0.28;
    T.fall = Math.atan2(T.gx, T.gy) * w;

    if (reduce.matches) {
      T.level = Math.max(-MAX_LEVEL, Math.min(MAX_LEVEL, T.fall));
      T.levelVel = 0;
    } else {
      // il pelo del liquido insegue la gravità come una molla poco smorzata: ondeggia
      const target = Math.max(-MAX_LEVEL, Math.min(MAX_LEVEL, T.fall));
      const om = 6, zeta = 0.22;
      let acc = om * om * (target - T.level) - 2 * zeta * om * T.levelVel;
      acc += -ax * 1.5 * w;        // il telefono che accelera di lato lascia indietro il liquido
      T.levelVel += acc * dt;
      T.level += T.levelVel * dt;
      if (T.level > 1.2) { T.level = 1.2; T.levelVel = 0; }
      if (T.level < -1.2) { T.level = -1.2; T.levelVel = 0; }
    }
    ax *= Math.exp(-dt * 12);
    ay *= Math.exp(-dt * 12);
    frames.forEach((fn) => { try { fn(dt); } catch (err) { /* niente */ } });
  }

  let listening = false;
  function listen() {
    if (listening) return;
    listening = true;
    window.addEventListener('deviceorientation', onOrientation);
    window.addEventListener('devicemotion', onMotion);
  }

  // iPhone/iPad: il permesso si può chiedere solo dentro un tocco.
  const needsPermission = typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function';
  const KEY = 'fokus.tilt';
  let asked = false;
  function askOnTap() {
    if (asked || have) return;
    if (!STYLES[document.body.dataset.dial]) return;
    let prev = null;
    try { prev = localStorage.getItem(KEY); } catch (e) { /* niente */ }
    asked = true;
    if (prev === 'denied') return;
    const reqs = [DeviceOrientationEvent.requestPermission()];
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') reqs.push(DeviceMotionEvent.requestPermission());
    Promise.all(reqs.map((p) => p.catch(() => 'denied'))).then((r) => {
      if (r[0] !== 'granted') { try { localStorage.setItem(KEY, 'denied'); } catch (e) { /* niente */ } }
    });
  }

  if (typeof window.DeviceOrientationEvent !== 'undefined') {
    // Dove il permesso non serve (Android) i dati arrivano subito;
    // su iPhone/iPad arrivano solo dopo il permesso, chiesto al primo tocco.
    listen();
    if (needsPermission) document.addEventListener('pointerup', askOnTap, true);
  }

  F.tilt = T;
})(window.Fokus);
