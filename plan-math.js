'use strict';
// The planner page's own plan calculations, run on the server for the Companion.
// They are read from the marked parts of public/index.html, so there is one copy and the figures always agree.
const fs = require('node:fs');
const path = require('node:path');
const page = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
const parts = [...page.matchAll(/\/\*PLAN_MATH[^\n]*\*\/\n([\s\S]*?)\n\/\*END_PLAN_MATH\*\//g)].map(m => m[1]);
const WANT = ['st', 'planFor', 'planChecks', 'checks', 'capOver', 'gatesOf', 'gateReady', 'lostMap', 'funnel'];
const build = new Function('Date', 'localStorage', 'location', parts.join('\n') + '\nreturn {' + WANT.join(',') + '}');

// The plan as the page would see it at a moment: every initiative, the caps and the source of sales profiles.
module.exports = function planMath(docs, now = Date.now()) {
  class At extends Date { constructor(...a) { a.length ? super(...a) : super(now); } static now() { return now; } }
  const m = build(At, { getItem: () => null }, { search: '' });
  for (const [k, d] of Object.entries(docs)) if (k.startsWith('initiatives/') && d.data) m.st.inits.set(k.slice(12), { ...d.data, id: k.slice(12) });
  m.st.caps = docs['settings/caps']?.data?.caps || {};
  m.st.btypes = docs['settings/btypes']?.data?.types;
  m.st.sprof = docs['settings/srcprof']?.data?.profiles;
  try { m.st.lost = m.lostMap(); } catch { /* an initiative without dates: sales taken by overlap are left out */ }
  return m;
};
