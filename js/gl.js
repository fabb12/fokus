/**
 * Fokus — quadranti 3D realistici, disegnati in WebGL con shader (nessuna libreria).
 * Ogni stile è una piccola scena calcolata pixel per pixel sulla GPU:
 *
 *   Pianeta    un pianeta con continenti, nuvole e atmosfera; l'anello che lo
 *              circonda si accende per il tempo che resta.
 *   Orizzonte  il mare al tramonto: il sole scende verso l'orizzonte e tocca
 *              l'acqua allo scadere, con riflessi, nuvole e le prime stelle.
 *   Buco nero  un disco di accrescimento piegato dalla gravità; la parte accesa
 *              del disco è il tempo che resta.
 *   Clessidra  vetro, legno e sabbia che scende davvero, al volume giusto.
 *   Ampolla    una sfera di vetro piena di liquido colorato, con rifrazione,
 *              caustiche e bollicine.
 *
 * La risoluzione si adatta da sola alla potenza del dispositivo; i colori seguono
 * il tema; con "riduci movimento" le scene restano ferme. Se WebGL non c'è,
 * questi stili semplicemente non compaiono.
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
#define PI 3.14159265
#define TAU 6.28318531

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

  /* ---------------- Pianeta ---------------- */
  const PLANET = `
const float R = 0.43;
const float RIN = 0.60, ROUT = 1.0;

float ringDensity(float r) {
  float x = (r - RIN) / (ROUT - RIN);
  float d = 0.5 + 0.5 * noise2(vec2(r * 55.0, 0.5));
  d *= 0.65 + 0.35 * noise2(vec2(r * 170.0, 2.5));
  d *= smoothstep(0.0, 0.05, x) * smoothstep(1.0, 0.92, x);
  d *= 1.0 - 0.9 * smoothstep(0.014, 0.0, abs(x - 0.64));   // divisione di Cassini
  d *= 1.0 - 0.5 * smoothstep(0.006, 0.0, abs(x - 0.87));
  return d;
}
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }

void main() {
  vec2 uv = dialUV();
  vec3 ro = vec3(0.0, 0.0, 8.0);
  vec3 rd = normalize(vec3(uv, -8.0));
  vec3 L = normalize(vec3(-0.8, 0.5, 0.45));
  vec3 N = normalize(vec3(0.16, 1.0, 0.6));                    // asse del pianeta = normale dell'anello
  vec3 fwd = normalize(vec3(0.0, 0.0, -1.0) - N * dot(vec3(0.0, 0.0, -1.0), N));  // "le 12" sull'anello
  vec3 rgt = cross(fwd, N);
  vec3 atm = mix(vec3(0.3, 0.55, 1.0), uA, 0.4);

  vec3 C = vec3(0.0); float A = 0.0;
  float rr = length(uv);
  float space = smoothstep(1.18, 0.7, rr);

  // Nebulosa e stelle sullo sfondo
  float neb = fbm2(uv * 1.5 + vec2(uTime * 0.004, 3.0));
  over(C, A, theme(neb * 1.4 - 0.2) * 0.5, pow(neb, 3.2) * 0.9 * space);
  float st = starfield(uv, 34.0, 0.14) + 0.7 * starfield(uv + 7.0, 75.0, 0.12);
  over(C, A, vec3(1.0, 0.97, 0.92) * 1.3, clamp(st, 0.0, 1.0) * space);

  // Pianeta
  float b = dot(ro, rd), c = dot(ro, ro) - R * R, h = b * b - c;
  float tP = 1e9;
  vec3 cpt = ro - rd * b;
  float dmin = length(cpt);
  if (h > 0.0) tP = -b - sqrt(h);
  else {
    float g = exp(-(dmin - R) * 20.0);                         // alone dell'atmosfera
    float side = clamp(dot(normalize(cpt), L) * 0.7 + 0.45, 0.0, 1.0);
    over(C, A, atm * 1.6, g * side * 0.8);
  }
  if (tP < 1e8) {
    vec3 p = ro + rd * tP, n = normalize(p), V = -rd;
    vec3 lp = rotY(uTime * 0.045) * vec3(dot(n, rgt), dot(n, N), dot(n, fwd));
    float hgt = fbm3(lp * 2.1 + vec3(4.0, 1.0, 7.0));
    float land = smoothstep(0.515, 0.535, hgt);
    float lat = abs(lp.y);
    float ice = smoothstep(0.80, 0.86, lat + (noise3(lp * 6.0) - 0.5) * 0.14);
    vec3 deep = mix(vec3(0.004, 0.025, 0.09), uA * 0.07, 0.35);
    vec3 ocean = mix(deep, vec3(0.02, 0.15, 0.22), smoothstep(0.44, 0.515, hgt));
    float dry = noise3(lp * 3.3 + 11.0);
    vec3 landC = mix(vec3(0.06, 0.15, 0.045), vec3(0.42, 0.30, 0.16), smoothstep(0.45, 0.7, dry + (1.0 - lat) * 0.25 - 0.1));
    landC = mix(landC, vec3(0.3, 0.27, 0.24), smoothstep(0.6, 0.7, hgt));
    vec3 alb = mix(ocean, landC, land);
    alb = mix(alb, vec3(0.85, 0.9, 0.95), ice);

    vec3 cp2 = rotY(uTime * 0.012) * lp;
    float cloud = smoothstep(0.5, 0.74, fbm3(cp2 * 3.2 + vec3(0.0, uTime * 0.01, 0.0))) * 0.95;

    float ndl = dot(n, L), diff = max(ndl, 0.0);
    float rs = 1.0;                                              // ombra dell'anello sul pianeta
    float den = dot(L, N);
    float t2 = -dot(p, N) / den;
    if (t2 > 0.0) { float qr = length(p + L * t2); if (qr > RIN && qr < ROUT) rs = 1.0 - 0.75 * ringDensity(qr); }
    vec3 sun = vec3(1.0, 0.96, 0.9) * 2.1;
    vec3 col = alb * sun * diff * rs;
    vec3 Hh = normalize(L + V);
    col += sun * pow(max(dot(n, Hh), 0.0), 70.0) * 0.7 * (1.0 - land) * (1.0 - cloud) * rs * diff;
    col = mix(col, sun * (diff * 0.95 + 0.015) * rs, cloud);
    col += vec3(1.0, 0.35, 0.1) * smoothstep(0.25, 0.0, abs(ndl - 0.02)) * 0.12;   // crepuscolo
    float night = smoothstep(0.05, -0.2, ndl);
    float city = smoothstep(0.74, 0.92, noise3(lp * 40.0)) * land * (1.0 - ice) * (1.0 - cloud);
    col += vec3(1.0, 0.6, 0.25) * city * night;
    float fr = pow(1.0 - max(dot(n, V), 0.0), 2.6);
    col += atm * fr * smoothstep(-0.3, 0.5, ndl) * 1.2;
    over(C, A, col, 1.0);
  }

  // Anello: la parte accesa è il tempo che resta
  float dn = dot(rd, N);
  float tR = -dot(ro, N) / dn;
  vec3 q = ro + rd * tR;
  float qr = length(q);
  if (tR > 0.0 && tR < tP && qr > RIN && qr < ROUT) {
    float dens = ringDensity(qr);
    float ang = fract(atan(dot(q, rgt), dot(q, fwd)) / TAU + 1.0);
    float lit = smoothstep(uFrac + 0.002, uFrac - 0.002, ang) * step(0.0005, uFrac);
    float sh = 1.0;
    float bb = dot(q, L), cc = dot(q, q) - R * R;
    if (bb < 0.0 && bb * bb - cc > 0.0) sh = 0.1;             // ombra del pianeta
    float lam = 0.35 + 0.65 * abs(dot(N, L));
    vec3 dust = vec3(0.78, 0.7, 0.6);
    vec3 tc = theme(ang / max(uFrac, 0.001));
    vec3 litC = mix(dust, tc * 1.5, 0.6) * lam * sh * 1.7 + tc * 0.5;
    vec3 offC = dust * 0.45 * lam * sh;
    float ra = dens * mix(0.2, 0.92, lit);
    ra *= 0.8 + 0.2 * noise2(vec2(qr * 300.0, (ang + uTime * 0.004) * 500.0));
    over(C, A, mix(offC, litC, lit), ra);
  }

  // La "testa" del tempo: una scintilla sull'anello
  if (uFrac > 0.0005) {
    float th = uFrac * TAU;
    vec3 hp = (fwd * cos(th) + rgt * sin(th)) * mix(RIN, ROUT, 0.5);
    vec2 hs = hp.xy * 8.0 / (8.0 - hp.z);
    float d = length(uv - hs);
    if (!(hp.z < 0.0 && length(hs) < R)) {
      float pulse = 0.85 + 0.15 * sin(uTime * 4.0) * uRun;
      over(C, A, mix(uB, vec3(1.0), 0.4) * 1.6, clamp(exp(-d * d * 60.0) * 0.35, 0.0, 1.0) * pulse);
      over(C, A, vec3(4.0), clamp(exp(-d * d * 1400.0), 0.0, 1.0));
    }
  }
  outp(C, A);
}
`;

  /* ---------------- Orizzonte (mare al tramonto) ---------------- */
  const SUNSET = `
const float HZ = -0.16;

vec3 sunDir() {
  float k = uFrac;
  vec2 s = vec2(mix(0.17, -0.22, k), mix(-0.03, 0.5, pow(k, 0.85)));
  return normalize(vec3(s, 1.7));
}
vec3 sky(vec3 rd, vec3 sd) {
  float e = sd.y;
  float up = clamp(rd.y, 0.0, 1.0);
  float day = smoothstep(-0.04, 0.3, e);
  float gold = smoothstep(0.62, 0.0, e) * smoothstep(-0.1, 0.0, e);
  vec3 zen = mix(vec3(0.008, 0.012, 0.045), vec3(0.012, 0.06, 0.3), day);
  vec3 hor = mix(vec3(0.5, 0.55, 0.62), vec3(0.95, 0.32, 0.09), gold);
  hor = mix(vec3(0.16, 0.06, 0.15), hor, smoothstep(-0.09, 0.0, e));
  vec3 c = mix(hor, zen, pow(up, 0.62));
  float sdt = max(dot(rd, sd), 0.0);
  c += vec3(1.0, 0.42, 0.14) * pow(sdt, 30.0) * (0.15 + 0.8 * gold) * smoothstep(-0.12, 0.0, e);
  c += vec3(1.0, 0.75, 0.45) * pow(sdt, 400.0) * 1.2 * smoothstep(-0.06, 0.0, e);
  c = mix(c, c * 0.6 + uA * 0.15 * (0.25 + day), 0.22 * up);   // un tocco del tema nel cielo alto
  return c;
}
float waves(vec2 p, out vec2 g) {
  g = vec2(0.0);
  float h = 0.0, t = uTime;
  vec2 d; float f, a, ph;
  d = normalize(vec2(0.3, 1.0)); f = 1.1; a = 0.06; ph = dot(p, d) * f + t * 0.9;  h += a * sin(ph); g += d * a * f * cos(ph);
  d = normalize(vec2(-0.6, 1.0)); f = 1.9; a = 0.035; ph = dot(p, d) * f + t * 1.3; h += a * sin(ph); g += d * a * f * cos(ph);
  d = normalize(vec2(1.0, 0.4)); f = 3.3; a = 0.018; ph = dot(p, d) * f + t * 1.8;  h += a * sin(ph); g += d * a * f * cos(ph);
  d = normalize(vec2(-1.0, 0.7)); f = 5.7; a = 0.01; ph = dot(p, d) * f + t * 2.4;  h += a * sin(ph); g += d * a * f * cos(ph);
  d = normalize(vec2(0.2, -1.0)); f = 9.1; a = 0.005; ph = dot(p, d) * f + t * 3.1; h += a * sin(ph); g += d * a * f * cos(ph);
  return h;
}

void main() {
  vec2 uv = dialUV();
  float rr = length(uv), pxs = px();
  vec3 sd = sunDir();
  float e = sd.y;
  vec3 rd = normalize(vec3(uv.x, uv.y - HZ, 1.7));
  vec3 sunC = mix(vec3(1.0, 0.28, 0.05), vec3(1.0, 0.88, 0.7), smoothstep(0.0, 0.28, e));
  vec3 col;

  if (rd.y >= 0.0) {
    col = sky(rd, sd);
    // il sole, con il bordo più scuro
    float dd = length(rd - sd);
    float disc = smoothstep(0.036, 0.031, dd);
    col += sunC * 28.0 * disc * (0.55 + 0.45 * sqrt(max(0.0, 1.0 - dd * dd / 0.0013)));
    // le prime stelle, quando il sole se ne va
    float night = smoothstep(0.08, -0.04, e);
    col += vec3(0.9, 0.93, 1.0) * starfield(uv, 42.0, 0.15) * night * smoothstep(0.05, 0.35, rd.y) * 1.2;
    // strati di nuvole illuminate da sotto
    vec2 cp = vec2(rd.x / rd.y, 1.0 / rd.y);
    float n = fbm2(cp * vec2(0.9, 0.32) + vec2(uTime * 0.015, 0.0));
    float cover = smoothstep(0.56, 0.82, n) * smoothstep(0.0, 0.06, rd.y) * smoothstep(0.8, 0.2, rd.y);
    float day = smoothstep(-0.04, 0.3, e), gold = smoothstep(0.62, 0.0, e) * smoothstep(-0.12, 0.0, e);
    float sdt = max(dot(rd, sd), 0.0);
    vec3 cc = mix(vec3(0.05, 0.035, 0.07), vec3(0.3, 0.28, 0.34), day);
    cc += vec3(1.0, 0.42, 0.22) * (0.2 + 2.2 * pow(sdt, 20.0)) * gold;
    cc += vec3(0.9, 0.9, 0.95) * 0.5 * day * (1.0 - gold);
    col = mix(col, cc, cover * 0.92);
  } else {
    // il mare: onde, riflesso del cielo e scia di luce del sole
    float t = 1.0 / -rd.y;
    vec2 p = rd.xz * t;
    vec2 g;
    waves(p, g);
    float fade = 1.0 / (1.0 + t * 0.07);
    vec2 rip = vec2(noise2(p * 4.0 + uTime * 0.6), noise2(p * 4.0 + 17.0 - uTime * 0.5)) - 0.5;
    g = g * fade + rip * 0.06 * fade;
    vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
    vec3 R = reflect(rd, n); R.y = abs(R.y);
    float fres = 0.02 + 0.98 * pow(1.0 - max(dot(-rd, n), 0.0), 5.0);
    vec3 refl = sky(R, sd);
    float sunUp = smoothstep(-0.035, 0.0, e);
    float rs = max(dot(R, sd), 0.0);
    float glit = (pow(rs, 1200.0) * 60.0 + pow(rs, 200.0) * 1.5) * sunUp;
    vec3 water = mix(vec3(0.003, 0.016, 0.035), uA * 0.03, 0.25) + sunC * 0.02 * smoothstep(-0.05, 0.3, e);
    col = mix(water, refl, fres) + sunC * glit;
    col = mix(col, sky(normalize(vec3(rd.x, 0.001, rd.z)), sd), 1.0 - exp(-t * 0.02));
  }

  col *= 1.0 - 0.4 * smoothstep(0.55, 0.92, rr);                  // vignettatura dell'oblò
  vec3 C = vec3(0.0); float A = 0.0;
  over(C, A, col, smoothstep(0.905 + pxs, 0.905 - pxs, rr));
  // riflesso sul vetro dell'oblò
  float gl = smoothstep(0.08, 0.0, abs(length(uv - vec2(0.3, -0.3)) - 0.95)) * smoothstep(0.2, 0.7, uv.y - uv.x * 0.3) * step(rr, 0.9);
  over(C, A, vec3(1.0), gl * 0.06);

  // cornice: la parte accesa è il tempo che resta
  float ang = fract(atan(uv.x, uv.y) / TAU + 1.0);
  float on = step(ang, uFrac) * step(0.0005, uFrac);
  float ring = smoothstep(0.013 + pxs, 0.013 - pxs, abs(rr - 0.948));
  over(C, A, mix(vec3(0.22), theme(ang / max(uFrac, 0.001)) * 1.7, on), ring * mix(0.3, 1.0, on));
  if (uFrac > 0.0005) {
    vec2 hp = vec2(sin(uFrac * TAU), cos(uFrac * TAU)) * 0.948;
    float hd = length(uv - hp);
    over(C, A, mix(uB, vec3(1.0), 0.3) * 1.5, clamp(exp(-hd * hd * 320.0) * 0.6, 0.0, 1.0));
    over(C, A, vec3(3.0), smoothstep(0.024 + pxs, 0.024 - pxs, hd));
  }
  outp(C, A);
}
`;

  /* ---------------- Buco nero ---------------- */
  const BLACKHOLE = `
const float RIN = 2.6, ROUT = 7.2;

vec4 disk(vec3 hp, vec3 dir) {
  float hr = length(hp.xz);
  float phi = atan(hp.x, -hp.z);
  float a01 = fract(phi / TAU + 1.0);
  float omega = 4.5 * pow(hr, -1.5);                            // rotazione kepleriana: dentro gira più veloce
  float rot = phi - uTime * omega;
  vec2 pol = vec2(cos(rot), sin(rot)) * hr;
  float n = fbm2(pol * 0.85 + 5.0);
  float bands = noise2(vec2(hr * 4.0, 1.5));
  float dens = clamp(0.25 + 1.1 * (n - 0.35) + 0.35 * bands, 0.0, 1.2);
  float I = pow(RIN / hr, 2.0) * smoothstep(RIN, RIN + 0.35, hr) * smoothstep(ROUT, ROUT - 3.0, hr);
  vec3 vdir = normalize(vec3(-hp.z, 0.0, hp.x));
  float beta = sqrt(0.5 / hr);
  float dop = sqrt(1.0 - beta * beta) / (1.0 - beta * dot(vdir, -dir));
  dop = clamp(dop * dop * dop, 0.15, 5.0);                        // effetto Doppler: un lato più brillante
  float temp = I * dop * (0.55 + 0.8 * dens);
  vec3 hot = vec3(1.0, 0.94, 0.86);
  vec3 warm = mix(vec3(1.0, 0.36, 0.07), uA * 1.3, 0.35);
  vec3 c = mix(warm, hot, smoothstep(0.5, 2.6, temp)) * temp * 1.7;
  float lit = smoothstep(uFrac + 0.003, uFrac - 0.003, a01) * step(0.0005, uFrac);
  vec3 tc = theme(a01 / max(uFrac, 0.001));
  c = mix(c * vec3(0.7, 0.3, 0.25) * 0.1, c * mix(vec3(1.0), tc * 1.6, 0.45), lit);
  float dA = abs(a01 - uFrac); dA = min(dA, 1.0 - dA);
  c += mix(uB, vec3(1.0), 0.5) * exp(-pow(dA * TAU * hr, 2.0) * 5.0) * smoothstep(ROUT, RIN, hr) * 4.0 * step(0.0005, uFrac);
  float a = clamp((0.2 + dens) * smoothstep(RIN, RIN + 0.3, hr) * smoothstep(ROUT, ROUT - 1.8, hr), 0.0, 1.0) * 0.95;
  return vec4(c, a);
}

void main() {
  vec2 uv = dialUV();
  float incl = 0.2;
  vec3 ro = vec3(0.0, sin(incl), cos(incl)) * 30.0;
  vec3 fw = normalize(-ro);
  vec3 rt = normalize(cross(fw, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(rt, fw);
  vec3 rd = normalize(fw + (uv.x * rt + uv.y * up) * 0.24);

  vec3 pos = ro, vel = rd;
  vec3 hv = cross(pos, vel);
  float h2 = dot(hv, hv);
  vec3 C = vec3(0.0); float A = 0.0;
  float minR = 100.0;
  bool hole = false;
  for (int i = 0; i < 220; i++) {
    float r = length(pos);
    minR = min(minR, r);
    float dt = clamp(0.11 * (r - 0.9), 0.025, 1.6);
    vel += -1.5 * h2 * pos / (r * r * r * r * r) * dt;            // la luce curva attorno al buco nero
    vec3 np = pos + vel * dt;
    if (pos.y * np.y <= 0.0) {
      vec3 hp = mix(pos, np, pos.y / (pos.y - np.y));
      float hr = length(hp.xz);
      if (hr > RIN * 0.9 && hr < ROUT) {
        vec4 d = disk(hp, normalize(vel));
        under(C, A, d.rgb, d.a);
      }
    }
    pos = np;
    if (dot(pos, pos) < 1.0) { hole = true; break; }
    if (A > 0.985) break;
    if (r > 34.0 && dot(pos, vel) > 0.0) break;
  }

  float rr = length(uv);
  float space = smoothstep(1.18, 0.78, rr);
  if (hole) {
    under(C, A, vec3(0.0), 1.0);
  } else {
    vec3 dir = normalize(vel);
    vec2 sp = vec2(atan(dir.x, -dir.z), asin(clamp(dir.y, -1.0, 1.0)));
    float st = starfield(sp, 70.0, 0.16) + 0.6 * starfield(sp + 3.0, 150.0, 0.14);
    float ring = exp(-max(minR - 1.5, 0.0) * 7.0);                 // anello di fotoni
    under(C, A, mix(uB, vec3(1.0, 0.85, 0.7), 0.5) * 2.0, clamp(ring * 0.7, 0.0, 1.0));
    under(C, A, vec3(1.0, 0.97, 0.92) * 1.3, clamp(st, 0.0, 1.0) * space);
    float neb = fbm2(sp * 2.0 + 9.0);
    under(C, A, theme(neb) * 0.18 + vec3(0.004, 0.004, 0.012), (0.55 + pow(neb, 3.0) * 0.6) * space);
  }
  outp(C, A);
}
`;

  /* ---------------- Clessidra ---------------- */
  // uX: x = livello della sabbia sopra, y = livello sotto, z = flusso acceso, w = rotazione
  const HOURGLASS = `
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
  vec2 s = uv - vec2(0.0, 0.17);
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
  outp(C, A);
}
`;

  /* ---------------- Ampolla ---------------- */
  // uX: x = livello del liquido, y = ondeggiamento, z = tempo dall'ondeggiamento
  const ORB = `
const float RO = 0.8, RI = 0.755;

float surfH(vec2 xz) {
  float t = uTime;
  float h = 0.007 * sin(xz.x * 9.0 + t * 1.7) + 0.005 * sin(xz.y * 11.0 - t * 1.3) + 0.003 * sin((xz.x + xz.y) * 19.0 + t * 2.6);
  h += uX.y * 0.14 * xz.x * cos(uX.z * 5.0) + uX.y * 0.05 * sin(xz.y * 4.0 + uX.z * 7.0);
  return uX.x + h;
}

void main() {
  vec2 uv = dialUV();
  vec3 ro = vec3(0.0, 1.55, 5.8);
  vec3 fw = normalize(-ro);
  vec3 rt = normalize(cross(fw, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(rt, fw);
  float k = 0.172;
  vec3 rd = normalize(fw + (uv.x * rt + uv.y * up) * k);
  vec3 lc = theme(0.5 + 0.3 * sin(uTime * 0.15));                 // colore del liquido
  vec3 C = vec3(0.0); float A = 0.0;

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

      // il raggio dentro l'ampolla: quanta strada fa nel liquido, e dove ne tocca la superficie
      float ds = t2 / 28.0;
      float prev = p1.y - surfH(p1.xz);
      float liq = 0.0, hitS = -1.0, depthAt = 0.0;
      for (int i = 1; i <= 28; i++) {
        vec3 q = p1 + rd2 * (float(i) * ds);
        float v = q.y - surfH(q.xz);
        if (prev < 0.0 && v < 0.0) liq += ds;
        else if (prev * v < 0.0) {
          float kk = prev / (prev - v);
          if (hitS < 0.0) hitS = (float(i) - 1.0 + kk) * ds;
          liq += prev < 0.0 ? kk * ds : (1.0 - kk) * ds;
        }
        prev = v;
      }
      float endIn = p2.y - surfH(p2.xz) < 0.0 ? 1.0 : 0.0;

      // superficie del liquido vista da sopra
      if (hitS > 0.0 && p1.y - surfH(p1.xz) > 0.0) {
        vec3 ps = p1 + rd2 * hitS;
        vec2 e = vec2(0.004, 0.0);
        vec3 ns = normalize(vec3(surfH(ps.xz - e.xy) - surfH(ps.xz + e.xy), 2.0 * e.x, surfH(ps.xz - e.yx) - surfH(ps.xz + e.yx)));
        float fs = 0.02 + 0.98 * pow(1.0 - max(dot(-rd2, ns), 0.0), 5.0);
        float men = smoothstep(0.025, 0.0, sqrt(max(RI * RI - ps.y * ps.y, 0.0)) - length(ps.xz));
        under(C, A, studio(reflect(rd2, ns)) + lc * 0.6 + vec3(1.0) * men * 1.5, clamp(fs + 0.12 + men * 0.6, 0.0, 1.0));
      }

      // bollicine che salgono
      if (liq > 0.0) {
        for (int i = 0; i < 12; i++) {
          float fi = float(i);
          float hx = hash12(vec2(fi, 1.3)), hz = hash12(vec2(fi, 7.1)), hs = hash12(vec2(fi, 3.7));
          float bot = -RI * 0.85;
          float y = bot + fract(uTime * (0.05 + hs * 0.07) + hx) * max(uX.x - bot, 0.0);
          vec3 bp = vec3((hx - 0.5) * 0.9, y, (hz - 0.5) * 0.8);
          bp.x += sin(uTime * 2.0 + fi) * 0.015;
          if (dot(bp, bp) > RI * RI * 0.8) continue;
          vec3 v = bp - ro;
          float zz = dot(v, fw);
          vec2 bs = vec2(dot(v, rt), dot(v, up)) / (zz * k);
          float br = (0.012 + hs * 0.022) / (zz * k);
          float d = length(uv - bs);
          float rim = smoothstep(br, br * 0.7, d) - smoothstep(br * 0.7, br * 0.4, d) * 0.6;
          float hl = smoothstep(br * 0.35, 0.0, length(uv - bs - vec2(-0.3, 0.3) * br));
          under(C, A, vec3(1.0) * 1.5, clamp(rim * 0.45 + hl * 0.8, 0.0, 1.0));
        }
      }

      // il liquido: colore più profondo dove è più spesso, caustiche sul fondo
      if (liq > 0.0) {
        float a = 1.0 - exp(-liq * 2.6);
        vec3 deep = lc * lc * 0.3;
        vec3 col = mix(lc * 1.6, deep, 1.0 - exp(-liq * 1.6));
        vec2 cq = p2.xz * 5.0 + vec2(uTime * 0.25, -uTime * 0.2);
        cq += vec2(sin(cq.y * 1.3 + uTime), cos(cq.x * 1.1 - uTime * 0.8)) * 0.6;
        float ca = pow(1.0 - abs(noise2(cq) * 2.0 - 1.0), 6.0) + 0.6 * pow(1.0 - abs(noise2(cq * 1.7 + 3.0) * 2.0 - 1.0), 8.0);
        col += (lc * 1.4 + 0.3) * ca * endIn * 0.45 * smoothstep(uX.x, -RI * 0.6, p2.y);
        col *= 0.75 + 0.5 * smoothstep(-RI, uX.x, mix(p1.y, p2.y, 0.5));
        under(C, A, col, a);
      }
      // vetro sul retro
      vec3 nb = -normalize(p2);
      float fb = 0.04 + 0.96 * pow(1.0 - max(dot(-rd2, nb), 0.0), 5.0);
      under(C, A, studio(reflect(rd2, nb)) * 0.7, clamp(fb * 0.6 + 0.04, 0.0, 1.0));
    } else {
      // dove il vetro è spesso, ai bordi
      under(C, A, studio(rd1) * 0.4 + uA * 0.08, 0.4);
    }
  }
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

  const SRC = { planet: PLANET, sunset: SUNSET, blackhole: BLACKHOLE, hourglass: HOURGLASS, orb: ORB };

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
  let cssW = 0, cssH = 0;
  let q = 0.75;                    // qualità (frazione dei pixel reali), si adatta da sola
  let time = 0, last = 0, lastDraw = 0, avg = 1 / 60, evalAt = 0, dirty = true, shownStyle = '';
  const colA = [0.55, 0.36, 0.96], colB = [0.93, 0.29, 0.6];
  const tgtA = colA.slice(), tgtB = colB.slice();
  let colorAt = -1e9;
  const st = { style: '', frac: 1, shown: 1, running: false, run: 0, slosh: 0, sloshT: 0, lastFrac: null };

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
      ['uRes', 'uTime', 'uFrac', 'uRun', 'uFinal', 'uA', 'uB', 'uX'].forEach((n) => { p.u[n] = gl.getUniformLocation(p, n); });
    }
    progs[id] = p;
    return p;
  }

  function setup() {
    progs = {};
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
      return [top, bot, flowing, time * 0.1];
    }
    if (style === 'orb') return [orbLevel(st.shown), st.slosh, st.sloshT, 0];
    return [0, 0, 0, 0];
  }

  function draw() {
    const p = program(st.style);
    if (!p) {
      const failed = st.style;
      st.style = '';
      canvas.style.display = 'none';
      shownStyle = '';
      if (typeof F.gl.onfail === 'function') F.gl.onfail(failed);
      return;
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1) * q;
    const w = Math.max(2, Math.round(cssW * dpr)), h = Math.max(2, Math.round(cssH * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.useProgram(p);
    const u = p.u;
    gl.uniform2f(u.uRes, w, h);
    gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uFrac, st.shown);
    gl.uniform1f(u.uRun, st.run);
    gl.uniform1f(u.uFinal, document.body.classList.contains('final-minute') ? 1 : 0);
    gl.uniform3fv(u.uA, colA);
    gl.uniform3fv(u.uB, colB);
    gl.uniform4fv(u.uX, uniforms(st.style));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function loop(t) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, last ? (t - last) / 1000 : 0.016);
    last = t;
    const want = SRC[st.style] ? st.style : '';
    if (want !== shownStyle) {
      canvas.style.display = want ? '' : 'none';
      shownStyle = want;
      dirty = true;
      if (want && !cssW) { const r = canvas.getBoundingClientRect(); cssW = r.width; cssH = r.height; }
    }
    if (!want || lost || document.hidden) return;

    const still = reduce.matches;
    const dragging = document.body.classList.contains('dragging-dial');
    if (!still) time += dt;
    st.run += ((st.running ? 1 : 0) - st.run) * Math.min(1, dt * 3);
    const before = st.shown;
    st.shown = dragging || still ? st.frac : st.shown + (st.frac - st.shown) * Math.min(1, dt * 5);
    if (Math.abs(st.shown - st.frac) < 1e-5) st.shown = st.frac;
    if (st.shown !== before) dirty = true;
    st.slosh *= Math.exp(-dt * 1.1);
    st.sloshT += dt;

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
    const gap = still ? 1e9 : (st.running || dragging) ? 0 : 1000 / 30 - 2;
    if (t - lastDraw < gap && !dirty) return;

    // Qualità adattiva: se i fotogrammi rallentano, meno pixel; se c'è margine, di più.
    if (gap === 0) {
      avg = avg * 0.92 + dt * 0.08;
      if (t - evalAt > 1200) {
        evalAt = t;
        if (avg > 1 / 42 && q > 0.34) q = Math.max(0.34, q * 0.82);
        else if (avg < 1 / 56 && q < 1) q = Math.min(1, q * 1.08);
      }
    }
    draw();
    lastDraw = t;
    dirty = false;
  }

  function update(style, frac, elapsed) {
    if (style !== st.style) { st.shown = frac; st.lastFrac = null; dirty = true; }
    st.style = style;
    if (style === 'orb' && st.lastFrac !== null && Math.abs(frac - st.lastFrac) > 0.02) { st.slosh = Math.min(1, st.slosh + 0.8); st.sloshT = 0; }
    st.lastFrac = frac;
    if (frac !== st.frac) dirty = true;
    st.frac = frac;
    st.running = document.body.classList.contains('running');
  }

  F.gl = { supported, init, update, has: (id) => supported && id in SRC, onfail: null };
})(window.Fokus);
