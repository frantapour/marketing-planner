"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  pfSolve,
  newPeriod,
  productTemplate,
  stressCases,
  v4Check,
} = require("./model");
const createPreview = require("./preview");

function single() {
  const b = newPeriod(true);
  const p = b.list[0];
  Object.assign(b, { list: [p], budget: 1e6, reserve: 0 });
  Object.assign(p, {
    market: 1000,
    capacity: 500,
    booked: 0,
    minutes: 0,
    maturity: 100,
    goal: 80,
    value: 1000,
    cost: 0,
    limit: 200,
  });
  p.channels = [
    {
      ...p.channels[0],
      price: 10,
      volume: 100,
      base: 50,
      premium: 100,
      overlap: 0,
      q: 100,
      s: 100,
      f: 100,
      inc: 100,
    },
  ];
  return b;
}
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, a + " != " + b);
test("six distinct outcomes share a budget and sales capacity", () => {
  const b = newPeriod(true),
    r = pfSolve(b);
  assert.deepEqual(r.issues, []);
  assert.equal(new Set(b.list.map((p) => p.unit)).size, 6);
  assert.ok(r.spend > 0 && r.spend + b.reserve <= b.budget + 1e-6);
  close(r.hours, b.hours);
  for (const row of r.all) {
    assert.ok(row.out <= row.p.capacity - row.p.booked + 1e-6);
    assert.ok(row.out + row.deferred <= row.p.market + 1e-6);
  }
});
test("target mode prices the second band and shows the required funding gap", () => {
  const b = single();
  Object.assign(b, { mode: "target", budget: 800 });
  const r = pfSolve(b);
  close(r.attain, 1);
  close(r.spend, 1100);
  close(r.balance, -300);
  close(r.net, 78900);
  b.mode = "value";
  close(pfSolve(b).all[0].out, 65);
});
test("existing bookings constrain this month, eventual completions consume the market", () => {
  const b = single(),
    p = b.list[0];
  p.booked = 490;
  close(pfSolve(b).all[0].out, 10);
  p.booked = 0;
  p.market = 32;
  p.maturity = 50;
  const row = pfSolve(b).all[0];
  close(row.out, 16);
  close(row.deferred, 16);
});
test("target mode protects the same achievable fraction across products", () => {
  const b = single(),
    p = b.list[0];
  b.mode = "target";
  p.minutes = 60;
  b.hours = 80;
  b.list.push({ ...structuredClone(p), name: "Second product" });
  const r = pfSolve(b);
  close(r.attain, 0.5);
  for (const row of r.all) close(row.out, 40);
});
test("duplicate demand costs money and incremental cost limits reject expensive tiers", () => {
  const b = single(),
    p = b.list[0],
    c = p.channels[0];
  c.overlap = 50;
  c.inc = 50;
  p.limit = 45;
  let r = pfSolve(b);
  close(r.all[0].out, 25);
  close(r.all[0].lift, 12.5);
  close(r.spend, 500);
  p.limit = 39;
  close(pfSolve(b).spend, 0);
  p.limit = 500;
  p.cost = p.value;
  close(pfSolve(b).spend, 0);
});
test("incomplete custom offers and impossible bookings are flagged", () => {
  const b = single();
  b.list[0].booked = 501;
  assert.ok(pfSolve(b).issues.length);
  b.list = [productTemplate(6)];
  assert.ok(pfSolve(b).issues.length);
});
test("stress scenarios leave the plan intact and invalid backups fail", () => {
  const b = newPeriod(true),
    original = structuredClone(b);
  for (const [, scenario] of stressCases(b))
    assert.deepEqual(pfSolve(scenario).issues, []);
  assert.deepEqual(b, original);
  const x = { month: "2027-03", periods: { "2027-03": b } };
  v4Check(x);
  b.list[0].channels[0].q = 101;
  assert.throws(() => v4Check(x));
});
test("staging requires credentials, rejects writes to its page and has no production data routes", async (t) => {
  assert.throws(() => createPreview(""));
  const secret = require("node:crypto").randomBytes(24).toString("hex");
  const server = createPreview(secret);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const url = "http://127.0.0.1:" + server.address().port;
  const headers = {
    Authorization:
      "Basic " + Buffer.from("planner:" + secret).toString("base64"),
  };
  assert.equal(await (await fetch(url + "/healthz")).text(), "ok");
  assert.equal((await fetch(url)).status, 401);
  assert.equal((await fetch(url + "/api/data", { headers })).status, 404);
  assert.equal((await fetch(url, { headers, method: "POST" })).status, 405);
  const page = await fetch(url + "/portfolio", { headers });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Use test data only/);
});
test("a single product can maximise profitable volume instead of contribution", () => {
  const b = single(),
    p = b.list[0],
    c = p.channels[0];
  Object.assign(b, { budget: 100, hours: 10 });
  Object.assign(p, { minutes: 60, value: 100, limit: 100 });
  Object.assign(c, { base: 100, price: 10, inc: 20 });
  p.channels.push({ ...c, price: 20, inc: 100 });
  const value = pfSolve(b),
    volume = pfSolve({ ...b, mode: "volume" });
  close(value.all[0].out, 5);
  close(volume.all[0].out, 10);
  close(volume.net, 100);
  assert.ok(value.net > volume.net);
  assert.throws(() => pfSolve({ ...newPeriod(true), mode: "volume" }));
});
require("./measurement.test");
require("./response.test");
