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
    whales: 0.65, library: 1.2, cafe: 1.1, laundry: 0.92, aquarium: 1.0,
    highway: 0.87, bus: 0.85, cruise: 0.84, engineroom: 0.73,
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

  // Bollicine fitte e minute, come l'areatore di un acquario.
  function fizz(a, sr) {
    const count = Math.floor((a.length / sr) * 45);
    for (let d = 0; d < count; d++) {
      const pos = Math.floor(rand() * a.length);
      const len = Math.floor(sr * (0.006 + rand() * 0.012));
      const f0 = 900 + rand() * 1800;
      const amp = 0.03 + rand() * 0.1;
      let phase = 0;
      for (let j = 0; j < len && pos + j < a.length; j++) {
        const k = j / len;
        phase += (2 * Math.PI * f0 * (1 + k * 0.6)) / sr;
        a[pos + j] += Math.sin(phase) * amp * Math.sin(Math.PI * k) ** 2;
      }
    }
  }

  // Inviluppo di "sillabe" (0…1): modula il rumore filtrato e diventa un brusio di voci.
  function syllables(a, sr) {
    let t = 0;
    while (t < a.length) {
      const talk = rand() < 0.72;
      const len = Math.floor(sr * (talk ? 0.1 + rand() * 0.22 : 0.15 + rand() * 0.7));
      if (talk) {
        const amp = 0.35 + rand() * 0.65;
        for (let j = 0; j < len && t + j < a.length; j++) a[t + j] = amp * Math.sin((Math.PI * j) / len) ** 2;
      }
      t += len;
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

  const FILLS = { white, brown, pink, drops, patter, bubbles, crackle, clacks, fizz, syllables };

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

    // Eventi sparsi (tintinnii, auto che passano, richiami delle balene…):
    // programmati poco in anticipo sull'orologio audio, finché il suono è attivo.
    const timers = [];
    const offline = typeof OfflineAudioContext !== 'undefined' && c instanceof OfflineAudioContext;
    const every = (minS, maxS, fn) => {
      let next = c.currentTime + 0.4 + rand() * minS;
      const pump = () => {
        const horizon = c.currentTime + (offline ? 12 : 2);
        while (next < horizon) { fn(next); next += minS + rand() * (maxS - minS); }
      };
      pump();
      if (!offline) timers.push(setInterval(pump, 500));
    };
    // Colpo di rumore filtrato con attacco e rilascio.
    const burst = (t, kind, dur, type, freq, peak, dest = out, attack = 0.01) => {
      const s = c.createBufferSource();
      s.buffer = buffer(c, kind);
      const f = filter(type, freq, 0.9);
      const g = gain(0);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      chain(s, f, g, dest);
      s.start(t, rand() * (SECONDS - dur - 0.1));
      s.stop(t + dur + 0.05);
      return f;
    };
    // Tono breve: freqs = [[secondi, Hz], …] percorsi in glissando.
    const tone = (t, type, freqs, dur, peak, dest = out, attack = 0.005) => {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(freqs[0][1], t);
      freqs.slice(1).forEach(([dt, f]) => o.frequency.exponentialRampToValueAtTime(f, t + dt));
      const g = gain(0);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      chain(o, g, dest);
      o.start(t);
      o.stop(t + dur + 0.05);
      return o;
    };
    // Riverbero sintetico (risposta all'impulso generata al volo).
    const reverb = (secs, wet) => {
      const len = Math.floor(c.sampleRate * secs);
      const ir = c.createBuffer(2, len, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (rand() * 2 - 1) * (1 - i / len) ** 2.5;
      }
      const conv = c.createConvolver();
      conv.buffer = ir;
      const g = gain(wet);
      chain(conv, g, out);
      return conv;
    };
    // Brusio di voci lontane: rumore sulle formanti della voce, modulato a sillabe.
    const murmur = (voices, cutoff, level) => {
      const lp = filter('lowpass', cutoff);
      const bus = gain(level);
      chain(lp, bus, out);
      for (let v = 0; v < voices; v++) {
        const g = gain(0);
        const env = source('syllables');
        env.playbackRate.value = 0.85 + rand() * 0.3;
        env.connect(g.gain);
        const base = 380 + rand() * 520;
        const noise = source('pink');
        [[base, 4], [base * 2.6, 5]].forEach(([f, q]) => noise.connect(filter('bandpass', f, q)).connect(g));
        g.connect(lp);
      }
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

      case 'ac': // Condizionatore di una camera d'albergo
        chain(source('pink'), filter('highpass', 120), filter('lowpass', 2200), gain(0.75), out);
        chain(source('white'), filter('bandpass', 3500, 0.8), gain(0.03), out); // soffio dalla bocchetta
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

      /* --- Natura (altri) --- */
      case 'whales': {
        const lp = filter('lowpass', 260, 3);
        chain(source('brown'), lp, gain(1.1), out);
        lfo(0.06, 110, lp.frequency);
        chain(source('pink'), filter('lowpass', 450), gain(0.35), out);
        const wet = reverb(4.5, 0.9);
        const dry = gain(0.35);
        const song = filter('lowpass', 1400);
        chain(song, dry, out);
        song.connect(wet);
        every(5, 12, (t) => {
          const r = rand();
          const f = 120 + rand() * 160;
          const dur = 2.5 + rand() * 3;
          const path = r < 0.45
            ? [[0, f], [dur * 0.4, f * 1.9], [dur, f * 1.2]]           // lamento che sale e scende
            : r < 0.75 ? [[0, f * 2.2], [dur * 0.7, f * 3.6]]            // richiamo verso l'alto
              : [[0, f * 1.6], [dur * 0.5, f * 0.8], [dur, f * 0.6]];    // canto grave
          tone(t, 'sine', path, dur, 0.18, song, dur * 0.3);
          tone(t, 'triangle', path.map(([dt, x]) => [dt, x * 2.01]), dur, 0.03, song, dur * 0.3);
        });
        chain(source('bubbles'), filter('lowpass', 900), gain(0.25), out);
        break;
      }

      /* --- Luoghi --- */
      case 'library': {
        chain(source('brown'), filter('lowpass', 220), gain(0.35), out);      // tono della stanza
        chain(source('pink'), filter('bandpass', 900, 0.5), gain(0.04), out); // aerazione
        murmur(5, 900, 0.5);
        every(5, 14, (t) => burst(t, 'pink', 0.35 + rand() * 0.2, 'highpass', 1800, 0.05)); // pagine
        every(9, 22, (t) => tone(t, 'sine', [[0, 180 + rand() * 60]], 0.12, 0.02));       // sedia, passi
        break;
      }

      case 'cafe': {
        chain(source('brown'), filter('lowpass', 260), gain(0.45), out);
        murmur(10, 1700, 0.75);
        const clinkBus = reverb(1.2, 0.35);
        every(1.5, 5, (t) => {
          const f = 2400 + rand() * 1800;
          const peak = 0.015 + rand() * 0.025;
          tone(t, 'sine', [[0, f]], 0.35, peak, clinkBus);
          tone(t, 'sine', [[0, f * 2.71]], 0.2, peak * 0.5, out);
          if (rand() < 0.4) tone(t + 0.12, 'sine', [[0, f * 1.06]], 0.3, peak * 0.7, out);
        });
        every(25, 50, (t) => burst(t, 'white', 2.5, 'highpass', 3000, 0.035, out, 0.3)); // macchina del caffè
        break;
      }

      case 'laundry': {
        const drum = gain(0.7);
        chain(source('brown'), filter('lowpass', 160), drum, out);
        lfo(0.8, 0.3, drum.gain);                                            // il cestello gira
        const slosh = filter('bandpass', 600, 1.2);
        chain(source('pink'), slosh, gain(0.35), out);
        lfo(0.5, 250, slosh.frequency);                                      // acqua che sciaborda
        chain(osc('sawtooth', 100), filter('lowpass', 220), gain(0.025), out);
        every(0.7, 1.2, (t) => burst(t, 'brown', 0.18, 'lowpass', 220, 0.35)); // panni che ricadono
        every(1.2, 3.5, (t) => tone(t, 'sine', [[0, 2600 + rand() * 1200]], 0.08, 0.012)); // bottoni
        break;
      }

      case 'aquarium': {
        chain(osc('sine', 100), gain(0.025), out);                          // pompa
        chain(osc('sine', 50), gain(0.03), out);
        chain(source('brown'), filter('lowpass', 180), gain(0.4), out);
        const trickle = filter('bandpass', 1100, 1.5);
        chain(source('brown'), trickle, gain(0.8), out);
        lfo(0.4, 300, trickle.frequency);                                    // il filtro che riversa
        chain(source('fizz'), filter('highpass', 600), gain(0.9), out);      // areatore
        chain(source('bubbles'), filter('highpass', 300), gain(0.35), out);
        every(3, 9, (t) => tone(t, 'sine', [[0, 350 + rand() * 200], [0.07, 900]], 0.09, 0.05)); // "blop"
        break;
      }

      /* --- In viaggio (altri) --- */
      case 'cruise': {
        const hull = filter('lowpass', 140);
        chain(source('brown'), hull, gain(1), out);
        lfo(0.08, 40, hull.frequency);                                       // il mare che culla
        chain(osc('sine', 38), gain(0.05), out);                             // motori lontani
        chain(osc('sine', 76.3), gain(0.02), out);
        chain(source('pink'), filter('lowpass', 1500), gain(0.07), out);     // aerazione
        murmur(4, 700, 0.25);
        const creak = filter('bandpass', 600, 6);
        chain(creak, out);
        every(7, 18, (t) => tone(t, 'sawtooth', [[0, 140], [1.2, 105]], 1.3, 0.05, creak, 0.4)); // scricchiolii
        break;
      }

      case 'engineroom': {
        const diesel = gain(0.16);
        const lp = filter('lowpass', 420, 1.5);
        osc('sawtooth', 31).connect(lp);
        osc('sawtooth', 62.2).connect(lp);
        osc('square', 93).connect(gain(0.3)).connect(lp);
        chain(lp, diesel, out);
        lfo(7.75, 0.05, diesel.gain);                                       // battito dei cilindri
        chain(source('brown'), filter('lowpass', 400), gain(0.9), out);
        chain(source('pink'), filter('bandpass', 2200, 0.8), gain(0.12), out); // sibilo metallico
        chain(source('crackle'), filter('highpass', 3000), gain(0.12), out);
        every(3, 8, (t) => {
          const f = 700 + rand() * 600;
          tone(t, 'triangle', [[0, f]], 0.5, 0.03);
          tone(t, 'sine', [[0, f * 1.73]], 0.35, 0.015);
        });
        break;
      }

      case 'highway': {
        chain(source('brown'), filter('lowpass', 220), gain(1), out);        // rotolamento
        chain(source('pink'), filter('bandpass', 420, 0.9), gain(0.45), out); // pneumatici
        const wind = gain(0.12);
        chain(source('pink'), filter('highpass', 1500), filter('lowpass', 5000), wind, out);
        lfo(0.11, 0.05, wind.gain);
        chain(osc('sawtooth', 88), filter('lowpass', 200), gain(0.025), out);
        every(6, 16, (t) => {                                                // un'auto che sorpassa
          const f = burst(t, 'pink', 4, 'bandpass', 900, 0.3, out, 1.8);
          f.frequency.setValueAtTime(1100, t);
          f.frequency.exponentialRampToValueAtTime(380, t + 4);
        });
        every(4, 9, (t) => {                                                 // giunti dell'asfalto
          burst(t, 'brown', 0.12, 'lowpass', 150, 0.3);
          burst(t + 0.09, 'brown', 0.12, 'lowpass', 150, 0.22);
        });
        break;
      }

      case 'bus': {
        const lp = filter('lowpass', 260, 1.4);
        const eng = osc('sawtooth', 46);
        eng.connect(lp);
        lfo(0.05, 6, eng.frequency);                                         // cambi di marcia lenti
        chain(lp, gain(0.12), out);
        chain(source('brown'), filter('lowpass', 250), gain(0.9), out);
        chain(source('pink'), filter('bandpass', 500, 0.8), gain(0.3), out);
        chain(source('crackle'), filter('highpass', 2500), gain(0.18), out); // vibrazioni e sedili
        murmur(3, 900, 0.18);
        every(18, 40, (t) => burst(t, 'white', 1.2, 'highpass', 3200, 0.05, out, 0.05)); // freni ad aria
        break;
      }

      default:
        return null;
    }

    return { out, nodes, timers };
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
      (a.timers || []).forEach(clearInterval);
      a.out.disconnect();
    }, 1500);
  }

  F.ambient = { play, stop, build, LEVEL, get playing() { return active ? active.id : null; } };
})(window.Fokus);
