"use strict";
// The UI and the share endpoint use the same rules. Keep references for field navigation.
function inputReport(b, actual = false) {
  const checks = [];
  let i = -1,
    tab = 0,
    scope = "Monthly plan",
    shareOnly = false;
  const text = (x) => typeof x === "string" && !!x.trim();
  const add = (obj, key, label, ok, reason = "") => {
    const value = obj?.[key],
      empty = value == null || (typeof value === "string" && !value.trim());
    checks.push({
      obj,
      key,
      scope,
      i,
      tab,
      label,
      shareOnly,
      ok: !!ok,
      reason: ok ? "" : empty ? "Required" : reason || "Check value",
    });
  };
  const word = (o, k, l) => add(o, k, l, text(o[k]));
  const num = (o, k, l, max = 1e10, min = 0, whole = false, why = "") =>
    add(
      o,
      k,
      l,
      Number.isFinite(o[k]) &&
        o[k] >= min &&
        o[k] <= max &&
        (!whole || Number.isInteger(o[k])),
      why ||
        (whole ? "Whole number" : "Number") +
          " from " +
          min +
          (max < 1e10 ? " to " + max : " or more"),
    );
  const rate = (o, k, l) => num(o, k, l, 100);
  if (actual) {
    if (!b.baseline) add(b, "baseline", "Save a comparison baseline", false);
    else
      b.list.forEach((p, n) => {
        if (!p.enabled && !b.baseline.rows[n]?.spend) return;
        i = n;
        tab = 8;
        scope = p.name;
        num(p.actual, "spend", "Media spent");
        num(p.actual, "out", "Completed outcomes", 1e10, 0, true);
        if (p.actual.kept != null)
          num(
            p.actual,
            "kept",
            "Still active at day 90",
            p.actual.out ?? 0,
            0,
            true,
            "Cannot exceed completed outcomes",
          );
      });
  } else {
    num(b, "budget", "Monthly budget");
    num(
      b,
      "reserve",
      "Committed non-media",
      Number.isFinite(b.budget) ? b.budget : 1e10,
      0,
      false,
      "Cannot exceed the budget",
    );
    num(b, "hours", "Available sales hours");
    if (!b.list.some((p) => p.enabled))
      add(b, "list", "Include at least one product", false);
    const needsTarget =
      b.mode === "target" && !b.list.some((p) => p.enabled && p.goal > 0);
    const first = b.list.find((p) => p.enabled),
      names = new Set(),
      refs = new Set();
    b.list.forEach((p, n) => {
      if (!p.enabled) return;
      i = n;
      tab = 0;
      scope = p.name || "Product " + (n + 1);
      const key = String(p.name ?? "")
        .trim()
        .toLowerCase();
      add(
        p,
        "name",
        "Product name",
        text(p.name) && !names.has(key),
        "Use a unique name",
      );
      names.add(key);
      for (const [k, l] of Object.entries({
        unit: "Outcome label",
        accept: "Acceptance stage",
        finish: "Completion stage",
        capacityLabel: "Capacity measure",
        definition: "Completion rule",
      }))
        word(p, k, l);
      num(
        p,
        "goal",
        "Monthly target",
        1e10,
        needsTarget && p === first ? 1 : 0,
        true,
        needsTarget
          ? "Set a positive target for at least one included product"
          : "",
      );
      num(p, "market", "Eligible customers", 1e10, 0, true);
      num(p, "capacity", p.capacityLabel || "Capacity", 1e10, 0, true);
      num(
        p,
        "booked",
        "Slots committed",
        Number.isFinite(p.capacity) ? p.capacity : 1e10,
        0,
        true,
        "Enter whole slots within capacity",
      );
      rate(p, "maturity", "In-month completion rate");
      for (const [k, l] of Object.entries({
        minutes: "Sales minutes",
        value: "12-month value",
        cost: "12-month variable cost",
        limit: "Acquisition cost limit",
      }))
        num(p, k, l);
      tab = 6;
      shareOnly = true;
      if (p.displace) {
        shareOnly = false;
        num(p, "lostMargin", "Displaced margin");
        word(p, "lossBasis", "Displacement evidence");
        shareOnly = true;
      }
      if (p.offer) {
        const t = p.offer;
        for (const [k, l] of Object.entries({
          before: "Monthly alternative",
          residual: "Remaining costs",
          fee: "Offer fee",
          once: "Upfront cost",
        }))
          num(t, k, l);
        word(t, "alternative", "Comparison offer");
        word(t, "source", "Research evidence");
        word(p, "promise", "Customer promise");
        num(t, "sample", "Respondents", 1e10, 1, true);
        num(t, "like", "Attracted", t.sample ?? 1e10, 0, true);
        num(
          t,
          "reject",
          "Repelled",
          (t.sample ?? 1e10) - (t.like ?? 0),
          0,
          true,
          "Attracted and repelled cannot exceed the sample",
        );
      }
      shareOnly = false;
      if (p.matrix) {
        tab = 3;
        num(p, "pool", "Total relevant audience", 1e10, 1, true);
      }
      tab = 1;
      if (!p.channels.some((c) => c.enabled))
        add(p, "channels", "Include a channel", false);
      p.channels.forEach((c, j) => {
        if (!c.enabled) return;
        tab = 1;
        scope =
          (p.name || "Product " + (n + 1)) +
          " · " +
          (c.channel || "Channel " + (j + 1));
        word(c, "channel", "Media source");
        word(c, "route", "Conversion destination");
        if (!c.useTest) num(c, "price", "Cost per response", 1e10, 0.01);
        num(c, "volume", "Maximum responses");
        num(c, "premium", "Price increase");
        for (const [k, l] of Object.entries({
          base: "Base volume share",
          s: "Acceptance rate",
          f: "Completion rate",
          inc: "Incremental share",
        }))
          rate(c, k, l);
        if (!p.matrix) rate(c, "overlap", "Duplicate responses");
        else {
          tab = 3;
          num(
            c,
            "reach",
            "Full reach",
            p.pool ?? 1e10,
            1,
            true,
            "Use whole people within the audience pool",
          );
          num(c, "freq", "Frequency", 1e5, 1);
          rate(c, "repeat", "Duplicate reply share");
          if (!c.pairs || c.pairs.length < j)
            add(c, "pairs", "Set up overlap assumptions", false);
          else
            p.channels.slice(0, j).forEach((x, k) => {
              if (x.enabled) rate(c.pairs, k, "Shared with " + x.channel);
            });
        }
        tab = 1;
        if (!c.screening) rate(c, "q", "Qualification rate");
        else {
          tab = 4;
          if (c.gates?.length !== 5)
            add(c, "gates", "Set up five checks", false);
          else
            c.gates.forEach((g, h) => {
              word(g, "label", "Question " + (h + 1));
              rate(g, "pass", "Pass " + (h + 1));
              rate(g, "later", "Nurture " + (h + 1));
            });
        }
        if (c.cohort) {
          tab = 7;
          shareOnly = true;
          const x = c.cohort,
            ref = String(x.ref || "")
              .trim()
              .toLowerCase();
          add(
            x,
            "ref",
            "Cohort reference",
            !!ref && !refs.has(ref),
            "This cohort is already credited",
          );
          refs.add(ref);
          for (const [k, l] of Object.entries({
            flight: "Flight ID and version",
            source: "Cohort source",
            owner: "Decision owner",
            decision: "Decision and next test",
          }))
            word(x, k, l);
          const dateOK = (v) =>
            typeof v === "string" &&
            /^\d{4}-\d\d-\d\d$/.test(v) &&
            Number.isFinite(Date.parse(v)) &&
            new Date(v).toISOString().slice(0, 10) === v;
          add(x, "from", "Cohort start", dateOK(x.from));
          add(
            x,
            "to",
            "Outcome window end",
            dateOK(x.to) &&
              x.to >= x.from &&
              x.to <= new Date(Date.now() + 7200000).toISOString().slice(0, 10),
            "Choose a closed window after the start",
          );
          num(x, "spend", "Observed spend");
          num(x, "raw", "Raw responses", 1e10, 0, true);
          for (const [k, t, prev] of [
            ["unique", "Distinct responses", "raw"],
            ["pass", "Qualified", "unique"],
            ["won", "Accepted", "pass"],
            ["done", "Completed", "won"],
          ])
            num(
              x,
              k,
              t,
              x[prev] ?? 1e10,
              0,
              true,
              "Cannot exceed the previous stage",
            );
          shareOnly = false;
        }
        tab = 5;
        if (c.useTest && !c.tests)
          add(c, "tests", "Set up the field pilot", false);
        c.tests?.forEach((t, k) => {
          const id = "AB"[k],
            pilot = c.useTest === id,
            l = id + " · ";
          shareOnly = !pilot;
          word(t, "id", l + "Creative ID");
          if (Object.hasOwn(t, "version")) word(t, "version", l + "Version");
          if (
            k === 1 &&
            t.id &&
            t.id === c.tests[0].id &&
            (t.version || "01") === (c.tests[0].version || "01")
          )
            add(
              t,
              "id",
              "Variant B",
              false,
              "Use distinct creative IDs or versions",
            );
          num(t, "sample", l + "People exposed", 1e9, 1, true);
          for (const [field, label, base] of [
            ["stop", "Stopped", "sample"],
            ["hold", "Held", "stop"],
            ["act", "Acted", "hold"],
            ["fit", "Qualified actions", "act"],
            ["brand", "Brand recall", "sample"],
            ["usp", "Understood USP", "sample"],
            ["trust", "Trusted claim", "sample"],
          ])
            num(
              t,
              field,
              l + label,
              t[base] ?? 1e9,
              0,
              true,
              "Whole count within " + base + " count",
            );
          if (pilot) {
            num(t, "responses", l + "Observed responses", 1e10, 1, true);
            num(
              t,
              "cost",
              l + "Pilot spend",
              1e10,
              Math.max(0.01, (t.responses || 1) * 0.01),
            );
            word(t, "proof", l + "Pilot source and dates");
          }
          shareOnly = false;
        });
      });
    });
  }
  const gaps = checks.filter((x) => !x.ok);
  return {
    checks,
    gaps,
    total: checks.length,
    done: checks.length - gaps.length,
    canModel: !gaps.some((x) => !x.shareOnly),
    complete: !gaps.length,
  };
}
if (typeof module !== "undefined") module.exports = inputReport;
