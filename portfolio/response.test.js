"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { analyse, example, markets } = require("./response");
const date = "2026-12-22";
const sum = (a) => a.reduce((s, x) => s + x, 0);
test("product and territory are modelled separately without double counting placement rows", () => {
  const m = example();
  const data = {
    placements: m.placements.map((p) => ({
      ...p,
      product: "Solar",
      geo: "East",
    })),
    results: m.results.map((r) => ({ ...r, product: "Solar", geo: "East" })),
  };
  data.results.push(
    { ...data.results[0], geo: "West" },
    { ...data.results[0], product: "Water" },
  );
  const groups = markets(data);
  assert.equal(groups.length, 3);
  const focus = groups.find((x) => x.placements.length);
  assert.equal(focus.results.length, 120);
  assert.equal(focus.placements.length, 360);
  const x = analyse(focus, date);
  assert.equal(x.rows.length, 120);
  assert.equal(x.rows[0].y, m.results[0].outcomes);
});
test("synthetic case selects carryover without training on the final 12 outcomes", () => {
  const m = example(),
    a = analyse(m, date);
  assert.equal(a.validation.passed, true);
  assert.equal(a.validation.history.length, 12);
  assert.equal(a.validation.decay, 0.35);
  assert.ok(a.validation.score < a.validation.baseScore);
  for (const r of m.results.slice(-12)) r.outcomes = 1;
  const b = analyse(m, date);
  assert.equal(a.validation.decay, b.validation.decay);
  assert.equal(a.validation.scale, b.validation.scale);
  assert.deepEqual(
    a.validation.history.map((r) => r.slice(2)),
    b.validation.history.map((r) => r.slice(2)),
  );
  assert.equal(b.validation.passed, false);
  assert.equal(b.compare, undefined);
});
test("holdout error uses three non-overlapping four-week windows", () => {
  const x = analyse(example(), date);
  const h = x.validation.history;
  const errors = [0, 4, 8].map((i) =>
    Math.abs(sum(h.slice(i, i + 4).map((z) => z[1] - z[2]))),
  );
  assert.ok(Math.abs(x.validation.blockError - sum(errors) / 3) < 1e-8);
  assert.ok(x.moves[0].change < x.validation.blockError);
});
test("transfers preserve spend and stay inside the observed range", () => {
  const x = analyse(example(), date);
  x.moves.forEach((m, i) => {
    assert.equal(x.compare(i, 0).delta, 0);
    for (const amount of [m.amount, m.upper]) {
      const r = x.compare(i, amount);
      assert.ok(Math.abs(sum(r.changed) * 4 - r.total) < 1e-7);
      for (const [j, v] of r.changed.entries())
        assert.ok(
          v >= x.channels[j].min - 1e-7 && v <= x.channels[j].max + 1e-7,
        );
    }
    assert.throws(() => x.compare(i, -1));
    assert.throws(() => x.compare(i, m.upper + 1));
  });
});
test("incomplete, conflicting and indistinguishable series stop the model", () => {
  const cases = [
    (m) => m.results.splice(45, 1),
    (m) => (m.results[45].demand = ""),
    (m) => (m.results[45].complete = "No"),
    (m) => (m.results[45].capacity = 0),
    (m) => (m.results[45].unit = "Different unit"),
    (m) => m.results.push(m.results[10]),
    (m) =>
      m.placements.forEach((p, i) => {
        if (i % 3 === 1) p.spend = m.placements[i - 1].spend;
      }),
    (m) => m.results.splice(0, 20),
    (m) =>
      m.placements.forEach((p) => {
        if (p.channel === "Radio") p.spend = 5000;
      }),
  ];
  for (const edit of cases) {
    const m = example();
    edit(m);
    const r = analyse(m, date);
    assert.ok(r.issues.length);
    assert.equal(r.validation, undefined);
    assert.equal(r.compare, undefined);
  }
});
test("open weeks do not affect fitting or the four-week budget", () => {
  const m = example();
  const a = analyse(m, date);
  m.results.push({ ...m.results.at(-1), week: "2026-12-21", outcomes: 0 });
  m.placements.push({ ...m.placements[0], week: "2026-12-21", spend: 1e7 });
  const b = analyse(m, date);
  assert.deepEqual(a.validation, b.validation);
  assert.deepEqual(a.moves, b.moves);
  assert.ok(b.warnings.length);
});
test("comparison respects delivery capacity and leaves original history intact", () => {
  const m = example();
  m.results.at(-1).capacity = m.results.at(-1).outcomes;
  const before = structuredClone(m);
  const a = analyse(m, date);
  assert.ok(a.validation.passed);
  for (const v of a.compare(0, a.moves[0].amount).test)
    assert.ok(v <= m.results.at(-1).capacity);
  assert.deepEqual(m, before);
});
