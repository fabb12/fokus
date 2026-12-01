/**
 * Fokus — suoni d'ambiente generati al volo con la Web Audio API:
 * rumore bruno, pioggia e acqua che scorre. Nessun file audio da scaricare.
 *
 * Ogni suono è costruito da buffer di rumore "loopabili" (la coda sfuma
 * nell'inizio, così il giro non si sente) passati attraverso filtri.
 * Pioggia e acqua aggiungono gocce e bolle sparse a caso, e i filtri
 * dell'acqua sono modulati lentamente (LFO) per dare il gorgoglio.
 */
(function (F) {
  'use strict';

  const SECONDS = 9;
  const LEVEL = { brown: 0.9, rain: 0.8, water: 0.75 };
  const rand = Math.random;
  const cache = new Map(); // buffer già generati, per tipo

  let active = null; // { id, out, nodes }

  /* ---------- Generatori di campioni ---------- */

  function brown(a) {
    let last = 0;
    for (let i = 0; i < a.length; i++) {
      last = (last + 0.02 * (rand() * 2 - 1)) / 1.02;
      a[i] = last * 3.5;
    }
  }

  // Rumore rosa (filtro di Paul Kellet): più naturale del bianco, base della pioggia.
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

  // Bolle: brevi toni con frequenza che sale, tipici dell'acqua che scorre sui sassi.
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

  function buffer(c, kind) {
    if (!cache.has(kind)) {
      cache.set(kind, loopBuffer(c, { brown, pink, drops, bubbles }[kind]));
    }
    return cache.get(kind);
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
    const lfo = (rate, depth, param) => {
      const o = c.createOscillator();
      o.frequency.value = rate;
      o.connect(gain(depth)).connect(param);
      o.start();
      nodes.push(o);
    };

    if (id === 'brown') {
      chain(source('brown'), filter('lowpass', 1000), out);
    }

    if (id === 'rain') {
      chain(source('pink'), filter('highpass', 400), filter('lowpass', 8000), gain(0.45), out);
      chain(source('drops'), filter('highpass', 900), gain(0.9), out);
      chain(source('brown'), filter('lowpass', 250), gain(0.5), out);
    }

    if (id === 'water') {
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

  F.ambient = { play, stop, get playing() { return active ? active.id : null; } };
})(window.Fokus);
