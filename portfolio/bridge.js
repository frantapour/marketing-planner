"use strict";
const Team = (() => {
  const root = $("team");
  let catalog,
    opened = null,
    name = "",
    notice = "",
    restored = false,
    busy = false;
  const q = new URLSearchParams(location.search);
  async function api(query = "", payload) {
    const res = await fetch("/api/v5" + query, {
      cache: "no-store",
      ...(payload
        ? {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Planner-Request": "scenario",
            },
            body: JSON.stringify(payload),
          }
        : {}),
    });
    if (res.status === 401)
      throw Error("Sign in again to use the shared planner.");
    const data = await res.json();
    if (!res.ok) throw Error(data.error || "Unable to load planner records.");
    return data;
  }
  function fromMonth(input) {
    if (!input || input.account !== catalog.account)
      throw Error("Reopen this month from the group planner.");
    const { month, entries } = input,
      b = newPeriod(true);
    b.budget = entries.reduce((s, r) => s + r.total, 0);
    b.reserve = entries.reduce((s, r) => s + r.total - r.media, 0);
    b.list = entries.map((e, i) => {
      const p = productTemplate(e.family, e.family !== 6);
      p.name =
        e.name +
        (entries.some((x, j) => j !== i && x.name === e.name)
          ? " · " + (i + 1)
          : "");
      p.goal = e.target;
      if (e.family === 6) {
        p.unit = e.unit;
        p.definition = "";
        p.capacityLabel = "Delivery slots";
      }
      p.originLosses = e.losses || [];
      p.originId = e.id;
      p.originRev = e.rev;
      p.originBudget = e.total;
      p.originMedia = e.media;
      p.originUnit = e.unit;
      if (e.audience) p.segment = e.audience;
      p.source =
        "Group planner " +
        month +
        " · budget and target. Other rates are examples unless entered manually.";
      if (e.estimate) {
        p.market = e.estimate.eligible;
        p.pool = e.estimate.base;
        p.originMediaId = e.estimate.id;
        p.originMediaRev = e.estimate.rev;
        p.source =
          "Eligible households from " +
          e.estimate.name +
          " · " +
          month +
          ". Validate other assumptions.";
      }
      p.channels.forEach((c) => {
        const cost = e.cpl?.[c.channel.toLowerCase()];
        if (Number.isFinite(cost) && cost > 0) c.price = cost;
      });
      return p;
    });
    setMonth(month, b);
    notice =
      "Budget and targets copied from the group planner. Verify outcome definitions, market, rates, overlap and capacity before relying on the forecast.";
  }
  // Opens a shared version. Edits made earlier in this tab are kept, not overwritten.
  function openCase(keepDraft) {
    const draft = keepDraft ? sessionStorage.getItem(cache) : null;
    setMonth(opened.month, structuredClone(opened.plan));
    restored = false;
    if (draft && draft !== JSON.stringify(d)) {
      try {
        loadPilot(JSON.parse(draft));
        store();
        restored = true;
      } catch {
        setMonth(opened.month, structuredClone(opened.plan));
      }
    }
    notice = restored
      ? "Your unsaved edits in this tab are shown. Save them as a new version to share them."
      : opened.changed
        ? "Source data has changed since this version was saved."
        : "Working copy of a shared version. Save changes as a new version.";
  }
  function setMonth(month, b) {
    loadPilot({ multi: { month, periods: { [month]: b } } });
    store();
    page = "multi";
  }
  function show() {
    if (!root || !catalog) return;
    root.hidden = page !== "multi";
    if (root.hidden) return;
    const b = multiState(),
      linked = b.list.filter((p) => p.originId);
    const stale = linked.some(
      (p) =>
        catalog.initiatives.find((z) => z.id === p.originId)?.rev !==
          p.originRev ||
        (p.originMediaId &&
          catalog.media.find((m) => m.id === p.originMediaId)?.rev !==
            p.originMediaRev),
    );
    const w = pfSolve(b);
    const editable = ["admin", "editor"].includes(catalog.role);
    const compare = linked.length
      ? `<details data-section="origins"><summary style="cursor:pointer">Compare with ${linked.length} source initiative${linked.length === 1 ? "" : "s"}</summary>${table(
          [
            "Initiative",
            "Group unit",
            "Monthly budget",
            "Media + field",
            "Proposed media",
            "Difference",
          ],
          linked.map((p) => {
            const r = w.all.find((x) => x.p === p);
            return [
              E(p.name),
              E(p.originUnit),
              R(p.originBudget),
              R(p.originMedia),
              w.issues.length ? "—" : R(r.spend),
              w.issues.length ? "—" : R(r.spend - p.originMedia),
            ];
          }),
        )}</details>`
      : "";
    root.innerHTML = `<section class="card"><div class="between"><h2>${opened ? "Scenario · " + E(opened.name) : "Investment scenarios"}</h2>
   <div class="row">${editable ? `<input maxlength="90" type="text" id="teamName" aria-label="Scenario name" placeholder="Scenario name" value="${E(name)}"><button class="primary" id="saveCase" ${stale || busy ? "disabled" : ""}>Save shared scenario</button>` : tag("Read and compare")}</div></div>
   <p class="small gap">Each save creates a separate version for the team. Budgets and month close stay unchanged. <a href="/">Review shared scenarios</a></p>
   ${notice ? '<p role="status" class="gap">' + E(notice) + (restored ? ' <button type="button" class="link" id="savedCase">Discard edits and show the saved version</button>' : "") + "</p>" : ""}
   ${stale ? note("An initiative or media plan changed. Reopen the month from the group planner before saving.", "warn") : ""}${compare}</section>`;
    if ($("savedCase"))
      $("savedCase").onclick = () => {
        openCase(false);
        render();
      };
    if (editable) {
      $("teamName").oninput = (e) => {
        name = e.target.value;
        e.target.setCustomValidity("");
      };
      $("saveCase").onclick = async () => {
        if (busy || !Ready.check(true)) return;
        if (!name.trim()) {
          $("teamName").setCustomValidity(
            "Enter a scenario name before sharing.",
          );
          $("teamName").reportValidity();
          toast("Name this version first.");
          $("teamName").focus();
          return;
        }
        if (pfSolve(b).issues.length) {
          toast("Resolve the planning issues first.");
          return;
        }
        try {
          busy = true;
          $("saveCase").disabled = true;
          const saved = await api("", { name, month: d.multi.month, plan: b });
          opened = { ...saved, plan: structuredClone(b) };
          restored = false;
          // Later edits belong to the version just saved, also after a reload.
          const url = new URL(location.href);
          url.searchParams.delete("import");
          url.searchParams.set("case", saved.key);
          history.replaceState(null, "", url);
          cache = cache.slice(0, cache.lastIndexOf(".") + 1) + saved.key;
          store();
          api()
            .then((fresh) => {
              catalog = fresh;
              window.v5Tests = fresh.tests;
            })
            .catch(() => {});
          name = "";
          notice =
            "Shared version saved · " +
            saved.at.slice(0, 10) +
            " · proposal only.";
          toast("Scenario saved for the team");
        } catch (e) {
          notice = e.message;
          toast(e.message);
        } finally {
          busy = false;
          show();
        }
      };
    }
  }
  async function init() {
    if (!root) return;
    try {
      catalog = await api();
      window.v5Assets = catalog.library;
      window.v5Tests = catalog.tests;
      window.v5Posts = catalog.calendar;
      if (q.has("case")) {
        opened = await api("?case=" + encodeURIComponent(q.get("case")));
        openCase(true);
      } else if (q.has("import")) {
        const key = "v5-transfer-" + q.get("import");
        const source = sessionStorage.getItem(key);
        if (source) {
          fromMonth(JSON.parse(source));
          sessionStorage.removeItem(key);
        } else if (!sessionStorage.getItem(cache))
          throw Error("Return to the group planner to reopen this month.");
      }
      render();
      const view = q.get("view");
      const steps = {
        overlap: 3,
        qualification: 4,
        pretest: 5,
        offer: 6,
        journey: 7,
      };
      if (Object.hasOwn(steps, view)) {
        const url = new URL(location.href);
        url.searchParams.set("view", "product");
        history.replaceState(null, "", url);
        pfNav(0, steps[view]);
      }
      if (
        [
          "analysis",
          "creatives",
          "mix",
          "connectors",
          "tracking",
          "product",
        ].includes(view)
      )
        nav(view);
      if (q.has("post")) {
        const post = catalog.calendar.find((x) => x.id === q.get("post"));
        if (!post) throw Error("Upload a creative to this post first.");
        await Studio.linkPost(post, +q.get("place") || 0);
      }
      if (q.has("asset")) {
        const a = catalog.library.find((x) => x.id === q.get("asset"));
        if (!a)
          throw Error("Asset unavailable. Return to the content library.");
        const init = catalog.initiatives.find((x) => x.id === a.init);
        await Studio.linkAsset({
          creative: a.id,
          version: a.cut || "01",
          format: a.format,
          channel: a.channel,
          campaign: init?.name || "",
          source: "Library · " + String(a.name).slice(0, 160),
        });
      }
    } catch (e) {
      root.hidden = false;
      root.innerHTML = note(E(e.message), "warn");
    }
  }
  function clear() {
    opened = null;
    name = notice = "";
    restored = false;
  }
  return { show, init, clear };
})();
window.v5Show = Team.show;
window.v5Clear = Team.clear;
Team.init();
