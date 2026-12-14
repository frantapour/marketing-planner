'use strict';
// Daily pull of actuals from Windsor.ai (ad platforms, GA4) and Freshsales (leads and funnel).
// Only monthly totals are kept: no names, emails, phone numbers or other contact details are stored or logged.
// Keys come from Railway variables: WINDSOR_API_KEY, FRESHSALES_DOMAIN, FRESHSALES_API_KEY.

const WINDSOR = process.env.WINDSOR_BASE_URL || 'https://connectors.windsor.ai/'; // the override is for local tests only
const ADS = [
  { c: 'google_ads', p: 'Google Ads', conv: 'conversions' },
  { c: 'facebook', p: 'Meta', conv: 'actions_lead' },
  { c: 'tiktok', p: 'TikTok', conv: 'conversions' },
];
const ymd = d => d.toISOString().slice(0, 10);
const monthOf = s => { const t = String(s || ''); const m = t.match(/^(\d{4})-(\d{2})/); if (m) return m[1] + '-' + m[2]; const n = t.match(/^(\d{4})(\d{2})(\d{2})?$/); return n ? n[1] + '-' + n[2] : ''; };
const num = v => { const n = +v; return isFinite(n) ? n : 0; };
const r2 = v => Math.round(v * 100) / 100;

function range() {
  const now = new Date(), to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  const from = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth() - 13, 1));
  return { from: ymd(from), to: ymd(to) };
}

async function windsor(connector, fields, from, to) {
  const key = process.env.WINDSOR_API_KEY;
  const u = WINDSOR + connector + '?' + new URLSearchParams({ api_key: key, date_from: from, date_to: to, fields: fields.join(',') });
  const r = await fetch(u, { signal: AbortSignal.timeout(240e3) });
  const t = await r.text();
  if (!r.ok) throw new Error(connector + ': Windsor.ai answered ' + r.status);
  let d; try { d = JSON.parse(t); } catch { throw new Error(connector + ': Windsor.ai did not send JSON'); }
  if (!Array.isArray(d.data)) throw new Error(connector + ': ' + String(d.error || d.message || 'no data').slice(0, 160));
  return d.data;
}

async function pullAds(from, to) {
  const agg = new Map(), errs = [], failed = [];
  for (const a of ADS) {
    try {
      const rows = await windsor(a.c, ['date', 'account_name', 'campaign', 'spend', 'clicks', 'impressions', a.conv], from, to);
      for (const r of rows) {
        const m = monthOf(r.date); if (!m) continue;
        const k = [a.p, r.account_name || '', r.campaign || '', m].join('\u0001');
        const o = agg.get(k) || { p: a.p, acct: String(r.account_name || ''), cmp: String(r.campaign || ''), m, s: 0, c: 0, i: 0, v: 0 };
        o.s += num(r.spend); o.c += num(r.clicks); o.i += num(r.impressions); o.v += num(r[a.conv]);
        agg.set(k, o);
      }
    } catch (e) { errs.push(String(e.message || e)); failed.push(a.p); }
  }
  const rows = [...agg.values()].filter(o => o.s || o.c || o.v).map(o => ({ ...o, s: r2(o.s), v: r2(o.v) }));
  return { rows, errs, failed };
}

async function pullWeb(from, to) {
  const agg = new Map();
  const rows = await windsor('googleanalytics4', ['date', 'account_name', 'session_default_channel_group', 'sessions', 'conversions'], from, to);
  for (const r of rows) {
    const m = monthOf(r.date); if (!m) continue;
    const k = [r.account_name || '', r.session_default_channel_group || '', m].join('\u0001');
    const o = agg.get(k) || { prop: String(r.account_name || ''), ch: String(r.session_default_channel_group || 'Unassigned'), m, ss: 0, kv: 0 };
    o.ss += num(r.sessions); o.kv += num(r.conversions); agg.set(k, o);
  }
  return [...agg.values()].map(o => ({ ...o, kv: r2(o.kv) }));
}

// ---------- Freshsales ----------
function fsBase() {
  const raw = String(process.env.FRESHSALES_DOMAIN || '').trim();
  if (/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(raw)) return raw + '/crm/sales/api'; // local tests only
  let h = raw.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!h) return null;
  if (!h.includes('.')) h += '.myfreshworks.com';
  return 'https://' + h + (h.endsWith('freshsales.io') ? '/api' : '/crm/sales/api');
}
async function fs(pathq) {
  const base = fsBase();
  const r = await fetch(base + pathq, { headers: { Authorization: 'Token token=' + process.env.FRESHSALES_API_KEY, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(60e3) });
  if (r.status === 429) { await new Promise(s => setTimeout(s, 30e3)); return fs(pathq); }
  if (!r.ok) throw new Error('Freshsales answered ' + r.status + ' for ' + pathq.split('?')[0].replace(/\d{5,}/g, '…'));
  return r.json();
}
// Views and field names only (no records), to set up the counting on the Actuals tab.
async function fsMeta() {
  const [cv, dv, cf, df, st] = await Promise.all([
    fs('/contacts/filters'), fs('/deals/filters'), fs('/settings/contacts/fields'), fs('/settings/deals/fields'), fs('/selector/deal_stages').catch(() => ({})),
  ]);
  const flds = d => (d.fields || []).map(f => ({ name: f.name, label: f.label, type: f.type }));
  return {
    contactViews: (cv.filters || []).map(v => ({ id: v.id, name: v.name })),
    dealViews: (dv.filters || []).map(v => ({ id: v.id, name: v.name })),
    contactFields: flds(cf), dealFields: flds(df),
    stages: (st.deal_stages || []).map(s => ({ id: s.id, name: s.name })),
  };
}
const fval = (rec, name) => { if (!name) return undefined; if (rec[name] !== undefined) return rec[name]; return rec.custom_field ? rec.custom_field[name] : undefined; };
async function pages(kind, viewId, stopBefore, extra) {
  const out = [];
  for (let p = 1; p <= 400; p++) {
    const d = await fs('/' + kind + '/view/' + encodeURIComponent(viewId) + '?page=' + p + '&per_page=100&sort=created_at&sort_type=desc' + (extra || ''));
    const list = d[kind] || [];
    out.push({ list, d });
    const last = list[list.length - 1];
    if (!list.length || p >= ((d.meta && d.meta.total_pages) || 1)) break;
    if (stopBefore && last && last.created_at && String(last.created_at).slice(0, 7) < stopBefore) break;
  }
  return out;
}
// Counts per business unit, month and CRM source, the same steps as the Lead Data Processed workbook:
// leads and qualified in the month the lead came in; signed, credit approved and installed in the month each happened.
async function pullLeads(conf) {
  if (!conf || !Array.isArray(conf.views) || !conf.views.length) throw new Error('Freshsales: pick the contact views on the Actuals tab first.');
  const F = conf.f || {}, from = range().from.slice(0, 7), who = new Map(), agg = new Map();
  let linked = 0, unlinked = 0;
  const add = (bu, m, src, k) => { if (!m || m < from) return; const key = bu + '\u0001' + m + '\u0001' + src; const o = agg.get(key) || { bu, m, src, n: 0, q: 0, s: 0, a: 0, i: 0 }; o[k]++; agg.set(key, o); };
  const test = /(^|[-_])test/i;
  for (const v of conf.views) {
    for (const { list } of await pages('contacts', v.id, null)) for (const c of list) {
      const src = String(fval(c, F.src) ?? '').trim() || '(no source)', utm = String(fval(c, F.utm) ?? '');
      if (v.bu !== 'Versofy' && /^versofy/i.test(src)) continue;
      if (test.test(utm)) continue;
      const m = String(fval(c, F.reentered) || c.created_at || '').slice(0, 7);
      who.set(String(c.id), { bu: v.bu, src });
      add(v.bu, m, src, 'n');
      const sc = +fval(c, F.score); if (isFinite(sc) && sc >= 595) add(v.bu, m, src, 'q');
    }
  }
  if (conf.dealView) {
    const lost = new Set((conf.lostStages || []).map(String)), done = new Set((conf.doneStages || []).map(String)), okSt = new Set((conf.apStages || []).map(String));
    for (const { list, d } of await pages('deals', conf.dealView, null, '&include=contacts')) {
      const byDeal = new Map(); for (const c of d.contacts || []) for (const id of c.deal_ids || []) byDeal.set(String(id), String(c.id));
      for (const dl of list) {
        const cid = String((dl.contact_ids && dl.contact_ids[0]) || dl.contact_id || byDeal.get(String(dl.id)) || '');
        const w = who.get(cid); if (!w) { unlinked++; continue; }
        linked++;
        const stage = String(dl.deal_stage_id || ''), isLost = lost.has(stage), lr = String(fval(dl, F.lostReason) || '');
        add(w.bu, String(dl.created_at || '').slice(0, 7), w.src, 's');
        const ap = String(fval(dl, F.approved) || '').slice(0, 7), rej = /^credit rejected/i.test(lr);
        if (ap && !rej) add(w.bu, ap, w.src, 'a');
        else if (!ap && !rej && (okSt.has(stage) || done.has(stage))) add(w.bu, String(dl.updated_at || '').slice(0, 7), w.src, 'a');
        const ins = String(fval(dl, F.installed) || '').slice(0, 7); if (ins && !isLost) add(w.bu, ins, w.src, 'i');
        else if (!ins && done.has(stage)) add(w.bu, String(dl.updated_at || '').slice(0, 7), w.src, 'i');
      }
    }
  }
  who.clear();
  const rows = [...agg.values()];
  return { rows, n: rows.reduce((t, r) => t + r.n, 0), linked, unlinked };
}

// ---------- running it ----------
let running = null;
function create({ put, get }) {
  const BY = 'automatic sync';
  const status = () => (get('settings/syncstat') || {});
  async function run(why) {
    if (running) return running;
    running = (async () => {
      const st = { at: new Date().toISOString(), why: why || 'daily', ok: {}, msg: {} }, { from, to } = range();
      st.from = from; st.to = to;
      if (process.env.WINDSOR_API_KEY) {
        try { const a = await pullAds(from, to), kept = ((get('settings/syncads') || {}).rows || []).filter(r => a.failed.includes(r.p)); put('settings/syncads', { at: st.at, from, to, rows: a.rows.concat(kept) }, BY, null, true); st.ok.ads = !a.errs.length; st.msg.ads = a.errs.length ? a.errs.join('; ') + (kept.length ? ' (the last figures fetched are kept)' : '') : a.rows.length + ' campaign-months'; }
        catch (e) { st.ok.ads = false; st.msg.ads = String(e.message || e).slice(0, 300); }
        try { const w = await pullWeb(from, to); put('settings/syncweb', { at: st.at, from, to, rows: w }, BY, null, true); st.ok.web = true; st.msg.web = w.length + ' rows'; }
        catch (e) { st.ok.web = false; st.msg.web = String(e.message || e).slice(0, 300); }
      } else st.msg.ads = st.msg.web = 'WINDSOR_API_KEY is not set in Railway.';
      if (process.env.FRESHSALES_API_KEY && fsBase()) {
        try { const l = await pullLeads(get('settings/fsconf')); put('settings/actleads', { rows: l.rows, file: 'Freshsales (automatic)', at: st.at, n: l.n, auto: true }, BY); st.ok.leads = true; st.msg.leads = l.n + ' leads' + (get('settings/fsconf')?.dealView ? ', ' + l.linked + ' deals counted' + (l.unlinked ? ', ' + l.unlinked + ' deals not linked to a counted lead' : '') : ''); }
        catch (e) { st.ok.leads = false; st.msg.leads = String(e.message || e).slice(0, 300); }
      } else st.msg.leads = 'FRESHSALES_DOMAIN and FRESHSALES_API_KEY are not set in Railway.';
      st.done = new Date().toISOString();
      put('settings/syncstat', st, BY, null, true);
      console.log('Sync', why || 'daily', JSON.stringify(st.ok));
      return st;
    })().finally(() => { running = null; });
    return running;
  }
  function schedule() {
    // Once a day after 02:00 South African time (00:00 UTC), and on start if the last run is over 20 hours old.
    const tick = () => {
      const s = status(), ago = Date.now() - (s.at ? Date.parse(s.at) : 0), h = new Date().getUTCHours();
      if (!process.env.WINDSOR_API_KEY && !process.env.FRESHSALES_API_KEY) return;
      if (ago > 26 * 3600e3 || (ago > 12 * 3600e3 && h === 0)) run('daily').catch(e => console.error('Sync failed', e.message));
    };
    setTimeout(tick, 60e3); setInterval(tick, 3600e3);
  }
  return { run, schedule, fsMeta, configured: () => ({ windsor: !!process.env.WINDSOR_API_KEY, freshsales: !!(process.env.FRESHSALES_API_KEY && fsBase()) }), busy: () => !!running };
}
module.exports = { create, _t: { monthOf, range, fsBase } };
