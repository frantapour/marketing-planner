'use strict';
// Audience insights: who becomes a customer, where they are, who passes credit and how the brands are placed.
// One document, settings/insights, filled from a workbook on the page. This repository is public:
// the figures, competitor notes and advice live in that document only, never in the code.
const DOC = 'settings/insights';
const text = v => String(v ?? '').replace(/[\x00-\x08\x0b-\x1f]/g, '').trim();
const low = v => text(v).toLowerCase().replace(/\s+/g, ' ');

// Each part of the page and the sheet it comes from. cols: [key, column heading, kind].
// Kinds: count and money are 0 or more; share is 0 to 100; pos is 0 to 100 or blank; the rest is text of at most that length.
const FUNNEL = [['leads', 'Leads', 'count'], ['sql', 'SQL', 'count'], ['signed', 'Signed', 'count'], ['approved', 'Credit approved', 'count'], ['installed', 'Installed', 'count']];
const WHO = [['brand', 'Brand', 40], ['period', 'Period', 40]];
const ADS = [['spend', 'Spend (R)', 'money'], ['clicks', 'Clicks', 'count']];
const PARTS = {
  age: { sheet: 'Age', label: 'leads by age', cols: [...WHO, ['age', 'Age', 20], ...FUNNEL] },
  area: { sheet: 'Province', label: 'leads by province', cols: [...WHO, ['area', 'Province', 60], ...FUNNEL] },
  town: { sheet: 'Town', label: 'leads by town', cols: [...WHO, ['area', 'Province', 60], ['town', 'Town', 80], ...FUNNEL] },
  ageArea: { sheet: 'Age x Province', label: 'leads by age and province', cols: [...WHO, ['area', 'Province', 60], ['age', 'Age', 20], ...FUNNEL] },
  adsAge: { sheet: 'Ads+funnel by age', label: 'ad spend by age', cols: [...WHO, ['age', 'Age', 20], ...ADS] },
  adsArea: { sheet: 'Ads+funnel by province', label: 'ad spend by province', cols: [...WHO, ['area', 'Province', 60], ...ADS] },
  credit: { sheet: 'Credit results', label: 'credit results', cols: [['brand', 'Brand', 40], ['by', 'By', 10], ['group', 'Group', 60], ['signed', 'Signed', 'count'], ['approved', 'Credit approved %', 'share'], ['rejected', 'Credit rejected %', 'share'], ['lost', 'Lost before a decision %', 'share']] },
  quality: { sheet: 'Lead quality', label: 'lead quality', cols: [['brand', 'Brand', 40], ['group', 'Group', 60], ['sql', 'SQL %', 'share'], ['nq', 'Non-Qualified %', 'share'], ['none', 'No score %', 'share']] },
  demand: { sheet: 'Home demand', label: 'home solar demand', cols: [['level', 'Level', 20], ['place', 'Place', 60], ['share', 'Share of opportunity %', 'share']] },
  homes: { sheet: 'Census homes', label: 'homes that suit solar', cols: [['level', 'Level', 20], ['place', 'Place', 80], ['area', 'Province', 60], ['owned', 'Owned homes', 'count'], ['loan', 'With a home loan', 'count'], ['car', 'Houses with a car', 'count'], ['unknown', 'Ownership not recorded %', 'share']] },
  heads: { sheet: 'Census heads', label: 'age of household heads', cols: [['age', 'Age', 20], ['houses', 'Houses', 'count']] },
  languages: { sheet: 'Census languages', label: 'main languages', cols: [['level', 'Level', 20], ['place', 'Place', 80], ['area', 'Province', 60], ['people', 'People', 'count'], ['english', 'English %', 'share'], ...[1, 2, 3, 4].flatMap(n => [['l' + n, 'Language ' + n, 40], ['s' + n, 'Share ' + n + ' %', 'share']])] },
  // A guide to one audience: each audience is a tab, each section a card, in the order of the sheet.
  guide: { sheet: 'Audience guide', label: 'audience guides', cols: [['audience', 'Audience', 40], ['section', 'Section', 60], ['rank', 'Order or priority', 10], ['item', 'Item', 300], ['detail', 'Detail', 500], ['evidence', 'Evidence', 600], ['source', 'Source', 600]] },
  results: { sheet: 'Audience results', label: 'our results by audience', cols: [['audience', 'Audience', 40], ['title', 'Title', 100], ['measure', 'Measure', 100], ['unit', 'Unit', 10], ['group', 'Group', 40], ['value', 'Value', 'money']] },
  takeaways: { sheet: 'Takeaways', label: 'takeaways', cols: [['brand', 'Brand', 40], ['topic', 'Topic', 20], ['finding', 'What we see', 400], ['action', 'What to do', 400]] },
  positions: { sheet: 'Brand positions', label: 'brand positions', cols: [['brand', 'Brand', 40], ['offer', 'Offer', 60], ['position', 'Suggested position', 200], ['why', 'Why', 400]] },
  maps: { sheet: 'Maps', label: 'positioning maps', cols: [['id', 'Map', 20], ['title', 'Title', 160], ['note', 'Note', 600], ['left', 'Left', 60], ['right', 'Right', 60], ['bottom', 'Bottom', 60], ['top', 'Top', 60], ['zone', 'Zone', 80], ['x1', 'Zone x1', 'pos'], ['y1', 'Zone y1', 'pos'], ['x2', 'Zone x2', 'pos'], ['y2', 'Zone y2', 'pos']] },
  points: { sheet: 'Map points', label: 'map points', cols: [['id', 'Map', 20], ['name', 'Name', 80], ['kind', 'Kind', 20], ['x', 'X', 'pos'], ['y', 'Y', 'pos'], ['detail', 'Detail', 200]] },
};
const NOTES = 'Notes';
const SHEETS = [NOTES, ...Object.values(PARTS).map(p => p.sheet)];
const MAX_ROWS = 1000;

function cell(v, kind, where) {
  if (typeof kind === 'number') {
    if (text(v).length > kind) throw Error(where + ' is too long (' + kind + ' characters at most).');
    return text(v);
  }
  if (kind === 'pos' && text(v) === '') return null;
  const n = typeof v === 'number' ? v : text(v) === '' ? NaN : Number(text(v));
  if (!Number.isFinite(n) || n < 0) throw Error(where + ' must be a number of 0 or more.');
  if ((kind === 'share' || kind === 'pos') && n > 100) throw Error(where + ' must be between 0 and 100.');
  if (kind === 'count' && n % 1) throw Error(where + ' must be a whole number.');
  return n;
}
// sheets: { name: rows }, as read from the file. Returns the parts found, or throws with the row to fix.
function fromWorkbook(sheets) {
  const rowsOf = name => Array.isArray(sheets?.[name]) ? sheets[name].map((r, i) => [i + 1, r]).filter(([, r]) => Array.isArray(r) && r.some(v => text(v))) : [];
  const out = {};
  for (const [key, { sheet, cols }] of Object.entries(PARTS)) {
    const [head, ...rows] = rowsOf(sheet);
    if (!head || !rows.length) continue;
    if (rows.length > MAX_ROWS) throw Error('The ' + sheet + ' sheet has too many rows (' + MAX_ROWS + ' at most).');
    const names = head[1].map ? Array.from(head[1], low) : [];
    const at = cols.map(([, label]) => names.indexOf(low(label)));
    const gone = cols.filter((c, i) => at[i] < 0).map(c => c[1]);
    if (gone.length) throw Error('The ' + sheet + ' sheet has no ' + gone.join(', ') + ' column.');
    out[key] = rows.map(([n, r]) => Object.fromEntries(cols.map(([k, label, kind], i) => [k, cell(r[at[i]], kind, sheet + ' row ' + n + ': ' + label)])));
  }
  if (!Object.keys(out).length) throw Error('This workbook has none of the sheets this page reads. It needs at least an Age or a Province sheet.');
  const notes = rowsOf(NOTES).map(([, r]) => text(r.find(v => text(v))).slice(0, 1000)).filter(t => low(t) !== 'notes').slice(0, 20);
  if (notes.length) out.notes = notes;
  return out;
}
// What loading the file would do. A part that is not in the file stays as it is, with the date it was loaded.
function planLoad(docs, parts, now = new Date().toISOString()) {
  const was = docs[DOC]?.data || {}, found = Object.keys(parts), label = k => PARTS[k]?.label || 'notes';
  return {
    data: { ...was, ...parts, at: { ...was.at, ...Object.fromEntries(found.map(k => [k, now])) } },
    found: found.map(label), kept: Object.keys(was.at || {}).filter(k => !found.includes(k)).map(label),
  };
}
module.exports = { DOC, SHEETS, fromWorkbook, planLoad };
