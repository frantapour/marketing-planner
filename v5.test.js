"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict");
const {
  newPeriod,
  pfSolve,
  qualify,
  pretest,
  audience,
} = require("./portfolio/model");
const { analyse, example } = require("./portfolio/response");
const { api, validate } = require("./v5");
const one = () => {
  const b = newPeriod(true);
  b.list.length = 1;
  Object.assign(b, { budget: 1600000, hours: 10000 });
  Object.assign(b.list[0], { capacity: 10000, matrix: true, pool: 100000 });
  b.list[0].channels.forEach((c, j) =>
    Object.assign(c, {
      pairs: j ? [50] : [],
      freq: 2,
      reach: 40000,
      repeat: 75,
    }),
  );
  return b;
};
test("deduplicates people, caps reach, separates repeat exposure and duplicate replies", () => {
  const b = one(),
    p = b.list[0],
    v = p.channels.map((c) => c.volume);
  const m = audience(p, v);
  assert.equal(m.unique, 60000);
  assert.equal(m.impressions, 160000);
  assert.equal(m.rows[1].loss, 37.5);
  assert.equal(audience(p, [0, v[1]]).rows[1].loss, 0);
  p.pool = 42000;
  assert.equal(audience(p, v).unique, 42000);
  p.pool = 100000;
  p.channels[1].pairs[0] = 0;
  const a = pfSolve(b);
  assert.equal(a.issues.length, 0);
  p.channels[1].pairs[0] = 100;
  const x = pfSolve(b);
  assert.equal(x.issues.length, 0);
  assert.ok(x.spend < a.spend);
  assert.ok(x.all[0].out < a.all[0].out);
  p.channels[0].enabled = false;
  assert.equal(pfSolve(b).all[0].audience.rows[1].loss, 0);
  p.channels[0].enabled = true;
  p.channels[1].pairs[0] = 101;
  assert.ok(pfSolve(b).issues.length);
});
test("the five gates conserve leads and replace the manual rate exactly once", () => {
  const b = one(),
    c = b.list[0].channels[0];
  c.screening = true;
  c.gates = Array.from({ length: 5 }, (_, i) => ({
    label: "Gate " + i,
    pass: i ? 100 : 80,
    later: 25,
  }));
  assert.deepEqual(qualify(c, 200).steps[0], {
    entered: 200,
    passed: 160,
    wait: 10,
    lost: 30,
  });
  assert.equal(pfSolve(b).all[0].channels[0].c.q, 80);
  c.gates[4].pass = 0;
  assert.equal(pfSolve(b).all[0].channels[0].qty, 0);
  c.gates[1].pass = 104;
  assert.ok(pfSolve(b).issues.length);
});
test("creative tests report uncertainty and require a separate pilot before changing costs", () => {
  const b = one(),
    c = b.list[0].channels[0];
  const t = {
    sample: 200,
    stop: 160,
    hold: 140,
    act: 80,
    fit: 60,
    brand: 120,
    trust: 80,
    usp: 90,
    id: "Variant A",
  };
  c.tests = [t, { ...t, id: "Variant B" }];
  const r = pretest(t);
  assert.ok(r.low < 0.3 && r.high > 0.3);
  assert.equal(pretest({ ...t, act: 150 }), null);
  assert.equal(pfSolve(b).all[0].channels[0].c.price, c.price);
  c.useTest = "A";
  assert.ok(pfSolve(b).issues.length);
  Object.assign(t, { cost: 30000, responses: 150, proof: "Field test 1" });
  assert.equal(pfSolve(b).all[0].channels[0].c.price, 200);
  assert.ok(validate("2027-03", b).total <= b.budget);
});
test("market mix search stays within bounds and is withheld for weak evidence", () => {
  const data = example(),
    x = analyse(data, "2026-12-22"),
    total = x.channels.reduce((s, c) => s + 4 * c.weekly, 0);
  const a = x.optimise(total, 25);
  assert.ok(Math.abs(a.detail.reduce((s, c) => s + c.to, 0) - total) < 1e-6);
  assert.ok(a.delta > 0);
  assert.ok(
    a.detail.every(
      (c) =>
        c.to <= c.upper + 1e-6 &&
        c.to >= c.lower - 1e-6 &&
        c.curve.length === 5,
    ),
  );
  assert.equal(x.optimise(total, 0).delta, 0);
  assert.ok(x.optimise(total * 2, 25).error);
  data.results.pop();
  assert.equal(analyse(data, "2026-12-22").optimise, undefined);
});
test("snapshots reject stale sources, viewers and finance writes", async () => {
  const docs = { "initiatives/sun": { rev: 1, data: { name: "Solar" } } },
    plan = one();
  const inputs = { name: "Test", month: "2027-03", plan };
  const handle = api({
    store: { docs },
    put: (p, data) => (docs[p] = { data }),
    body: async () => inputs,
    json: (_, code) => code,
  });
  const post = (role) =>
    handle(
      { method: "POST", headers: { "x-planner-request": "scenario" } },
      null,
      "test",
      role,
    );
  for (const role of ["finance", "viewer"]) assert.equal(await post(role), 403);
  const p = plan.list[0];
  Object.assign(p, { originId: "sun", originRev: 0 });
  assert.equal(await post("editor"), 409);
  p.originRev = 1;
  assert.equal(await post("editor"), 201);
  p.originMediaId = "area";
  p.originMediaRev = 2;
  assert.equal(await post("admin"), 409);
  assert.equal(docs["initiatives/sun"].rev, 1);
});
test(
  "isolated staging boots without live seed and keeps the existing measurement register",
  { timeout: 15000 },
  async (t) => {
    const fs = require("node:fs"),
      os = require("node:os"),
      path = require("node:path");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "test-planner-"));
    const password = require("node:crypto").randomBytes(32).toString("hex");
    const register = JSON.stringify({
      version: 17,
      placements: [],
      results: [],
      reports: [],
    });
    fs.writeFileSync(path.join(dir, "measurement-v1.json"), register);
    const port = await new Promise((resolve) => {
      const s = require("node:net")
        .createServer()
        .listen(0, "127.0.0.1", () => {
          const port = s.address().port;
          s.close(() => resolve(port));
        });
    });
    const child = require("node:child_process").spawn(
      process.execPath,
      [path.join(__dirname, "server.js")],
      {
        env: {
          V5_STAGING: "1",
          SESSION_SECRET: password,
          STAGING_PASSWORD: password,
          ADMIN_EMAILS: "owner@example.com",
          SETUP_CODE: password,
          DATA_DIR: dir,
          PORT: String(port),
        },
        stdio: ["ignore", "pipe", "inherit"],
      },
    );
    t.after(async () => {
      if (child.exitCode === null) {
        const done = require("node:events").once(child, "exit");
        child.kill();
        await done;
      }
      fs.rmSync(dir, { recursive: true, force: true });
    });
    await new Promise((resolve, reject) => {
      child.on("exit", () => reject(Error("Server unavailable")));
      child.stdout.on("data", (x) => {
        if (String(x).includes("planner on port")) resolve();
      });
    });
    const get = (route, opt) => fetch("http://127.0.0.1:" + port + route, opt);
    assert.equal((await get("/healthz")).status, 200);
    assert.equal((await get("/api/v5")).status, 401);
    const auth = await get("/login", {
      method: "POST",
      redirect: "manual",
      body: new URLSearchParams({ email: "planner", password }),
    });
    const options = {
      headers: { cookie: auth.headers.get("set-cookie").split(";")[0] },
    };
    const catalog = await (await get("/api/v5", options)).json();
    assert.equal(catalog.role, "editor");
    assert.deepEqual(
      catalog.initiatives.map((i) => i.id),
      ["v5-solar"],
    );
    assert.equal(
      (await (await get("/api/measurement", options)).json()).version,
      17,
    );
    assert.match(await (await get("/", options)).text(), /Model this month/);
    assert.match(
      await (await get("/portfolio", options)).text(),
      /Save shared scenario/,
    );
    assert.equal(
      fs.readFileSync(path.join(dir, "measurement-v1.json"), "utf8"),
      register,
    );
    // Load files: an editor sees what was loaded, by name; plan data stays with admins.
    assert.match(await (await get("/load", options)).text(), /"Audience guide"/);
    const post = (route, data) =>
      get(route, {
        method: "POST",
        headers: { ...options.headers, "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
    const sheets = {
      Calendar: [
        ["Date", "Brand", "Headline"],
        ["2027-01-20", "Wetility", "A post"],
      ],
    };
    const load = (extra) =>
      post("/api/content/load", { sheets, ...extra }).then((r) => r.json());
    assert.equal((await load()).applied, false);
    assert.deepEqual((await (await get("/api/loads", options)).json()).loads, []);
    await load({ apply: true, name: "January.xlsx" });
    const { loads } = await (await get("/api/loads", options)).json();
    assert.deepEqual(
      loads.map((l) => [l.name, l.result]),
      [["January.xlsx", "1 new, 0 changed posts"]],
    );
    assert.equal((await load()).counts.same, 1);
    assert.equal((await post("/api/history/import", { items: [] })).status, 403);
  },
);

const checkInputs = require("./portfolio/readiness");
const evidence = require("./portfolio/evidence");
test("readiness identifies the field and route, treats zero as data and omits inactive routes", () => {
  const b = one(),
    p = b.list[0],
    c = p.channels[1];
  assert.equal(checkInputs(b).complete, true);
  b.hours = null;
  c.route = " ";
  c.overlap = null;
  assert.deepEqual(
    checkInputs(b).gaps.map((g) => g.key),
    ["hours", "route"],
  );
  b.hours = 0;
  c.enabled = false;
  assert.equal(checkInputs(b).complete, true);
  b.reserve = b.budget + 1;
  assert.equal(checkInputs(b).gaps[0].key, "reserve");
  assert.throws(() => validate("2027-03", b));
});
test("checks only active gate, overlap and pilot inputs and prevents an incomplete share", () => {
  const b = one(),
    c = b.list[0].channels[0];
  c.gates = Array.from({ length: 5 }, (_, i) => ({
    label: "Test " + i,
    pass: 90,
    later: i === 4 ? null : 20,
  }));
  c.screening = true;
  c.q = null;
  assert.equal(checkInputs(b).gaps[0].key, "later");
  c.gates[4].later = 0;
  c.tests = [{}, {}];
  assert.equal(checkInputs(b).canModel, true);
  assert.equal(checkInputs(b).complete, false);
  assert.throws(() => validate("2027-03", b));
  c.useTest = "A";
  assert.equal(checkInputs(b).canModel, false);
  assert.ok(checkInputs(b).gaps.some((g) => g.key === "proof"));
});
test("checks question totals, offer comparisons and distinct matched cohorts", () => {
  const b = one(),
    p = b.list[0];
  p.offer = {
    before: 3000,
    residual: 500,
    fee: 2000,
    once: 0,
    sample: 100,
    like: 60,
    reject: 20,
    source: "Survey 2026",
    alternative: "Grid",
  };
  assert.equal(evidence.customer(p.offer).year, 6000);
  assert.equal(evidence.customer(p.offer).neutral, 0.2);
  assert.ok(checkInputs(b).complete);
  p.offer.reject = 41;
  assert.equal(checkInputs(b).gaps[0].key, "reject");
  p.offer.reject = 20;
  const x = {
    owner: "Analyst",
    decision: "Retest",
    raw: 100,
    unique: 90,
    pass: 45,
    won: 9,
    done: 8,
    ref: "A",
    from: "2024-10-01",
    to: "2024-12-31",
    source: "CRM",
    flight: "F1",
    spend: 8000,
  };
  assert.equal(evidence.journey(x).s, 20);
  assert.equal(evidence.journey(x).cac, 1000);
  p.channels.forEach((c) => (c.cohort = { ...x }));
  assert.equal(checkInputs(b).gaps[0].key, "ref");
  p.channels[1].cohort.ref = "B";
  assert.equal(checkInputs(b).complete, true);
  p.channels[0].cohort.done = 11;
  assert.equal(checkInputs(b).gaps[0].key, "done");
});
test("displaced margin affects allocation and requires a basis", () => {
  const b = one(),
    p = b.list[0];
  assert.ok(pfSolve(b).spend > 0);
  p.displace = true;
  p.lostMargin = p.value;
  assert.equal(checkInputs(b).gaps[0].key, "lossBasis");
  p.lossBasis = "Counterfactual test";
  assert.equal(pfSolve(b).spend, 0);
});
test("a controlled channel test changes the mix, preserves the baseline and rejects invalid trials", () => {
  const x = analyse(example(), "2026-12-22");
  const budget = x.channels.reduce((s, c) => s + c.weekly * 4, 0),
    raw = x.optimise(budget);
  const trial = {
    index: 0,
    control: 100000,
    treatment: 160000,
    lift: 3,
    source: "Controlled test",
  };
  const a = x.optimise(budget, 25, trial);
  assert.equal(a.referenceTotal, raw.referenceTotal);
  assert.ok(
    Math.abs(a.calibration.predicted * a.calibration.factor - 3) < 1e-6,
  );
  assert.notEqual(a.detail[0].to, raw.detail[0].to);
  assert.ok(Math.abs(a.detail.reduce((s, v) => s + v.to, 0) - budget) < 1e-5);
  assert.deepEqual(x.optimise(budget), raw);
  for (const change of [
    { index: 9 },
    { source: "" },
    { control: 1 },
    { treatment: 1000 },
    { lift: -1 },
    { lift: 999999 },
  ])
    assert.equal(x.optimise(budget, 25, { ...trial, ...change }).error, true);
});

test("every page uses the one shared header, navigation and stylesheet", () => {
  const fs = require("node:fs"),
    path = require("node:path");
  const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
  const { fill, NAV, ADMIN } = require("./ui/shell");
  const me = { name: "<b>Ann</b>", role: "admin" };
  for (const name of ["index", "media", "people", "history", "content", "audience", "companion", "load"]) {
    const source = read(`public/${name}.html`);
    assert.doesNotMatch(source, /--ink:|<header/, name + " sets its own frame");
    const page = fill(source, "budgets", me, "V5");
    assert.equal(page.match(/<header/g).length, 1, name);
    assert.doesNotMatch(page, /APP_HEAD|<b>Ann/, name);
    assert.equal(page.match(/ aria-current="page">Budgets</g).length, 1, name);
  }
  assert.doesNotMatch(read("portfolio/style.css"), /--ink:/);
  const editor = fill("<!--APP_HEADER-->", "media", { ...me, role: "editor" });
  assert.doesNotMatch(editor, /\/history/);
  // Each planner and portfolio address in the navigation is a view that page knows.
  const planner = read("public/index.html"),
    screen = read("portfolio/screen.js");
  for (const [, pages] of [...NAV, ADMIN])
    for (const [id, , href] of pages) {
      if (href.startsWith("/?tab=")) assert.match(planner, new RegExp("\\b" + id + ":\\['"));
      if (href.startsWith("/portfolio")) assert.match(screen, new RegExp("\\n  " + id + ": \\["));
    }
});

test("help guides point at real pages and only offer what the person may do", () => {
  const { fill, NAV, ADMIN } = require("./ui/shell");
  const { GUIDES, NEED, TERMS, guidesFor } = require("./ui/guides");
  const pages = (groups) => groups.flatMap(([, list]) => list.map(([id]) => id));
  assert.equal(new Set(GUIDES.map((g) => g.id)).size, GUIDES.length);
  assert.equal(GUIDES[0].id, "tour");
  for (const g of GUIDES) {
    const reach = pages(g.need === "admin" ? [...NAV, ADMIN] : NAV);
    for (const s of g.steps) {
      assert.ok(reach.includes(s.page), g.id + " uses unknown page " + s.page);
      assert.ok(s.at && s.title && s.text, g.id + " has an incomplete step");
    }
    for (const x of [g, ...g.steps]) assert.ok(!x.need || NEED[x.need], g.id + " has unknown access");
  }
  // Each explained status is one the portfolio really shows.
  assert.ok(TERMS.every((t) => t.length === 2 && t[1]));
  const statuses = require("node:fs").readFileSync(require("node:path").join(__dirname, "portfolio/screen.js"), "utf8");
  for (const [word] of TERMS) if (word.startsWith("Status: ")) assert.ok(statuses.includes('"' + word.slice(8) + '"'), word);
  const ids = (role) => guidesFor(role).map((g) => g.id);
  assert.deepEqual(ids("admin"), GUIDES.map((g) => g.id));
  for (const id of ["share-scenario", "new-initiative", "close-month", "add-person"]) assert.ok(!ids("viewer").includes(id), id);
  assert.ok(ids("finance").includes("close-month") && !ids("finance").includes("new-initiative"));
  assert.ok(!ids("editor").includes("add-person"));
  const viewer = fill("<!--APP_HEADER-->", "media", { name: "Ann", role: "viewer" });
  const data = JSON.parse(viewer.match(/id="helpdata">(.*?)<\/script>/)[1]);
  assert.deepEqual(data.guides.map((g) => g.id), ids("viewer"));
  assert.ok(!data.pages.people && data.pages.multi.href);
  // Sign-in pages and the offline preview have no help.
  assert.doesNotMatch(fill("<!--APP_HEADER-->", "", null), /helpdata/);
});
