"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  http = require("node:http");
const {
  clean,
  validate,
  dataset,
  marginal,
  uid,
  offset,
} = require("./measurement");
const { inventory, pull, checkConnections } = require("./providers");
const registry = require("./registry");
const week = "2025-01-06";
const base = { week, product: "Solar", geo: "Gauteng", source: "Test" };
const p = clean("placements", {
  ...base,
  flight: "G1",
  creative: "A",
  version: "1",
  message: "Backup",
  role: "Trust",
  format: "Video",
  campaign: "Summer",
  channel: "Paid social",
  publisher: "Instagram",
  placement: "Reels",
  route: "App",
  start: week,
  end: "2025-01-12",
  spend: 100,
  impressions: 1000,
});
const k = clean("results", {
  ...base,
  unit: "Installations",
  outcomes: 2,
  capacity: 10,
  price: 1000,
  promotion: 0,
  demand: 100,
  population: 10000,
  complete: "Yes",
});
test("benchmark tranche requires 18 incremental completions for R124250", () => {
  assert.equal(marginal(124250, 19.69, 7000, 9500).needed, 18);
  assert.equal(marginal(0, 0, 10, 100), null);
});
test("weekly channel totals never duplicate one outcome across placements", () => {
  const { panel, header, series } = dataset({
    placements: [
      p,
      { ...p, flight: "G2", placement: "Feed", spend: 250 },
      { ...p, flight: "G3", channel: "Radio" },
    ],
    results: [k],
  });
  assert.equal(panel.length, 1);
  assert.equal(panel[0][header.indexOf("paid social_spend_zar")], 350);
  assert.equal(panel[0][header.indexOf("outcomes")], 2);
  assert.equal(series[0].clicks, null);
  assert.equal(series[0].channels.size, 2);
});
test("zero activity requires coverage confirmation and missing weeks remain flagged", () => {
  const x = dataset({
    placements: [p],
    results: [
      k,
      { ...k, week: offset(week, 14), complete: "No" },
      { ...k, week: offset(week, 21) },
    ],
  });
  const i = x.header.indexOf("paid social_spend_zar");
  assert.equal(x.panel[1][i], "");
  assert.equal(x.panel[2][i], 0);
  assert.ok(x.issues.some((z) => z[3].includes("Gap")));
});
test("reject duplicate facts, duplicate ad delivery, invalid weeks and reach", () => {
  assert.throws(() => validate({ placements: [p, p], results: [] }));
  assert.throws(() => validate({ placements: [], results: [k, k] }));
  assert.throws(() =>
    validate({
      placements: [
        { ...p, external: "A" },
        { ...p, flight: "G2", external: "a" },
      ],
      results: [],
    }),
  );
  assert.throws(() => clean("placements", { ...p, week: offset(week, 1) }));
  assert.throws(() => clean("placements", { ...p, reach: 1200 }));
});
const env = {
  FRESHSALES_DOMAIN: "demo",
  FRESHSALES_VIEW_ID: "42",
  FRESHSALES_API_KEY: "private",
  ZUPER_REGION: "us-west-1c",
  ZUPER_CATEGORY_UID: "uid",
  ZUPER_API_KEY: "private",
  AMPLITUDE_API_KEY: "private",
  AMPLITUDE_SECRET_KEY: "secret",
  AMPLITUDE_EVENT: "Application",
  RESPOND_API_TOKEN: "private",
  WINDSOR_API_KEY: "private",
  WINDSOR_NETWORK: "facebook",
  WINDSOR_CURRENCY: "ZAR",
};
const mock = (x) => new Response(JSON.stringify(x));
const date = "2025-01-05T23:00:00Z";
test("Freshsales aggregates across pages with deduplication at South African midnight", async () => {
  let i = 0;
  const r = await pull("freshsales", week, env, async (u, o) => {
    assert.equal(u.pathname, "/crm/sales/api/deals/view/42");
    assert.equal(o.headers.Authorization, "Token token=private");
    return mock({
      deals: [
        { id: 1, created_at: date, email: "private" },
        { id: ++i, created_at: date },
      ],
      meta: { total_pages: 2 },
    });
  });
  assert.equal(i, 2);
  assert.equal(r.days[0].count, 2);
  assert.ok(!JSON.stringify(r).includes("private"));
});
test("Zuper counts first completed status per job in the configured category", async () => {
  const r = await pull("zuper", week, env, async (u, o) => {
    assert.equal(u.pathname, "/api/zuperql");
    assert.equal(JSON.parse(o.body).variables.category, "uid");
    const j = {
      id: "job",
      current_status: { status_name: "Closed", status_type: "CLOSED" },
      status_history: [
        { status_type: "COMPLETED", created_at: date },
        { status_type: "COMPLETED", created_at: "2025-01-07T08:00:00Z" },
      ],
    };
    // Approved after completion still counts; in rework or cancelled does not.
    const moved = {
      ...j,
      id: "moved",
      current_status: { status_name: "Approved", status_type: "NEW" },
    };
    const rework = {
      ...j,
      id: "rework",
      current_status: {
        status_name: "Compl Inst.-Rework Needed",
        status_type: "NEW",
      },
    };
    const cancelled = {
      ...j,
      id: "cancelled",
      current_status: { status_name: "Cancelled", status_type: "CANCELED" },
    };
    return mock({
      data: { jobs: { nodes: [j, j, moved, rework, cancelled], page_info: { has_next_page: false } } },
    });
  });
  assert.equal(r.days[0].count, 2);
  assert.equal(r.days[1].count, 0);
});
test("Amplitude totals preserve zeros and use project residency", async () => {
  const r = await pull(
    "amplitude",
    week,
    { ...env, AMPLITUDE_REGION: "EU" },
    async (u, o) => {
      assert.equal(u.hostname, "analytics.eu.amplitude.com");
      assert.equal(u.searchParams.get("m"), "totals");
      return mock({
        data: {
          series: [[1, 0, 2, 0, 3, 0, 4]],
          xValues: Array.from({ length: 7 }, (_, i) => offset(week, i)),
        },
      });
    },
  );
  assert.equal(r.days[6].count, 4);
  assert.equal(r.days[1].count, 0);
});
test("respond.io uses read-only pagination and drops identity fields", async () => {
  let i = 0;
  const r = await pull("respond", week, env, async (u, o) => {
    assert.equal(u.pathname, "/v2/contact/list");
    assert.equal(o.headers.Authorization, "Bearer private");
    if (i === 0) {
      const sent = JSON.parse(o.body);
      assert.equal(sent.search, "");
      assert.match(sent.filter.$and[0].value.from, /^\d{4}-\d\d-\d\d 00:00$/);
    }
    return mock({
      items: [{ id: ++i, created_at: Date.parse(date), email: "private" }],
      pagination: {
        next:
          i === 1 ? "https://api.respond.io/v2/contact/list?cursorId=1" : null,
      },
    });
  });
  assert.equal(r.days[0].count, 2);
  assert.ok(!JSON.stringify(r).includes("private"));
});
test("Windsor keeps placement granularity and combines days in the same week", async () => {
  const r = await pull("windsor", week, env, async (u) => {
    assert.ok(u.searchParams.get("fields").includes("platform_position"));
    const z = {
      account_id: "1",
      ad_id: "13",
      campaign_id: "14",
      date: week,
      spend: "3.50",
      impressions: 24,
      clicks: 1,
      publisher_platform: "instagram",
      platform_position: "reels",
    };
    return mock({
      data: [
        z,
        { ...z, date: offset(week, 1) },
        { ...z, platform_position: "feed" },
      ],
    });
  });
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0].spend, 7);
  assert.equal(r.rows[0].impressions, 48);
});
test("provider setup and errors never return secrets", async () => {
  assert.ok(!JSON.stringify(inventory(env)).includes("private"));
  await assert.rejects(
    pull("windsor", week, env, () => {
      throw Error("private");
    }),
    /No usable response/,
  );
  await assert.rejects(
    pull("freshsales", week, { ...env, FRESHSALES_DOMAIN: "wrong.invalid" }),
    /host/,
  );
  await assert.rejects(pull("respond", week, {}), /variables/);
});
test("connection check reports each source without leaking keys", async () => {
  const lines = [];
  await checkConnections(
    week,
    { ...env, RESPOND_API_TOKEN: "" },
    async () => new Response("private", { status: 401 }),
    (l) => lines.push(l),
  );
  assert.equal(lines.length, 5);
  assert.match(lines[0], /Freshsales: FAILED: .*401/);
  assert.match(lines[4], /missing RESPOND_API_TOKEN/);
  assert.doesNotMatch(lines.join(), /private|secret/);
  lines.length = 0;
  let calls = 0;
  await checkConnections(
    week + " amplitude",
    env,
    async () => (calls++, new Response("", { status: 403 })),
    (l) => lines.push(l),
  );
  assert.equal(calls, 1);
  assert.match(lines.join(), /^Connection check, week [\d-]+, Amplitude: FAILED/);
  lines.length = 0;
  let sent;
  await checkConnections(
    week + " respond",
    { RESPOND_API_TOKEN: ' "Bearer private" \n' },
    async (u, o) => {
      sent = o.headers.Authorization;
      return new Response('{"message":"Unauthorized"}', { status: 401 });
    },
    (l) => lines.push(l),
  );
  assert.equal(sent, "Bearer private");
  assert.match(lines[0], /Reason given: Unauthorized\. RESPOND_API_TOKEN: 7 characters, extra/);
  assert.doesNotMatch(lines[0], /private/);
});
test("shared registry enforces roles, stale write detection, atomic imports and repeatable pulls", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "test-register-"));
  const api = registry(dir, env, async () =>
    mock({ items: [], pagination: {} }),
  );
  let role = "viewer";
  const server = http.createServer((req, res) => api(req, res, role));
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  t.after(() => {
    server.close();
    server.closeAllConnections();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const send = (body) =>
    fetch(
      "http://127.0.0.1:" + server.address().port + "/api/measurement",
      body
        ? {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-planner-request": "measure",
            },
            body: JSON.stringify(body),
          }
        : {},
    );
  const add = { action: "add", type: "placements", version: 0, rows: [p] };
  assert.equal((await send(add)).status, 403);
  role = "editor";
  assert.equal((await send({ ...add, rows: [p, p] })).status, 400);
  assert.equal((await send(add)).status, 200);
  assert.equal((await send(add)).status, 409);
  const sync = { action: "sync", version: 1, id: "respond", week };
  assert.equal((await send(sync)).status, 403);
  role = "admin";
  assert.equal((await send(sync)).status, 200);
  assert.equal((await send({ ...sync, version: 2 })).status, 200);
  const db = await (await send()).json();
  assert.equal(db.reports.length, 1);
  // Reports from a file: checked, stripped of unknown fields, and one per source and week.
  role = "editor";
  const file = { ...db.reports[0], days: db.reports[0].days.map((d, i) => ({ ...d, count: i, name: "x" })), email: "x" };
  const load = (reports, version = 3) => send({ action: "load", version, reports });
  for (const wrong of [
    { ...file, week: "2026-12-08" },
    { ...file, days: file.days.slice(1) },
    { ...file, id: "constructor" },
    { ...file, days: file.days.map((d) => ({ ...d, count: -1 })) },
    { ...file, scope: "<img>" },
  ])
    assert.equal((await load([file, wrong])).status, 400);
  role = "viewer";
  assert.equal((await load([file])).status, 403);
  role = "editor";
  const after = await (await load([file])).json();
  assert.equal(after.reports.length, 1);
  assert.equal(after.reports[0].days[6].count, 6);
  assert.doesNotMatch(JSON.stringify(after.reports), /email|name/);
  role = "admin";
  assert.equal(db.placements.length, 1);
  assert.equal(
    (
      await send({
        action: "remove",
        version: 4,
        type: "placements",
        key: uid("placements", p),
      })
    ).status,
    200,
  );
});
test("a finished pull is kept when someone saves while it runs", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "test-register-"));
  let calls = 0,
    during;
  const api = registry(dir, env, async () => {
    calls++;
    during = await send({ action: "add", type: "placements", version: 0, rows: [p] });
    return mock({ items: [], pagination: {} });
  });
  const server = http.createServer((req, res) => api(req, res, "admin"));
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  t.after(() => {
    server.close();
    server.closeAllConnections();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const send = (body) =>
    fetch("http://127.0.0.1:" + server.address().port + "/api/measurement", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-planner-request": "measure",
      },
      body: JSON.stringify(body),
    });
  const r = await send({ action: "sync", version: 0, id: "respond", week });
  assert.equal(r.status, 200);
  assert.equal(during.status, 200);
  const db = await r.json();
  assert.equal(calls, 1);
  assert.equal(db.reports.length, 1);
  assert.equal(db.placements.length, 1);
  assert.equal(db.version, 2);
});
