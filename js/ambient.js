/**
 * Fokus — suoni d'ambiente generati al volo con la Web Audio API.
 * Nessun file audio da scaricare: ogni suono è costruito da buffer di rumore
 * "loopabili" (la coda sfuma nell'inizio, così il giro non si sente),
 * da oscillatori e da filtri, con modulazioni lente (LFO) per renderlo vivo.
 *
 * Elenco e descrizioni sono in config.js (F.AMBIENTS).
 */
(function (F) {
  'use strict';

  const SECONDS = 9;
  // Guadagno per suono, calibrato perché a parità di volume abbiano un'intensità simile.
  const LEVEL = {
    brown: 0.9, pink: 0.67, white: 0.45, rain: 0.8, water: 0.75, underwater: 0.48, fire: 0.72,
    fan: 0.79, ac: 0.79, server: 0.62, generator: 0.92, dryer: 0.56,
    plane: 0.8, train: 0.8, carrain: 0.79, drone: 0.41,
  };
  const rand = Math.random;
  const cache = new Map(); // buffer già generati, per tipo

  let active = null; // { id, out, nodes }

  /* ---------- Generatori di campioni ---------- */

  function white(a) {
    for (let i = 0; i < a.length; i++) a[i] = (rand() * 2 - 1) * 0.5;
  }

  function brown(a) {
    let last = 0;
    for (let i = 0; i < a.length; i++) {
      last = (last + 0.02 * (rand() * 2 - 1)) / 1.02;
      a[i] = last * 3.5;
    }
  }

  // Rumore rosa (filtro di Paul Kellet): più morbido del bianco.
  function pink(a) {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < a.length; i++) {
      const w = rand() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;    b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;    b5 = -0.7616 * b5 - w * 0.016898;
      a[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  }

  // Gocce: brevi scoppi di rumore che decadono, più qualche "plink" tonale.
  function drops(a, sr) {
    const count = Math.floor((a.length / sr) * 90);
    for (let d = 0; d < count; d++) {
      const pos = Math.floor(rand() * a.length);
      const len = Math.floor(sr * (0.002 + rand() * 0.01));
      const amp = 0.04 + rand() ** 3 * 0.5;
      for (let j = 0; j < len && pos + j < a.length; j++) {
        a[pos + j] += (rand() * 2 - 1) * amp * Math.exp(-j / (len * 0.25));
      }
    }
    const plinks = Math.floor((a.length / sr) * 4);
    for (let d = 0; d < plinks; d++) {
      const pos = Math.floor(rand() * a.length);
      const len = Math.floor(sr * 0.03);
      const f = 1500 + rand() * 2500;
      for (let j = 0; j < len && pos + j < a.length; j++) {
        a[pos + j] += Math.sin((2 * Math.PI * f * j) / sr) * 0.06 * Math.exp(-j / (len * 0.2));
      }
    }
  }

  // Gocce sul tetto dell'auto: fitte e "tonde", da ovattare col filtro.
  function patter(a, sr) {
    const count = Math.floor((a.length / sr) * 160);
    for (let d = 0; d < count; d++) {
      const pos = Math.floor(rand() * a.length);
      const len = Math.floor(sr * (0.006 + rand() * 0.02));
      const f = 180 + rand() * 260;
      const amp = 0.05 + rand() ** 2 * 0.35;
      for (let j = 0; j < len && pos + j < a.length; j++) {
        const env = Math.exp(-j / (len * 0.18));
        a[pos + j] += (Math.sin((2 * Math.PI * f * j) / sr) * 0.7 + (rand() * 2 - 1) * 0.3) * amp * env;
      }
    }
  }

  // Bolle: brevi toni con frequenza che sale, tipici dell'acqua.
  function bubbles(a, sr) {
    const count = Math.floor((a.length / sr) * 7);
    for (let d = 0; d < count; d++) {
      const pos = Math.floor(rand() * a.length);
      const len = Math.floor(sr * (0.02 + rand() * 0.05));
      const f0 = 300 + rand() * 700;
      const amp = 0.08 + rand() * 0.22;
      let phase = 0;
      for (let j = 0; j < len && pos + j < a.length; j++) {
        const k = j / len;
        phase += (2 * Math.PI * f0 * (1 + k * 0.9)) / sr;
        a[pos + j] += Math.sin(phase) * amp * Math.sin(Math.PI * k) ** 2;
      }
    }
  }

  // Crepitio del camino: scricchiolii fitti e qualche schiocco più deciso, a grappoli.
  function crackle(a, sr) {
    const secs = a.length / sr;
    const clusters = Math.floor(secs * 3);
    for (let c = 0; c < clusters; c++) {
      const center = rand() * a.length;
      const n = 2 + Math.floor(rand() * 9);
      for (let k = 0; k < n; k++) {
        const pos = Math.floor(center + (rand() - 0.5) * sr * 0.35);
        if (pos < 0) continue;
        const len = Math.floor(sr * (0.0005 + rand() * 0.003));
        const amp = 0.1 + rand() ** 2 * 0.7;
        for (let j = 0; j < len && pos + j < a.length; j++) {
          a[pos + j] += (rand() * 2 - 1) * amp * Math.exp(-j / (len * 0.3));
        }
      }
    }
    const pops = Math.floor(secs * 0.8);
    for (let p = 0; p < pops; p++) {
      const pos = Math.floor(rand() * a.length);
      const len = Math.floor(sr * 0.04);
      const f = 500 + rand() * 900;
      for (let j = 0; j < len && pos + j < a.length; j++) {
        const env = Math.exp(-j / (len * 0.12));
        a[pos + j] += (Math.sin((2 * Math.PI * f * j) / sr) * 0.5 + (rand() * 2 - 1)) * 0.45 * env;
      }
    }
  }

  // Treno: il "ta-tam" delle ruote sui giunti delle rotaie. Il periodo divide
  // la durata del buffer, così il ritmo non si interrompe al giro.
  function clacks(a, sr) {
    const period = SECONDS / 8;
    const hit = (t, amp) => {
      const pos = Math.floor(t * sr);
      const len = Math.floor(sr * 0.09);
      for (let j = 0; j < len && pos + j < a.length; j++) {
        const env = Math.exp(-j / (len * 0.16));
        a[pos + j] += (Math.sin((2 * Math.PI * 70 * j) / sr) * 0.8 + (rand() * 2 - 1) * 0.5) * amp * env;
      }
    };
    for (let t = 0.05; t * sr < a.length; t += period) {
      hit(t, 0.7);
      hit(t + 0.13, 0.55);
    }
  }

  /** Crea un buffer stereo che si ripete senza stacchi (dissolvenza coda → inizio). */
  function loopBuffer(c, fill) {
    const sr = c.sampleRate;
    const len = Math.floor(sr * SECONDS);
    const fade = Math.floor(sr * 0.5);
    const buf = c.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const tmp = new Float32Array(len + fade);
      fill(tmp, sr);
      const out = buf.getChannelData(ch);
      out.set(tmp.subarray(0, len));
      for (let i = 0; i < fade; i++) {
        const k = i / fade;
        out[i] = tmp[i] * k + tmp[len + i] * (1 - k);
      }
    }
    return buf;
  }

  const FILLS = { white, brown, pink, drops, patter, bubbles, crackle, clacks };

  function buffer(c, kind) {
    const key = `${kind}@${c.sampleRate}`;
    if (!cache.has(key)) cache.set(key, loopBuffer(c, FILLS[kind]));
    return cache.get(key);
  }

  /* ---------- Grafi audio ---------- */

  function build(c, id) {
    const out = c.createGain();
    const nodes = [];

    const source = (kind) => {
      const s = c.createBufferSource();
      s.buffer = buffer(c, kind);
      s.loop = true;
      s.start(c.currentTime, rand() * SECONDS);
      nodes.push(s);
      return s;
    };
    const filter = (type, freq, q = 0.7) => {
      const f = c.createBiquadFilter();
      f.type = type; f.frequency.value = freq; f.Q.value = q;
      return f;
    };
    const gain = (v) => { const g = c.createGain(); g.gain.value = v; return g; };
    const chain = (...list) => { list.reduce((a, b) => (a.connect(b), b)); return list[list.length - 1]; };
    const osc = (type, freq) => {
      const o = c.createOscillator();
      o.type = type; o.frequency.value = freq;
      o.start();
      nodes.push(o);
      return o;
    };
    const lfo = (rate, depth, param) => {
      osc('sine', rate).connect(gain(depth)).connect(param);
    };

    switch (id) {
      /* --- Rumori --- */
      case 'brown':
        chain(source('brown'), filter('lowpass', 1000), out);
        break;

      case 'pink':
        chain(source('pink'), filter('highpass', 40), filter('lowpass', 9000), gain(1.1), out);
        break;

      case 'white':
        chain(source('white'), filter('lowpass', 11000), gain(0.6), out);
        break;

      /* --- Natura --- */
      case 'rain':
        chain(source('pink'), filter('highpass', 400), filter('lowpass', 8000), gain(0.45), out);
        chain(source('drops'), filter('highpass', 900), gain(0.9), out);
        chain(source('brown'), filter('lowpass', 250), gain(0.5), out);
        break;

      case 'water': { // Ruscello
        const base = source('brown');
        [[450, 1.2, 0.13, 0.5], [900, 2, 0.21, 0.7], [1800, 2.5, 0.33, 0.9]].forEach(([f, q, rate, wobble]) => {
          const bp = filter('bandpass', f, q);
          const g = gain(0.9);
          base.connect(bp).connect(g).connect(out);
          lfo(rate, f * 0.35, bp.frequency);   // il "colore" dell'acqua cambia lentamente
          lfo(wobble, 0.45, g.gain);           // gorgoglio
        });
        chain(source('pink'), filter('highpass', 2500), gain(0.12), out);
        chain(source('bubbles'), filter('highpass', 250), gain(0.6), out);
        break;
      }

      case 'underwater': {
        const lp = filter('lowpass', 320, 4);
        chain(source('brown'), lp, gain(1.4), out);
        lfo(0.07, 140, lp.frequency);          // corrente che va e viene
        const sw = gain(0.8);
        chain(source('pink'), filter('lowpass', 500), sw, out);
        lfo(0.11, 0.5, sw.gain);
        chain(source('bubbles'), filter('lowpass', 1100), gain(0.55), out);
        chain(osc('sine', 38), gain(0.05), out);
        break;
      }

      case 'fire': {
        const roar = gain(0.7);
        chain(source('brown'), filter('lowpass', 420), roar, out);
        lfo(0.17, 0.25, roar.gain);            // la fiamma respira
        chain(source('pink'), filter('bandpass', 900, 0.6), gain(0.08), out);
        chain(source('crackle'), filter('highpass', 1400), gain(0.9), out);
        chain(source('crackle'), filter('lowpass', 700), gain(0.5), out);
        break;
      }

      /* --- Macchine --- */
      case 'fan': {
        chain(source('brown'), filter('lowpass', 600), gain(0.8), out);
        const chop = gain(0.55);
        chain(source('pink'), filter('bandpass', 480, 0.8), chop, out);
        lfo(13, 0.12, chop.gain);              // passaggio delle pale
        chain(osc('sawtooth', 58), filter('lowpass', 180), gain(0.06), out);
        break;
      }

      case 'ac':
        chain(source('pink'), filter('highpass', 120), filter('lowpass', 2200), gain(0.75), out);
        chain(source('brown'), filter('lowpass', 300), gain(0.5), out);
        chain(osc('triangle', 50), gain(0.03), out);
        chain(osc('sine', 100), gain(0.015), out);
        break;

      case 'server': {
        chain(source('pink'), filter('highpass', 800), filter('lowpass', 6500), gain(0.4), out);
        chain(source('brown'), filter('lowpass', 400), gain(0.6), out);
        chain(osc('sawtooth', 120), filter('lowpass', 300), gain(0.03), out);
        const w1 = osc('sine', 3150);
        chain(w1, gain(0.004), out);
        lfo(0.05, 6, w1.frequency);            // le ventole cambiano giri piano
        chain(osc('sine', 4720), gain(0.002), out);
        break;
      }

      case 'generator': {
        const lp = filter('lowpass', 340, 2);
        const motor = gain(0.12);
        osc('sawtooth', 50).connect(lp);
        osc('sawtooth', 100.4).connect(lp);
        chain(lp, motor, out);
        lfo(0.3, 60, lp.frequency);
        lfo(6.5, 0.02, motor.gain);            // battito del motore
        chain(source('brown'), filter('lowpass', 250), gain(0.6), out);
        chain(source('pink'), filter('bandpass', 1200, 0.7), gain(0.05), out);
        break;
      }

      case 'dryer': { // Phon
        const bp = filter('bandpass', 1800, 0.6);
        chain(source('pink'), bp, gain(1.4), out);
        lfo(0.2, 120, bp.frequency);
        chain(source('white'), filter('highpass', 4000), gain(0.12), out);
        chain(osc('sawtooth', 340), filter('bandpass', 1020, 3), gain(0.03), out);
        chain(source('brown'), filter('lowpass', 300), gain(0.3), out);
        break;
      }

      /* --- In viaggio --- */
      case 'plane': {
        const body = gain(1);
        chain(source('brown'), filter('lowpass', 500), body, out);
        lfo(0.07, 0.06, body.gain);
        chain(source('pink'), filter('highpass', 150), filter('lowpass', 1400), gain(0.35), out);
        chain(osc('sine', 98), gain(0.02), out);
        chain(osc('sine', 147.3), gain(0.01), out);
        break;
      }

      case 'train': {
        const lp = filter('lowpass', 350);
        chain(source('brown'), lp, gain(0.9), out);
        lfo(0.25, 80, lp.frequency);           // il vagone ondeggia
        chain(source('pink'), filter('bandpass', 700, 0.8), gain(0.2), out);
        chain(source('clacks'), filter('lowpass', 1300), gain(0.8), out);
        break;
      }

      case 'carrain':
        chain(source('patter'), filter('lowpass', 1400), gain(1.3), out);
        chain(source('drops'), filter('lowpass', 900), gain(0.6), out);
        chain(source('pink'), filter('lowpass', 600), gain(0.4), out);
        chain(source('brown'), filter('lowpass', 200), gain(0.6), out);
        break;

      /* --- Atmosfere --- */
      case 'drone': {
        const lp = filter('lowpass', 900, 0.8);
        chain(lp, out);
        lfo(0.03, 450, lp.frequency);          // il timbro si apre e si chiude
        [[55, 0.22], [82.41, 0.14], [110, 0.12], [164.81, 0.07], [220, 0.04]].forEach(([f, v], i) => {
          const g = gain(v);
          g.connect(lp);
          osc(i % 2 ? 'sine' : 'triangle', f - 0.25).connect(g);
          osc('sine', f + 0.25).connect(g);
          lfo(0.04 + i * 0.013, v * 0.4, g.gain); // le voci respirano a ritmi diversi
        });
        chain(source('pink'), filter('highpass', 3000), gain(0.03), out);
        break;
      }

      default:
        return null;
    }

    return { out, nodes };
  }

  /* ---------- API ---------- */

  function play(id, volume = 0.5) {
    if (!id || id === 'off' || !LEVEL[id]) { stop(); return; }
    const c = F.sound.context();
    if (!c) return;
    const target = LEVEL[id] * volume;
    if (active && active.id === id) {
      active.out.gain.setTargetAtTime(target, c.currentTime, 0.15);
      return;
    }
    stop();
    const graph = build(c, id);
    if (!graph) return;
    graph.out.gain.value = 0.0001;
    graph.out.connect(c.destination);
    graph.out.gain.setTargetAtTime(target, c.currentTime, 0.6); // dissolvenza in entrata
    active = { id, ...graph };
  }

  function stop() {
    if (!active) return;
    const a = active;
    active = null;
    const c = F.sound.context();
    a.out.gain.cancelScheduledValues(c.currentTime);
    a.out.gain.setTargetAtTime(0, c.currentTime, 0.25);
    setTimeout(() => {
      a.nodes.forEach((n) => { try { n.stop(); } catch (_) { /* già fermo */ } });
      a.out.disconnect();
    }, 1500);
  }

  F.ambient = { play, stop, build, LEVEL, get playing() { return active ? active.id : null; } };
})(window.Fokus);
