// Marketing planner server: serves the planner page and stores its data.
// No dependencies: Node's built-in http, fs and crypto only.
// Data lives in one JSON file on a Railway volume (DATA_DIR, default ./data).
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = +process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'planner-data.json');
const SEED_FILE = path.join(__dirname, 'seed', 'initial-data.json');
const PAGE_FILE = path.join(__dirname, 'public', 'index.html');
const PASSWORD = process.env.APP_PASSWORD || '';
const SECRET = process.env.SESSION_SECRET || crypto.createHash('sha256').update('mp:' + PASSWORD).digest('hex');
const COOKIE = 'mp_session';
const SESSION_DAYS = 30;
const MAX_BODY = 2 * 1024 * 1024;
const PATH_RE = /^(initiatives|templates|partners|attributes|settings)\/[A-Za-z0-9_-]{1,64}$/;

if (!PASSWORD) console.warn('APP_PASSWORD is not set: the planner is open to anyone with the link.');

// ---------- storage ----------
// docs: path -> { data, updatedAt, rev } ; deleted docs keep { data:null } so pollers see the delete.
let store = { rev: 0, docs: {} };
function load() {
  try {
    store = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    console.log('Loaded', Object.keys(store.docs).length, 'documents, rev', store.rev);
    return;
  } catch (e) {
    if (e.code !== 'ENOENT') { console.error('Could not read data file:', e.message); process.exit(1); }
  }
  try {
    const seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
    const now = new Date().toISOString();
    for (const [p, data] of Object.entries(seed)) {
      if (!PATH_RE.test(p)) continue;
      store.rev++;
      store.docs[p] = { data, updatedAt: now, rev: store.rev };
    }
    console.log('Seeded', Object.keys(store.docs).length, 'documents from seed file');
  } catch (e) {
    console.log('No seed file, starting empty');
  }
  persistNow();
}
let timer = null;
function persist() { clearTimeout(timer); timer = setTimeout(persistNow, 300); }
function persistNow() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(store));
  fs.renameSync(tmp, DATA_FILE);
  // keep a daily copy for recovery
  const day = new Date().toISOString().slice(0, 10);
  const bak = path.join(DATA_DIR, 'backup-' + day + '.json');
  if (!fs.existsSync(bak)) {
    fs.copyFileSync(DATA_FILE, bak);
    const old = fs.readdirSync(DATA_DIR).filter(f => /^backup-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
    while (old.length > 14) fs.unlinkSync(path.join(DATA_DIR, old.shift()));
  }
}
function put(p, data) {
  store.rev++;
  store.docs[p] = { data, updatedAt: new Date().toISOString(), rev: store.rev };
  persist();
  return store.rev;
}

// ---------- sessions ----------
function sign(v) { return crypto.createHmac('sha256', SECRET).update(v).digest('base64url'); }
function makeToken() { const exp = Date.now() + SESSION_DAYS * 864e5; return exp + '.' + sign(String(exp)); }
function validToken(t) {
  if (!t) return false;
  const [exp, sig] = t.split('.');
  if (!exp || !sig || +exp < Date.now()) return false;
  const want = sign(exp);
  return sig.length === want.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want));
}
function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function authed(req) { return !PASSWORD || validToken(cookies(req)[COOKIE]); }
function secure(req) { return (req.headers['x-forwarded-proto'] || '').startsWith('https'); }

// simple login throttle: 10 tries per 15 minutes per address
const tries = new Map();
function throttled(ip) {
  const now = Date.now(), t = (tries.get(ip) || []).filter(x => now - x < 15 * 60e3);
  tries.set(ip, t);
  return t.length >= 10;
}

// ---------- http helpers ----------
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'"
};
function send(res, code, body, type, extra) {
  res.writeHead(code, { 'Content-Type': type || 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...SEC_HEADERS, ...(extra || {}) });
  res.end(body);
}
function json(res, code, obj) { send(res, code, JSON.stringify(obj), 'application/json; charset=utf-8'); }
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
function sameOrigin(req) {
  const o = req.headers.origin;
  if (!o) return true;
  try { return new URL(o).host === req.headers.host; } catch { return false; }
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function loginPage(msg) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Marketing planner: sign in</title>
<style>:root{color-scheme:light dark;--bg:light-dark(#eef4f7,#0f1a20);--ink:light-dark(#13242e,#e7f0f4);--hot:#ff2e7e}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif;padding:24px}
form{width:min(360px,100%);display:grid;gap:12px}h1{font-size:28px;margin:0 0 4px}input,button{font:inherit;min-height:44px;border-radius:8px;padding:8px 12px;border:1px solid #9ab}button{background:var(--hot);color:#fff;border:0;font-weight:600;cursor:pointer}.m{color:#c4123f;min-height:1.5em;margin:0}</style></head>
<body><form method="post" action="/login"><h1>Marketing planner</h1><p style="margin:0">Enter the team password.</p><label>Password<br><input type="password" name="password" autocomplete="current-password" required autofocus style="width:100%"></label><button>Sign in</button><p class="m">${esc(msg || '')}</p></form></body></html>`;
}

// ---------- routes ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (p === '/healthz') return send(res, 200, 'ok');

    if (p === '/login' && req.method === 'POST') {
      const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
      if (throttled(ip)) return send(res, 429, loginPage('Too many tries. Wait 15 minutes.'), 'text/html; charset=utf-8');
      const pw = new URLSearchParams(await readBody(req)).get('password') || '';
      const a = crypto.createHash('sha256').update(pw).digest(), b = crypto.createHash('sha256').update(PASSWORD).digest();
      if (!PASSWORD || crypto.timingSafeEqual(a, b)) {
        tries.delete(ip);
        const c = `${COOKIE}=${makeToken()}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_DAYS * 86400}${secure(req) ? '; Secure' : ''}`;
        return send(res, 303, '', 'text/plain', { Location: '/', 'Set-Cookie': c });
      }
      tries.get(ip).push(Date.now());
      return send(res, 401, loginPage('Wrong password.'), 'text/html; charset=utf-8');
    }
    if (p === '/logout') {
      return send(res, 303, '', 'text/plain', { Location: '/', 'Set-Cookie': `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0` });
    }

    if (!authed(req)) {
      if (p.startsWith('/api/')) return json(res, 401, { error: 'Sign in again.' });
      return send(res, 200, loginPage(), 'text/html; charset=utf-8');
    }

    if (p === '/' || p === '/index.html') {
      return send(res, 200, fs.readFileSync(PAGE_FILE), 'text/html; charset=utf-8');
    }

    // GET /api/changes?since=N -> every doc changed after rev N
    if (p === '/api/changes' && req.method === 'GET') {
      const since = Math.max(0, +url.searchParams.get('since') || 0);
      const changes = [];
      for (const [k, d] of Object.entries(store.docs)) if (d.rev > since) changes.push({ path: k, data: d.data, updatedAt: d.updatedAt });
      return json(res, 200, { rev: store.rev, full: since === 0, changes });
    }

    if (p.startsWith('/api/doc/')) {
      if (!sameOrigin(req)) return json(res, 403, { error: 'Wrong origin.' });
      const docPath = decodeURIComponent(p.slice(9));
      if (!PATH_RE.test(docPath)) return json(res, 400, { error: 'Bad path.' });
      if (req.method === 'PUT') {
        let data;
        try { data = JSON.parse(await readBody(req)); } catch { return json(res, 400, { error: 'Not JSON.' }); }
        if (!data || typeof data !== 'object' || Array.isArray(data)) return json(res, 400, { error: 'Expected an object.' });
        return json(res, 200, { rev: put(docPath, data) });
      }
      if (req.method === 'DELETE') return json(res, 200, { rev: put(docPath, null) });
      if (req.method === 'GET') { const d = store.docs[docPath]; return json(res, 200, d && d.data ? d : { data: null }); }
      return json(res, 405, { error: 'Method not allowed.' });
    }

    if (p === '/api/export' && req.method === 'GET') {
      const out = {};
      for (const [k, d] of Object.entries(store.docs)) if (d.data) out[k] = d.data;
      return send(res, 200, JSON.stringify(out, null, 1), 'application/json; charset=utf-8', { 'Content-Disposition': 'attachment; filename="planner-export.json"' });
    }

    return send(res, 404, 'Not found');
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, e.message === 'too large' ? 413 : 500, { error: e.message === 'too large' ? 'Too large.' : 'Server error.' });
  }
});

load();
server.listen(PORT, () => console.log('Marketing planner on port', PORT, 'data in', DATA_DIR));
function shutdown() { clearTimeout(timer); try { persistNow(); } catch (e) { console.error(e); } process.exit(0); }
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
