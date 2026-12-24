'use strict';
// Reads what someone typed: which days, which initiative, brand, person or channel, and which kind of thing.
// Plain word lists, no AI. Ask and Instruct share it, so the same words mean the same thing in both.
const { MON, isDate, addDays, addMonths, daysTo, day, month, groupBy } = require('./companion-text');

const plain = s => String(s ?? '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/(^|\s)'([^']{2,})'(?=[\s?.,!;]|$)/g, '$1"$2"').replace(/\s+/g, ' ').trim();
const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fourteen: 14, thirty: 30 };
const count = w => WORDS[String(w).toLowerCase()] ?? +w;
const NUM = '(\\d{1,3}|' + Object.keys(WORDS).join('|') + ')';
const M = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*', monthNo = w => MON.findIndex(m => m.toLowerCase() === w.slice(0, 3).toLowerCase()) + 1;
const pad = n => String(n).padStart(2, '0'), endOf = m => addDays(addMonths(m, 1) + '-01', -1), wide = m => ({ from: m + '-01', to: endOf(m), label: 'in ' + month(m) });
// A month or day without a year is the one closest to now, looking three months back and nine ahead.
const yearFor = (mm, t) => { const y = +t.slice(0, 4), m0 = t.slice(0, 7); return [y - 1, y, y + 1].find(n => n + '-' + pad(mm) >= addMonths(m0, -3)); };

// The days a sentence is about: { from, to, label }, or null when it names none.
function period(q, t) {
  const s = plain(q).toLowerCase().replace(new RegExp('\\b(\\d{1,2}) ?(?:to|and|-|\u2013) ?(\\d{1,2}) ' + M + '\\b', 'g'), '$1 $3 to $2 $3'), wd = (new Date(t).getUTCDay() + 6) % 7, mon = addDays(t, -wd), days = [];
  for (const m of s.matchAll(new RegExp('\\b(\\d{4}-\\d\\d-\\d\\d)\\b|\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ' + M + '\\b(?: (\\d{4}))?', 'g'))) {
    const d = m[1] || (m[4] || yearFor(monthNo(m[3]), t)) + '-' + pad(monthNo(m[3])) + '-' + pad(m[2]);
    if (isDate(d) && new Date(d).toISOString().slice(0, 10) === d) days.push(d);
  }
  if (days.length > 1) { days.sort(); return { from: days[0], to: days.at(-1), label: 'from ' + day(days[0]) + ' to ' + day(days.at(-1)) }; }
  if (days.length) {
    if (/\b(before|until|by)\b/.test(s)) return { from: t, to: days[0], label: 'up to ' + day(days[0]) };
    if (/\b(after|since)\b/.test(s)) return { from: days[0], to: addDays(days[0], 90), label: 'in the 90 days from ' + day(days[0]) };
    return { from: days[0], to: days[0], label: 'on ' + day(days[0]) };
  }
  let m;
  if (/\btoday\b/.test(s)) return { from: t, to: t, label: 'today' };
  if (/\btomorrow\b/.test(s)) return { from: addDays(t, 1), to: addDays(t, 1), label: 'tomorrow' };
  if ((m = new RegExp('\\b(?:next|coming|within|in the next) ' + NUM + ' (day|week|month)s?\\b').exec(s))) { const n = count(m[1]) * { day: 1, week: 7, month: 30 }[m[2]]; return { from: t, to: addDays(t, n), label: 'in the next ' + n + ' days' }; }
  if (/\bthis week\b/.test(s)) return { from: mon, to: addDays(mon, 6), label: 'this week' };
  if (/\bnext week\b/.test(s)) return { from: addDays(mon, 7), to: addDays(mon, 13), label: 'next week' };
  if (/\blast week\b/.test(s)) return { from: addDays(mon, -7), to: addDays(mon, -1), label: 'last week' };
  if ((m = /\b(this|next|last) month\b/.exec(s))) return wide(addMonths(t.slice(0, 7), { this: 0, next: 1, last: -1 }[m[1]]));
  if ((m = /\b(this|next|last) year\b/.exec(s))) { const y = +t.slice(0, 4) + { this: 0, next: 1, last: -1 }[m[1]]; return { from: y + '-01-01', to: y + '-12-31', label: 'in ' + y }; }
  if ((m = /\b(this|next|last) quarter\b/.exec(s))) { const a = addMonths(t.slice(0, 5) + pad(Math.floor((+t.slice(5, 7) - 1) / 3) * 3 + 1), { this: 0, next: 3, last: -3 }[m[1]]), b = addMonths(a, 2); return { from: a + '-01', to: endOf(b), label: 'from ' + month(a) + ' to ' + month(b) }; }
  // Names of months; "may" and "march" only where they cannot be verbs.
  const ms = [...s.matchAll(new RegExp('\\b(?:(in|during|for|of|until|by|from|to|and|through|before) )?' + M.replace('[a-z]*', '(?:uary|ruary|ch|il|e|y|ust|t|tember|ober|ember)?') + '\\b(?: (\\d{4}))?', 'g'))].filter(x => x[1] || x[3] || !/^(may|mar)$/.test(x[2])).map(x => (x[3] || yearFor(monthNo(x[2]), t)) + '-' + pad(monthNo(x[2])));
  if (ms.length > 1) { ms.sort(); return { from: ms[0] + '-01', to: endOf(ms.at(-1)), label: 'from ' + month(ms[0]) + ' to ' + month(ms.at(-1)) }; }
  return ms.length ? wide(ms[0]) : null;
}

const CHANNEL = { WhatsApp: /whats ?app/i, email: /e-?mails?/i, website: /website|landing page|web page/i, TikTok: /tik ?tok/i, Meta: /\bmeta\b/i, Facebook: /facebook/i, Instagram: /instagram/i, Google: /google|\bpmax\b/i, YouTube: /youtube/i, LinkedIn: /linkedin/i, PR: /\bpr\b|press release/i };
const channel = s => Object.keys(CHANNEL).find(c => CHANNEL[c].test(s)) || '';
const brand = s => { const w = /wetility/i.test(s), v = /versofy/i.test(s); return w === v ? '' : w ? 'wetility' : 'versofy'; };
const isBrand = (b, want) => !want || String(b || '').toLowerCase() === want || b === 'Both';

const DULL = new Set('a an and the of in on for to is it its by or be at as with from per how what when who which where why do does did can this that our we us my me i you all any are was has have not new next more most over case current date dates launch launches launched pilot campaign campaigns project test tests plan plans planned initiative tbc draft proposed budget option follow follows gate gates marketing one up out bill case time week month year post posts task tasks due start end cost spend spent sales target model'.split(' '));
const stem = w => w.length > 3 ? w.replace(/s$/, '') : w;
const tokens = s => plain(s).toLowerCase().replace(/'s\b/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(stem);
// The initiatives a sentence names, by the words that set a name apart from the others. inits: Map of initiatives.
function initiatives(q, inits) {
  const said = new Set(tokens(q)), phrase = ' ' + tokens(q).join(' ') + ' ', names = new Map([...inits].map(([id, x]) => [id, [...new Set(tokens(x.name))].filter(w => !DULL.has(w))])), df = new Map();
  for (const ws of names.values()) for (const w of ws) df.set(w, (df.get(w) || 0) + 1);
  const score = [...names].map(([id, ws]) => {
    const hit = ws.filter(w => said.has(w)), own = hit.filter(w => !/^(wetility|versofy)$/.test(w) && !CHANNEL.website.test(w)), full = tokens(inits.get(id).name).slice(0, 2).join(' ');
    // A name can be made of ordinary words: together, in that order, they are the name.
    const whole = full.includes(' ') && phrase.includes(' ' + full + ' ') ? 1 : 0;
    return [id, own.length || whole ? hit.reduce((n, w) => n + 1 / df.get(w), 0) + whole : 0];
  }).filter(x => x[1] >= 0.3), top = Math.max(0, ...score.map(x => x[1]));
  return score.filter(x => x[1] > top - 0.01).map(x => x[0]);
}

// Everything in the planner with a date: posts, tasks, gates, first and last days, and content checks.
function agenda(docs, inits, gatesOf) {
  const out = [], plan = (id, x, go) => ({ init: id, brand: x.brand, hidden: !!x.hidden, plan: x.name, href: '/?tab=initiatives&init=' + encodeURIComponent(id) + (go ? '&go=' + encodeURIComponent(go) : '') });
  for (const [k, d] of Object.entries(docs)) if (k.startsWith('posts/') && d.data && isDate(d.data.date)) { const p = d.data; out.push({ id: k, what: 'post', date: p.date, name: p.name, brand: p.brand, ch: p.ch || '', owner: p.owner || '', aud: p.aud || '', open: !['Live', 'Done'].includes(p.status), init: p.init || '', post: p, href: '/content?post=' + k.slice(6) }); }
  for (const [id, x] of inits) {
    if (!isDate(x.launch)) continue;
    out.push({ id: id + ':launch', what: 'launch', date: x.launch, name: x.name + ' starts', owner: '', ch: '', open: true, ...plan(id, x) });
    if (isDate(x.end)) out.push({ id: id + ':end', what: 'end', date: x.end, name: x.name + ' ends', owner: '', ch: '', open: true, ...plan(id, x) });
    for (const i of Array.isArray(x.items) ? x.items : []) if (i?.t) out.push({ id: id + ':' + i.id, what: 'task', date: addDays(x.launch, +i.off || 0), name: String(i.t), owner: [...new Set([i.o, i.p && docs['partners/' + i.p]?.data?.name].filter(Boolean))].join(', '), ch: channel(i.t), open: i.s !== 'Done', ...plan(id, x, 'work|') });
    if (x.gates) for (const g of gatesOf(x)) out.push({ id: id + ':g' + g.id, what: 'gate', date: addDays(x.launch, +g.off || 0), name: g.name + ' for ' + x.name, owner: '', ch: '', open: g.s === 'Pending', ...plan(id, x, 'gates|gd-' + g.id) });
  }
  (docs['settings/content']?.data?.checks || []).forEach((c, i) => { if (isDate(c?.date)) out.push({ id: 'check:' + i + c.what, what: 'check', date: c.date, name: 'Check: ' + c.what, owner: '', ch: '', brand: '', open: !c.done, href: '/content' }); });
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}
// Which of those a sentence asks for; empty means all.
const KINDS = { post: /\bposts?\b|\bgo(?:es|ing)? (?:out|live)\b|\bcontent\b/i, task: /\btasks?\b|\bwork\b|\bto do\b/i, gate: /\bgates?\b|\breviews?\b/i, launch: /\blaunch(?:es|ing)?\b|\bstart(?:s|ing)?\b/i, end: /\bends?\b|\bending\b|\bfinish(?:es)?\b/i, check: /\bcontent checks?\b/i };
const kinds = s => Object.keys(KINDS).filter(k => KINDS[k].test(s));

// Words that say what kind of answer is wanted. Any other word is the subject, and an answer has to be about it.
const COMMON = new Set(tokens(`a an the and or of in on for to is it its be by at as with from per how what when who which where why do does did can could should would will may might must this that these those there here our we us my mine me i you your they them their he she all any are was were has have had not no yes new next more most over up out about into get got give show tell list see find know look please going go goes happen happening happened come coming still also just now current currently today tomorrow yesterday week weeks month months year years quarter day days last ago until before after since within during between through
  january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec
  post posts content task tasks work item items thing things gate gates review reviews launch launches launching start starts starting end ends ending finish finishes check checks plan plans planned planning schedule scheduled deadline deadlines due overdue late behind missed upcoming calendar live date dates open done everything anything something
  who owner owners own nobody unassigned without assigned responsible working doing run running campaign campaigns initiative initiatives project projects brand brands channel channels marketing companion planner
  budget budgets spend spent spending cost costs money much many amount total left remain remaining so far actual actuals sale sales sell sold target targets install installs signed lead leads result results perform performing performance number figure rand
  clash clashes conflict overlap wrong problem problems error errors gap gaps issue issues risk risks missing improve improvement idea ideas attention need needs decision decisions first important`));
const subject = q => tokens(q).filter(w => w.length > 1 && !COMMON.has(w) && !/^\d+(st|nd|rd|th)?$/.test(w));

module.exports = { subject, plain, NUM, count, period, channel, CHANNEL, brand, isBrand, initiatives, agenda, kinds, tokens, daysTo, groupBy };
