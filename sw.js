/**
 * Fokus — service worker: rende l'app utilizzabile offline.
 * I file dell'app arrivano prima dalla rete (così ogni aggiornamento si vede
 * subito) e dalla cache solo se sei offline. I file audio non cambiano mai: si scaricano la
 * prima volta che servono e poi restano in cache (i suoni d'ambiente solo
 * quelli scelti, le campanelle subito). Le chiamate a GitHub non passano mai
 * dalla cache.
 */
const CACHE = 'fokus-v21';
const AUDIO_CACHE = 'fokus-audio-v1'; // separata: sopravvive agli aggiornamenti dell'app
const ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/styles.css',
  'assets/icon.svg',
  'assets/icon-192.png',
  'assets/icon-512.png',
  'assets/icon-maskable-512.png',
  'assets/apple-touch-icon.png',
  'js/config.js',
  'js/storage.js',
  'js/plan.js',
  'js/sound.js',
  'js/ambient.js',
  'js/timer.js',
  'js/insights.js',
  'js/together.js',
  'js/github.js',
  'js/panels.js',
  'js/tilt.js',
  'js/dials.js',
  'js/glyphs.js',
  'js/fx.js',
  'js/gl.js',
  'js/app.js',
  'audio/ui/start.mp3',
  'audio/ui/pause.mp3',
  'audio/ui/focusEnd.mp3',
  'audio/ui/breakEnd.mp3',
];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== AUDIO_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  if (!sameOrigin && !FONT_HOSTS.includes(url.hostname)) return; // es. api.github.com

  if (sameOrigin && url.pathname.includes('/audio/')) {
    e.respondWith(caches.open(AUDIO_CACHE).then(async (audio) => {
      const cached = await caches.match(req, { ignoreSearch: true }); // in qualunque cache
      if (cached) return cached;
      const res = await fetch(req);
      if (res.ok) audio.put(req, res.clone());
      return res;
    }));
    return;
  }

  e.respondWith(caches.open(CACHE).then(async (cache) => {
    try {
      const res = await fetch(req, sameOrigin ? { cache: 'no-cache' } : undefined);
      if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
      return res;
    } catch (_) {
      const cached = await cache.match(req, { ignoreSearch: sameOrigin });
      if (cached) return cached;
      throw _;
    }
  }));
});
