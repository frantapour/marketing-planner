'use strict';
// Which corner holds an initiative back, and whether it is ready for more budget.
// The idea is Perry Marshall's Tactical Triangle: traffic x conversion x economics. The four questions before
// scaling are the team's own. Everything comes from the plan, the actuals and what people answered; nothing is fetched.
const { addDays, addMonths, month, num, rand, pct, has } = require('./companion-text');

const MIN_SALES = 10;     // fewer say too little about a rate or a cost
const STEP = 0.15;        // planned spend this far above the last three months is a budget increase
const ANSWER_DAYS = 60;   // after that a yes or no has to be given again
const rate = v => v < 0.1 ? (v * 100).toFixed(1) + '%' : pct(v);
const add = (ks, f) => ks.reduce((s, k) => s + (f(k) || 0), 0);
const span = ks => ks.length === 1 ? month(ks[0]) : month(ks[0]) + ' to ' + month(ks.at(-1));
const leadsOf = a => Object.values(a?.src || {}).reduce((s, z) => s + (+z?.n || 0), 0);

const FIX = {
  traffic: ['traffic', 'Check who the ads reach before buying more. Say in the ad who the offer is for, and compare the cost of a lead by source.'],
  conversion: ['conversion', 'Fix this before buying more leads. Call the newest leads within minutes, and ask the affordability questions earlier.'],
  win: ['the cost of winning a sale', 'Load the leads on Actuals, so I can tell whether too few leads come in or too few of them buy.'],
  economics: ['economics', 'Look at the price, the package mix and what it costs to win a sale before adding spend.'],
};

// said: { limit: {v, by, at}, answers: {traffic|conversion|operations: {yes, by, at}}, go: {month, to, by, at, reason} }
function growth(x, pl, m, t, said = {}, weakFrom = 0.15) {
  const m0 = t.slice(0, 7); if (x.end < t) return null;
  const act = k => x.act?.[k] || {}, spent = Object.keys(x.act || {}).filter(k => k < m0 && +act(k).s > 0).sort();
  if (!spent.length) return null;
  const sold = spent.filter(k => has(act(k).q)), ks = sold.slice(-3), S = add(ks, k => +act(k).s), Q = add(ks, k => +act(k).q);
  const PS = add(ks, k => pl.spend[k]), PQ = add(ks, k => pl.sales[k]), enough = Q >= MIN_SALES, cost = enough ? S / Q : null;
  const limit = said.limit || null, past = !!(limit && cost && cost > limit.v);

  // ---------- the three corners, each as a share of plan over the same months ----------
  // Leads for each rand x sales for each lead x income for each sale = income for each rand.
  const plan = m.funnel(x, pl), PL = add(ks, k => plan[k]?.leads), PF = add(ks, k => plan[k]?.leads ? plan[k].q : 0);
  const withLeads = ks.length > 0 && ks.every(k => leadsOf(act(k)) > 0), L = withLeads ? add(ks, k => leadsOf(act(k))) : 0;
  const corners = [], put = (key, name, share, text) => corners.push({ key, name, share, text });
  if (enough && PS > 0 && PQ > 0) {
    if (withLeads && PL > 0 && PF > 0) {
      const planLead = PS / (PF < PQ ? PL * PQ / PF : PL), planRate = PF / PL; // leads are planned only for sources with a funnel
      put('traffic', 'Traffic', planLead / (S / L), rand(S / L) + ' for a lead, against ' + rand(planLead) + ' planned');
      put('conversion', 'Conversion', Q / L / planRate, rate(Q / L) + ' of leads buy, against ' + rate(planRate) + ' planned');
    } else put('win', 'Traffic and conversion', PS / PQ / cost, rand(cost) + ' to win a sale, against ' + rand(PS / PQ) + ' planned. ' + (withLeads ? 'The plan has no funnel rates' : 'Leads are not loaded') + ', so the two cannot be told apart');
    const worth = pl.rv.model === 'once' && ks.every(k => +act(k).r > 0) ? add(ks, k => +act(k).r) / Q : null, PW = worth && add(ks, k => pl.arpu[k] * pl.sales[k]) / PQ;
    const byWorth = PW > 0 ? worth / PW : null, byLimit = limit ? limit.v / cost : null, use = byLimit != null && (byWorth == null || byLimit < byWorth);
    if (use) put('economics', 'Economics', byLimit, rand(cost) + ' to win a sale, against the ' + rand(limit.v) + ' you can pay');
    else if (byWorth != null) put('economics', 'Economics', byWorth, rand(worth) + ' income for each sale, against ' + rand(PW) + ' planned');
  }
  // Weak: further below plan than people here care about, and further than chance explains for this many sales.
  const low = [...corners].sort((a, b) => a.share - b.share)[0], size = low ? 1 - low.share : 0;
  const weak = low && size > weakFrom && (low.key !== 'conversion' && low.key !== 'win' || size > 2 / Math.sqrt(Q)) ? {
    key: low.key, size, fix: FIX[low.key][0], todo: FIX[low.key][1], text: low.text,
    title: low.key === 'win' ? 'Traffic or conversion is the weakest corner' : low.name + ' is the weakest corner',
    why: low.text + ' (' + span(ks) + ', ' + num(Q) + ' sales).' + (low.key === 'economics' ? '' : ' At the planned rate the same spend would have brought about ' + num(Q / low.share - Q) + ' more sales.'),
  } : null;

  // ---------- before we scale ----------
  const from = addDays(t, -ANSWER_DAYS), checks = [];
  const check = (key, name, question, state, text, ask) => {
    const a = state === 'open' && ask === 'yesno' && said.answers?.[key], ok = a && a.at.slice(0, 10) >= from;
    checks.push({ key, name, question, state: ok ? (a.yes ? 'yes' : 'no') : state, text, ask: state === 'open' || key === 'economics' ? ask : '', ...(ok ? { by: a.by, at: a.at } : {}) });
  };
  const planCost = PQ > 0 ? PS / PQ : null, price = pl.rv.model === 'once' ? +pl.rv.price || 0 : 0;
  const costText = cost ? rand(cost) + ' for a sale (' + span(ks) + ')' + (planCost ? ', against ' + rand(planCost) + ' planned' : '') + '.' : ks.length ? 'Only ' + num(Q) + ' sales in ' + span(ks) + ', too few to judge the cost of a sale.' : 'No sales are entered on Actuals, so the cost of a sale is unknown.';
  check('economics', 'Economics', 'Do we make money on each sale at today\'s cost?', !cost ? 'open' : limit ? (past ? 'no' : 'yes') : price && cost > price ? 'no' : 'open', costText + (limit ? ' The most you can pay is ' + rand(limit.v) + '.' : ' I need to know the most you can pay for a sale and still make money.'), 'limit');

  const seen = sold.filter(k => leadsOf(act(k)) > 0).slice(-6), N = add(seen, k => leadsOf(act(k))), B = add(seen, k => +act(k).q);
  if (seen.length >= 3 && B >= 30 && B < N) {
    const p = B / N, by = seen.map(k => +act(k).q / leadsOf(act(k)));
    const jumps = seen.some((k, i) => Math.abs(by[i] / p - 1) > 0.25 && Math.abs(by[i] - p) > 2 * Math.sqrt(p * (1 - p) / leadsOf(act(k))));
    check('conversion', 'Conversion', 'Has the rate held steady?', jumps ? 'no' : 'yes', 'Between ' + rate(Math.min(...by)) + ' and ' + rate(Math.max(...by)) + ' of leads bought each month, ' + span(seen) + '.', 'yesno');
  } else check('conversion', 'Conversion', 'Has the rate held steady, not just for one good week?', 'open', 'I need three months of leads and sales on Actuals to see this.' + (sold.length > 1 ? ' Sales by month: ' + sold.slice(-3).map(k => num(+act(k).q)).join(', ') + '.' : ''), 'yesno');

  // More of the right people: when the most was spent, a lead did not cost more.
  const spends = seen.map(k => +act(k).s), top = seen[spends.indexOf(Math.max(...spends))], rest = seen.filter(k => k !== top);
  if (seen.length >= 3 && Math.max(...spends) >= 1.15 * add(rest, k => +act(k).s) / rest.length) {
    const hi = +act(top).s / leadsOf(act(top)), lo = add(rest, k => +act(k).s) / add(rest, k => leadsOf(act(k)));
    check('traffic', 'Traffic', 'Are there more of the right people to reach?', hi > lo * 1.15 ? 'no' : 'yes', 'In ' + month(top) + ', the month with the most spend, a lead cost ' + rand(hi) + '. In the other months it cost ' + rand(lo) + '.', 'yesno');
  } else check('traffic', 'Traffic', 'Are there more of the right people to reach?', 'open', seen.length >= 3 ? 'Spend has been too even to show what more money does to the cost of a lead.' : 'I need three months of leads on Actuals to see this.', 'yesno');
  check('operations', 'Operations', 'Can sales and installers handle more?', 'open', 'The planner has no figures for this, so someone has to say.', 'yesno');

  // A planned rise in the next two months, against the three months before it: actual spend where it is in, else the plan.
  let step = null;
  for (let i = 1; i <= 2 && !step; i++) {
    const k = addMonths(m0, i), base = [3, 2, 1].map(n => addMonths(k, -n)).filter(b => pl.spend[b] != null).map(b => b < m0 && has(act(b).s) ? +act(b).s : pl.spend[b]), avg = base.reduce((a, b) => a + b, 0) / base.length;
    if (base.length === 3 && avg > 0 && pl.spend[k] / avg - 1 >= STEP) step = { month: k, from: avg, to: pl.spend[k], size: pl.spend[k] / avg - 1 };
  }
  // A go-ahead covers the rise it was given for, not a bigger one added later.
  const go = step && said.go && said.go.month === step.month && step.to <= said.go.to * 1.05 ? said.go : null;
  return { period: ks.length ? span(ks) : '', sales: Q, cost, limit, past, corners, weak, checks, ready: checks.every(c => c.state === 'yes'), step, go };
}

module.exports = { growth, CHECKS: ['traffic', 'conversion', 'operations'] };
