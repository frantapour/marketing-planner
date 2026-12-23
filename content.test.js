'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Readable } = require('node:stream');
const c = require('./content');
const { create, sniff } = require('./creatives');
const HEAD = ['Date', 'Brand', 'Headline', 'USP', 'Worry it answers', 'What it says', 'Channel', 'Format', 'Button', 'Audience', 'Start by', 'Check first', 'Status', 'Owner', 'utm_content'];
const row = (o = {}) => { const d = { Date: 46407, Brand: 'Wetility', Headline: 'Example one', Channel: 'Meta + Reels', Format: 'Static', 'Start by': 46400, Status: 'Planned', utm_content: 'ex_one', ...o }; return HEAD.map(h => d[h]); };
const book = (...rows) => ({ Calendar: [HEAD, ...rows] });

test('reads the workbook: Excel dates, guidance and dates without a year', () => {
  const { posts, guide } = c.fromWorkbook({ ...book(row()), 'Key dates': [['Date', 'What'], ['Fri 26 Mar', 'Holiday'], ['February', 'Not known yet']], Months: [['Month'], ['January, from the 20th', 'Theme', 'A', 'B']] });
  assert.equal(posts[0].date, '2027-01-20');
  assert.equal(posts[0].start, '2027-01-13');
  assert.deepEqual(guide.dates.map(d => d.date), ['2027-03-26', '']);
  assert.equal(guide.months[0].m, '2027-01');
  assert.equal(c.looseDate('By 28 Dec', '2027-01-20'), '2026-12-28');
});
test('names the row that is wrong', () => {
  assert.throws(() => c.fromWorkbook(book(row(), row({ Date: 'soon' }))), /Calendar row 3: Choose a date/);
  assert.throws(() => c.fromWorkbook(book(row({ Brand: 'Other' }))), /row 2/);
  assert.throws(() => c.fromWorkbook({ Sheet1: [['x']] }), /no Calendar sheet/);
});
test('loading twice adds nothing, and keeps owner, creative and ticked checks', () => {
  const checks = [['When', 'What', 'Action'], ['By 19 Jan', 'Prices', 'Confirm']];
  const file = { ...book(row(), row({ Headline: 'Example two', utm_content: '' })), 'Check first': checks };
  const first = c.planLoad({}, c.fromWorkbook(file));
  assert.deepEqual(first.counts, { new: 2, changed: 0, same: 0, kept: 0 });
  const docs = Object.fromEntries(first.rows.map(r => [r.path, { data: r.after }]));
  docs[c.GUIDE] = { data: { ...first.guide, checks: [{ ...first.guide.checks[0], done: true }] } };
  const p = first.rows[0].path;
  Object.assign(docs[p].data, { owner: 'Ann', asset: 'a1', init: 'i1' });
  docs['posts/own'] = { data: c.clean({ name: 'Only here', date: '2027-02-01', brand: 'Both' }) };
  const again = c.planLoad(docs, c.fromWorkbook(file));
  assert.deepEqual(again.counts, { new: 0, changed: 0, same: 2, kept: 1 });
  assert.equal(again.guide.checks[0].done, true);
  const moved = c.planLoad(docs, c.fromWorkbook(book(row({ Date: 46408, Headline: 'New words' }))));
  assert.equal(moved.rows[0].path, p);
  assert.deepEqual([moved.rows[0].after.owner, moved.rows[0].after.asset, moved.rows[0].after.init, moved.rows[0].after.date], ['Ann', 'a1', 'i1', '2027-01-21']);
});
test('a post keeps known fields only, and only an upload sets its creative', () => {
  const x = c.clean({ name: 'A', date: '2027-02-01', brand: 'both', asset: 'fake', other: 1 }, { asset: 'real' });
  assert.deepEqual([x.brand, x.asset, x.other, x.status], ['Both', 'real', undefined, 'Planned']);
  assert.throws(() => c.clean({ name: 'A', date: '2027-02-31', brand: 'Both' }));
  assert.throws(() => c.clean({ name: 'A', date: '2027-02-01', start: '2027-02-02', brand: 'Both' }));
});
test('a post with a creative gives one placement per channel that the register accepts once completed', () => {
  const Measure = require('./portfolio/measurement');
  const docs = { 'posts/p1': { data: c.clean({ name: 'A', date: '2027-01-20', brand: 'Versofy', ch: 'Meta + Reels', fmt: 'Animation', usp: 'Right size', utm: 'jan_v' }, { asset: 'l1' }) }, 'library/l1': { data: { ver: '02', up: { type: 'video/mp4' } } }, 'posts/p2': { data: c.clean({ name: 'B', date: '2027-01-21', brand: 'Both' }) } };
  const list = c.ready(docs);
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].places.map(x => [x.channel, x.publisher, x.creative, x.version, x.format]), [['Paid social', 'Meta', 'jan_v', '02', 'Video'], ['Paid social', 'Reels', 'jan_v', '02', 'Video']]);
  const rows = list[0].places.map(x => Measure.clean('placements', { ...x, placement: x.placement || 'Feed', product: 'Solar', geo: 'Tshwane', spend: 10, impressions: 100, source: 'Test' }));
  Measure.validate({ placements: rows, results: [] });
});
test('uploads: type comes from the file, limits hold and nothing is left behind', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'creative-')), store = create(dir, 1);
  const req = (b, size = b.length) => Object.assign(Readable.from([b]), { headers: { 'content-length': String(size) } });
  const png = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(100)]);
  const f = await store.receive(req(png));
  assert.equal(f.type, 'image/png');
  assert.equal(sniff(Buffer.from('<svg onload=alert(1)>')), '');
  await assert.rejects(store.receive(req(Buffer.from('<html><script>'))), { code: 415 });
  await assert.rejects(store.receive(req(png, 500)), { code: 400 });
  await assert.rejects(store.receive(req(png, 2 * 1024 * 1024)), { code: 507 });
  assert.deepEqual(fs.readdirSync(path.join(dir, 'creatives')), [f.id]);
  assert.equal(store.serve({ headers: {} }, null, '../users.json', { up: { type: 'image/png' } }, {}), false);
  assert.equal(store.serve({ headers: {} }, null, f.id, { up: { type: 'text/html' } }, {}), false);
  store.remove(f.id);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'creatives')), []);
  fs.rmSync(dir, { recursive: true });
});
