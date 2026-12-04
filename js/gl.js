/**
 * Fokus — quadranti realistici, disegnati in WebGL con shader (nessuna libreria).
 * Ogni stile è una piccola scena calcolata pixel per pixel sulla GPU:
 *
 *   Liquido    l'ampolla piatta dello stile "Liquido": le cifre dell'ora sono
 *              immerse nel liquido, che le avvolge, le deforma e sale lungo i bordi.
 *   Clessidra  vetro, legno e sabbia che scende davvero, al volume giusto.
 *   Ampolla    una sfera di vetro piena di liquido colorato, con rifrazione,
 *              caustiche e bollicine; anche qui l'ora galleggia nel liquido.
 *
 * Le cifre dell'ora vengono disegnate in una texture (rosso: le cifre, verde e
 * blu: due versioni sfocate, usate come "campo" attorno alla loro forma), così il
 * liquido può rifrangerle, scansarle e arrampicarsi lungo i loro bordi.
 * La risoluzione si adatta da sola alla potenza del dispositivo; i colori seguono
 * il tema; con "riduci movimento" le scene restano ferme. Se WebGL non c'è,
 * gli stili 3D non compaiono e "Liquido" torna alla versione SVG.
 */
(function (F) {
  'use strict';

  const reduce = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  /* =====================================================================
     Shader
     ===================================================================== */

  const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.0,1.0);}';

  const PRELUDE = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes;
uniform float uTime, uFrac, uRun, uFinal;
uniform vec3 uA, uB;
uniform vec4 uX;
uniform vec4 uT[4];
#define PI 3.14159265
#define TAU 6.28318531

// Increspatura di un tocco: T.xy = punto toccato, T.z = secondi dal tocco, T.w = forza.
// Un treno d'onde che parte con un avvallamento, si allarga e si spegne.
float rippleH(float d, vec4 T) {
  if (T.w <= 0.0) return 0.0;
  float front = T.z * 0.62 + 0.05;
  float env = T.w * exp(-T.z * 1.3) * exp(-d * 2.2) * smoothstep(front, front - 0.14, d);
  return -env * cos(d * 34.0 - T.z * 13.0);
}

// Coordinate del quadrante: 1.0 = raggio del quadrante, y verso l'alto.
// Il canvas sborda del 10% per lato, quindi arriva a ±1.2.
vec2 dialUV() { return (gl_FragCoord.xy - 0.5 * uRes) / (0.5 * uRes.y) * 1.2; }
float px() { return 2.4 / uRes.y; }

float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash13(vec3 p3) { p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y);
}
float noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}
float fbm2(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise2(p); p = p * 2.02 + vec2(3.1, 1.7); a *= 0.5; } return s; }
float fbm3(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise3(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s; }

vec3 theme(float k) { return mix(uA, uB, clamp(k, 0.0, 1.0)); }
mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

// Composizione con alfa premoltiplicato.
void over(inout vec3 C, inout float A, vec3 c, float a) { C = c * a + C * (1.0 - a); A = a + A * (1.0 - a); }   // strato davanti
void under(inout vec3 C, inout float A, vec3 c, float a) { C += (1.0 - A) * c * a; A += (1.0 - A) * a; }    // strato dietro

vec3 tonemap(vec3 c) {
  c = max(c, 0.0);
  c = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14);
  return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
}
void outp(vec3 C, float A) {
  A = clamp(A, 0.0, 1.0);
  vec3 c = tonemap(C / max(A, 1e-4));
  // un filo di grana, per sfumature morbide senza bande
  c += (hash12(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0;
  gl_FragColor = vec4(c * A, A);
}

float starfield(vec2 p, float scale, float dens) {
  vec2 g = p * scale; vec2 id = floor(g); vec2 f = fract(g) - 0.5;
  float h = hash12(id);
  if (h < 1.0 - dens) return 0.0;
  vec2 o = vec2(hash12(id + 3.7), hash12(id + 9.1)) - 0.5;
  float d = length(f - o * 0.6);
  float tw = 0.65 + 0.35 * sin(uTime * (0.8 + h * 2.5) + h * 50.0);
  return smoothstep(0.14, 0.0, d) * tw * (0.35 + 0.65 * fract(h * 13.7));
}

// Uno studio fotografico: un softbox, una striscia di luce e due luci colorate del tema.
float rectL(vec3 d, vec3 c, vec2 sz) {
  float k = dot(d, c);
  if (k <= 0.0) return 0.0;
  vec3 u = normalize(cross(c, vec3(0.0, 1.0, 0.0)));
  vec3 v = cross(u, c);
  vec3 q = d / k - c;
  vec2 s = abs(vec2(dot(q, u), dot(q, v))) - sz;
  return smoothstep(0.04, -0.04, max(s.x, s.y));
}
vec3 studio(vec3 d) {
  vec3 c = mix(vec3(0.012, 0.012, 0.018), vec3(0.06, 0.06, 0.08), smoothstep(-0.3, 1.0, d.y));
  c += vec3(1.0, 0.97, 0.92) * 5.0 * rectL(d, normalize(vec3(-0.5, 0.6, 0.62)), vec2(0.36, 0.2));
  c += vec3(0.9, 0.95, 1.0) * 1.6 * rectL(d, normalize(vec3(0.75, 0.2, 0.6)), vec2(0.06, 0.45));
  c += uB * 1.8 * pow(max(dot(d, normalize(vec3(0.9, 0.15, -0.45))), 0.0), 6.0);
  c += uA * 1.2 * pow(max(dot(d, normalize(vec3(-0.9, -0.25, -0.4))), 0.0), 5.0);
  return c;
}
`;

  /* ---------------- Clessidra ---------------- */
  // uX: x = livello della sabbia sopra, y = livello sotto, z = flusso acceso, w = rotazione
  const HOURGLASS_SRC = `
const float H = 0.78;
float prof(float y) {
  float t = clamp(abs(y) / H, 0.0, 1.0);
  return 0.032 + 0.355 * smoothstep(0.0, 0.6, t) * (1.0 - 0.32 * smoothstep(0.78, 1.0, t));
}
float sdRoundCyl(vec3 p, float r, float h, float rb) {
  vec2 d = vec2(length(p.xz) - r + rb, abs(p.y) - h + rb);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - rb;
}
float glass(vec3 p) { return max((length(p.xz) - prof(p.y)) * 0.75, abs(p.y) - H); }
float plates(vec3 p) { return sdRoundCyl(vec3(p.x, abs(p.y) - (H + 0.045), p.z), 0.5, 0.045, 0.018); }
float posts(vec3 p) {
  p.xz = rot2(uX.w) * p.xz;
  float sector = TAU / 3.0;
  float a = mod(atan(p.z, p.x) + sector * 0.5, sector) - sector * 0.5;
  vec2 q = vec2(cos(a), sin(a)) * length(p.xz);
  float ay = abs(p.y);
  float rp = 0.022 + 0.012 * smoothstep(0.07, 0.0, abs(ay - (H - 0.06))) + 0.01 * smoothstep(0.05, 0.0, ay) + 0.004 * sin(ay * 40.0);
  return max(length(q - vec2(0.43, 0.0)) - rp, ay - H) * 0.8;
}
float sandTop(vec3 p) {
  float rho = length(p.xz), lt = uX.x;
  float rL = max(prof(lt) - 0.012, 0.02);
  float surf = lt - 0.006 - 0.06 * smoothstep(0.0, 0.12, lt) * (1.0 - clamp(rho / rL, 0.0, 1.0));
  return max(max(rho - (prof(p.y) - 0.012), p.y - surf), -p.y) * 0.7;
}
float sandBot(vec3 p) {
  float rho = length(p.xz), lb = uX.y;
  float rL = max(prof(lb) - 0.012, 0.02);
  float surf = lb - 0.006 + 0.09 * smoothstep(0.0, 0.1, lb + H) * (1.0 - clamp(rho / rL, 0.0, 1.0));
  return max(max(rho - (prof(p.y) - 0.012), p.y - surf), -H - p.y) * 0.7;
}
float stream(vec3 p) {
  if (uX.z < 0.5) return 1e3;
  float yb = uX.y + 0.09 * smoothstep(0.0, 0.1, uX.y + H);
  vec3 q = vec3(p.x, p.y - clamp(p.y, yb, 0.03), p.z);
  return length(q) - 0.006;
}
// m: 1 sabbia, 2 legno
float mapIn(vec3 p, out float m) {
  float s = min(min(sandTop(p), sandBot(p)), stream(p));
  float w = min(plates(p), posts(p));
  m = s < w ? 1.0 : 2.0;
  return min(s, w);
}
float mapOut(vec3 p, out float m) {
  float g = glass(p);
  float w = min(plates(p), posts(p));
  m = g < w ? 3.0 : 2.0;
  return min(g, w);
}
vec3 nIn(vec3 p) { float m; vec2 e = vec2(0.0015, -0.0015);
  return normalize(e.xyy * mapIn(p + e.xyy, m) + e.yyx * mapIn(p + e.yyx, m) + e.yxy * mapIn(p + e.yxy, m) + e.xxx * mapIn(p + e.xxx, m)); }
vec3 nGlass(vec3 p) { vec2 e = vec2(0.0015, -0.0015);
  return normalize(e.xyy * glass(p + e.xyy) + e.yyx * glass(p + e.yyx) + e.yxy * glass(p + e.yxy) + e.xxx * glass(p + e.xxx)); }

vec3 shade(vec3 p, vec3 n, vec3 rd, float m) {
  vec3 L = normalize(vec3(-0.6, 0.8, 0.6));
  float dif = max(dot(n, L), 0.0);
  float fill = max(dot(n, normalize(vec3(0.85, 0.15, -0.3))), 0.0);
  float mm;
  float ao = clamp(mapIn(p + n * 0.05, mm) / 0.05, 0.0, 1.0) * 0.6 + 0.4;
  if (m < 1.5) {
    vec3 sc = mix(vec3(0.88, 0.62, 0.3), uB, 0.2);
    float flow = p.y < 0.03 && p.y > uX.y + 0.1 ? uTime * 1.6 : 0.0;
    float gr = hash13(floor((p + vec3(0.0, flow, 0.0)) * 520.0));
    sc *= 0.78 + 0.4 * gr;
    vec3 col = sc * (dif * 2.2 + 0.18) * ao + uA * fill * 0.5 * sc;
    col += vec3(1.0) * pow(gr, 30.0) * dif * 1.5;              // granelli che brillano
    return col;
  }
  // legno scuro laccato
  float grain = noise3(p * vec3(6.0, 55.0, 6.0)) * 0.6 + noise3(p * 30.0) * 0.4;
  vec3 wc = mix(vec3(0.09, 0.035, 0.015), vec3(0.24, 0.11, 0.05), grain);
  vec3 col = wc * (dif * 2.0 + 0.12) * ao + uA * fill * 0.35 * wc;
  vec3 R = reflect(rd, n);
  float fr = 0.04 + 0.96 * pow(1.0 - max(dot(-rd, n), 0.0), 5.0);
  col += studio(R) * (0.08 + fr * 0.5);
  return col;
}

void main() {
  vec2 uv = dialUV();
  vec2 s = uv - vec2(0.0, 0.21);
  vec3 ro = vec3(0.0, 0.75, 4.3);
  vec3 fw = normalize(vec3(0.0, 0.02, 0.0) - ro);
  vec3 rt = normalize(cross(fw, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(rt, fw);
  vec3 rd = normalize(fw + (s.x * rt + s.y * up) * 0.265);

  vec3 C = vec3(0.0); float A = 0.0;
  // sfera che racchiude la clessidra: fuori non si calcola niente
  float bb = dot(ro, rd), cc = dot(ro, ro) - 1.1 * 1.1, hh = bb * bb - cc;
  if (hh > 0.0) {
    float t = max(-bb - sqrt(hh), 0.0), tmax = -bb + sqrt(hh);
    float m = 0.0;
    bool hit = false;
    for (int i = 0; i < 90; i++) {
      float d = mapOut(ro + rd * t, m);
      if (d < 0.0008) { hit = true; break; }
      t += d;
      if (t > tmax) break;
    }
    if (hit && m > 2.5) {
      // vetro: riflesso dello studio, poi dentro
      vec3 p = ro + rd * t;
      vec3 n = nGlass(p);
      float fr = 0.04 + 0.96 * pow(1.0 - abs(dot(rd, n)), 5.0);
      under(C, A, studio(reflect(rd, n)) * 1.3 + uA * 0.05, clamp(fr + 0.06, 0.0, 1.0));
      vec3 rd2 = normalize(mix(rd, refract(rd, n, 1.0 / 1.12), 0.6));
      vec3 o = p + rd2 * 0.004;
      float t2 = 0.0;
      bool inside = true, hit2 = false;
      for (int i = 0; i < 80; i++) {
        vec3 q = o + rd2 * t2;
        float g = glass(q);
        if (inside && g > 0.0) {                               // esce dal vetro sul retro
          inside = false;
          vec3 n2 = nGlass(q);
          float fr2 = 0.04 + 0.96 * pow(1.0 - abs(dot(rd2, n2)), 5.0);
          under(C, A, studio(reflect(rd2, -n2)) * 0.6, clamp(fr2 * 0.7 + 0.02, 0.0, 1.0));
        }
        float d = mapIn(q, m);
        if (d < 0.0008) { hit2 = true; break; }
        t2 += max(d, 0.002);
        if (t2 > 2.6) break;
      }
      if (hit2) {
        vec3 q = o + rd2 * t2;
        under(C, A, shade(q, nIn(q), rd2, m) * vec3(0.93, 0.97, 1.0), 1.0);
      }
    } else if (hit) {
      vec3 p = ro + rd * t;
      under(C, A, shade(p, nIn(p), rd, m), 1.0);
    }
  }
  // ombra di contatto sotto la clessidra
  float tg = (-(H + 0.09) - ro.y) / rd.y;
  if (tg > 0.0) {
    vec3 g = ro + rd * tg;
    float r2 = dot(g.xz, g.xz);
    under(C, A, vec3(0.0), 0.65 * exp(-r2 * 6.0));
    under(C, A, uA * 0.4, 0.25 * exp(-r2 * 2.0));
  }

  // Le cifre dell'ora: la sabbia passata si posa sui loro bordi superiori,
  // sempre più spessa man mano che il tempo scorre.
  vec4 T = txt(uv);
  vec3 sandC = mix(vec3(0.88, 0.62, 0.3), uB, 0.2);
  float spent = 1.0 - uFrac;
  float thick = 0.006 + 0.045 * spent;
  float gr = hash12(floor(uv * 300.0));
  float heap = noise2(vec2(uv.x * 9.0, 1.0)) * 0.7 + noise2(vec2(uv.x * 30.0, 4.0)) * 0.3;
  float lump = thick * (0.35 + 1.1 * heap);
  float below = txt(uv - vec2(0.0, lump)).r;
  float onTop = (1.0 - T.r) * smoothstep(0.35, 0.65, below) * step(0.002, spent);   // sabbia sopra i bordi
  vec3 gc = glyphColor(uv, 0.0, sandC, 0.0);
  gc = mix(gc, gc * (sandC * 0.6 + 0.55), 0.25 * smoothstep(0.1, -0.6, uv.y));      // luce calda della sabbia
  over(C, A, gc, T.r * (1.0 - 0.28 * uFinal * (0.5 + 0.5 * sin(uTime * TAU))));
  over(C, A, sandC * (0.6 + 0.7 * gr) * 1.25, onTop * (0.85 + 0.15 * gr));
  // qualche granello che scivola giù dai bordi
  if (uRun > 0.5 && spent > 0.002) {
    float cs = 0.03;
    vec2 id = vec2(floor(uv.x / cs), 0.0);
    float hcol = hash12(id + 4.0);
    float sp = 0.25 + hcol * 0.3;
    float yy = 0.3 - fract(uTime * sp + hcol) * 1.4;
    vec2 gp = vec2((id.x + 0.5) * cs + (hcol - 0.5) * cs * 0.5, yy);
    if (hcol > 0.6 && txt(gp + vec2(0.0, 0.04)).g > 0.15 && txt(gp).r < 0.5)
      over(C, A, sandC * 1.8, smoothstep(0.006, 0.002, length(uv - gp)));
  }
  outp(C, A);
}
`;

  /* ---------------- Testo immerso (comune a Liquido e Ampolla) ---------------- */
  // uText: r = le cifre, g = sfocatura stretta (bordi), b = sfocatura larga (alone)
  const TEXT = `
uniform sampler2D uText;
vec4 txt(vec2 uv) { return texture2D(uText, uv / 2.4 + 0.5); }

// Le cifre come un oggetto: un leggero rilievo, lucide se bagnate, tinte se sommerse.
vec3 glyphColor(vec2 uv, float under, vec3 lc, float film) {
  float e = 0.006;
  float gx = txt(uv + vec2(e, 0.0)).g - txt(uv - vec2(e, 0.0)).g;
  float gy = txt(uv + vec2(0.0, e)).g - txt(uv - vec2(0.0, e)).g;
  vec3 n = normalize(vec3(-gx, -gy, 0.35));
  vec3 L = normalize(vec3(-0.5, 0.75, 0.6));
  float dif = max(dot(n, L), 0.0);
  float spec = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 20.0);
  vec3 base = mix(vec3(1.0), uA, 0.12);
  vec3 c = base * (1.0 + 0.6 * dif) + vec3(1.0) * spec * (0.3 + 1.8 * film + 0.9 * under);
  c = mix(c, lc * 1.8 + 0.3, film * 0.35);
  c = mix(c, (lc * 2.0 + 0.35) * (0.8 + 0.45 * dif), under * 0.55);
  return c;
}
float caust(vec2 p) {
  p += vec2(sin(p.y * 1.3 + uTime * 0.9), cos(p.x * 1.1 - uTime * 0.7)) * 0.6;
  float a = pow(1.0 - abs(noise2(p) * 2.0 - 1.0), 6.0);
  float b = pow(1.0 - abs(noise2(p * 1.7 + 3.0 + uTime * 0.2) * 2.0 - 1.0), 8.0);
  return a + 0.6 * b;
}
float bubble(vec2 uv, vec2 c, float r) {
  float d = length(uv - c);
  float rim = smoothstep(r, r * 0.75, d) - smoothstep(r * 0.75, r * 0.45, d) * 0.7;
  float hl = smoothstep(r * 0.38, 0.0, length(uv - c - vec2(-0.3, 0.3) * r));
  return clamp(rim * 0.55 + hl, 0.0, 1.0);
}
`;

  /* ---------------- Onde della superficie (comune a Liquido e Ampolla) ----------------
   * Le altezze del pelo del liquido calcolate in JS (vedi «Onde al tocco» più sotto),
   * una colonna per texel; ogni altezza è in due byte (r alto, g basso) per non avere scalini,
   * quindi l'interpolazione tra due colonne si fa qui, a mano. */
  const WAVE_N = 96;
  const WAVE = `
uniform sampler2D uWave;
uniform vec2 uWv;   // x = semilarghezza del pelo del liquido, y = 1 se ci sono onde
float waveAt(float i) {
  vec4 c = texture2D(uWave, vec2((i + 0.5) / ${WAVE_N}.0, 0.5));
  return ((c.r * 65280.0 + c.g * 255.0) / 65535.0 - 0.5) * 0.6;
}
float waveH(float x) {
  if (uWv.y < 0.5) return 0.0;
  float s = clamp((x / uWv.x * 0.5 + 0.5) * ${WAVE_N - 1}.0, 0.0, ${WAVE_N - 1}.0);
  float i = floor(s);
  return mix(waveAt(i), waveAt(min(i + 1.0, ${WAVE_N - 1}.0)), s - i);
}
`;

  /* ---------------- Liquido (con l'ora immersa) ---------------- */
  // uX: x = livello del liquido, y = ondeggiamento, z = tempo dall'ondeggiamento,
  //     w = inclinazione del pelo del liquido (il telefono inclinato, vedi tilt.js)
  const LIQUID = TEXT + WAVE + `
const float R = 0.859;

// Il pelo del liquido senza onde: una retta che resta orizzontale per la gravità vera.
// Resta alla stessa distanza dal centro, così il volume non cambia.
float baseY(float x) { return (uX.x + x * sin(uX.w)) / cos(uX.w); }

// La superficie: onde, ondeggiamento, e il liquido che si arrampica sulle cifre.
float surfY(float x) {
  float t = uTime;
  float base = baseY(x);
  float m = txt(vec2(x, base)).b;
  float ms = txt(vec2(x, base + 0.01)).g;
  float damp = 1.0 - 0.75 * clamp(m * 1.4, 0.0, 1.0);          // vicino alle cifre le onde si calmano
  float w = (0.014 * sin(x * 6.5 + t * 1.5) + 0.008 * sin(x * 13.0 - t * 2.2) + 0.004 * sin(x * 27.0 + t * 3.1)) * damp;
  w += uX.y * 0.07 * sin(x * 3.2 - uX.z * 6.0);
  for (int i = 0; i < 4; i++) {
    vec4 T = uT[i];
    w += 0.045 * exp(-max(base - T.y, 0.0) * 2.5) * rippleH(abs(x - T.x), T);   // un tocco in profondità smuove meno la superficie
  }
  return base + w + waveH(x) + 0.075 * m + 0.04 * ms;
}

void main() {
  vec2 uv = dialUV();
  float rr = length(uv), pxs = px();
  float lvl = (uX.x + R * abs(sin(uX.w))) / cos(uX.w);        // il punto più alto del pelo
  float ys = surfY(uv.x);
  float depth = ys - uv.y;
  float inside = smoothstep(R + pxs, R - pxs, rr);
  float wet = smoothstep(-pxs, pxs, depth) * inside;
  vec3 lc = mix(uA, uB, clamp((uv.y + R) / (2.0 * R), 0.0, 1.0));
  vec3 C = vec3(0.0); float A = 0.0;

  over(C, A, vec3(1.0), 0.03 * inside);                          // il vetro, dietro

  // il liquido dietro le cifre: più chiaro sotto la superficie, illuminato dalle cifre
  vec4 Tl = txt(uv);
  vec3 liq = lc * (0.45 + 0.75 * exp(-depth * 3.5));
  liq *= 1.0 - 0.5 * smoothstep(0.45, R, rr);
  liq += lc * Tl.b * 0.7 + vec3(1.0) * Tl.g * 0.08;
  liq *= 1.0 - 0.35 * txt(uv + vec2(-0.018, 0.028)).g;           // ombra delle cifre nel liquido
  liq += (lc * 1.3 + 0.25) * caust(uv * vec2(4.0, 5.0) + vec2(0.0, uTime * 0.15)) * 0.35 * exp(-depth * 1.2);

  // un tocco dentro il liquido: un'onda d'urto che si allarga e piega la luce
  float rg = 0.0; vec2 rdir = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    vec4 T = uT[i];
    if (T.w <= 0.0 || T.y > baseY(T.x)) continue;
    vec2 dv = uv - T.xy;
    float d = length(dv);
    float k = (exp(-pow((d - T.z * 0.5) * 16.0, 2.0)) - 0.6 * exp(-pow((d - T.z * 0.5 + 0.06) * 16.0, 2.0))) * exp(-T.z * 1.7) * T.w;
    rg += k;
    rdir += dv / max(d, 1e-3) * k;
  }
  liq += (lc * 1.5 + 0.35) * rg * 0.8;
  over(C, A, liq, wet * 0.9);

  // le cifre: sotto il pelo del liquido ondeggiano e si ingrandiscono, appena sopra sono bagnate
  vec2 off = vec2(sin(uv.y * 22.0 + uTime * 2.1) * 0.005 + sin(uv.y * 8.0 - uTime * 1.3) * 0.004,
                  cos(uv.x * 17.0 + uTime * 1.8) * 0.004) * wet;
  vec2 guv = uv * mix(1.0, 0.975, wet) + off + rdir * 0.03 * wet;
  vec4 T = txt(guv);
  float film = (1.0 - wet) * smoothstep(0.16, 0.0, -depth) * inside;
  vec3 gc = glyphColor(guv, wet, lc, film);
  gc += (lc * 1.5 + 0.4) * caust(guv * vec2(4.0, 5.0) + vec2(0.0, uTime * 0.15)) * 0.9 * wet;
  float ga = T.r * (1.0 - 0.28 * uFinal * (0.5 + 0.5 * sin(uTime * TAU)));
  over(C, A, gc, ga);
  over(C, A, lc * 0.9, wet * T.r * 0.3);                         // un velo di liquido davanti

  // bollicine che salgono e scansano le cifre
  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    float h1 = hash12(vec2(fi, 1.7)), h2 = hash12(vec2(fi, 8.3)), h3 = hash12(vec2(fi, 4.1));
    float y0 = -R * 0.95;
    float y = y0 + fract(uTime * (0.04 + h2 * 0.06) + h3) * (lvl - y0 + 0.02);
    vec2 bc = vec2((h1 * 2.0 - 1.0) * R * 0.8 + sin(uTime * 1.7 + fi * 3.0) * 0.012, y);
    bc.x += (txt(bc - vec2(0.04, 0.0)).b - txt(bc + vec2(0.04, 0.0)).b) * 0.12;
    float r = 0.008 + h2 * 0.014;
    if (length(bc) > R - r || bc.y > surfY(bc.x) - r) continue;
    over(C, A, vec3(1.6), bubble(uv, bc, r) * 0.8);
  }
  // bollicine attaccate ai bordi delle cifre sommerse
  {
    float cs = 0.05;
    vec2 id = floor(uv / cs);
    vec2 c = (id + 0.5 + (vec2(hash12(id + 3.0), hash12(id + 5.0)) - 0.5) * 0.4) * cs;
    float edge = txt(c).g;
    if (hash12(id + 11.0) > 0.5 && edge > 0.22 && edge < 0.6 && c.y < surfY(c.x) - 0.015 && length(c) < R - 0.02) {
      c.y += sin(uTime * 2.0 + hash12(id) * 30.0) * 0.002;
      over(C, A, vec3(1.5), bubble(uv, c, 0.005 + 0.006 * hash12(id + 7.0)) * 0.75);
    }
  }
  // gocce sulle cifre appena emerse
  {
    float cs = 0.04;
    vec2 id = floor(uv / cs);
    vec2 c = (id + 0.5 + (vec2(hash12(id + 13.0), hash12(id + 15.0)) - 0.5) * 0.4) * cs;
    float above = c.y - surfY(c.x);
    if (hash12(id + 21.0) > 0.55 && txt(c).r > 0.7 && above > 0.0 && above < 0.2) {
      float r = 0.003 + 0.006 * (1.0 - above * 4.0);
      over(C, A, lc * 0.8 + 0.4, smoothstep(r, r * 0.6, length(uv - c)) * 0.55);
      over(C, A, vec3(2.5), smoothstep(r * 0.45, 0.0, length(uv - c - vec2(-0.35, 0.35) * r)));
    }
  }

  // il pelo del liquido, più luminoso dove abbraccia le cifre
  float men = txt(vec2(uv.x, ys)).b;
  float line = exp(-pow(depth / (0.005 + pxs), 2.0)) * inside;
  over(C, A, mix(lc * 1.5, vec3(1.6), 0.5 + 0.3 * men), line * (0.55 + 0.4 * men));
  over(C, A, lc * 1.6 + 0.2, wet * exp(-depth * 40.0) * 0.25);

  // bordo e riflesso dell'ampolla
  over(C, A, vec3(1.0), smoothstep(0.006 + pxs, 0.006 - pxs, abs(rr - (R + 0.035))) * 0.16);
  float ang = atan(uv.x, uv.y);
  float shine = smoothstep(0.012 + pxs, 0.012 - pxs, abs(rr - 0.66)) * smoothstep(-0.96, -0.9, ang) * smoothstep(-0.32, -0.38, ang);
  over(C, A, vec3(1.0), shine * 0.22);
  outp(C, A);
}
`;

  /* ---------------- Ampolla ---------------- */
  // uX: x = livello del liquido, y = ondeggiamento, z = tempo dall'ondeggiamento, w = inclinazione
  // L'ora sta su un piano che passa per il centro della sfera, rivolto verso chi guarda.
  const ORB = TEXT + WAVE + `
const float RO = 0.8, RI = 0.755;
vec3 gRo, gFw, gRt, gUp;
const float gK = 0.172;
vec2 proj(vec3 p) { vec3 v = p - gRo; return vec2(dot(v, gRt), dot(v, gUp)) / (dot(v, gFw) * gK); }

float surfH(vec2 xz) {
  float t = uTime;
  float h = 0.007 * sin(xz.x * 9.0 + t * 1.7) + 0.005 * sin(xz.y * 11.0 - t * 1.3) + 0.003 * sin((xz.x + xz.y) * 19.0 + t * 2.6);
  h += uX.y * 0.14 * xz.x * cos(uX.z * 5.0) + uX.y * 0.05 * sin(xz.y * 4.0 + uX.z * 7.0);
  for (int i = 0; i < 4; i++) h += 0.03 * rippleH(length(xz - vec2(uT[i].x * 1.05, 0.0)), uT[i]);   // cerchi dei tocchi
  h += waveH(xz.x);                                             // le onde mosse dal dito
  float base = (uX.x + xz.x * sin(uX.w)) / cos(uX.w);          // inclinato con il telefono
  vec3 sp = vec3(xz.x, base, xz.y);
  float dz = dot(sp, gFw);
  vec4 T = txt(proj(sp));
  h += exp(-dz * dz * 40.0) * (0.07 * T.b + 0.035 * T.g);       // il liquido si arrampica sulle cifre
  return base + h;
}

void liquidLayer(inout vec3 C, inout float A, float L, vec3 lc, vec3 extra, float ymid) {
  if (L <= 0.0) return;
  float a = 1.0 - exp(-L * 2.6);
  vec3 col = mix(lc * 1.6, lc * lc * 0.3, 1.0 - exp(-L * 1.6)) + extra;
  col *= 0.75 + 0.5 * smoothstep(-RI, uX.x, ymid);
  under(C, A, col, a);
}

void main() {
  vec2 uv = dialUV();
  gRo = vec3(0.0, 1.55, 5.8);
  gFw = normalize(-gRo);
  gRt = normalize(cross(gFw, vec3(0.0, 1.0, 0.0)));
  gUp = cross(gRt, gFw);
  vec3 ro = gRo;
  vec3 rd = normalize(gFw + (uv.x * gRt + uv.y * gUp) * gK);
  vec3 lc = theme(0.5 + 0.3 * sin(uTime * 0.15));
  vec3 C = vec3(0.0); float A = 0.0;
  bool drawn = false;

  float b = dot(ro, rd), c = dot(ro, ro) - RO * RO, h = b * b - c;
  if (h > 0.0) {
    float t0 = -b - sqrt(h);
    vec3 p0 = ro + rd * t0, n0 = normalize(p0);
    float F = 0.04 + 0.96 * pow(1.0 - max(dot(-rd, n0), 0.0), 5.0);
    under(C, A, studio(reflect(rd, n0)), F);
    vec3 rd1 = refract(rd, n0, 1.0 / 1.45);
    float b1 = dot(p0, rd1), c1 = dot(p0, p0) - RI * RI, h1 = b1 * b1 - c1;
    if (h1 > 0.0) {
      float ti = -b1 - sqrt(h1);
      vec3 p1 = p0 + rd1 * ti, n1 = normalize(p1);
      vec3 rd2 = refract(rd1, n1, 1.45 / 1.2);
      if (dot(rd2, rd2) < 0.5) rd2 = reflect(rd1, n1);
      float b2 = dot(p1, rd2), c2 = dot(p1, p1) - RI * RI;
      float t2 = -b2 + sqrt(max(b2 * b2 - c2, 0.0));
      vec3 p2 = p1 + rd2 * t2;
      float sPl = -dot(p1, gFw) / dot(rd2, gFw);               // dove il raggio attraversa il piano delle cifre

      // strada fatta nel liquido, prima e dopo le cifre
      float ds = t2 / 28.0;
      float prev = p1.y - surfH(p1.xz);
      float liqF = 0.0, liqB = 0.0, hitS = -1.0;
      for (int i = 1; i <= 28; i++) {
        float s = float(i) * ds;
        vec3 q = p1 + rd2 * s;
        float v = q.y - surfH(q.xz);
        float add = 0.0;
        if (prev < 0.0 && v < 0.0) add = ds;
        else if (prev * v < 0.0) {
          float kk = prev / (prev - v);
          if (hitS < 0.0) hitS = (float(i) - 1.0 + kk) * ds;
          add = prev < 0.0 ? kk * ds : (1.0 - kk) * ds;
        }
        if (s - 0.5 * ds < sPl) liqF += add; else liqB += add;
        prev = v;
      }
      float endIn = p2.y - surfH(p2.xz) < 0.0 ? 1.0 : 0.0;

      // superficie vista da sopra
      vec3 surfC = vec3(0.0); float surfA = 0.0;
      if (hitS > 0.0 && p1.y - surfH(p1.xz) > 0.0) {
        vec3 ps = p1 + rd2 * hitS;
        vec2 e = vec2(0.004, 0.0);
        vec3 ns = normalize(vec3(surfH(ps.xz - e.xy) - surfH(ps.xz + e.xy), 2.0 * e.x, surfH(ps.xz - e.yx) - surfH(ps.xz + e.yx)));
        float fs = 0.02 + 0.98 * pow(1.0 - max(dot(-rd2, ns), 0.0), 5.0);
        float men = smoothstep(0.025, 0.0, RI - length(ps));     // vicino al vetro
        float hug = txt(proj(ps)).g * exp(-pow(dot(ps, gFw), 2.0) * 900.0);   // dove abbraccia le cifre
        surfC = studio(reflect(rd2, ns)) + lc * 0.6 + vec3(1.0) * (men + hug) * 1.5;
        surfA = clamp(fs + 0.12 + (men + hug) * 0.6, 0.0, 1.0);
      }
      bool surfFront = hitS >= 0.0 && hitS < sPl;
      if (surfFront) under(C, A, surfC, surfA);

      liquidLayer(C, A, liqF, lc, vec3(0.0), p1.y);

      // le cifre, viste attraverso il vetro e, se sommerse, attraverso il liquido
      if (sPl > 0.0 && sPl < t2) {
        vec3 qp = p1 + rd2 * sPl;
        float under_ = smoothstep(0.004, -0.004, qp.y - surfH(qp.xz));
        vec2 off = vec2(sin(qp.y * 26.0 + uTime * 2.1) * 0.006, cos(qp.x * 19.0 + uTime * 1.8) * 0.005) * under_;
        vec2 guv = proj(qp);
        guv = mix(guv, guv * 0.93, under_) + off;                 // sott'acqua si ingrandiscono
        vec4 T = txt(guv);
        float film = (1.0 - under_) * smoothstep(0.14, 0.0, qp.y - surfH(qp.xz));
        vec3 gc = glyphColor(guv, under_, lc, film);
        gc += (lc * 1.5 + 0.4) * caust(guv * vec2(4.0, 5.0) + vec2(0.0, uTime * 0.15)) * 0.8 * under_;
        under(C, A, gc, T.r * (1.0 - 0.28 * uFinal * (0.5 + 0.5 * sin(uTime * TAU))));
        drawn = true;
      }
      if (!surfFront && surfA > 0.0) under(C, A, surfC, surfA);

      // bollicine che salgono
      if (liqF + liqB > 0.0) {
        for (int i = 0; i < 12; i++) {
          float fi = float(i);
          float hx = hash12(vec2(fi, 1.3)), hz = hash12(vec2(fi, 7.1)), hs = hash12(vec2(fi, 3.7));
          float bot = -RI * 0.85;
          float y = bot + fract(uTime * (0.05 + hs * 0.07) + hx) * max(uX.x - bot, 0.0);
          vec3 bp = vec3((hx - 0.5) * 0.9, y, (hz - 0.5) * 0.8);
          bp.x += sin(uTime * 2.0 + fi) * 0.015;
          if (dot(bp, bp) > RI * RI * 0.8) continue;
          vec2 bs = proj(bp);
          float br = (0.012 + hs * 0.022) / (dot(bp - ro, gFw) * gK);
          under(C, A, vec3(1.5), bubble(uv, bs, br) * 0.7);
        }
      }

      // il liquido dietro le cifre, con le caustiche sul fondo e il riverbero delle cifre
      vec2 cq = p2.xz * 5.0 + vec2(uTime * 0.25, -uTime * 0.2);
      cq += vec2(sin(cq.y * 1.3 + uTime), cos(cq.x * 1.1 - uTime * 0.8)) * 0.6;
      float ca = pow(1.0 - abs(noise2(cq) * 2.0 - 1.0), 6.0) + 0.6 * pow(1.0 - abs(noise2(cq * 1.7 + 3.0) * 2.0 - 1.0), 8.0);
      vec3 extra = (lc * 1.4 + 0.3) * ca * endIn * 0.45 * smoothstep(uX.x, -RI * 0.6, p2.y);
      extra += lc * txt(proj(p1 + rd2 * max(sPl, 0.0))).b * 0.6;
      liquidLayer(C, A, liqB, lc, extra, mix(p1.y, p2.y, 0.5));

      vec3 nb = -normalize(p2);
      float fb = 0.04 + 0.96 * pow(1.0 - max(dot(-rd2, nb), 0.0), 5.0);
      under(C, A, studio(reflect(rd2, nb)) * 0.7, clamp(fb * 0.6 + 0.04, 0.0, 1.0));
    } else {
      under(C, A, studio(rd1) * 0.4 + uA * 0.08, 0.4);
    }
  }
  if (!drawn) under(C, A, glyphColor(uv, 0.0, lc, 0.0), txt(uv).r);   // cifre fuori dalla sfera
  // ombra colorata sotto l'ampolla: la luce attraversa il liquido
  float tg = (-(RO + 0.02) - ro.y) / rd.y;
  if (tg > 0.0) {
    vec3 g = ro + rd * tg;
    float r2 = dot(g.xz, g.xz);
    float fill = smoothstep(-RI, RI, uX.x);
    under(C, A, vec3(0.0), 0.55 * exp(-r2 * 5.0));
    under(C, A, lc * 1.2, 0.35 * fill * exp(-dot(g.xz - vec2(0.2, -0.25), g.xz - vec2(0.2, -0.25)) * 4.0));
  }
  outp(C, A);
}
`;

  const HOURGLASS = TEXT + HOURGLASS_SRC;
  const SRC = { liquid: LIQUID, hourglass: HOURGLASS, orb: ORB };
  const TEXT_STYLES = { liquid: 1, hourglass: 1, orb: 1 };

  /* =====================================================================
     Volumi: la sabbia e il liquido scendono al livello giusto
     ===================================================================== */

  const ss = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

  // Clessidra: stesso profilo dello shader.
  const HG_H = 0.78, HG_N = 400;
  const hgProf = (y) => { const t = Math.min(1, Math.abs(y) / HG_H); return 0.032 + 0.355 * ss(0, 0.6, t) * (1 - 0.32 * ss(0.78, 1, t)); };
  const hgCum = new Float32Array(HG_N + 1);
  for (let i = 1; i <= HG_N; i++) { const r = hgProf((i - 0.5) / HG_N * HG_H) - 0.012; hgCum[i] = hgCum[i - 1] + r * r; }
  const HG_FULL = hgCum[Math.round(0.66 * HG_N)];
  function hgY(v) {
    let lo = 0, hi = HG_N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (hgCum[m] < v) lo = m; else hi = m; }
    const f = Math.min(1, Math.max(0, (v - hgCum[lo]) / Math.max(1e-9, hgCum[hi] - hgCum[lo])));
    return (lo + f) / HG_N * HG_H;
  }

  // Ampolla: altezza della calotta sferica con il volume giusto.
  const ORB_RI = 0.755;
  function orbLevel(frac) {
    const f = Math.max(0, Math.min(1, frac)) * 0.78;
    let lo = 0, hi = 2 * ORB_RI;
    for (let i = 0; i < 30; i++) {
      const a = (lo + hi) / 2;
      if (a * a * (3 * ORB_RI - a) / (4 * ORB_RI ** 3) < f) lo = a; else hi = a;
    }
    return -ORB_RI + (lo + hi) / 2 - 0.02 * (1 - Math.min(1, frac * 40));
  }

  /* =====================================================================
     Motore
     ===================================================================== */

  let canvas = null, gl = null;
  try {
    canvas = document.createElement('canvas');
    const opts = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false };
    gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
  } catch (e) { gl = null; }
  const supported = !!gl;
  if (!supported) F.DIAL_STYLES = F.DIAL_STYLES.filter((d) => !d.gl);

  let progs = {}, buf = null, lost = false, started = false;
  let tex = null, texVersion = -2, textOn = false, lastText = '';
  let cssW = 0, cssH = 0;
  let q = 0.75;                    // qualità (frazione dei pixel reali), si adatta da sola
  let time = 0, last = 0, lastDraw = 0, avg = 1 / 60, evalAt = 0, dirty = true, shownStyle = '';
  const colA = [0.55, 0.36, 0.96], colB = [0.93, 0.29, 0.6];
  const tgtA = colA.slice(), tgtB = colB.slice();
  let colorAt = -1e9;
  const st = { style: '', frac: 1, shown: 1, running: false, run: 0, slosh: 0, sloshT: 0, sloshDir: 1, lastFrac: null, rot: 0, spin: 0, touches: [], lastMove: 0 };
  const touchBuf = new Float32Array(16);

  /* ---------------- Onde al tocco ----------------
   * Il pelo del liquido (Liquido e Ampolla) è una fila di colonne che si spingono a vicenda
   * (equazione delle onde con un po' di attrito): un tocco lo fa affossare e partono due onde
   * che rimbalzano sulle pareti; un dito che scorre nel liquido lo spinge davanti a sé e,
   * se sale o scende vicino alla superficie, se la tira dietro. Il volume resta lo stesso.
   * Unità del quadrante: 1 = raggio, y verso l'alto.
   */
  const wave = {
    h: new Float32Array(WAVE_N), v: new Float32Array(WAVE_N), bytes: new Uint8Array(WAVE_N * 4),
    half: 0.86, on: false, changed: true, tex: null, moveAt: 0,
  };
  const WAVE_SIGMA = 0.085;           // larghezza dell'impronta del dito
  const WAVE_MAX = 0.36;

  // Semilarghezza del pelo del liquido: le onde rimbalzano sulle pareti del vetro.
  function waveHalf(style) {
    if (style === 'orb') { const l = orbLevel(st.shown); return Math.max(0.2, Math.sqrt(Math.max(0, ORB_RI * ORB_RI - l * l))); }
    const l = -0.859 + st.shown * 1.718;
    return Math.max(0.2, Math.sqrt(Math.max(0, 0.859 * 0.859 - l * l)));
  }
  const waveX = (i) => -wave.half + i * (2 * wave.half / (WAVE_N - 1));

  /** Altezza delle onde nel punto x (unità del quadrante). */
  function waveAt(x) {
    if (!wave.on) return 0;
    const s = Math.min(WAVE_N - 1, Math.max(0, (x / wave.half * 0.5 + 0.5) * (WAVE_N - 1)));
    const i = Math.floor(s), j = Math.min(WAVE_N - 1, i + 1);
    return wave.h[i] + (wave.h[j] - wave.h[i]) * (s - i);
  }

  // Sposta il pelo attorno a x; f(dx, g) dice di quanto, g = campana del dito.
  function waveKick(x, f) {
    wave.half = waveHalf(st.style);
    for (let i = 0; i < WAVE_N; i++) {
      const dx = waveX(i) - x;
      const g = Math.exp(-(dx * dx) / (2 * WAVE_SIGMA * WAVE_SIGMA));
      if (g < 1e-3) continue;
      wave.h[i] = Math.max(-WAVE_MAX, Math.min(WAVE_MAX, wave.h[i] + f(dx, g)));
    }
    wave.on = true;
  }

  function waveStep(dt) {
    const n = WAVE_N, h = wave.h, v = wave.v;
    wave.half += (waveHalf(st.style) - wave.half) * Math.min(1, dt * 4);
    const dx = 2 * wave.half / (n - 1);
    const c = 0.95 * Math.sqrt(wave.half / 0.86);       // un pelo stretto (ampolla quasi vuota) oscilla più in fretta
    const steps = Math.min(40, Math.ceil(dt / Math.min(1 / 240, 0.45 * dx / c)));
    const h2 = dt / steps;
    const k = c * c / (dx * dx);
    let energy = 0;
    for (let s = 0; s < steps; s++) {
      for (let i = 0; i < n; i++) {
        const l = h[i > 0 ? i - 1 : 0], r = h[i < n - 1 ? i + 1 : n - 1];   // pareti che riflettono
        v[i] += (k * (l + r - 2 * h[i]) - 0.8 * v[i]) * h2;
      }
      // un filo di viscosità arrotonda i fronti, come un'onda vera
      let prev = v[0];
      for (let i = 1; i < n - 1; i++) { const cur = v[i]; v[i] += 0.035 * (prev + v[i + 1] - 2 * cur); prev = cur; }
      let mean = 0;
      for (let i = 0; i < n; i++) { h[i] += v[i] * h2; mean += h[i]; }
      mean /= n;                                          // il volume non cambia
      for (let i = 0; i < n; i++) h[i] = Math.max(-WAVE_MAX, Math.min(WAVE_MAX, h[i] - mean));
    }
    for (let i = 0; i < n; i++) energy = Math.max(energy, Math.abs(h[i]), Math.abs(v[i]) * 0.1);
    if (energy < 4e-4) { h.fill(0); v.fill(0); wave.on = false; }
    wave.changed = true;
  }

  function waveUpload(u) {
    gl.activeTexture(gl.TEXTURE1);
    if (!wave.tex) {
      wave.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, wave.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      wave.changed = true;
    } else gl.bindTexture(gl.TEXTURE_2D, wave.tex);
    if (wave.changed) {
      const b = wave.bytes;
      for (let i = 0; i < WAVE_N; i++) {
        const q16 = Math.round(Math.max(0, Math.min(1, wave.h[i] / 0.6 + 0.5)) * 65535);
        b[i * 4] = q16 >> 8; b[i * 4 + 1] = q16 & 255; b[i * 4 + 2] = 0; b[i * 4 + 3] = 255;
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, WAVE_N, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, b);
      wave.changed = false;
    }
    gl.uniform1i(u.uWave, 1);
    gl.uniform2f(u.uWv, wave.half, wave.on ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0);
  }

  const probe = document.createElement('canvas').getContext('2d');
  function parseColor(str, out) {
    if (!str || !probe) return;
    probe.fillStyle = '#000';
    probe.fillStyle = str.trim();
    const v = probe.fillStyle;
    let rgb;
    if (v[0] === '#') rgb = [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16) / 255);
    else { const m = v.match(/[\d.]+/g); if (!m) return; rgb = m.slice(0, 3).map((x) => +x / 255); }
    for (let i = 0; i < 3; i++) out[i] = Math.pow(rgb[i], 2.2);   // da sRGB a lineare
  }

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn('Fokus gl:', gl.getShaderInfoLog(s)); return null; }
    return s;
  }

  function program(id) {
    if (id in progs) return progs[id];
    let p = null;
    const vs = compile(gl.VERTEX_SHADER, VERT), fs = compile(gl.FRAGMENT_SHADER, PRELUDE + SRC[id]);
    if (vs && fs) {
      p = gl.createProgram();
      gl.attachShader(p, vs);
      gl.attachShader(p, fs);
      gl.bindAttribLocation(p, 0, 'p');
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('Fokus gl:', gl.getProgramInfoLog(p)); p = null; }
    }
    if (p) {
      p.u = {};
      ['uRes', 'uTime', 'uFrac', 'uRun', 'uFinal', 'uA', 'uB', 'uX', 'uText', 'uWave', 'uWv'].forEach((n) => { p.u[n] = gl.getUniformLocation(p, n); });
      p.u.uT = gl.getUniformLocation(p, 'uT[0]');
    }
    progs[id] = p;
    return p;
  }

  function setup() {
    progs = {};
    tex = null;
    wave.tex = null;
    texVersion = -2;
    buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
  }

  function init(dial) {
    if (!supported || started) return;
    started = true;
    canvas.className = 'gl';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.display = 'none';
    dial.insertBefore(canvas, dial.firstChild);
    setup();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { lost = false; setup(); dirty = true; });
    const measure = () => { const r = canvas.getBoundingClientRect(); cssW = r.width; cssH = r.height; dirty = true; };
    if ('ResizeObserver' in window) new ResizeObserver(measure).observe(dial);
    window.addEventListener('resize', measure);
    reduce.addEventListener && reduce.addEventListener('change', () => { dirty = true; });
    requestAnimationFrame(loop);
  }

  function uniforms(style) {
    if (style === 'hourglass') {
      const f = st.shown;
      const top = hgY(f * HG_FULL);
      const bot = -hgY(hgCum[HG_N] - (1 - f) * HG_FULL);
      const flowing = st.running && f > 0.0005 && f < 0.9995 ? 1 : 0;
      return [top, bot, flowing, st.rot];
    }
    if (style === 'orb') return [orbLevel(st.shown), st.slosh * st.sloshDir, st.sloshT, tiltLevel()];
    if (style === 'liquid') return [-0.859 + st.shown * 1.718, st.slosh * st.sloshDir, st.sloshT, tiltLevel()];
    return [0, 0, 0, 0];
  }

  // Inclinazione del telefono (tilt.js): il pelo del liquido resta orizzontale davvero.
  const tiltLevel = () => (F.tilt && F.tilt.active ? F.tilt.level : 0);
  let lastTilt = 0;
  if (F.tilt) {
    F.tilt.onJolt((ax, ay, k) => {
      if (!supported || reduce.matches || !SRC[st.style]) return;
      if (st.style === 'hourglass') { st.spin = Math.max(-7, Math.min(7, st.spin - ax * k * 4)); dirty = true; return; }
      // uno scossone: il liquido resta indietro e sciaborda dalla parte opposta
      const side = ax >= 0 ? -1 : 1;
      wave.half = waveHalf(st.style);
      for (let i = 0; i < WAVE_N; i++) wave.v[i] += side * Math.min(1, k) * 0.9 * (waveX(i) / wave.half);
      wave.on = true;
      if (st.slosh < 0.05) { st.sloshT = 0; st.sloshDir = ax >= 0 ? -1 : 1; }
      st.kick = Math.min(1, (st.kick || 0) + k * (st.style === 'orb' ? 0.9 : 0.5));
      dirty = true;
    });
  }

  function draw() {
    const p = program(st.style);
    if (!p) {
      const failed = st.style;
      st.style = '';
      canvas.style.display = 'none';
      shownStyle = '';
      document.body.classList.remove('gl-on');
      setTextOn(false);
      if (typeof F.gl.onfail === 'function') F.gl.onfail(failed);
      return;
    }
    if (TEXT_STYLES[st.style] && q < 0.6) q = 0.6;
    const dpr = Math.min(2, window.devicePixelRatio || 1) * q;
    const w = Math.max(2, Math.round(cssW * dpr)), h = Math.max(2, Math.round(cssH * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.useProgram(p);
    const u = p.u;
    const withText = !!TEXT_STYLES[st.style] && bindText();
    setTextOn(withText);
    if (withText) gl.uniform1i(u.uText, 0);
    gl.uniform2f(u.uRes, w, h);
    gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uFrac, st.shown);
    gl.uniform1f(u.uRun, st.run);
    gl.uniform1f(u.uFinal, document.body.classList.contains('final-minute') ? 1 : 0);
    gl.uniform3fv(u.uA, colA);
    gl.uniform3fv(u.uB, colB);
    gl.uniform4fv(u.uX, uniforms(st.style));
    if (u.uWave) waveUpload(u);
    if (u.uT) {
      touchBuf.fill(0);
      st.touches.forEach((tc, i) => { touchBuf.set([tc.x, tc.y, tc.t, tc.w], i * 4); });
      gl.uniform4fv(u.uT, touchBuf);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Carica la forma delle cifre (glyphs.js) come texture, quando cambia. */
  function bindText() {
    const v = F.glyphs ? F.glyphs.update() : -1;
    if (v < 0) return false;
    gl.activeTexture(gl.TEXTURE0);
    if (!tex) {
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    } else gl.bindTexture(gl.TEXTURE_2D, tex);
    if (v !== texVersion) {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, F.glyphs.canvas);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      texVersion = v;
    }
    return true;
  }

  function setTextOn(on) {
    if (on === textOn) return;
    textOn = on;
    document.body.classList.toggle('gl-text', on);
  }

  function loop(t) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, last ? (t - last) / 1000 : 0.016);
    last = t;
    const want = SRC[st.style] ? st.style : '';
    if (want !== shownStyle) {
      canvas.style.display = want ? '' : 'none';
      shownStyle = want;
      document.body.classList.toggle('gl-on', !!want);
      if (!want) setTextOn(false);
      dirty = true;
      if (want && !cssW) { const r = canvas.getBoundingClientRect(); cssW = r.width; cssH = r.height; }
    }
    if (!want || lost || document.hidden) return;

    // con «riduci movimento» la scena resta ferma, tranne per qualche secondo dopo un tocco
    const still = reduce.matches && performance.now() - (st.pokeAt || -1e9) > 6000;
    const dragging = document.body.classList.contains('dragging-dial');
    if (!still) time += dt;
    st.run += ((st.running ? 1 : 0) - st.run) * Math.min(1, dt * 3);
    const before = st.shown;
    st.shown = dragging || still ? st.frac : st.shown + (st.frac - st.shown) * Math.min(1, dt * 5);
    if (Math.abs(st.shown - st.frac) < 1e-5) st.shown = st.frac;
    if (st.shown !== before) dirty = true;
    st.slosh *= Math.exp(-dt * 1.1);
    st.sloshT += dt;
    if ((want === 'liquid' || want === 'orb') && Math.abs(tiltLevel() - lastTilt) > 4e-4) { lastTilt = tiltLevel(); dirty = true; }
    if ((want === 'liquid' || want === 'orb') && wave.on) {
      if (still) { wave.h.fill(0); wave.v.fill(0); wave.on = false; wave.changed = true; } else waveStep(dt);
      dirty = true;
    }
    if (st.kick > 0) {                                // la spinta del dito arriva in un attimo, non di colpo
      const k = Math.min(st.kick, dt * 4);
      st.slosh = Math.min(1, st.slosh + k);
      st.kick -= k;
      dirty = true;
    }
    if (!still) {
      st.rot += dt * (0.1 + st.spin);                 // la clessidra gira piano; spinta col dito, di più
      st.spin *= Math.exp(-dt * 0.8);
      if (Math.abs(st.spin) > 0.005) dirty = true;
      if (st.touches.length) {
        st.touches.forEach((tc) => { tc.t += dt; });
        st.touches = st.touches.filter((tc) => tc.t < 3.5);
        dirty = true;
      }
    }

    if (t - colorAt > 250) {
      const cs = getComputedStyle(document.body);
      parseColor(cs.getPropertyValue('--a'), tgtA);
      parseColor(cs.getPropertyValue('--b'), tgtB);
      colorAt = t;
    }
    const kc = Math.min(1, dt * 4);
    for (let i = 0; i < 3; i++) {
      const da = tgtA[i] - colA[i], db = tgtB[i] - colB[i];
      if (Math.abs(da) > 1e-4 || Math.abs(db) > 1e-4) dirty = true;
      colA[i] += da * kc; colB[i] += db * kc;
    }

    // Da fermo basta mezzo ritmo; con "riduci movimento" si ridisegna solo quando cambia qualcosa.
    if (TEXT_STYLES[want]) {
      const el = document.getElementById('time');
      if (el && el.textContent !== lastText) { lastText = el.textContent; dirty = true; }
    }
    const gap = still ? 1e9 : (st.running || dragging) ? 0 : 1000 / 30 - 2;
    if (t - lastDraw < gap && !dirty) return;

    // Qualità adattiva: se i fotogrammi rallentano, meno pixel; se c'è margine, di più.
    if (gap === 0) {
      avg = avg * 0.92 + dt * 0.08;
      if (t - evalAt > 1200) {
        evalAt = t;
        const floor = TEXT_STYLES[st.style] ? 0.6 : 0.34;   // con le cifre nella scena serve nitidezza
        if (avg > 1 / 42 && q > floor) q = Math.max(floor, q * 0.82);
        else if (avg < 1 / 56 && q < 1) q = Math.min(1, q * 1.08);
      }
    }
    draw();
    lastDraw = t;
    dirty = false;
  }

  function update(style, frac, elapsed) {
    if (style !== st.style) { st.shown = frac; st.lastFrac = null; dirty = true; wave.h.fill(0); wave.v.fill(0); wave.on = false; wave.changed = true; }
    st.style = style;
    if ((style === 'orb' || style === 'liquid') && st.lastFrac !== null && Math.abs(frac - st.lastFrac) > 0.02) { st.slosh = Math.min(1, st.slosh + 0.8); st.sloshT = 0; }
    st.lastFrac = frac;
    if (frac !== st.frac) dirty = true;
    st.frac = frac;
    st.running = document.body.classList.contains('running');
  }

  // Il dito nel liquido muove il pelo (vedi «Onde al tocco»). vx, vy in raggi al secondo, y verso l'alto.
  function pokeWave(style, x, y, kind, vx, vy, now) {
    const sx = style === 'orb' ? x * 1.05 : x;
    const lvl = style === 'orb' ? orbLevel(st.shown) : -0.859 + st.shown * 1.718;
    const rim = style === 'orb' ? 0.8 : 0.859;
    if (Math.hypot(x, y) > rim + 0.03) return;
    const top = lvl + waveAt(sx);
    const below = top - y;                              // > 0: il dito è nel liquido
    const gain = style === 'orb' ? 0.55 : 1;
    if (kind === 'tap') {
      // il dito affonda: il pelo si abbassa sopra il punto e partono due onde
      const k = below >= 0 ? Math.max(0.6, Math.exp(-below * 1.5)) : Math.exp(-(-below) * 8);
      if (k < 0.05) return;
      waveKick(sx, (dx, g) => -0.6 * gain * k * g);
      wave.moveAt = now;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.008, (now - (wave.moveAt || 0)) / 1000));
    wave.moveAt = now;
    const k = below >= 0 ? Math.max(0.45, Math.exp(-below * 1.5)) : Math.exp(-(-below) * 8);
    if (k < 0.05) return;
    const near = below >= 0 ? Math.exp(-below * 4) : k;  // vicino alla superficie la si tira su e giù
    const cx = Math.max(-3, Math.min(3, vx)), cy = Math.max(-3, Math.min(3, vy));
    // davanti al dito il liquido si accumula, dietro si svuota; in su/giù lo trascina con sé
    waveKick(sx, (dx, g) => gain * dt * g * (5 * k * cx * dx / WAVE_SIGMA + 4.5 * near * cy));
  }

  /**
   * Il dito sulla scena (x, y nel viewBox 340×340 del quadrante).
   * Liquido e Ampolla: il liquido si increspa dove lo tocchi e ondeggia; un dito che scorre lo agita.
   * Clessidra: un tocco la fa girare su se stessa, dal lato in cui la spingi.
   */
  function poke(style, x, y, kind, vx = 0, vy = 0) {
    // Un tocco è un gesto voluto: la scena risponde anche con «riduci movimento».
    if (!supported || style !== st.style || !SRC[style]) return;
    st.pokeAt = performance.now();
    const ux = (x - 170) / 170, uy = (170 - y) / 170;
    if (style === 'hourglass') {
      if (kind === 'tap') st.spin += ux >= 0 ? -2.4 : 2.4;
      else st.spin = Math.max(-7, Math.min(7, st.spin - vx / 170 * 0.06));
      dirty = true;
      return;
    }
    const now = performance.now();
    pokeWave(style, ux, uy, kind, vx / 170, -vy / 170, now);
    if (kind === 'move') {
      if (now - st.lastMove < 90) return;
      st.lastMove = now;
    }
    const speed = Math.hypot(vx, vy) / 170;
    const w = kind === 'tap' ? 1 : Math.min(0.75, 0.2 + speed * 0.2);
    st.touches.push({ x: ux, y: uy, t: 0, w });
    if (st.touches.length > 4) st.touches.shift();
    const push = kind === 'tap' ? (style === 'orb' ? 0.7 : 0.25) : Math.min(style === 'orb' ? 0.2 : 0.12, speed * 0.03);
    if (push > 0.01) {
      // dalla quiete l'ondeggiamento parte con la spinta del dito; se già ondeggia, la spinta si somma
      if (st.slosh < 0.05) { st.sloshT = 0; st.sloshDir = (kind === 'tap' ? ux : vx) >= 0 ? 1 : -1; }
      st.kick = Math.min(1, (st.kick || 0) + push);
    }
    dirty = true;
  }

  F.gl = {
    supported, init, update, poke, has: (id) => supported && id in SRC, onfail: null,
    /** Spostamento delle onde nel punto x del viewBox (px, verso l'alto), per le particelle di fx.js. */
    waveAt: (style, x) => (style === st.style && shownStyle === style ? waveAt((x - 170) / 170) * 170 : 0),
  };
})(window.Fokus);
