'use strict';
// What the Companion looks for. Each check reads the plans and returns findings; nothing here changes a plan.
// Finding: { id, rule, kind, title, why, todo, href, sel, page, path, size, mark, roles, not }
//   kind  decide   a person has to choose        error    figures or dates that contradict each other
//         gap      something is missing or late   improve  a better way to use the money or time
//         claim    wording that breaks a rule   clash    two pieces of work in each other's way
//   size  how far past normal it is, on the rule's own scale; feedback of "too small" raises that rule's limit
//   mark  what the finding is about; when it changes, a finding that was set aside comes back
const planMath = require('./plan-math');

const RULES = {
  dates: ['error', 'Missing or impossible dates'], sums: ['error', 'Monthly figures that do not add up to the total'], twins: ['error', 'Two initiatives with one name'],
  plan: ['error', 'Plans that contradict themselves'], utm: ['error', 'Posts sharing a tracking code'], sync: ['error', 'Automatic figures that did not arrive'], overwritten: ['error', 'A save that undid someone else\'s change'],
  setup: ['gap', 'Initiatives with missing setup'], funnel: ['gap', 'Missing funnel rates'], evidence: ['gap', 'Gates without evidence'], actuals: ['gap', 'Months without actual spend'],
  late: ['gap', 'Overdue work'], owner: ['gap', 'Work due soon with nobody on it'], poststart: ['gap', 'Posts that should have started'], postlive: ['gap', 'Posts past their date'], postcheck: ['gap', 'Posts with an open check'],
  checklist: ['gap', 'Content checks past their date'], asset: ['gap', 'Creatives still in production after their live month'], returned: ['gap', 'Month closes sent back'], agreed: ['gap', 'Agreements not yet in the plan'],
  gate: ['decide', 'Gates waiting for a decision'], waiver: ['decide', 'Waivers that ran out'], scale: ['decide', 'Budgets about to go up'], limit: ['decide', 'Cost per sale past the most you can pay'], cost: ['decide', 'Cost per sale above plan'], caps: ['decide', 'Spend over a cap'], close: ['decide', 'Month closes waiting for approval'], broken: ['decide', 'Agreements that were changed'],
  claim: ['claim', 'Wording your rules say not to use'], confirm: ['claim', 'Claims to confirm before they go out'],
  people: ['clash', 'Messages that may reach the same people'], page: ['clash', 'Website changes during a test'], area: ['clash', 'Campaigns in the same area'],
  corner: ['improve', 'The weakest corner: traffic, conversion or economics'], spend: ['improve', 'Spend far from plan'], shape: ['improve', 'Spend that does not follow sales'], shift: ['improve', 'Money that could work harder elsewhere'], slip: ['improve', 'Work that usually finishes late'],
};
// Where each measured check starts to speak, before it has learned anything. Shares, except slip (days).
const LIMITS = { cost: 0.15, spend: 0.15, shift: 0.3, corner: 0.15, slip: 3 };
const CLOSE_DAY = 10;

const { MON, today, isDate, addDays, daysTo, addMonths, day, month, num, rand, pct, has, some, many, and, groupBy, sum, bare, hash } = require('./companion-text');
const { growth } = require('./companion-growth');
const { watch } = require('./companion-watch');

// 'Wetility Q4 FY27' ends on 31 March 2027.
const quarterEnd = label => { const q = /Q(\d) FY(\d\d)$/.exec(label); return q ? 20 + String(q[1] === '4' ? +q[2] : q[2] - 1).padStart(2, '0') + ['', '-06-30', '-09-30', '-12-31', '-03-31'][q[1]] : '9'; };

// Results to date: only months with both spend and sales, against the plan for those same months.
function results(x, pl) {
  const r = { s: 0, q: 0, ps: 0, pq: 0, months: [] };
  for (const [m, a] of Object.entries(x.act || {})) if (has(a?.s) && has(a?.q)) { r.s += +a.s; r.q += +a.q; r.ps += pl.spend[m] || 0; r.pq += pl.sales[m] || 0; r.months.push(m); }
  r.months.sort();
  r.cost = r.q > 0 ? r.s / r.q : null; r.plan = r.pq > 0 ? r.ps / r.pq : null;
  return r;
}

// learned: { limits: {rule: number}, closeDay, slip: {v, n} }. cases: agreements the plan should follow.
// said: what people answered on Ready to grow, by initiative.
function review({ docs, now = Date.now(), learned = {}, cases = [], said = {} }) {
  const out = [], t = today(now), m0 = t.slice(0, 7);
  const limit = r => learned.limits?.[r] ?? LIMITS[r];
  const put = (rule, key, f) => out.push({ id: rule + ':' + key, rule, kind: RULES[rule][0], mark: '', ...f });
  const rows = pre => Object.entries(docs).filter(([k, d]) => k.startsWith(pre) && d.data).map(([k, d]) => [k.slice(pre.length), d.data]);
  const m = planMath(docs, now);
  const open = (id, x, go) => ({ page: 'initiatives', path: 'initiatives/' + id, href: '/?tab=initiatives', sel: id, name: x.name, ...(go ? { go } : {}) });
  const ran = [], names = new Map();

  for (const [id, x] of m.st.inits) {
    if (x.hidden) continue;
    const at = go => open(id, x, go), name = x.name || 'An initiative with no name';
    const nk = (x.brand || '') + '|' + String(x.name || '').trim().toLowerCase();
    names.set(nk, [...(names.get(nk) || []), [id, x]]);
    if (!isDate(x.launch) || !isDate(x.end) || x.end < x.launch) {
      put('dates', id, { ...at('overview|e-launch'), mark: x.launch + x.end, title: name + (isDate(x.launch) && isDate(x.end) ? ' ends before it starts' : ' has no start or end date'), why: 'Its budget and target cannot be placed in any month, so totals leave it out.', todo: 'Set the launch and end dates.' });
      continue;
    }
    let pl; try { pl = m.planFor(x); } catch { continue; } // half-typed data: the next review looks again
    const over = x.end < t, r = results(x, pl), near = !over && (x.launch <= addDays(t, 60) || ['Agreed', 'For review'].includes(x.status));
    const starts = x.launch > t ? 'starts on ' + day(x.launch) : 'is already running';
    if (r.q > 0) ran.push({ id, x, r, over });

    // One question about money at a time: the coming increase, then the limit, then cost against plan.
    const g = growth(x, pl, m, t, said[id], limit('corner')), here = { ...at(), sel: undefined, page: 'initiatives', href: '/companion?tab=growth&init=' + encodeURIComponent(id) };
    const weak = g?.weak, asked = !!g?.step && !g.ready && !g.go;
    if (asked) {
      const no = g.checks.filter(c => c.state === 'no'), open = g.checks.filter(c => c.state === 'open');
      put('scale', id, { ...here, mark: g.step.month, title: name + ' is planned to spend ' + pct(g.step.size) + ' more in ' + month(g.step.month) + '. Is it ready?', why: 'From about ' + rand(g.step.from) + ' a month to ' + rand(g.step.to) + '. ' + [no.length && 'Not in place: ' + and(no.map(c => c.name.toLowerCase())) + '.', open.length && 'Still to answer: ' + and(open.map(c => c.name.toLowerCase())) + '.', weak && weak.title + '.'].filter(Boolean).join(' '), todo: weak || no.length ? 'Suggestion: hold spend at the current level and fix ' + (weak?.fix || no[0].name.toLowerCase()) + ' first.' + (no.length ? '' : ' To go ahead, answer what is open.') : 'Answer what is open. If all four are in place, raise it in steps.' });
    } else if (g?.past) put('limit', id, { ...here, size: g.cost / g.limit.v - 1, mark: 'limit', title: name + ' costs ' + rand(g.cost) + ' per sale, more than the ' + rand(g.limit.v) + ' you can pay', why: 'Over ' + g.period + ', from ' + num(g.sales) + ' sales.' + (weak ? ' ' + weak.title + ': ' + weak.why : ''), todo: 'Suggestion: do not add money. Fix ' + (weak?.fix || 'the cost of a sale') + ' first, or cut the spend.' });

    if (!over) {
      const missing = m.checks(x).filter(c => !c[1]);
      if (near && missing.length) put('setup', id, { ...at(missing[0][2] + '|' + missing[0][3]), mark: missing.map(c => c[0]).join(), title: name + ' ' + starts + ' with ' + many(missing.length, 'setup step') + ' open', why: 'Still open: ' + missing.map(c => c[0].replace(/^[A-Z](?=[a-z])/, l => l.toLowerCase())).join(', ') + '.', todo: 'Fill these in, or move the start date.' });
      for (const [shape, total, label, f] of [['spendShape', 'budget', 'budget', rand], ['salesShape', 'target', 'target', num]]) {
        const s = sum(x[shape]), v = +x[total] || 0;
        if (x[shape] && x.cost?.mode !== 'perf' && Math.abs(s - v) > Math.max(1, v * 0.01)) put('sums', id + label, { ...at('plan|'), mark: s + '/' + v, title: 'The months of ' + name + ' do not add up to its ' + label, why: 'The months add up to ' + f(s) + ', but the ' + label + ' says ' + f(v) + '.', todo: 'Correct whichever is wrong. Reports use the months.' });
      }
      for (const c of m.planChecks(x, pl)) {
        if (!x.gates && c.go.startsWith('gates|')) continue; // about suggested gates nobody has confirmed
        const text = c.t.replace(/\s+/g, ' '), rule = /missing|no rate/.test(text) ? 'funnel' : /^Cost per sale runs/.test(text) ? 'shape' : 'plan';
        if (rule === 'funnel' && !near) continue;
        put(rule, id + ':' + hash(bare(text)), { ...at(c.go), mark: text, title: name + ': ' + (rule === 'funnel' ? 'funnel rates are missing' : rule === 'shape' ? 'spend does not follow sales' : 'the plan does not agree with itself'), why: text, todo: rule === 'funnel' ? 'Add the rates, so the planner can work out the leads you need.' : rule === 'shape' ? 'Move spend towards the months with sales, unless the early spend is planned.' : 'Change one side so that they match.' });
      }
      const late = [], soon = [];
      for (const it of x.items || []) if (it.s !== 'Done') {
        const d = addDays(x.launch, +it.off || 0);
        if (d < t) late.push([d, it]); else if (d <= addDays(t, 14) && !it.o && !it.p) soon.push([d, it]);
      }
      late.sort((a, b) => a[0].localeCompare(b[0])); soon.sort((a, b) => a[0].localeCompare(b[0]));
      if (late.length) put('late', id, { ...at('work|'), mark: late.map(l => l[1].id).join(), title: name + ' has ' + many(late.length, 'overdue task'), why: 'The oldest is "' + late[0][1].t + '", due on ' + day(late[0][0]) + '. The initiative ' + starts + '.', todo: 'Mark what is done, and move or drop the rest.' });
      if (soon.length) put('owner', id, { ...at('work|'), mark: soon.map(l => l[1].id).join(), title: name + ': ' + many(soon.length, 'task') + ' due soon with nobody on ' + (soon.length === 1 ? 'it' : 'them'), why: some(soon.map(l => l[1].t + ' (' + day(l[0]) + ')')) + '.', todo: 'Give each one an owner or supplier.' });
    }

    // Only gates that someone confirmed: suggested ones are part of the open setup above.
    for (const g of x.gates ? m.gatesOf(x) : []) {
      const d = addDays(x.launch, +g.off || 0), go = at('gates|gd-' + g.id);
      if (g.s === 'Waived' && isDate(g.we) && g.we < t && !over) put('waiver', id + g.id, { ...go, mark: g.we, title: 'The waiver on ' + g.name + ' for ' + name + ' has run out', why: 'It was waived until ' + day(g.we) + (g.wr ? ' because: ' + g.wr : '') + '.', todo: 'Decide the gate now, or give a new reason and date.' });
      if (g.s !== 'Pending' || d >= t) continue;
      const rd = m.gateReady(g), so = r.cost ? ' So far: ' + rand(r.cost) + ' per sale' + (r.plan ? ' against ' + rand(r.plan) + ' planned' : '') + ', from ' + num(r.q) + ' sales.' : '';
      if (rd.c === 'ok') put('gate', id + g.id, { ...go, mark: d + rd.l, title: 'Decide on ' + g.name + ' for ' + name, why: 'It was due on ' + day(d) + '. ' + rd.l.replace('Ready to decide: ', '').replace(/^./, c => c.toUpperCase()) + '.' + so, todo: rd.miss.length ? 'Suggestion: hold the next spend until there is a plan for: ' + rd.miss.join(', ') + '.' : 'Suggestion: pass it, and release the next spend.' });
      else put('evidence', id + g.id, { ...go, mark: d + rd.why.join(), title: g.name + ' for ' + name + ' cannot be decided yet', why: 'It was due on ' + day(d) + '. ' + rd.l + ': ' + rd.why.join('; ') + '.' + so, todo: 'Fill this in so the gate can be decided.' });
    }

    // Cost per sale: past the limit, and further out than chance explains for this many sales (about 95% sure).
    let costly = false;
    if (!over && !asked && !g?.past && r.cost && r.plan) {
      const size = r.cost / r.plan - 1;
      if (size > limit('cost') && size > 2 / Math.sqrt(r.q)) {
        costly = true;
        const last = +x.act[r.months.at(-1)].s / (+x.act[r.months.at(-1)].q || NaN), better = last < r.cost * 0.9;
        put('cost', id, { ...at('plan|'), size, mark: 'cost', title: name + ' costs ' + rand(r.cost) + ' per sale, not the ' + rand(r.plan) + ' planned', why: 'From ' + many(r.months.length, 'month') + ' with both spend and sales (' + num(r.q) + ' sales). ' + (better ? 'The latest month was better, at ' + rand(last) + '.' : 'The latest month did not improve on it.') + (weak ? ' ' + weak.title + ': ' + weak.text + '.' : ''), todo: better ? 'Suggestion: keep going and look again after next month. Otherwise change the plan or cut the spend.' : 'Suggestion: do not add money yet. Fix ' + (weak?.fix || 'the weakest step') + ', lower the target, or cut the spend.' });
      }
    }
    if (weak && !asked && !g.past && !costly) put('corner', id, { ...here, size: weak.size, mark: weak.key, title: name + ': ' + weak.title.replace(/^./, c => c.toLowerCase()), why: weak.why, todo: weak.todo });
    const lastSpend = Object.keys(x.act || {}).filter(k => has(x.act[k]?.s) && k < m0 && pl.spend[k] > 0).sort().at(-1);
    if (lastSpend && !over && lastSpend >= addMonths(m0, -3)) {
      const p = pl.spend[lastSpend], a = +x.act[lastSpend].s, size = Math.abs(a / p - 1);
      if (size > limit('spend')) put('spend', id, { ...at('plan|'), size, mark: lastSpend, title: name + ' spent ' + pct(size) + (a > p ? ' more' : ' less') + ' than planned in ' + month(lastSpend), why: rand(a) + ' spent against ' + rand(p) + ' planned.', todo: a > p ? 'Check for cost that belongs elsewhere, or raise the coming months.' : 'Use the money left over, or lower the coming months so the forecast is right.' });
    }
  }

  for (const list of names.values()) if (list.length > 1 && list[0][1].name) put('twins', hash(list[0][1].name.toLowerCase()), { ...open(...list[1]), mark: String(list.length), title: list.length + ' initiatives are called ' + list[0][1].name, why: 'Actuals and imports are matched by name, so figures can land on the wrong one, and the budget may be counted twice.', todo: 'Rename one, or hide the copy.' });

  // Actuals: after the day of the month when they usually arrive.
  const due = learned.closeDay || CLOSE_DAY;
  for (let i = 1; i <= 3; i++) {
    const k = addMonths(m0, -i); if (i === 1 && +t.slice(8) <= due) continue;
    const gone = [...m.st.inits.values()].filter(x => !x.hidden && isDate(x.launch) && isDate(x.end) && x.end >= x.launch && x.launch.slice(0, 7) <= k && !has(x.act?.[k]?.s) && m.planFor(x).spend[k] > 0);
    if (gone.length) put('actuals', k, { page: 'actuals', href: '/?tab=actuals', roles: ['admin', 'editor', 'finance'], mark: gone.map(x => x.id).join(), title: month(k) + ' has no actual spend for ' + many(gone.length, 'initiative'), why: some(gone.map(x => x.name)) + '. Until it is in, cost per sale and spend against plan are incomplete.', todo: 'Load the finance file on Actuals, or enter 0 if nothing was spent.' });
  }

  // The same money in two places: only initiatives that sell the same thing, with enough sales to compare.
  const units = groupBy(ran.filter(z => z.r.q >= 30 && !z.over), z => (z.x.brand || '') + '|' + (z.x.prop || '') + '|' + (z.x.unit || ''));
  for (const [u, list] of units) if (list.length > 1) {
    list.sort((a, b) => a.r.cost - b.r.cost); const lo = list[0], hi = list.at(-1), size = hi.r.cost / lo.r.cost - 1;
    if (size > limit('shift')) put('shift', hash(u), { ...open(hi.id, hi.x, 'plan|'), size, mark: lo.id + hi.id, title: 'A sale costs ' + rand(hi.r.cost - lo.r.cost) + ' less in ' + lo.x.name + ' than in ' + hi.x.name, why: rand(lo.r.cost) + ' against ' + rand(hi.r.cost) + ', from ' + num(lo.r.q) + ' and ' + num(hi.r.q) + ' sales.', todo: 'Test it: move about 10% of one month\'s spend across, then compare. A cheap channel can get dearer as it grows.' });
  }

  let over = []; try { over = m.capOver().filter(o => quarterEnd(o) >= t); } catch { /* half-typed dates */ }
  if (over.length) put('caps', 'all', { page: 'budgets', href: '/?tab=budgets', path: 'settings/caps', roles: ['admin', 'editor', 'finance'], mark: over.join(), title: 'Planned spend is over the cap for ' + and(over), why: 'The initiatives that count towards the cap add up to more than it allows.', todo: 'Raise the cap, or move or cut spend in that quarter.' });

  for (const [k, c] of Object.entries(docs['settings/closes']?.data || {})) {
    if (c.status === 'Ready for review') put('close', k, { page: 'close', href: '/?tab=close', roles: ['admin', 'finance'], not: [c.submittedBy, c.preparer], mark: c.submittedAt, title: month(k) + ' is waiting for approval', why: 'Sent for review' + (c.submittedAt ? ' on ' + day(c.submittedAt.slice(0, 10)) : '') + '. Someone who did not prepare it has to approve it.', todo: 'Check the figures, then approve them or send them back.' });
    if (c.status === 'Changes requested') put('returned', k, { page: 'close', href: '/?tab=close', roles: ['admin', 'editor', 'finance'], mark: String(c.log?.length), title: 'The ' + month(k) + ' close was sent back', why: 'Reason: ' + (c.log?.findLast(l => l.action === 'return')?.note || 'none given') + '.', todo: 'Correct it and send it for review again.' });
  }

  const posts = rows('posts/').filter(([, p]) => isDate(p.date)).sort((a, b) => a[1].date.localeCompare(b[1].date)), todo = posts.filter(([, p]) => !['Live', 'Done'].includes(p.status));
  const group = (rule, list, f) => { if (list.length) put(rule, 'all', { page: 'content', path: 'posts/' + list[0][0], href: '/content?post=' + list[0][0], mark: list.map(p => p[0]).join(), why: some(list.map(([, p]) => p.name + ' (' + day(p.date) + ')')) + '.', ...f }); };
  const past = todo.filter(([, p]) => p.date < t), begin = todo.filter(([, p]) => p.date >= t && p.start && p.start <= t && p.status === 'Planned' && !p.asset), check = todo.filter(([, p]) => p.date >= t && p.need && (p.start || addDays(p.date, -7)) <= addDays(t, 7));
  group('postlive', past, { title: many(past.length, 'post is', 'posts are') + ' past the date and not marked live', todo: 'Mark them live, or give them a new date.' });
  group('poststart', begin, { title: many(begin.length, 'post') + ' should have been started by now', todo: 'Start them and upload the creative, or move the date.' });
  group('postcheck', check, { title: many(check.length, 'post has', 'posts have') + ' something to check before work starts', why: some(check.map(([, p]) => p.name + ': ' + p.need), 2), todo: 'Settle these first, so nothing has to be redone.' });
  for (const [utm, list] of groupBy(posts.filter(([, p]) => p.utm), ([, p]) => p.utm.toLowerCase())) if (list.length > 1) put('utm', hash(utm), { page: 'content', path: 'posts/' + list[0][0], href: '/content?post=' + list[0][0], mark: String(list.length), title: list.length + ' posts share the tracking code ' + list[0][1].utm, why: some(list.map(([, p]) => p.name)) + '. Their results will be added together.', todo: 'Give each post its own code.' });
  const tasks = (docs['settings/content']?.data?.checks || []).filter(c => !c.done && isDate(c.date) && c.date < t);
  if (tasks.length) put('checklist', 'all', { page: 'content', href: '/content', path: 'settings/content', mark: tasks.map(c => c.what).join(), title: many(tasks.length, 'content check') + ' past the date', why: some(tasks.map(c => c.what), 2), todo: 'Tick off what is done on the content calendar.' });
  const stuck = rows('library/').filter(([, l]) => l.stt === 'In production' && /^\d{4}-\d\d$/.test(l.live || '') && l.live < m0);
  if (stuck.length) put('asset', 'all', { page: 'library', href: '/?tab=library', path: 'library/' + stuck[0][0], mark: stuck.map(s => s[0]).join(), title: many(stuck.length, 'creative is', 'creatives are') + ' still in production after the month planned to go live', why: some(stuck.map(([, l]) => l.name)) + '.', todo: 'Update the status or the month.' });

  watch({ docs, inits: m.st.inits, t, put });

  const sy = docs['settings/syncstat']?.data, failed = Object.entries(sy?.ok || {}).filter(e => e[1] === false).map(e => e[0]);
  if (failed.length) put('sync', 'all', { page: 'actuals', href: '/?tab=actuals', roles: ['admin', 'editor', 'finance'], mark: failed.join(), title: 'Automatic figures did not arrive: ' + failed.map(k => ({ ads: 'ad spend', web: 'website', leads: 'leads' })[k] || k).join(', '), why: failed.map(k => sy.msg?.[k]).filter(Boolean).join(' '), todo: 'Until it works, the last figures fetched are shown.' });

  if (learned.slip && learned.slip.v >= limit('slip')) {
    const next = [...m.st.inits.values()].filter(x => !x.hidden && isDate(x.launch) && x.launch > t && x.launch <= addDays(t, 90));
    if (next.length) put('slip', 'all', { ...open(next[0].id, next[0], 'work|'), size: learned.slip.v, mark: next.map(x => x.id).join(), title: 'Work here usually finishes ' + learned.slip.v + ' days late', why: 'Half of the last ' + learned.slip.n + ' finished tasks were at least that late. Starting soon: ' + some(next.map(x => x.name)) + '.', todo: 'Bring the due dates of launch-critical work forward by about that much.' });
  }

  for (const c of cases) if (c.status === 'agreed' && c.path && has(c.agreed?.value)) {
    const d = docs[c.path]?.data, v = d && fields(c.path, d)[c.field]; if (v === undefined || String(v) === String(c.agreed.value)) continue;
    const where = c.path.startsWith('posts/') ? { page: 'content', path: c.path, href: '/content?post=' + c.path.slice(6) } : c.path === 'settings/caps' ? { page: 'budgets', path: c.path, href: '/?tab=budgets' } : open(c.path.slice(12), d, SPOT[c.field]);
    const want = show(c.field, c.agreed.value), isNow = show(c.field, v);
    put(c.matched ? 'broken' : 'agreed', c.id, { ...where, mark: String(v), title: c.matched ? 'The ' + c.label + ' was changed after it was agreed' : 'The agreed ' + c.label + ' is not in the plan yet', why: 'Agreed on ' + day(c.agreed.at.slice(0, 10)) + ': ' + want + '. The plan says ' + isNow + '.', todo: c.matched ? 'Put it back, or raise it again so everyone agrees on the new figure.' : 'Change the plan to ' + want + '.' });
  }
  return out;
}

// ---------- the choices people can pull in different directions ----------
const LABEL = { budget: 'budget', target: 'target', launch: 'launch date', end: 'end date', status: 'status', brand: 'brand', prop: 'proposition', date: 'date', name: 'headline', owner: 'owner' };
const SPOT = { budget: 'overview|e-budget', target: 'overview|e-target', launch: 'overview|e-launch', end: 'overview|e-end', status: 'overview|e-status', brand: 'overview|e-brand', prop: 'overview|e-prop' };
const QUARTER = k => { const q = /^(\d{4})Q(\d)$/.exec(k); return q ? 'Q' + q[2] + ' FY' + q[1].slice(2) : k; };
const BRAND = { wetility: 'Wetility', versofy: 'Versofy', contiva: 'Contiva' };
function fields(path, d) {
  const o = {}, take = ks => { for (const k of ks) if (has(d?.[k])) o[k] = d[k]; };
  if (!d) return o;
  if (path.startsWith('initiatives/')) { take(['budget', 'target', 'launch', 'end', 'status', 'brand', 'prop']); for (const g of d.gates || []) o['gate:' + g.id] = g.s; }
  else if (path.startsWith('posts/')) take(['date', 'brand', 'name', 'status', 'owner']);
  else if (path === 'settings/caps') for (const [b, q] of Object.entries(d.caps || {})) for (const [k, v] of Object.entries(q || {})) if (+v) o['cap:' + b + ':' + k] = +v;
  return o;
}
function labelOf(path, field, d) {
  const [kind, a, b] = field.split(':');
  if (kind === 'gate') return 'decision on ' + ((d?.gates || []).find(g => g.id === a)?.name || 'a gate') + ' for ' + (d?.name || 'an initiative');
  if (kind === 'cap') return (BRAND[a] || a) + ' cap for ' + QUARTER(b);
  return (LABEL[field] || field) + ' of ' + (d?.name || (path.startsWith('posts/') ? 'a post' : 'an initiative'));
}
const show = (field, v) => !has(v) ? 'nothing' : field === 'budget' || field?.startsWith('cap:') ? rand(+v) : field === 'target' ? num(+v) : isDate(String(v)) ? day(String(v)) : BRAND[v] || String(v);

// Facts for people who disagree: what each choice means, what they already share, and a way forward to consider.
// open: the choices of the same plan that are being discussed as well.
function facts(c, docs, now = Date.now(), open = []) {
  const d = c.path && docs[c.path]?.data, t = today(now), is = d && fields(c.path, d)[c.field];
  const values = [...new Map([...Object.values(c.positions).map(p => p.value), ...(has(is) ? [is] : [])].map(v => [String(v), v])).values()];
  const out = { options: values.map(value => ({ value, text: show(c.field, value), note: '' })), common: '', way: 'Each say which result would change your mind. Then agree on the smallest test that would show it, and a date to look at it.' };
  if (!d) return out;
  const nums = values.map(Number), two = values.length > 1, lo = Math.min(...nums), hi = Math.max(...nums), set = f => out.options.forEach(o => { o.note = f(o.value) || ''; });
  if (c.path.startsWith('initiatives/')) {
    const x = { ...d, id: c.path.slice(12) }, m = planMath(docs, now); let r = {};
    try { r = results(x, m.planFor(x)); } catch { /* dates being changed */ }
    const real = r.q >= 10 ? r.cost : null, unit = x.unit || 'sales';
    const same = ['budget', 'target', 'launch'].filter(k => k !== c.field && !open.includes(k) && has(d[k]) && +d[k] !== 0).map(k => LABEL[k] + ' (' + show(k, d[k]) + ')');
    if (same.length) out.common = 'Not in question: the ' + and(same) + '.';
    if (c.field === 'budget' && +d.target > 0) set(v => rand(v / d.target) + ' for each of ' + num(d.target) + ' ' + unit + (real ? '. Results so far: ' + rand(real) + ' each, which would bring about ' + num(v / real) : ''));
    if (c.field === 'target' && +d.budget > 0) set(v => +v > 0 ? rand(d.budget / v) + ' for each one, from ' + rand(d.budget) + (real ? '. Results so far: ' + rand(real) + ' each' : '') : '');
    if (two && c.field === 'budget') out.way = real && +d.target > 0 ? 'At the cost so far, the target of ' + num(d.target) + ' needs about ' + rand(real * d.target) + '. Start from that figure, or change the target.' : 'There are no results yet to settle this. Fund ' + rand(lo) + ' now, and release the other ' + rand(hi - lo) + ' at a gate if the first results are good.';
    if (two && c.field === 'target') out.way = real && +d.budget > 0 ? 'At the cost so far, the budget would bring about ' + num(d.budget / real) + '. Use that as the plan.' : 'Plan on ' + num(lo) + ', and keep ' + num(hi) + ' as a Stretch budget option. Results will show which is right.';
    if (['launch', 'end'].includes(c.field)) {
      if (c.field === 'launch') set(v => { const n = (x.items || []).filter(i => i.s !== 'Done' && addDays(v, +i.off || 0) < t).length; return isDate(v) ? (n ? many(n, 'open task') + ' would already be late' : 'no open task would be late') : ''; });
      if (two) out.way = 'List the work that must be finished first and who does it. Choose the earliest date that work allows.';
    }
    if (c.field === 'status' || c.field.startsWith('gate:')) {
      const g = c.field.startsWith('gate:') && (d.gates || []).find(z => 'gate:' + z.id === c.field), open = g ? m.gateReady(g).why : m.checks(x).filter(k => !k[1]).map(k => k[0]);
      out.way = open.length ? 'Still open: ' + open.join('; ') + '. Agree on this once these are in place.' : 'Everything the planner asks for is in place, so the question is one of judgement. Name the risk each of you sees.';
    }
  }
  if (c.path === 'settings/caps' && two) { out.way = 'Keep ' + rand(lo) + ' as the cap, and agree on what has to happen before it goes up to ' + rand(hi) + '.'; }
  if (c.path.startsWith('posts/') && c.field === 'date') { set(v => d.start && d.start > v ? 'before the work is due to start' : ''); out.way = 'Take the later date if the creative is not ready, unless the post is tied to an event.'; }
  return out;
}

// The cards on Ready to grow: every running initiative that has spent something.
function growthList({ docs, now = Date.now(), learned = {}, said = {} }) {
  const m = planMath(docs, now), t = today(now), out = [];
  for (const [id, x] of m.st.inits) {
    if (x.hidden || !isDate(x.launch) || !isDate(x.end) || x.end < x.launch) continue;
    try { const g = growth(x, m.planFor(x), m, t, said[id], learned.limits?.corner ?? LIMITS.corner); if (g) out.push({ id, name: x.name, ...g }); } catch { /* half-typed data */ }
  }
  return out.sort((a, b) => !!(b.step && !b.ready && !b.go) - !!(a.step && !a.ready && !a.go) || String(a.name).localeCompare(String(b.name)));
}

module.exports = { review, growthList, facts, fields, labelOf, show, results, RULES, LIMITS, CLOSE_DAY, planMath, has, hash, today, addDays, daysTo, day };
