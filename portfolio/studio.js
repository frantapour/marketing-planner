"use strict";
const Studio = (() => {
  const { fields, optional, numbers, monday, uid, offset, dataset } = Measure;
  const labels = {
    week: "Week starting Monday",
    product: "Product",
    geo: "Territory",
    flight: "Flight ID",
    creative: "Creative ID",
    version: "Version",
    format: "Format",
    message: "Message or USP",
    role: "Communication role",
    campaign: "Campaign",
    channel: "Channel",
    publisher: "Publisher or station",
    placement: "Placement / site",
    route: "Conversion destination",
    start: "First flight date",
    end: "Last flight date",
    detail: "Daypart, size or duration",
    external: "External delivery key",
    spend: "Media spend (R)",
    impressions: "Impressions",
    reach: "Unique reach for this row",
    clicks: "Clicks",
    spots: "Spots / insertions",
    recall: "Unaided recall (%)",
    understanding: "Offer understood (%)",
    credibility: "Credibility (%)",
    source: "Source and evidence date",
    unit: "Outcome definition",
    outcomes: "Verified outcomes",
    population: "Eligible population",
    price: "Offer price (R)",
    promotion: "Promotion (1 yes, 0 no)",
    capacity: "Delivery slots",
    demand: "Baseline demand index",
    complete: "All media accounted for?",
  };
  let db = null,
    demo = false,
    loading = false,
    error = "",
    form = null,
    filter = {},
    reportWeek = "",
    current = 0,
    viewIndex = 0;
  const empty = { placements: [], results: [], reports: [] };
  function example() {
    const placements = [],
      results = [];
    for (let i = 0; i < 4; i++) {
      const week = offset("2026-10-05", 7 * i);
      results.push({
        week,
        product: "Solar subscription",
        geo: "Tshwane",
        outcomes: [33, 41, 36, 44][i],
        unit: "Installed homes",
        population: 19000,
        capacity: 52,
        promotion: i % 2,
        price: 1899,
        demand: 92 + i * 2,
        complete: "Yes",
        source: "Example only",
      });
      for (let j = 0; j < 4; j++)
        placements.push({
          week,
          flight: "TSH-0" + (j + 1),
          geo: "Tshwane",
          product: "Solar subscription",
          creative: ["Evening", "Evening", "Bill check", "Radio"][j],
          version: "01",
          campaign: "Peace of mind",
          role: ["Trust", "Trust", "Solution", "Recall"][j],
          message: [
            "Keep essentials running",
            "Keep essentials running",
            "Check your bill",
            "Plan for outages",
          ][j],
          format: ["Video", "Video", "Still", "Audio"][j],
          channel: ["Paid social", "Paid social", "Display", "Radio"][j],
          publisher: ["Instagram", "Facebook", "Google", "Local FM"][j],
          placement: ["Reels", "Feed", "Display network", "Drive time"][j],
          route: ["Chatbot", "Chatbot", "Website", "Website"][j],
          detail: [
            "9:16 · 15s",
            "9:16 · 15s",
            "300 × 250",
            "16:00–18:00 · 30s",
          ][j],
          start: "2026-10-05",
          end: "2026-11-01",
          spend: [4200, 3200, 2300, 7500][j] * (1 + i * 0.1),
          impressions: [163000, 128000, 95000, 220000][j] + i * 4300,
          reach: [68000, 43000, 39000, 80000][j],
          spots: j === 3 ? 12 : "",
          clicks: j === 3 ? "" : 1000 + j * 40 + i * 130,
          source: "Example only",
        });
    }
    return { ...empty, placements, results };
  }
  const records = () => (demo ? example() : db || empty);
  const button = (name, command, cls = "") =>
    btn(name, "Studio." + command, "", cls);
  const labelType = (t) => (t === "placements" ? "placement" : "market result");
  async function request(payload) {
    if (loading) return;
    loading = true;
    error = "";
    const activeForm = form;
    if (payload)
      toast(payload.action === "sync" ? "Reading source…" : "Saving…");
    try {
      const r = await fetch("/api/measurement", {
        cache: "no-store",
        ...(payload
          ? {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "X-Planner-Request": "measure",
              },
              body: JSON.stringify({ ...payload, version: db.version }),
            }
          : {}),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Request failed");
      db = data;
      if (form === activeForm) form = null;
      if (payload) {
        filter = {};
        viewIndex = 0;
        toast(
          payload.action === "sync"
            ? "Report refreshed. Review the scope before linking."
            : payload.action === "load"
              ? "Reports loaded. Review the scope before linking."
            : "Shared register updated.",
        );
      }
      if (["creatives", "mix", "connectors", "analysis"].includes(page))
        render();
    } catch (e) {
      error = e.message || "Unable to load register.";
      if ($("studioError")) $("studioError").textContent = error;
      toast(error);
    } finally {
      loading = false;
    }
  }
  function top() {
    if (!db && !loading && !error) queueMicrotask(() => request());
    let intro = demo
      ? "Example · read only"
      : !db
        ? "Opening the shared register…"
        : !db.storage
          ? "Storage unavailable"
          : db.edit
            ? "Shared test register"
            : "Shared register · view only";
    return `<div class="between"><div class="row">${tag(intro, demo ? "warn" : "ok")}${db && !demo ? '<span class="small">Revision ' + db.version + "</span>" : ""}</div><div class="row">${page !== "connectors" && db ? button(demo ? "Return to register" : "View example", "example()") : ""}${!demo ? button("Reload", "reload()") : ""}</div></div><p role="alert" id="studioError">${E(error)}</p>`;
  }
  function start(type, index = -1, initial = {}) {
    if (demo || !db?.edit) return;
    const r = db[type][index];
    form = {
      type,
      index,
      row: r
        ? { ...r }
        : {
            product: filter.product || "",
            geo: filter.geo || "",
            week: filter.week || "",
            complete: "No",
            ...initial,
          },
    };
    error = "";
    render();
    $("recordForm").scrollIntoView({ block: "start" });
  }
  function editor() {
    const { type, index, row } = form;
    const hints = {
      flight: "e.g. TSH-01",
      role: "Trust, USP or action",
      geo: "e.g. Tshwane",
      channel: "e.g. Generic search",
      placement: "Reels, site code or programme",
      route: "Website, app or chatbot",
      demand: "e.g. 100",
      source: "e.g. Vendor log · 20 Dec",
    };
    const optionsList = {
      product: multiState().list.map((p) => p.name),
      channel: [
        "Branded search",
        "Generic search",
        "Paid social",
        "Radio",
        "Outdoor",
        "TV",
        "Online video",
        "Display",
        "Field activation",
      ],
      role: ["Trust", "USP", "Pain point", "Solution", "Action", "Recall"],
      format: ["Video", "Still", "Audio", "Text", "Print", "Live"],
      route: ["Website", "App", "Chatbot", "Contact centre"],
    };
    let inputs = fields[type]
      .map((k) => {
        let v = row[k] ?? "",
          numeric = numbers.includes(k),
          date = ["week", "start", "end"].includes(k),
          choices = optionsList[k],
          required = optional.includes(k) ? "" : " required";
        return `<label>${E(labels[k])}${required ? " *" : ""}${k === "complete" ? '<select name="complete">' + options(["No", "Yes"], v) + "</select>" : `<input name="${k}" type="${numeric ? "number" : date ? "date" : "text"}" value="${E(v)}" placeholder="${E(hints[k])}" maxlength="200" ${numeric ? 'min="0" step="any"' : ""}${required}${choices ? ' list="pick-' + k + '"' : ""}>${choices ? '<datalist id="pick-' + k + '">' + options(choices, null) + "</datalist>" : ""}`}</label>`;
      })
      .join("");
    return card(
      (index < 0 ? "New " : "Edit ") + labelType(type),
      type === "placements"
        ? "One flight, one territory, one Monday–Sunday reporting week. Record weekly delivery only. Use a separate flight ID for each placement."
        : "Count distinct completed customer outcomes once per product, territory and week. Confirm full coverage only when missing media really means zero.",
      `<form data-kind="${type}" id="recordForm" onsubmit="event.preventDefault();Studio.submit(this)"><div id="formReadiness" class="readiness"></div><div class="studioFields">${inputs}</div><p class="small gap">* Required. Enter only aggregate test data. Omit customer details, links containing keys and free-text customer messages.</p><div class="row gap"><button class="primary">Save ${labelType(type)}</button>${button("Cancel", "cancel()")}${index >= 0 && db.admin ? button("Remove record", "remove()", "link") : ""}</div><p id="recordError" role="alert"></p></form>`,
    );
  }
  function subset() {
    const data = records(),
      use = (r) =>
        ["week", "product", "geo"].every(
          (k) => !filter[k] || filter[k].toLowerCase() === r[k].toLowerCase(),
        );
    return {
      placements: data.placements.filter(
        (r) =>
          use(r) &&
          (page !== "creatives" ||
            ["channel", "format", "campaign"].every(
              (k) => !filter[k] || filter[k] === r[k],
            )),
      ),
      results: data.results.filter(use),
    };
  }
  function filters() {
    const all = records().placements.concat(records().results);
    return (
      '<div class="row">' +
      [
        "product",
        "geo",
        "week",
        ...(page === "creatives" ? ["channel", "format", "campaign"] : []),
      ]
        .map((k) =>
          sel(
            "Filter by " + labels[k],
            [
              [
                "",
                "All " +
                  {
                    week: "weeks",
                    geo: "territories",
                    product: "products",
                    channel: "channels",
                    format: "formats",
                    campaign: "campaigns",
                  }[k],
              ],
              ...Array.from(
                new Set(all.map((r) => r[k]).filter(Boolean)),
              ).sort(),
            ],
            filter[k] || "",
            `Studio.filter('${k}',this.value)`,
          ),
        )
        .join("") +
      "</div>"
    );
  }
  function downloadRows(type, template = false) {
    const keys = fields[type],
      rows = template ? [] : subset()[type];
    csv(
      "Wetility-" + type + (template ? "-template" : demo ? "-example" : ""),
      [keys, ...rows.map((r) => keys.map((k) => r[k]))],
    );
  }
  function importButtons(type) {
    if (demo || !db.edit) return "";
    return `<div class="row gap">${button("Download template", "downloadRows('" + type + "',true)")}<label class="upload">Import CSV<input type="file" accept=".csv" onchange="Studio.importFile('${type}',this)" hidden></label><span class="small">Up to 2,000 new rows per file · ISO dates · preserve IDs as text</span></div>`;
  }
  function decodeCsv(s) {
    let quoted = false,
      val = "",
      row = [],
      rows = [];
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '"') {
        if (quoted && s[i + 1] === '"') {
          val += '"';
          i++;
        } else quoted = !quoted;
      } else if (!quoted && (c === "," || c === "\n")) {
        row.push(val);
        val = "";
        if (c === "\n") {
          if (row.some((v) => v)) rows.push(row);
          row = [];
        }
      } else if (c !== "\r") val += c;
    }
    if (quoted) throw Error("Check CSV quotation marks.");
    if (row.length || val) rows.push([...row, val]);
    return rows;
  }
  function ledger(type, rows) {
    const keys =
      type === "placements"
        ? [
            "week",
            "flight",
            "creative",
            "product",
            "geo",
            "channel",
            "placement",
            "spend",
            "impressions",
          ]
        : [
            "week",
            "product",
            "geo",
            "unit",
            "outcomes",
            "capacity",
            "complete",
          ];
    if (!rows.length)
      return note(
        "No matching records. Add one or open the example to explore.",
      );
    const data = records(),
      n = rows.length;
    if (viewIndex >= n) viewIndex = 0;
    const items = rows.slice(viewIndex, viewIndex + 30).map((r) => {
      let i = data[type].indexOf(r);
      const cells = keys.map((k) =>
        k === "creative"
          ? E(r.creative) + " · v" + E(r.version) + "<br>" + tag(r.format)
          : k === "placement"
            ? E(r.publisher) +
              " · " +
              E(r.placement) +
              "<br><span class='small'>" +
              E(r.detail) +
              " → " +
              E(r.route) +
              "</span>" +
              (r.reach
                ? "<br><span class=small>Frequency " +
                  md(r.impressions / r.reach) +
                  "×</span>"
                : "")
            : k === "spend"
              ? R(r.spend)
              : numbers.includes(k)
                ? num(r[k])
                : E(r[k]),
      );
      if (!demo && db.edit)
        cells.push(
          button("Edit", `start('${type}',${i})`, "link") +
            (type === "placements" ? button("Copy", `copy(${i})`, "link") : ""),
        );
      return cells;
    });
    return (
      table(
        [
          ...keys.map((k) => (k === "week" ? "Week" : labels[k])),
          ...(!demo && db.edit ? ["Actions"] : []),
        ],
        items,
      ) +
      `<div class="row gap">${viewIndex + 1}–${Math.min(viewIndex + 30, n)} of ${n} ${viewIndex ? button("Previous", "move(-30)") : ""}${n > viewIndex + 30 ? button("Next", "move(30)") : ""}</div>`
    );
  }

  function spendChart(rows) {
    if (!rows.length) return "";
    const groups = new Map();
    for (const r of rows) {
      const key = JSON.stringify([r.channel, r.format]);
      if (!groups.has(key))
        groups.set(key, {
          name: r.channel + " · " + r.format,
          spend: 0,
          impressions: 0,
          clicks: 0,
        });
      const g = groups.get(key);
      g.spend += r.spend;
      g.impressions += r.impressions;
      g.clicks =
        g.clicks === null || r.clicks === "" ? null : g.clicks + r.clicks;
    }
    const values = [...groups.values()].sort((a, b) => b.spend - a.spend);
    const total = values.reduce((s, v) => s + v.spend, 0);
    return card(
      "Spend by channel and format",
      "Compare the share of spend, cost per thousand impressions and click rate. A dash means the measure is unavailable.",
      values
        .map(
          (g) =>
            `<div class="mixBar"><b>${E(g.name)}</b><div class="barTrack"><i style="width:${100 * (ratio(g.spend, total) || 0)}%"></i></div><span>${R(g.spend)} · ${pct(ratio(g.spend, total))}</span><span>CPM ${R(ratio(1000 * g.spend, g.impressions))} · CTR ${pct(ratio(g.clicks, g.impressions))}</span></div>`,
        )
        .join(""),
    );
  }
  function weeklySignals() {
    const header = [
      "week",
      "provider",
      "metric",
      "scope",
      "daily_total",
      "as_of_utc",
    ];
    return [
      header,
      ...db.reports
        .filter((r) => r.id !== "windsor")
        .flatMap((r) =>
          r.days.map((d) => [
            r.week,
            r.id,
            db.providers.find((p) => p.id === r.id).measure,
            r.scope,
            d.count,
            r.at,
            d.date,
          ]),
        ),
    ].map((r, i) => (i ? r : [...r, "date"]));
  }
  function signalCard() {
    if (!db.reports.length) return "";
    return card(
      "Weekly source totals",
      "Each total covers its source account or configured view. Use it for reconciliation. A person may appear in several systems.",
      table(
        ["Week", "Source", "Measure", "Scope", "Total"],
        db.reports
          .slice()
          .sort((a, b) => b.week.localeCompare(a.week))
          .slice(0, 25)
          .map((r) => {
            const p = db.providers.find((p) => p.id === r.id);
            return [
              r.week,
              E(p.name),
              E(p.measure),
              E(r.scope) || "Configured view",
              r.id === "windsor"
                ? R(r.rows.reduce((sum, z) => sum + z.spend, 0))
                : num(r.days.reduce((sum, d) => sum + d.count, 0)),
            ];
          }),
      ),
      button("Export daily signals", "signals()"),
    );
  }

  function testLinks(rows) {
    if (demo) return "";
    const matches = [];
    const key = (r) =>
      JSON.stringify(
        [r.product, r.channel, r.creative, r.version].map((t) =>
          String(t).toLowerCase().trim(),
        ),
      );
    const byKey = new Map();
    for (const t of window.v5Tests || [])
      if (!byKey.has(key(t))) byKey.set(key(t), t);
    for (const r of rows) {
      const t = byKey.get(key(r));
      if (!t) continue;
      const pair = (x, y) =>
        pct(x) + " / " + (Number.isFinite(y) ? pct(y / 100) : "—");
      matches.push([
        E(r.flight) + " · " + E(r.week),
        E(t.creative) + " v" + E(t.version),
        '<a href="/portfolio?case=' +
          encodeURIComponent(t.key) +
          '">' +
          E(t.name) +
          "</a>" +
          (t.demo ? " · Example" : ""),
        pair(t.score.brand, r.recall),
        pair(t.score.usp, r.understanding),
        pair(t.score.trust, r.credibility),
        pct(t.score.fit),
      ]);
    }
    return matches.length
      ? card(
          "Pre-test versus placement",
          "Latest shared pre-test for the same product, channel, creative and version. Each pair shows research / observed delivery. Compare only equivalent survey questions and populations.",
          table(
            [
              "Flight",
              "Creative",
              "Scenario",
              "Recall",
              "Understanding",
              "Trust",
              "Qualified in test",
            ],
            matches,
          ),
        )
      : "";
  }
  // Posts from the content calendar with a creative: each channel is one placement to set up.
  const placed = (x) =>
    db.placements.some((r) =>
      ["creative", "version", "publisher"].every(
        (k) => r[k].toLowerCase() === x[k].toLowerCase(),
      ),
    );
  function calendarCard() {
    const posts = window.v5Posts || [];
    if (demo || !posts.length) return "";
    return card(
      "Creatives from the content calendar",
      "Every post with an uploaded creative. Set up a placement for each channel once it runs: the creative, dates and message are filled in, and you add territory, spend and delivery.",
      table(
        ["Post", "Goes live", "Creative", "File", "Placements"],
        posts.map((p, i) => [
          E(p.name) + "<br><span class=small>" + E(p.brand) + "</span>",
          E(p.date),
          p.places.length
            ? E(p.places[0].creative) + " · v" + E(p.places[0].version)
            : "—",
          `<a href="/creative/${encodeURIComponent(p.asset)}" target="_blank" rel="noopener">Open</a>`,
          p.places
            .map((x, j) =>
              placed(x)
                ? tag(x.publisher + " · recorded", "ok")
                : db.edit
                  ? button("Set up " + x.publisher, `place(${i},${j})`, "link")
                  : tag(x.publisher + " · not set up"),
            )
            .join(" ") || "Add a channel to the post",
        ]),
      ),
      '<a href="/content">Open the content calendar</a>',
    );
  }
  function creatives() {
    const head = top();
    if (!db || form) return head + (form ? editor() : "");
    const data = subset(),
      rows = data.placements,
      summary = dataset(data);
    const total = (k) => rows.reduce((s, r) => s + r[k], 0);
    return (
      head +
      `<div class="between">${filters()}<div class="row">${button("Export placements", "downloadRows('placements')")}${!demo && db.edit ? button("Add placement", "start('placements')", "primary") : ""}</div></div>` +
      grid(
        stat("Media spend", R(total("spend")), "Across selected weeks") +
          stat(
            "Creative versions",
            num(summary.series.length),
            "Tracked across channels",
          ) +
          stat(
            "Impressions",
            num(total("impressions")),
            "Includes repeated exposures",
          ) +
          stat(
            "Weekly placements",
            num(rows.length),
            "One row per flight and week",
          ),
      ) +
      calendarCard() +
      testLinks(rows) +
      spendChart(rows) +
      card(
        "Creative performance",
        "Compare like-for-like delivery. Reach is never added across placements. Clicks do not establish incremental sales.",
        summary.series.length
          ? table(
              [
                "Creative",
                "Format",
                "Channels",
                "Media spend",
                "Impressions",
                "CPM",
                "Click rate",
              ],
              summary.series.map((x) => [
                E(x.creative) + " · v" + E(x.version),
                tag(x.format),
                E([...x.channels].join(", ")),
                R(x.spend),
                num(x.impressions),
                R(ratio(1000 * x.spend, x.impressions)),
                pct(ratio(x.clicks, x.impressions)),
              ]),
            )
          : note(
              "Start with an ad version. Record each placement and its weekly spend, audience and delivery.",
            ),
      ) +
      card(
        "Placement register",
        "Use the same creative ID across media. Change its version when the format, role or message changes.",
        ledger("placements", rows) + importButtons("placements"),
      )
    );
  }

  function mix() {
    const head = top();
    if (!db || form) return head + (form ? editor() : "");
    const data = subset(),
      report = dataset(data);
    const where = report.issues.length
      ? note(
          "Review " +
            report.issues.length +
            " data checks before estimating effects. Exports retain missing values.",
          "warn",
        ) +
        table(
          ["Week", "Product", "Territory", "Review"],
          report.issues.slice(0, 24).map((row) => row.map(E)),
        )
      : note(
          report.panel.length
            ? "No structural warnings for this selection. Check sample size, confounding and holdout performance separately."
            : "Add weekly outcomes and placements to build the panel.",
        );
    return (
      head +
      `<div class="between">${filters()}<div class="row">${goLink("Test the mix", "analysis") + button("Export model inputs", "exportPanel()", "primary")}${button("Export checks", "checks()")}</div></div>` +
      card(
        "Marketing mix inputs",
        "One row per week, product and territory. Compare each outcome separately. Separate branded and generic search. Include zero-spend weeks to estimate baseline demand.",
        where +
          `<details class="gap" data-section="model"><summary>Preview weekly inputs · ${report.panel.length} rows</summary>${table(
            report.header.map(E),
            report.panel
              .slice(0, 15)
              .map((row) => row.map((v) => (v === "" ? "—" : E(v)))),
          )}</details>
  <p class="small gap">Blank cells mean unknown. Missing channels become zero only for confirmed weeks. Spend is in rand. Use the placement export for creative and flight details. Use Marketing mix modelling to test weekly response patterns, then validate with controlled experiments.</p>`,
      ) +
      card(
        "Verified outcomes and controls",
        "Use completed outcomes from one authoritative source per market. Include capacity, pricing, promotions and a demand indicator independent of the campaign.",
        ledger("results", data.results) + importButtons("results"),
        '<div class="row">' +
          button("Export outcomes", "downloadRows('results')") +
          (!demo && db.edit
            ? button("Add market result", "start('results')", "primary")
            : "") +
          "</div>",
      )
    );
  }
  function connectors() {
    const head = top();
    if (!db) return head;
    if (!reportWeek) {
      const s = today();
      reportWeek = offset(s, -7 - ((new Date(s).getUTCDay() + 6) % 7));
    }
    const configs = db.providers
      .map((p) => {
        const last = db.reports.find((x) => x.id === p.id);
        return `<section class="card"><div class="between"><h2>${E(p.name)}</h2>${tag(p.missing.length ? "Setup needed" : last?.file ? "From a file, not pulled" : last ? "Report available" : "Not tested yet", p.missing.length || !last || last.file ? "warn" : "ok")}</div>
   <p class="gap">${E(p.measure)}</p><p class="small gap">${last ? (last.file ? "Loaded from a file · pulled " : "Last pull ") + E(last.at.slice(0, 16).replace("T", " ")) + " UTC · week " + E(last.week) : "No report yet"}</p>
   <details class="gap" data-section="settings-${p.id}"><summary>Server settings</summary><p class="small gap">Configure these variables on the staging service. Keep credentials out of the browser.</p>${p.keys.map((k) => '<div class="var">' + E(k) + " · " + (p.missing.includes(k) ? "missing" : "set") + "</div>").join("")}
   <p class="small gap">${E({ windsor: "Use facebook, google_ads or tiktok and ZAR billing. Verify account currencies before use.", freshsales: "Use a restricted deal view and its numeric ID.", zuper: "Use the region prefix and one job category. Requires GraphQL access.", amplitude: "Optional AMPLITUDE_REGION=EU. Match the project timezone to South Africa.", respond: "Use a test workspace. New contacts are distinct from messages." }[p.id])}</p></details>
   ${db.admin && !p.missing.length ? '<div class="gap">' + button("Pull week", `sync('${p.id}')`, "primary") + "</div>" : ""}</section>`;
      })
      .join("");
    const report = db.reports[current];
    let preview = "";
    if (report) {
      const selected = db.providers.find((p) => p.id === report.id),
        choices = db.reports.map((r, i) => [
          i,
          r.week +
            " · " +
            db.providers.find((p) => p.id === r.id).name +
            " · " +
            r.scope,
        ]);
      const link = (n) =>
        db.edit ? button("Map placement", `map(${n})`, "link") : "View only";
      const total = report.days.reduce((s, d) => s + d.count, 0);
      preview = card(
        "Source reports",
        "Review the reporting scope and timezone. Repeating a pull refreshes its report. Existing register entries stay unchanged until you review them.",
        sel(
          "Source report",
          choices,
          current,
          "Studio.selectReport(+this.value)",
        ) +
          '<p class="gap">' +
          E(selected.measure) +
          " · " +
          E(report.at.slice(0, 16).replace("T", " ")) +
          " UTC</p>" +
          (report.id === "windsor"
            ? table(
                [
                  "Campaign ID",
                  "Placement",
                  "Spend",
                  "Impressions",
                  "Clicks",
                  "Register",
                ],
                report.rows.slice(0, 100).map((r, i) => {
                  const linked = db.placements.find(
                    (p) => p.week === report.week && p.external === r.key,
                  );
                  return [
                    E(r.campaign),
                    E(r.placement || r.channel),
                    R(r.spend),
                    num(r.impressions),
                    num(r.clicks),
                    linked
                      ? button(
                          linked.spend !== r.spend ||
                            linked.impressions !== r.impressions ||
                            linked.clicks !== r.clicks
                            ? "Review change"
                            : "Linked",
                          `map(${i})`,
                          "link",
                        )
                      : link(i),
                  ];
                }),
              ) +
              `<p class="small gap">Showing the ${Math.min(100, report.rows.length)} highest-spend rows of ${report.rows.length}. Verify region, placement and campaign before saving.</p>` +
              button("Export all ad rows", "exportAds()")
            : table(
                ["Day", E(selected.name)],
                report.days
                  .map((d) => [E(d.date), num(d.count)])
                  .concat([["Total", num(total)]]),
              ) +
              (db.edit && report.id === "zuper"
                ? button("Review as market outcome", "useJobs()")
                : "")),
      );
    }
    return (
      head +
      card(
        "Read-only connections",
        "Choose a completed Monday–Sunday week. Use scoped test credentials. Each pull keeps aggregate results and delivery identifiers. Names, messages and customer records are discarded.",
        `<label class="weekPick">Reporting week<input type="date" value="${E(reportWeek)}" onchange="Studio.week(this.value)"></label>${db.edit ? '<div class="row gap"><label class="upload">Load reports from a file<input type="file" accept=".json" onchange="Studio.loadReports(this)" hidden></label><span class="small">For weeks already pulled elsewhere, while a source has no key here.</span></div>' : ""}`,
      ) +
      `<div class="studioSources">${configs}</div>` +
      signalCard() +
      preview
    );
  }
  function reset() {
    error = "";
    form = null;
    filter = {};
    viewIndex = 0;
    current = 0;
  }
  return {
    creatives,
    mix,
    analysis() {
      if (!db) return top();
      return AnalysisView.analysis(db);
    },
    connectors,
    leave() {
      if (form && !confirm("Discard the unsaved record?")) return false;
      reset();
      return true;
    },
    reload() {
      if (form && !confirm("Discard the unsaved record and reload?")) return;
      reset();
      request();
    },
    example() {
      if (form) return;
      reset();
      demo = !demo;
      render();
    },
    async linkAsset(initial) {
      demo = false;
      reset();
      if (!db) await request();
      nav("creatives");
      if (db?.edit) start("placements", -1, initial);
      else toast("Editor access is required to add a placement.");
    },
    async linkPost(post, j) {
      const x = post.places[j];
      if (!x) throw Error("Add a channel to this post first.");
      demo = false;
      if (!db) await request();
      if (db && placed(x)) {
        nav("creatives");
        toast("This placement is already recorded.");
      } else await this.linkAsset(x);
    },
    place(i, j) {
      start("placements", -1, window.v5Posts[i].places[j]);
    },
    shared() {
      demo = false;
    },
    start,
    cancel() {
      form = null;
      render();
    },
    move(n) {
      viewIndex += n;
      render();
    },
    filter(k, v) {
      filter[k] = v;
      viewIndex = 0;
      render();
    },
    copy(i) {
      const r = db.placements[i];
      start("placements", -1, {
        ...r,
        week: offset(r.week, 7),
        spend: "",
        impressions: "",
        reach: "",
        spots: "",
        clicks: "",
        source: "",
      });
    },
    async submit(el) {
      const { type, index } = form;
      try {
        const row = Measure.clean(type, Object.fromEntries(new FormData(el)));
        await request(
          index < 0
            ? { action: "add", type, rows: [row] }
            : { action: "update", type, row, key: uid(type, db[type][index]) },
        );
        if (error && $("recordError")) $("recordError").textContent = error;
      } catch (e) {
        $("recordError").textContent = e.message;
      }
    },
    remove() {
      const { type, index } = form;
      if (confirm("Remove this shared record? This affects all users."))
        request({ action: "remove", type, key: uid(type, db[type][index]) });
    },
    downloadRows,
    async importFile(type, input) {
      const file = input.files[0];
      input.value = "";
      if (!file) return;
      try {
        if (file.size > 1800000) throw Error("Select a smaller file.");
        const [header, ...rows] = decodeCsv(
          (await file.text()).replace(/^\uFEFF/, ""),
        );
        if (!header || header.join(",") !== fields[type].join(","))
          throw Error("Use the template headers in order.");
        const data = rows.map((row, i) => {
          try {
            if (row.length !== header.length) throw Error("Column count");
            return Measure.clean(
              type,
              Object.fromEntries(header.map((k, i) => [k, row[i]])),
            );
          } catch (e) {
            throw Error("Row " + (i + 2) + " · " + e.message);
          }
        });
        if (confirm("Add " + data.length + " records to the shared register?"))
          request({ action: "add", type, rows: data });
      } catch (e) {
        $("studioError").textContent = e.message;
      }
    },
    exportPanel() {
      const x = dataset(subset());
      csv("Wetility-MMM" + (demo ? "-example" : ""), [x.header, ...x.panel]);
    },
    checks() {
      csv("Wetility-quality-checks", [
        ["week", "product", "geo", "check"],
        ...dataset(subset()).issues,
      ]);
    },
    week(v) {
      reportWeek = v;
    },
    sync(id) {
      if (!monday(reportWeek)) return toast("Select a Monday.");
      const p = db.providers.find((p) => p.id === id),
        done = db.reports.find((r) => r.id === id && r.week === reportWeek);
      if (
        done &&
        !confirm(
          `${p.name} already has figures for the week of ${reportWeek}, from ${done.at.slice(0, 10)}. Pull again only if they may have changed: it uses new API calls.`,
        )
      )
        return;
      current = 0;
      request({ action: "sync", id, week: reportWeek });
    },
    async loadReports(input) {
      const file = input.files[0];
      input.value = "";
      if (!file) return;
      try {
        if (file.size > 1800000) throw Error("Select a smaller file.");
        let reports;
        try {
          reports = JSON.parse(await file.text()).reports;
        } catch {}
        if (!Array.isArray(reports) || !reports.length)
          throw Error("This file is not a set of V5 source reports.");
        if (
          !confirm(
            "Load " +
              reports.length +
              " source reports for the team? Reports for the same source and week are replaced.",
          )
        )
          return;
        current = 0;
        request({ action: "load", reports, name: file.name });
      } catch (e) {
        $("studioError").textContent = e.message;
      }
    },
    selectReport(n) {
      current = n;
      render();
    },
    signals() {
      csv("Wetility-daily-signals", weeklySignals());
    },
    exportAds() {
      let keys = [
        "key",
        "channel",
        "campaign",
        "placement",
        "spend",
        "impressions",
        "clicks",
      ];
      const r = db.reports[current];
      csv("Windsor-" + r.week, [
        ["week", ...keys],
        ...r.rows.map((z) => [r.week, ...keys.map((k) => z[k])]),
      ]);
    },
    map(i) {
      const r = db.reports[current],
        a = r.rows[i],
        index = db.placements.findIndex(
          (p) => p.external === a.key && p.week === r.week,
        );
      if (!db.edit) return;
      nav("creatives");
      start("placements", index, {
        week: r.week,
        channel: a.channel,
        campaign: a.campaign,
        external: a.key,
        placement: a.placement,
        start: r.week,
        end: offset(r.week, 6),
      });
      Object.assign(form.row, {
        spend: a.spend,
        impressions: a.impressions,
        clicks: a.clicks,
        source: "Windsor.ai · " + r.at,
      });
      render();
    },
    useJobs() {
      const x = db.reports[current];
      if (
        !confirm(
          "Does this category cover one product and territory with one completed job per outcome? Verify before saving.",
        )
      )
        return;
      nav("mix");
      start("results", -1, {
        week: x.week,
        outcomes: x.days.reduce((s, d) => s + d.count, 0),
        unit: "Completed jobs",
        source: "Zuper · " + x.at,
      });
    },
  };
})();
