'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { create } = require('./companion');
const { review, growthList, today } = require('./companion-review');
const { seed } = require('./v5');

const NOW = Date.parse('2027-06-16T08:00:00Z'), HOUR = 36e5, DAY = 24 * HOUR;
const plan = over => ({ name: 'Winter solar', brand: 'wetility', prop: 'sub', type: 'bau', status: 'Draft', launch: '2027-01-01', end: '2027-12-31', unit: 'installs', budget: 1200000, target: 240, split: { digital: 100 }, prof: { digital: 'even' }, items: [],
  spendShape: Object.fromEntries(Array.from({ length: 12 }, (_, i) => ['2027-' + String(i + 1).padStart(2, '0'), 100000])), salesShape: Object.fromEntries(Array.from({ length: 12 }, (_, i) => ['2027-' + String(i + 1).padStart(2, '0'), 20])),
  rev: { model: 'once', price: 90000 }, fun: { lsql: 40, ssig: 30 }, gates: [{ id: 'g', name: 'Year end', off: 360, s: 'Pending', kpis: [{ id: 'k', k: 'Sales vs plan', t: '80%' }] }], ...over });
const acts = (s, q, n = 5) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['2027-0' + (i + 1), { s, q }]));
const look = (docs, more = {}) => review({ docs: Object.fromEntries(Object.entries(docs).map(([k, data]) => [k, { data }])), now: NOW, ...more });
const ids = list => list.map(f => f.rule).sort();

// A planner with its files in a temporary folder and a clock that can be moved.
function planner(docs, people = { 'ann@x.co': 'editor', 'ben@x.co': 'editor', 'cat@x.co': 'admin', 'vic@x.co': 'viewer' }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'companion-')), history = path.join(dir, 'h.jsonl'), file = path.join(dir, 'companion.json');
  const p = { now: NOW, store: { rev: 0, docs: {} }, audits: [], file };
  const users = Object.fromEntries(Object.entries(people).map(([e, role]) => [e, { role, name: e[0].toUpperCase() + e.slice(1, 3) }]));
  p.users = users;
  p.put = (k, data, by, note) => { p.store.docs[k] = { data, by, rev: ++p.store.rev }; fs.appendFileSync(history, JSON.stringify({ rev: p.store.rev, at: new Date(p.now).toISOString(), by, path: k, data, note }) + '\n'); };
  p.edit = (k, change, by, note) => p.put(k, { ...p.store.docs[k].data, ...change }, by, note);
  for (const [k, d] of Object.entries(docs)) p.put(k, d, 'seed', 'starting point');
  p.start = () => { p.bot = create({ file, history, store: () => p.store, users: () => users, audit: e => p.audits.push(e), now: () => p.now }); };
  p.start();
  p.see = (who = 'ann@x.co') => p.bot.view(who, users[who].role);
  p.do = (who, action, d) => p.bot.act(who, users[who].role, { action, ...d });
  return p;
}
const W = 'initiatives/w';

test('a complete plan on track raises nothing, and the example only what it lacks', () => {
  assert.deepEqual(look({ [W]: plan({ act: acts(100000, 20) }) }), []);
  assert.ok(look(seed()).every(f => f.title && f.why && f.todo && f.href && f.id));
});
test('finds errors, gaps and decisions, each with a reason and a next step', () => {
  const found = look({
    [W]: plan({ budget: 900000, act: acts(100000, 20, 4), items: [{ id: 'a', t: 'Landing page', off: 10, s: 'Not started' }, { id: 'b', t: 'Radio', off: 170, s: 'Not started' }, { id: 'c', t: 'Done one', off: 1, s: 'Done' }] }),
    'initiatives/back': plan({ name: 'Backwards', launch: '2027-09-01', end: '2027-08-01' }),
    'initiatives/hid': plan({ name: 'Hidden', hidden: true, launch: '' }),
    'initiatives/new': plan({ name: 'New one', type: 'launch', launch: '2027-07-01', target: 0, salesShape: undefined, gates: undefined }),
    'settings/caps': { caps: { wetility: { '2028Q1': 1000 } } },
    'settings/closes': { '2027-05': { status: 'Ready for review', submittedBy: 'ann@x.co' } },
    'posts/1': { name: 'Late post', date: '2027-06-01', start: '2027-05-20', status: 'Planned', brand: 'Both', utm: 'u1', ch: '', need: '' }, 'posts/2': { name: 'Twin', date: '2027-07-01', start: '2027-06-10', status: 'Planned', brand: 'Both', utm: 'U1', need: 'Fee?' },
  });
  for (const r of ['sums', 'late', 'owner', 'dates', 'setup', 'caps', 'close', 'actuals', 'postlive', 'poststart', 'postcheck', 'utm']) assert.ok(ids(found).includes(r), r);
  assert.ok(!found.some(f => /Hidden/.test(f.title)));
  assert.match(found.find(f => f.rule === 'actuals').title, /^May 2027/);
  assert.match(found.find(f => f.rule === 'late').title, /1 overdue task$/);
});
test('half-typed plans never stop a review', () => {
  for (const x of [{}, { launch: '2027-01', end: null }, { launch: '2027-01-01', end: '2027-02-01', items: [{}], gates: [{}], act: { '2027-01': null } }]) assert.doesNotThrow(() => look({ [W]: x, 'posts/a': {}, 'library/a': {} }));
});
test('cost per sale is judged only when it is more than chance', () => {
  assert.ok(ids(look({ [W]: plan({ act: acts(130000, 16) }) })).includes('cost'));
  assert.ok(!ids(look({ [W]: plan({ act: acts(5000, 1, 2) }) })).includes('cost'), 'two sales prove nothing');
});
test('a gate asks for a decision only when the evidence is there', () => {
  const g = k => plan({ act: acts(100000, 20), gates: [{ id: 'g', name: 'Mid-year', off: 150, s: 'Pending', kpis: [{ id: 'k', k: 'Sales', t: '90', dir: 'ge', o: 'Ann', w: 'May', ...k }] }] });
  assert.deepEqual(ids(look({ [W]: g({}) })), ['evidence']);
  const [ok] = look({ [W]: g({ a: '95', ev: 'CRM' }) }), [miss] = look({ [W]: g({ a: '60', ev: 'CRM' }) });
  assert.equal(ok.kind, 'decide'); assert.match(ok.todo, /pass it/); assert.match(miss.todo, /hold the next spend.*Sales/);
});
test('days follow South African time', () => assert.equal(today(Date.parse('2027-06-15T22:30:00Z')), '2027-06-16'));

test('two people changing a figure back and forth are helped to agree, and the agreement is watched', () => {
  const p = planner({ [W]: plan({ act: acts(100000, 20) }) });
  p.now += HOUR; p.edit(W, { target: 300 }, 'ann@x.co');
  assert.equal(p.see().cases.length, 0, 'one change is not a disagreement');
  p.now += HOUR; p.edit(W, { target: 240 }, 'ben@x.co');
  let c = p.see('ann@x.co').cases[0];
  assert.equal(c.label, 'target of Winter solar'); assert.ok(c.waiting); assert.equal(p.see('ann@x.co').needsYou, 1);
  assert.deepEqual(c.views.map(v => [v.name, v.text, v.guess]), [['Ann', '300', true], ['Ben', '240', true]]);
  assert.match(c.facts.options[0].note, /R4.000 for each one/); assert.match(c.facts.way, /At the cost so far/);
  assert.equal(p.see('cat@x.co').needsYou, 0, 'nobody else is bothered');
  assert.equal(p.do('ann@x.co', 'view', { id: c.id, value: '270', reason: 'Winter demand' }), null);
  assert.ok(p.see('ben@x.co').cases[0].waiting); assert.equal(p.store.docs[W].data.target, 240, 'the plan is never changed');
  assert.equal(p.do('ben@x.co', 'view', { id: c.id, value: 'lots' }).code, 400);
  p.do('ben@x.co', 'view', { id: c.id, value: '270' });
  c = p.see().cases[0]; assert.equal(c.status, 'agreed'); assert.equal(c.agreed.text, '270');
  assert.ok(p.see().items.some(f => f.rule === 'agreed'), 'the plan still has to follow');
  p.edit(W, { target: 270, salesShape: undefined }, 'ben@x.co'); assert.ok(!p.see().items.some(f => ['agreed', 'broken'].includes(f.rule)));
  p.now += 30 * DAY; p.edit(W, { target: 500 }, 'cat@x.co');
  assert.equal(p.see().items.find(f => f.rule === 'broken').kind, 'decide');
});
test('an admin settles it only when outside it, asked or after three days, and with a reason', () => {
  const p = planner({ [W]: plan() });
  p.edit(W, { status: 'Agreed' }, 'ann@x.co'); p.now += HOUR; p.edit(W, { status: 'Draft' }, 'ben@x.co');
  const id = p.see().cases[0].id, go = who => p.do(who, 'settle', { id, value: 'Agreed', reason: 'All in place' });
  assert.equal(go('cat@x.co').code, 400); assert.equal(go('ann@x.co').code, 403); assert.equal(p.do('vic@x.co', 'view', { id, value: 'Draft' }).code, 403);
  assert.equal(p.do('ben@x.co', 'ask', { id }), null); assert.ok(p.see('cat@x.co').cases[0].judge);
  assert.equal(p.do('cat@x.co', 'settle', { id, value: 'Agreed', reason: 'ok' }).code, 400);
  assert.equal(go('cat@x.co'), null); assert.equal(p.see().cases[0].agreed.by, 'Cat'); assert.equal(p.audits.length, 1);
});
test('typing, old copies of a page and the daily sync are not disagreements', () => {
  const p = planner({ [W]: plan() });
  for (const t of [3, 30, 300, 240]) p.edit(W, { target: t }, 'ann@x.co');
  p.edit(W, { target: 300 }, 'automatic sync'); p.edit(W, { target: 240 }, 'ben@x.co');
  assert.equal(p.see().cases.length, 0);
  p.edit(W, { budget: 2000000 }, 'ann@x.co'); p.now += 60e3; p.edit(W, { budget: 1200000, audience: 'Families' }, 'ben@x.co');
  const v = p.see(); assert.equal(v.cases.length, 0); assert.match(v.items.find(f => f.rule === 'overwritten').title, /A save by Ben put back the budget/);
});
test('people can raise anything, and someone who left does not block it', () => {
  const p = planner({ [W]: plan() });
  assert.equal(p.do('ann@x.co', 'raise', { topic: 'Which brand leads in winter?', value: 'Versofy', people: ['__proto__', 'ann@x.co'] }).code, 400);
  assert.equal(p.do('ann@x.co', 'raise', { path: W, field: 'constructor', value: '1', people: ['ben@x.co'] }).code, 400);
  assert.equal(p.do('ann@x.co', 'raise', { topic: 'Which brand leads in winter?', value: 'Versofy', people: ['ben@x.co', 'cat@x.co'] }), null);
  const id = p.see('ben@x.co').cases[0].id; assert.ok(p.see('ben@x.co').cases[0].waiting);
  p.do('ben@x.co', 'view', { id, value: 'versofy' }); assert.equal(p.see().cases[0].status, 'open', 'Cat has not answered');
  p.users['cat@x.co'].disabled = true; p.do('ben@x.co', 'view', { id, value: 'Versofy' }); assert.equal(p.see().cases[0].status, 'agreed');
});

test('learns from feedback, says so, and can forget', () => {
  const many = Object.fromEntries([1, 2, 3, 4].map(i => ['initiatives/s' + i, plan({ name: 'Plan ' + i, act: { '2027-05': { s: 122000, q: 25 } } })]));
  const p = planner(many), spend = () => p.see().items.filter(f => f.rule === 'spend');
  assert.equal(spend().length, 4); assert.ok(spend()[0].canSmall);
  p.do('ann@x.co', 'aside', { id: spend()[0].id, why: 'small' }); assert.equal(spend().length, 3, 'one opinion sets aside one finding');
  assert.equal(p.see().aside.length, 1);
  p.do('ben@x.co', 'aside', { id: spend()[0].id, why: 'small' }); assert.equal(spend().length, 0, 'two people change it for everyone');
  const n = p.see().learned.find(x => x.id === 'small:spend'); assert.match(n.text, /24%/);
  p.start(); assert.equal(spend().length, 0, 'it remembers after a restart');
  assert.equal(p.do('ann@x.co', 'reset', { id: n.id }), null); assert.ok(spend().length >= 2);
});
test('decisions cannot be waved away, and a finding that changes comes back', () => {
  const p = planner({ [W]: plan({ act: acts(130000, 16) }), 'initiatives/l': plan({ name: 'Late', act: acts(100000, 20), items: [{ id: 'a', t: 'One', off: 1, s: 'In progress' }] }) });
  const f = r => p.see().items.find(x => x.rule === r);
  assert.equal(p.do('ann@x.co', 'aside', { id: f('cost').id, why: 'wrong' }).code, 400);
  assert.equal(p.do('ann@x.co', 'aside', { id: f('late').id, why: 'constructor' }).code, 400);
  p.do('ann@x.co', 'later', { id: f('cost').id }); assert.ok(!f('cost')); assert.ok(p.see('ben@x.co').items.some(x => x.rule === 'cost'));
  p.now += 8 * DAY; assert.ok(f('cost'));
  p.do('ann@x.co', 'aside', { id: f('late').id, why: 'known' }); assert.ok(!f('late'));
  p.edit('initiatives/l', { items: [{ id: 'a', t: 'One', off: 1, s: 'In progress' }, { id: 'b', t: 'Two', off: 2, s: 'In progress' }] }, 'ben@x.co'); assert.ok(f('late'));
  p.edit('initiatives/l', { items: [] }, 'ben@x.co'); assert.ok(p.see().done.some(d => /overdue/.test(d.title)));
});
test('learns what is normal from results and finished work', () => {
  const items = Array.from({ length: 9 }, (_, i) => ({ id: 'i' + i, t: 'Task ' + i, off: i, s: 'In progress' }));
  const p = planner({ [W]: plan({ items, launch: '2027-06-01' }), 'initiatives/n': plan({ name: 'Next', launch: '2027-08-01' }) });
  p.edit(W, { items: items.map(i => ({ ...i, s: 'Done' })), act: Object.fromEntries([6, 7, 8, 9, 10, 11].map(m => ['2027-' + String(m).padStart(2, '0'), { s: 130000, q: 26 }])) }, 'ann@x.co');
  const v = p.see(), said = v.learned.filter(n => n.on).map(n => n.text).join(' ');
  assert.match(said, /within 30% of plan here, so I speak up from 45%/); assert.match(said, /finishes 11 days after/);
  assert.ok(v.items.some(f => f.rule === 'slip'));
});
test('approval of a month is asked of someone who can give it', () => {
  const p = planner({ 'settings/closes': { '2027-05': { status: 'Ready for review', submittedBy: 'cat@x.co' } } }, { 'ann@x.co': 'editor', 'cat@x.co': 'admin', 'fin@x.co': 'finance' });
  assert.deepEqual(['ann@x.co', 'cat@x.co', 'fin@x.co'].map(w => p.see(w).needsYou), [0, 0, 1]);
});
test('a damaged memory file is kept aside and the review goes on', () => {
  const p = planner({ [W]: plan({ budget: 5 }) }); p.see(); fs.writeFileSync(p.file, '{"cases":');
  const was = console.error; console.error = () => {}; try { p.start(); } finally { console.error = was; }
  assert.ok(p.see().items.length); assert.ok(fs.existsSync(p.file + '.bad'));
});

// ---------- ready to grow ----------
const fun = { fstages: [{ id: 'lead', n: 'Lead' }, { id: 'sig', n: 'Signed', r: 10, sale: true }] }; // 200 leads for 20 sales a month, R500 a lead
const led = (s, n, q, k = 5, r) => Object.fromEntries(Array.from({ length: k }, (_, i) => ['2027-0' + (i + 1), { s, q, ...(r ? { r } : {}), src: { Meta: { n } } }]));
const rise = (to = 150000) => ({ ...plan().spendShape, '2027-07': to });
const corner = (over, said) => growthList({ docs: { [W]: { data: plan({ ...fun, ...over }) } }, now: NOW, said: { w: said } })[0];
test('names the weakest corner with the number that proves it', () => {
  const at = (act, said) => corner({ act }, said).weak?.key;
  assert.equal(at(led(100000, 200, 20)), undefined, 'on plan');
  assert.equal(at(led(100000, 100, 10)), 'traffic', 'half the leads, same rate');
  assert.equal(at(led(100000, 200, 10)), 'conversion', 'all the leads, half the rate');
  assert.equal(at(led(100000, 200, 20, 5, 20 * 60000)), 'economics', 'R60 000 income a sale, not R90 000');
  assert.equal(at(led(100000, 200, 20), { limit: { v: 4000 } }), 'economics');
  assert.equal(at(acts(100000, 10)), 'win', 'no leads loaded, so the two are not told apart');
  assert.equal(at(led(100000, 200, 2)), undefined, 'six sales prove nothing');
  const g = corner({ act: led(100000, 200, 10, 5, 10 * 90000) }); // the three shares multiply to income for each rand against plan
  assert.ok(Math.abs(g.corners.reduce((p, c) => p * c.share, 1) - 0.5) < 1e-9);
  assert.match(g.weak.why, /5.0% of leads buy, against 10% planned.*about 30 more sales/);
});
test('asks the four questions only when a budget is about to go up', () => {
  const rules = over => ids(look({ [W]: plan({ ...fun, act: led(100000, 200, 20), ...over }) }));
  assert.deepEqual(rules({}), []);
  assert.ok(rules({ spendShape: rise() }).includes('scale')); assert.ok(!rules({ spendShape: rise(110000) }).includes('scale'));
  assert.ok(!rules({ spendShape: { ...plan().spendShape, '2027-10': 150000 } }).includes('scale'), 'too far away to ask');
  assert.ok(!rules({ act: led(130000, 200, 16), spendShape: rise() }).includes('cost'), 'one question about money at a time');
});
test('results answer what they can, and win over an opinion', () => {
  const state = (act, said) => Object.fromEntries(corner({ act }, said).checks.map(c => [c.key, c.state]));
  assert.deepEqual(state(led(100000, 200, 20), { limit: { v: 6000 } }), { economics: 'yes', conversion: 'yes', traffic: 'open', operations: 'open' });
  const act = led(100000, 200, 20), yes = { yes: true, by: 'ann@x.co', at: '2027-06-01T08:00:00Z' }; act['2027-03'] = { s: 200000, q: 60, src: { Meta: { n: 250 } } };
  const s = state(act, { answers: { conversion: yes, traffic: yes, operations: yes } });
  assert.equal(s.conversion, 'no', 'one good month is not a steady rate'); assert.equal(s.traffic, 'no', 'a lead cost more when more was spent'); assert.equal(s.operations, 'yes');
  assert.equal(state(act, { answers: { operations: { ...yes, at: '2027-03-01T08:00:00Z' } } }).operations, 'open', 'an old answer is asked again');
});
test('the checklist is answered, or passed with a reason, and the limit is watched', () => {
  const p = planner({ [W]: plan({ ...fun, act: led(100000, 200, 20), spendShape: rise() }) }), asks = () => p.see().items.some(f => f.rule === 'scale'), id = 'w';
  assert.ok(asks()); assert.match(p.see().items[0].href, /tab=growth&init=w$/);
  assert.equal(p.do('vic@x.co', 'limit', { id, value: 6000 }).code, 403);
  for (const [a, d] of [['limit', { value: 'lots' }], ['answer', { check: 'economics', yes: true }], ['answer', { check: 'traffic', yes: 'yes' }], ['go', { reason: 'ok' }]]) assert.equal(p.do('ann@x.co', a, { id, ...d }).code, 400, a);
  assert.equal(p.do('ann@x.co', 'limit', { id: 'constructor', value: 1 }).code, 404);
  p.do('ann@x.co', 'limit', { id, value: 6000 }); p.do('ann@x.co', 'answer', { id, check: 'traffic', yes: true }); assert.ok(asks());
  p.do('ben@x.co', 'answer', { id, check: 'operations', yes: true }); assert.ok(!asks()); assert.ok(p.see().growth[0].ready);
  p.start(); assert.ok(!asks(), 'it remembers'); assert.equal(p.see().growth[0].checks[3].by, 'Ben');
  p.do('ben@x.co', 'answer', { id, check: 'operations', yes: false }); assert.ok(asks());
  assert.equal(p.do('ann@x.co', 'go', { id, reason: 'New team starts in July' }), null); assert.ok(!asks()); assert.equal(p.audits.at(-1).reason, 'New team starts in July');
  p.edit(W, { spendShape: rise(200000) }, 'ben@x.co'); assert.ok(asks(), 'a bigger rise is a new question');
  p.edit(W, { spendShape: plan().spendShape, act: led(130000, 200, 20) }, 'ben@x.co');
  assert.equal(p.see().items.find(f => f.rule === 'limit').kind, 'decide');
});

// ---------- wording and clashes ----------
const post = over => ({ name: 'Sunny days', msg: '', cta: '', brand: 'Wetility', date: '2027-08-02', status: 'Planned', ch: 'Meta', aud: 'New customers', need: '', utm: '', ...over });
const word = over => ({ id: 'r', say: ['free forever'], why: 'It is not free.', use: 'Say what it costs.', ...over });
const watched = (docs, w, more) => look({ ...docs, 'settings/watch': w }, more).filter(f => ['claim', 'clash'].includes(require('./companion-review').RULES[f.rule][0]));
test('finds wording that breaks a rule, and leaves the rest alone', () => {
  const hit = (p, w) => watched({ 'posts/a': post(p) }, { words: [word(w)] }).map(f => f.rule + ' ' + f.kind)[0];
  assert.equal(hit({ name: 'Solar, free  forever!' }), 'claim claim'); assert.equal(hit({ msg: 'A free-forever plan' }), 'claim claim');
  assert.equal(hit({ name: 'Carefree forever' }), undefined, 'whole words only'); assert.equal(hit({ msg: 'Never say free forever' }), undefined, 'about the rule');
  assert.equal(hit({ msg: 'Guaranteed' }, { say: ['guarantee*'], level: 'check' }), 'confirm claim');
  assert.equal(hit({ name: 'Free forever', msg: 'After the setup fee.' }, { ok: ['setup fee'] }), undefined, 'the condition is stated');
  assert.equal(hit({ name: 'Free forever' }, { brand: 'Versofy' }), undefined); assert.equal(hit({ name: 'Free forever', brand: 'Both' }, { brand: 'Versofy' }), 'claim claim');
  assert.equal(hit({ name: 'Free forever' }, { from: '2027-08-03' }), undefined); assert.equal(hit({ name: 'Free forever' }, { to: '2027-08-02' }), 'claim claim');
  assert.equal(hit({ name: 'Free forever', status: 'Live' }), undefined); assert.equal(hit({ name: 'Free forever', aud: 'Internal' }), undefined);
  assert.equal(hit({ name: 'Free forever', date: '2027-06-20' }), 'claim decide', 'it goes out this week');
  const [f] = watched({ [W]: plan({ hidden: true, items: [{ id: 'a', t: 'Write the free forever ad', off: 200, s: 'Not started' }] }) }, { words: [word()] });
  assert.match(f.title, /^Winter solar says "free forever"/); assert.equal(f.sel, 'w'); assert.match(f.todo, /what it costs/);
});
test('warns about messages to the same people, changes during a test, and shared areas', () => {
  const mail = (date, over) => post({ date, ch: 'Email', aud: 'Unsigned leads', ...over }), rules = (docs, w = {}) => watched(docs, w).map(f => f.rule);
  assert.deepEqual(rules({ 'posts/a': mail('2027-08-02'), 'posts/b': mail('2027-08-04') }), ['people']); assert.deepEqual(rules({ 'posts/a': mail('2027-08-02'), 'posts/b': mail('2027-08-05') }), []);
  assert.deepEqual(rules({ 'posts/a': mail('2027-08-02'), 'posts/b': mail('2027-08-05') }, { gap: 5 }), ['people']);
  assert.deepEqual(rules({ 'posts/a': mail('2027-08-02'), 'posts/b': mail('2027-08-02', { brand: 'Versofy' }), 'posts/c': mail('2027-08-02', { aud: 'Existing customers' }) }), []);
  const away = { id: 'x', name: 'Spring mail', from: '2027-05-01', ch: 'Email', aud: 'Leads with a quote', area: 'Durban' };
  assert.match(watched({ 'posts/a': mail('2027-08-02') }, { away: [away] })[0].why, /Spring mail \(outside the planner\) \(1 May 2027, no end date\)/);
  assert.deepEqual(rules({ 'posts/a': mail('2027-08-02') }, { away: [{ ...away, to: '2027-07-01' }] }), []);
  const tests = plan({ type: 'launch', items: [{ id: 't', t: 'Launch test 1, Wetility Prices page (runs to 15 Aug)', off: 211, s: 'Not started' }] }); // 31 Jul
  assert.match(watched({ [W]: tests, 'posts/a': post({ ch: 'Website' }), 'posts/b': post({ ch: 'Website', date: '2027-08-20' }), 'posts/c': post({ ch: 'Website', brand: 'Versofy' }) }, {})[0].title, /^1 website change planned during the test on the Wetility Prices page/);
  const at = (audience, over) => plan({ type: 'launch', audience, ...over });
  assert.deepEqual(rules({ [W]: at('Homes in Pretoria'), 'initiatives/b': at('Tshwane families') }), ['area']); assert.deepEqual(rules({ [W]: at('Pretoria'), 'initiatives/b': at('Tshwane', { type: 'bau' }) }), []);
  assert.deepEqual(rules({ [W]: at('eThekwini') }, { away: [away] }), ['area']);
});
test('wording rules can hold anything without stopping a review, and a warning is accepted, not silenced', () => {
  for (const w of [null, [], { words: 'x', away: {} }, { words: [null, {}, { say: ['*', '('], why: 'x' }], away: [{ name: 'x', from: 'soon' }], gap: 'lots' }]) assert.doesNotThrow(() => look({ 'posts/a': post(), 'settings/watch': w }));
  const { clean } = require('./companion-watch');
  assert.throws(() => clean({ words: [{ say: [], why: 'x' }] }), /words to look for/); assert.throws(() => clean({ away: [{ name: 'x', from: '2027-02-01', to: '2027-01-01' }] }), /before the first/); assert.throws(() => clean({ gap: 0 }), /1 to 30/);
  assert.deepEqual(clean({ words: [{ say: 'one; two', why: 'x' }] }).words[0].say, ['one', 'two']);
  const p = planner({ 'posts/a': post({ name: 'Free forever' }), 'posts/b': post({ name: 'Free forever two' }), 'posts/c': post({ name: 'Free forever three' }), 'settings/watch': { words: [word()] } }), claims = () => p.see().items.filter(f => f.rule === 'claim');
  assert.equal(claims().length, 3); assert.equal(p.see().watch.words.length, 1);
  for (const who of ['ann@x.co', 'ben@x.co']) assert.equal(p.do(who, 'aside', { id: claims()[0].id, why: 'wrong' }), null);
  assert.equal(claims().length, 1, 'the check goes on for the others');
  p.now = Date.parse('2027-07-30T08:00:00Z'); assert.equal(claims().length, 1, 'accepted is accepted, also in the last week'); assert.equal(claims()[0].kind, 'decide'); assert.equal(p.see().needsYou, 1);
  p.edit('posts/a', { msg: 'Really free forever, guaranteed' }, 'ann@x.co'); p.edit('posts/c', { name: 'Fair price' }, 'ann@x.co'); assert.equal(claims().length, 0);
});
