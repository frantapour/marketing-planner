"use strict";
const valid = Number.isFinite;
function solveMix(A, b, utility) {
  let m = b.length,
    n = A[0].length,
    N = m + n,
    basis = b.map((_, i) => n + i),
    T = A.map((r, i) =>
      r.concat(
        b.map((_, j) => +(j === i)),
        b[i],
      ),
    ),
    goals = utility.map((r) => r.concat(Array(m + 1).fill(0))),
    all = T.concat(goals);
  for (let step = 0; step < 6000; step++) {
    let j = 0;
    for (; j < N; j++) {
      let g = goals.find((r) => Math.abs(r[j]) > 1e-9);
      if (g && g[j] > 0) break;
    }
    if (j === N) {
      let x = Array(n).fill(0);
      basis.forEach((k, i) => {
        if (k < n) x[k] = Math.max(0, T[i][N]);
      });
      return x;
    }
    let i = -1,
      best = Infinity;
    T.forEach((r, h) => {
      if (r[j] > 1e-11) {
        let q = r[N] / r[j];
        if (
          q < best - 1e-9 ||
          (Math.abs(q - best) <= 1e-9 && basis[h] < basis[i])
        ) {
          i = h;
          best = q;
        }
      }
    });
    if (i < 0) throw Error("Could not bound the allocation.");
    let z = T[i],
      p = z[j];
    for (let k = 0; k <= N; k++) z[k] /= p;
    for (let r of all)
      if (r !== z) {
        let v = r[j];
        if (v) for (let k = 0; k <= N; k++) r[k] -= v * z[k];
        r[j] = 0;
      }
    basis[i] = j;
  }
  throw Error("Check the input ranges. The solver did not converge.");
}

// The portfolio is isolated from the historical BAU ledger. All monetary values use ZAR.
let pIndex = 0,
  pStep = 0;
const multiPages = ["multi", "product", "tracking"];
function catalogue() {
  return [
    [
      "Solar subscription",
      "Installed homes",
      "Signed",
      "Commissioned",
      "Installation slots",
      "New households",
      "Homeowners with high electricity costs or unreliable supply",
      "Compare total monthly energy costs and identify which essentials need backup.",
      "Roof rights • Usage • Tariff • Load • Contract fit",
      "Commissioning accepted and service live",
      "Check my bill",
      "Search",
      "Website",
      300,
      350,
      9000,
      2000,
      7000,
      28,
      9000,
      230,
      55,
      16,
      72,
      90,
      4200,
      14,
      180,
      "Field activations",
      "App",
    ],
    [
      "Service plans",
      "Active paid plans",
      "Enrolled",
      "Activated",
      "Support onboarding slots",
      "Existing customers",
      "Owners of supported equipment outside current cover",
      "Know who will help when a fault interrupts your day.",
      "Device • Warranty • Address • Exclusions • Fee",
      "First payment cleared and cover active",
      "Check my cover",
      "Customer email",
      "App",
      500,
      800,
      1650,
      650,
      550,
      8,
      3200,
      27,
      72,
      35,
      86,
      80,
      1500,
      5,
      35,
      "Paid social",
      "AI chatbot",
    ],
    [
      "Maintenance plans",
      "Paid maintenance plans",
      "Contracted",
      "First visit completed",
      "First-visit appointments",
      "Existing customers",
      "Installed households due for preventive maintenance",
      "Plan preventive checks around your schedule.",
      "Asset age • Last visit • Service area • Visit scope • Fee",
      "First paid scheduled visit completed",
      "Check my next service",
      "Service reminders",
      "Booking page",
      220,
      260,
      2300,
      1100,
      700,
      10,
      2600,
      36,
      65,
      30,
      80,
      88,
      1100,
      9,
      95,
      "Partner referrals",
      "Booking page",
    ],
    [
      "Water backup",
      "Commissioned systems",
      "Quote accepted",
      "Commissioned",
      "Plumbing crew slots",
      "New households",
      "Properties affected by water interruptions with suitable tank space",
      "Assess how much backup water your household needs.",
      "Property rights • Space • Pressure • Water quality • Intended use",
      "Installed system tested and accepted",
      "Book a site assessment",
      "Local search",
      "Website",
      90,
      105,
      7000,
      1900,
      3500,
      28,
      1800,
      160,
      58,
      20,
      70,
      90,
      1100,
      12,
      125,
      "Field activations",
      "Booking page",
    ],
    [
      "Utility solutions",
      "Live billed accounts",
      "Consent obtained",
      "First bill issued",
      "Billing activations",
      "New accounts",
      "Eligible metered sites seeking simpler utility management",
      "See how your meter, tariff and charges fit together.",
      "Authority • Meter • Tariff • Coverage • Consent",
      "Account live with first valid bill issued",
      "Check my meter",
      "Partner referrals",
      "Account portal",
      350,
      520,
      2200,
      760,
      850,
      13,
      3500,
      55,
      65,
      28,
      75,
      85,
      1600,
      10,
      85,
      "Search",
      "Website",
    ],
    [
      "Rewards",
      "Transacting members",
      "Joined",
      "First transaction",
      "Transaction activations",
      "Existing customers",
      "Eligible customers who have yet to use rewards",
      "See which everyday transactions qualify and how to redeem.",
      "Eligibility • Consent • Qualifying spend • Expiry • Redemption",
      "First eligible transaction settled per member",
      "See how to earn",
      "In-app prompts",
      "App",
      3000,
      6000,
      230,
      115,
      55,
      0,
      18000,
      4,
      87,
      62,
      60,
      70,
      8000,
      8,
      25,
      "Customer email",
      "App",
    ],
    [
      "Custom product",
      "Completed outcomes",
      "Accepted",
      "Completed",
      "Fulfilment slots",
      "New customers",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      "",
      "",
    ],
  ];
}
function productTemplate(i, example = false) {
  let [
    name,
    unit,
    accept,
    finish,
    capacityLabel,
    audience,
    segment,
    promise,
    checks,
    definition,
    cta,
    channel,
    route,
    goal,
    capacity,
    value,
    cost,
    limit,
    minutes,
    market,
    price,
    q,
    s,
    f,
    inc,
    volume,
    overlap,
    extra,
    other,
    dest,
  ] = catalogue()[i];
  const row = (channel, route, price, volume, overlap, q, s, f, inc) => ({
    channel,
    route,
    price,
    volume,
    overlap,
    q,
    s,
    f,
    inc,
    role: "Demand capture",
    filter: "",
    message: "",
    enabled: true,
  });
  let channels = [
    row(channel, route, price, volume, 0, q, s, f, inc),
    row(
      other,
      dest,
      extra,
      Math.round(volume * 0.6),
      overlap,
      Math.max(q - 6, 0),
      Math.max(s - 3, 0),
      f,
      inc,
    ),
  ];
  channels[1].role = "Build trust";
  channels.forEach((c) => {
    c.base = 70;
    c.premium = 25;
  });
  if (!example) {
    goal = capacity = value = cost = limit = minutes = market = null;
    channels = [row(channel, route, null, null, 0, null, null, null, null)];
  }
  channels.forEach((c) => {
    c.base ??= 100;
    c.premium ??= 0;
  });
  return {
    booked: 0,
    maturity: example ? ([75, 95, 85, 70, 90, 100][i] ?? 100) : 100,
    family: catalogue()[i][0],
    name,
    unit,
    accept,
    finish,
    capacityLabel,
    audience,
    segment,
    promise,
    checks,
    definition,
    cta,
    goal,
    capacity,
    value,
    cost,
    limit,
    minutes,
    market,
    channels,
    enabled: true,
    source: example ? "Illustrative inputs only" : "",
    evidence: "",
    owner: "",
    risk: "",
    neutral: "",
    actual: {},
  };
}
function newPeriod(demo) {
  return {
    demo,
    budget: demo ? 1600000 : null,
    reserve: demo ? 120000 : null,
    hours: demo ? 1600 : null,
    mode: "value",
    list: demo
      ? catalogue()
          .slice(0, 6)
          .map((_, i) => productTemplate(i, true))
      : [],
    baseline: null,
  };
}
function multiState() {
  let x = (d.multi ??= {
    month: "2027-03",
    periods: { "2027-03": newPeriod(true) },
  });
  return x.periods[x.month];
}
function v4Check(x) {
  if (x == null) return;
  const obj = (a) => a && typeof a === "object" && !Array.isArray(a),
    n = (a, m = 1e10) => a == null || (valid(a) && a >= 0 && a <= m);
  const dateOK = (m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
  if (!obj(x.periods) || !dateOK(x.month) || !Object.hasOwn(x.periods, x.month))
    throw Error();
  for (let [m, b] of Object.entries(x.periods)) {
    if (
      !dateOK(m) ||
      !obj(b) ||
      !Array.isArray(b.list) ||
      b.list.length > 25 ||
      !["target", "value"].includes(b.mode) ||
      !["budget", "hours", "reserve"].every((k) => n(b[k]))
    )
      throw Error();
    if (
      b.baseline &&
      (!Array.isArray(b.baseline.rows) ||
        b.baseline.rows.length !== b.list.length ||
        b.baseline.rows.some(
          (y) => !obj(y) || !valid(y.out) || !valid(y.spend),
        ))
    )
      throw Error();
    for (let p of b.list) {
      if (
        !obj(p) ||
        !obj(p.actual) ||
        !Array.isArray(p.channels) ||
        !p.channels.length ||
        p.channels.length > 10 ||
        ![
          "minutes",
          "value",
          "cost",
          "capacity",
          "market",
          "goal",
          "limit",
        ].every((k) => n(p[k])) ||
        !["spend", "out", "kept", "resp"].every((k) => n(p.actual[k]))
      )
        throw Error();
      for (let c of p.channels)
        if (
          !obj(c) ||
          !["price", "volume"].every((k) => n(c[k])) ||
          !["q", "s", "f", "inc", "overlap"].every((k) => n(c[k], 100)) ||
          (c.pairs && (!Array.isArray(c.pairs) || c.pairs.length > 10)) ||
          (c.gates &&
            (!Array.isArray(c.gates) ||
              c.gates.length !== 5 ||
              c.gates.some((g) => !obj(g)))) ||
          (c.tests &&
            (!Array.isArray(c.tests) ||
              c.tests.length !== 2 ||
              c.tests.some((t) => !obj(t))))
        )
          throw Error();
    }
  }
}
function solvePlan(b, loss) {
  let target = b.mode === "target",
    issues = [],
    lines = [],
    all = b.list.map((p) => ({
      p,
      spend: 0,
      out: 0,
      lift: 0,
      net: 0,
      deferred: 0,
      hours: 0,
      resp: 0,
      channels: [],
    }));
  const ok = (x, min = 0) => valid(x) && x >= min && x <= 1e10;
  if (
    ![b.budget, b.reserve, b.hours].every((x) => ok(x)) ||
    b.reserve > b.budget
  )
    issues.push(
      "Enter a valid budget, reserve within budget and shared sales hours.",
    );
  if (!b.list.some((p) => p.enabled))
    issues.push("Include at least one product.");
  let seen = new Set();
  all.forEach((r, i) => {
    let p = r.p;
    if (!p.enabled) return;
    let key = String(p.name || "")
        .trim()
        .toLowerCase(),
      id = p.name || "Product " + (i + 1);
    if (
      !key ||
      seen.has(key) ||
      !String(p.unit || "").trim() ||
      !String(p.accept || "").trim() ||
      !String(p.finish || "").trim() ||
      !String(p.capacityLabel || "").trim() ||
      !String(p.definition || "").trim()
    )
      issues.push(
        id +
          " · Set a unique product name, all stage labels and the completion rule.",
      );
    seen.add(key);
    if (
      ![
        p.value,
        p.cost,
        p.minutes,
        p.goal,
        p.capacity,
        p.market,
        p.limit,
      ].every((x) => ok(x)) ||
      ![p.goal, p.capacity, p.market].every(Number.isInteger)
    )
      issues.push(
        id +
          " · Complete economics, whole-number targets, audience and capacity.",
      );
    if (
      !ok(p.booked) ||
      p.booked > p.capacity ||
      !Number.isInteger(p.booked) ||
      !ok(p.maturity) ||
      p.maturity > 100
    )
      issues.push(id + " · Verify existing commitments and timing.");
    if (p.displace && (!ok(p.lostMargin) || !p.lossBasis?.trim()))
      issues.push(id + " · Check the displacement amount and its source.");
    if (!p.channels.some((c) => c.enabled))
      issues.push(id + " · Include a channel or exclude the product.");
    p.channels.forEach((raw, j) => {
      if (!raw.enabled) return;
      const problem = labIssue(p, j);
      if (problem) {
        issues.push(id + " · " + raw.channel + " · " + problem);
        return;
      }
      const pilot = raw.useTest && raw.tests[raw.useTest === "A" ? 0 : 1];
      const input = {
        ...raw,
        price: pilot ? pilot.cost / pilot.responses : raw.price,
        q: raw.screening ? qualify(raw).passed : raw.q,
        overlap: p.matrix ? loss[i][j] : raw.overlap,
      };
      let c = input;
      if (
        !String(c.channel || "").trim() ||
        !String(c.route || "").trim() ||
        !ok(c.price, 0.01) ||
        !ok(c.volume) ||
        !ok(c.premium) ||
        ![c.base, c.q, c.s, c.f, c.overlap, c.inc].every(
          (x) => ok(x) && x <= 100,
        )
      )
        issues.push(
          id + " · Check channel " + (j + 1) + " costs, destination and rates.",
        );
      for (const [tier, share, factor] of [
        ["Base", c.base / 100, 1],
        ["Higher", 1 - c.base / 100, 1 + c.premium / 100],
      ]) {
        if (!share) continue;
        let source = input;
        c = {
          ...source,
          price: source.price * factor,
          volume: source.volume * share,
        };
        let eventual =
            ((((((1 - c.overlap / 100) * c.q) / 100) * c.s) / 100) * c.f) / 100,
          k = (eventual * p.maturity) / 100,
          lift = (k * c.inc) / 100,
          margin =
            lift * (p.value - p.cost - (p.displace ? p.lostMargin : 0)) -
            c.price,
          reject = !k
            ? "No completions"
            : !lift
              ? "No incremental effect"
              : margin <= 0
                ? "No positive return"
                : c.price > p.limit * lift + 1e-8
                  ? "Above cost limit"
                  : !c.volume
                    ? "No volume"
                    : target && !p.goal
                      ? "No target"
                      : "";
        let z = {
          i,
          j,
          c,
          k,
          tier,
          eventual,
          lift,
          margin,
          effort: ((((1 - c.overlap / 100) * c.q) / 100) * p.minutes) / 60,
          reject,
          qty: 0,
          spend: 0,
          out: 0,
          net: 0,
        };
        r.channels.push(z);
        if (!reject) lines.push(z);
      }
    });
  });
  if (target && !all.some((r) => r.p.enabled && r.p.goal > 0))
    issues.push("Set a target above zero for at least one included product.");
  if (issues.length) return { issues, all };
  let ceiling = b.budget - b.reserve,
    A = [],
    B = [];
  // In target mode maximise the common attainable fraction of all requested outcomes.
  // Each product is bounded above by its requested target. Then minimise media cost.
  function cap(fn, bound, last = 0) {
    A.push(lines.map(fn).concat(target ? [last] : []));
    B.push(bound);
  }
  if (b.mode === "volume" && b.list.filter((p) => p.enabled).length !== 1)
    throw Error("Compare one product at a time.");
  if (!target) cap((z) => z.c.price, ceiling);
  cap((z) => z.effort, b.hours);
  all.forEach(({ p }, i) => {
    if (!p.enabled) return;
    cap(
      (z) => (z.i === i ? z.k : 0),
      Math.min(p.capacity - p.booked, target ? p.goal : Infinity),
    );
    cap((z) => (z.i === i ? z.eventual : 0), p.market);
    if (target && p.goal) cap((z) => (z.i === i ? -z.k : 0), 0, p.goal);
  });
  lines.forEach((l, i) => cap((z, j) => +(i === j), l.c.volume));
  if (target) cap(() => 0, 1, 1);
  let x = lines.length
    ? solveMix(
        A,
        B,
        target
          ? [
              lines.map(() => 0).concat(1),
              lines.map((z) => -z.c.price).concat(0),
            ]
          : b.mode === "volume"
            ? [
                lines.map((z) => z.k),
                lines.map((z) => z.margin),
                lines.map((z) => -z.c.price),
              ]
            : [lines.map((z) => z.margin), lines.map((z) => -z.c.price)],
      )
    : [];
  if (
    x.length &&
    (!x.every(Number.isFinite) ||
      A.some((v, i) => v.reduce((a, n, j) => a + n * x[j], 0) > B[i] + 1e-4))
  )
    throw Error("Constraint check failed.");
  lines.forEach((z, j) => {
    let r = all[z.i],
      v = x[j];
    z.qty = v;
    z.spend = v * z.c.price;
    z.out = v * z.k;
    z.net = v * z.margin;
    r.resp += v * (1 - z.c.overlap / 100);
    r.deferred += v * (z.eventual - z.k);
    r.spend += z.spend;
    r.out += z.out;
    r.net += z.net;
    r.lift += v * z.lift;
    r.hours += v * z.effort;
  });
  let total = (k) => all.reduce((s, r) => s + r[k], 0),
    spend = total("spend"),
    net = total("net") - b.reserve,
    hours = total("hours");
  return {
    issues,
    all,
    spend,
    net,
    hours,
    balance: ceiling - spend,
    attain: target ? x.at(-1) || 0 : null,
  };
}

function stressCases(b) {
  const items = [
    [
      "Media costs +10%",
      (c) => {
        c.price *= 1.1;
        c.tests?.forEach((t) => (t.cost *= 1.1));
      },
    ],
    ["Acceptance −10%", (c) => (c.s *= 0.9)],
    [
      "Duplication +10 pp",
      (c) => {
        c.overlap = Math.min(100, c.overlap + 10);
        if (c.pairs) c.pairs = c.pairs.map((x) => Math.min(100, x + 10));
      },
    ],
    ["Incremental share −15 pp", (c) => (c.inc = Math.max(0, c.inc - 15))],
    [
      "Cost +10%, acceptance −10%",
      (c) => {
        c.price *= 1.1;
        c.tests?.forEach((t) => (t.cost *= 1.1));
        c.s *= 0.9;
      },
    ],
  ];
  return items.map(([label, fn]) => {
    const test = structuredClone(b);
    test.list.forEach((p) => p.channels.forEach(fn));
    return [label, test];
  });
}

if (typeof module !== "undefined" && module.exports)
  module.exports = {
    pfSolve,
    newPeriod,
    productTemplate,
    stressCases,
    v4Check,
  };

// V5. Each gate's denominator is the number still eligible after the previous gate.
function qualify(c, n = 100) {
  let passed = n,
    nurture = 0,
    excluded = 0;
  const steps = (c.gates || []).map((g) => {
    const entered = passed;
    passed = (entered * g.pass) / 100;
    const wait = ((entered - passed) * g.later) / 100,
      lost = entered - passed - wait;
    nurture += wait;
    excluded += lost;
    return { entered, passed, wait, lost };
  });
  return { passed, nurture, excluded, steps };
}
function pretest(t) {
  const { sample, stop, hold, act, brand, usp, trust, fit } = t;
  if (
    ![sample, stop, hold, act, brand, usp, trust, fit].every(
      (v) => Number.isInteger(v) && v >= 0 && v <= sample && v <= 1e9,
    ) ||
    !sample ||
    hold > stop ||
    act > hold ||
    fit > act
  )
    return null;
  const z = 1.96,
    q = fit / sample,
    a = (z * z) / sample,
    d = 1 + a,
    mid = (q + a / 2) / d,
    h = (z * Math.sqrt((q * (1 - q) + a / 4) / sample)) / d;
  return {
    stop: stop / sample,
    hold: stop ? hold / stop : null,
    act: hold ? act / hold : null,
    brand: brand / sample,
    usp: usp / sample,
    trust: trust / sample,
    fit: q,
    low: Math.max(0, mid - h),
    high: Math.min(1, mid + h),
  };
}
function labIssue(p, j) {
  const c = p.channels[j],
    percent = (x) => Number.isFinite(x) && x >= 0 && x <= 100;
  if (
    c.screening &&
    (!Array.isArray(c.gates) ||
      c.gates.length !== 5 ||
      c.gates.some(
        (g) => !g?.label?.trim() || !percent(g.pass) || !percent(g.later),
      ))
  )
    return "Enter all five checks and their pass and nurture rates.";
  if (
    p.matrix &&
    (!Number.isInteger(c.reach) ||
      c.reach <= 0 ||
      c.reach > p.pool ||
      !Number.isInteger(p.pool) ||
      p.pool < 1 ||
      p.pool > 1e10 ||
      !Number.isFinite(c.freq) ||
      c.freq < 1 ||
      c.freq > 1e5 ||
      !percent(c.repeat) ||
      !Array.isArray(c.pairs) ||
      p.channels.slice(0, j).some((x, k) => x.enabled && !percent(c.pairs[k])))
  )
    return "Check audience size, reach, frequency and pairwise overlap.";
  if (
    c.tests &&
    (!Array.isArray(c.tests) ||
      c.tests.length !== 2 ||
      c.tests.some((t) => !t || typeof t !== "object"))
  )
    return "Check the two creative variants.";
  if (c.useTest) {
    const t =
      ["A", "B"].includes(c.useTest) && c.tests?.[c.useTest === "A" ? 0 : 1];
    if (
      !t ||
      !pretest(t) ||
      !t.id?.trim() ||
      !t.proof?.trim() ||
      !Number.isInteger(t.responses) ||
      t.responses < 1 ||
      !Number.isFinite(t.cost) ||
      t.cost <= 0 ||
      t.cost / t.responses < 0.01
    )
      return "Check the field pilot ID, evidence, spend, responses and pre-test counts.";
  }
  return "";
}
// Inputs are percentage intersections of the smaller of each pair of funded reaches.
// The conditional-independence approximation avoids subtracting a triple intersection twice.
function audience(p, qty) {
  let unique = 0,
    gross = 0,
    impressions = 0;
  const rows = [];
  p.channels.forEach((c, j) => {
    const reach =
      c.enabled && c.volume > 0 ? c.reach * Math.min(1, qty[j] / c.volume) : 0;
    let free = 1;
    if (reach)
      rows.forEach((a, k) => {
        if (a.reach)
          free *= 1 - ((c.pairs[k] / 100) * Math.min(a.reach, reach)) / reach;
      });
    const fresh = Math.min(
      Math.max(0, p.pool - unique),
      Math.max(reach - unique, reach * free),
    );
    const repeated = Math.max(0, reach - fresh);
    unique += fresh;
    gross += reach;
    impressions += reach * c.freq;
    rows.push({
      reach,
      fresh,
      repeated,
      loss: reach ? (repeated / reach) * c.repeat : 0,
    });
  });
  return { unique, gross, impressions, rows };
}
function pfSolve(b) {
  const needs = b.list.some((p) => p.enabled && p.matrix);
  if (!needs) return solvePlan(b);
  let loss = b.list.map((p) => p.channels.map(() => 0)),
    w;
  for (let round = 0; round < 14; round++) {
    w = solvePlan(b, loss);
    if (w.issues.length) return w;
    let diff = 0;
    for (const [i, r] of w.all.entries()) {
      const p = r.p;
      if (!p.enabled || !p.matrix) continue;
      const qty = p.channels.map((c, j) =>
        r.channels.reduce((s, z) => s + (z.j === j ? z.qty : 0), 0),
      );
      r.audience = audience(p, qty);
      // Quote unfunded channels at their full potential reach against the funded mix.
      p.channels.forEach((c, j) => {
        if (!c.enabled) return;
        const next =
          qty[j] > 1e-7
            ? r.audience.rows[j].loss
            : audience(
                p,
                qty.map((v, k) => (k === j ? c.volume : v)),
              ).rows[j].loss;
        diff = Math.max(diff, Math.abs(next - loss[i][j]));
        loss[i][j] = next;
      });
    }
    if (diff < 0.01) return w;
  }
  return {
    ...w,
    issues: [
      "The proposed mix keeps switching channels as reach changes. Review the intersection rates or use measured duplicate responses.",
    ],
  };
}
if (typeof module !== "undefined")
  Object.assign(module.exports, { audience, pretest, qualify });
