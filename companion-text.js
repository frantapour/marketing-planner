'use strict';
// Dates, amounts and words the Companion's checks share.
const DAY = 864e5, MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// The planner is used in South Africa, which is two hours ahead of UTC all year.
const today = now => new Date(now + 2 * 36e5).toISOString().slice(0, 10);
const isDate = s => /^\d{4}-\d\d-\d\d$/.test(s || '') && !isNaN(Date.parse(s));
const addDays = (s, n) => new Date(Date.parse(s) + n * DAY).toISOString().slice(0, 10);
const daysTo = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const addMonths = (m, n) => { const [y, k] = m.split('-').map(Number); return new Date(Date.UTC(y, k - 1 + n, 1)).toISOString().slice(0, 7); };
const day = s => +s.slice(8, 10) + ' ' + MON[+s.slice(5, 7) - 1] + ' ' + s.slice(0, 4);
const month = m => MON[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4);
const num = n => Math.round(n).toString().replace(/\B(?=(\d{3})+$)/g, '\u00a0');
const rand = n => 'R' + num(n);
const pct = n => Math.round(n * 100) + '%';
const has = v => v != null && v !== '';
const some = (list, n = 3) => list.slice(0, n).join(', ') + (list.length > n ? ' and ' + (list.length - n) + ' more' : '');
const many = (n, one, more) => n + ' ' + (n === 1 ? one : more || one + 's');
const and = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);
const groupBy = (list, f) => { const g = new Map(); for (const x of list) { const k = f(x); g.has(k) ? g.get(k).push(x) : g.set(k, [x]); } return g; };
const sum = o => Object.values(o || {}).reduce((s, v) => s + (+v || 0), 0);
// The same sentence with different amounts or months is the same finding.
const bare = t => t.replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, '').replace(/[\d\s\u00a0.,%]+/g, ' ');
const hash = s => { let h = 5381; for (const c of s) h = (h * 33 ^ c.codePointAt(0)) >>> 0; return h.toString(36); };

module.exports = { MON, today, isDate, addDays, daysTo, addMonths, day, month, num, rand, pct, has, some, many, and, groupBy, sum, bare, hash };
