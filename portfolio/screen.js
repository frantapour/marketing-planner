"use strict";
const ic = () => "",
  $ = (id) => document.getElementById(id),
  E = (x) =>
    String(x ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    ),
  num = (n) =>
    valid(n) ? Math.round(n).toLocaleString("en-US").replaceAll(",", " ") : "—",
  R = (n) => (valid(n) ? (n < 0 ? "−" : "") + "R" + num(Math.abs(n)) : "—"),
  money = (n) =>
    !valid(n)
      ? "—"
      : Math.abs(n) >= 1e6
        ? (n < 0 ? "−" : "") + "R" + (Math.abs(n) / 1e6).toFixed(2) + "m"
        : R(n),
  pct = (x) => (valid(x) ? (x * 100).toFixed(1) + "%" : "—"),
  ratio = (a, b) => (valid(a) && valid(b) && b > 0 ? a / b : null),
  delta = (a, b) => (valid(a) && valid(b) ? a - b : null),
  add = (rows, f = (x) => x) => {
    let a = rows.map(f).filter(valid);
    return a.length ? a.reduce((x, y) => x + y, 0) : null;
  },
  fmt = (s) =>
    s
      ? new Date(s + "-01T12:00").toLocaleDateString("en-GB", {
          month: "short",
          year: "numeric",
        })
      : "—",
  today = () =>
    new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Africa/Johannesburg",
    }).format(new Date()),
  uid = () => Math.random().toString(36).slice(2, 12);
const tag = (t, c = "") => `<span class="tag ${c}">${E(t)}</span>`,
  btn = (txt, code, icon = "", c = "") =>
    `<button type="button" class="${c}" ${c === "mobile" ? 'aria-label="Open menu"' : ""} onclick="${E(code)}">${ic(icon)}${E(txt)}</button>`,
  note = (s, w = "") =>
    `<div class="notice ${w}">${ic(w ? "circle-alert" : "circle-help")}<div>${s}</div></div>`,
  card = (title, sub, content, right = "") =>
    `<section class="card"><div class="between"><div><h2>${title}</h2>${sub ? `<p class="small space">${sub}</p>` : ""}</div>${right}</div><div class="gap">${content}</div></section>`,
  stat = (t, v, info) =>
    `<div class="card stat"><h3>${t}</h3><div class="amount">${v}</div><div class="small">${info}</div></div>`,
  grid = (s, c = "") => `<div class="grid ${c}">${s}</div>`,
  table = (hs, rs) =>
    `<div class="scroll"><table><thead><tr>${hs.map((x) => `<th>${x}</th>`).join("")}</tr></thead><tbody>${rs.map((r) => `<tr class="${r[0] === "Total" ? "total" : ""}">${r.map((x) => `<td>${x}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`,
  options = (arr, v) =>
    arr
      .map((o) => {
        let [k, n] = Array.isArray(o) ? o : [o, o];
        return `<option value="${E(k)}" ${String(v) === String(k) ? "selected" : ""}>${E(n)}</option>`;
      })
      .join(""),
  sel = (label, arr, val, code) =>
    `<select class="compact" aria-label="${E(label)}" onchange="${E(code)}">${options(arr, val)}</select>`,
  seg = (arr, val, fn) =>
    `<div class="seg">${arr.map((t, i) => btn(t, fn(i), "", i === val ? "on" : "")).join("")}</div>`,
  next = (n = "Continue") => btn(n, "changeStep(1)", "arrow-right", "primary"),
  tabs = (arr, val, fn) => seg(arr, val, fn).replace("seg", "tabs"),
  goLink = (t, p) => btn(t, `nav('${p}')`, "arrow-right", "link"),
  rows = (a, html) => a.map(html).join("");
let bindings = [];
function field(o, key, label, type = "text", hint = "", extra = "") {
  if (multiPages.includes(page) && type === "number")
    extra += " " + (extra.includes("max=") ? "" : 'max="10000000000"');
  let i = bindings.push([o, key]) - 1,
    v = o[key] ?? "",
    attr = `data-f="${i}" aria-label="${E(label || extra.match(/title="([^"]+)"/)?.[1] || key)}" ${extra}`,
    t = Array.isArray(type)
      ? `<select ${attr}>${options([["", "Choose…"], ...type], v)}</select>`
      : type === "area"
        ? `<textarea ${attr} placeholder="${E(hint)}">${E(v)}</textarea>`
        : `<input type="${type}" ${attr} ${type === "number" ? 'min="0" step="any" ' : ""} value="${E(v)}" placeholder="${E(hint)}" ${type === "checkbox" && v ? "checked" : ""}>`;
  return `<label class="${type === "checkbox" ? "check" : type === "area" ? "full" : ""}">${type === "checkbox" ? t + E(label) : E(label) + t}</label>`;
}
const fields = (o, arr) =>
    `<div class="fields">${arr.map((a) => field(o, ...a)).join("")}</div>`,
  N = (k, n, ph = "", limit = "") => [k, n, "number", ph, limit],
  P = (k, n) => N(k, n + " (%)", "", 'max="100"'),
  A = (k, n, ph) => [k, n, "area", ph],
  date = (k, n) => [k, n, "date"];
function md(n) {
  return valid(n)
    ? n
        .toLocaleString("en-US", {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })
        .replaceAll(",", " ")
    : "—";
}
function download(file, txt, mime) {
  let url = URL.createObjectURL(new Blob([txt], { type: mime })),
    a = document.createElement("a");
  a.href = url;
  a.download = file;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
function backup() {
  download(
    "Wetility-backup-" + today() + ".json",
    JSON.stringify(d, null, 2),
    "application/json",
  );
}
function csv(name, a) {
  download(
    name + ".csv",
    "\ufeff" +
      a
        .map((r) =>
          r
            .map((x) => {
              let s = String(valid(x) ? Math.round(x * 1e8) / 1e8 : (x ?? ""));
              return (
                '"' +
                (typeof x === "string" && /^\s*[=+@-]/.test(s) ? "'" : "") +
                s.replaceAll('"', '""') +
                '"'
              );
            })
            .join(","),
        )
        .join("\r\n"),
    "text/csv;charset=utf-8",
  );
}
function pfNav(i = 0, k = 0) {
  pIndex = +i;
  pStep = k;
  nav("product");
}
function pfGo(m) {
  if (Object.hasOwn(d.multi.periods, m)) {
    window.v5Clear?.();
    d.multi.month = m;
    pIndex = pStep = 0;
    store();
    nav("multi");
  }
}
function pfNew(clone) {
  let m = $("createMonth").value;
  if (!m || !/^([1-9][0-9]{3})-\d\d$/.test(m)) return toast("Choose a month.");
  if (Object.hasOwn(d.multi.periods, m))
    return toast("That month already exists. Select it above.");
  let b = clone ? structuredClone(multiState()) : newPeriod(false);
  delete b.trial;
  b.baseline = null;
  b.list.forEach((p) => {
    p.actual = {};
    for (const k of Object.keys(p)) if (k.startsWith("origin")) delete p[k];
  });
  d.multi.periods[m] = b;
  pfGo(m);
  store("New portfolio month " + m);
}
function pfAdd() {
  const b = multiState();
  if (b.baseline)
    return toast("Create a new month or release the saved comparison first.");
  if (b.list.length >= 25) return toast("Up to 25 products per month.");
  let p = productTemplate(+$("pfFamily").value),
    n = p.name,
    i = 2;
  while (b.list.some((z) => z.name === p.name)) p.name = n + " " + i++;
  b.list.push(p);
  store("Product added");
  pfNav(b.list.length - 1);
}
function pfSelect() {
  return `<div class="row"><select class="compact" aria-label="Product template" id="pfFamily">${options(
    catalogue().map((a, i) => [i, a[0]]),
    6,
  )}</select>${btn("Add product", "pfAdd()", "plus", "primary")}</div>`;
}
function pfRemove() {
  let b = multiState();
  if (b.baseline) return;
  if (!confirm("Remove this product and its monthly inputs and actuals?"))
    return;
  b.list.splice(pIndex, 1);
  pIndex = 0;
  store("Removed product");
  nav("multi");
}
function pfTop(b) {
  let m = d.multi.month;
  return `<div class="between"><div class="row">${sel(
    "Portfolio month",
    Object.keys(d.multi.periods)
      .sort()
      .map((x) => [x, fmt(x)]),
    m,
    "pfGo(this.value)",
  )}${tag(b.demo ? "Illustrative plan" : "Working plan", b.demo ? "warn" : "ok")}${b.baseline ? tag("Baseline saved", "ok") : ""}</div><div class="row">${btn("Export portfolio", "pfCsv()", "download")}${page === "multi" ? goLink("Review actuals", "tracking") : goLink("All products", "multi")}</div></div>`;
}
function pfWarn(w) {
  return w.issues.length ? note(w.issues.map(E).join("<br>"), "warn") : "";
}
function pfStatus(r, b, w) {
  if (!r.p.enabled) return "Excluded";
  if (b.mode === "target" && !r.p.goal) return "No target";
  if (r.out >= r.p.capacity - r.p.booked - 1e-5) return "Delivery capacity";
  if (r.out + r.deferred >= r.p.market - 1e-5) return "Market limit";
  if (!r.channels.some((z) => !z.reject)) return "Check channels";
  if (r.out >= r.p.goal - 1e-5 && r.p.goal > 0) return "Target met";
  if (r.channels.every((z) => z.reject || z.qty >= z.c.volume - 1e-5))
    return "Channel limit";
  if (b.mode === "target") return "Common target share";
  return r.out > 0 ? "Funded" : "Lower priority";
}
function pfOld(b) {
  return (
    b.baseline &&
    JSON.stringify(b.list.map((p) => [p.name, p.unit, p.definition])) !==
      b.baseline.labels
  );
}
let comparisonIndex = 0;
function oneProductCard(b) {
  const choices = b.list.flatMap((p, i) => (p.enabled ? [[i, p.name]] : []));
  if (!choices.length) return "";
  if (!b.list[comparisonIndex]?.enabled) comparisonIndex = choices[0][0];
  const p = b.list[comparisonIndex],
    unit = E(p.unit),
    input = { ...b, list: [p] };
  const best = pfSolve({ ...input, mode: "volume" });
  const cost = p.goal > 0 ? pfSolve({ ...input, mode: "target" }) : null;
  const funded = best.all[0];
  let title = `<div class="between gap"><div class="row">${sel("Compare one product", choices, comparisonIndex, "comparisonIndex=Number(this.value);render()")}${btn("Edit target & channels", "pfNav(" + comparisonIndex + ")", "", "link")}</div><b>${unit} · target ${num(p.goal)}</b></div>`;
  if (best.issues.length || cost?.issues.length)
    return card(
      "Compare one product",
      "",
      title + note(E(best.issues[0] || cost.issues[0]), "warn"),
    );
  let rows = [
    [
      "Maximise volume",
      md(funded.out),
      R(best.spend),
      R(best.spend + b.reserve),
      R(best.net),
      md(best.hours),
    ],
  ];
  let info = "";
  if (cost) {
    const row = cost.all[0],
      achieved = cost.attain >= 0.999999;
    rows.push([
      achieved ? "Minimum cost for target" : "Highest feasible volume",
      md(row.out),
      R(cost.spend),
      R(cost.spend + b.reserve),
      R(cost.net),
      md(cost.hours),
    ]);
    const reasons = [];
    if (row.out >= p.capacity - p.booked - 1e-5)
      reasons.push("remaining delivery capacity");
    if (row.out + row.deferred >= p.market - 1e-5)
      reasons.push("eligible market");
    if (
      cost.hours >= b.hours - 1e-5 &&
      row.channels.some((z) => !z.reject && z.effort > 0)
    )
      reasons.push("sales hours");
    if (row.channels.every((z) => z.reject || z.qty >= z.c.volume - 1e-5))
      reasons.push(
        "profitable channel volume within the acquisition cost limit",
      );
    info = note(
      achieved
        ? "The full target costs <b>" +
            R(cost.spend + b.reserve) +
            "</b> including commitments. " +
            (cost.balance < -0.005
              ? R(-cost.balance) + " extra funding required."
              : "It fits the budget.")
        : "<b>" +
            num(p.goal) +
            " is out of reach.</b> The shortfall is " +
            md(p.goal - row.out) +
            ". Review " +
            (reasons.join(" and ") ||
              "the conversion rates and available capacity") +
            ". The second row prices only the feasible volume, even if more budget is available.",
      achieved && cost.balance >= -0.005 ? "" : "warn",
    );
    if (achieved) {
      const spend = best.spend - cost.spend,
        gain = funded.out - row.out;
      const test = Measure.marginal(
        spend,
        gain,
        p.limit,
        p.value - p.cost - (p.displace ? p.lostMargin : 0),
      );
      if (test)
        info += note(
          "The next " +
            R(spend) +
            " buys an estimated " +
            md(gain) +
            " more outcomes at " +
            R(test.cost) +
            " each. Verify at least <b>" +
            num(test.needed) +
            " incremental outcomes</b> (" +
            pct(test.share) +
            " of the projected gain) to meet the acquisition limit and cover incremental costs.",
          test.share > 1 ? "warn" : "",
        );
    }
  } else info = note("Set a positive monthly target to calculate its cost.");
  if (best.net < 0 || cost?.net < 0)
    info += note(
      "A negative result means the plan does not cover shared commitments. Review the economics before funding it.",
      "warn",
    );
  const channels = funded.channels.map((z, k) => [
    E(z.c.channel) + " → " + E(z.c.route),
    z.tier,
    R(z.spend),
    cost ? R(cost.all[0].channels[k].spend) : "—",
    z.reject ? E(z.reject) : R(z.c.price / z.lift),
  ]);
  return card(
    "One product at a time",
    "What if one product had the whole budget and all sales hours? This comparison leaves the portfolio unchanged.",
    title +
      table(
        ["Scenario", unit, "Media", "Total spend", "Net contribution", "Hours"],
        rows,
      ) +
      info +
      `<details data-section="channelCompare"><summary>Compare channel spend</summary>${table(["Channel → destination", "Cost band", "Budget plan", "Target or feasible plan", "Cost per extra outcome"], channels)}</details>`,
  );
}

function multi() {
  const b = multiState(),
    w = pfSolve(b),
    t = b.mode === "target",
    v = d.multi.month.split("-").map(Number),
    nextMonth = new Date(Date.UTC(v[0], v[1], 1)).toISOString().slice(0, 7);
  let palette = [
    "#176658",
    "#4375b7",
    "#8957ac",
    "#168499",
    "#b6496a",
    "#ad672a",
  ];
  let s =
    pfTop(b) +
    `<section class="pfHero"><div class="between"><div><div class="pfo">Monthly investment</div><h2>${t ? "What will our targets cost?" : "Where should we invest?"}</h2></div>${seg(["Maximise contribution", "Cost my targets"], +t, (i) => 'multiState().mode="' + (i ? "target" : "value") + '";save()')}</div>
 <p>${t ? "Find the least media spend that delivers all targets. Budget is a reference. If constrained, meet the same maximum share of each target." : "Allocate for the highest expected incremental contribution after costs. Product targets are reference points."}</p>
 <div class="pfControls">${field(b, "budget", t ? "Reference budget (R)" : "Monthly budget (R)", "number") + field(b, "reserve", "Committed non-media (R)", "number") + field(b, "hours", "Available sales hours", "number") + btn(t ? "Cost targets" : "Optimise mix", "render();Ready.check()", "chart-no-axes-combined", "pink")}</div></section>`;
  if (!w.issues.length) {
    let used = w.spend + b.reserve;
    s += grid(
      stat("Total spend", R(used), R(w.spend) + " media") +
        stat(
          w.balance < -0.005 ? "Additional funds needed" : "Unallocated",
          R(Math.abs(w.balance)),
          t ? "Against reference budget" : "Within budget",
        ) +
        stat("Net contribution", R(w.net), "12-month value less marketing") +
        stat("Sales hours", md(w.hours), num(b.hours) + " available"),
    );
    if (t)
      s += note(
        (w.attain >= 0.999999
          ? "All volume targets feasible."
          : "Capacity or economics limit the mix to <b>" +
            pct(w.attain) +
            "</b> of each target. The amount shown funds that reduced plan only.") +
          (w.balance < -0.005
            ? " Additional funds required for this mix."
            : ""),
        w.attain >= 0.999999 && w.balance >= -0.005 ? "" : "warn",
      );
    if (!t && w.net < 0)
      s += note(
        "Expected incremental contribution does not cover committed costs. Review the commitments.",
        "warn",
      );
  }
  let full = !w.issues.length;
  if (!t && w.balance > 0.01)
    s += note(
      w.hours >= b.hours - 0.00001
        ? "Sales capacity is fully booked. " +
            R(w.balance) +
            " remains unallocated. Test additional sales hours before increasing spend."
        : "The mix leaves " +
            R(w.balance) +
            " unallocated. Check delivery, eligible audience and profitable channel volume.",
    );
  s += card(
    "Product allocation",
    "Select any product to edit its funnel, unit economics, message and channels.",
    pfWarn(w) +
      (full && w.spend > 0
        ? `<div class="pfBar" aria-hidden="true">${w.all.map((r, i) => `<i style="background:${palette[i % 6]};width:${(r.spend / w.spend) * 100}%"></i>`).join("")}</div>`
        : "") +
      (b.list.length
        ? table(
            [
              "Product / outcome",
              "Media",
              "Expected",
              "Target",
              "Cost / extra¹",
              "Net²",
              "Status",
            ],
            w.all.map((r, i) => {
              let p = r.p;
              return [
                `<div class="pfCell"><span style="background:${palette[i % 6]}"></span>${btn(p.name || "Name this product", "pfNav(" + i + ")", "", "link")}</div><div class="pfTiny">${E(p.unit)}</div>`,
                full ? R(r.spend) : "—",
                full ? md(r.out) : "—",
                num(p.goal),
                full ? R(ratio(r.spend, r.lift)) : "—",
                full ? R(r.net) : "—",
                tag(
                  full ? pfStatus(r, b, w) : p.enabled ? "Review" : "Excluded",
                  p.enabled ? "" : "warn",
                ),
              ];
            }),
          ) +
          `<p class="small gap">¹ Media spend per incremental outcome. ² Product contribution after media, before shared commitments. Never add volumes across different outcomes.</p>`
        : "<p>Choose a product template to start this month.</p>") +
      `<div class="between gap">${b.baseline ? goLink("Manage baseline", "tracking") : pfSelect()}${btn("Save baseline", "pfPin()", "history")}</div>`,
  );
  if (full) {
    const downside = pfSolve(stressCases(b).at(-1)[1]);
    if (!downside.issues.length)
      s += card(
        "Before committing spend",
        "Media costs rise 10% and the acceptance rate falls 10%. The mix is reoptimised.",
        "<b>" +
          R(w.net) +
          " expected · " +
          R(downside.net) +
          " downside</b>" +
          (t
            ? " · " + pct(downside.attain) + " of targets in the downside case"
            : "") +
          '<div class="row gap">' +
          goLink("Review creative delivery", "creatives") +
          goLink("Check measurement data", "mix") +
          goLink("Test the mix", "analysis") +
          "</div>",
      );
    s += oneProductCard(b);
  }
  s += card(
    "Plan another month",
    "A copy keeps products and assumptions. Results and baselines stay in the original month.",
    `<div class="row"><input class="compact" type="month" aria-label="New month" id="createMonth" value="${E(nextMonth)}">${btn("Copy plan", "pfNew(true)", "plus") + btn("Start blank", "pfNew(false)", "plus")}</div>`,
  );
  return s + (full ? stressCard(b, w) : "") + pfMethod();
}
function pfMethod() {
  return `<details class="card" data-section="pfmethod"><summary>How this portfolio works</summary>
 <p class="gap"><b>Outcomes.</b> Paid responses × (1 − duplicate share) × qualification × acceptance × completion × in-month share. Each product has its own addressable customer and delivery caps. Deduplicate response estimates against other concurrent activity. Revisit overlap when the mix changes.</p>
 <p class="gap"><b>Value.</b> Expected outcomes × incremental share × (12-month gross benefit − variable cost) less media spend and shared commitments. Benefit and costs must use the same time horizon. Product values should include retention, default risk and any subsidy. Use incremental margin from behaviour change for rewards. Avoid assigning the same margin to two products.</p>
 <p class="gap"><b>Limits.</b> Each route has a maximum volume, two price bands and fixed conversion rates. The eligible market caps eventual completions. Only the in-month share counts towards targets, returns and cost limits. Deferred demand is shown separately, without future credit. The model excludes routes that breach the incremental cost limit or generate no positive net contribution. Shared hours cover qualified enquiries. Enter gross fulfilment slots and existing bookings separately. Allocate shared crew capacity before entering product limits. No month-to-month carryover is assumed.</p>
 <p class="gap">Fractional outcomes represent expected volume. These are planning assumptions, not measured causal lift. Drafts stay in this tab until shared or exported. It never writes to the finance ledger or CRM. Record each expense only once.</p></details>`;
}
function pfCAdd() {
  let p = multiState().list[pIndex];
  if (p.channels.length >= 10) return toast("Up to ten channels per product.");
  p.channels.push(productTemplate(6).channels[0]);
  save();
  document
    .querySelectorAll(".pfRoute")
    .item(p.channels.length - 1)
    ?.scrollIntoView();
}
function pfDrop(j) {
  let p = multiState().list[pIndex];
  if (p.channels.length > 1 && confirm("Remove this channel?")) {
    p.channels.splice(j, 1);
    p.channels.forEach((c) => c.pairs?.splice(j, 1));
    save();
  }
}
function pfFunnel(p, r, ready) {
  let active = r.channels;
  return (
    card(
      "Channel plan",
      "The conversion destination belongs to this route. Use rates measured for this exact channel, message filter and destination.",
      (ready && active.length
        ? table(
            [
              "Channel",
              "Media",
              "Unique replies",
              "Qualified",
              E(p.accept),
              E(p.finish),
              "Decision",
            ],
            active.map((z) => {
              let a = z.qty * (1 - z.c.overlap / 100),
                q = (a * z.c.q) / 100;
              return [
                E(z.c.channel) + " · " + z.tier,
                R(z.spend),
                md(a),
                md(q),
                md((q * z.c.s) / 100),
                md(z.out),
                E(z.reject || (z.qty > 0 ? "Funded" : "No allocation")),
              ];
            }),
          )
        : "") +
        `<div class="gap">${btn("Add channel", "pfCAdd()", "plus")}</div>`,
    ) +
    p.channels
      .map(
        (
          c,
          j,
        ) => `<section class="card pfRoute"><div class="between"><h2>${j + 1} · ${E(c.channel || "New channel")}</h2><div class="row">${field(c, "enabled", "Include route", "checkbox")}${p.channels.length > 1 ? btn("Remove", "pfDrop(" + j + ")", "x") : ""}</div></div>
 <div class="gap">${fields(c, [["channel", "Media source"], ["route", "Single destination"], ["role", "Role in the journey"], N("price", c.useTest ? "Manual cost · inactive" : "Cost per response (R)"), N("volume", "Maximum paid responses"), P("base", "Volume at base price"), N("premium", "Price increase beyond base (%)"), P("overlap", p.matrix ? "Manual duplicates · inactive" : "Duplicate responses"), P("q", c.screening ? "Manual qualification · inactive" : "Unique to qualified"), P("s", "Qualified → " + p.accept), P("f", p.accept + " → " + p.finish), P("inc", "Incremental share of outcomes"), ["filter", "Screening message"], ["message", "Channel copy & next step"]])}</div>
 <p class="small gap">Use response cost and conversion rates with the screening message in place. Incremental share is the portion that would not occur without this campaign.</p></section>`,
      )
      .join("")
  );
}
function product() {
  let b = multiState();
  if (!b.list.length)
    return (
      pfTop(b) +
      card(
        "Start with one product",
        "Select a template or define your own outcome.",
        pfSelect(),
      )
    );
  if (!b.list[pIndex]) pIndex = 0;
  let p = b.list[pIndex],
    w = pfSolve(b),
    r = w.all[pIndex],
    ready = !w.issues.length;
  let s =
    pfTop(b) +
    `<div class="between"><div class="row">${sel(
      "Product",
      b.list.map((a, i) => [i, a.name || "Unnamed product"]),
      pIndex,
      "pfNav(this.value,pStep)",
    )}${field(p, "enabled", "Include product", "checkbox")}</div></div><div class="steps">${tabs(["Offer & targets", "Channels & funnel", "Audience & message", "Duplication", "Qualification", "Pre-test", "Offer evaluation", "Journey & learning"], pStep, (k) => "pfNav(pIndex," + k + ")")}</div>`;
  s += ready
    ? grid(
        stat("Recommended media", R(r.spend), E(p.name)) +
          stat(E(p.unit), md(r.out), num(p.goal) + " targeted") +
          stat(
            "Incremental outcomes",
            md(r.lift),
            R(ratio(r.spend, r.lift)) + " per extra outcome",
          ) +
          stat(
            "Net before shared costs",
            R(r.net),
            md(r.hours) + " sales hours · " + md(r.deferred) + " deferred",
          ),
      )
    : pfWarn(w);
  if (pStep === 0)
    s +=
      card(
        "Define success",
        E(p.family) + " · Count each qualifying outcome once.",
        fields(p, [
          ["name", "Product / offer"],
          ["unit", "Outcome label"],
          ["audience", "Customer group"],
          ["accept", "Acceptance stage"],
          ["finish", "Completion stage"],
          ["capacityLabel", "Capacity measure"],
          A("definition", "What counts as completed?"),
        ]),
      ) +
      card(
        "Commercial limits",
        "Targets count new completions in the planning month. Deduct booked work once. Use one 12-month horizon. Value per outcome excludes the variable costs entered below.",
        fields(p, [
          N("goal", "Monthly target"),
          N("market", "Available eligible customers"),
          N("capacity", p.capacityLabel || "Delivery slots"),
          N("booked", "Slots already committed"),
          P("maturity", "Completions in this month"),
          N("minutes", "Sales minutes per qualified lead"),
          N("value", "12-month value per outcome (R)"),
          N("cost", "12-month variable cost (R)"),
          N("limit", "Max cost per incremental outcome (R)"),
          ["owner", "Accountable owner"],
          ["source", "Evidence source and period"],
        ]) +
          note(
            "Unit contribution before marketing · <b>" +
              R(delta(p.value, p.cost + (p.displace ? p.lostMargin : 0))) +
              "</b>. For rewards use the extra margin generated by a transacting member, less redemption and servicing costs. For plans allow for expected claims and visits.",
          ),
      );
  else if (pStep === 1) s += pfFunnel(p, r, ready);
  else if (pStep === 6) s += Evidence.offer(p, r, ready);
  else if (pStep === 7) s += Evidence.learn(p, r, ready);
  else if (pStep >= 3) s += Lab.show(p, r, ready, pStep);
  else
    s +=
      card(
        "Offer and qualification",
        "Record customer research and evidence. This working copy requires internal claim review before release.",
        fields(p, [
          A("segment", "Who has the need now?"),
          A("promise", "Attraction · customer benefit"),
          ["risk", "Repulsion · barrier to address"],
          ["neutral", "Indifference · omit from headline"],
          A("checks", "Qualification and deselection questions"),
          ["cta", "Single call to action"],
          ["evidence", "Evidence for the claim"],
        ]),
      ) +
      card(
        "Channel brief",
        "The response and outcome rates should reflect the message shown.",
        p.channels
          .filter((c) => c.enabled)
          .map(
            (c) =>
              `<div class="pfBrief"><b>${E(c.channel)} → ${E(c.route)}</b> · ${E(c.role)}<p>${E(c.message || p.promise)} ${E(c.filter)} <b>${E(p.cta)}</b></p><p class="small">Confirm ${E(p.checks)}. Count success when ${E(p.definition)}.</p></div>`,
          )
          .join(""),
        btn("Edit routes", "pfNav(pIndex,1)", "pencil"),
      );
  return (
    s +
    `<div class="between"><div>${b.baseline ? "" : btn("Remove product", "pfRemove()", "x")}</div><div class="row">${btn("Recalculate", "render();Ready.check()", "chart-no-axes-combined") + btn(pStep === 7 ? "Return to allocation" : "Continue", pStep === 7 ? "nav('multi')" : "pfNav(pIndex," + (pStep + 1) + ")", "arrow-right", "primary")}</div></div>` +
    pfMethod()
  );
}

function pfPin() {
  if (!Ready.check()) return;
  let b = multiState(),
    w = pfSolve(b);
  if (w.issues.length) {
    render();
    return toast("Resolve the input warnings first.");
  }
  if (
    b.baseline &&
    !confirm(
      "Replace the current comparison baseline? Existing actuals are retained.",
    )
  )
    return;
  b.baseline = {
    date: today(),
    labels: JSON.stringify(b.list.map((p) => [p.name, p.unit, p.definition])),
    mode: b.mode,
    budget: b.budget,
    reserve: b.reserve,
    rows: w.all.map((r) => ({
      name: r.p.name,
      unit: r.p.unit,
      out: r.out,
      spend: r.spend,
      goal: r.p.goal,
      resp: r.resp,
    })),
  };
  store("Portfolio baseline saved " + d.multi.month);
  nav("tracking");
}
function pfFree() {
  let b = multiState();
  if (
    confirm(
      "Discard this comparison baseline? Keep the current plan and actuals.",
    )
  ) {
    b.baseline = null;
    save("Comparison released");
  }
}
function tracking() {
  let b = multiState(),
    base = b.baseline;
  let s = pfTop(b);
  if (!base)
    return (
      s +
      card(
        "Compare the plan with actual results",
        "Save a baseline for this month to preserve the forecast before entering outcomes.",
        note(
          "You can still adjust your assumptions after saving. The comparison uses the original forecast.",
        ),
        btn("Save baseline", "pfPin()", "history", "primary"),
      )
    );
  let changed = pfOld(b);
  s += card(
    "Forecast saved " + E(base.date),
    E(fmt(d.multi.month)) +
      " · " +
      R(base.budget) +
      " budget · " +
      R(base.reserve) +
      " non-media commitments · " +
      (base.mode === "target" ? "Target mode" : "Contribution mode"),
    (changed
      ? note(
          "A product name, outcome or completion rule has changed. Restore the original definition or replace the baseline and verify actuals before comparing.",
          "warn",
        )
      : table(
          [
            "Product",
            "Media plan",
            "Media actual",
            "Expected",
            "Completed",
            "Gap",
            "Actual cost / outcome",
            "Retained¹",
          ],
          base.rows.map((z, i) => {
            let a = b.list[i].actual;
            return [
              E(z.name) + '<div class="pfTiny">' + E(z.unit) + "</div>",
              R(z.spend),
              R(a.spend),
              md(z.out),
              num(a.out),
              md(delta(a.out, z.out)),
              R(ratio(a.spend, a.out)),
              a.kept > a.out || !valid(a.out) ? "—" : pct(ratio(a.kept, a.out)),
            ];
          }),
        )) +
      `<p class="small gap">¹ Share of completed outcomes still active at day 90. Leave blank until the cohort matures. Actual cost per completion does not establish incremental impact.</p><div class="row gap">${btn("Refresh results", "render()", "history", "primary") + btn("Release baseline", "pfFree()", "x")}</div>`,
  );
  return (
    s +
    (!changed ? scoreCard(b) : "") +
    b.list
      .map((p, i) =>
        card(
          E(base.rows[i].name),
          E(base.rows[i].unit),
          fields(p.actual, [
            N("spend", "Media spent (R)"),
            N("resp", "Unique responses"),
            N("out", "Completed outcomes"),
            N("kept", "Still active at day 90"),
            ["note", "Source or variance reason"],
          ]) +
            (valid(p.actual.kept) &&
            (!valid(p.actual.out) || p.actual.kept > p.actual.out)
              ? note(
                  "Retained volume requires a completion count at least as large.",
                  "warn",
                )
              : "") +
            (valid(p.actual.resp) && p.actual.out > p.actual.resp
              ? note(
                  "Check that completions and responses refer to the same cohort.",
                  "warn",
                )
              : ""),
          btn("Review assumptions", "pfNav(" + i + ")", "", "link"),
        ),
      )
      .join("")
  );
}
function pfCsv() {
  if (!Ready.check()) return;
  let b = multiState(),
    w = pfSolve(b);
  if (w.issues.length) {
    render();
    return toast("Complete the plan before exporting.");
  }
  let rows = [
    [
      "Monthly portfolio",
      d.multi.month,
      b.demo ? "Illustrative" : "Working plan",
      b.mode,
    ],
    [
      "Budget",
      b.budget,
      "Shared commitments",
      b.reserve,
      "Hours available",
      b.hours,
    ],
    [
      "Media",
      w.spend,
      "Contribution after all marketing",
      w.net,
      "Hours used",
      w.hours,
    ],
    ["Common target attainment", w.attain, "Budget remaining", w.balance],
    [
      "Product",
      "Outcome",
      "Completion rule",
      "Included",
      "Target",
      "Expected",
      "Deferred",
      "Incremental",
      "Media",
      "Net before shared costs",
      "Baseline media",
      "Baseline volume",
      "Actual media",
      "Actual completed",
      "90d active",
      "Source",
      "Owner",
      "Baseline labels changed",
    ],
  ];
  w.all.forEach((r, i) => {
    let p = r.p,
      z = b.baseline?.rows[i],
      a = p.actual;
    rows.push([
      p.name,
      p.unit,
      p.definition,
      p.enabled,
      p.goal,
      r.out,
      r.deferred,
      r.lift,
      r.spend,
      r.net,
      z?.spend,
      z?.out,
      a.spend,
      a.out,
      a.kept,
      p.source,
      p.owner,
      !!pfOld(b),
    ]);
  });
  rows.push(
    [],
    [
      "Product",
      "Channel",
      "Price tier",
      "Destination",
      "Spend",
      "Outcomes",
      "Incremental",
      "Rejection",
      "Screen",
      "Message",
      "CTA",
      "Qualification",
      "Benefit",
      "Role",
      "Cost / response",
      "Volume cap",
      "Repetition %",
      "Qualified %",
      "Accepted %",
      "Completed %",
      "Incremental %",
    ],
  );
  for (let r of w.all)
    for (let z of r.channels) {
      let c = z.c;
      rows.push([
        r.p.name,
        c.channel,
        z.tier,
        c.route,
        z.spend,
        z.out,
        z.qty * z.lift,
        z.reject,
        c.filter,
        c.message || r.p.promise,
        r.p.cta,
        r.p.checks,
        r.p.promise,
        c.role,
        c.price,
        c.volume,
        c.overlap,
        c.q,
        c.s,
        c.f,
        c.inc,
      ]);
    }
  rows.push(
    [],
    [
      "Sensitivity",
      "Media",
      "Contribution after marketing",
      "Hours",
      "Common attainment",
    ],
  );
  for (const [name, test] of stressCases(b)) {
    let z = pfSolve(test);
    rows.push([name, z.spend, z.net, z.hours, z.attain]);
  }
  csv("Wetility-products-" + d.multi.month, rows);
}

let d = {},
  page = "multi",
  timer;
const teamRoot = $("team"),
  params5 = new URLSearchParams(location.search);
let cache = teamRoot
  ? "wetility.v5." +
    teamRoot.dataset.account +
    "." +
    (params5.get("import") || params5.get("case") || "draft")
  : "wetility.pilot.v4.1";
function toast(msg) {
  $("status").textContent = msg;
  clearTimeout(timer);
  timer = setTimeout(() => ($("status").textContent = ""), 4200);
}
function store(msg) {
  try {
    sessionStorage.setItem(cache, JSON.stringify(d));
    if (msg) toast(msg);
  } catch {
    toast("No session storage. Export a backup before leaving.");
  }
}
function save(msg) {
  store(msg);
  render();
}
function nav(key) {
  if (key !== page && !Studio.leave()) return;
  if (key === "connectors") Studio.shared();
  page = key;
  remember();
  render();
  scrollTo(0, 0);
  $("heading").focus({ preventScroll: true });
}
// Keep the open page in the address, so reload and the browser's Back button work.
function remember() {
  const url = new URL(location.href);
  if (page === "multi") url.searchParams.delete("view");
  else url.searchParams.set("view", page);
  if (page !== "creatives") url.searchParams.delete("asset");
  if (url.href !== location.href) history.pushState(null, "", url);
}
if (window.AppNav)
  AppNav.go = (view) => {
    if (!Object.hasOwn(pageTitles, view)) return false;
    nav(view);
    return true;
  };
addEventListener("popstate", () => {
  const view = new URLSearchParams(location.search).get("view") || "multi";
  if (!Object.hasOwn(pageTitles, view)) return;
  nav(view);
  // An unsaved record can keep the person on the page they were on.
  if (page !== view) remember();
});
const pageTitles = {
  multi: [
    "Product portfolio",
    "Split one month's budget across products. Changes stay in this tab until you save a shared scenario.",
  ],
  product: [
    "Product plan",
    "The offer, channels and evidence behind one product. Changes stay in this tab until you save a shared scenario.",
  ],
  tracking: [
    "Product results",
    "Compare a saved baseline with what happened. Changes stay in this tab until you save a shared scenario.",
  ],
  creatives: [
    "Creatives",
    "What each creative cost and delivered, by placement. Saved for the team.",
  ],
  mix: [
    "Mix data",
    "Weekly spend and outcomes that feed the marketing mix model. Saved for the team.",
  ],
  analysis: [
    "Marketing mix modelling",
    "Estimate what each channel adds, and test a different split.",
  ],
  connectors: [
    "Connectors",
    "Pull weekly totals from your other systems. No customer details are kept.",
  ],
};
function render() {
  let sections = Array.from(
    document.querySelectorAll("details[open]"),
    (el) => el.dataset.section,
  );
  bindings = [];
  $("heading").textContent = pageTitles[page][0];
  $("pagenote").textContent = pageTitles[page][1];
  document.body.dataset.page = page;
  // The planner's shared navigation, or plain tabs in the offline preview.
  if (window.AppNav) AppNav.set(page);
  else {
    $("nav").innerHTML = Object.entries(pageTitles)
      .map(([k, v]) => btn(v[0], `nav('${k}')`, "", page === k ? "on" : ""))
      .join("");
    $("nav").querySelector(".on").setAttribute("aria-current", "page");
  }
  $("dirty").hidden = true;
  try {
    $("body").innerHTML = {
      multi,
      product,
      tracking,
      creatives: Studio.creatives,
      mix: Studio.mix,
      analysis: Studio.analysis,
      connectors: Studio.connectors,
    }[page]();
  } catch (e) {
    $("body").innerHTML = note(
      "Calculation stopped. Review your backup or reload the example.",
      "warn",
    );
    throw e;
  }
  window.v5Show?.();
  document
    .querySelectorAll("details[data-section]")
    .forEach((z) => (z.open = sections.includes(z.dataset.section)));
  for (const el of document.querySelectorAll(".seg button, .tabs button"))
    el.setAttribute("aria-pressed", el.classList.contains("on"));
  for (const el of document.querySelectorAll(".scroll")) {
    const tbl = el.querySelector("table");
    tbl.classList.add("cardsTable");
    const names = Array.from(tbl.querySelectorAll("th"), (h) => {
      h.scope = "col";
      return h.textContent;
    });
    tbl
      .querySelectorAll("tbody tr")
      .forEach((r) =>
        [...r.cells].forEach((c, k) => (c.dataset.title = names[k])),
      );
  }
  Ready.show();
  for (const el of document.querySelectorAll("input[type=number][data-f]")) {
    const [, k] = bindings[el.dataset.f];
    if (
      ["capacity", "booked", "goal", "market", "resp", "kept", "out"].includes(
        k,
      )
    )
      el.step = "1";
  }
}
function scoreCard(b) {
  let rows = b.list.flatMap((p, i) => {
    let a = p.actual,
      z = b.baseline.rows[i];
    if (!valid(a.out) || !valid(a.spend)) return [];
    let forecast = ratio(z.spend, z.out),
      observed = ratio(a.spend, a.out);
    let diagnosis = !a.out
      ? "Review non-conversion"
      : !forecast
        ? "No comparable forecast"
        : observed > forecast * 1.1
          ? "Check funnel and spend"
          : observed < forecast * 0.9
            ? "Validate lower cost"
            : "Within 10%";
    return [
      [
        E(p.name),
        R(forecast),
        R(observed),
        pct(ratio(delta(observed, forecast), forecast)),
        diagnosis,
      ],
    ];
  });
  return rows.length
    ? card(
        "Forecast accuracy",
        "Matched spend and completions only. The 10% review threshold is illustrative. Compare the same cohort and outcome.",
        table(
          ["Product", "Forecast cost", "Observed cost", "Variance", "Action"],
          rows,
        ),
      )
    : "";
}
function stressCard(b, w) {
  const rows = [["Current", b], ...stressCases(b)].map(([n, v]) => {
    const z = pfSolve(v);
    return [
      n,
      R(z.spend),
      R(z.net),
      R(z.net - w.net),
      md(z.hours),
      ...(b.mode === "target" ? [pct(z.attain)] : []),
    ];
  });
  let extra =
    b.mode === "value" ? pfSolve({ ...b, budget: b.budget + 100000 }) : null;
  let noteText = extra
    ? "Adding R100 000 to the ceiling changes media used by " +
      R(extra.spend - w.spend) +
      " and net contribution by " +
      R(extra.net - w.net) +
      "."
    : "Compare the target share first. Lower spend can reflect fewer feasible outcomes.";
  return card(
    "Pressure-test the allocation",
    E(noteText),
    table(
      [
        "Reoptimised case",
        "Media spend",
        "Net contribution",
        "Change",
        "Hours",
        ...(extra ? [] : ["Target share"]),
      ],
      rows,
    ) +
      `<p class="small gap">Scenario changes are assumptions, not confidence intervals. Percentage points are marked pp. Test one offer in comparable territories, record your baseline and measure completion lift before scaling.</p>` +
      `<details data-section="experiment"><summary>Incrementality test</summary><p>Enter comparable group sizes and completed outcomes for one offer and one observation window. Exclude spillover. Leave incomplete trials blank.</p>${experiment(b)}</details>`,
  );
}
function experiment(b) {
  let a = (b.trial ??= {});
  let out =
    fields(a, [
      ["name", "Offer / territory"],
      N("test", "Test population"),
      N("positive", "Test outcomes"),
      N("control", "Control population"),
      N("baseline", "Control outcomes"),
      N("cost", "Incremental spend (R)"),
    ]) + btn("Calculate lift", "save()", "", "primary");
  if (
    ![a.test, a.control, a.positive, a.baseline].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) ||
    !a.test ||
    !a.control ||
    a.positive > a.test ||
    a.baseline > a.control
  )
    return (
      out +
      note(
        "Each population must be positive and at least as large as its outcome count.",
      )
    );
  let n = a.positive - (a.test * a.baseline) / a.control;
  return (
    out +
    note(
      "Estimated extra outcomes · " +
        md(n) +
        " · Cost per extra outcome · " +
        R(ratio(a.cost, n)) +
        ". Directional only. This comparison does not change channel assumptions automatically.",
    )
  );
}
document.addEventListener("input", (e) => {
  if (e.target.hasAttribute("data-f")) $("dirty").hidden = false;
});
document.addEventListener("change", (e) => {
  const el = e.target;
  if (!el.hasAttribute("data-f")) return;
  if (!el.checkValidity()) el.reportValidity();
  let [o, k] = bindings[el.dataset.f];
  o[k] =
    el.type === "checkbox"
      ? el.checked
      : el.type === "number"
        ? el.value === ""
          ? null
          : +el.value
        : el.value.trim();
  store();
  if (el.type === "checkbox" || el.tagName === "SELECT") render();
  else Ready.show();
});
document.addEventListener(
  "click",
  (e) => {
    let el = document.querySelector("[data-f]:invalid");
    if (
      el &&
      e.target.closest("button") &&
      e.target.id !== "reset" &&
      !e.target.closest("#inputStatus")
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      el.reportValidity();
    }
  },
  true,
);
document.addEventListener("keydown", (e) => {
  let el = e.target;
  if (!el.hasAttribute("data-f")) return;
  if (e.key === "Escape") {
    let [o, k] = bindings[el.dataset.f];
    el.value = o[k] ?? "";
    Ready.show();
    return;
  }
  if (e.key === "Enter" && el.tagName === "INPUT" && el.checkValidity()) {
    e.preventDefault();
    el.blur();
    render();
  }
});
function loadPilot(obj) {
  if (!obj?.multi) throw Error("No product plans");
  v4Check(obj.multi);
  for (let b of Object.values(obj.multi.periods)) {
    for (let p of b.list) {
      if (
        [
          "name",
          "unit",
          "family",
          "definition",
          "capacityLabel",
          "accept",
          "finish",
        ].some((k) => typeof p[k] !== "string")
      )
        throw Error("Label");
      p.maturity ??= 100;
      p.booked ??= 0;
      for (let c of p.channels) {
        c.tests?.forEach((t) => (t.version ??= "01"));
        c.base ??= 100;
        c.premium ??= 0;
      }
    }
    if (b.trial && typeof b.trial !== "object") throw Error("Invalid trial");
    pfSolve(b);
  }
  d = { multi: obj.multi };
  pIndex = pStep = 0;
}
$("restore").onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  try {
    if (f.size > 3000000) throw Error();
    const obj = JSON.parse(await f.text(), (k, v) => {
      if (["__proto__", "constructor", "prototype"].includes(k)) throw Error();
      return v;
    });
    if (!confirm("Replace this tab’s portfolio with the selected backup?"))
      return;
    loadPilot(obj);
    window.v5Clear?.();
    store();
    nav("multi");
    toast("Portfolio restored");
  } catch {
    toast("Invalid backup. Select a V4 or V5 portfolio JSON file.");
  }
};
$("reset").onclick = () => {
  if (confirm("Replace everything in this tab with the example?")) {
    window.v5Clear?.();
    d = {};
    multiState();
    pIndex = pStep = 0;
    store();
    nav("multi");
  }
};
try {
  const data = sessionStorage.getItem(cache);
  if (data) loadPilot(JSON.parse(data));
} catch {
  toast("Unable to load session. Illustrative inputs shown.");
}
render();
