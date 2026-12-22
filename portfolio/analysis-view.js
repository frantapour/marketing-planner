"use strict";
const AnalysisView = (() => {
  let key = "",
    choice = 0,
    amount = null,
    sample = false,
    cache = null,
    version = null,
    report = null;
  const button = (text, action, style = "") =>
    btn(text, "AnalysisView." + action, "", style);
  const total = (xs) => xs.reduce((a, b) => a + b, 0);
  const fmtChange = (x) => (x > 0 ? "+" : "") + md(x);
  function chart(history) {
    const yMax = Math.max(1, ...history.flatMap((r) => r.slice(1, 3)));
    const x = (i) => 25 + 70 * i,
      y = (n) => 136 - (n / yMax) * 120;
    const points = (k) => history.map((r, i) => x(i) + "," + y(r[k])).join(" ");
    return `<div class="modelLegend"><span>● Actual</span><span>◆ Modelled</span></div><svg class="modelChart" viewBox="0 0 820 166" role="img" aria-label="Actual and modelled outcomes for the final twelve weeks. Data follows in the weekly breakdown.">
  ${[16, 46, 76, 106, 136].map((a) => `<path d="M12 ${a} H808" stroke="#d9e7e9"/>`).join("")}
  <polyline points="${points(2)}" stroke="#b81354" fill="none" stroke-dasharray="6 4" stroke-width="2.5"/>
  <polyline points="${points(1)}" stroke="#116f70" fill="none" stroke-width="2.8"/>
  ${history.map((r, i) => `<circle cx="${x(i)}" cy="${y(r[1])}" r="4.8" fill="#116f70"/><rect x="${x(i) - 3.2}" y="${y(r[2]) - 3.2}" width="6.4" height="6.4" transform="rotate(45 ${x(i)} ${y(r[2])})" fill="#b81354"/><text x="${x(i)}" y="156" text-anchor="middle" font-size="12" fill="#335962">${r[0].slice(5)}</text>`).join("")}</svg>`;
  }
  function method() {
    return `<details class="card" data-section="analysis-method"><summary>How to interpret the model</summary>
  <p class="gap">One product, territory and outcome definition at a time. The pilot requires 104 consecutive completed weeks, confirmed coverage and two to eight paid channels with distinct spending patterns. These are screening rules. More data may be needed.</p>
  <p class="gap">The model controls for price, demand, promotion, capacity, population, a linear trend and an annual seasonal cycle. It uses spend as a proxy for exposure. The media terms allow a share of activity to carry over each week and response to flatten at higher spend. Media slopes are constrained to be non-negative, so the model cannot diagnose harmful advertising.</p>
  <p class="gap">We compare nine combinations of carryover and saturation on the 12 weeks before the final test, then assess forecast error on the last 12 weeks using recorded spend and controls. Weighted absolute percentage error is the sum of absolute misses divided by total observed outcomes. Lower is better. The pilot requires an error no higher than 25% and more than a 5% relative improvement against both reference forecasts.</p>
  <p class="gap">For a comparison, the model refits to all complete weeks. It holds the last recorded business controls constant while advancing trend and seasonality. Capacity and eligible population cap each week. The four-week view excludes later effects. No changes flow into the operational plan or the shared register.</p>
  <p class="gap">Use the result to design a test. Shared demand, targeting and channel overlap may explain apparent gains. Confirm incremental outcomes and economics with a controlled comparison before releasing budget.</p></details>`;
  }
  function scenario(x) {
    if (!x.moves.length)
      return note(
        "There is no supported transfer within the recorded spending ranges.",
        "warn",
      );
    const { moves, channels, compare } = x;
    const move = moves[choice],
      value = amount ?? move.amount;
    const result = compare(choice, value),
      from = channels[move.i].name,
      to = channels[move.j].name;
    const gap = x.validation.blockError;
    const pairs = moves.map((v, i) => [
      i,
      channels[v.i].name + " → " + channels[v.j].name,
    ]);
    const warning =
      Math.abs(result.delta) <= gap
        ? "The modelled change is smaller than the average four-week forecast error. Treat the direction as uncertain."
        : "The result is a test hypothesis. Validate it with comparable territories before changing the plan.";
    return (
      `<section class="pfHero"><div class="pfo">${sample ? "ILLUSTRATION ONLY · " : ""}FOUR-WEEK COMPARISON</div>
  <h2>What if we moved ${R(value)} from ${E(from)} to ${E(to)}?</h2>
  <p>Keep total media spend at ${R(result.total)} over four weeks, based on the last four weeks of delivery. The initial comparison screens transfers of up to 10% of each source budget.</p>
  <form class="shiftInputs" onsubmit="event.preventDefault();AnalysisView.run(this)">
  <label>From → to<select aria-label="From → to" name="pair" onchange="AnalysisView.pair(+this.value)">${options(pairs, choice)}</select></label>
  <label>Transfer over four weeks (R)<input aria-label="Transfer over four weeks (R)" type="number" name="shift" step="1" min="0" max="${move.upper}" required value="${value}"></label><button class="pink">Compare spend</button></form>
  <p class="shiftHint">Maximum ${R(move.upper)} within the two channels’ past weekly ranges. Other channels stay fixed.</p></section>` +
      grid(
        stat("Current mix", md(total(result.reference)), E(x.unit)) +
          stat("Proposed mix", md(total(result.test)), E(x.unit)) +
          stat(
            "Modelled difference",
            fmtChange(result.delta),
            "Four weeks · same spend",
          ) +
          stat(
            "Four-week forecast error",
            md(gap),
            "Mean absolute miss over three periods",
          ),
      ) +
      note(warning, "warn") +
      card(
        "Four-week media allocation",
        "Only this comparison changes. The error benchmark averages three four-week periods and is not a confidence interval.",
        table(
          ["Channel", "Current", "Proposed", "Change"],
          channels
            .map((c, i) => [
              E(c.name),
              R(c.weekly * 4),
              R(result.changed[i] * 4),
              R((result.changed[i] - c.weekly) * 4),
            ])
            .concat([["Total", R(result.total), R(result.total), "R0"]]),
        ),
        button("Export comparison", "exportRun()"),
      )
    );
  }

  let mixBudget = null,
    guard = 25,
    trial = null,
    lastMix;
  function mixModel(x) {
    const base = total(x.channels.map((c) => c.weekly * 4));
    const budget = mixBudget ?? base;
    const out = (lastMix = x.optimise(budget, guard, trial));
    const form = `<form class="row" onsubmit="event.preventDefault();AnalysisView.fitMix(this)">
    <label>Four-week budget (R)<input type="number" name="budget" min="0" step="any" required value="${budget}"></label>
    <label>Max change per channel (%)<input type="number" name="guard" min="0" max="100" step="any" required value="${guard}"></label>
    <button class="primary">Optimise all channels</button></form>`;
    const experiment =
      `<details data-section="mmm-test"><summary>Calibrate one channel with a controlled lift test</summary>
    <p class="small">Use a matched four-week experiment for this product, market and outcome. Normalise control and treatment to the same audience size and use the same spend basis. Only the selected channel’s response slope changes around the current mix. This sensitivity test does not revalidate the historical fit.</p>
    <form class="fields" onsubmit="event.preventDefault();AnalysisView.trial(this)">
    <label>Test channel<select name="idx">${options(
      x.channels.map((c, i) => [
        i,
        c.name + " · " + R(4 * c.min) + " to " + R(4 * c.max),
      ]),
      trial?.index ?? 0,
    )}</select></label>
    <label>Control spend (R)<input name="control" type="number" required min="0" step="any" value="${trial?.control ?? ""}"></label>
    <label>Treatment spend (R)<input name="treatment" type="number" required min="0" step="any" value="${trial?.treatment ?? ""}"></label>
    <label>Measured additional outcomes<input name="lift" type="number" required step="any" value="${trial?.lift ?? ""}"></label>
    <label>Study reference and dates<input name="source" required maxlength="160" value="${E(trial?.source)}"></label>
    <div class="row"><button class="primary">Apply test</button>${button("Clear calibration", "clearTrial()")}</div></form></details>` +
      (out.calibration
        ? note(
            "Calibrated " +
              E(x.channels[trial.index].name) +
              " · " +
              out.calibration.factor.toFixed(2) +
              "× response. Same proposed spend without calibration forecasts " +
              md(out.unadjusted) +
              " outcomes. Historical errors apply to the original model only.",
          )
        : trial
          ? ""
          : note("Historical fit only. No controlled test applied."));
    const message = out.error
      ? note(
          out.reason ||
            "Choose a total from " +
              R(Math.ceil(out.min)) +
              " to " +
              R(Math.floor(out.max)) +
              " given these limits, or widen the change limit.",
          "warn",
        )
      : grid(
          stat(
            "Current four weeks",
            R(base),
            md(out.referenceTotal) + " outcomes",
          ) +
            stat("Test budget", R(budget), md(out.total) + " outcomes") +
            stat("Forecast change", fmtChange(out.delta), E(x.unit)) +
            stat(
              "Typical forecast miss",
              md(x.validation.blockError),
              "Mean over three 4-week blocks",
            ),
        ) +
        note(
          Math.abs(out.delta) <= x.validation.blockError
            ? "The difference is smaller than or equal to the typical forecast miss. Keep the current mix until a controlled test supports a change."
            : "Verify the difference through a controlled test. A forecast does not demonstrate incremental sales.",
          "warn",
        ) +
        table(
          [
            "Channel",
            "Current",
            "Test allocation",
            "Change",
            "Allowed range",
            "Outcomes / last R1k¹",
          ],
          out.detail.map((r, i) => [
            E(x.channels[i].name),
            R(r.from),
            R(r.to),
            R(r.to - r.from),
            R(r.lower) + " – " + R(r.upper),
            valid(r.marginal) ? r.marginal.toFixed(3) : "—",
          ]),
        ) +
        '<p class="small">¹ Estimated local response from removing up to 5% of one channel’s weekly spend, scaled to R1,000. A dash means the channel is at its observed minimum.</p>' +
        '<details data-section="response-details"><summary>Channel response curves</summary><p>Each cell shows spend and predicted total outcomes with all other channels at the proposed level. Columns step from the allowed minimum to maximum. Total spend varies across these sensitivity tests.</p>' +
        table(
          ["Channel", "Minimum", "25%", "50%", "75%", "Maximum"],
          out.detail.map((r, i) => [
            E(x.channels[i].name),
            ...r.curve.map(([cost, y]) => R(cost) + " · " + md(y)),
          ]),
        ) +
        "</details>" +
        button("Export mix test", "mixCsv()");
    return card(
      "Marketing mix modelling · four-week allocation",
      "Compare all channels for one market. The search moves spend between channels within the observed ranges and your change limit. It aims to maximise predicted completions with a fixed spend. Check profit and sales capacity in Product portfolio before committing.",
      form + experiment + message,
    );
  }
  function analysis(db) {
    const list = sample ? [ResponseModel.example()] : ResponseModel.markets(db);
    const market = list.find((m) => m.key === key) || list[0];
    const header = `<div class="between"><div class="row">${tag(sample ? "Synthetic example · 120 weeks" : "Shared records · revision " + db.version, sample ? "warn" : "ok")}${
      !sample && market
        ? sel(
            "Product and territory",
            list.map((m) => [m.key, m.product + " · " + m.geo]),
            market.key,
            "AnalysisView.market(this.value)",
          )
        : ""
    }</div><div class="row">${button(sample ? "Use shared records" : "Try 120-week example", "toggle()")}${goLink("Manage mix data", "mix")}</div></div>`;
    if (!market)
      return (
        header +
        card(
          "Can the weekly data support a change in spend?",
          "Required inputs missing · Enter closed weeks for one product and territory, two or more channels and the business controls. The model requires at least 104 complete weeks.",
          note(
            "Add weekly placements and verified outcomes in Mix data. Use the 120-week example to explore a budget transfer without saving records.",
          ) +
            '<div class="row gap">' +
            button("Explore example", "toggle()", "primary") +
            goLink("Review source connections", "connectors") +
            "</div>",
        ) +
        method()
      );
    if (!cache || version !== db.version || key !== market.key) {
      mixBudget = null;
      trial = null;
      guard = 25;
      key = market.key;
      version = db.version;
      choice = 0;
      amount = null;
      cache = ResponseModel.analyse(market, sample ? "2026-12-22" : today());
    }
    const x = cache,
      v = x.validation;
    const scope = `<div class="between"><div><h2>${E(market.product)} · ${E(market.geo)}</h2><p class="small">${x.rows.length} closed weeks ${x.rows.length ? "· " + x.rows[0].week + " to " + Measure.offset(x.rows.at(-1).week, 6) : ""} · ${x.names.length} paid channels · ${E(x.unit)}</p></div>${tag(!v ? "More evidence needed" : v.passed ? "Ready for scenario testing" : "Hold spending changes", v?.passed ? "ok" : "warn")}</div>`;
    const intro =
      header + scope + x.warnings.map((w) => note(E(w), "warn")).join("");
    if (!v)
      return (
        intro +
        card(
          "Resolve " + x.issues.length + " data checks",
          "The planner holds back the comparison while the evidence is incomplete.",
          "<ul>" +
            x.issues
              .slice(0, 12)
              .map((s) => "<li>" + E(s) + "</li>")
              .join("") +
            "</ul>" +
            (x.issues.length > 12
              ? '<p class="small">Showing 12 of ' +
                x.issues.length +
                " issues.</p>"
              : ""),
          button("Export issues", "issues()"),
        ) +
        method()
      );
    report = { market, x };
    const test = card(
      "How well did the model predict unseen weeks?",
      "The final 12 weeks were withheld from fitting and selection. All comparisons use the same outcome definition.",
      `<div class="metricLine"><span>Media model <b>${pct(v.score)}</b></span><span>Business controls only <b>${pct(v.baseScore)}</b></span><span>Prior four-week average <b>${pct(v.flatScore)}</b></span></div>
    <p class="small gap">Weighted absolute percentage error · lower is better. The media model uses ${pct(v.decay)} weekly carryover and a half-saturation point of ${v.scale}× each channel’s average active-week spend.</p>` +
        chart(v.history) +
        `<details data-section="model-history"><summary>Weekly breakdown</summary>${table(
          ["Week", "Actual", "Modelled", "Controls only", "Prior average"],
          v.history.map((r) => [r[0], ...r.slice(1).map(md)]),
        )}</details>`,
      button("Export forecast check", "history()"),
    );
    return (
      intro +
      (v.passed
        ? mixModel(x) + scenario(x)
        : note(
            "The media model did not clear both accuracy thresholds. Keep the current plan under review and collect more independent variation in spend.",
            "warn",
          )) +
      test +
      method()
    );
  }
  const prefix = () => (sample ? "Wetility-example-" : "Wetility-");
  function meta() {
    return [
      ["Source", sample ? "Synthetic example" : "Shared revision " + version],
      ["Product", report.market.product],
      ["Territory", report.market.geo],
      ["Outcome", cache.unit],
      ["Window", cache.rows[0].week, cache.rows.at(-1).week],
      [
        "Purpose",
        "Scenario analysis only. Validate with a controlled experiment.",
      ],
    ];
  }
  return {
    analysis,
    trial(form) {
      const a = new FormData(form);
      trial = {
        index: +a.get("idx"),
        control: +a.get("control"),
        treatment: +a.get("treatment"),
        lift: +a.get("lift"),
        source: a.get("source").trim(),
      };
      render();
    },
    clearTrial() {
      trial = null;
      render();
    },
    fitMix(form) {
      const fields = new FormData(form);
      mixBudget = Number(fields.get("budget"));
      guard = Number(fields.get("guard"));
      render();
    },
    mixCsv() {
      if (!lastMix || lastMix.error) return;
      csv(prefix() + "mix-test", [
        ...meta(),
        ["Max movement %", guard],
        ...(trial
          ? [
              ["Experiment", trial.source],
              ["Channel", cache.channels[trial.index].name],
              ["Control", trial.control, "Treatment", trial.treatment],
              [
                "Measured lift",
                trial.lift,
                "Model lift",
                lastMix.calibration.predicted,
              ],
              ["Response multiplier", lastMix.calibration.factor],
              ["Unadjusted at proposed spend", lastMix.unadjusted],
            ]
          : [["No controlled test supplied"]]),
        ["Current forecast", lastMix.referenceTotal],
        ["Proposed forecast", lastMix.total],
        ["Typical 4-week miss", cache.validation.blockError],
        ["Channel", "Current", "Proposed", "Min", "Max", "Marginal per R1000"],
        ...lastMix.detail.map((r, i) => [
          cache.channels[i].name,
          r.from,
          r.to,
          r.lower,
          r.upper,
          r.marginal,
        ]),
      ]);
    },
    toggle() {
      sample = !sample;
      key = "";
      render();
    },
    market(k) {
      key = k;
      cache = null;
      render();
    },
    pair(i) {
      choice = i;
      amount = null;
      render();
    },
    run(el) {
      amount = Number(new FormData(el).get("shift"));
      render();
    },
    issues() {
      csv(prefix() + "model-checks", [
        ["Issue"],
        ...cache.issues.map((x) => [x]),
      ]);
    },
    history() {
      csv(prefix() + "forecast-check", [
        ...meta(),
        ["Week", "Actual", "Media model", "Controls only", "Prior average"],
        ...cache.validation.history,
      ]);
    },
    exportRun() {
      const x = cache,
        r = x.compare(choice, amount ?? x.moves[choice].amount);
      csv(prefix() + "transfer", [
        ...meta(),
        ["Validation WAPE", x.validation.score],
        ["Channel", "Current spend", "Proposed spend"],
        ...x.channels.map((c, i) => [c.name, c.weekly * 4, r.changed[i] * 4]),
        ["Week", "Reference outcomes", "Scenario outcomes"],
        ...r.reference.map((v, i) => [
          Measure.offset(x.rows.at(-1).week, (i + 1) * 7),
          v,
          r.test[i],
        ]),
        ["Four-week difference", r.delta],
      ]);
    },
  };
})();
