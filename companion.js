'use strict';
// The Companion: reviews the planner by itself, learns what is normal here and what people find useful,
// and helps people agree when they pull a plan in different directions. It never changes a plan.
// What it looks for is in companion-review.js. Its memory is companion.json on the volume.
const fs = require('node:fs');
const { review, growthList, facts, fields, labelOf, show, RULES, LIMITS, CLOSE_DAY, has, hash, addDays, daysTo } = require('./companion-review');
const { CHECKS } = require('./companion-growth');
const watch = require('./companion-watch');
const planMath = require('./plan-math');
const { ask } = require('./companion-ask');
const { understand, follow } = require('./companion-instruct');

const DAY = 864e5, LOOK_BACK = 14 * DAY, HOUR = 36e5, SLIP_MS = 10 * 60e3;
const WRITERS = ['admin', 'editor', 'finance'];
const BECAUSE = { small: 'Too small to matter', known: 'We know, and it is fine', wrong: 'Not a problem here' };
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const text = (v, n) => String(v ?? '').replace(/[\x00-\x08\x0b-\x1f]/g, '').trim().slice(0, n);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const person = by => /@/.test(by || ''); // the seed, the daily sync and the system are not people

// ---------- reading History as it grows ----------
// Keeps only what the checks need: who last changed what, choices changed in the last 90 days, when work was
// finished and when actuals came in.
function reader(file) {
  let at = 0, rest = Buffer.alloc(0), h;
  const fresh = () => { at = 0; rest = Buffer.alloc(0); h = { was: new Map(), moves: new Map(), hands: new Map(), done: new Map(), actuals: new Map() }; };
  fresh();
  function take(e) {
    const old = h.was.get(e.path), d = e.data, now = Date.parse(e.at), start = e.note === 'starting point';
    h.was.set(e.path, d);
    if (person(e.by) && !start) h.hands.set(e.path + '|' + e.by, now);
    if (!old || !d || start) return;
    const a = fields(e.path, old), b = fields(e.path, d);
    if (person(e.by) && !/^restored to /.test(e.note || '')) for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (String(a[k] ?? '') !== String(b[k] ?? '')) {
      const id = e.path + '|' + k, list = h.moves.get(id) || [], last = list.at(-1);
      const beside = Object.keys({ ...old, ...d }).some(x => x !== k && x !== 'updated' && x !== 'spendShape' && x !== 'salesShape' && !same(old[x], d[x]) && !(k.startsWith('gate:') && x === 'gates') && !(k.startsWith('cap:') && x === 'caps'));
      // Typing saves as it goes, so changes in a row by one person are one change.
      if (last?.by === e.by) { last.to = b[k]; last.at = now; last.beside = beside; } else list.push({ by: e.by, at: now, from: a[k], to: b[k], beside, note: e.note || '' });
      h.moves.set(id, list.filter(m => String(m.from ?? '') !== String(m.to ?? '')).slice(-20));
    }
    if (e.path.startsWith('initiatives/')) {
      const was = new Map((old.items || []).map(i => [i.id, i.s]));
      for (const i of d.items || []) if (i.s === 'Done' && was.has(i.id) && was.get(i.id) !== 'Done' && d.launch) { try { h.done.set(e.path + i.id, daysTo(addDays(d.launch, +i.off || 0), e.at.slice(0, 10))); } catch { /* no launch date yet */ } }
      for (const [m, v] of Object.entries(d.act || {})) if (has(v?.s) && !has(old.act?.[m]?.s) && !h.actuals.has(m)) { const next = m.slice(5) === '12' ? +m.slice(0, 4) + 1 + '-01-01' : m.slice(0, 5) + String(+m.slice(5) + 1).padStart(2, '0') + '-01'; h.actuals.set(m, daysTo(next, e.at.slice(0, 10)) + 1); }
    }
  }
  return function read() {
    let size = 0; try { size = fs.statSync(file).size; } catch { return h; }
    if (size < at) fresh();
    if (size > at) {
      const fd = fs.openSync(file, 'r'), buf = Buffer.alloc(size - at);
      try { fs.readSync(fd, buf, 0, buf.length, at); } finally { fs.closeSync(fd); }
      at = size;
      const all = Buffer.concat([rest, buf]), end = all.lastIndexOf(10) + 1; // a line still being written waits for the next read
      rest = all.subarray(end);
      for (const l of all.subarray(0, end).toString('utf8').split('\n')) { if (!l) continue; let e; try { e = JSON.parse(l); } catch { continue; } take(e); }
    }
    return h;
  };
}

// ---------- learning ----------
// Worked out afresh each time from the results and the feedback, so it can always be explained and undone.
function learn({ docs, h, feedback, reset = {} }) {
  const out = { limits: { ...LIMITS }, quiet: [], closeDay: CLOSE_DAY, slip: null, notes: [] };
  const note = (id, t, from, on = true) => out.notes.push({ id, text: t, from, on });
  const math = require('./plan-math')(docs), off = [];
  for (const x of math.st.inits.values()) { if (x.hidden || !x.act) continue; let pl; try { pl = math.planFor(x); } catch { continue; } for (const [m, a] of Object.entries(x.act)) if (has(a?.s) && pl.spend[m] > 0) off.push(Math.abs(+a.s / pl.spend[m] - 1)); }
  if (off.length >= 6 && !reset['normal:spend']) {
    const v = clamp(median(off) * 1.5, 0.1, 0.5); out.limits.spend = v;
    note('normal:spend', 'Monthly spend is usually within ' + Math.round(median(off) * 100) + '% of plan here, so I speak up from ' + Math.round(v * 100) + '%.', off.length + ' months of actual spend');
  } else note('', 'What a normal gap between planned and actual spend is. Until then I speak up from 15%.', off.length + ' of 6 months of actuals so far', false);
  const days = [...h.actuals.values()].filter(d => d > 0 && d <= 45);
  if (days.length >= 3 && !reset['normal:close']) {
    out.closeDay = clamp(median(days) + 2, 3, 28);
    note('normal:close', 'Actuals usually arrive around day ' + median(days) + ' of the next month, so I ask for them after day ' + out.closeDay + '.', days.length + ' months');
  } else note('', 'When actuals usually arrive. Until then I ask after day ' + CLOSE_DAY + '.', days.length + ' of 3 months so far', false);
  const late = [...h.done.values()];
  if (late.length >= 8 && !reset['normal:slip']) {
    out.slip = { v: median(late), n: late.length };
    note('normal:slip', out.slip.v > 0 ? 'Work usually finishes ' + out.slip.v + ' days after its due date.' : 'Work usually finishes on time.', late.length + ' finished tasks');
  } else note('', 'How early or late work usually finishes.', late.length + ' of 8 finished tasks so far', false);
  // One person's click is an opinion. Two people, or three findings, change it for everyone.
  for (const rule of Object.keys(RULES)) for (const why of ['small', 'wrong']) {
    const f = feedback.filter(x => x.rule === rule && x.why === why && x.at > (reset[why + ':' + rule] || ''));
    const ids = new Set(f.map(x => x.id)).size, who = new Set(f.map(x => x.by)).size;
    if (who < 2 && ids < 3) continue;
    const from = 'feedback from ' + who + (who === 1 ? ' person on ' : ' people on ') + ids + (ids === 1 ? ' finding' : ' findings');
    if (why === 'small' && LIMITS[rule]) {
      const top = Math.max(...f.map(x => x.size || 0)), v = clamp(top * 1.1, out.limits[rule], LIMITS[rule] * 3);
      if (v > out.limits[rule]) { out.limits[rule] = v; note('small:' + rule, RULES[rule][1] + ': I now speak up only from ' + (rule === 'slip' ? Math.round(v) + ' days' : Math.round(v * 100) + '%') + '.', from); }
    } else if (['gap', 'improve'].includes(RULES[rule][0]) && !out.quiet.includes(rule)) { out.quiet.push(rule); note(why + ':' + rule, RULES[rule][1] + ': I no longer raise this.', from); }
  }
  return out;
}

// ---------- people pulling in different directions ----------
// The last change of a choice put back what someone else had just changed, or the same two people keep changing it.
function clashes(h, docs, now) {
  const found = [];
  for (const [id, all] of h.moves) {
    const cut = id.lastIndexOf('|'), path = id.slice(0, cut), field = id.slice(cut + 1), d = docs[path]?.data;
    const list = all.filter(m => m.at > now - LOOK_BACK), b = list.at(-1), a = list.at(-2);
    if (!d || !a || !b || a.by === b.by) continue;
    const undone = String(b.to ?? '') === String(a.from ?? ''), again = list.length > 2 && list.at(-3).by === b.by;
    if (!undone && !again) continue;
    if (String(fields(path, d)[field] ?? '') !== String(b.to ?? '')) continue; // a sync or restore has moved it since
    // A save soon after that also changed other things was probably made from an old copy of the page.
    found.push({ path, field, a, b, slip: undone && !again && (b.at - a.at < SLIP_MS && b.beside || b.note === 'loaded from a workbook'), at: b.at });
  }
  return found;
}

// ---------- the service ----------
function create({ file, history, store, users, audit, put, now = () => Date.now() }) {
  const read = reader(history);
  const blank = { feedback: [], aside: {}, later: {}, first: {}, done: [], cases: [], reset: {}, seen: {}, growth: {}, told: [], missed: [] };
  let s; try { s = { ...blank, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch (e) { if (e.code !== 'ENOENT') { console.error('Companion memory could not be read, starting again:', e.message); try { fs.copyFileSync(file, file + '.bad'); } catch { /* nothing to keep */ } } s = { ...blank }; }
  let last = null, timer = null;
  const save = () => { fs.writeFileSync(file + '.tmp', JSON.stringify(s)); fs.renameSync(file + '.tmp', file); };
  const iso = () => new Date(now()).toISOString();
  const people = () => users(), name = e => people()[e]?.name || e, active = e => Object.hasOwn(people(), e) && !people()[e].disabled;
  const who = list => list.length < 2 ? list.map(name).join('') : list.slice(0, -1).map(name).join(', ') + ' and ' + name(list.at(-1));

  // Everyone whose agreement is needed and who still has access.
  const needs = c => c.need.filter(active);
  function settle(c, by) {
    const all = needs(c).map(e => c.positions[e]);
    if (!all.length && !by) return;
    if (!by && (all.some(p => !p) || new Set(all.map(p => String(p.value).trim().toLowerCase())).size > 1)) return;
    c.status = 'agreed'; c.agreed = { value: by ? by.value : all[0].value, at: iso(), by: by ? [by.who] : needs(c), ...(by ? { reason: by.reason } : {}) };
    delete c.asked; c.matched = false;
    c.log.push({ at: c.agreed.at, by: by?.who || '', text: (by ? 'Settled by ' + name(by.who) : 'Everyone agreed') + ': ' + show(c.field, c.agreed.value) + (by ? '. ' + by.reason : '') });
  }
  function open(path, field, from) {
    const id = hash(path + '|' + field), old = s.cases.find(c => c.id === id);
    if (old?.status === 'open') return old;
    const c = { id, path, field, label: labelOf(path, field, store().docs[path]?.data), status: 'open', at: iso(), need: [], positions: {}, log: old ? [...old.log].slice(-40) : [], ...from };
    s.cases = s.cases.filter(x => x.id !== id); s.cases.push(c);
    return c;
  }

  function run() {
    const docs = store().docs, h = read(), t = now(), slips = [];
    for (const x of clashes(h, docs, t)) {
      const { a, b } = x, id = hash(x.path + '|' + x.field), old = s.cases.find(c => c.id === id), when = new Date(x.at).toISOString();
      if (x.slip) { slips.push(x); continue; }
      if (old && (old.seenAt || 0) >= x.at || old?.status === 'agreed') continue; // already raised, or watched by the agreement checks
      const c = open(x.path, x.field, {});
      c.seenAt = x.at;
      for (const m of [a, b]) { if (!c.need.includes(m.by)) c.need.push(m.by); if (!c.positions[m.by] || c.positions[m.by].guess) c.positions[m.by] = { value: m.to, reason: /^undo of change \d+: /.test(m.note) ? m.note.replace(/^undo of change \d+: /, '') : '', at: new Date(m.at).toISOString(), guess: true }; }
      c.log.push({ at: when, by: '', text: name(a.by) + ' changed it to ' + show(x.field, a.to) + ', then ' + name(b.by) + ' changed it to ' + show(x.field, b.to) + '.' });
    }
    for (const c of s.cases) if (c.status === 'agreed' && c.path && !c.matched) { const d = docs[c.path]?.data; if (d && String(fields(c.path, d)[c.field]) === String(c.agreed.value)) c.matched = true; }
    const learned = learn({ docs, h, feedback: s.feedback, reset: s.reset });
    const list = review({ docs, now: t, learned, cases: s.cases, said: s.growth }).filter(f => !learned.quiet.includes(f.rule));
    for (const x of slips) {
      const post = x.path.startsWith('posts/'), cap = x.path === 'settings/caps', d = docs[x.path].data;
      list.push({ id: 'overwritten:' + hash(x.path + x.field), rule: 'overwritten', kind: 'error', mark: String(x.at), path: x.path, page: post ? 'content' : cap ? 'budgets' : 'initiatives', href: post ? '/content?post=' + x.path.slice(6) : cap ? '/?tab=budgets' : '/?tab=initiatives', ...(post || cap ? {} : { sel: x.path.slice(12) }), raise: { path: x.path, field: x.field, people: [x.a.by, x.b.by] },
        title: 'A save by ' + name(x.b.by) + ' put back the ' + labelOf(x.path, x.field, d), why: name(x.a.by) + ' had changed it to ' + show(x.field, x.a.to) + '. It is ' + show(x.field, x.b.to) + ' again, probably by accident, because the save came from an older copy.', todo: 'Check which one is right. If you see it differently, raise it so you can agree.' });
    }
    // Remember when each finding appeared, and count the ones that were dealt with.
    const live = new Set(list.map(f => f.id));
    for (const f of list) s.first[f.id] ??= { at: iso(), title: f.title, rule: f.rule };
    for (const [id, f] of Object.entries(s.first)) if (!live.has(id)) {
      if (!learned.quiet.includes(f.rule) && !LIMITS[f.rule] && !s.aside[id]) s.done.push({ title: f.title, rule: f.rule, at: iso() });
      delete s.first[id]; delete s.aside[id];
    }
    s.done = s.done.slice(-100);
    // Set aside until it is about something else, or has grown by half.
    for (const f of list) { const a = s.aside[f.id]; if (a && (f.size != null && a.size != null ? f.size > a.size * 1.5 : a.mark !== f.mark)) delete s.aside[f.id]; }
    last = { at: iso(), rev: store().rev, list, learned, h, growth: growthList({ docs, now: t, learned, said: s.growth }) };
    save();
    return last;
  }
  // A run that fails must not take the planner down with it.
  const tryRun = () => { try { return run(); } catch (e) { console.error('Companion review failed', e); return last; } };
  const fresh = () => !last || last.rev !== store().rev || now() - Date.parse(last.at) > HOUR ? tryRun() : last;

  const RANK = { decide: 0, told: 0.5, error: 1, claim: 1, clash: 1, gap: 2, improve: 3 };
  const fixed = f => RULES[f.rule][0] === 'decide'; // stays until it is made; a warning can be accepted, also in its last week
  function view(me, role) {
    const r = fresh(); if (!r) return { at: null, items: [], aside: [], cases: [], growth: [], learned: [], done: [], watch: watch.read(), told: [], missed: [], needsYou: 0 };
    const t = iso(), mine = f => f.path && (r.h.hands.get(f.path + '|' + me) || 0) > now() - 90 * DAY, worth = {};
    for (const d of s.done) worth[d.rule] = (worth[d.rule] || 0) + 1; // checks people act on come first
    const items = [], aside = [];
    for (const f of r.list) {
      if (f.roles && !f.roles.includes(role) || f.not?.includes(me)) continue;
      const later = s.later[me]?.[f.id]; if (later && later > t) continue;
      const { not, roles, size, mark, sel, go, ...x } = f; if (sel) x.href += '&init=' + encodeURIComponent(sel) + (go ? '&go=' + encodeURIComponent(go) : ''); x.since = s.first[f.id]?.at || t; x.mine = !!mine(f); x.isNew = !!s.seen[me] && x.since > s.seen[me]; x.canSmall = !!LIMITS[f.rule]; x.canAside = !fixed(f);
      const a = s.aside[f.id]; if (a && !fixed(f)) aside.push({ ...x, asideBy: name(a.by), because: BECAUSE[a.why] }); else items.push(x);
    }
    const all = store().docs, math = planMath(all, now()), heed = follow(items, s.told, { docs: all, inits: math.st.inits, gatesOf: math.gatesOf, me, name: name(me), now: now(), moves: r.h.moves, who: name, show, labelOf });
    items.splice(0, items.length, ...heed.items, ...heed.extra.filter(f => !(s.later[me]?.[f.id] > t)).map(f => ({ ...f, isNew: !!s.seen[me] && f.since > s.seen[me] })));
    items.sort((a, b) => RANK[a.kind] - RANK[b.kind] || b.mine - a.mine || (worth[b.rule] || 0) - (worth[a.rule] || 0) || a.since.localeCompare(b.since));
    const docs = store().docs, cases = s.cases.map(c => {
      const need = needs(c), waiting = c.status === 'open' && need.includes(me) && (!c.positions[me] || c.positions[me].guess || need.some(e => e !== me && c.positions[e] && !c.positions[e].guess && c.positions[e].at > c.positions[me].at));
      const stuck = c.status === 'open' && (c.asked || Date.parse(c.at) < now() - 3 * DAY), judge = stuck && role === 'admin' && !need.includes(me);
      return { id: c.id, label: c.label, path: c.path, field: c.field, status: c.status, at: c.at, asked: !!c.asked, agreed: c.agreed && { ...c.agreed, text: show(c.field, c.agreed.value), by: who(c.agreed.by) }, in: need.includes(me), waiting, judge, stuck, who: who(need),
        value: c.path && docs[c.path]?.data ? fields(c.path, docs[c.path].data)[c.field] : undefined, now: c.path && docs[c.path]?.data ? show(c.field, fields(c.path, docs[c.path].data)[c.field]) : '', views: Object.entries(c.positions).map(([e, p]) => ({ name: name(e), me: e === me, need: need.includes(e), value: p.value, text: show(c.field, p.value), reason: p.reason, guess: !!p.guess, at: p.at })), ...(c.status === 'open' ? { facts: facts(c, docs, now(), s.cases.filter(o => o.status === 'open' && o.path === c.path).map(o => o.field)) } : {}), log: c.log.map(l => ({ at: l.at, text: l.text })) };
    }).sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || b.waiting - a.waiting || b.at.localeCompare(a.at));
    const signed = o => o && { ...o, by: name(o.by) };
    const growth = r.growth.map(g => ({ ...g, limit: signed(g.limit), go: signed(g.go), checks: g.checks.map(c => c.by ? signed(c) : c) }));
    return { at: r.at, items, aside, cases, growth, watch: watch.read(docs[watch.DOC]?.data), done: s.done.slice(-10).reverse(), told: toldTo(me, role), missed: WRITERS.includes(role) ? s.missed.slice(-20).reverse() : [], learned: r.learned.notes, needsYou: items.filter(f => ['decide', 'told'].includes(f.kind)).length + cases.filter(c => c.waiting || c.judge).length };
  }
  const brief = (me, role) => { const v = view(me, role); return { at: v.at, needsYou: v.needsYou, open: v.items.length, items: v.items.slice(0, 40), told: v.told, cases: v.cases.filter(c => c.waiting || c.judge).map(c => ({ id: c.id, label: c.label, who: c.who, judge: c.judge })) }; };

  // ---------- standing instructions ----------
  // Those of this person, and those someone gave for everyone. Wording rules live in settings/watch instead.
  const toldTo = (me, role) => s.told.filter(i => i.by === me || i.all).map(i => ({ id: i.id, text: i.text, means: i.means, all: i.all, on: i.on && !i.not?.includes(me), mine: i.by === me, by: name(i.by), edit: i.by === me || i.all && role === 'admin' }));
  const grasp = text => { const docs = store().docs; return understand(text, { docs, now: now(), inits: planMath(docs, now()).st.inits }); };
  // What someone typed, and what they may do with it. Nothing is saved here.
  function preview(me, role, text) {
    const u = grasp(text), rules = ['admin', 'editor'].includes(role);
    if (u.ok && u.only === 'all' && !rules) return { ok: false, text: 'That changes a rule for everyone, so an editor or admin has to give it.', tries: [] };
    return u.ok ? { ok: true, means: u.text, now: u.now || '', everyone: u.only === 'all' || !!u.all && u.wide && WRITERS.includes(role), choose: !!u.all && WRITERS.includes(role), only: u.only || '' } : u;
  }
  function instruct(me, role, d) {
    const said = text(d.text, 300), p = preview(me, role, said), u = p.ok && grasp(said); if (!p.ok) return err(400, p.text);
    const old = d.id ? s.told.find(i => i.id === d.id) : null;
    if (d.id && (!old || !(old.by === me || old.all && role === 'admin'))) return err(404, 'This instruction is no longer there.');
    if (u.only === 'all') {
      const w = watch.read(store().docs[watch.DOC]?.data);
      try { put(watch.DOC, watch.clean(u.kind === 'gap' ? { ...w, gap: u.do.gap } : { ...w, words: [...w.words, u.do] }), me, 'instruction to the Companion'); } catch (e) { return err(400, e.message); }
      if (old) s.told = s.told.filter(i => i !== old);
      return null;
    }
    const all = !!u.all && !!d.everyone && WRITERS.includes(role), by = old?.by || me;
    if (s.told.some(i => i !== old && i.by === by && i.kind === u.kind && i.all === all && same(i.do, u.do))) return err(409, 'You already asked for that. It is in the list below.');
    if (!old && s.told.filter(i => i.by === me).length >= 30) return err(400, 'Thirty instructions is the most one person can have. Delete one first.');
    const one = { id: old?.id || hash(me + said + iso()), by, at: old?.at || iso(), text: said, means: u.text, kind: u.kind, do: u.do, all, on: true };
    s.told = old ? s.told.map(i => i === old ? one : i) : [...s.told, one];
    if (all || old?.all) audit({ by: me, action: 'Companion instruction for everyone', target: said, result: u.text });
    return null;
  }

  const err = (code, error) => ({ code, error });
  // Returns null when done, or { code, error }.
  function act(me, role, d) {
    const what = String(d.action || ''), item = fresh()?.list.find(f => f.id === d.id), c = s.cases.find(x => x.id === d.id), writer = WRITERS.includes(role);
    if (what === 'seen') { s.seen[me] = iso(); save(); return null; }
    if (what === 'later') {
      const told = /^told:/.test(d.id) && view(me, role).items.find(f => f.id === d.id);
      if (!item && !told) return err(404, 'This has already been dealt with.');
      const mine = Object.fromEntries(Object.entries(s.later[me] || {}).filter(e => e[1] > iso()));
      s.later[me] = { ...mine, [(item || told).id]: new Date(now() + 7 * DAY).toISOString() }; save(); return null;
    }
    if (what === 'instruct') { const no = instruct(me, role, d); if (!no) { save(); last = null; } return no; }
    if (what === 'switch' || what === 'forget') {
      const i = s.told.find(x => x.id === d.id && (x.by === me || x.all)); if (!i) return err(404, 'This instruction is no longer there.');
      const own = i.by === me;
      if (what === 'forget') { if (i.by !== me && role !== 'admin') return err(403, 'Only ' + name(i.by) + ' or an admin can delete this. You can switch it off for yourself.'); s.told = s.told.filter(x => x !== i); }
      else if (own) { i.on = !!d.on; if (d.on) i.not = (i.not || []).filter(e => e !== me); }
      else { if (d.on && !i.on) return err(403, name(i.by) + ' switched this off for everyone.'); i.not = [...(i.not || []).filter(e => e !== me), ...(d.on ? [] : [me])]; }
      if (i.all && (what === 'forget' || own)) audit({ by: me, action: 'Companion instruction for everyone', target: i.text, result: what === 'forget' ? 'deleted' : d.on ? 'switched on' : 'switched off' });
      save(); return null;
    }
    if (!writer) return err(403, 'You can view this but not change it.');
    if (what === 'aside') {
      if (!item) return err(404, 'This has already been dealt with.');
      if (fixed(item)) return err(400, 'A decision stays here until it is made. You can hide it for a week.');
      if (!Object.hasOwn(BECAUSE, String(d.why)) || d.why === 'small' && !LIMITS[item.rule]) return err(400, 'Choose why.');
      s.aside[item.id] = { by: me, at: iso(), why: d.why, mark: item.mark, size: item.size };
      s.feedback = [...s.feedback.filter(f => !(f.id === item.id && f.by === me)), { by: me, at: iso(), id: item.id, rule: item.rule, why: d.why, size: item.size }].slice(-500);
    } else if (what === 'back') {
      if (!Object.hasOwn(s.aside, String(d.id))) return err(404, 'This is already back.');
      s.feedback = s.feedback.filter(f => f.id !== d.id); delete s.aside[d.id];
    } else if (what === 'reset') {
      const n = last?.learned.notes.find(x => x.id && x.id === d.id); if (!n) return err(404, 'This was already forgotten.');
      s.reset[n.id] = iso(); audit({ by: me, action: 'companion lesson forgotten', target: n.text, result: 'back to the starting rule' });
    } else if (what === 'raise') {
      const path = text(d.path, 100), field = text(d.field, 80), others = [...new Set((Array.isArray(d.people) ? d.people : []).map(e => String(e).toLowerCase()))].filter(e => e !== me && active(e)), reason = text(d.reason, 500);
      if (!others.length) return err(400, 'Choose who sees it differently.');
      if (others.length > 6) return err(400, 'Choose six people at most.');
      const doc = store().docs[path]?.data, topic = text(d.topic, 120), value = text(d.value, 160);
      if (field && !(doc && Object.hasOwn(fields(path, doc), field))) return err(400, 'Choose what you see differently.');
      if (!field && !topic) return err(400, 'Say what it is about.');
      const bad = checkValue(field, value); if (bad) return err(400, bad);
      const was = field && s.cases.find(x => x.id === hash(path + '|' + field) && x.status === 'open'); if (was) return err(409, 'This is already being discussed below.');
      const k = field ? open(path, field, {}) : open('', 'topic:' + hash(topic + iso()), { label: topic });
      k.need = [me, ...others]; k.positions[me] = { value, reason, at: iso() };
      const h = field && last?.h.moves.get(path + '|' + field); if (h?.length) k.seenAt = h.at(-1).at;
      k.log.push({ at: iso(), by: me, text: name(me) + ' raised this with ' + who(others) + '.' });
    } else if (what === 'view') {
      if (c?.status !== 'open') return err(404, 'This has already been settled.');
      const value = text(d.value, 160), bad = checkValue(c.field, value); if (bad) return err(400, bad);
      const p = c.positions[me], moved = !p || String(p.value) !== value;
      c.positions[me] = { value, reason: text(d.reason, 500) || (moved ? '' : p.reason), at: iso() };
      if (moved || p.guess) c.log.push({ at: iso(), by: me, text: name(me) + (moved ? (p ? ' moved to ' : ' said ') : ' stands by ') + show(c.field, value) + (d.reason ? ': ' + text(d.reason, 500) : '') + '.' });
      settle(c);
    } else if (what === 'ask') {
      if (c?.status !== 'open' || !needs(c).includes(me)) return err(404, 'This has already been settled.');
      if (!Object.keys(people()).some(e => active(e) && people()[e].role === 'admin' && !needs(c).includes(e))) return err(400, 'Every admin is part of this one, so you will have to agree on it together.');
      if (!c.asked) { c.asked = { by: me, at: iso() }; c.log.push({ at: iso(), by: me, text: name(me) + ' asked an admin to settle it.' }); }
    } else if (what === 'settle') {
      if (c?.status !== 'open') return err(404, 'This has already been settled.');
      if (role !== 'admin' || needs(c).includes(me)) return err(403, 'An admin who is not part of it settles this.');
      if (!c.asked && Date.parse(c.at) > now() - 3 * DAY) return err(400, 'Give them three days to agree first, unless they ask you to settle it.');
      const value = text(d.value, 160), reason = text(d.reason, 500), bad = checkValue(c.field, value); if (bad) return err(400, bad);
      if (reason.length < 5) return err(400, 'Give a reason (5+ characters), so everyone can follow it.');
      settle(c, { who: me, value, reason }); audit({ by: me, action: 'disagreement settled', target: c.label, result: show(c.field, value), reason });
    } else if (['limit', 'answer', 'go'].includes(what)) {
      const g = last?.growth.find(x => x.id === d.id); if (!g) return err(404, 'This initiative is not running any more.');
      const mine = Object.hasOwn(s.growth, g.id) ? s.growth[g.id] : {}, stamp = { by: me, at: iso() };
      if (what === 'limit') {
        const v = Number(d.value); if (!Number.isFinite(v) || v <= 0 || v > 1e9) return err(400, 'Use an amount above 0, without spaces.');
        s.growth[g.id] = { ...mine, limit: { v, ...stamp } }; audit({ by: me, action: 'cost per sale limit set', target: g.name, result: show('budget', v) });
      } else if (what === 'answer') {
        if (!CHECKS.includes(d.check) || typeof d.yes !== 'boolean') return err(400, 'Answer yes or no.');
        s.growth[g.id] = { ...mine, answers: { ...mine.answers, [d.check]: { yes: d.yes, ...stamp } } };
      } else {
        const reason = text(d.reason, 500);
        if (!g.step) return err(404, 'No budget increase is planned any more.');
        if (reason.length < 5) return err(400, 'Give a reason (5+ characters), so everyone can follow it.');
        s.growth[g.id] = { ...mine, go: { month: g.step.month, to: g.step.to, reason, ...stamp } }; audit({ by: me, action: 'budget increase approved with checks open', target: g.name, result: show('budget', g.step.to) + ' in ' + g.step.month, reason });
      }
    } else return err(400, 'Unknown action.');
    save(); last = null; // the next look takes it into account
    return null;
  }
  function checkValue(field, v) {
    if (!v) return 'Say what you think it should be.';
    if (field === 'budget' || field === 'target' || field?.startsWith('cap:')) return Number.isFinite(+v) && +v >= 0 ? '' : 'Use a number of 0 or more, without spaces.';
    if (['launch', 'end', 'date'].includes(field)) return /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) ? '' : 'Choose a date.';
    return '';
  }

  // Answers a question. One it cannot answer is kept without a name, so that the answer can be added.
  function answer(me, role, q) {
    const docs = store().docs, a = ask(q, { docs, now: now(), view: view(me, role), me: { name: name(me), role } }), said = text(q, 200);
    if (!a.ok && !a.instruct && said.length > 5 && !s.missed.some(x => x.q.toLowerCase() === said.toLowerCase())) { s.missed = [...s.missed, { q: said, at: iso() }].slice(-50); save(); }
    return a;
  }

  return {
    view, brief, act, preview, answer, run: tryRun,
    // The choices of one plan that can be raised, for the form.
    topics: () => Object.entries(store().docs).filter(([k, d]) => k.startsWith('initiatives/') && d.data && !d.data.hidden).map(([path, d]) => ({ path, name: d.data.name, fields: Object.entries(fields(path, d.data)).map(([field, v]) => ({ field, label: labelOf(path, field, d.data).replace(new RegExp(' (of|for) ' + String(d.data.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'), ''), value: v, text: show(field, v) })) })).sort((a, b) => String(a.name).localeCompare(String(b.name))),
    others: me => Object.entries(people()).filter(([e, u]) => e !== me && !u.disabled && WRITERS.includes(u.role)).map(([email, u]) => ({ email, name: u.name || email })).sort((a, b) => a.name.localeCompare(b.name)),
    // Something was saved: look again shortly, once, however many saves there are.
    changed() { if (!timer) { timer = setTimeout(() => { timer = null; tryRun(); }, 20e3); timer.unref(); } },
    schedule() { setTimeout(tryRun, 5e3).unref(); setInterval(tryRun, HOUR).unref(); },
  };
}
module.exports = { create, learn, clashes, reader, BECAUSE };
