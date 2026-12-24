'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const a = require('./audience');
const AGE = ['Brand', 'Period', 'Age', 'Leads', 'SQL', 'Signed', 'Credit approved', 'Installed', 'SQL %'];
const age = (...rows) => ({ Age: [AGE, ...rows] });
const row = ['Example', 'All', '25-34', 40, 20, 10, 5, 2, 50];

test('reads known columns only, in any order, and skips empty rows', () => {
  const p = a.fromWorkbook({ ...age(row, [], [...row].fill('')), Notes: [['Notes'], ['Counts only.']] });
  assert.deepEqual(p, { age: [{ brand: 'Example', period: 'All', age: '25-34', leads: 40, sql: 20, signed: 10, approved: 5, installed: 2 }], notes: ['Counts only.'] });
  assert.equal(a.fromWorkbook({ Age: [[...AGE].reverse(), [...row].reverse()] }).age[0].leads, 40);
});
test('names the sheet, row and column that is wrong', () => {
  const bad = (i, v) => () => a.fromWorkbook(age(row, row.map((x, j) => j === i ? v : x)));
  assert.throws(bad(3, 'many'), /Age row 3: Leads must be a number/);
  assert.throws(bad(3, ''), /Leads must be a number/);
  assert.throws(bad(3, -1), /Leads/);
  assert.throws(bad(3, 1.5), /whole number/);
  assert.throws(() => a.fromWorkbook({ Age: [AGE.slice(0, 4), row] }), /no SQL, Signed, Credit approved, Installed column/);
  assert.throws(() => a.fromWorkbook({ Sheet1: [['x']] }), /none of the sheets/);
  assert.throws(() => a.fromWorkbook({ 'Home demand': [['Level', 'Place', 'Share of opportunity %'], ['Metro', 'A', 101]] }), /between 0 and 100/);
});
test('a map point may have no place on the map', () => {
  const p = a.fromWorkbook({ 'Map points': [['Map', 'Name', 'Kind', 'X', 'Y', 'Detail'], ['1', 'A', 'Ours', '', 50, ''], ['1', 'B', 'Ours', 0, 50, '']] });
  assert.deepEqual(p.points.map(x => x.x), [null, 0]);
});
test('a file replaces its own parts and keeps the rest, each with its date', () => {
  const advice = a.fromWorkbook({ Takeaways: [['Brand', 'Topic', 'What we see', 'What to do'], ['Both', 'Age', 'See', 'Do']] });
  const first = a.planLoad({}, advice, '2027-01-01T00:00:00Z');
  const next = a.planLoad({ [a.DOC]: { data: first.data } }, a.fromWorkbook(age(row)), '2027-02-01T00:00:00Z');
  assert.deepEqual([next.found, next.kept], [['leads by age'], ['takeaways']]);
  assert.equal(next.data.takeaways.length, 1);
  assert.deepEqual(next.data.at, { takeaways: '2027-01-01T00:00:00Z', age: '2027-02-01T00:00:00Z' });
});
test('the page sends every sheet the server reads', () => {
  const page = fs.readFileSync(path.join(__dirname, 'public', 'audience.html'), 'utf8');
  const sent = JSON.parse(/const SHEETS=(\[.*?\]);/.exec(page)[1].replace(/'/g, '"'));
  assert.deepEqual([...sent].sort(), [...a.SHEETS].sort());
});
test('census sheets are optional and need whole counts', () => {
  const head = ['Level', 'Place', 'Province', 'Owned homes', 'With a home loan', 'Houses with a car', 'Houses', 'Ownership not recorded %'];
  const p = a.fromWorkbook({ 'Census homes': [head, ['Province', 'A', 'A', 10, 4, 5, 20, 12.5]] });
  assert.deepEqual(p.homes, [{ level: 'Province', place: 'A', area: 'A', owned: 10, loan: 4, car: 5, unknown: 12.5 }]);
  assert.throws(() => a.fromWorkbook({ 'Census homes': [head, ['Province', 'A', 'A', 10.5, 4, 5, 20, 12.5]] }), /row 2: Owned homes must be a whole number/);
});
test('an audience guide keeps its order and allows blank evidence', () => {
  const p = a.fromWorkbook({
    'Audience guide': [['Audience', 'Section', 'Order or priority', 'Item', 'Detail', 'Evidence', 'Source'], ['Group', 'Channels', 1, 'One', 'Reach', 'Study', 'https://example.com'], ['Group', 'Do', '', 'Two', '', '', '']],
    'Audience results': [['Audience', 'Title', 'Measure', 'Unit', 'Group', 'Value'], ['Group', 'Ours', 'Clicks', 'number', 'A', 2.6]],
  });
  assert.deepEqual(p.guide.map(r => [r.section, r.rank, r.evidence]), [['Channels', '1', 'Study'], ['Do', '', '']]);
  assert.equal(p.results[0].value, 2.6);
});
