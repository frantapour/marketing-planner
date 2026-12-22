// Executed inside the planner's main script so the exact monthly budget split is reused.
(() => {
  const root = $("v5-month");
  let period = "",
    catalog = null,
    active = [],
    error = "";
  const family = {
    sub: 0,
    rto: 0,
    mass: 0,
    service: 1,
    maint: 2,
    water: 3,
    utility: 4,
    rewards: 5,
  };
  const links = `<div class="row" style="gap:15px;flex-wrap:wrap"><a href="/portfolio">Product portfolio</a><a href="/portfolio?view=creatives">Creatives</a><a href="/portfolio?view=mix">Mix data</a><a href="/portfolio?view=analysis">Marketing mix modelling</a><a href="/portfolio?view=connectors">Connectors</a></div>`;
  async function refresh() {
    const r = await fetch("/api/v5", { cache: "no-store" });
    if (!r.ok) throw Error("Sign in again to access shared scenarios.");
    catalog = await r.json();
  }
  function display(list) {
    if (!root) return;
    const scoped = list.map((x) => [x, planFor(x)]);
    const choices = [
      ...new Set(
        scoped.flatMap(([x, p]) =>
          p.ms.filter((m) => p.spend[m] > 0 || p.sales[m] > 0),
        ),
      ),
    ].sort();
    if (!choices.includes(period))
      period = choices.find((m) => m >= mk(today)) || choices.at(-1) || "";
    active = [];
    for (const [x, p] of scoped) {
      if (!period || !(p.spend[period] > 0 || p.sales[period] > 0)) continue;
      const total = Math.round(p.spend[period] || 0);
      const lines = p.costCat ? [[p.costCat, total]] : alMonth(x, p, period);
      const media = Math.round(
        lines
          .filter(([c]) => ["digital", "trad", "inperson"].includes(c))
          .reduce((n, [, a]) => n + a, 0),
      );
      active.push({
        id: x.id,
        name: x.name,
        family: family[x.prop] ?? 6,
        unit: x.unit || "sales",
        target: Math.round(p.sales[period] || 0),
        total,
        media: Math.min(total, media),
        audience: x.audience || "",
        cpl: x.cpl || {},
        losses: (x.cannib || [])
          .filter((c) => c.on && +c.pct > 0)
          .map((c) => ({
            name: st.inits.get(c.on)?.name || "Unknown initiative",
            share: +c.pct,
          })),
      });
    }
    const total = active.reduce((s, r) => s + r.total, 0),
      media = active.reduce((s, r) => s + r.media, 0);
    const cases = catalog?.scenarios || [];
    const selected = list.filter(
      (x) => !period || active.some((a) => a.id === x.id),
    );
    const audit = selected.map((x) => ({
      x,
      missing: checks(x)
        .filter((c) => !c[1])
        .map((c) => c[0]),
    }));
    const gaps = audit.filter((a) => a.missing.length),
      count = gaps.reduce((s, a) => s + a.missing.length, 0);
    const status = selected.length
      ? `<div role="status" style="padding:12px 15px;border-radius:9px;margin:10px 0;background:${count ? "#fff1dc;color:#793906" : "#ddf4ed;color:#104d43"}"><b>Initiative setup · ${count ? count + " outstanding checks across " + gaps.length + " of " + audit.length + " initiatives" : "All setup checks complete"}</b>
    ${count ? `<details id="setupGaps" ${root.querySelector("#setupGaps[open]") ? "open" : ""}><summary style="cursor:pointer">Review missing inputs</summary>${gaps.map(({ x, missing }) => `<p><button class="ghost" data-review="1" data-open="${esc(x.id)}">Review ${esc(x.name || "initiative")}</button> ${esc(missing.join(" · "))}</p>`).join("")}</details>` : ""}<div class="note">You can model a draft. Product economics and conversion assumptions are checked separately in the portfolio.</div></div>`
      : "";

    root.innerHTML = `<div class="chead"><h2 style="margin:0">Investment decision</h2>${links}</div>
   ${
     period
       ? `<div class="row" style="gap:16px;align-items:center;flex-wrap:wrap;margin:14px 0">
   <select aria-label="Investment month" id="v5-period">${choices.map((m) => `<option value="${m}" ${m === period ? "selected" : ""}>${mLabel(m)}</option>`).join("")}</select>
   <strong>${RF(total)} planned</strong><span>${RF(media)} media and field</span><span>${RF(total - media)} reserved</span>
   <button id="v5-model" class="primary">Model this month</button></div>
   <div class="note">${active.length} selected initiative${active.length === 1 ? "" : "s"} · Tests the monthly mix without changing the budget. The portfolio uses illustrative rates until you replace them.</div>`
       : '<p class="note">Add an initiative with a monthly budget or target, or open Product portfolio to explore the example.</p>'
   }
   ${status}<p role="alert" id="v5-error" style="color:var(--bad)">${esc(error)}</p>
   <details ${root.querySelector("details:not(#setupGaps)[open]") ? "open" : ""}><summary style="cursor:pointer">Shared investment scenarios (${cases.length})</summary>
   ${cases.length ? `<div class="scroll"><table><thead><tr><th>Snapshot</th><th>Month</th><th>Total spend</th><th>Net contribution</th><th>Saved by</th><th>Source check</th></tr></thead><tbody>${cases.map((c) => `<tr><td><a href="/portfolio?case=${encodeURIComponent(c.key)}">${esc(c.name)}</a>${c.illustrative ? " · Illustrative" : ""}</td><td>${esc(c.month)}</td><td>${RF(c.summary.total)}</td><td>${RF(c.summary.net)}</td><td>${esc(c.by)} · ${esc(c.at.slice(0, 10))}</td><td>${c.changed ? "Recheck changes" : c.links.length ? "Linked" : "Independent"}</td></tr>`).join("")}</tbody></table></div>` : '<p class="note">Use Save shared scenario in the portfolio to keep a version here. Scenarios are proposals, separate from budget approvals.</p>'}
   <button id="v5-refresh" class="ghost">Refresh scenarios</button></details>`;
  }
  window.v5Refresh = display;
  root.addEventListener("change", (e) => {
    if (e.target.id === "v5-period") {
      period = e.target.value;
      display(visible());
    }
  });
  root.addEventListener("click", async (e) => {
    if (e.target.dataset.review) {
      st.tab = "overview";
      st.sel = e.target.dataset.open;
      st.vtab = "initiatives";
      st.per = null;
      render();
      $("editor").scrollIntoView({ block: "start" });
      return;
    }
    if (!["v5-model", "v5-refresh"].includes(e.target.id)) return;
    try {
      if (e.target.id === "v5-refresh") {
        await refresh();
        display(visible());
        return;
      }
      if (active.length > 25)
        throw Error(
          "Narrow this comparison to 25 initiatives using the filters.",
        );
      if (!active.length) throw Error("Choose an active month.");
      if (
        active.some(
          (x) => st.saving.get(x.id)?.pending || st.saving.get(x.id)?.busy,
        )
      )
        throw Error("Wait for the current initiative to finish saving.");
      const picks = active.map((x) => ({
          ...x,
          seen: st.db.revision("initiatives/" + x.id),
        })),
        month = period;
      await refresh();
      if (
        picks.some(
          (x) =>
            !catalog.initiatives.find((y) => y.id === x.id && x.seen === y.rev),
        )
      )
        throw Error(
          "Wait for the latest changes to load, then reopen this month.",
        );
      const entries = picks.map((x) => {
        const estimates = catalog.media.filter(
          (m) => m.init === x.id && m.from <= month && month <= m.to,
        );
        if (estimates.length > 1)
          throw Error(
            "Several market estimates overlap for " +
              x.name +
              ". Keep one estimate in Media planner for this month.",
          );
        return {
          ...x,
          estimate: estimates[0],
          rev: catalog.initiatives.find((y) => y.id === x.id).rev,
        };
      });
      const token = crypto.randomUUID();
      sessionStorage.setItem(
        "v5-transfer-" + token,
        JSON.stringify({ account: catalog.account, month, entries }),
      );
      location.assign("/portfolio?import=" + token);
    } catch (err) {
      $("v5-error").textContent = err.message;
    }
  });
  refresh()
    .then(() => display(visible()))
    .catch((e) => {
      error = e.message;
      display(visible());
    });
})();
