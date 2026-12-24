'use strict';
// Ask Companion: answers a typed question from what the planner holds. No AI and no outside calls:
// the question is matched to the kinds of answer below, and when none fits it says so.
// Answer: { ok, text, items: [{ title, text, href, guide }], more, note, tries }
const { today, addMonths, isDate, addDays, day, month, num, rand, pct, has, some, many, and } = require('./companion-text');
const { plain, period, channel, CHANNEL, brand, isBrand, initiatives, agenda, kinds, tokens, subject } = require('./companion-read');
const watch = require('./companion-watch');
const planMath = require('./plan-math');
const { guidesFor, TERMS } = require('./ui/guides');
const { NAV, ADMIN } = require('./ui/shell');

const TRY = ['What is due this week?', 'What clashes in February?', 'Can we say "guaranteed savings"?', 'How much do we plan to spend next month?', 'What needs a decision from me?', 'How do I close a month?'];
const SHOW = 8;
const COMMAND = /^(please )?(move|set|change|add|delete|remove|cancel|update|send|create|increase|decrease|reduce|raise|lower|flag|warn|remind|stop|notify|alert|never|always|ignore|mute|keep|don't|do not|tell me (when|if|before)|let me know)\b/;
const ALSO = { import: 'load', upload: 'load', invite: 'person', user: 'person', restore: 'undo', revert: 'undo', supplier: 'partner' };
const BRAND = { wetility: 'Wetility', versofy: 'Versofy' };
const KIND = { post: 'Post', task: 'Task', gate: 'Gate', launch: 'Starts', end: 'Ends', check: 'Check' };
const pageOf = id => [...NAV, ADMIN].flatMap(g => g[1]).find(p => p[0] === id);
const cap = s => s.replace(/^./, c => c.toUpperCase());

// view: what the Companion shows this person (companion.js). me: { name, role }.
function ask(q0, { docs, now, view, me }) {
  const q = plain(q0).slice(0, 300), s = q.toLowerCase(), t = today(now), m0 = t.slice(0, 7);
  const m = planMath(docs, now), inits = m.st.inits, when = period(q, t), b = brand(q), ch = channel(q), named = initiatives(q, inits);
  const say = (text, items = [], note = '') => ({ ok: true, text, items: items.slice(0, SHOW), more: Math.max(0, items.length - SHOW), note });
  const chosen = named.length ? named.map(id => [id, inits.get(id)]) : [...inits].filter(([, x]) => !x.hidden && isBrand(x.brand, b));
  const about = named.length === 1 ? inits.get(named[0]).name : named.length ? named.length + ' initiatives' : b ? BRAND[b] : '', forWhat = about ? ' for ' + about : '';
  const open = (id, go) => '/?tab=initiatives&init=' + encodeURIComponent(id) + (go ? '&go=' + encodeURIComponent(go) : '');
  const finding = f => ({ title: f.title, text: f.todo, href: f.href });
  const mineOnly = /\b(my|mine|me|i)\b/.test(s), first = String(me.name || '').split(/[\s@]/)[0].toLowerCase();
  const scoped = list => list.filter(f => (!named.length || named.some(id => f.path === 'initiatives/' + id)) && (!b || !f.path || isBrand(docs[f.path]?.data?.brand, b)));

  // What the question is about, apart from the brand, channel and initiative already understood.
  const known = new Set([...named.flatMap(id => tokens(inits.get(id).name)), 'wetility', 'versofy', ...(ch ? tokens('whatsapp email mail website landing page tiktok tik tok meta facebook instagram google pmax youtube linkedin pr press release') : [])]);
  const topic = subject(q).filter(w => !known.has(w));
  const mentions = (text, words = topic) => { const ws = tokens(text); return words.every(w => ws.some(x => x === w || w.length > 4 && x.startsWith(w))); };

  if (/^(hi|hello|hey|thanks|thank you|good (morning|afternoon|evening))\b[ !.,]*$/.test(s)) return { ...say('Hello. Ask me anything about the plans, for example:'), tries: TRY };
  if (COMMAND.test(s)) return { ok: false, instruct: true, text: 'That is an instruction, not a question.', items: [], more: 0, note: '', tries: [] };
  // ---------- can we say this ----------
  if (/\b(can|may|could|should|are|am) (we|i|they)\b.*\b(say|use|write|claim|promise|call|allowed)\b|\bok(ay)? to (say|use|write|claim)\b|\bwording\b|\bwords? (should|must|can)/.test(s)) {
    const { words, hits } = watch.wording(docs, /"([^"]{2,200})"/.exec(q)?.[1] || /\b(?:say|write|claim|promise|use)(?: that)? (.{3,200}?)\??$/i.exec(q)?.[1] || '', { brand: BRAND[b] || '', date: when?.from || t });
    if (!words.length) return say('There are no wording rules yet, so I cannot tell.', [{ title: 'Wording rules', text: 'Add the words you do not use.', href: '/companion?tab=watch' }]);
    if (hits === null) return say('There are ' + many(words.length, 'wording rule') + '. Ask me about one phrase, such as: Can we say "' + words[0].say[0].replace('*', '') + '"?', [{ title: 'Wording rules', text: 'See and change them', href: '/companion?tab=watch' }]);
    if (!hits.length) return say('No wording rule is against it.', [], 'I check it against your ' + many(words.length, 'rule') + ' only. That is not legal approval.');
    const no = hits.some(h => h.w.level === 'never');
    return say(no ? 'No. A wording rule says not to use ' + and(hits.filter(h => h.w.level === 'never').map(h => '"' + h.said + '"')) + '.' : 'Only once it is confirmed.', hits.map(h => ({ title: h.w.why, text: [h.w.use, h.w.ok.length && 'It is fine when the text also says: ' + h.w.ok.join('; ') + '.'].filter(Boolean).join(' '), href: '/companion?tab=watch' })));
  }
  // ---------- how to, and what a word means ----------
  const how = /^(please )?(how (do|can|to|does|should)\b|where (do|can|is|are)\b|show me how|help me)/.test(s);
  if (how) {
    const said = new Set(tokens(q).map(w => ALSO[w] || w).filter(w => !/^(how|do|can|to|i|a|an|the|my|we|where|is|are|show|me|help|in|on|of|for|it|please|does|should|up|with|and|page|find|see)$/.test(w)));
    const near = (a, w) => a === w || Math.min(a.length, w.length) > 3 && (a.startsWith(w) || w.startsWith(a));
    const hit = (text, f) => { const ws = tokens(text); return [...said].filter(w => ws.some(x => near(x, w))).reduce((n, w) => n + f(w), 0); }, one = () => 1;
    // A word that few guides use says more about which one is meant.
    const guides = guidesFor(me.role), rare = w => 1 / Math.max(1, guides.filter(g => hit(g.title + ' ' + g.intro, x => x === w ? 1 : 0)).length);
    const found = guides.map(g => ({ g, n: hit(g.title, rare) + hit(g.intro, rare) / 2 + hit(g.steps.map(x => x.title).join(' '), rare) / 4 })).filter(x => x.n > 0.12).sort((a, z) => z.n - a.n).filter((x, _, L) => x.n > L[0].n * 0.6).slice(0, 3);
    const pages = [...NAV, ...(me.role === 'admin' ? [ADMIN] : [])].flatMap(g => g[1]).filter(p => hit(p[1], one) === [...new Set(tokens(p[1]))].filter(w => !/^(and|page)$/.test(w)).length).slice(0, 2);
    if (found.length || pages.length) return say(found.length ? 'This guide shows you, step by step' + (found.length > 1 ? '. The first is the closest:' : ':') : 'You will find it here:', [...found.map(({ g }) => ({ title: g.title, text: g.intro, href: pageOf(g.steps[0].page)?.[2] || '/', guide: g.id })), ...pages.map(p => ({ title: p[1], text: 'Open this page', href: p[2] }))]);
  }
  const term = /^(what (is|are|does)|define|explain|meaning of)\b/.test(s) && TERMS.find(([n]) => { const w = plain(n).toLowerCase(); return new RegExp('^(?:what (?:is|are|does)|define|explain|meaning of) (?:an? |the )?' + w.replace(/[^a-z0-9 ]/g, '.') + 's?(?: mean)?\\??$').test(s); });
  if (term) return say(term[0] + ': ' + term[1]);

  // ---------- things the Companion has already found ----------
  if (/\bclash|\bconflict|\boverlap|\bsame (people|area|page|audience)|\bcollid/.test(s)) {
    const list = scoped(view.items).filter(f => ['people', 'page', 'area'].includes(f.rule)).filter(f => !when || !f.span || f.span[0] <= when.to && f.span[1] >= when.from);
    return say(list.length ? many(list.length, 'possible clash', 'possible clashes') + (when ? ' ' + when.label : '') + forWhat + '.' : 'I see no clash' + (when ? ' ' + when.label : '') + forWhat + '.', list.map(f => ({ title: f.title, text: f.why, href: f.href })), 'I compare dates, brands, groups and areas. The planner holds no names, so I cannot compare recipient lists.');
  }
  if (/\bdisagree|\baligned?\b|\balignment\b/.test(s)) {
    const list = view.cases.filter(c => c.status === 'open');
    return say(list.length ? many(list.length, 'disagreement') + ' open.' : 'Nobody disagrees on a figure or date right now.', list.map(c => ({ title: cap(c.label), text: 'Between ' + c.who, href: '/companion?tab=align' })));
  }
  if (/\b(ready to|should we|can we) (grow|scale|spend more)|\bscal(e|ing)\b|\bweakest\b|\bcorner\b|\bholding .* back\b/.test(s)) {
    const list = view.growth.filter(g => !named.length || named.includes(g.id)).filter(g => named.length || isBrand(inits.get(g.id)?.brand, b));
    return say(list.length ? 'Where running initiatives stand:' : 'There are no results yet to say this' + forWhat + '.', list.map(g => ({ title: g.name + ': ' + (g.ready ? 'ready to grow' : g.weak ? g.weak.title.replace(/^./, c => c.toLowerCase()) : 'no corner is clearly behind'), text: g.weak ? g.weak.why : 'Still to answer: ' + (g.checks.filter(c => c.state !== 'yes').map(c => c.name.toLowerCase()).join(', ') || 'nothing') + '.', href: '/companion?tab=growth&init=' + encodeURIComponent(g.id) })));
  }
  if (/\bdecisions?\b|\bdecide\b|\bneeds? (me|you|us)\b|\bwaiting for (me|us)\b|\bapprov/.test(s)) {
    const list = scoped(view.items).filter(f => f.kind === 'decide'), cs = named.length ? [] : view.cases.filter(c => c.waiting || c.judge);
    return say(list.length + cs.length ? many(list.length + cs.length, 'thing needs', 'things need') + ' a decision' + forWhat + '.' : 'Nothing needs a decision' + forWhat + ' right now.', [...cs.map(c => ({ title: (c.judge ? 'Settle: ' : 'Agree on: ') + c.label, text: 'Between ' + c.who, href: '/companion?tab=align' })), ...list.map(finding)]);
  }

  // ---------- money and results ----------
  const months = when ? (() => { const a = []; for (let k = when.from.slice(0, 7); k <= when.to.slice(0, 7); k = addMonths(k, 1)) a.push(k); return a; })() : null;
  const money = /\bbudgets?\b|\bspen[dt](ing)?\b|\bcosts?\b|\bsales\b|\btargets?\b|\binstalls?\b|\bsigned\b|\bleads?\b|\bresults?\b|\bperform/.test(s) && !(/\bwho\b|\bposts?\b|\btasks?\b|\bemails?\b/.test(s));
  if (money) {
    const rows = [], tot = { p: 0, pq: 0, s: 0, q: 0, l: 0, sm: 0, b: 0, k: new Set() }, cost = /\bcosts? (per|of|for)\b|\bper sale\b|\bsales? costs?\b/.test(s), leads = /\bleads?\b/.test(s) && !cost, sold = /\bsales\b|\btargets?\b|\binstalls?\b|\bsigned\b/.test(s) && !cost;
    const upTo = !when && (cost || leads || /\b(so far|to date|spent|actual|results?|perform|did|was|were)\b/.test(s));
    for (const [id, x] of chosen) {
      if (!isDate(x.launch) || !isDate(x.end)) continue;
      let pl; try { pl = m.planFor(x); } catch { continue; }
      const ks = months || [...new Set([...Object.keys(pl.spend), ...Object.keys(x.act || {})])], sum = f => ks.reduce((n, k) => n + (+f(k) || 0), 0), act = k => x.act?.[k] || {};
      const both = ks.filter(k => has(act(k).s) && has(act(k).q));
      const r = { id, x, p: sum(k => pl.spend[k]), pq: sum(k => pl.sales[k]), s: sum(k => act(k).s), q: sum(k => act(k).q), l: sum(k => Object.values(act(k).src || {}).reduce((n, z) => n + (+z?.n || 0), 0)), got: ks.filter(k => has(act(k).s)), bs: both.reduce((n, k) => n + +act(k).s, 0), bq: both.reduce((n, k) => n + +act(k).q, 0) };
      if (!named.length && !r.p && !r.s && !r.pq) continue;
      rows.push(r); for (const k of ['p', 'pq', 's', 'q', 'l']) tot[k] += r[k]; tot.sm += r.bs; tot.b += r.bq; r.got.forEach(k => tot.k.add(k));
    }
    if (!rows.length) return say('No budget or results are planned' + (when ? ' ' + when.label : '') + forWhat + '.');
    const span = when ? (when.from.slice(8) === '01' && when.to === addDays(addMonths(when.to.slice(0, 7), 1) + '-01', -1) ? when.label : 'in ' + and(months.map(month)))  : 'in total', got = [...tot.k].sort();
    const upto = got.length ? 'Actual spend is in for ' + (got.length > 2 ? month(got[0]) + ' to ' + month(got.at(-1)) : and(got.map(month))) + '.' : 'No actual spend is in yet for this.';
    const line = r => cost ? (r.bq ? rand(r.bs / r.bq) + ' for a sale, against ' + (r.pq ? rand(r.p / r.pq) : 'nothing') + ' planned' : 'No month with both spend and sales yet')
      : leads ? (r.l ? num(r.l) + ' leads' + (r.s ? ', ' + rand(r.s / r.l) + ' each' : '') : 'No leads loaded')
      : sold ? num(r.q) + ' sold, ' + num(r.pq) + ' planned' : rand(r.s) + ' spent, ' + rand(r.p) + ' planned';
    const head = cost ? (tot.b ? 'A sale costs ' + rand(tot.sm / tot.b) + ' so far' + forWhat + ' ' + span + '.' : 'I cannot work out the cost of a sale' + forWhat + ' ' + span + ': no month has both spend and sales.')
      : leads ? (tot.l ? num(tot.l) + ' leads are loaded' + forWhat + ' ' + span + '.' : 'No leads are loaded' + forWhat + ' ' + span + '.')
      : sold ? (!tot.q && (upTo || when && when.from <= t) ? 'No sales are entered yet, ' + num(tot.pq) + ' planned' : tot.q ? num(tot.q) + ' sold so far, ' + num(tot.pq) + ' planned' : num(tot.pq) + ' sales are planned') + forWhat + ' ' + span + '.'
      : /\b(left|remain|remaining)\b/.test(s) ? rand(tot.p - tot.s) + ' of the ' + rand(tot.p) + ' budget' + forWhat + ' ' + span + ' is not spent yet.'
      : upTo || when && when.to < t ? rand(tot.s) + ' is spent' + forWhat + ' ' + span + ', of ' + rand(tot.p) + ' planned.' : rand(tot.p) + ' is planned' + forWhat + ' ' + span + (tot.s ? ', and ' + rand(tot.s) + ' of it is spent' : '') + '.';
    const hid = named.length ? 0 : [...inits.values()].filter(x => x.hidden && isBrand(x.brand, b)).length;
    // The months are what reports use; where the budget field says something else, both are shown.
    const odd = months || sold || leads || cost ? [] : rows.filter(r => +r.x.budget > 0 && Math.abs(r.p / r.x.budget - 1) > 0.01);
    return say(head, rows.sort((a, z) => z.p - a.p).map(r => ({ title: r.x.name + (r.x.hidden ? ' (hidden)' : ''), text: line(r), href: open(r.id, 'plan|') })), [upto, hid && many(hid, 'hidden initiative is', 'hidden initiatives are') + ' left out. Name one to see it.', odd.length && 'The months do not add up to the budget field of ' + and(odd.map(r => r.x.name + ' (' + rand(+r.x.budget) + ')')) + '.'].filter(Boolean).join(' '));
  }

  // ---------- what is dated ----------
  let list = agenda(docs, inits, m.gatesOf), ks = kinds(q);
  const late = /\b(overdue|late|behind|missed)\b/.test(s), dated = !!when || /\bdue\b|\bcoming up\b|\bnext\b|\bupcoming\b|\bdeadlines?\b|\bhappening\b|\bwhen\b|\bschedule/.test(s) || ks.length || ch;
  const owners = [...new Set(list.map(x => x.owner).filter(Boolean))], people = topic.filter(w => w.length > 2 && owners.some(o => tokens(o).includes(w))), person = people.length ? owners.filter(o => people.some(w => tokens(o).includes(w))) : [];
  const rest = topic.filter(w => !people.includes(w));
  const free = /\b(nobody|no one|no owner|without an? owner|unassigned|missing owners?)\b/.test(s);
  if (named.length) list = list.filter(x => named.includes(x.init));
  if (b) list = list.filter(x => isBrand(x.brand, b));
  if (ch) list = list.filter(x => CHANNEL[ch].test(x.ch));
  if (person.length) list = list.filter(x => person.includes(x.owner)); else if (mineOnly && /\b(my|mine|do i|i have|for me)\b/.test(s)) { list = list.filter(x => tokens(x.owner).includes(first)); if (!list.length) return say('Nothing in the planner has your name (' + cap(first) + ') as its owner.', [], 'Tasks and posts show an owner only when someone fills it in.'); }
  if (free) list = list.filter(x => ['post', 'task'].includes(x.what) && !x.owner);
  if (ks.length) list = list.filter(x => ks.includes(x.what));
  const row = x => ({ title: x.name, text: [day(x.date), KIND[x.what], x.what === 'task' || x.what === 'gate' ? x.what === 'task' && x.plan : '', x.what === 'post' && [x.brand, x.ch].filter(Boolean).join(', '), x.owner, x.hidden && 'hidden initiative'].filter(Boolean).join(' · '), href: x.href });
  if (rest.length) list = list.filter(x => mentions([x.name, x.post?.msg, x.post?.aud, x.post?.usp].join(' '), rest));
  const extra = (rest.length ? ' about "' + rest.join(' ') + '"' : '') + (ch ? ' on ' + ch : '') + (person.length ? ' with ' + and(people.map(cap)) : '') + (free ? ' without an owner' : '') + forWhat, word = ks.length === 1 ? { post: ['post'], task: ['task'], gate: ['gate'], launch: ['start'], end: ['end'], check: ['check'] }[ks[0]][0] : 'thing';
  const wrong = /\bwrong\b|\bproblems?\b|\berrors?\b|\bgaps?\b|\bissues?\b|\brisks?\b|\bmissing\b|\bimprove|\bideas?\b|\battention\b/.test(s) && !free;
  // About something the planner does not mention: better to say so than to answer another question.
  const lost = rest.length > 0 && !list.length;
  if (late && !lost) { list = list.filter(x => x.open && x.date < t && !['launch', 'end'].includes(x.what)); return say(list.length ? many(list.length, word) + ' overdue' + extra + ', oldest first.' : 'Nothing is overdue' + extra + '.', list.map(row)); }
  if (/\bwho\b/.test(s) && !lost && (named.length || person.length || ks.length || when || ch)) {
    const own = list.filter(x => x.open && ['post', 'task'].includes(x.what) && (!when || x.date >= when.from && x.date <= when.to)), names = [...new Set(own.map(x => x.owner).filter(Boolean))], none = own.filter(x => !x.owner).length;
    return say(names.length ? and(names) + (names.length === 1 ? ' is' : ' are') + ' on the open work' + (when ? ' ' + when.label : '') + extra + '.' + (none ? ' ' + many(none, 'item has', 'items have') + ' no owner.' : '') : own.length ? 'Nobody yet: ' + many(own.length, 'open item') + ' without an owner' + (when ? ' ' + when.label : '') + extra + '.' : 'There is no open work' + (when ? ' ' + when.label : '') + extra + '.', own.map(row));
  }
  if (!wrong && !lost && (dated || person.length || free || mineOnly && list.length < 200 && /\b(my|mine)\b/.test(s))) {
    if (/\bwhen\b/.test(s) && named.length && !when) { const x = named.map(id => [id, inits.get(id)]); return say(x.map(([, i]) => i.name + (isDate(i.launch) ? ' runs from ' + day(i.launch) + (i.ongoing ? ', ongoing' : isDate(i.end) ? ' to ' + day(i.end) : '') : ' has no dates yet') + '.').join(' '), x.map(([id, i]) => ({ title: i.name, text: 'Open the initiative', href: open(id) }))); }
    const past = when && when.to < t; list = list.filter(x => (past || x.open) && (when ? x.date >= when.from && x.date <= when.to : x.date >= t));
    // Always-on work is long: without a period, the next 30 days answer the question better than the whole year.
    const soon = when || rest.length ? list : list.filter(x => x.date <= addDays(t, 30)), use = soon.length ? soon : list;
    return say(use.length ? many(use.length, word) + extra + ' ' + (when ? when.label : soon.length < list.length && soon.length ? 'in the next 30 days' : 'coming up') + '.' : 'Nothing is planned ' + (when ? when.label : 'from today') + extra + '.', use.map(row));
  }

  // ---------- one initiative, or what is wrong ----------
  if (wrong && !lost) {
    const idea = /\bimprove|\bideas?\b/.test(s), l = scoped(view.items).filter(f => !idea || f.kind === 'improve');
    return say(l.length ? many(l.length, idea ? 'idea' : 'thing') + (idea ? '' : ' to look at') + forWhat + ', most important first.' : 'I have found nothing' + forWhat + '.', l.map(finding), when ? 'I cannot limit this to a period.' : '');
  }
  if (named.length && !rest.length) return say(named.length === 1 ? 'This is what I have on ' + about + ':' : 'These match your question:', named.flatMap(id => {
    const x = inits.get(id), l = view.items.filter(f => f.path === 'initiatives/' + id), next = list.find(i => i.init === id && i.open && i.date >= t);
    return [{ title: x.name + (x.hidden ? ' (hidden)' : ''), text: [x.status || 'Draft', isDate(x.launch) && 'from ' + day(x.launch), has(x.budget) && 'budget ' + rand(+x.budget), +x.target > 0 && 'target ' + num(+x.target) + ' ' + (x.unit || '')].filter(Boolean).join(' · '), href: open(id) }, ...(next ? [{ ...row(next), title: 'Next: ' + next.name }] : []), ...l.slice(0, 3).map(finding)];
  }));

  // ---------- nothing fits: things that mention the same words ----------
  const seen = topic.length ? [...inits].filter(([, x]) => mentions(x.name + ' ' + (x.audience || ''))).map(([id, x]) => ({ title: x.name, text: x.audience || 'Open the initiative', href: open(id) })).concat(agenda(docs, inits, m.gatesOf).filter(x => mentions(x.name + ' ' + (x.post?.msg || ''))).map(row)) : [];
  if (seen.length) return { ok: true, text: 'I cannot answer that exactly, but ' + (seen.length === 1 ? 'this mentions' : 'these mention') + ' "' + topic.join(' ') + '":', items: seen.slice(0, SHOW), more: Math.max(0, seen.length - SHOW), note: '' };
  return { ok: false, text: 'I cannot answer that. I only know what is in the planner. You can ask, for example:', items: [], more: 0, note: 'I keep questions I cannot answer, without your name, so they can be added.', tries: TRY };
}
module.exports = { ask, TRY, COMMAND };
