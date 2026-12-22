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
  },
);
