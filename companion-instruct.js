'use strict';
// Instruct Companion: reads a standing instruction and says how it was understood. No AI and no outside calls.
// It can change what the Companion looks for and says. It never changes a plan, a budget or a post.
// Result: { ok, kind, text (how it was understood), now (what that means today), wide (asked for everyone), all (may be for everyone), only ('me' | 'all'), do } or { ok: false, text, tries }
const { today, isDate, addDays, day, many, and, daysTo } = require('./companion-text');
const { plain, NUM, count, period, channel, CHANNEL, brand, isBrand, initiatives, agenda, kinds } = require('./companion-read');
const watch = require('./companion-watch');

const TRY = ['Flag any post that says "free forever"', 'Warn me a week before a gate', 'Stop flagging missing owners on Contiva', 'Flag posts without an owner', 'Tell me when a budget changes', 'Keep 5 days between messages'];
const BRAND = { wetility: 'Wetility', versofy: 'Versofy' };
const FOR = { post: 'posts', task: 'tasks', gate: 'gates', launch: 'launches', end: 'end dates', check: 'content checks' };
const ONE = { post: 'post', task: 'task', gate: 'gate', launch: 'launch', end: 'end date', check: 'content check' };
// What people call the checks. Decisions are left out: they stay until someone makes them.
const TOPICS = [
  [/\bowners?\b|nobody on/i, ['owner'], 'work without an owner'], [/\b(overdue|late) (work|tasks?)\b|\boverdue\b/i, ['late'], 'overdue work'], [/\bset ?up\b/i, ['setup'], 'missing setup'], [/\bfunnel\b/i, ['funnel'], 'missing funnel rates'],
  [/\bevidence\b/i, ['evidence'], 'gates without evidence'], [/\bactuals?\b/i, ['actuals'], 'missing actual spend'], [/\bwording\b|\bclaims?\b/i, ['claim', 'confirm'], 'wording'], [/\bclash(es)?\b|\boverlaps?\b/i, ['people', 'page', 'area'], 'clashes'],
  [/\bsame people\b|\bmessages\b/i, ['people'], 'messages to the same people'], [/\bareas?\b/i, ['area'], 'campaigns in the same area'], [/\bwebsite\b|\btests?\b/i, ['page'], 'website changes during a test'], [/\btracking codes?\b|\butm\b/i, ['utm'], 'shared tracking codes'],
  [/\bcreatives?\b|\bassets?\b/i, ['asset'], 'creatives still in production'], [/\b(spend|spent|underspend|overspend)\b/i, ['spend', 'shape'], 'spend that is off plan'], [/\bcorners?\b|\btraffic\b|\bconversion\b/i, ['corner'], 'the weakest corner'], [/\bideas?\b|\bimprovements?\b/i, ['corner', 'spend', 'shape', 'shift', 'slip'], 'ideas'],
  [/\bposts?\b/i, ['postlive', 'poststart', 'postcheck'], 'late posts and open checks'], [/\bcost(s)? per sale\b|\bgates?\b|\bcaps?\b|\bapprovals?\b|\bdecisions?\b|\bbudget increases?\b/i, null, ''],
];
const NEEDS = [['owner', /\bowners?\b/i, 'an owner'], ['utm', /\btracking codes?\b|\butm\b/i, 'a tracking code'], ['asset', /\bcreatives?\b|\bimages?\b|\bvideos?\b/i, 'a creative'], ['cta', /\bbuttons?\b|\bcall to action\b|\bcta\b/i, 'a button'], ['usp', /\busps?\b|\bselling points?\b/i, 'a selling point'], ['msg', /\btext\b|\bmessage\b|\bcopy\b/i, 'a text'], ['init', /\binitiatives?\b/i, 'an initiative']];
const FIELDS = { budget: /\bbudgets?\b/i, target: /\btargets?\b/i, launch: /\b(launch|start) dates?\b|\bdates?\b/i, end: /\bend dates?\b|\bdates?\b/i, status: /\bstatus(es)?\b/i, gate: /\bgates?\b/i };
const CHANGE = /^(please )?(move|set|change|add|delete|remove|cancel|update|send|post|create|increase|decrease|reduce|raise|lower|approve|assign|copy|rename|publish|schedule|pause)\b/i;

// ctx: { docs, inits, now }
function understand(text0, { docs, inits, now }) {
  const q = plain(text0).slice(0, 300), s = q.toLowerCase(), t = today(now), b = brand(q), ch = channel(q);
  const quoted = [...q.matchAll(/"([^"]{2,80})"/g)].map(m => m[1].replace(/[.,!]$/, '')), rest = q.replace(/"[^"]*"/g, ' ');
  const named = initiatives(rest, inits), names = named.map(id => inits.get(id).name), scope = { ...(named.length ? { inits: named } : {}), ...(b && !named.length ? { brand: b } : {}) };
  const on = names.length ? ' on ' + and(names) : b ? ' for ' + BRAND[b] : '', wide = /\b(everyone|everybody|all of us|the team|us)\b/i.test(rest);
  const no = (text, tries = TRY) => ({ ok: false, text, tries });
  const yes = (kind, text, o) => ({ ok: true, kind, text, wide, ...o });
  if (q.length < 4) return no('Type what I should do, for example:');

  // ---------- words not to use ----------
  const word = /\b(?:flag|warn|tell|alert|notify|check|mark|find|report|look)\b.*?\b(?:says?|saying|uses?|using|mentions?|mentioning|contains?|containing|with the words?|for the words?|writes?)\b(?: the words?)?\s*(.*)$/i.exec(q) || /^(?:please )?(?:we )?(?:never|don't|do not|avoid|must not|should not|may not)(?: ever)? (?:say|saying|use|using|write|writing|claim|claiming|promise|promising)(?: the words?)?\s+(.*)$/i.exec(q);
  if (word && !/^(please )?(stop|ignore|mute|don't flag|do not flag)\b/i.test(s)) {
    const [body, why] = word[1].split(/\bbecause\b|\bas it is\b|\bsince it\b/i), tail = body.replace(/"[^"]*"/g, ' ');
    const say = watch.phrases(quoted.length ? quoted : [body.replace(/[.!]+$/, '').replace(/\s+(?:for|in|on) (?:wetility|versofy|any|all|a|our)\b.*$/i, '').replace(/\s+(?:before|until|after|from)\s+\d.*$/i, '').trim()]);
    if (!say.length || say[0].split(' ').length > 8) return no('Which words? Put them between quotation marks, for example: Flag any post that says "free forever".', []);
    const p = quoted.length || /\b(before|until|after|from)\s+\d/i.test(tail) ? period(tail, t) : null, late = /\b(after|from)\b/i.test(tail);
    const rule = { say, why: plain(why || '').replace(/^./, c => c.toUpperCase()).replace(/[^.]$/, '$&.') || 'Someone asked me to flag this.', brand: BRAND[b] || '', level: /\b(confirm|check)\b/i.test(s) ? 'check' : 'never', from: p && late ? (/\bafter\b/i.test(tail) ? addDays(p.from, 1) : p.from) : '', to: p && !late ? p.to : '' };
    const there = watch.read(docs[watch.DOC]?.data).words.find(w => !w.off && say.every(x => w.say.some(y => y.toLowerCase() === x.toLowerCase())) && (!w.brand || w.brand === rule.brand));
    if (there) return no('I already do that. There is a wording rule for ' + and(say.map(x => '"' + x + '"')) + ': ' + there.why, []);
    return yes('word', 'I flag every coming ' + (rule.brand ? rule.brand + ' ' : '') + 'post, open task and target audience that says ' + and(say.map(x => '"' + x + '"')) + (rule.from ? ', from ' + day(rule.from) : rule.to ? ', until ' + day(rule.to) : '') + '. It becomes one of the wording rules, where you can add what to say instead.', { only: 'all', do: rule });
  }
  // ---------- days between messages ----------
  const gap = /\bmessages?\b|\bemails?\b/i.test(s) && new RegExp('\\b' + NUM + ' days?\\b[^.]*\\b(?:between|apart)\\b|\\b(?:between|apart)\\b[^.]*\\b' + NUM + ' days?\\b', 'i').exec(s);
  if (gap) {
    const n = count(gap[1] || gap[2]); return n >= 1 && n <= 30 ? yes('gap', 'I warn everyone when two emails or WhatsApp messages to the same group are less than ' + many(n, 'day') + ' apart.', { only: 'all', now: 'It is now ' + watch.read(docs[watch.DOC]?.data).gap + '.', do: { gap: n } }) : no('Use 1 to 30 days between messages.', []); }

  // ---------- stop saying something ----------
  if (/^(please )?(stop|ignore|mute|silence|hide|no more|don't (flag|tell|warn|show|remind)|do not (flag|tell|warn|show|remind))\b/i.test(s)) {
    const text = rest.replace(new RegExp(names.map(n => n.split(' ')[0].replace(/[^\p{L}\p{N}]/gu, '.')).join('|') || '$^', 'gi'), ' ');
    const topic = TOPICS.find(x => x[0].test(text));
    if (topic && !topic[1]) return no('A decision stays until someone makes it, so I cannot stop showing it. You can hide it for a week.', []);
    if (!topic && !named.length) return no('I am not sure what to stop. Name the kind of thing, and the initiative if it is only one:', ['Stop flagging missing owners', 'Stop flagging overdue work on Contiva', 'Ignore clashes']);
    return yes('mute', 'I no longer show you ' + (topic ? topic[2] : 'errors, gaps and ideas') + on + '. Decisions still come through, and the others still see it.', { only: 'me', do: { rules: topic ? topic[1] : null, ...scope } });
  }
  // ---------- only when it is big enough ----------
  const big = /(\d{1,3}) ?(?:%|percent)/.exec(s);
  if (big && /\b(spend|spent|cost|corner|traffic|conversion)\b/i.test(s)) {
    const rule = /\bcost\b/i.test(s) ? 'cost' : /\bspen[dt]\b/i.test(s) ? 'spend' : 'corner', v = +big[1] / 100;
    if (rule === 'cost') return no('Cost per sale above plan is a decision, so I always show it. To set your own line, enter the most you can pay for a sale under Ready to grow.', []);
    if (v < 0.15 || v > 3) return no(v < 0.15 ? 'I speak up from about 15%, and cannot go lower: small differences are mostly chance.' : 'Use a share between 15% and 300%.', []);
    return yes('least', 'I tell you about ' + (rule === 'spend' ? 'spend that is off plan' : 'a weak corner') + on + ' only from ' + big[1] + '%.', { only: 'me', do: { rules: [rule], v, ...scope } });
  }
  // ---------- posts that miss something ----------
  const lack = /\b(without|no|missing|lack(?:s|ing)?|has no|have no|needs?|must have)\b/i.exec(rest), need = lack && NEEDS.filter(n => n[1].test(rest.slice(lack.index)));
  if (need?.length && /\bposts?\b/i.test(rest) && !/\bbefore\b/i.test(rest)) {
    const p = new RegExp('\\b' + NUM + ' (day|week)s?\\b', 'i').exec(rest), days = p ? count(p[1]) * (/week/i.test(p[2]) ? 7 : 1) : 14;
    return yes('need', 'I tell you when a ' + (b ? BRAND[b] + ' ' : '') + 'post' + (ch ? ' on ' + ch : '') + ' goes out within ' + many(days, 'day') + ' without ' + and(need.map(n => n[2])).replace(' and ', ' or ') + '.', { all: true, do: { need: need.map(n => n[0]), days, ch, ...(b ? { brand: b } : {}) } });
  }
  // ---------- warn before a date ----------
  const lead = new RegExp('\\b(?:(?:' + NUM + '|the) (day|week|month)s?|(' + 'tomorrow' + '))\\b[^.]*\\b(?:before|ahead|in advance|prior|early|left)\\b', 'i').exec(rest) || new RegExp('\\b(?:before|ahead)\\b[^.]*\\b' + NUM + ' (day|week)s?\\b', 'i').exec(rest);
  if (/\b(warn|remind|tell|alert|notify|let me know|flag)\b/i.test(s) && (lead || /\bbefore\b/i.test(rest))) {
    if (!lead) return no('How long before? For example: Warn me 7 days before a post goes out.', ['Warn me 7 days before a post goes out', 'Remind me 2 weeks before a gate']);
    const days = (lead[1] ? count(lead[1]) : 1) * { day: 1, week: 7, month: 30 }[lead[2]?.toLowerCase() || 'day'];
    if (!(days >= 1 && days <= 90)) return no('I can warn you 1 to 90 days before.', []);
    const after = rest.slice(rest.search(/\bbefore\b|\bahead\b/i)), ks = kinds(after).filter(k => k !== 'launch' || !/\bposts?\b/i.test(after)), mine = /\bmy (own )?(tasks?|posts?|work|deadlines?)\b/i.test(rest);
    // "a deadline" is anything somebody has to finish; first days are included, as work has to be ready by then.
    const what = ks.length ? ks : ['post', 'task', 'gate', 'launch', 'check'];
    const do_ = { days, what, ch, mine, ...scope }, soon = agenda(docs, inits, x => x.gates || []).filter(x => x.open && x.date >= t && x.date <= addDays(t, days) && fits(x, do_)).length;
    return yes('lead', 'I remind you ' + many(days, 'day') + ' before ' + (mine ? 'your own ' : 'every ') + (ks.length ? (mine ? and(ks.map(k => FOR[k])) : and(ks.map(k => ONE[k])).replace(' and ', ' or ')) : mine ? 'deadlines' : 'deadline: posts, tasks, gates, launches and content checks') + (ch ? ' on ' + ch : '') + on + '.', { all: true, now: (soon ? 'Right now that is ' + many(soon, 'thing') + '.' : 'Nothing falls in that time right now.') + (soon > 20 ? ' That is a lot. Name an initiative, a brand or one kind of thing to get fewer.' : ''), do: do_ });
  }
  // ---------- tell me when something changes ----------
  if (/\b(tell|warn|alert|notify|let me know|flag|watch|follow|keep an eye)\b/i.test(s) && /\b(chang\w*|moves?|moved|watch|follow|keep an eye|edits?|edited)\b/i.test(s)) {
    const fs = Object.keys(FIELDS).filter(f => FIELDS[f].test(rest));
    if (!fs.length && !named.length) return no('Which one? Name the initiative, or say what to watch:', ['Tell me when a budget changes', 'Tell me when Contiva changes']);
    return yes('change', 'I tell you when someone else changes ' + (fs.length ? 'the ' + and([...new Set(fs.map(f => ({ launch: 'launch date', end: 'end date', gate: 'gates' })[f] || f))]) : 'the budget, target, dates, status or gates') + (names.length ? ' of ' + and(names) : b ? ' of a ' + BRAND[b] + ' initiative' : ' of any initiative') + '. It stays for 14 days, or until you hide it.', { all: false, only: 'me', do: { fields: fs, ...scope } });
  }
  if (CHANGE.test(s)) return no('I never change plans, budgets or posts, and I do not send anything. You can change it yourself, and I can keep watch, for example:', ['Tell me when a budget changes', 'Warn me a week before a gate']);
  if (/\?$/.test(q) || /^(what|when|which|who|how|where|can|is|are|does)\b/i.test(s)) return { ok: false, ask: true, text: 'That is a question, not an instruction.', tries: [] };
  return no('I do not understand that one, so I have not saved it. These I can follow:');
}

const inScope = (d, id, b) => (!d.inits || d.inits.includes(id)) && (!d.brand || isBrand(b, d.brand));
function fits(x, d, me) {
  return d.what.includes(x.what) && inScope(d, x.init, x.brand) && (!d.ch || CHANNEL[d.ch]?.test(x.ch)) && (!d.mine || !me || x.owner.toLowerCase().split(/[^\p{L}\p{N}]+/u).includes(me));
}

// What the instructions of one person add to, or take out of, what the Companion shows them.
// list: findings. all: every instruction. Returns { items, extra }.
function follow(list, all, { docs, inits, gatesOf, me, name, now, moves, who, show, labelOf }) {
  const mine = all.filter(i => i.on && (i.by === me || i.all && !i.not?.includes(me))), t = today(now), first = String(name || '').split(/[\s@]/)[0].toLowerCase();
  const brandAt = f => docs[f.path]?.data?.brand, idAt = f => (f.path || '').startsWith('initiatives/') ? f.path.slice(12) : docs[f.path]?.data?.init || '';
  const items = list.filter(f => f.kind === 'decide' || !mine.some(i => i.kind === 'mute' && (!i.do.rules || i.do.rules.includes(f.rule)) && (!i.do.inits && !i.do.brand || inScope(i.do, idAt(f), brandAt(f) || '-')) || i.kind === 'least' && i.do.rules.includes(f.rule) && inScope(i.do, idAt(f), brandAt(f) || '-') && f.size != null && f.size < i.do.v));
  const extra = [], add = (i, key, f) => extra.push({ id: 'told:' + i.id + ':' + key, rule: 'told', kind: 'told', mark: '', since: i.at, asked: i.by === me ? 'You asked: ' + i.text : who(i.by) + ' asked for everyone: ' + i.text, ...f });
  let dates = null; const work = () => dates ??= agenda(docs, inits, gatesOf).filter(x => x.open && x.date >= t);
  const page = x => x.what === 'post' || x.what === 'check' ? 'content' : 'initiatives', left = d => { const n = daysTo(t, d); return n ? 'in ' + many(n, 'day') : 'today'; };
  // One reminder for each instruction, however much it covers, so that a wide one does not bury the rest.
  const group = (i, xs, title, todo) => { if (xs.length) add(i, xs.map(x => x.id + x.date).join().length > 60 ? require('./companion-text').hash(xs.map(x => x.id + x.date).join()) : xs[0].id + xs[0].date, { page: page(xs[0]), path: xs[0].init ? 'initiatives/' + xs[0].init : xs[0].id, href: xs[0].href, title, why: xs.slice(0, 5).map(x => x.name + ' (' + day(x.date) + ')').join(', ') + (xs.length > 5 ? ' and ' + (xs.length - 5) + ' more' : '') + '.', todo }); };
  for (const i of mine) {
    if (i.kind === 'lead') { const xs = work().filter(x => x.date <= addDays(t, i.do.days) && fits(x, i.do, first)); group(i, xs, xs.length === 1 ? xs[0].name.replace(/[.!]$/, '') + ' is ' + left(xs[0].date) : xs.length + ' dates are coming up, the first ' + (xs[0] ? left(xs[0].date) : ''), 'Check that everything will be ready.'); }
    if (i.kind === 'need') { const xs = work().filter(x => x.what === 'post' && x.date <= addDays(t, i.do.days) && (!i.do.ch || CHANNEL[i.do.ch]?.test(x.ch)) && isBrand(x.brand, i.do.brand) && i.do.need.some(k => !x.post[k])), what = and(NEEDS.filter(n => i.do.need.includes(n[0])).map(n => n[2])).replace(' and ', ' or '); group(i, xs, many(xs.length, 'coming post has', 'coming posts have') + ' no ' + what.replace(/\ban? /g, ''), 'Fill it in before the post goes out.'); }
    if (i.kind === 'change') for (const [key, ms] of moves) {
      const cut = key.lastIndexOf('|'), path = key.slice(0, cut), f = key.slice(cut + 1), id = path.slice(12), last = ms.at(-1), x = inits.get(id);
      if (!path.startsWith('initiatives/') || !x || !last || last.by === me || !/@/.test(last.by) || last.at < Date.parse(i.at) || last.at < now - 14 * 864e5 || !inScope(i.do, id, x.brand)) continue;
      if (i.do.fields.length ? !i.do.fields.includes(f.split(':')[0]) : !Object.keys(FIELDS).includes(f.split(':')[0])) continue;
      add(i, key + last.at, { page: 'initiatives', path, href: '/?tab=initiatives&init=' + encodeURIComponent(id), title: who(last.by) + ' changed the ' + labelOf(path, f, x), why: 'From ' + show(f, last.from) + ' to ' + show(f, last.to) + ', on ' + day(today(last.at)) + '.', todo: 'If you see it differently, raise it on the Companion page.', since: new Date(last.at).toISOString() });
    }
  }
  return { items, extra };
}
module.exports = { understand, follow, TRY };
