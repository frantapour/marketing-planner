// Marketing planner server: serves the planner page, signs people in and stores the plans.
// No dependencies: Node's built-in http, fs and crypto only.
// Plans live in planner-data.json and people in users.json, both on a Railway volume (DATA_DIR).
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const v5 = require('./v5');
const content = require('./content');
const audience = require('./audience');
const companionMod = require('./companion');
const watch = require('./companion-watch');
const stage5 = process.env.V5_STAGING === '1';
const shell = require('./ui/shell');
const STAGE_LABEL = stage5 ? 'V5 · STAGING · TEST DATA' : 'V5';
if (process.env.STAGING_PASSWORD && !stage5) throw Error('Set V5_STAGING for the isolated deployment.');
if (stage5 && process.env.RAILWAY_PROJECT_ID && (process.env.RAILWAY_ENVIRONMENT_NAME !== 'staging' || process.env.RAILWAY_VOLUME_MOUNT_PATH !== '/measurement')) throw Error('Check staging environment and storage.');
const pages = require('./pages');
const syncMod = require('./sync');

const PORT = +process.env.PORT || 3000;
const DATA_DIR = stage5 && process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(__dirname, 'data');
const measurementApi = require('./portfolio/registry')(DATA_DIR);
const creatives = require('./creatives').create(DATA_DIR, +process.env.CREATIVE_LIMIT_MB || undefined);
const DATA_FILE = path.join(DATA_DIR, 'planner-data.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const HIST_FILE = path.join(DATA_DIR, 'history.jsonl');
const AUDIT_FILE = path.join(DATA_DIR, 'audit.jsonl'); // People changes, restores and imports: who did what, never passwords or link tokens
const SEED_FILE = path.join(__dirname, 'seed', 'initial-data.json');
const PAGE_FILE = path.join(__dirname, 'public', 'index.html');
const ADMIN_FILE = path.join(__dirname, 'public', 'people.html');
const HIST_PAGE = path.join(__dirname, 'public', 'history.html');
const MEDIA_PAGE = path.join(__dirname, 'public', 'media.html');
const CONTENT_PAGE = path.join(__dirname, 'public', 'content.html');
const AUDIENCE_PAGE = path.join(__dirname, 'public', 'audience.html');
const LOAD_PAGE = path.join(__dirname, 'public', 'load.html');
const COMPANION_PAGE = path.join(__dirname, 'public', 'companion.html');
const XLSX_READ = fs.readFileSync(path.join(__dirname, 'ui', 'xlsx.js'), 'utf8');
const MEDIA_DATA = path.join(__dirname, 'public', 'media-data.json');
const FAVICON = fs.readFileSync(path.join(__dirname, 'public', 'favicon.svg'));
let mediaGz = null; // gzipped once, on first request
const zlib = require('zlib');
// Admins named here are always admins. Each sets a password once at /setup with the setup code.
const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
const SETUP_CODE = process.env.SETUP_CODE || process.env.APP_PASSWORD || '';
const SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const COOKIE = 'mp_session';
const SESSION_DAYS = 14;
const LINK_DAYS = 7;
const MAX_BODY = 2 * 1024 * 1024;
const PATH_RE = /^(initiatives|templates|partners|attributes|settings|media|library|posts)\/[A-Za-z0-9_-]{1,64}$/;
const EMAIL_RE = /^[^\s@<>"']{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,}$/;
const ROLES = ['admin', 'editor', 'finance', 'viewer'];
const ROLE_NAME = { admin: 'Admin', editor: 'Can edit', finance: 'Finance editor', viewer: 'View only' };
// Finance editors change budgets and actuals, nothing else.
// These settings are theirs in whole; on an initiative only the budget fields below may change.
const FIN_DOCS = new Set(['settings/caps', 'settings/btypes', 'settings/actspend', 'settings/actleads', 'settings/actrules', 'settings/rnotes', 'settings/fsconf', 'settings/syncads', 'settings/syncweb', 'settings/syncstat']);
const FIN_KEYS = new Set(['budget', 'spendShape', 'split', 'prof', 'alloc', 'lines', 'bopts', 'bv', 'updated']);

if (!ADMIN_EMAILS.length) console.warn('ADMIN_EMAILS is not set: nobody can set up the first admin.');
if (!process.env.SESSION_SECRET) console.warn('SESSION_SECRET is not set: everyone is signed out on each restart.');

// ---------- files ----------
function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return null; console.error('Could not read', file, e.message); process.exit(1); }
}
function writeJson(file, obj) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(obj));
  fs.renameSync(file + '.tmp', file);
}

// ---------- plans ----------
// docs: path -> { data, updatedAt, by, rev } ; deleted docs keep { data:null } so pollers see the delete.
let store = readJson(DATA_FILE);
if (store) console.log('Loaded', Object.keys(store.docs).length, 'documents, rev', store.rev);
else {
  store = { rev: 0, docs: {} };
  const seed = stage5 ? v5.seed() : readJson(SEED_FILE) || {};
  const now = new Date().toISOString();
  for (const [p, data] of Object.entries(seed)) if (PATH_RE.test(p)) store.docs[p] = { data, updatedAt: now, by: 'seed', rev: ++store.rev };
  console.log('Seeded', store.rev, 'documents');
  saveStoreNow();
}
let companion = null; // set once the plans, history and people are loaded
let timer = null;
function saveStore() { clearTimeout(timer); timer = setTimeout(saveStoreNow, 300); }
function saveStoreNow() {
  writeJson(DATA_FILE, store);
  const day = new Date().toISOString().slice(0, 10), bak = path.join(DATA_DIR, 'backup-' + day + '.json');
  if (!fs.existsSync(bak)) {
    fs.copyFileSync(DATA_FILE, bak);
    if (fs.existsSync(USERS_FILE)) fs.copyFileSync(USERS_FILE, path.join(DATA_DIR, 'users-backup-' + day + '.json'));
    for (const pre of ['backup-', 'users-backup-']) {
      const old = fs.readdirSync(DATA_DIR).filter(f => f.startsWith(pre) && /\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
      while (old.length > 14) fs.unlinkSync(path.join(DATA_DIR, old.shift()));
    }
  }
}
// quiet: data fetched by the daily sync, which is fetched again each day, so it is not written to History
function put(p, data, by, note, quiet) {
  const old = store.docs[p];
  if (old && JSON.stringify(old.data) === JSON.stringify(data)) return store.rev; // nothing changed
  const at = new Date().toISOString();
  store.docs[p] = { data, updatedAt: at, by, rev: ++store.rev };
  if (!quiet) logChange({ rev: store.rev, at, by, path: p, data, ...(note ? { note } : {}) });
  saveStore();
  companion?.changed();
  return store.rev;
}

// Can a finance editor save this? Returns '' when yes, else the reason.
function financeBlock(p, data) {
  if (FIN_DOCS.has(p)) return '';
  const no = 'Finance editors can change budgets and actuals only. Ask an editor or admin for this change.';
  if (!p.startsWith('initiatives/')) return no;
  const old = store.docs[p] && store.docs[p].data;
  if (!old || !data) return no; // no creating or deleting initiatives
  const keys = new Set([...Object.keys(old), ...Object.keys(data)]);
  const bvChanged = JSON.stringify(old.bv) !== JSON.stringify(data.bv);
  for (const k of keys) {
    if (JSON.stringify(old[k]) === JSON.stringify(data[k]) || FIN_KEYS.has(k)) continue;
    // switching budget option swaps in that option's figures and name
    if (bvChanged && (k === 'name' || VF.includes(k))) continue;
    return no;
  }
  return '';
}

// ---------- month close ----------
// settings/closes: { 'YYYY-MM': { m, status, ver, preparer, submittedBy, snap, acc: {key: {by, at, reason, label, amt}}, snaps: [approved snapshots], log: [{at, by, action, note}] } }
// Changed only through POST /api/close, so the rules below hold whatever the browser sends.
const CLOSE_DOC = 'settings/closes';
const CLOSE_APPROVERS = ['admin', 'finance']; // decided 21 Dec 2026: Admin or Finance editor, never the preparer
const CLOSE_LOCKED = ['Approved', 'Published'];
function cleanSnap(x) {
  if (!x || typeof x !== 'object') return null;
  const j = JSON.stringify(x);
  return j.length > 200000 ? null : JSON.parse(j);
}
function closeAction(d, me, role) {
  const mo = String(d.m || '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mo)) return { error: 'Pick a month.' };
  const all = JSON.parse(JSON.stringify((store.docs[CLOSE_DOC] && store.docs[CLOSE_DOC].data) || {}));
  const c = all[mo] || { m: mo, status: 'Draft', ver: 1, acc: {}, snaps: [], log: [] };
  const reason = reasonOf(d), at = new Date().toISOString(), act = String(d.action || '');
  const approver = CLOSE_APPROVERS.includes(role), locked = CLOSE_LOCKED.includes(c.status);
  const needReason = () => reason.length < 5 ? { error: 'Give a reason (5+ characters).' } : null;
  let note = reason;
  if (act === 'note') {
    const t = String(d.text || '').trim().slice(0, 2000); if (!t) return { error: 'Write a note first.' };
    note = t;
  } else if (act === 'save') {
    if (locked) return { error: 'This month is ' + c.status.toLowerCase() + '. Reopen it to change it.' };
    c.snap = cleanSnap(d.snap); c.preparer = c.preparer || me; note = '';
  } else if (act === 'accept') {
    if (locked) return { error: 'This month is ' + c.status.toLowerCase() + '. Reopen it to change it.' };
    const nr = needReason(); if (nr) return nr;
    const key = String(d.key || '').slice(0, 120); if (!key) return { error: 'Which exception?' };
    c.acc = c.acc || {}; c.acc[key] = { by: me, at, reason, label: String(d.label || '').slice(0, 300), amt: +d.amt || 0 };
    note = String(d.label || key).slice(0, 300) + ': ' + reason;
  } else if (act === 'unaccept') {
    if (locked) return { error: 'This month is ' + c.status.toLowerCase() + '. Reopen it to change it.' };
    const key = String(d.key || ''); if (!c.acc || !c.acc[key]) return { error: 'Not accepted.' };
    note = c.acc[key].label || key; delete c.acc[key];
  } else if (act === 'submit') {
    if (!['Draft', 'Changes requested'].includes(c.status)) return { error: 'Only a draft can be sent for review.' };
    if (+d.blocking > 0) return { error: 'Resolve or accept every blocking exception first.' };
    const sn = cleanSnap(d.snap); if (!sn) return { error: 'The close summary is missing.' };
    c.snap = sn; c.status = 'Ready for review'; c.submittedBy = me; c.preparer = c.preparer || me; c.submittedAt = at; note = '';
  } else if (act === 'approve' || act === 'return') {
    if (!approver) return { code: 403, error: 'Only an Admin or Finance editor can review a month close.' };
    if (c.status !== 'Ready for review') return { error: 'This month is not waiting for review.' };
    if (c.submittedBy === me || c.preparer === me) return { code: 403, error: 'You prepared this close, so someone else must review it.' };
    if (act === 'return') { const nr = needReason(); if (nr) return nr; c.status = 'Changes requested'; }
    else { c.status = 'Approved'; c.snaps = c.snaps || []; c.snaps.push({ ...c.snap, ver: c.ver, preparer: c.preparer, submittedBy: c.submittedBy, approvedBy: me, approvedAt: at }); note = note || ''; }
  } else if (act === 'publish') {
    if (!approver) return { code: 403, error: 'Only an Admin or Finance editor can publish a month close.' };
    if (c.status !== 'Approved') return { error: 'Approve the month first.' };
    c.status = 'Published'; c.publishedBy = me; c.publishedAt = at;
  } else if (act === 'reopen') {
    if (!approver) return { code: 403, error: 'Only an Admin or Finance editor can reopen a month close.' };
    if (!locked) return { error: 'Only an approved or published month can be reopened.' };
    const nr = needReason(); if (nr) return nr;
    c.status = 'Draft'; c.ver = (c.ver || 1) + 1; delete c.submittedBy; delete c.submittedAt; c.preparer = me;
  } else if (act === 'export') {
    note = String(d.kind || 'export').slice(0, 80) + ' · ' + (locked ? 'version ' + c.ver + ', ' + c.status.toLowerCase() : 'draft, not approved');
  } else return { error: 'Unknown action.' };
  c.log = c.log || []; c.log.push({ at, by: me, action: act, ver: c.ver, ...(note ? { note } : {}) });
  if (c.log.length > 500) c.log = c.log.slice(-500);
  all[mo] = c;
  put(CLOSE_DOC, all, me, 'month close ' + mo + ': ' + act);
  if (act !== 'save' && act !== 'note') audit({ by: me, action: 'month close ' + act, target: mo, result: c.status + ' (version ' + c.ver + ')', ...(reason ? { reason } : {}) });
  return { close: c };
}

// ---------- budget options ----------
// An initiative holds its budget options itself: the chosen option's figures on the initiative, the rest in bopts.
// Plans saved before this kept each budget version as its own initiative linked by sgroup; merge those once.
const VF = ['spendShape', 'salesShape', 'arpuShape', 'rev', 'split', 'prof', 'budget', 'target', 'alloc', 'lines'];
const pickVF = d => { const o = {}; for (const f of VF) if (d[f] !== undefined) o[f] = JSON.parse(JSON.stringify(d[f])); return o; };
const stripLabel = n => String(n || '').replace(/\s*\([^)]*\)\s*$/, '');
function mergeVersions() {
  const groups = new Map();
  for (const [k, d] of Object.entries(store.docs)) if (k.startsWith('initiatives/') && d.data && d.data.sgroup) {
    const g = groups.get(d.data.sgroup) || []; g.push([k, d.data]); groups.set(d.data.sgroup, g);
  }
  if (!groups.size) return;
  fs.copyFileSync(DATA_FILE, path.join(DATA_DIR, 'before-options-' + Date.now() + '.json'));
  let n = 0;
  for (const g of groups.values()) {
    const [bp, bd] = g.find(([, d]) => !d.scen || d.scen === 'Base') || g[0];
    const nb = JSON.parse(JSON.stringify(bd)), bv = bd.scen || 'Base';
    if (bv !== 'Base') nb.bv = bv;
    for (const [k, d] of g) if (k !== bp) { const o = d.scen || 'Base'; if (o !== bv) { nb.bopts = nb.bopts || {}; nb.bopts[o] = pickVF(d); } }
    delete nb.sgroup; delete nb.scen;
    put(bp, nb, 'system', 'budget versions joined into one initiative');
    for (const [k, d] of g) if (k !== bp) { put(k, null, 'system', 'now a budget option of ' + nb.name); n++; }
  }
  console.log('Joined', n, 'budget versions into their initiatives');
}

// ---------- history ----------
// history.jsonl: one line per saved change, { rev, at, by, path, data, note? }, oldest first.
// The first time it is created, the current state is written as a starting point.
function logChange(e) { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.appendFileSync(HIST_FILE, JSON.stringify(e) + '\n'); }
// audit: { at, by, action, target, result, detail?, reason? }, append only
function audit(e) { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.appendFileSync(AUDIT_FILE, JSON.stringify({ at: new Date().toISOString(), ...e }) + '\n'); }
function readAudit() {
  if (!fs.existsSync(AUDIT_FILE)) return [];
  return fs.readFileSync(AUDIT_FILE, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}
// Files loaded so far, newest first. Workbooks loaded before they were logged by name are taken from the history.
const loadedFile = (me, name, result) => audit({ by: me, action: 'load file', target: String(name || 'file').replace(/[\x00-\x1f<>]/g, '').slice(0, 160), result });
function loads() {
  const out = readAudit().filter(e => e.action === 'import' || e.action === 'load file').map(e => ({ at: e.at, by: e.by, name: e.target, result: e.result }));
  const named = new Set(out.map(e => e.at.slice(0, 16))), groups = new Map();
  for (const e of readHistory()) if (e.note === 'loaded from a workbook' && !named.has(e.at.slice(0, 16))) { const k = e.at.slice(0, 16) + e.by, g = groups.get(k) || { at: e.at, by: e.by, posts: 0 }; if (e.path.startsWith('posts/')) g.posts++; else if (e.path === audience.DOC) g.insights = true; groups.set(k, g); }
  for (const g of groups.values()) out.push({ at: g.at, by: g.by, name: g.insights ? 'Audience insights workbook' : 'Content calendar workbook', result: g.insights ? 'insights loaded' : g.posts + ' posts loaded' });
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 200).map(e => ({ ...e, by: users[e.by]?.name || e.by }));
}
const reasonOf = d => String((d && d.reason) || '').trim().replace(/\s+/g, ' ').slice(0, 300);
if (!fs.existsSync(HIST_FILE)) {
  const docs = Object.entries(store.docs).sort((a, b) => a[1].rev - b[1].rev);
  fs.writeFileSync(HIST_FILE, docs.map(([k, d]) => JSON.stringify({ rev: d.rev, at: d.updatedAt, by: d.by || '', path: k, data: d.data, note: 'starting point' })).join('\n') + (docs.length ? '\n' : ''));
  console.log('History started with', docs.length, 'documents');
}
const toIso = v => { const d = new Date(v || ''); return isNaN(d) ? null : d.toISOString(); };
function readHistory() {
  return fs.readFileSync(HIST_FILE, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}
// state of every document at a moment (ISO time): last change at or before it
function stateAt(hist, t) {
  const out = {};
  for (const e of hist) if (e.at <= t) out[e.path] = e.data;
  return out;
}
const labelOf = (p, d) => (d && (d.name || d.tname || (typeof d.n === 'string' && d.n))) || ({ 'settings/caps': 'Budget caps', 'settings/insights': 'Audience insights', 'settings/btypes': 'Budget types', 'settings/srcprof': 'Source of sales profiles', 'settings/platforms': 'Platforms', 'settings/actspend': 'Finance actuals file', 'settings/actleads': 'Lead actuals file', 'settings/actrules': 'Actuals rules', 'settings/rnotes': 'Report commentary', 'settings/present': 'Executive presentation', 'settings/fsconf': 'Freshsales counting setup', 'settings/syncads': 'Ad platform actuals (automatic)', 'settings/syncweb': 'Website actuals (automatic)', 'settings/syncstat': 'Automatic sync status', 'settings/content': 'Content calendar guidance', 'settings/watch': 'Companion wording rules and outside campaigns' }[p]) || p;
const kindOf = p => ({ initiatives: 'Initiative', templates: 'Template', partners: 'Partner', attributes: 'Audience attribute', settings: 'Setting', library: 'Content library item', posts: 'Content calendar post' }[p.split('/')[0]] || 'Item');
function summary(p, d) {
  const o = { path: p, kind: kindOf(p), label: labelOf(p, d) };
  if (d && p.startsWith('initiatives/')) Object.assign(o, { budget: +d.budget || 0, status: d.status || 'Draft', type: d.type === 'bau' ? 'BAU' : 'Launch', version: d.bv || d.scen || 'Base', options: d.bopts ? Object.keys(d.bopts).length + 1 : 1, launch: d.launch || '', hidden: !!d.hidden });
  return o;
}
function restoreTo(target, paths, by, note) {
  let n = 0;
  for (const p of paths) {
    const want = target[p] === undefined ? null : target[p], cur = store.docs[p] ? store.docs[p].data : null;
    if (JSON.stringify(want) === JSON.stringify(cur)) continue;
    if (want === null && !store.docs[p]) continue;
    put(p, want, by, note); n++;
  }
  return n;
}

// ---------- import ----------
// items: [{ path?, match?: { name }, set?: {...} | merge?: {...} }]
// set replaces (or creates) a document; merge deep-merges into an existing one (null deletes a key).
// replace: keys of merge that are put in whole instead of merged.
// After a merge into an initiative, budget and target follow the month shapes if those are there.
function deepMerge(a, b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return b;
  const o = a && typeof a === 'object' && !Array.isArray(a) ? { ...a } : {};
  for (const [k, v] of Object.entries(b)) { if (v === null) delete o[k]; else o[k] = deepMerge(o[k], v); }
  return o;
}
const sumVals = o => Math.round(Object.values(o || {}).reduce((s, v) => s + (+v || 0), 0));
function planImport(items) {
  if (!Array.isArray(items) || !items.length) return { error: 'The file has no items to import.' };
  if (items.length > 200) return { error: 'Too many items in one import (200 at most).' };
  const rows = [], byPath = new Map(), asks = [];
  // the planner as it will be after the items so far (later items see earlier ones)
  const cur = p => byPath.has(p) ? byPath.get(p).after : (store.docs[p] && store.docs[p].data) || null;
  const stage = (p, after) => { if (byPath.has(p)) byPath.get(p).after = after; else { const r = { path: p, before: (store.docs[p] && store.docs[p].data) || null, after }; r.action = r.before ? 'update' : 'create'; rows.push(r); byPath.set(p, r); } };
  const allPlans = () => [...new Set([...Object.keys(store.docs), ...byPath.keys()])].filter(k => k.startsWith('initiatives/') && cur(k));
  const norm = t => String(t || '').trim().replace(/\s+/g, ' ').toLowerCase();
  // a plan is found by path, or by name and budget type
  // a plan is found by path, or by name (with or without the budget option shown after it)
  const findPlan = m => m.path ? (cur(m.path) ? [m.path] : []) : allPlans().filter(k => { const d = cur(k); return norm(d.name) === norm(m.name) || norm(stripLabel(d.name)) === norm(m.name) || norm(d.name) === norm(stripLabel(m.name)); }).slice(0, 2);
  for (const [i, it] of items.entries()) {
    const n = 'Item ' + (i + 1);
    if (!it || typeof it !== 'object') return { error: n + ' is not an object.' };
    let p = it.path, src = null;
    if (it.from) {
      const s = findPlan(it.from);
      if (s.length > 1) return { error: n + ': more than one plan is called "' + it.from.name + '".' };
      if (!s.length) { asks.push({ item: i, field: 'from', name: it.from.name || '', note: 'plan these budget figures belong to' }); continue; }
      src = s[0];
    }
    // option: put the figures into a budget option of the plan (older files: from + a budget type = an option of the from plan)
    const opt = it.option || (src && ((it.merge || it.set || {}).scen || (it.match || {}).scen)) || null;
    if (opt) {
      let tp = src;
      if (!tp) {
        const hits = it.path ? findPlan({ path: it.path }) : findPlan(it.match || {});
        if (hits.length > 1) return { error: n + ': more than one plan is called "' + (it.match || {}).name + '".' };
        if (!hits.length) { asks.push({ item: i, field: it.path ? 'path' : 'match', name: (it.match || {}).name || it.path || '', note: 'add this budget option to' }); continue; }
        tp = hits[0];
      }
      const d = JSON.parse(JSON.stringify(cur(tp))), ch = pickVF(it.merge || it.set || {}), bv = d.bv || 'Base';
      const fill = o => { let a = it.set ? ch : deepMerge(o, ch); for (const k of Array.isArray(it.replace) ? it.replace : []) if (k in ch) a[k] = ch[k]; if (a.spendShape) a.budget = sumVals(a.spendShape); if (a.salesShape) a.target = sumVals(a.salesShape); return a; };
      if (opt === bv) Object.assign(d, fill(pickVF(d)));
      else { d.bopts = d.bopts || {}; d.bopts[opt] = fill(d.bopts[opt] || pickVF(d)); }
      stage(tp, d); continue;
    }
    if (!p && it.match) {
      let hits = findPlan(it.match);
      if (hits.length > 1) return { error: n + ': more than one plan is called "' + (it.match.name || it.match.path) + '".' };
      if (hits.length) p = hits[0];
      else if ((it.set || it.from) && (it.create || src)) p = 'initiatives/' + crypto.randomBytes(8).toString('hex');
      else { asks.push({ item: i, field: 'match', name: it.match.name || '', scen: it.match.scen || 'Base', canCreate: !!it.set }); continue; }
    }
    if (!p || !PATH_RE.test(p)) return { error: n + ' has a bad path.' };
    let before = cur(p), after;
    // from (no option): a new plan that starts as a copy of another
    if (!before && src) {
      const sd = JSON.parse(JSON.stringify(cur(src)));
      before = JSON.parse(JSON.stringify(sd)); delete before.bopts; delete before.bv;
      before.status = 'Draft'; delete before.agreedOn; before.hidden = false; before.created = new Date().toISOString().slice(0, 10);
      for (const x of before.items || []) x.id = crypto.randomBytes(8).toString('hex');
      const lab = /\(([^)]+)\)\s*$/.exec((it.merge || it.set || {}).name || '');
      before.name = String(sd.name || '').replace(/\s*\([^)]*\)\s*$/, '') + (lab ? ' (' + lab[1] + ')' : '');
      before.__new = true;
    }
    const ch = JSON.parse(JSON.stringify(it.merge || it.set || null));
    if (!ch || typeof ch !== 'object') return { error: n + ' needs set or merge.' };
    if (it.merge && !before) return { error: n + ': ' + p + ' does not exist, so it cannot be merged.' };
    // never rename a plan that is already there (or a new version's name from its plan)
    if (before && p.startsWith('initiatives/')) delete ch.name;
    after = before && (it.merge || it.match || src) ? deepMerge(before, ch) : ch;
    delete after.__new;
    for (const k of Array.isArray(it.replace) ? it.replace : []) if (k in ch) after[k] = ch[k];
    // union: add list entries by key to what is there, e.g. budget types by k
    for (const [k, key] of Object.entries(it.union || {})) {
      const old = before && Array.isArray(before[k]) ? before[k] : null, add = Array.isArray(ch[k]) ? ch[k] : [];
      if (old) after[k] = [...old.map(o => add.find(a => a[key] === o[key]) ? { ...o, ...add.find(a => a[key] === o[key]) } : o), ...add.filter(a => !old.some(o => o[key] === a[key]))];
    }
    if (p.startsWith('initiatives/')) {
      if (!after.name) return { error: n + ' has no name.' };
      if (after.spendShape) after.budget = sumVals(after.spendShape);
      if (after.salesShape) after.target = sumVals(after.salesShape);
    }
    if (byPath.has(p) && !src) return { error: n + ' repeats a plan another item already changes.' };
    stage(p, after);
  }
  const plans = Object.entries(store.docs).filter(([k, d]) => k.startsWith('initiatives/') && d.data).map(([k, d]) => ({ path: k, name: d.data.name, scen: d.data.bv || 'Base' })).sort((a, b) => a.name.localeCompare(b.name));
  return { rows, asks, plans };
}

// ---------- people ----------
// users: email -> { name, role, hash, salt, sv, created, lastLogin, link:{hash,exp}, disabled }
const firstBoot = !fs.existsSync(USERS_FILE);
let users = readJson(USERS_FILE) || {};
const pilotUser = 'planner@staging.invalid';
if (stage5 && firstBoot && process.env.STAGING_PASSWORD?.length >= 24) {
  const u = {name:'Staging editor',role:'editor',created:new Date().toISOString()};
  setPw(u,process.env.STAGING_PASSWORD); users[pilotUser]=u;
}
for (const e of ADMIN_EMAILS) {
  if (!users[e]) users[e] = { name: '', role: 'admin', sv: 1, created: new Date().toISOString() };
  users[e].role = 'admin'; users[e].disabled = false;
}
writeJson(USERS_FILE, users);
const saveUsers = () => writeJson(USERS_FILE, users);
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
function hashPw(pw, salt) { return crypto.scryptSync(pw, salt, 64, { N: 16384 }).toString('hex'); }
function checkPw(u, pw) {
  if (!u || !u.hash) { hashPw(pw, 'x'); return false; } // same work either way
  const a = Buffer.from(hashPw(pw, u.salt), 'hex'), b = Buffer.from(u.hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function setPw(u, pw) { u.salt = crypto.randomBytes(16).toString('hex'); u.hash = hashPw(pw, u.salt); u.sv = (u.sv || 0) + 1; delete u.link; }
function pwProblem(pw) { return pw.length < 10 ? 'Use at least 10 characters.' : pw.length > 200 ? 'That password is too long.' : ''; }
function newLink(u) { const t = crypto.randomBytes(32).toString('base64url'); u.link = { hash: sha(t), exp: Date.now() + LINK_DAYS * 864e5 }; return t; }
function byLink(t) {
  if (!t) return null;
  const h = sha(t);
  for (const [email, u] of Object.entries(users)) if (u.link && u.link.hash === h && u.link.exp > Date.now() && !u.disabled) return [email, u];
  return null;
}
const isAdmin = e => users[e] && users[e].role === 'admin' && !users[e].disabled;
const activeAdmins = () => Object.keys(users).filter(isAdmin);
const publicUser = (email, u) => ({ email, name: u.name || '', role: u.role, active: !!u.hash, disabled: !!u.disabled, created: u.created, lastLogin: u.lastLogin || null, linkPending: !!(u.link && u.link.exp > Date.now()), fixed: ADMIN_EMAILS.includes(email) });

// ---------- sessions ----------
const sign = v => crypto.createHmac('sha256', SECRET).update(v).digest('base64url');
function makeToken(email) {
  const v = Buffer.from(email).toString('base64url') + '.' + (Date.now() + SESSION_DAYS * 864e5) + '.' + users[email].sv;
  return v + '.' + sign(v);
}
function whoIs(req) {
  const t = cookies(req)[COOKIE];
  if (!t) return null;
  const parts = t.split('.');
  if (parts.length !== 4) return null;
  const v = parts.slice(0, 3).join('.'), want = sign(v);
  if (parts[3].length !== want.length || !crypto.timingSafeEqual(Buffer.from(parts[3]), Buffer.from(want))) return null;
  const email = Buffer.from(parts[0], 'base64url').toString(), u = users[email];
  if (!u || u.disabled || !u.hash || +parts[1] < Date.now() || +parts[2] !== u.sv) return null;
  return email;
}
function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
const secure = req => (req.headers['x-forwarded-proto'] || '').startsWith('https');
const sessionCookie = (req, email) => `${COOKIE}=${makeToken(email)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure(req) ? '; Secure' : ''}`;

// 10 failed tries per 15 minutes, per address and per email
const tries = new Map();
function throttled(...keys) { const now = Date.now(); return keys.some(k => { const t = (tries.get(k) || []).filter(x => now - x < 15 * 60e3); tries.set(k, t); return t.length >= 10; }); }
function failed(...keys) { for (const k of keys) (tries.get(k) || tries.set(k, []).get(k)).push(Date.now()); }
const ipOf = req => (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

// ---------- http helpers ----------
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=31536000',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'"
};
// Text bodies over 1 KB go out gzipped when the browser accepts it (the planner page is about 250 KB, a full data load about 80 KB).
const gzCache = new Map();
function send(res, code, body, type, extra) {
  const h = { 'Content-Type': type || 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...SEC_HEADERS, ...(extra || {}) };
  const ae = (res.req && res.req.headers['accept-encoding']) || '';
  if (body && !h['Content-Encoding'] && /\bgzip\b/.test(ae) && /^(text\/|application\/json|image\/svg)/.test(h['Content-Type']) && Buffer.byteLength(body) > 1024) {
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
    const key = /^text\/html/.test(h['Content-Type']) && buf.length > 100000 ? sha(buf) : null;
    let gz = key && gzCache.get(key);
    if (!gz) { gz = zlib.gzipSync(buf, { level: 6 }); if (key) { if (gzCache.size > 8) gzCache.clear(); gzCache.set(key, gz); } }
    body = gz; h['Content-Encoding'] = 'gzip'; h.Vary = 'Accept-Encoding';
  }
  res.writeHead(code, h);
  res.end(body);
}
const html = (res, code, body, extra) => send(res, code, body, 'text/html; charset=utf-8', extra);
const json = (res, code, obj) => send(res, code, JSON.stringify(obj), 'application/json; charset=utf-8');
const redirect = (res, to, cookie) => send(res, 303, '', 'text/plain', cookie ? { Location: to, 'Set-Cookie': cookie } : { Location: to });
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
const form = async req => new URLSearchParams(await readBody(req));
async function body(req) { try { const d = JSON.parse(await readBody(req)); return d && typeof d === 'object' && !Array.isArray(d) ? d : null; } catch { return null; } }
function sameOrigin(req) {
  const o = req.headers.origin;
  if (!o) return true;
  try { return new URL(o).host === req.headers.host; } catch { return false; }
}
const linkUrl = (req, t) => (secure(req) ? 'https://' : 'http://') + req.headers.host + '/set-password?t=' + t;

// ---------- routes ----------
const scenarioApi=v5.api({store,put,json,body});
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname, m = req.method;
  try {
    if (p === '/healthz') return send(res, 200, 'ok');
    if (p === '/favicon.svg' || p === '/favicon.ico') return send(res, 200, FAVICON, 'image/svg+xml', { 'Cache-Control': 'public, max-age=86400' });
    if (m !== 'GET' && m !== 'HEAD' && !sameOrigin(req)) return json(res, 403, { error: 'Wrong origin.' });

    // --- sign in ---
    if (p === '/login' && m === 'POST') {
      const f = await form(req), userLogin = (f.get('email') || '').trim().toLowerCase(), email = stage5 && userLogin==='planner' ? pilotUser : userLogin, pw = f.get('password') || '';
      if (throttled(ipOf(req), email)) return html(res, 429, pages.login('Too many tries. Wait 15 minutes.', email));
      const u = users[email];
      if (!u || u.disabled || !checkPw(u, pw)) { failed(ipOf(req), email); return html(res, 401, pages.login('Wrong email or password.', email)); }
      u.lastLogin = new Date().toISOString(); saveUsers();
      return redirect(res, '/', sessionCookie(req, email));
    }
    if (p === '/logout') return redirect(res, '/', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);

    // --- first admin password, with the setup code ---
    if (p === '/setup') {
      if (m === 'GET') return html(res, 200, pages.setup(''));
      const f = await form(req), email = (f.get('email') || '').trim().toLowerCase(), code = f.get('code') || '', pw = f.get('password') || '';
      if (throttled(ipOf(req), 'setup')) return html(res, 429, pages.setup('Too many tries. Wait 15 minutes.'));
      const okCode = SETUP_CODE && sha(code) === sha(SETUP_CODE);
      if (!okCode || !ADMIN_EMAILS.includes(email) || users[email].hash) { failed(ipOf(req), 'setup'); return html(res, 401, pages.setup('That did not work. Check the email and setup code. If this admin already has a password, sign in instead.')); }
      const bad = pwProblem(pw); if (bad) return html(res, 400, pages.setup(bad));
      setPw(users[email], pw); users[email].lastLogin = new Date().toISOString(); saveUsers();
      return redirect(res, '/', sessionCookie(req, email));
    }

    // --- invite and reset links ---
    if (p === '/set-password') {
      const t = url.searchParams.get('t') || '';
      const hit = byLink(t);
      if (!hit) return html(res, 400, pages.message('This link has expired or was already used. Ask your admin for a new one.'));
      const [email, u] = hit;
      if (m === 'GET') return html(res, 200, pages.setPassword(email, u.name, t, ''));
      const pw = (await form(req)).get('password') || '';
      const bad = pwProblem(pw); if (bad) return html(res, 400, pages.setPassword(email, u.name, t, bad));
      setPw(u, pw); u.lastLogin = new Date().toISOString(); saveUsers();
      return redirect(res, '/', sessionCookie(req, email));
    }

    // --- everything below needs a signed-in person ---
    const me = whoIs(req);
    if (!me) {
      if (p.startsWith('/api/')) return json(res, 401, { error: 'Sign in again.' });
      return html(res, 200, pages.login('', ''));
    }
    const role = users[me].role;
    const framed = (file, active) => html(res, 200, shell.fill(fs.readFileSync(file, 'utf8').replace('/*XLSX_READ*/', () => XLSX_READ).replace('/*INSIGHT_SHEETS*/[]', () => JSON.stringify(audience.SHEETS)), active, { name: users[me].name || me, role }, STAGE_LABEL));

    if (p === '/' || p === '/index.html') {
      const page=fs.readFileSync(PAGE_FILE,'utf8').replace('/*V5_HOME*/',()=>fs.readFileSync(path.join(__dirname,'v5-home.js'),'utf8')).replace('/*XLSX_READ*/',()=>XLSX_READ);
      return html(res,200,shell.fill(page,'overview',{name:users[me].name||me,role},STAGE_LABEL));
    }
    if (p === '/people') return framed(ADMIN_FILE, 'people');
    if (p === '/api/me') return json(res, 200, { email: me, name: users[me].name || '', role });
    if (p === '/api/v5') return await scenarioApi(req,res,me,role,url);
    if (p === '/api/measurement') return measurementApi(req, res, role, (name, n) => loadedFile(me, name, n + ' weekly reports loaded'));
    if (p === '/portfolio') return html(res, 200, require('./portfolio/page')(false, stage5, sha(me).slice(0,16), { name: users[me].name || me, role }, url.searchParams.get('view') || 'multi'));
    if (p === '/media') return framed(MEDIA_PAGE, 'media');
    if (p === '/content') return framed(CONTENT_PAGE, 'content');
    if (p === '/audience') return framed(AUDIENCE_PAGE, 'audience');

    // --- load files: one place for every prepared file; each kind still goes through its own loader ---
    if (p === '/load' || p === '/api/loads') {
      const may = ['admin', 'editor'].includes(role);
      if (p === '/load') return may ? framed(LOAD_PAGE, 'load') : redirect(res, '/');
      return may ? json(res, 200, { role, loads: loads() }) : json(res, 403, { error: 'Only editors and admins can load files.' });
    }

    // --- companion: what it found, what it learned, and disagreements to settle ---
    if (p === '/companion') return framed(COMPANION_PAGE, 'companion');
    if ((p === '/api/companion/ask' || p === '/api/companion/instruct') && m === 'POST') {
      const d = await body(req) || {};
      return json(res, 200, p.endsWith('ask') ? companion.answer(me, role, String(d.q ?? '').slice(0, 300)) : companion.preview(me, role, String(d.text ?? '').slice(0, 300)));
    }
    if (p === '/api/companion') {
      if (m === 'GET') return json(res, 200, url.searchParams.has('brief') ? companion.brief(me, role) : { ...companion.view(me, role), role, ...(role === 'viewer' ? {} : { topics: companion.topics(), others: companion.others(me) }) });
      if (m !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
      const no = companion.act(me, role, await body(req) || {});
      return no ? json(res, no.code, { error: no.error }) : json(res, 200, { ok: true });
    }

    // --- audience insights: load a workbook ---
    if (p === '/api/audience/load') {
      if (m !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
      if (!['admin', 'editor'].includes(role)) return json(res, 403, { error: 'Only editors and admins can load audience insights.' });
      const d = await body(req) || {};
      let plan;
      try { plan = audience.planLoad(store.docs, audience.fromWorkbook(d.sheets)); } catch (e) { return json(res, 400, { error: e.message }); }
      const same = JSON.stringify({ ...store.docs[audience.DOC]?.data, at: 0 }) === JSON.stringify({ ...plan.data, at: 0 });
      if (d.apply) { put(audience.DOC, plan.data, me, 'loaded from a workbook'); loadedFile(me, d.name, 'insights loaded'); }
      return json(res, 200, { found: plan.found, kept: plan.kept, same, applied: !!d.apply });
    }

    // --- content calendar: load a workbook, and the creative of a post ---
    if (p.startsWith('/creative/') && (m === 'GET' || m === 'HEAD')) {
      const id = p.slice(10), d = store.docs['library/' + id];
      return creatives.serve(req, res, id, d && d.data, { ...SEC_HEADERS, 'Content-Security-Policy': "default-src 'none'; sandbox" }) || send(res, 404, 'This file is no longer here.');
    }
    if (p === '/api/content/load' || p === '/api/content/creative') {
      if (!['admin', 'editor'].includes(role)) return json(res, 403, { error: 'Only editors and admins can change the content calendar.' });
      if (p === '/api/content/load' && m === 'POST') {
        const d = await body(req) || {};
        let plan;
        try { plan = content.planLoad(store.docs, content.fromWorkbook(d.sheets)); } catch (e) { return json(res, 400, { error: e.message }); }
        if (d.apply) {
          for (const r of plan.rows) put(r.path, r.after, me, 'loaded from a workbook');
          put(content.GUIDE, plan.guide, me, 'loaded from a workbook');
          loadedFile(me, d.name, plan.counts.new + ' new, ' + plan.counts.changed + ' changed posts');
        }
        return json(res, 200, { counts: plan.counts, applied: !!d.apply });
      }
      const postPath = 'posts/' + (url.searchParams.get('post') || ''), post = () => store.docs[postPath] && store.docs[postPath].data;
      if (!PATH_RE.test(postPath) || !post()) return json(res, 404, { error: 'This post is no longer in the calendar.' });
      if (m === 'PUT') {
        let f;
        try { f = await creatives.receive(req); } catch (e) { if (!e.code || typeof e.code !== 'number') throw e; res.setHeader('Connection', 'close'); return json(res, e.code, { error: e.message }); }
        const x = post();
        if (!x) { creatives.remove(f.id); return json(res, 404, { error: 'This post is no longer in the calendar.' }); }
        // A new file on the same post is the next version; the one before stays in the library, retired.
        const before = x.asset && store.docs['library/' + x.asset] && store.docs['library/' + x.asset].data;
        const item = { name: x.name, fmt: x.fmt === 'Carousel' ? 'Carousel' : f.fmt, cut: f.fmt === 'Video' ? 'Full' : '', init: x.init || '', ch: x.ch.split(/\s*\+\s*/).filter(Boolean), stt: 'Ready for review', live: x.date.slice(0, 7), url: '', note: '', file: String(url.searchParams.get('name') || '').replace(/[\x00-\x1f<>]/g, '').slice(0, 200), size: f.size, added: new Date().toISOString().slice(0, 10), up: { type: f.type }, post: postPath.slice(6), ver: String((+(before && before.ver) || 0) + 1).padStart(2, '0'), ...(x.brand === 'Both' ? {} : { brand: x.brand.toLowerCase() }) };
        put('library/' + f.id, item, me, 'creative uploaded');
        if (before) put('library/' + x.asset, { ...before, stt: 'Retired' }, me, 'replaced by a new version');
        put(postPath, { ...x, asset: f.id }, me, 'creative uploaded');
        return json(res, 200, { post: post(), id: f.id, item });
      }
      return json(res, 405, { error: 'Method not allowed.' });
    }
    if (p === '/media-data.json') {
      // Browsers keep a copy but check it each time (ETag), so a rebuilt data file shows straight after a deploy
      const tag = '"' + fs.statSync(MEDIA_DATA).mtimeMs.toString(36) + '"', cc = { 'Cache-Control': 'private, no-cache', ETag: tag };
      if (req.headers['if-none-match'] === tag) { res.writeHead(304, cc); return res.end(); }
      const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
      if (gz) { mediaGz = mediaGz || zlib.gzipSync(fs.readFileSync(MEDIA_DATA)); return send(res, 200, mediaGz, 'application/json; charset=utf-8', { ...cc, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' }); }
      return send(res, 200, fs.readFileSync(MEDIA_DATA), 'application/json; charset=utf-8', cc);
    }

    if (p === '/api/changes' && m === 'GET') {
      const since = Math.max(0, +url.searchParams.get('since') || 0), changes = [];
      for (const [k, d] of Object.entries(store.docs)) if (d.rev > since) changes.push({ path: k, rev: d.rev, data: d.data, updatedAt: d.updatedAt, by: d.by || '' });
      return json(res, 200, { rev: store.rev, changes });
    }
    if (p.startsWith('/api/doc/')) {
      const docPath = decodeURIComponent(p.slice(9));
      if (!PATH_RE.test(docPath)) return json(res, 400, { error: 'Bad path.' });
      if (m === 'GET') { const d = store.docs[docPath]; return json(res, 200, d && d.data ? d : { data: null }); }
      if (role === 'viewer') return json(res, 403, { error: 'You can view but not change plans.' });
      if (docPath.startsWith(v5.prefix)) return json(res,403,{error:'Save a new scenario version through the portfolio.'});
      if (docPath === audience.DOC) return json(res, 403, { error: 'Audience insights are changed by loading a workbook on that page.' });
      if (docPath === CLOSE_DOC) return json(res, 403, { error: 'Month close is changed from the Month close tab only.' });
      if (m === 'PUT') {
        const d = await body(req); if (!d) return json(res, 400, { error: 'Expected an object.' });
        const no = role === 'finance' && financeBlock(docPath, d); if (no) return json(res, 403, { error: no });
        if (docPath.startsWith('posts/')) {
          let post; try { post = content.clean(d, store.docs[docPath] && store.docs[docPath].data); } catch (e) { return json(res, 400, { error: e.message }); }
          return json(res, 200, { rev: put(docPath, post, me), data: post });
        }
        if (docPath === watch.DOC) {
          let rules; try { rules = watch.clean(d); } catch (e) { return json(res, 400, { error: e.message }); }
          return json(res, 200, { rev: put(docPath, rules, me), data: rules });
        }
        return json(res, 200, { rev: put(docPath, d, me) });
      }
      if (m === 'DELETE') {
        const no = role === 'finance' && financeBlock(docPath, null); if (no) return json(res, 403, { error: no });
        if (docPath.startsWith('library/')) { // its uploaded file goes too, and the post that used it needs a new one
          const id = docPath.slice(8);
          creatives.remove(id);
          for (const [k, x] of Object.entries(store.docs)) if (k.startsWith('posts/') && x.data && x.data.asset === id) { const { asset, ...rest } = x.data; put(k, rest, me, 'creative removed'); }
        }
        return json(res, 200, { rev: put(docPath, null, me) });
      }
      return json(res, 405, { error: 'Method not allowed.' });
    }
    // ---------- month close ----------
    if (p === '/api/close' && m === 'POST') {
      if (role === 'viewer') return json(res, 403, { error: 'You can view but not change plans.' });
      const d = await body(req) || {}, r = closeAction(d, me, role);
      if (r.error) return json(res, r.code || 400, { error: r.error });
      return json(res, 200, r);
    }
    // ---------- automatic actuals (Windsor.ai and Freshsales) ----------
    if (p === '/api/sync' && m === 'GET') return json(res, 200, { configured: sync.configured(), busy: sync.busy(), role });
    if (p === '/api/sync/run' && m === 'POST') {
      if (role === 'viewer') return json(res, 403, { error: 'You can view but not change plans.' });
      const c = sync.configured(); if (!c.windsor && !c.freshsales) return json(res, 400, { error: 'No keys are set in Railway yet.' });
      sync.run('refreshed by ' + me).catch(e => console.error('Sync failed', e.message));
      return json(res, 202, { started: true });
    }
    if (p === '/api/sync/fsmeta' && m === 'GET') {
      if (role === 'viewer') return json(res, 403, { error: 'Only editors can set this up.' });
      if (!sync.configured().freshsales) return json(res, 400, { error: 'FRESHSALES_DOMAIN and FRESHSALES_API_KEY are not set in Railway.' });
      try { return json(res, 200, await sync.fsMeta()); } catch (e) { return json(res, 502, { error: String(e.message || e).slice(0, 300) }); }
    }
    if (p === '/api/export' && m === 'GET') {
      const out = {};
      for (const [k, d] of Object.entries(store.docs)) if (d.data) out[k] = d.data;
      return send(res, 200, JSON.stringify(out, null, 1), 'application/json; charset=utf-8', { 'Content-Disposition': 'attachment; filename="planner-export.json"' });
    }
    if (p === '/api/password' && m === 'POST') {
      const d = await body(req) || {};
      if (throttled(ipOf(req), me)) return json(res, 429, { error: 'Too many tries. Wait 15 minutes.' });
      if (!checkPw(users[me], String(d.current || ''))) { failed(ipOf(req), me); return json(res, 400, { error: 'Your current password is wrong.' }); }
      const bad = pwProblem(String(d.password || '')); if (bad) return json(res, 400, { error: bad });
      setPw(users[me], String(d.password)); saveUsers();
      return send(res, 200, JSON.stringify({ ok: true }), 'application/json; charset=utf-8', { 'Set-Cookie': sessionCookie(req, me) });
    }

    // --- history (admins only) ---
    if (p === '/history') return isAdmin(me) ? framed(HIST_PAGE, 'history') : redirect(res, '/');
    if (p.startsWith('/api/history')) {
      if (!isAdmin(me)) return json(res, 403, { error: 'Only admins can see history.' });
      const hist = readHistory(), firstAt = hist.reduce((m, e) => (!m || e.at < m ? e.at : m), null);
      const tooEarly = t => firstAt && t < firstAt ? 'History starts on ' + firstAt + '. Pick a later time.' : '';
      if (p === '/api/history' && m === 'GET') {
        const before = +url.searchParams.get('before') || Infinity, limit = Math.min(500, +url.searchParams.get('limit') || 100);
        const prev = {}, rows = [];
        for (const e of hist) { rows.push({ rev: e.rev, at: e.at, by: e.by, note: e.note || '', ...summary(e.path, e.data || prev[e.path]), change: e.note === 'starting point' ? 'starting point' : e.data == null ? 'deleted' : prev[e.path] == null ? 'created' : 'changed' }); prev[e.path] = e.data; }
        const list = rows.filter(r => r.rev < before).reverse().slice(0, limit);
        return json(res, 200, { changes: list, more: rows.filter(r => r.rev < before).length > limit, first: firstAt });
      }
      if (p === '/api/history/at' && m === 'GET') {
        const t = toIso(url.searchParams.get('t'));
        if (!t) return json(res, 400, { error: 'Pick a date and time.' });
        if (tooEarly(t)) return json(res, 400, { error: tooEarly(t), firstAt });
        const then = stateAt(hist, t), paths = new Set([...Object.keys(then), ...Object.keys(store.docs)]), diff = [];
        for (const k of paths) {
          const a = then[k] == null ? null : then[k], b = store.docs[k] ? store.docs[k].data : null;
          if (a == null && b == null) continue;
          diff.push({ then: a == null ? null : summary(k, a), now: b == null ? null : summary(k, b), same: JSON.stringify(a) === JSON.stringify(b), path: k, kind: kindOf(k) });
        }
        diff.sort((x, y) => (x.kind + (x.then || x.now).label).localeCompare(y.kind + (y.then || y.now).label));
        return json(res, 200, { at: t, diff, changed: diff.filter(d => !d.same).length });
      }
      if (p === '/api/history/audit' && m === 'GET') {
        const limit = Math.min(1000, +url.searchParams.get('limit') || 200), all = readAudit().reverse();
        return json(res, 200, { events: all.slice(0, limit), more: all.length > limit });
      }
      if (p === '/api/history/restore' && m === 'POST') {
        const d = await body(req) || {}, reason = reasonOf(d);
        // checked before anything is written; the admin check above runs again on this request
        if (d.rev) {
          const e = hist.find(x => x.rev === +d.rev);
          if (!e) return json(res, 404, { error: 'Change not found.' });
          if (e.by !== me && reason.length < 5) return json(res, 400, { error: 'Give a reason (5+ characters) to undo someone else\'s change.' });
        } else if (reason.length < 5) return json(res, 400, { error: 'Give a reason (5+ characters) for this restore.' });
        fs.copyFileSync(DATA_FILE, path.join(DATA_DIR, 'before-restore-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json'));
        const olds = fs.readdirSync(DATA_DIR).filter(f => f.startsWith('before-restore-')).sort();
        while (olds.length > 20) fs.unlinkSync(path.join(DATA_DIR, olds.shift()));
        if (d.rev) { // undo one change: put that document back as it was just before it
          const e = hist.find(x => x.rev === +d.rev);
          if (!e) return json(res, 404, { error: 'Change not found.' });
          let before = null; for (const x of hist) { if (x.rev >= e.rev) break; if (x.path === e.path) before = x.data; }
          const n = restoreTo({ [e.path]: before }, [e.path], me, 'undo of change ' + e.rev + (reason ? ': ' + reason : ''));
          const label = labelOf(e.path, before || e.data);
          audit({ by: me, action: 'undo', target: label, result: n ? 'undone' : 'already matched', detail: 'change ' + e.rev + ' by ' + (e.by || 'unknown'), ...(reason ? { reason } : {}) });
          return json(res, 200, { restored: n, label });
        }
        const t = toIso(d.t);
        if (!t) return json(res, 400, { error: 'Pick a date and time.' });
        if (tooEarly(t)) return json(res, 400, { error: tooEarly(t) });
        const then = stateAt(hist, t), paths = d.path ? [String(d.path)] : [...new Set([...Object.keys(then), ...Object.keys(store.docs)])];
        if (paths.some(x => !PATH_RE.test(x))) return json(res, 400, { error: 'Bad path.' });
        const n = restoreTo(then, paths, me, 'restored to ' + t + ': ' + reason);
        audit({ by: me, action: d.path ? 'restore item' : 'restore all', target: d.path ? labelOf(d.path, then[d.path] || (store.docs[d.path] && store.docs[d.path].data)) : 'all plans and settings', result: n + ' item' + (n === 1 ? '' : 's') + ' restored', detail: 'to ' + t, reason });
        return json(res, 200, { restored: n });
      }
      if (p === '/api/history/import' && m === 'POST') {
        const d = await body(req) || {};
        const plan = planImport(d.items);
        if (plan.error) return json(res, 400, { error: plan.error });
        if (plan.asks.length) { if (d.apply) return json(res, 400, { error: 'Pick a plan for every item first.' }); }
        const out = plan.rows.map(r => ({ action: r.action, path: r.path, before: r.before ? summary(r.path, r.before) : null, after: summary(r.path, r.after), same: JSON.stringify(r.before) === JSON.stringify(r.after) }));
        if (!d.apply) return json(res, 200, { preview: out, asks: plan.asks, plans: plan.plans });
        fs.copyFileSync(DATA_FILE, path.join(DATA_DIR, 'before-restore-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json'));
        const note = 'import' + (d.name ? ': ' + String(d.name).slice(0, 80) : '');
        let n = 0; for (const r of plan.rows) if (JSON.stringify(r.before) !== JSON.stringify(r.after)) { put(r.path, r.after, me, note); n++; }
        audit({ by: me, action: 'import', target: d.name ? String(d.name).slice(0, 80) : 'import file', result: n + ' item' + (n === 1 ? '' : 's') + ' changed' });
        return json(res, 200, { imported: n, preview: out });
      }
      return json(res, 405, { error: 'Method not allowed.' });
    }

    // --- people (admins only) ---
    if (p === '/api/users' || p.startsWith('/api/users/')) {
      if (!isAdmin(me)) return json(res, 403, { error: 'Only admins can manage people.' });
      if (p === '/api/users' && m === 'GET') return json(res, 200, { users: Object.entries(users).map(([e, u]) => publicUser(e, u)).sort((a, b) => a.email.localeCompare(b.email)) });
      if (p === '/api/users' && m === 'POST') {
        const d = await body(req) || {}, email = String(d.email || '').trim().toLowerCase(), role = ROLES.includes(d.role) ? d.role : 'editor';
        if (!EMAIL_RE.test(email)) return json(res, 400, { error: 'Enter a valid email.' });
        if (users[email]) return json(res, 400, { error: 'That person is already on the list.' });
        users[email] = { name: String(d.name || '').trim().slice(0, 80), role, sv: 1, created: new Date().toISOString(), addedBy: me };
        const t = newLink(users[email]); saveUsers();
        audit({ by: me, action: 'person added', target: email, result: 'added as ' + ROLE_NAME[role] + ', set-up link issued (7 days)' });
        return json(res, 200, { user: publicUser(email, users[email]), link: linkUrl(req, t) });
      }
      const email = decodeURIComponent(p.slice(11).replace(/\/link$/, '')), u = users[email];
      if (!u) return json(res, 404, { error: 'No such person.' });
      const fixed = ADMIN_EMAILS.includes(email);
      if (p.endsWith('/link') && m === 'POST') {
        if (u.disabled) return json(res, 400, { error: 'Turn access back on first.' });
        const had = !!u.hash, t = newLink(u); saveUsers();
        audit({ by: me, action: had ? 'reset link issued' : 'set-up link issued', target: email, result: 'new link (7 days), older links stop working' });
        return json(res, 200, { user: publicUser(email, u), link: linkUrl(req, t) });
      }
      if (m === 'PATCH') {
        const d = await body(req) || {};
        if (fixed && ((d.role && d.role !== 'admin') || d.disabled)) return json(res, 400, { error: 'This admin is set in Railway (ADMIN_EMAILS) and stays an admin.' });
        if (email === me && ((d.role && d.role !== 'admin') || d.disabled)) return json(res, 400, { error: 'You cannot remove your own admin access.' });
        const losesAdmin = isAdmin(email) && ((d.role && d.role !== 'admin') || d.disabled === true);
        if (losesAdmin && activeAdmins().length < 2) return json(res, 400, { error: 'This is the last active admin. Make someone else an admin first.' });
        const ev = [];
        if (d.role && ROLES.includes(d.role) && d.role !== u.role) { ev.push({ action: 'role changed', result: ROLE_NAME[u.role] + ' to ' + ROLE_NAME[d.role] }); u.role = d.role; }
        if (typeof d.name === 'string' && d.name.trim().slice(0, 80) !== (u.name || '')) { ev.push({ action: 'name changed', result: 'now ' + (d.name.trim().slice(0, 80) || '(no name)') }); u.name = d.name.trim().slice(0, 80); }
        if (typeof d.disabled === 'boolean' && d.disabled !== !!u.disabled) {
          ev.push({ action: d.disabled ? 'access off' : 'access on', result: d.disabled ? 'signed out everywhere, pending link cancelled' : 'can sign in again' });
          u.disabled = d.disabled; u.sv = (u.sv || 0) + 1; if (d.disabled) delete u.link;
        }
        saveUsers();
        for (const e of ev) audit({ by: me, target: email, ...e });
        return json(res, 200, { user: publicUser(email, u) });
      }
      if (m === 'DELETE') {
        if (fixed || email === me) return json(res, 400, { error: 'You cannot remove this admin.' });
        if (isAdmin(email) && activeAdmins().length < 2) return json(res, 400, { error: 'This is the last active admin. Make someone else an admin first.' });
        const was = ROLE_NAME[u.role];
        delete users[email]; saveUsers();
        audit({ by: me, action: 'person removed', target: email, result: 'removed (was ' + was + '), signed out, link cancelled; their past changes stay in History' });
        return json(res, 200, { ok: true });
      }
      return json(res, 405, { error: 'Method not allowed.' });
    }

    return send(res, 404, 'Not found');
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, e.message === 'too large' ? 413 : 500, { error: e.message === 'too large' ? 'Too large.' : 'Server error.' });
  }
});

mergeVersions();
const sync = syncMod.create({ put, get: p => (store.docs[p] && store.docs[p].data) || null });
if(!stage5)sync.schedule();
companion = companionMod.create({ file: path.join(DATA_DIR, 'companion.json'), history: HIST_FILE, store: () => store, users: () => users, audit, put });
companion.schedule();
server.listen(PORT, () => console.log('Marketing planner on port', PORT, 'data in', DATA_DIR, '|', Object.keys(users).length, 'people'));
function shutdown() { clearTimeout(timer); try { saveStoreNow(); } catch (e) { console.error(e); } process.exit(0); }
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
// Set CHECK_CONNECTIONS to a completed week's Monday to test the V5 sources once at start. Results go to the log only.
if (stage5 && process.env.CHECK_CONNECTIONS) require('./portfolio/providers').checkConnections(process.env.CHECK_CONNECTIONS);
