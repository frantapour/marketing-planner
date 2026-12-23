'use strict';
// Content calendar: one document per post under posts/<id>, and the guidance around them
// (selling points, month themes, checks, key dates, rules) in settings/content.
const { randomUUID } = require('node:crypto');
const BRANDS = ['Wetility', 'Versofy', 'Both'];
const STATUS = ['Planned', 'In progress', 'Live', 'Done'];
const GUIDE = 'settings/content';
// Text fields of a post and the longest each may be. name is the headline.
const TEXT = { name: 160, usp: 160, worry: 160, msg: 1500, ch: 100, fmt: 60, cta: 100, aud: 120, need: 400, owner: 80, utm: 100, init: 64 };
const LABEL = { date: 'Date', brand: 'Brand', name: 'Headline', usp: 'USP', worry: 'Worry it answers', msg: 'What it says', ch: 'Channel', fmt: 'Format', cta: 'Button', aud: 'Audience', start: 'Start by', need: 'Check first', status: 'Status', owner: 'Owner', utm: 'utm_content' };

const iso = d => d.toISOString().slice(0, 10);
const isDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s)) && iso(new Date(s)) === s;
const text = v => String(v ?? '').replace(/[\x00-\x08\x0b-\x1f]/g, '').trim();
const low = v => text(v).toLowerCase().replace(/\s+/g, ' ');
const addDays = (s, n) => iso(new Date(Date.parse(s) + n * 864e5));

// Returns a post with known fields only, or throws an Error whose message can be shown.
// The creative is set by an upload only, so it is always taken from the saved post.
function clean(d, old) {
  const out = {};
  for (const [k, max] of Object.entries(TEXT)) {
    const v = text(d[k]);
    if (v.length > max) throw Error(LABEL[k] + ' is too long (' + max + ' characters at most).');
    out[k] = v;
  }
  if (!out.name) throw Error('Give the post a headline.');
  if (!isDate(d.date)) throw Error('Choose a date for "' + out.name + '".');
  if (d.start && !isDate(d.start)) throw Error('Check the start date of "' + out.name + '".');
  if (d.start && d.start > d.date) throw Error('"' + out.name + '" must start on or before the day it goes live.');
  const brand = BRANDS.find(b => low(b) === low(d.brand));
  if (!brand) throw Error('Choose Wetility, Versofy or Both for "' + out.name + '".');
  const status = d.status ? STATUS.find(s => low(s) === low(d.status)) : 'Planned';
  if (!status) throw Error('"' + text(d.status) + '" is not a status. Use ' + STATUS.join(', ') + '.');
  Object.assign(out, { date: d.date, start: d.start || '', brand, status });
  if (old?.asset) out.asset = old.asset;
  return out;
}

// ---------- the Excel workbook ----------
const sheetDate = v => typeof v === 'number' && v > 20000 && v < 90000 ? iso(new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5)) : isDate(text(v).slice(0, 10)) ? text(v).slice(0, 10) : '';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
// "Fri 26 Mar" and "By 19 Jan" carry no year: take the one where the weekday fits, near the posts.
function looseDate(v, from) {
  if (sheetDate(v)) return sheetDate(v);
  const m = /(?:\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\s+)?(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.exec(text(v));
  if (!m) return '';
  const y = +from.slice(0, 4), all = [y - 1, y, y + 1].map(n => new Date(Date.UTC(n, MONTHS.indexOf(m[3].toLowerCase()), +m[2])));
  const fit = m[1] ? all.filter(d => DAYS[d.getUTCDay()] === m[1].toLowerCase()) : all;
  const near = (fit.length ? fit : all).sort((a, b) => Math.abs(a - Date.parse(from)) - Math.abs(b - Date.parse(from)));
  return iso(near[0]);
}
// sheets: { name: rows }, as read from the file. Returns { posts, guide } or throws with the row to fix.
function fromWorkbook(sheets) {
  const rowsOf = name => (Array.isArray(sheets?.[name]) ? sheets[name] : []).filter(r => Array.isArray(r) && r.some(v => text(v)));
  const cal = rowsOf('Calendar'), head = (cal[0] || []).map(low);
  const at = Object.fromEntries(Object.entries(LABEL).map(([k, l]) => [k, head.indexOf(low(l))]));
  if (at.date < 0 || at.name < 0 || at.brand < 0) throw Error('This workbook has no Calendar sheet with Date, Brand and Headline columns.');
  if (cal.length > 1001) throw Error('Load at most 1,000 posts at once.');
  const posts = cal.slice(1).map((r, i) => {
    const d = {};
    for (const [k, c] of Object.entries(at)) if (c >= 0) d[k] = k === 'date' || k === 'start' ? sheetDate(r[c]) : text(r[c]);
    try { const p = clean(d); for (const k of Object.keys(p)) if (k !== 'status' && !(k in d)) delete p[k]; if (!d.status) delete p.status; return p; }
    catch (e) { throw Error('Calendar row ' + (i + 2) + ': ' + e.message); }
  });
  if (!posts.length) throw Error('The Calendar sheet has no posts.');
  const from = posts.map(p => p.date).sort()[0];
  const list = (name, fn) => rowsOf(name).slice(1, 101).map(r => fn(Array.from({ length: 5 }, (_, i) => text(r[i]).slice(0, 600)), r)).filter(Boolean);
  const guide = {
    usps: list('USPs', ([brand, usp, worry, say, source]) => usp && { brand, usp, worry, say, source }),
    months: list('Months', ([label, theme, wetility, versofy]) => {
      const n = MONTHS.indexOf(label.slice(0, 3).toLowerCase()) + 1, mm = '-' + String(n).padStart(2, '0');
      const m = n && posts.map(p => p.date.slice(0, 7)).find(k => k.endsWith(mm));
      return m && { m, theme, wetility, versofy };
    }),
    checks: list('Check first', ([when, what, action], r) => what && { when: sheetDate(r[0]) || when, date: looseDate(r[0], from), what, action, done: false }),
    dates: list('Key dates', ([when, what], r) => what && { when: sheetDate(r[0]) || when, date: looseDate(r[0], from), what }),
    rules: list('Rules', ([rule]) => rule),
  };
  return { posts, guide };
}

// The same post in the file and the planner: by utm_content, else by brand and headline.
const keys = p => [p.utm && 'u:' + low(p.utm), 'n:' + low(p.brand) + '|' + low(p.name)].filter(Boolean);
// Works out what loading the file would do. The file wins where it has a value; blanks keep what is in the planner.
function planLoad(docs, { posts, guide }) {
  const have = new Map(), rows = [], used = new Set();
  const saved = Object.entries(docs).filter(([k, d]) => k.startsWith('posts/') && d.data);
  for (const pick of [0, 1]) for (const [k, d] of saved) { const x = keys(d.data).at(pick ? -1 : 0); if (!have.has(x)) have.set(x, k); }
  for (const p of posts) {
    const path = keys(p).map(k => have.get(k)).find(k => k && !used.has(k)) || 'posts/' + randomUUID();
    const old = docs[path]?.data || null;
    used.add(path);
    const merged = { ...(old || {}) };
    for (const [k, v] of Object.entries(p)) if (v || !old) merged[k] = v;
    const after = clean(merged, old);
    rows.push({ path, after, what: !old ? 'new' : JSON.stringify(clean(old, old)) === JSON.stringify(after) ? 'same' : 'changed' });
  }
  const was = docs[GUIDE]?.data || {}, next = { ...was };
  for (const [k, v] of Object.entries(guide)) if (v.length) next[k] = v; // a sheet that is missing changes nothing
  if (guide.checks.length) next.checks = guide.checks.map(c => ({ ...c, done: !!was.checks?.find(o => o.what === c.what && o.action === c.action)?.done }));
  const n = w => rows.filter(r => r.what === w).length;
  return { rows, guide: next, counts: { new: n('new'), changed: n('changed'), same: n('same'), kept: saved.length - rows.filter(r => r.what !== 'new').length } };
}

// ---------- placements ----------
const SOCIAL = /^(meta|facebook|instagram|tiktok|reels|linkedin|x|creator page)$/i;
function channelOf(p) {
  if (SOCIAL.test(p)) return 'Paid social';
  if (/youtube/i.test(p)) return 'Online video';
  if (/search/i.test(p)) return 'Generic search';
  return p;
}
const formatOf = (post, item) => /^video\//.test(item?.up?.type || '') || /video|animation|reel/i.test(post.fmt) ? 'Video' : /static|carousel|image/i.test(post.fmt) || /^image\//.test(item?.up?.type || '') ? 'Still' : 'Text';
const routeOf = post => /vhome|geyser|switch it on|see your year/i.test(post.cta) ? 'App' : /talk to us|ask for|book a/i.test(post.cta) || /^whatsapp/i.test(post.ch) ? 'Chatbot' : 'Website';
// One starting point for the placement register per channel the post runs on.
// Territory, product, spend and delivery are left for the person: the calendar does not know them.
function placements(id, post, item, campaign) {
  const creative = post.utm || id, version = item?.ver || '01';
  const monday = addDays(post.date, -((new Date(post.date).getUTCDay() + 6) % 7));
  return post.ch.split(/\s*\+\s*/).filter(Boolean).map(ch => ({
    week: monday, start: post.date, end: addDays(monday, 6),
    flight: (creative + '-' + ch.toLowerCase().replace(/[^a-z0-9]+/g, '-') + (version === '01' ? '' : '-v' + version)).slice(0, 200),
    creative, version, format: formatOf(post, item), message: post.usp, role: 'USP', campaign,
    channel: channelOf(ch), publisher: ch, placement: /^reels$/i.test(ch) ? 'Reels' : '', route: routeOf(post), detail: post.fmt,
  }));
}
// Every post with a creative, for the Creatives page.
function ready(docs) {
  return Object.entries(docs).filter(([k, d]) => k.startsWith('posts/') && d.data?.asset && docs['library/' + d.data.asset]?.data).map(([k, d]) => {
    const id = k.slice(6), p = d.data, item = docs['library/' + p.asset].data;
    const campaign = docs['initiatives/' + p.init]?.data?.name || (p.brand === 'Both' ? 'Wetility and Versofy' : p.brand) + ' content ' + p.date.slice(0, 7);
    return { id, name: p.name, date: p.date, brand: p.brand, asset: p.asset, type: item.up?.type || '', places: placements(id, p, item, campaign) };
  }).sort((a, b) => a.date.localeCompare(b.date));
}

module.exports = { clean, fromWorkbook, planLoad, placements, ready, looseDate, GUIDE, STATUS, BRANDS };
