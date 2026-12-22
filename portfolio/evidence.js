"use strict";
const Evidence = (() => {
  const current = () => multiState().list[pIndex];
  const action = (l, c) => btn(l, "Evidence." + c, "", "primary");
  function customer(x) {
    const year = 12 * (x.before - x.residual - x.fee) - x.once;
    return {
      year,
      monthly: year / 12,
      share: x.before ? year / (12 * x.before) : null,
      appeal: x.like / x.sample,
      neutral: (x.sample - x.like - x.reject) / x.sample,
      reject: x.reject / x.sample,
      net: (x.like - x.reject) / x.sample,
    };
  }
  function journey(x) {
    return {
      cost: x.raw ? x.spend / x.raw : null,
      overlap: x.raw ? 100 * (1 - x.unique / x.raw) : null,
      q: x.unique ? (100 * x.pass) / x.unique : null,
      s: x.pass ? (100 * x.won) / x.pass : null,
      f: x.won ? (100 * x.done) / x.won : null,
      cac: x.done ? x.spend / x.done : null,
    };
  }
  function start(j) {
    const p = current();
    if (j === undefined) p.offer = {};
    else p.channels[j].cohort = {};
    save();
  }
  function remove(j) {
    if (!confirm("Remove these inputs from the draft?")) return;
    const p = current();
    if (j === undefined) delete p.offer;
    else delete p.channels[j].cohort;
    save();
  }
  function offer(p, r, ready) {
    const x = p.offer;
    const displacement = card(
      "Displaced contribution",
      "The group planner adjusts revenue for sales taken from existing offers. For this allocation, price any remaining lost margin once. Leave this off if incremental share already accounts for it.",
      (p.originLosses?.length
        ? table(
            ["Other initiative", "Estimated displacement"],
            p.originLosses.map((a) => [E(a.name), pct(a.share / 100)]),
          )
        : "") +
        fields(p, [
          ["displace", "Deduct displaced margin in the allocation", "checkbox"],
          ...(p.displace
            ? [
                N(
                  "lostMargin",
                  "Expected lost contribution per incremental outcome (R)",
                ),
                ["lossBasis", "Evidence for displaced margin"],
              ]
            : []),
        ]),
    );
    if (!x)
      return (
        card(
          "Is the offer attractive?",
          "Compare first-year customer economics with the company’s contribution and test the promise with the target audience.",
          action("Evaluate offer", "start()"),
        ) + displacement
      );
    const gaps = inputReport(multiState()).gaps.some((g) => g.obj === x);
    const z = gaps ? null : customer(x);
    const net = ready && r.lift ? r.net / r.lift : null;
    return (
      card(
        "Customer and company economics",
        "Use monthly equivalents over the first year. For a once-off purchase enter its price as an upfront cost. Include remaining utility charges and other continuing costs.",
        fields(x, [
          N("before", "Current monthly alternative (R)"),
          N("residual", "Remaining monthly costs (R)"),
          N("fee", "Monthly offer fee (R)"),
          N("once", "Upfront cost (R)"),
        ]) +
          (z
            ? grid(
                stat("Customer benefit", R(z.year), "First 12 months") +
                  stat(
                    "Monthly equivalent",
                    R(z.monthly),
                    pct(z.share) + " of current cost",
                  ) +
                  stat(
                    "Company margin",
                    R(net),
                    "Per incremental outcome after media, before shared costs",
                  ) +
                  stat(
                    "Allocated outcomes",
                    ready ? md(r.out) : "—",
                    E(p.unit),
                  ),
              ) +
              note(
                z.year <= 0
                  ? "No first-year saving. Rework price or demonstrate a non-financial benefit before making a claim."
                  : net == null
                    ? "Test company economics with a funded channel before scaling."
                    : "Verify the customer comparison against actual terms and bills before using a saving claim.",
                z.year <= 0 || net == null ? "warn" : "",
              )
            : note("Complete the offer inputs to compare both sides.", "warn")),
      ) +
      card(
        "Power USP · customer response",
        "Ask the same question about this promise and alternative. Each respondent belongs to exactly one group. Indifference is the remaining share.",
        fields(p, [
          A("promise", "Customer promise"),
          ["risk", "Reason to reject"],
          ["neutral", "Reason for indifference"],
        ]) +
          fields(x, [
            ["alternative", "Alternative considered"],
            ["source", "Audience, research source and dates"],
            N("sample", "Respondents"),
            N("like", "Attracted"),
            N("reject", "Repelled"),
          ]) +
          (z
            ? grid(
                stat("Attraction", pct(z.appeal), "Prefer this offer") +
                  stat("Repulsion", pct(z.reject), "Reject this offer") +
                  stat("Indifference", pct(z.neutral), "No preference") +
                  stat("Net preference", pct(z.net), "Attracted less repelled"),
              ) +
              note(
                z.net <= 0
                  ? "Resolve the leading objection and retest the offer."
                  : z.neutral >= z.appeal
                    ? "Make the difference from the alternative clearer."
                    : "Take the promise to a channel test. Preference alone cannot predict purchases.",
              )
            : "") +
          btn("Remove evaluation", "Evidence.remove()"),
      ) +
      displacement
    );
  }
  function learn(p, r, ready) {
    let seen = 0,
      totalSpend = 0,
      done = 0;
    const rows = p.channels
      .map((c, j) => {
        if (!c.enabled) return "";
        const x = c.cohort;
        const title = E(c.channel) + " → " + E(c.route);
        if (!x)
          return card(
            title,
            "Match one exclusive group of responses to one conversion destination and a mature outcome window.",
            action("Add matched journey", "start(" + j + ")"),
          );
        const missing = inputReport(multiState()).gaps.some((g) => g.obj === x);
        const m = missing ? null : journey(x);
        if (m) {
          seen++;
          totalSpend += x.spend;
          done += x.done;
        }
        const lines = r.channels.filter((v) => v.j === j);
        const model = lines.reduce(
          (n, z) => n + z.out + z.qty * (z.eventual - z.k),
          0,
        );
        const compare =
          m && ready
            ? grid(
                stat(
                  "Unique to qualified",
                  pct(valid(m.q) ? m.q / 100 : null),
                  num(x.pass) + " qualified",
                ) +
                  stat(
                    "Completed",
                    num(x.done),
                    "Mature cohort · " +
                      md(model) +
                      " in plan at planned spend",
                  ) +
                  stat(
                    "Observed CAC",
                    R(m.cac),
                    "All completions, before incrementality",
                  ) +
                  stat(
                    "Spend gap",
                    R(x.spend - lines.reduce((n, z) => n + z.spend, 0)),
                    "Actual less planned",
                  ),
              ) +
              note(
                !x.done || m.cac > p.limit
                  ? "Hold additional spend. Even gross acquisition cost fails the limit or no outcomes were observed."
                  : !x.pass || !x.won
                    ? "Review losses by stage."
                    : "Check incrementality and the outcome definition before using the observed rates. No automated budget changes.",
              ) +
              table(
                ["Stage", "Planned", "Observed"],
                [
                  ["Duplicate replies", lines[0]?.c.overlap, m.overlap],
                  ["Qualification", lines[0]?.c.q, m.q],
                  ["Acceptance", c.s, m.s],
                  ["Fulfilment", c.f, m.f],
                ].map(([l, a, b]) => [
                  l,
                  pct(valid(a) ? a / 100 : null),
                  pct(valid(b) ? b / 100 : null),
                ]),
              )
            : "";
        return card(
          title,
          "Use counts from a single cohort after its outcome window has closed. The assist path adds context only. Link placements using the exact flight ID and version.",
          fields(x, [
            ["ref", "Unique cohort reference"],
            ["flight", "Flight ID and creative version"],
            ["assist", "Assisting media in order"],
            ["source", "Evidence and reconciliation method"],
            ["owner", "Decision owner"],
            date("from", "Cohort start"),
            date("to", "Outcome window end"),
            N("spend", "Observed spend (R)"),
            N("raw", "Raw responses"),
            N("unique", "Distinct respondents"),
            N("pass", "Qualified leads"),
            N("won", "Accepted"),
            N("done", "Completed"),
            A("decision", "Decision and next test"),
          ]) +
            compare +
            '<div class="row gap">' +
            (m && x.won > 0
              ? action("Use observed funnel rates", "apply(" + j + ")")
              : "") +
            btn("Remove journey", "Evidence.remove(" + j + ")") +
            "</div>" +
            '<p class="small">Updates acceptance and fulfilment. Manual qualification and duplicate rates update only where their respective models are off. Costs, incremental share and delivery timing stay unchanged.</p>',
        );
      })
      .join("");
    return (
      card(
        "Journey reconciliation",
        "Credit one primary source per customer. Deduplicate across campaigns before entering counts. Do not add platform totals from different cohorts or dates.",
        note(
          "Matched routes " +
            seen +
            " of " +
            p.channels.filter((c) => c.enabled).length +
            (seen
              ? " · " +
                R(totalSpend) +
                " observed · " +
                num(done) +
                " completed"
              : "") +
            ". Keep customer names, phone numbers and account IDs out of the planner.",
        ) +
          '<div class="row gap">' +
          goLink("Review placements", "creatives") +
          goLink("Review source reports", "connectors") +
          "</div>",
      ) + rows
    );
  }
  function apply(j) {
    const c = current().channels[j],
      x = c.cohort;
    if (!x?.won || inputReport(multiState()).gaps.some((g) => g.obj === x))
      return toast("Complete the matched journey first.");
    const m = journey(x);
    if (
      !confirm(
        "Use these observed rates in this draft and recalculate? Saved versions remain unchanged.",
      )
    )
      return;
    c.s = m.s;
    c.f = m.f;
    if (!c.screening) c.q = m.q;
    if (!current().matrix) c.overlap = m.overlap;
    c.learnedFrom = x.ref;
    save("Rates updated from " + x.ref);
  }
  return { offer, learn, apply, start, remove, customer, journey };
})();
if (typeof module !== "undefined") module.exports = Evidence;
