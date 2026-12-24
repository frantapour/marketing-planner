'use strict';
// Two things the Companion watches for before work goes out: wording that breaks the team's own rules,
// and campaigns that reach the same people, change a page during a test, or share an area.
// The wording rules, and campaigns that run outside the planner, are data in settings/watch. None are in this code.
const { randomUUID } = require('node:crypto');
const { MON, isDate, addDays, daysTo, day, some, many, and, groupBy, hash } = require('./companion-text');

const DOC = 'settings/watch', GAP = 3, SOON = 7;
const BRANDS = ['', 'Wetility', 'Versofy'], LEVELS = ['never', 'check'];
const text = (v, n) => String(v ?? '').replace(/[\x00-\x08\x0b-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const phrases = v => [...new Set((Array.isArray(v) ? v : String(v ?? '').split(/[;\n]/)).map(x => text(x, 80)).filter(x => /[\p{L}\p{N}]/u.test(x)))].slice(0, 40);
const idOf = v => /^[\w-]{1,40}$/.test(v || '') ? v : randomUUID().slice(0, 8);
function dates(d) {
  for (const k of ['from', 'to']) if (d[k] && !isDate(d[k])) throw Error('Check the dates.');
  if (d.from && d.to && d.to < d.from) throw Error('The last day is before the first day.');
  return { from: d.from || '', to: d.to || '' };
}
// A wording rule: words to look for, why, what to say instead, and words that make it fine in the same text.
function cleanWord(d) {
  const say = phrases(d?.say); if (!say.length) throw Error('Enter the words to look for.');
  if (!text(d.why, 300)) throw Error('Say why, so everyone can follow the rule.');
  return { id: idOf(d.id), say, ok: phrases(d.ok), why: text(d.why, 300), use: text(d.use, 300), brand: BRANDS.includes(d.brand) ? d.brand : '', level: LEVELS.includes(d.level) ? d.level : 'never', ...(d.off === true || d.off === 'on' ? { off: true } : {}), ...dates(d) };
}
// A campaign that runs outside the planner.
function cleanAway(d) {
  const name = text(d?.name, 120); if (!name) throw Error('Give the campaign a name.');
  const x = { id: idOf(d.id), name, brand: BRANDS.includes(d.brand) ? d.brand : '', ch: text(d.ch, 100), aud: text(d.aud, 200), area: text(d.area, 200), ...dates(d) };
  if (!x.from) throw Error('Enter the first day.');
  return x;
}
// What is saved, without anything half-typed: an import can put any shape here.
function read(d) {
  const all = (list, f) => (Array.isArray(list) ? list : []).slice(0, 200).flatMap(x => { try { return [f(x)]; } catch { return []; } });
  const gap = Number(d?.gap);
  return { words: all(d?.words, cleanWord), away: all(d?.away, cleanAway), gap: Number.isInteger(gap) && gap >= 1 && gap <= 30 ? gap : GAP };
}

// The same, but says what is wrong: used when someone saves.
function clean(d) {
  const gap = Number(d?.gap ?? GAP); if (!Number.isInteger(gap) || gap < 1 || gap > 30) throw Error('Use 1 to 30 days between messages.');
  if ([d?.words, d?.away].some(l => l && (!Array.isArray(l) || l.length > 200))) throw Error('Keep to 200 rules and 200 campaigns at most.');
  return { words: (d?.words || []).map(cleanWord), away: (d?.away || []).map(cleanAway), gap };
}

// ---------- wording ----------
const plain = s => String(s ?? '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ');
// Spaces also match a hyphen, and a * at the end matches any ending: guarantee* finds guaranteed.
const finder = p => new RegExp('(?<![\\p{L}\\p{N}])' + plain(p).replace(/\*$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[ -]+') + (/\*$/.test(p) ? '[\\p{L}]*' : '(?![\\p{L}\\p{N}])'), 'giu');
// "Do not say X" or "Remove X" is about the rule, not a breach of it.
const AGAINST = /(?:\b(?:not|never|don't|avoid|remove|replace|instead of|without|no longer|rather than|whether|stop|drop|take down)\b)[^.!?;:]{0,40}$/i;
function matcher(words) {
  const rules = words.filter(w => !w.off).map(w => ({ ...w, find: w.say.map(finder), clear: w.ok.map(finder) }));
  const test = (r, s) => { r.lastIndex = 0; return r.test(s); };
  // parts: the texts that are read together, such as a headline and what the post says.
  return (parts, brand, date) => rules.flatMap(w => {
    if (w.brand && brand !== 'Both' && brand && brand !== w.brand || w.from && date < w.from || w.to && date > w.to) return [];
    const list = parts.map(plain);
    if (w.clear.some(r => list.some(s => test(r, s)))) return [];
    for (const s of list) for (const r of w.find) for (const m of s.matchAll(r)) if (!AGAINST.test(s.slice(0, m.index))) return [{ w, said: m[0] }];
    return [];
  });
}

// ---------- who, where and when ----------
const DIRECT = /\b(e-?mail|whatsapp|sms|text message)s?\b/i, UNSIGNED = /\bunsigned|not signed|\bleads?\b|\bprospects?\b/i, SIGNED = /\bcustomers?\b|\binstalled\b|\bsurvey\b/i;
const who = s => UNSIGNED.test(s) ? 'leads' : /\bnew customers?\b/i.test(s) ? '' : SIGNED.test(s) ? 'customers' : '';
// Someone has already thought about who gets which.
const SPLIT = /instead of the main|not as well|more than one|nobody (from|on) the/i;
const CITY = { Johannesburg: [/johannesburg|\bjhb\b|sandton|soweto/i, 'Gauteng'], Tshwane: [/tshwane|pretoria|centurion/i, 'Gauteng'], Ekurhuleni: [/ekurhuleni|east rand/i, 'Gauteng'], 'Cape Town': [/cape town/i, 'the Western Cape'], Durban: [/durban|ethekwini/i, 'KwaZulu-Natal'], Gqeberha: [/gqeberha|port elizabeth|nelson mandela bay/i, 'the Eastern Cape'], Bloemfontein: [/bloemfontein|mangaung/i, 'the Free State'] };
const PROVINCE = { Gauteng: /gauteng/i, 'the Western Cape': /western cape/i, 'KwaZulu-Natal': /kwazulu|\bkzn\b/i, 'the Eastern Cape': /eastern cape/i, 'the Free State': /free state/i };
const places = s => [...Object.keys(CITY).filter(c => CITY[c][0].test(s)), ...Object.keys(PROVINCE).filter(p => PROVINCE[p].test(s))];
const brandOf = b => ({ wetility: 'Wetility', versofy: 'Versofy' })[String(b || '').toLowerCase()] || (b === 'Both' ? 'Both' : '');
const near = (a, b) => a === b || a === 'Both' || b === 'Both' || !a || !b;
// Tasks have one date, so a longer run is read from the words: "from 1 Feb", "runs to 21 Feb".
function dated(s, word, by) {
  const m = new RegExp('\\b' + word + ' (\\d{1,2}) (' + MON.join('|') + ')', 'i').exec(s); if (!m) return '';
  const y = +by.slice(0, 4), md = '-' + String(MON.findIndex(x => x.toLowerCase() === m[2].toLowerCase()) + 1).padStart(2, '0') + '-' + m[1].padStart(2, '0');
  const near = [y - 1, y, y + 1].map(n => n + md).filter(isDate).sort((a, b) => Math.abs(daysTo(a, by)) - Math.abs(daysTo(b, by)))[0];
  return near && Math.abs(daysTo(near, by)) < 180 ? near : '';
}
const PAGE = /\b((?:[A-Z][\w-]* ){0,3})(homepage|page)\b/;
const lower = s => s.replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase());
const quote = s => '"' + s + '"';

// inits: Map of initiatives. put(rule, key, finding) as in companion-review.js.
function watch({ docs, inits, t, put }) {
  const { words, away, gap } = read(docs[DOC]?.data), check = matcher(words);
  const post = ([k, p]) => ({ page: 'content', path: k, href: '/content?post=' + k.slice(6) }), plan = (id, go) => ({ page: 'initiatives', path: 'initiatives/' + id, href: '/?tab=initiatives', sel: id, go });
  const posts = Object.entries(docs).filter(([k, d]) => k.startsWith('posts/') && d.data && isDate(d.data.date) && d.data.date >= t && !['Live', 'Done'].includes(d.data.status) && !/^internal$/i.test(d.data.aud || '')).map(([k, d]) => [k, d.data]).sort((a, b) => a[1].date.localeCompare(b[1].date) || a[0].localeCompare(b[0]));
  // Hidden initiatives count too: hiding keeps them out of the totals, while the work is still being prepared.
  const plans = [...inits].filter(([, x]) => isDate(x.launch) && isDate(x.end) && x.end >= t);
  const tasks = plans.flatMap(([id, x]) => (Array.isArray(x.items) ? x.items : []).filter(i => i?.t && i.s !== 'Done').map(i => ({ id, x, i, t: String(i.t), date: addDays(x.launch, +i.off || 0) })));

  // Wording: everything one post or plan has to change is one finding; a claim to confirm lists where it is used.
  const confirm = new Map();
  const judge = (hits, at) => {
    for (const h of hits) if (h.w.level === 'check') confirm.set(h.w, [...(confirm.get(h.w) || []), { ...at, said: h.said }]);
    const no = hits.filter(h => h.w.level === 'never'); if (!no.length) return;
    const seen = new Map(no.map(h => [h.w.id, h])), soon = at.date && at.date <= addDays(t, SOON);
    put('claim', at.key, { ...at.open, ...(soon ? { kind: 'decide' } : {}), mark: no.map(h => h.w.id + h.said).join().toLowerCase(), title: at.name + ' says ' + and([...new Set(no.map(h => quote(h.said)))].slice(0, 3)), why: (at.date ? (at.where ? 'Due on ' : 'Goes out on ') + day(at.date) + '. ' : '') + (at.where ? 'In: ' + at.where + '. ' : '') + [...seen.values()].map(h => h.w.why).join(' '), todo: [...seen.values()].map(h => h.w.use).filter(Boolean).join(' ') || 'Change the wording.' });
  };
  for (const [k, p] of posts) judge(check([p.name, p.msg, p.cta], p.brand, p.date), { key: k, open: post([k, p]), name: quote(p.name), date: p.date });
  for (const [id, x] of plans) {
    const b = brandOf(x.brand), mine = tasks.filter(z => z.id === id), hits = [];
    for (const z of mine) for (const h of check([z.t], b, z.date < t ? t : z.date)) hits.push({ ...h, date: z.date, where: z.t, go: 'work|' });
    const aud = [x.audience, ...(Array.isArray(x.aud) ? x.aud : []).filter(a => a?.a === 'msg').flatMap(a => [a.v?.t, a.note])].filter(Boolean);
    for (const h of check(aud, b, x.launch < t ? t : x.launch)) hits.push({ ...h, where: 'Target audience', go: 'audience|' });
    if (!hits.length) continue;
    const first = hits.filter(h => h.w.level === 'never' && h.date).sort((a, c) => a.date.localeCompare(c.date))[0];
    judge(hits, { key: 'initiatives/' + id, open: plan(id, (first || hits[0]).go), name: x.name || 'An initiative', date: first?.date || '', where: some([...new Set(hits.filter(h => h.w.level === 'never').map(h => h.where))], 2) });
  }
  for (const [w, list] of confirm) {
    list.sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
    const at = [...new Map(list.map(z => [z.key, z])).values()], d = at[0].date;
    put('confirm', w.id, { ...at[0].open, mark: at.map(z => z.key + z.said).join().toLowerCase(), title: 'Confirm before use: ' + quote(at[0].said) + ' in ' + many(at.length, 'place'), why: w.why + ' Used in: ' + some(at.map(z => z.name.replace(/"/g, '') + (z.date ? ' (' + day(z.date) + ')' : ''))) + '.', todo: w.use || 'Confirm it, or change the wording.' });
  }

  // The same people: direct messages less than gap days apart, to the same group, from the same brand.
  const sends = [
    ...posts.filter(([, p]) => DIRECT.test(p.ch || '')).map(([k, p]) => ({ open: post([k, p]), key: k, name: p.name, brand: p.brand, from: p.date, to: p.date, who: who(p.aud || ''), split: SPLIT.test(p.need + ' ' + p.msg) })),
    ...tasks.filter(z => /^(send|run|launch|start)\b/i.test(z.t) && DIRECT.test(z.t)).map(z => ({ open: plan(z.id, 'work|'), key: z.id + z.i.id, name: z.t, brand: brandOf(z.x.brand), from: dated(z.t, 'from', z.date) || z.date, to: dated(z.t, '(?:runs )?to', z.date) || z.date, who: who(z.t) })),
    ...away.filter(a => DIRECT.test(a.ch)).map(a => ({ key: a.id, name: a.name + ' (outside the planner)', brand: a.brand, from: a.from, to: a.to || '9999-12-31', who: who(a.aud), away: true })),
  ].filter(s => s.who && s.to >= t).sort((a, b) => a.from.localeCompare(b.from) || a.key.localeCompare(b.key));
  const people = [];
  sends.forEach((a, i) => { for (const b of sends.slice(i + 1)) if (a.who === b.who && near(a.brand, b.brand) && !(a.away && b.away) && !(a.split && b.split) && b.from < (a.to > '9998' ? a.to : addDays(a.to, gap))) people.push([a, b]); });
  // One finding for a message and everything around it, not one for each pair.
  const used = new Set();
  for (const [a] of people) {
    if (used.has(a.key)) continue;
    const all = [a]; for (let i = 0; i < all.length; i++) for (const [p, q] of people) { const o = p === all[i] ? q : q === all[i] ? p : null; if (o && !all.includes(o) && !used.has(o.key)) all.push(o); }
    if (all.length < 2) continue;
    all.sort((x, y) => x.from.localeCompare(y.from)); all.forEach(x => used.add(x.key));
    const lead = all.find(x => !x.away && x.from >= t) || all.find(x => x.open), soon = lead.from <= addDays(t, SOON);
    const span = x => x.from === x.to ? day(x.from) : day(x.from) + (x.to > '9998' ? ', no end date' : ' to ' + day(x.to));
    put('people', hash(lead.key), { ...lead.open, ...(soon ? { kind: 'decide' } : {}), span: [all[0].from, all.map(x => x.to).sort().at(-1)], mark: all.map(x => x.key + x.from).join(), title: many(all.length, 'message') + ' may reach the same ' + (a.who === 'leads' ? 'unsigned leads' : 'customers') + ' close together', why: some(all.map(x => x.name + ' (' + span(x) + ')'), 5) + '. The planner has no names, so it cannot tell who is on more than one list.', todo: 'Compare the lists and take out anyone who is on more than one, or move one of them.' });
  }

  // The same page: website work for that brand while a test runs on one of its pages.
  const tests = tasks.filter(z => /\btest\b/i.test(z.t) && /^(launch|run|start)\b/i.test(z.t) && PAGE.test(z.t)).map(z => { const m = PAGE.exec(z.t), named = BRANDS.find(b => b && z.t.includes(b)); return { ...z, name: (m[1] + m[2]).trim(), brand: named || brandOf(z.x.brand), from: dated(z.t, 'from', z.date) || z.date, to: dated(z.t, '(?:runs )?to', z.date) || z.date }; }).filter(z => z.to >= t);
  for (const z of tests) {
    const work = posts.filter(([, p]) => /website|landing page/i.test(p.ch + ' ' + p.fmt) && near(p.brand, z.brand) && p.date >= z.from && p.date <= z.to);
    const twin = tests.filter(o => o !== z && o.name === z.name && o.from <= z.to && o.to >= z.from), list = [...work.map(([, p]) => p.name + ' (' + day(p.date) + ')'), ...twin.map(o => o.t)];
    if (list.length) put('page', z.id + z.i.id, { ...plan(z.id, 'work|'), span: [z.from, z.to], mark: list.join() + z.from + z.to, title: many(list.length, 'website change') + ' planned during the test on the ' + z.name, why: 'The test runs from ' + day(z.from) + ' to ' + day(z.to) + '. In that time: ' + some(list, 4) + '. A change to the page during a test spoils the result.', todo: 'Check that none of them changes this page. Move any that does to after ' + day(z.to) + '.' });
  }

  // The same area: only plans that name one, because always-on plans run everywhere.
  const local = [
    ...plans.filter(([, x]) => x.type !== 'bau').map(([id, x]) => ({ open: plan(id, 'audience|'), key: id, name: x.name + (x.hidden ? ' (hidden)' : ''), brand: brandOf(x.brand), from: x.launch, to: x.end, at: places([x.audience, ...(Array.isArray(x.aud) ? x.aud : []).filter(a => ['metro', 'prov', 'radius'].includes(a?.a) && a.pri !== 'excl').map(a => a.v?.t)].join(' ')) })),
    ...away.map(a => ({ key: a.id, name: a.name + ' (outside the planner)', brand: a.brand, from: a.from, to: a.to || '9999-12-31', at: places(a.area) })),
  ].filter(x => x.at.length && x.to >= t);
  const spots = new Map();
  for (const c of [...Object.keys(CITY), ...Object.keys(PROVINCE)]) {
    const inside = local.filter(x => x.at.includes(c)).filter((x, _, L) => L.some(o => o !== x && near(o.brand, x.brand) && o.from <= x.to && o.to >= x.from));
    if (inside.length > 1 && inside.some(x => x.open)) { const k = inside.map(x => x.key).join(); spots.set(k, { at: [...(spots.get(k)?.at || []), c], inside }); }
  }
  for (const [k, { at, inside }] of spots) {
    inside.sort((a, b) => a.from.localeCompare(b.from));
    const lead = inside.findLast(x => x.open);
    put('area', hash(at.join()), { ...lead.open, span: [inside[1].from, inside.map(x => x.to).sort().at(-2)], mark: k + inside.map(x => x.from + x.to).join(), title: many(inside.length, 'campaign') + ' run in ' + and(at) + ' at the same time', why: some(inside.map(x => x.name + ' (from ' + day(x.from) + (x.to > '9998' ? ', no end date' : ' to ' + day(x.to)) + ')'), 5) + '. Where they overlap you cannot tell which one brought a sale.', todo: 'Give each its own area or weeks, or agree that you will judge them together.' });
  }
}
// One phrase against the rules, for Ask. hits is null when there is no phrase to check.
function wording(docs, said, { brand, date }) {
  const words = read(docs[DOC]?.data).words.filter(w => !w.off);
  return { words, hits: said ? matcher(words)([said], brand, date) : null };
}
module.exports = { DOC, read, clean, watch, wording, phrases, matcher };
