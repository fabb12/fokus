/**
 * Fokus — suoni d'ambiente.
 * I suoni realistici (natura, macchine, luoghi, viaggi) sono registrazioni
 * generate con ElevenLabs, intrecciate a caso senza loop (vedi weave()).
 * I rumori colorati e il drone, e tutti i suoni quando i file non sono
 * disponibili, sono sintetizzati al volo con la Web Audio API: buffer di
 * rumore, oscillatori e filtri, con modulazioni lente (LFO) per renderli vivi.
 *
 * Elenco e descrizioni sono in config.js (F.AMBIENTS).
 */
(function (F) {
  'use strict';

  const SECONDS = 20; // buffer di riserva, solo se il browser non supporta AudioWorklet
  // Guadagno per suono, calibrato perché a parità di volume abbiano un'intensità simile.
  const LEVEL = {
    brown: 0.9, pink: 0.67, white: 0.45, rain: 0.8, water: 0.75, underwater: 0.48, fire: 0.72,
    fan: 0.79, ac: 0.79, server: 0.62, generator: 0.92, dryer: 0.56,
    plane: 0.8, train: 0.8, carrain: 0.79, drone: 0.41,
    whales: 0.65, library: 1.0, cafe: 0.3, laundry: 0.92, aquarium: 1.0,
    highway: 0.87, bus: 0.85, cruise: 0.84, engineroom: 0.73, bowls: 0.8,
    storm: 0.8, cicadas: 0.5, waves: 0.8, waterfall: 0.75, shower: 0.7,
    leaves: 0.75, pebbles: 0.8, meadow: 0.6, sleet: 0.7,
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

  /* ---------- Generatore in tempo reale (AudioWorklet) ----------
   * Tutti i rumori e le texture (gocce, crepitii, bolle, ruote del treno, voci)
   * sono calcolati campione per campione sul thread audio: il suono non è mai
   * un file o un buffer che si ripete, quindi non c'è alcun effetto loop.
   * La funzione viene serializzata e caricata come modulo da un Blob.
   */
  function workletMain() {
    const TAU = Math.PI * 2;
    const rnd = Math.random;

    // Formanti (Hz) di vocali tipiche: a, e, i, o, u, schwa, æ, ʌ
    const VOWELS = [
      [730, 1090, 2440], [530, 1840, 2480], [270, 2290, 3010], [570, 840, 2410],
      [300, 870, 2240], [500, 1500, 2500], [660, 1720, 2410], [640, 1190, 2390],
    ];

    /** Risonatore a due poli: la "cavità" che dà il timbro della vocale. */
    class Reso {
      constructor() { this.y1 = 0; this.y2 = 0; this.a1 = 0; this.a2 = 0; this.g = 0; }
      set(f, bw) {
        const r = Math.exp(-Math.PI * bw / sampleRate);
        this.a1 = -2 * r * Math.cos(TAU * f / sampleRate);
        this.a2 = r * r;
        this.g = 1 - r;
      }
      run(x) {
        const y = this.g * x - this.a1 * this.y1 - this.a2 * this.y2;
        this.y2 = this.y1; this.y1 = y;
        return y;
      }
    }

    /**
     * Una persona che parla (o sussurra) in lontananza: frasi fatte di sillabe
     * consonante + vocale, con intonazione che scende verso la fine della frase,
     * accenti casuali e pause di lunghezza variabile tra una frase e l'altra.
     */
    class Talker {
      constructor(whisper) {
        const female = rnd() < 0.5;
        this.whisper = whisper;
        this.base = female ? 170 + rnd() * 70 : 90 + rnd() * 50;
        this.fscale = female ? 1.14 : 1;
        this.gain = 0.3 + rnd() * 0.7;              // chi è vicino e chi è lontano
        this.rate = 0.8 + rnd() * 0.45;             // c'è chi parla svelto e chi lento
        this.res = [new Reso(), new Reso(), new Reso()];
        this.bw = [90, 110, 160];
        this.F = VOWELS[5].map((x) => x * this.fscale);
        this.T = this.F.slice();
        this.res.forEach((r, i) => r.set(this.F[i], this.bw[i]));
        this.ph = 0; this.tilt = 0; this.env = 0; this.target = 0; this.noise = 0;
        this.pitch = this.base; this.pitchT = this.base; this.decl = 0;
        this.state = 'pause'; this.left = 0; this.k = 0;
        this.seg = (rnd() * sampleRate * 4) | 0;    // ognuno attacca quando vuole
      }
      next() {
        const sr = sampleRate;
        if (this.state === 'cons') {
          this.state = 'vowel';
          const v = VOWELS[(rnd() * VOWELS.length) | 0];
          this.T = v.map((x) => x * this.fscale * (0.94 + rnd() * 0.12));
          this.target = 0.55 + rnd() * 0.45;
          this.noise = this.whisper ? 1 : 0.05;
          const accent = rnd() < 0.22 ? 0.22 + rnd() * 0.15 : 0;
          this.pitchT = this.base * (1 + this.decl + (rnd() - 0.5) * 0.18 + accent);
          this.decl -= 0.025;
          this.left--;
          this.seg = sr * (0.06 + rnd() * 0.17) / this.rate;
        } else if (this.state === 'vowel' && this.left > 0) {
          this.state = 'cons';
          const fric = rnd() < 0.45;                 // s, f, sc… oppure p, t, k
          this.target = fric ? 0.3 : 0.04;
          this.noise = 1;
          this.T = fric ? [2600 + rnd() * 1800, 4200 + rnd() * 1500, 6000] : [1200 + rnd() * 900, 2400, 3500];
          this.seg = sr * (fric ? 0.05 + rnd() * 0.07 : 0.02 + rnd() * 0.04) / this.rate;
        } else if (this.state === 'pause') {
          this.state = 'cons';
          this.left = 2 + ((rnd() * 13) | 0);
          this.decl = 0.1 + rnd() * 0.08;
          this.target = 0.15; this.noise = 1;
          this.seg = sr * 0.04;
        } else {
          this.state = 'pause';
          this.target = 0;
          // pausa breve tra frasi, o lunga quando la parola passa a un altro
          this.seg = sr * (rnd() < 0.3 ? 1.5 + rnd() * 5 : 0.15 + rnd() * 0.7);
        }
        this.seg |= 0;
      }
      sample() {
        if (--this.seg <= 0) this.next();
        this.env += (this.target - this.env) * 0.0022;
        this.pitch += (this.pitchT - this.pitch) * 0.0007;
        if ((this.k++ & 31) === 0) {
          for (let i = 0; i < 3; i++) {
            this.F[i] += (this.T[i] - this.F[i]) * 0.14;
            this.res[i].set(this.F[i], this.bw[i]);
          }
        }
        if (this.env < 0.0005 && this.target === 0) return 0;
        // Sorgente glottale: dente di sega morbido + soffio.
        this.ph += (this.pitch * (1 + (rnd() - 0.5) * 0.012)) / sampleRate;
        if (this.ph >= 1) this.ph -= 1;
        this.tilt += ((1 - 2 * this.ph) - this.tilt) * 0.25;
        const src = this.tilt * (1 - this.noise) + (rnd() * 2 - 1) * this.noise * 0.55;
        const x = src * this.env;
        const y = this.res[0].run(x) + this.res[1].run(x) * 0.7 + this.res[2].run(x) * 0.35;
        return y * this.gain;
      }
    }

    /** Motore di "grani": brevi eventi sonori (gocce, scoppiettii, bolle…). */
    function engine() {
      const live = [];
      return {
        push(g) {
          g.N = Math.max(1, (g.len * sampleRate) | 0);
          g.n = g.N; g.i = 0;
          g.delay = ((g.delay || 0) * sampleRate) | 0;
          g.env = 1;
          g.d = Math.exp(-1 / (g.N * (g.k || 0.25)));
          g.w = TAU * (g.f || 70) / sampleRate;
          g.ph = 0;
          live.push(g);
        },
        run() {
          let o = 0;
          for (let j = live.length - 1; j >= 0; j--) {
            const g = live[j];
            if (g.delay > 0) { g.delay--; continue; }
            let v;
            switch (g.type) {
              case 'noise': v = (rnd() * 2 - 1); break;
              case 'sine': v = Math.sin(g.ph); g.ph += g.w; break;
              case 'mix': v = Math.sin(g.ph) * g.sw + (rnd() * 2 - 1) * (1 - g.sw); g.ph += g.w; break;
              case 'thump': v = Math.sin(g.ph) * 0.8 + (rnd() * 2 - 1) * 0.45; g.ph += g.w; break;
              default: { // bolla: tono che sale, inviluppo a campana
                const k = g.i / g.N;
                g.ph += g.w * (1 + k * g.rise);
                const s = Math.sin(Math.PI * k);
                v = Math.sin(g.ph) * s * s;
              }
            }
            o += v * g.amp * (g.type === 'bubble' ? 1 : g.env);
            g.env *= g.d; g.i++;
            if (--g.n <= 0) { live[j] = live[live.length - 1]; live.pop(); }
          }
          return o;
        },
      };
    }

    function make(p) {
      const sr = sampleRate;
      const chance = (rate) => rnd() < rate / sr;
      switch (p.kind) {
        case 'white':
          return () => (rnd() * 2 - 1) * 0.5;
        case 'brown': {
          let last = 0;
          return () => { last = (last + 0.02 * (rnd() * 2 - 1)) / 1.02; return last * 3.5; };
        }
        case 'pink': {
          let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
          return () => {
            const w = rnd() * 2 - 1;
            b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
            b2 = 0.969 * b2 + w * 0.153852;    b3 = 0.8665 * b3 + w * 0.3104856;
            b4 = 0.55 * b4 + w * 0.5329522;    b5 = -0.7616 * b5 - w * 0.016898;
            const o = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
            b6 = w * 0.115926;
            return o;
          };
        }
        case 'drops': { // pioggia: gocce di ogni misura, con un'intensità che respira
          const e = engine();
          let dens = 1, drift = 0;
          return () => {
            if (chance(2)) { drift += (rnd() - 0.5) * 0.08; drift = Math.max(-0.35, Math.min(0.35, drift)); }
            dens += (1 + drift - dens) * 0.00005;
            if (chance(95 * dens)) e.push({ type: 'noise', len: 0.002 + rnd() * 0.01, amp: 0.04 + rnd() ** 3 * 0.5, k: 0.25 });
            if (chance(3.5)) e.push({ type: 'sine', f: 1500 + rnd() * 2500, len: 0.03, amp: 0.05, k: 0.2 });
            return e.run();
          };
        }
        case 'patter': {
          const e = engine();
          return () => {
            if (chance(160)) e.push({ type: 'mix', f: 180 + rnd() * 260, len: 0.006 + rnd() * 0.02, amp: 0.05 + rnd() ** 2 * 0.35, k: 0.18, sw: 0.7 });
            return e.run();
          };
        }
        case 'bubbles': {
          const e = engine();
          return () => {
            if (chance(7)) e.push({ type: 'bubble', f: 300 + rnd() * 700, len: 0.02 + rnd() * 0.05, amp: 0.08 + rnd() * 0.22, rise: 0.9 });
            return e.run();
          };
        }
        case 'fizz': {
          const e = engine();
          return () => {
            if (chance(45)) e.push({ type: 'bubble', f: 900 + rnd() * 1800, len: 0.006 + rnd() * 0.012, amp: 0.03 + rnd() * 0.1, rise: 0.6 });
            return e.run();
          };
        }
        case 'crackle': {
          const e = engine();
          return () => {
            if (chance(3)) {
              const n = 2 + ((rnd() * 9) | 0);
              for (let k = 0; k < n; k++) {
                e.push({ type: 'noise', len: 0.0005 + rnd() * 0.003, amp: 0.1 + rnd() ** 2 * 0.7, k: 0.3, delay: rnd() * 0.35 });
              }
            }
            if (chance(0.8)) e.push({ type: 'mix', f: 500 + rnd() * 900, len: 0.04, amp: 0.45, k: 0.12, sw: 0.33 });
            return e.run();
          };
        }
        case 'clacks': { // treno: "ta-tam" sui giunti, con velocità che varia appena
          const e = engine();
          let next = (rnd() * sr) | 0, drift = 0;
          return () => {
            if (--next <= 0) {
              drift = Math.max(-0.06, Math.min(0.06, drift + (rnd() - 0.5) * 0.012));
              const a = 0.55 + rnd() * 0.2;
              e.push({ type: 'thump', len: 0.09, amp: a, k: 0.16 });
              e.push({ type: 'thump', len: 0.09, amp: a * 0.8, k: 0.16, delay: 0.12 + rnd() * 0.02 });
              if (rnd() < 0.2) e.push({ type: 'noise', len: 0.25, amp: 0.05, k: 0.3, delay: 0.05 });
              next = (sr * 1.125 * (1 + drift)) | 0;
            }
            return e.run();
          };
        }
        case 'babble': {
          const ts = Array.from({ length: Math.max(1, p.voices || 4) }, () => new Talker(!!p.whisper));
          const norm = 1 / Math.sqrt(ts.length);
          return () => { let s = 0; for (let i = 0; i < ts.length; i++) s += ts[i].sample(); return s * norm; };
        }
        default:
          return () => 0;
      }
    }

    class FokusGen extends AudioWorkletProcessor {
      constructor(options) {
        super();
        const p = options.processorOptions || {};
        this.alive = true;
        this.port.onmessage = (e) => { if (e.data === 'stop') this.alive = false; };
        // Il treno è mono (stesso ritmo a destra e a sinistra); il resto è stereo vero.
        this.gens = [make(p), p.kind === 'clacks' ? null : make(p)];
      }
      process(_inputs, outputs) {
        if (!this.alive) return false;
        const out = outputs[0];
        const L = out[0], R = out[1];
        const g0 = this.gens[0], g1 = this.gens[1];
        for (let i = 0; i < L.length; i++) {
          const a = g0();
          L[i] = a;
          if (R) R[i] = g1 ? g1() : a;
        }
        return true;
      }
    }
    registerProcessor('fokus-gen', FokusGen);
  }

  const workletReady = new WeakMap(); // contesto audio → Promise<boolean>

  /** Carica il generatore nel contesto audio (una volta sola). */
  function prepare(c) {
    if (!workletReady.has(c)) {
      const p = (async () => {
        if (!c.audioWorklet || typeof AudioWorkletNode === 'undefined') return false;
        const code = `(${workletMain.toString()})();`;
        // Blob URL sul web; data URL quando la pagina è aperta dal disco (file://).
        const blob = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
        const urls = [blob, `data:application/javascript;charset=utf-8,${encodeURIComponent(code)}`];
        try {
          for (const url of urls) {
            try { await c.audioWorklet.addModule(url); return true; } catch (_) { /* prova il prossimo */ }
          }
          return false;
        } finally { URL.revokeObjectURL(blob); }
      })();
      workletReady.set(c, p);
    }
    return workletReady.get(c);
  }

  /* ---------- Grafi audio ---------- */

  function build(c, id, live = false) {
    const out = c.createGain();
    const nodes = [];

    const source = (kind, opts = {}) => {
      if (live) {
        // Generato in tempo reale: mai uguale a sé stesso, nessun loop.
        const n = new AudioWorkletNode(c, 'fokus-gen', {
          numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2],
          processorOptions: { kind, ...opts },
        });
        n.stop = () => { n.port.postMessage('stop'); n.disconnect(); };
        nodes.push(n);
        return n;
      }
      if (kind === 'babble') kind = 'pink';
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
    // Brusio di voci: persone sintetizzate con formanti vocali (vedi Talker),
    // allontanate da un filtro e messe nella stanza con il riverbero.
    const murmur = (voices, cutoff, level, whisper = false, room = null) => {
      const lp = filter('lowpass', cutoff);
      const bus = gain(level);
      chain(lp, bus, out);
      if (room) bus.connect(room);
      if (live) {
        chain(source('babble', { voices, whisper }), filter('highpass', whisper ? 400 : 120), lp);
        return;
      }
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

    /* Piccoli eventi realistici, usati dai "luoghi" */
    const pageTurn = (t, dest) => {
      const f = burst(t, 'pink', 0.45, 'bandpass', 1800, 0.06, dest, 0.12);
      f.frequency.setValueAtTime(1600, t);
      f.frequency.exponentialRampToValueAtTime(3800, t + 0.4);
      for (let i = 0; i < 5; i++) burst(t + 0.05 + rand() * 0.3, 'white', 0.025, 'highpass', 4000, 0.018, dest, 0.002);
    };
    const footsteps = (t, dest, level = 0.12) => {
      const n = 4 + ((rand() * 7) | 0);
      const gap = 0.48 + rand() * 0.14;
      for (let i = 0; i < n; i++) {
        const a = level * Math.sin(Math.PI * (i + 0.5) / n); // si avvicina e si allontana
        const ts = t + i * gap + rand() * 0.03;
        burst(ts, 'brown', 0.12, 'lowpass', 320, a, dest, 0.004);
        burst(ts + 0.01, 'white', 0.03, 'bandpass', 2600, a * 0.12, dest, 0.002);
      }
    };
    const typing = (t, dest) => {
      let ts = t;
      const n = 6 + ((rand() * 22) | 0);
      for (let i = 0; i < n; i++) {
        ts += rand() < 0.12 ? 0.35 + rand() * 0.4 : 0.07 + rand() * 0.16;
        burst(ts, 'white', 0.03, 'bandpass', 2000 + rand() * 1500, 0.014, dest, 0.001);
        burst(ts, 'brown', 0.04, 'lowpass', 400, 0.02, dest, 0.001);
      }
    };
    const chairScrape = (t, dest, level = 0.05) => {
      const dur = 0.4 + rand() * 0.5;
      const f = burst(t, 'pink', dur, 'bandpass', 700, level, dest, 0.08);
      f.Q.value = 5;
      f.frequency.setValueAtTime(600 + rand() * 300, t);
      f.frequency.exponentialRampToValueAtTime(380 + rand() * 120, t + dur);
    };
    const cough = (t, dest) => {
      [0, 0.28].forEach((dt, i) => {
        const f = burst(t + dt, 'pink', 0.2, 'bandpass', 520, i ? 0.05 : 0.07, dest, 0.008);
        f.Q.value = 1.4;
      });
    };
    const cupDown = (t, dest) => {
      burst(t, 'brown', 0.08, 'lowpass', 260, 0.12, dest, 0.002);
      const f = 1900 + rand() * 900;
      tone(t + 0.005, 'sine', [[0, f]], 0.18, 0.018, dest);
      tone(t + 0.005, 'sine', [[0, f * 2.4]], 0.1, 0.008, dest);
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

      case 'storm': // Pioggia con tuoni lontani
        chain(source('pink'), filter('highpass', 400), filter('lowpass', 7000), gain(0.45), out);
        chain(source('drops'), filter('highpass', 900), gain(0.8), out);
        chain(source('brown'), filter('lowpass', 250), gain(0.5), out);
        every(12, 30, (t) => { // brontolio basso che rotola e si spegne
          burst(t, 'brown', 5 + rand() * 4, 'lowpass', 110 + rand() * 60, 0.35 + rand() * 0.25, out, 0.6 + rand() * 0.8);
        });
        break;

      case 'cicadas': { // Frinire continuo, a impulsi rapidi
        const chirp = gain(0.5);
        chain(source('white'), filter('bandpass', 4600, 5), filter('bandpass', 4600, 3), chirp, out);
        lfo(38, 0.35, chirp.gain);
        const far = gain(0.25);
        chain(source('white'), filter('bandpass', 5800, 4), far, out);
        lfo(0.09, 0.1, far.gain);
        break;
      }

      case 'waves': { // Onde che salgono e si ritirano
        const surf = gain(0.55);
        const lp = filter('lowpass', 1400);
        chain(source('pink'), lp, surf, out);
        lfo(0.11, 0.4, surf.gain);
        lfo(0.11, 800, lp.frequency);
        chain(source('brown'), filter('lowpass', 200), gain(0.45), out);
        break;
      }

      case 'waterfall':
        chain(source('pink'), filter('highpass', 150), filter('lowpass', 5000), gain(0.8), out);
        chain(source('brown'), filter('lowpass', 300), gain(0.7), out);
        chain(source('bubbles'), filter('highpass', 400), gain(0.4), out);
        break;

      case 'leaves': { // Foglie secche e canne: fruscio acuto che va e viene con la brezza
        const rustle = gain(0.5);
        chain(source('white'), filter('highpass', 2500), filter('lowpass', 9000), rustle, out);
        lfo(0.13, 0.3, rustle.gain);
        const reeds = gain(0.3);
        chain(source('pink'), filter('bandpass', 1400, 0.8), reeds, out);
        lfo(0.07, 0.18, reeds.gain);
        break;
      }

      case 'pebbles': { // Risacca sui ciottoli: l'onda e il rotolare dei sassi quando si ritira
        const surf = gain(0.45);
        chain(source('pink'), filter('lowpass', 1200), surf, out);
        lfo(0.12, 0.35, surf.gain);
        const stones = gain(0.5);
        chain(source('drops'), filter('bandpass', 3000, 0.9), stones, out);
        lfo(0.12, 0.45, stones.gain);
        chain(source('brown'), filter('lowpass', 180), gain(0.35), out);
        break;
      }

      case 'meadow': { // Ronzio leggero di insetti lontani
        const hum = gain(3);
        chain(source('white'), filter('bandpass', 240, 8), filter('bandpass', 240, 6), hum, out);
        lfo(0.3, 1.2, hum.gain);
        const far = gain(0.8);
        chain(source('white'), filter('bandpass', 3800, 4), far, out);
        lfo(0.08, 0.4, far.gain);
        chain(source('pink'), filter('lowpass', 600), gain(0.5), out);
        break;
      }

      case 'sleet': // Nevischio: ticchettio fine e soffice
        chain(source('drops'), filter('highpass', 3000), filter('lowpass', 9000), gain(2.2), out);
        chain(source('white'), filter('highpass', 4000), filter('lowpass', 10000), gain(0.5), out);
        break;

      case 'shower':
        chain(source('white'), filter('highpass', 1200), filter('lowpass', 9000), gain(0.35), out);
        chain(source('drops'), filter('highpass', 1500), gain(0.7), out);
        chain(source('pink'), filter('bandpass', 600, 0.8), gain(0.2), out); // il piatto doccia
        break;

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

      case 'bowls': { // campane tibetane sintetizzate: parziali inarmoniche che battono
        const room = gain(1);
        chain(room, filter('lowpass', 6000), out);
        const F0 = [196, 233, 262, 294, 349, 392];
        every(5, 11, (t) => {
          const f0 = F0[Math.floor(rand() * F0.length)] * (0.98 + rand() * 0.04);
          [[1, 0.16, 14], [2.71, 0.09, 10], [5.15, 0.05, 7], [8.43, 0.025, 4]].forEach(([h, v, d]) => {
            tone(t, 'sine', [[0, f0 * h]], d, v, room, 0.004);
            tone(t, 'sine', [[0, f0 * h + 0.7 + rand()]], d * 0.9, v * 0.6, room, 0.004); // battimenti
          });
        });
        break;
      }

      /* --- Natura (altri) --- */
      case 'whales': {
        const lp = filter('lowpass', 260, 3);
        chain(source('brown'), lp, gain(1.1), out);
        lfo(0.06, 110, lp.frequency);
        chain(source('pink'), filter('lowpass', 450), gain(0.35), out);
        // L'oceano: riverbero lunghissimo ed eco che rimbalza lontano.
        const ocean = reverb(6, 1);
        const echo = c.createDelay(2);
        echo.delayTime.value = 0.55;
        const fb = gain(0.38);
        const echoLp = filter('lowpass', 700);
        chain(echo, echoLp, fb, echo);
        echoLp.connect(ocean);
        const song = gain(1);
        chain(song, filter('lowpass', 1500), gain(0.3), out);
        song.connect(ocean);
        song.connect(echo);
        const call = (t) => {
          const r = rand();
          const f = 110 + rand() * 170;
          const dur = 2 + rand() * 3.5;
          const path = r < 0.45 ? [[0, f], [dur * 0.45, f * 1.9], [dur, f * 1.15]]   // lamento che sale e scende
            : r < 0.75 ? [[0, f * 2], [dur * 0.8, f * 3.4]]                           // richiamo verso l'alto
              : [[0, f * 1.6], [dur * 0.5, f * 0.75], [dur, f * 0.55]];               // canto grave
          const o = c.createOscillator();
          o.type = 'sawtooth';
          o.frequency.setValueAtTime(path[0][1], t);
          path.slice(1).forEach(([dt, x]) => o.frequency.exponentialRampToValueAtTime(x, t + dt));
          const vib = c.createOscillator();
          vib.frequency.value = 3 + rand() * 4;
          chain(vib, gain(f * 0.02), o.frequency);
          const tone1 = filter('lowpass', path[0][1] * 2.5, 4);             // timbro che segue la nota
          path.slice(1).forEach(([dt, x]) => tone1.frequency.exponentialRampToValueAtTime(x * 2.5, t + dt));
          const g = gain(0);
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(0.16, t + dur * 0.3);
          g.gain.setValueAtTime(0.16, t + dur * 0.7);
          g.gain.linearRampToValueAtTime(0, t + dur);
          chain(o, tone1, g, song);
          o.start(t); vib.start(t);
          o.stop(t + dur + 0.1); vib.stop(t + dur + 0.1);
        };
        // Le balene cantano a frasi: qualche richiamo ravvicinato, poi silenzio.
        every(7, 16, (t) => {
          const n = 1 + ((rand() * 3) | 0);
          let ts = t;
          for (let i = 0; i < n; i++) { call(ts); ts += 2.5 + rand() * 3; }
        });
        every(12, 30, (t) => tone(t, 'sawtooth', [[0, 90 + rand() * 40], [0.35, 70]], 0.45, 0.05, song, 0.05)); // grugniti
        chain(source('bubbles'), filter('lowpass', 900), gain(0.25), out);
        break;
      }

      /* --- Luoghi --- */
      case 'library': {
        const room = reverb(1.8, 0.5);                                       // sala ampia e silenziosa
        chain(source('brown'), filter('lowpass', 180), gain(0.32), out);      // tono della stanza
        chain(source('pink'), filter('bandpass', 700, 0.5), gain(0.03), out); // aerazione
        murmur(4, 2200, 0.32, true, room);                                     // sussurri
        murmur(2, 700, 0.12, false, room);                                     // qualcuno parla piano, lontano
        every(5, 14, (t) => pageTurn(t, room));
        every(12, 30, (t) => footsteps(t, room, 0.1));
        every(15, 40, (t) => typing(t, room));
        every(25, 60, (t) => chairScrape(t, room, 0.035));
        every(45, 100, (t) => cough(t, room));
        break;
      }

      case 'cafe': {
        const room = reverb(1.1, 0.55);
        chain(source('brown'), filter('lowpass', 240), gain(0.42), out);
        murmur(12, 2400, 0.62, false, room);                                   // sala piena di gente
        murmur(2, 3400, 0.22, false, room);                                    // il tavolo accanto
        every(1.2, 4.5, (t) => {                                               // tazzine e cucchiaini
          const f = 2400 + rand() * 1800;
          const peak = 0.012 + rand() * 0.022;
          tone(t, 'sine', [[0, f]], 0.35, peak, room);
          tone(t, 'sine', [[0, f * 2.71]], 0.2, peak * 0.5, out);
          if (rand() < 0.4) tone(t + 0.1 + rand() * 0.08, 'sine', [[0, f * 1.06]], 0.3, peak * 0.7, out);
        });
        every(5, 14, (t) => cupDown(t, room));
        every(10, 25, (t) => chairScrape(t, room, 0.045));
        every(18, 40, (t) => footsteps(t, room, 0.08));
        every(30, 70, (t) => burst(t, 'white', 2.5 + rand() * 1.5, 'highpass', 3000, 0.035, room, 0.3)); // vapore del latte
        every(60, 120, (t) => {                                                // macinacaffè
          const f = burst(t, 'pink', 2.5, 'bandpass', 1600, 0.05, room, 0.1);
          f.Q.value = 2;
        });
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

  /* ---------- Registrazioni realistiche (generate con ElevenLabs) ----------
   * Per i suoni "veri" ci sono alcune registrazioni diverse da ~15 s ciascuna
   * (audio/ambient/<id>-<n>.mp3). Non vengono mai suonate in loop: il player
   * le "intreccia" prendendo ogni volta un pezzo a caso (registrazione, punto
   * di partenza, durata e velocità casuali) e lo sovrappone al precedente con
   * una dissolvenza lunga a potenza costante. Così non c'è un giro che si
   * ripete e l'orecchio non trova mai lo stesso punto due volte di fila.
   * Se i file non si possono caricare (pagina aperta dal disco, prima visita
   * offline) si usa la sintesi qui sopra.
   */
  // Per suono: [file, inizio, fine, guadagno]. Inizio e fine (s) tagliano le
  // dissolvenze ai bordi della registrazione; il guadagno porta tutte allo
  // stesso volume percepito (−16 LUFS; biblioteca, bar e acquario un po' meno).
  const CLIPS = {
    ac: [['ac-1', 0.3, 14.7, 15.488], ['ac-2', 0.3, 14.7, 17.989], ['ac-3', 0.3, 14.7, 15.136]],
    aquarium: [['aquarium-1', 0.75, 13.5, 25.704], ['aquarium-2', 0.5, 14.5, 17.579], ['aquarium-3', 0.5, 14.25, 19.498]],
    bus: [['bus-1', 0.3, 14.7, 9.12], ['bus-2', 0.3, 14.7, 8.511], ['bus-3', 0.3, 14.7, 9.016]],
    cafe: [['cafe-1', 0.3, 14.7, 10.715], ['cafe-2', 0.3, 14.7, 10.965], ['cafe-3', 0.3, 14.7, 7.586]],
    carrain: [['carrain-1', 0.3, 14.5, 16.788], ['carrain-2', 0.3, 14.7, 13.646], ['carrain-3', 0.3, 14.7, 16.032]],
    cruise: [['cruise-1', 0.3, 14.7, 8.035], ['cruise-2', 0.3, 14.7, 8.128], ['cruise-3', 0.3, 14.7, 7.586]],
    dryer: [['dryer-1', 1.0, 13.25, 1.38], ['dryer-2', 1.25, 13.5, 2.018]],
    engineroom: [['engineroom-1', 0.3, 14.7, 8.318], ['engineroom-2', 0.3, 14.7, 0.871], ['engineroom-3', 0.5, 14.7, 0.977]],
    fan: [['fan-1', 0.3, 14.7, 7.244], ['fan-2', 0.3, 14.7, 9.12], ['fan-3', 0.3, 14.7, 9.661]],
    fire: [['fire-1', 0.3, 14.5, 23.988], ['fire-2', 0.5, 14.25, 33.884], ['fire-3', 0.3, 14.7, 24.266]],
    generator: [['generator-1', 0.3, 14.7, 14.125], ['generator-2', 0.3, 14.7, 13.646], ['generator-3', 0.3, 14.7, 11.35]],
    highway: [['highway-1', 0.3, 14.7, 6.918], ['highway-2', 0.3, 14.7, 6.026], ['highway-3', 0.3, 14.7, 7.762]],
    laundry: [['laundry-1', 0.75, 14.25, 12.445], ['laundry-2', 0.3, 14.5, 11.749], ['laundry-3', 0.5, 14.0, 11.749]],
    library: [['library-1', 0.3, 14.7, 15.136], ['library-2', 0.3, 14.7, 23.988], ['library-3', 0.3, 14.7, 19.275]],
    plane: [['plane-1', 0.5, 14.25, 0.912], ['plane-2', 0.3, 14.25, 0.851], ['plane-3', 0.3, 14.7, 1.0]],
    rain: [['rain-1', 0.3, 14.7, 18.621], ['rain-2', 0.3, 14.7, 29.512], ['rain-3', 0.3, 14.7, 23.442]],
    server: [['server-1', 0.3, 14.7, 10.351], ['server-2', 0.3, 14.7, 10.839], ['server-3', 0.5, 14.7, 11.614]],
    train: [['train-1', 0.3, 14.7, 11.482], ['train-2', 0.3, 14.7, 8.913], ['train-3', 0.3, 14.7, 10.965]],
    underwater: [['underwater-1', 2.1, 14.0, 11.885], ['underwater-2', 6.3, 13.5, 31.623], ['underwater-3', 5.0, 14.7, 23.988]], // senza le due raffiche di bolle
    cicadas: [['cicadas-1', 0.3, 14.5, 0.363], ['cicadas-2', 0.3, 14.7, 0.363], ['cicadas-3', 0.5, 12.5, 0.355]],
    waterfall: [['waterfall-1', 0.3, 14.7, 0.55], ['waterfall-2', 0.3, 14.7, 0.638], ['waterfall-3', 0.3, 14.2, 0.49]],
    shower: [['shower-1', 0.5, 12.4, 0.684], ['shower-2', 0.3, 12.4, 1.012], ['shower-3', 0.3, 12.8, 0.902]],
    leaves: [['leaves-1', 0.3, 24.7, 1.622], ['leaves-2', 0.3, 24.7, 1.603], ['leaves-3', 0.3, 24.7, 1.622]],
    pebbles: [['pebbles-1', 0.3, 24.7, 1.679], ['pebbles-2', 0.3, 24.7, 1.66], ['pebbles-3', 0.3, 24.7, 1.66]],
    meadow: [['meadow-1', 0.3, 24.7, 1.66], ['meadow-2', 0.3, 24.7, 1.622], ['meadow-3', 0.3, 24.7, 1.66]],
    sleet: [['sleet-1', 0.3, 24.7, 1.622], ['sleet-2', 0.3, 24.7, 1.622], ['sleet-3', 0.3, 24.7, 1.622]],
    waves: [['waves-1', 0.3, 14.0, 0.902], ['waves-2', 0.5, 13.8, 1.189], ['waves-3', 0.3, 14.5, 1.585]],
    water: [['water-1', 0.3, 14.7, 24.266], ['water-2', 0.3, 14.7, 19.275], ['water-3', 0.3, 14.7, 26.915]],
  };
  // Canto delle balene: i richiami arrivano uno alla volta, in momenti casuali,
  // sopra il fondo del mare (le registrazioni "subacqueo", più basse).
  const CALLS = {
    // Campane tibetane: rintocchi lunghi che si sovrappongono, uno ogni 4–9 s,
    // mentre i precedenti risuonano ancora. Nessun fondo: la coda è il fondo.
    bowls: {
      overlap: true, fadeIn: 0.01, gap: [4, 9], rate: [0.96, 1.03],
      calls: [['bowls-1', 0.03, 14.9, 1.762], ['bowls-2', 0.25, 14.9, 1.116], ['bowls-3', 0.23, 14.9, 1.104],
        ['bowls-4', 0, 11.9, 2.265], ['bowls-5', 0, 11.9, 0.871], ['bowls-6', 0, 11.9, 1.259]],
    },
    // Temporale lontano: la pioggia costante come fondo e, ogni 12–35 s, un
    // tuono che rotola in lontananza (rallentato: più grave, più distante).
    storm: {
      bed: 'rain', bedGain: 0.9, gap: [12, 35], fadeIn: 0.8, rate: [0.8, 0.95],
      calls: [['thunder-1', 0, 9.6, 0.542], ['thunder-2', 0, 9.6, 0.784], ['thunder-3', 0, 9.6, 0.595]],
    },
    whales: {
      bed: 'underwater', bedGain: 0.45, gap: [2, 9],
      calls: [['whales-1', 0.7, 4.6, 4.121], ['whales-1', 6.2, 11.1, 2.917], ['whales-2', 0.7, 5.1, 6.683], ['whales-2', 6.7, 11.35, 3.673], ['whales-3', 0.95, 6.1, 6.761], ['whales-3', 7.45, 12.35, 5.754]],
    },
  };
  // Volume complessivo delle registrazioni, per suono (1 se non indicato).
  const SAMPLE_LEVEL = { fire: 0.75, underwater: 0.75, whales: 1.3, bowls: 1.4, cicadas: 0.7, waves: 0.9, shower: 0.85 };
  // Suoni a cui una piccola variazione di velocità (±3%) aggiunge varietà senza
  // che si senta: acqua, fuoco, pioggia. Motori e voci restano intonati.
  const DRIFT = new Set(['rain', 'water', 'underwater', 'fire', 'carrain', 'aquarium', 'laundry', 'waves', 'waterfall', 'shower', 'leaves', 'pebbles', 'sleet']);
  const fileCache = new Map(); // `${file}@${sampleRate}` → Promise<AudioBuffer>

  function decode(c, data) {
    return new Promise((res, rej) => c.decodeAudioData(data, res, rej));
  }

  function loadFile(c, name) {
    const key = `${name}@${c.sampleRate}`;
    if (!fileCache.has(key)) {
      const p = fetch(`audio/ambient/${name}.mp3`)
        .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })
        .then((b) => decode(c, b));
      p.catch(() => fileCache.delete(key)); // riprova la prossima volta
      fileCache.set(key, p);
    }
    return fileCache.get(key);
  }

  /** Carica un elenco [file, inizio, fine, guadagno] → [{ buf, a, b, g }]. */
  const loadList = (c, list) => Promise.all(list.map(([f, a, b, g]) =>
    loadFile(c, f).then((buf) => ({ buf, a, b: Math.min(b, buf.duration), g }))));

  /** Registrazioni di un suono; null se non ce ne sono o non si possono caricare. */
  async function loadClips(c, id) {
    const ev = CALLS[id];
    if (!(CLIPS[id] || ev) || location.protocol === 'file:' || !window.fetch) return null;
    try {
      if (ev) {
        const [bed, calls] = await Promise.all([ev.bed ? loadList(c, CLIPS[ev.bed]) : [], loadList(c, ev.calls)]);
        return { bed, calls };
      }
      return { bed: await loadList(c, CLIPS[id]) };
    } catch (_) { return null; }
  }

  /** Curve di dissolvenza a potenza costante (seno/coseno). */
  const FADE_IN = new Float32Array(128).map((_, i) => Math.sin((i / 127) * Math.PI / 2));
  const FADE_OUT = FADE_IN.slice().reverse();

  const scaled = (curve, g) => curve.map((v) => v * g);

  // Curva della saturazione morbida: l'ingresso ±1 della curva vale ±2.
  const SOFT_CLIP = new Float32Array(2049).map((_, i) => {
    const x = (i / 1024 - 1) * 2;
    const a = Math.abs(x);
    return Math.sign(x) * (a <= 0.7 ? a : 0.7 + 0.3 * Math.tanh((a - 0.7) / 0.3));
  });

  /**
   * Intreccia senza fine pezzi casuali delle registrazioni: ogni pezzo entra
   * mentre il precedente esce, con la stessa dissolvenza a potenza costante,
   * quindi il volume non ha buchi né gobbe. I pezzi vengono programmati con
   * 20 s di anticipo, così il suono regge anche se la scheda è in background.
   */
  function weave(c, id, clips, dest, live) {
    const drift = DRIFT.has(id);
    // La dissolvenza non può superare metà del pezzo più corto disponibile.
    const maxFade = Math.min(4.5, (Math.min(...clips.map(({ a, b }) => b - a)) / 1.03 - 1) / 2);
    let next = c.currentTime + 0.05; // quando parte il prossimo pezzo
    let fadeIn = 0.6;                // dissolvenza d'ingresso del prossimo pezzo
    let lastClip = -1;
    const recent = [];               // punti usati di recente: [clip, offset]

    const grain = () => {
      // Mai la stessa registrazione due volte di fila.
      let i = Math.floor(rand() * clips.length);
      if (clips.length > 1 && i === lastClip) i = (i + 1 + Math.floor(rand() * (clips.length - 1))) % clips.length;
      const { buf, a, b, g } = clips[i];
      const rate = drift ? 0.97 + rand() * 0.06 : 1;
      const fadeOut = Math.min(maxFade, 2.5 + rand() * 2);
      // Durata in tempo reale: tra 6 e 12 s, abbastanza per entrambe le dissolvenze.
      const len = Math.min((b - a) / rate, Math.max(fadeIn + fadeOut + 1.5, 6 + rand() * 6));
      const fo = Math.min(fadeOut, (len - fadeIn) * 0.6);
      // Punto di partenza: lontano da quelli usati di recente sulla stessa registrazione.
      const span = Math.max(0, b - a - len * rate);
      let offset = a + rand() * span;
      for (let k = 0; k < 8 && recent.some(([ci, o]) => ci === i && Math.abs(o - offset) < 3); k++) {
        offset = a + rand() * span;
      }
      recent.push([i, offset]);
      if (recent.length > 6) recent.shift();
      lastClip = i;

      const t = Math.max(next, c.currentTime + 0.02);
      const s = c.createBufferSource();
      s.buffer = buf;
      s.playbackRate.value = rate;
      const env = c.createGain();
      env.gain.value = 0;
      env.gain.setValueCurveAtTime(scaled(FADE_IN, g), t, fadeIn);
      env.gain.setValueCurveAtTime(scaled(FADE_OUT, g), t + len - fo, fo);
      s.connect(env);
      env.connect(dest);
      s.start(t, offset);
      s.stop(t + len + 0.05);
      live.add(s);
      s.onended = () => { live.delete(s); env.disconnect(); };

      next = t + len - fo; // il prossimo entra mentre questo esce
      fadeIn = fo;
    };

    return () => { while (next < c.currentTime + 20) grain(); };
  }

  /**
   * Eventi isolati (i richiami delle balene): uno alla volta, a intervalli
   * casuali, ognuno con volume, posizione nello spazio e intonazione un po'
   * diversi, e mai lo stesso due volte di fila.
   */
  function sprinkle(c, calls, ev, dest, live) {
    const { gap, overlap = false, fadeIn = 0.25, rate: [r0, r1] = [0.92, 1.06] } = ev;
    let next = c.currentTime + (overlap ? 0.1 : 1 + rand() * 3);
    let last = -1;
    const pan = c.createStereoPanner ? () => {
      const p = c.createStereoPanner();
      p.pan.value = (rand() * 2 - 1) * 0.6;
      return p;
    } : () => c.createGain();
    const shot = () => {
      let i = Math.floor(rand() * calls.length);
      if (calls.length > 1 && i === last) i = (i + 1) % calls.length;
      last = i;
      const { buf, a, b, g } = calls[i];
      const rate = r0 + rand() * (r1 - r0); // un altro esemplare, un'altra distanza
      const len = (b - a) / rate;
      const t = Math.max(next, c.currentTime + 0.02);
      const s = c.createBufferSource();
      s.buffer = buf;
      s.playbackRate.value = rate;
      const env = c.createGain();
      const v = g * (0.7 + rand() * 0.3);
      env.gain.value = 0;
      env.gain.setValueCurveAtTime(scaled(FADE_IN, v), t, fadeIn);
      env.gain.setValueCurveAtTime(scaled(FADE_OUT, v), t + len - 0.6, 0.6);
      const p = pan();
      s.connect(env);
      env.connect(p);
      p.connect(dest);
      s.start(t, a);
      s.stop(t + len + 0.05);
      live.add(s);
      s.onended = () => { live.delete(s); env.disconnect(); p.disconnect(); };
      next = (overlap ? t : t + len) + gap[0] + rand() * (gap[1] - gap[0]);
    };
    return () => { while (next < c.currentTime + 20) shot(); };
  }

  /**
   * Grafo per un suono registrato: intreccio (+ eventuali richiami), un lieve
   * "respiro" del volume e un limitatore che ferma i rari picchi (scoppi del
   * camino, schizzi d'acqua) prima che distorcano, anche a volume pieno.
   */
  function buildClips(c, id, rec) {
    const out = c.createGain();
    const breath = c.createGain();
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 4;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.2;
    // Dopo il compressore, una saturazione morbida: lineare fino al 70% e poi
    // arrotondata, così nemmeno lo scoppio più secco supera il fondo scala.
    const half = c.createGain(); // la curva copre ±2: si entra a metà
    half.gain.value = 0.5;
    const clip = c.createWaveShaper();
    clip.curve = SOFT_CLIP;
    clip.oversample = '2x';
    breath.connect(out);
    out.connect(limiter);
    limiter.connect(half);
    half.connect(clip);

    const live = new Set();
    const pumps = [];
    const ev = CALLS[id];
    if (ev) {
      if (ev.bed) {
        const bed = c.createGain();
        bed.gain.value = ev.bedGain;
        bed.connect(breath);
        pumps.push(weave(c, ev.bed, rec.bed, bed, live));
      }
      pumps.push(sprinkle(c, rec.calls, ev, breath, live));
    } else {
      pumps.push(weave(c, id, rec.bed, breath, live));
    }
    const pump = () => pumps.forEach((f) => f());
    pump();
    // Ogni 6–14 s il livello si sposta piano di poco (±1 dB): vivo, mai statico.
    const sway = () => breath.gain.setTargetAtTime(0.89 + rand() * 0.22, c.currentTime, 3 + rand() * 3);
    sway();
    const stopAll = { stop() { live.forEach((s) => { try { s.stop(); } catch (_) { /* già fermo */ } }); } };
    return {
      out, tail: clip, nodes: [stopAll], pump,
      timers: [setInterval(pump, 2000), setInterval(sway, 6000 + rand() * 8000)],
    };
  }

  /* ---------- API ---------- */

  let pending = null; // suono in preparazione (il generatore si carica in modo asincrono)

  async function play(id, volume = 0.5) {
    if (!id || id === 'off' || !LEVEL[id]) { stop(); return; }
    const c = F.sound.context();
    if (!c) return;
    const level = (rec) => (rec ? SAMPLE_LEVEL[id] ?? 1 : LEVEL[id]) * volume;
    if (active && active.id === id) {
      active.out.gain.setTargetAtTime(level(active.recorded), c.currentTime, 0.15);
      return;
    }
    if (pending && pending.id === id) { pending.level = level; return; }
    stop();
    const me = { id, level };
    pending = me;
    const [clips, live] = await Promise.all([loadClips(c, id), prepare(c)]);
    if (pending !== me) return; // nel frattempo è stato scelto altro o fermato
    pending = null;
    const graph = clips ? buildClips(c, id, clips) : build(c, id, live);
    if (!graph) return;
    graph.recorded = !!clips;
    me.target = me.level(graph.recorded);
    graph.out.gain.value = 0.0001;
    (graph.tail || graph.out).connect(c.destination);
    graph.out.gain.setTargetAtTime(me.target, c.currentTime, 0.6); // dissolvenza in entrata
    active = { id, ...graph };
  }

  function stop() {
    pending = null;
    if (!active) return;
    const a = active;
    active = null;
    const c = F.sound.context();
    a.out.gain.cancelScheduledValues(c.currentTime);
    a.out.gain.setTargetAtTime(0, c.currentTime, 0.25);
    setTimeout(() => {
      a.nodes.forEach((n) => { try { n.stop(); } catch (_) { /* già fermo */ } });
      (a.timers || []).forEach(clearInterval);
      (a.tail || a.out).disconnect();
    }, 1500);
  }

  F.ambient = { play, stop, build, prepare, loadClips, buildClips, LEVEL, get playing() { return active ? active.id : null; } };
})(window.Fokus);
