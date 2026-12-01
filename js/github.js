/**
 * Fokus — salvataggio dello storico su GitHub, come file JSON.
 *
 * Nel repository scelto (meglio se privato) Fokus scrive una cartella così:
 *
 *   fokus-data/
 *   ├── index.json               # metadati (es. data dell'ultimo azzeramento)
 *   ├── sessions-2026-11.json    # tutte le sessioni di novembre 2026
 *   └── sessions-2026-12.json
 *
 * Un file al mese resta piccolo e leggibile, e ogni salvataggio è un commit:
 * GitHub tiene così anche la cronologia completa delle modifiche.
 *
 * La sincronizzazione è bidirezionale: scarica i mesi cambiati altrove (es. da
 * un altro computer), li unisce allo storico locale e carica i mesi modificati
 * qui. Prima di scrivere un mese unisce sempre la versione remota, quindi una
 * sessione salvata su GitHub non viene mai cancellata per errore.
 *
 * Il token resta solo nel localStorage di questo browser e viaggia solo verso
 * api.github.com.
 */
(function (F) {
  'use strict';

  const CFG_KEY = 'fokus:github';
  const API = 'https://api.github.com';
  const FILE_RE = /^sessions-(\d{4}-\d{2})\.json$/;

  const DEFAULTS = { token: '', repo: '', branch: 'main', dir: 'fokus-data', auto: true, shas: {}, last: 0, pushedReset: 0, remoteReset: 0 };

  function config() {
    try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(CFG_KEY)) }; } catch (_) { return { ...DEFAULTS }; }
  }
  function saveConfig(cfg) {
    try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (_) { /* storage non disponibile */ }
  }
  function forget() {
    try { localStorage.removeItem(CFG_KEY); } catch (_) { /* niente */ }
  }

  const validRepo = (r) => /^[\w.-]+\/[\w.-]+$/.test(r || '');
  const configured = (cfg = config()) => !!(cfg.token && validRepo(cfg.repo) && cfg.branch);

  /* ---------- Codifica base64 UTF-8 ---------- */

  function b64encode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function b64decode(b64) {
    const bin = atob(b64.replace(/\s/g, ''));
    return new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
  }

  /* ---------- Chiamate API ---------- */

  class GitHubError extends Error {
    constructor(status, message) { super(message); this.status = status; }
  }

  function explain(status, message) {
    if (status === 401) return 'Token non valido o scaduto.';
    if (status === 403) return /rate limit/i.test(message) ? 'Troppe richieste a GitHub: riprova tra qualche minuto.' : 'Il token non ha il permesso di scrivere in questo repository (serve “Contents: Read and write”).';
    if (status === 404) return 'Repository o branch non trovato (o il token non può vederlo).';
    if (status === 409) return 'Il repository è cambiato nel frattempo: riprova.';
    return message || `Errore di GitHub (${status}).`;
  }

  async function api(cfg, path, opts = {}) {
    let res;
    try {
      res = await fetch(`${API}${path}`, {
        ...opts,
        cache: 'no-store',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${cfg.token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
        },
      });
    } catch (_) {
      throw new GitHubError(0, 'Impossibile raggiungere GitHub: sei offline?');
    }
    if (res.status === 404 && opts.allow404) return null;
    if (!res.ok) {
      let msg = '';
      try { msg = (await res.json()).message; } catch (_) { /* risposta non JSON */ }
      throw new GitHubError(res.status, explain(res.status, msg));
    }
    return res.json();
  }

  const enc = (p) => p.split('/').map(encodeURIComponent).join('/');
  const filePath = (cfg, name) => `/repos/${cfg.repo}/contents/${enc(`${cfg.dir}/${name}`)}`;

  async function listDir(cfg) {
    const j = await api(cfg, `/repos/${cfg.repo}/contents/${enc(cfg.dir)}?ref=${encodeURIComponent(cfg.branch)}`, { allow404: true });
    return Array.isArray(j) ? j.filter((f) => f.type === 'file') : [];
  }

  async function readFile(cfg, name) {
    const j = await api(cfg, `${filePath(cfg, name)}?ref=${encodeURIComponent(cfg.branch)}`, { allow404: true });
    if (!j) return null;
    let text;
    if (j.content) text = b64decode(j.content);
    else text = b64decode((await api(cfg, `/repos/${cfg.repo}/git/blobs/${j.sha}`)).content); // file > 1 MB
    let data;
    try { data = JSON.parse(text); } catch (_) { data = {}; }
    return { sha: j.sha, data };
  }

  async function writeFile(cfg, name, data, sha, message) {
    const body = { message, content: b64encode(`${JSON.stringify(data, null, 2)}\n`), branch: cfg.branch };
    if (sha) body.sha = sha;
    const j = await api(cfg, filePath(cfg, name), { method: 'PUT', body: JSON.stringify(body) });
    return j.content.sha;
  }

  /** Controlla token e repository. Restituisce { private, name }. */
  async function check(cfg) {
    if (!validRepo(cfg.repo)) throw new GitHubError(0, 'Scrivi il repository nel formato utente/nome.');
    if (!cfg.token) throw new GitHubError(0, 'Inserisci un token di accesso.');
    const repo = await api(cfg, `/repos/${cfg.repo}`);
    if (repo.permissions && !repo.permissions.push) throw new GitHubError(403, explain(403));
    return { private: repo.private, name: repo.full_name, defaultBranch: repo.default_branch };
  }

  /* ---------- Sincronizzazione ---------- */

  const sortById = (list) => [...list].sort((a, b) => a.start - b.start || String(a.id).localeCompare(String(b.id)));
  const same = (a, b) => JSON.stringify(sortById(a)) === JSON.stringify(sortById(b));

  let running = null;

  /** Sincronizza in entrambe le direzioni. Restituisce { pulled, pushed }. */
  function sync(state) {
    if (!running) running = doSync(state).finally(() => { running = null; });
    return running;
  }

  async function doSync(state) {
    const cfg = config();
    if (!configured(cfg)) throw new GitHubError(0, 'GitHub non è configurato.');

    // I mesi modificati da qui in avanti finiranno nella prossima sincronizzazione.
    const dirty = new Set(state.dirty);
    state.dirty = [];

    try {
      const files = await listDir(cfg);
      const remote = Object.fromEntries(files.map((f) => [f.name, f.sha]));

      // 1. Metadati: un azzeramento fatto su un altro dispositivo vale anche qui.
      if (remote['index.json'] && remote['index.json'] !== cfg.shas['index.json']) {
        const f = await readFile(cfg, 'index.json');
        cfg.shas['index.json'] = f.sha;
        cfg.remoteReset = (f.data && f.data.resetAt) || 0;
      }
      if (cfg.remoteReset > state.resetAt) {
        state.resetAt = cfg.remoteReset;
        F.store.applyReset(state);
      }

      // 2. Scarica i mesi cambiati altrove.
      const fetched = {};
      let pulled = 0;
      for (const [name, sha] of Object.entries(remote)) {
        if (!FILE_RE.test(name) || sha === cfg.shas[name]) continue;
        const f = await readFile(cfg, name);
        fetched[name] = f;
        cfg.shas[name] = f.sha;
        pulled += F.store.merge(state, f.data.sessions);
      }

      // Dopo un azzeramento locale, ripulisce anche i file remoti.
      const resetPending = state.resetAt > cfg.pushedReset;
      if (resetPending) {
        Object.keys(remote).forEach((name) => { const m = name.match(FILE_RE); if (m) dirty.add(m[1]); });
      }

      // 3. Carica i mesi modificati qui (sempre uniti alla versione remota).
      let pushed = 0;
      for (const month of [...dirty].sort()) {
        const name = `sessions-${month}.json`;
        pushed += await pushMonth(cfg, state, month, name, remote[name] ? fetched[name] : null, !!remote[name]);
      }

      // 4. Metadati.
      if (resetPending || !remote['index.json']) {
        const meta = {
          app: 'fokus',
          version: 2,
          resetAt: state.resetAt,
          updatedAt: new Date().toISOString(),
          about: 'Storico delle sessioni di Fokus: un file sessions-AAAA-MM.json per ogni mese.',
        };
        cfg.shas['index.json'] = await writeFile(cfg, 'index.json', meta, remote['index.json'] || cfg.shas['index.json'], 'Fokus: aggiorna index.json');
        cfg.pushedReset = state.resetAt;
        cfg.remoteReset = state.resetAt;
      }

      cfg.last = Date.now();
      saveConfig(cfg);
      F.store.save(state);
      return { pulled, pushed };
    } catch (err) {
      dirty.forEach((m) => { if (!state.dirty.includes(m)) state.dirty.push(m); });
      F.store.save(state);
      saveConfig(cfg);
      throw err;
    }
  }

  async function pushMonth(cfg, state, month, name, known, exists, retry = true) {
    let sha = null;
    let remoteSessions = [];
    if (exists || known) {
      const f = known || await readFile(cfg, name);
      if (f) {
        sha = f.sha;
        remoteSessions = (f.data && f.data.sessions) || [];
        if (!known) F.store.merge(state, remoteSessions);
      }
    }
    const sessions = sortById(F.store.monthEntries(state, month));
    if (!sha && !sessions.length) return 0;
    if (sha && same(sessions, remoteSessions.filter((e) => (e.u || 0) >= state.resetAt)) && sessions.length === remoteSessions.length) {
      cfg.shas[name] = sha;
      return 0;
    }
    const data = { app: 'fokus', version: 2, month, updatedAt: new Date().toISOString(), sessions };
    const done = sessions.filter((e) => e.completed).length;
    try {
      cfg.shas[name] = await writeFile(cfg, name, data, sha, `Fokus: ${month} · ${done} ${done === 1 ? 'sessione completata' : 'sessioni completate'}`);
      return 1;
    } catch (err) {
      // Qualcun altro ha scritto lo stesso file nel frattempo: rilegge, unisce e riprova una volta.
      if (retry && (err.status === 409 || err.status === 422)) return pushMonth(cfg, state, month, name, null, true, false);
      throw err;
    }
  }

  F.github = { config, saveConfig, forget, configured, check, sync, validRepo, get busy() { return !!running; } };
})(window.Fokus);
