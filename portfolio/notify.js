"use strict";
const Ready = (() => {
  function bar(summary, why, items, open = false) {
    return `<div class="readyLine"><b role="status" aria-live="polite">${E(summary)}</b>${items.length ? '<button class="primary" type="button" data-fix="0">Fix first input</button>' : ""}</div>
    ${why ? '<p class="small">' + E(why) + "</p>" : ""}
    ${items.length ? "<details " + (open ? "open" : "") + "><summary>Review all " + items.length + ' items</summary><div class="fixList">' + items.map((item, j) => '<button type="button" data-fix="' + j + '">' + E(item) + "</button>").join("") + "</div></details>" : ""}`;
  }
  function jump(g) {
    if (g.tab === 8) nav("tracking");
    else if (g.i < 0) nav("multi");
    else pfNav(g.i, g.tab);
    let [el] = Array.from(document.querySelectorAll("[data-f]")).filter((f) => {
      const [o, k] = bindings[f.dataset.f];
      return g.obj === o && g.key === k;
    });
    if (!el && g.key === "list" && multiState().list.length) {
      pfNav(0);
      el = document.querySelector(".check input");
    }
    el ??=
      g.key === "list"
        ? $("pfFamily")
        : g.key === "channels"
          ? document.querySelector(".pfRoute input[type=checkbox]")
          : document.querySelector("#body button.primary") || $("heading");
    el?.scrollIntoView({ block: "center" });
    el?.focus({ preventScroll: true });
  }
  function links(b) {
    if (page !== "multi") return "";
    const sel = b.list.filter((p) => p.enabled),
      all = sel.flatMap((p) => p.channels.filter((c) => c.enabled));
    if (!sel.length) return "";
    const i = Math.max(
      0,
      b.list.findIndex((p) => p.enabled),
    );
    const which = (k) => {
      const ix = b.list.findIndex(
        (p) =>
          p.enabled &&
          (k === 3
            ? !p.matrix
            : p.channels.some(
                (c) => c.enabled && (k === 4 ? !c.screening : !c.tests),
              )),
      );
      return ix < 0 ? i : ix;
    };
    const status = (a, n, complete, otherwise) =>
      a === n && n ? complete : a ? a + " of " + n + " active" : otherwise;
    return (
      '<div class="row gap planLinks">' +
      btn(
        "Duplication · " +
          status(
            sel.filter((p) => p.matrix).length,
            sel.length,
            "Modelled",
            "Manual rates",
          ),
        "pfNav(" + which(3) + ",3)",
      ) +
      btn(
        "Qualification · " +
          status(
            all.filter((c) => c.screening).length,
            all.length,
            "Five checks",
            "Manual rates",
          ),
        "pfNav(" + which(4) + ",4)",
      ) +
      btn(
        "Pre-test · " +
          status(
            all.filter((c) => c.tests?.length).length,
            all.length,
            "Added",
            "Optional",
          ),
        "pfNav(" + which(5) + ",5)",
      ) +
      goLink("Check mix data", "analysis") +
      "</div>"
    );
  }
  function show(attempt = false) {
    const box = $("inputStatus"),
      b = multiState();
    box.hidden = !multiPages.includes(page);
    if (box.hidden) {
      record();
      return true;
    }
    const tracking = page === "tracking" && !!b.baseline;
    const report = inputReport(b, tracking);
    const open = attempt || !!box.querySelector("details[open]");
    const bad = report.gaps;
    let summary =
      (tracking ? "Actuals" : "Plan") +
      " · " +
      report.done +
      " of " +
      report.total +
      " checks passed";
    summary += bad.length
      ? " · " +
        bad.length +
        (bad.length === 1 ? " needs attention" : " need attention")
      : " · All required inputs complete";
    let note =
      bad.length && report.canModel
        ? "Complete the open evaluations before sharing. You can still calculate the allocation."
        : bad.length
          ? "Complete the highlighted inputs. Enter zero only when it is intentional."
          : "";
    if (!tracking)
      note +=
        (note ? " " : "") +
        (b.demo
          ? "Illustrative assumptions remain. Check the evidence before using this plan."
          : "Completeness checks do not verify business assumptions.");
    const review = b.list
      .filter((p) => p.enabled)
      .some(
        (p) =>
          (p.matrix && !p.reachSource?.trim()) ||
          p.channels.some(
            (c) =>
              c.enabled &&
              ((c.screening && !c.checkSource?.trim()) ||
                c.tests?.some((t) => t.id?.startsWith("Example "))),
          ),
      );
    if (!tracking && review)
      note +=
        " Review example or unsourced overlap, qualification or test assumptions.";
    if (!$("dirty").hidden)
      note += " Recalculate to refresh the displayed results.";
    if (!bad.length && !tracking && $("dirty").hidden) {
      const w = pfSolve(b);
      if (w.issues.length) {
        summary = "Calculation needs review";
        note = w.issues.join(" ");
      }
    }
    const visibleFields = document.querySelectorAll("[data-f]");
    for (const el of visibleFields) {
      const [o, k] = bindings[el.dataset.f],
        row = report.checks.find((c) => c.obj === o && c.key === k);
      el.toggleAttribute("aria-required", !!row);
      if (row) el.setAttribute("aria-required", "true");
      el.setAttribute(
        "aria-invalid",
        String((!!row && !row.ok) || !el.validity.valid),
      );
      const msg = el.parentElement.querySelector(".fieldIssue");
      if (row && !row.ok) {
        const tag = msg || document.createElement("small");
        tag.className = "fieldIssue";
        tag.textContent = row.reason;
        tag.id = "issue-" + el.dataset.f;
        el.setAttribute("aria-describedby", tag.id);
        if (!msg) el.parentElement.append(tag);
      } else {
        msg?.remove();
        el.removeAttribute("aria-describedby");
      }
    }
    box.classList.toggle("example", !tracking && (review || b.demo));
    box.classList.toggle(
      "needs",
      !!bad.length || summary.startsWith("Calculation"),
    );
    box.innerHTML =
      bar(
        summary,
        note,
        bad.map((g) => g.scope + " · " + g.label + " — " + g.reason),
        open,
      ) + links(b);
    box.onclick = (e) => {
      const k = e.target.closest("[data-fix]")?.dataset.fix;
      if (k !== undefined) jump(bad[+k]);
    };
    if (attempt && bad.length) {
      box.scrollIntoView({ block: "center" });
      box.querySelector("button")?.focus({ preventScroll: true });
      toast(bad.length + " inputs need attention");
    }
    return !bad.length;
  }
  function check(share = false) {
    const report = inputReport(multiState());
    if (!(share ? report.complete : report.canModel)) {
      if (page === "tracking" && multiState().baseline) nav("multi");
      show(true);
      return false;
    }
    return true;
  }
  function record() {
    const form = $("recordForm"),
      box = $("formReadiness");
    if (!form || !box) return;
    const fields = Array.from(form.querySelectorAll("input,select")),
      required = fields.filter((x) => x.required);
    const issues = fields.filter(
      (el) => (el.required && !el.value.trim()) || !el.validity.valid,
    );
    const type = form.dataset.kind;
    const data = Object.fromEntries(new FormData(form));
    let msg = "";
    if (!issues.length)
      try {
        Measure.clean(type, data);
      } catch (e) {
        msg = e.message;
      }
    const gaps =
      type === "results"
        ? ["price", "promotion", "capacity", "demand"].filter((k) => !data[k])
        : [];
    if (type === "results" && data.complete !== "Yes")
      gaps.push("confirmed media coverage");
    const summary = issues.length
      ? issues.length + " missing or invalid inputs"
      : msg || "All " + required.length + " required record inputs complete";
    box.classList.toggle("example", !tracking && (review || b.demo));
    box.classList.toggle("needs", !!issues.length || !!msg || !!gaps.length);
    const label = (el) =>
      el.parentElement.firstChild.textContent.replace(" *", "").trim();
    const note =
      type === "results"
        ? gaps.length
          ? "For mix modelling also complete " + gaps.join(", ") + "."
          : "Review the full series in Marketing mix modelling."
        : "";
    box.innerHTML = bar(
      summary,
      note,
      issues.map(label),
      !!box.querySelector("details[open]"),
    );
    fields.forEach((el) =>
      el.setAttribute("aria-invalid", String(issues.includes(el))),
    );
    box.onclick = (e) => {
      const k = e.target.closest("[data-fix]")?.dataset.fix;
      if (k !== undefined) issues[k]?.focus();
    };
  }
  document.addEventListener("input", (e) => {
    const el = e.target;
    if (el.closest("#recordForm")) {
      record();
      return;
    }
    if (
      !el.hasAttribute("data-f") ||
      el.type === "checkbox" ||
      el.tagName === "SELECT"
    )
      return;
    const [o, k] = bindings[el.dataset.f],
      old = o[k];
    o[k] =
      el.type === "number"
        ? el.value === ""
          ? null
          : +el.value
        : el.value.trim();
    try {
      $("dirty").hidden = false;
      show();
    } finally {
      o[k] = old;
    }
  });
  return { show, check, record };
})();
