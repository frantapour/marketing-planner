"use strict";
// Descriptive weekly response model. Does not alter recorded data or operational plans.
const ResponseModel = (() => {
  const sum = (xs) => xs.reduce((a, b) => a + b, 0),
    mean = (xs) => sum(xs) / xs.length;
  const span = (xs) => Math.max(...xs) - Math.min(...xs);
  const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
  const id = (r) =>
    JSON.stringify([r.product.toLowerCase(), r.geo.toLowerCase()]);
  const keys = ["population", "price", "promotion", "capacity", "demand"];
  const next = (week, n) =>
    new Date(Date.parse(week) + n * 604800000).toISOString().slice(0, 10);
  function markets(data) {
    const map = new Map();
    for (const r of [...data.results, ...data.placements]) {
      if (!map.has(id(r)))
        map.set(id(r), {
          key: id(r),
          product: r.product,
          geo: r.geo,
          placements: [],
          results: [],
        });
      map
        .get(id(r))
        [Object.hasOwn(r, "flight") ? "placements" : "results"].push(r);
    }
    return [...map.values()].sort((a, b) => a.key.localeCompare(b.key));
  }
  function prepare(market, today) {
    const issues = [],
      warnings = [],
      rows = [],
      buckets = new Map(),
      mediaNames = new Set();
    const incomplete = new Set(),
      closed = (w) => next(w, 1) <= today;
    for (const r of market.results) {
      if (!closed(r.week)) {
        incomplete.add(r.week);
        continue;
      }
      if (buckets.has(r.week))
        issues.push("Duplicate outcome for " + r.week + ".");
      buckets.set(r.week, { ...r, amounts: new Map() });
    }
    for (const p of market.placements) {
      if (!closed(p.week)) {
        incomplete.add(p.week);
        continue;
      }
      const name = p.channel.toLowerCase().trim();
      if (p.spend > 0) mediaNames.add(name);
      const r = buckets.get(p.week);
      if (!r) {
        issues.push("Enter an outcome for " + p.week + ".");
        continue;
      }
      r.amounts.set(name, (r.amounts.get(name) || 0) + p.spend);
    }
    if (incomplete.size)
      warnings.push("Excluded " + incomplete.size + " open or future weeks.");
    const names = [...mediaNames].sort(),
      weeks = [...buckets.keys()].sort();
    if (weeks.length < 104)
      issues.push(
        "Add " +
          (104 - weeks.length) +
          " more complete weeks to reach this pilot’s 104-week minimum.",
      );
    if (names.length < 2)
      issues.push(
        "Record spend on at least two channels to compare a reallocation.",
      );
    if (names.length > 8)
      issues.push(
        "Group placements into eight or fewer comparable channels before fitting.",
      );
    let i = 0;
    for (const week of weeks) {
      const r = buckets.get(week);
      if (i && week !== next(weeks[i - 1], 1))
        issues.push(
          "Complete the gap before " + week + ". Include weeks with no media.",
        );
      if (r.complete !== "Yes")
        issues.push("Confirm all media for " + week + ".");
      if (keys.some((k) => !Number.isFinite(r[k])))
        issues.push("Add the missing business controls for " + week + ".");
      if (r.outcomes > r.capacity || r.outcomes > r.population)
        issues.push(
          "Reconcile outcomes with capacity and population for " + week + ".",
        );
      if (r.unit !== buckets.get(weeks[0]).unit)
        issues.push("Use one outcome definition throughout the series.");
      const phase = (2 * Math.PI * i) / 52.18;
      rows.push({
        week,
        y: r.outcomes,
        limit: Math.min(r.capacity, r.population),
        controls: [
          ...keys.map((k) => r[k]),
          i,
          Math.sin(phase),
          Math.cos(phase),
        ],
        spend: names.map((n) => r.amounts.get(n) || 0),
      });
      i++;
    }
    const train = rows.slice(0, -24);
    if (weeks.length >= 104 && names.length <= 8) {
      if (span(train.map((r) => r.y)) === 0)
        issues.push("Outcomes have no variation in training.");
      if (!sum(rows.slice(-12).map((r) => r.y)))
        issues.push("The final 12 weeks have no outcomes to validate against.");
      const cols = names.map((n, j) => train.map((r) => r.spend[j]));
      cols.forEach((v, j) => {
        if (v.filter((x) => x > 0).length < 8 || new Set(v).size < 4)
          issues.push(
            names[j] +
              " needs spend in at least eight training weeks and four distinct levels.",
          );
        for (let k = 0; k < j; k++)
          if (Math.abs(correlation(v, cols[k])) >= 0.95)
            issues.push(
              names[j] +
                " and " +
                names[k] +
                " move together. Separate their timing or combine them.",
            );
      });
      if (next(weeks.at(-1), 5) < today)
        warnings.push(
          "History ends over four weeks ago. This is a historical comparison.",
        );
    }
    return {
      issues: [...new Set(issues)],
      warnings,
      rows,
      names,
      unit: market.results.find((r) => closed(r.week))?.unit || "Outcomes",
    };
  }
  function correlation(x, y) {
    const a = mean(x),
      b = mean(y),
      u = x.map((v) => v - a),
      v = y.map((z) => z - b);
    return dot(u, v) / Math.sqrt(dot(u, u) * dot(v, v)) || 0;
  }
  // Standardise on the fitting window only, penalise slopes, leave the intercept free.
  function fit(rows, n, decay, scale) {
    const nc = rows[0].controls.length,
      count = scale ? rows[0].spend.length : 0;
    const half = Array.from(
      { length: count },
      (_, j) =>
        scale *
        mean(
          rows
            .slice(0, n)
            .map((r) => r.spend[j])
            .filter((v) => v > 0),
        ),
    );
    let stock = half.map(() => 0);
    function transform(r, last) {
      const memory = half.map(
        (_, j) => decay * last[j] + (1 - decay) * r.spend[j],
      );
      return {
        memory,
        features: r.controls.concat(memory.map((a, j) => a / (a + half[j]))),
      };
    }
    const matrix = rows.slice(0, n).map((r) => {
      const x = transform(r, stock);
      stock = x.memory;
      return x.features;
    });
    const cols = matrix[0].map((_, j) => {
      const xs = matrix.map((r) => r[j]),
        m = mean(xs),
        sd = Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
      const standardise = (x) => (sd > 1e-8 ? (x - m) / sd : 0);
      return { z: xs.map(standardise), standardise };
    });
    const y = rows.slice(0, n).map((r) => r.y),
      intercept = mean(y),
      resid = y.map((v) => v - intercept),
      beta = cols.map(() => 0);
    for (let pass = 0; pass < 500; pass++) {
      let change = 0;
      cols.forEach(({ z }, j) => {
        const xx = dot(z, z),
          estimate = (dot(z, resid) + xx * beta[j]) / (xx + 0.05 * n);
        const value = j < nc ? estimate : Math.max(0, estimate),
          delta = value - beta[j];
        change = Math.max(change, Math.abs(delta));
        beta[j] = value;
        for (let i = 0; i < n; i++) resid[i] -= delta * z[i];
      });
      if (change < 1e-7) break;
    }
    const predict = (future, calibration = null) => {
      let last = stock,
        anchor = stock;
      return future.map((r) => {
        const x = transform(r, last);
        last = x.memory;
        if (calibration) {
          const base = transform(
            { spend: calibration.reference, controls: r.controls },
            anchor,
          );
          anchor = base.memory;
          const k = nc + calibration.index;
          x.features[k] =
            base.features[k] +
            calibration.factor * (x.features[k] - base.features[k]);
        }
        const raw =
          intercept +
          dot(
            beta,
            cols.map((c, j) => c.standardise(x.features[j])),
          );
        return Math.max(0, Math.min(raw, r.limit));
      });
    };
    return { predict, decay, scale };
  }
  const error = (actual, pred) =>
    sum(actual.map((y, i) => Math.abs(y - pred[i])));
  function analyse(market, today) {
    const info = prepare(market, today),
      { rows, names } = info;
    if (info.issues.length) return info;
    const hold = rows.slice(-12),
      n = rows.length - 12,
      selection = rows.slice(-24, -12);
    const options = [];
    for (const decay of [0, 0.35, 0.7])
      for (const scale of [0.5, 1, 2]) {
        const fitted = fit(rows, n - 12, decay, scale);
        options.push({
          decay,
          scale,
          loss: error(
            selection.map((r) => r.y),
            fitted.predict(selection),
          ),
        });
      }
    const { decay, scale } = options.sort((a, b) => a.loss - b.loss)[0];
    const actual = hold.map((r) => r.y),
      baseline = fit(rows, n, 0, 0).predict(hold),
      pred = fit(rows, n, decay, scale).predict(hold);
    const level = mean(rows.slice(n - 4, n).map((r) => r.y)),
      flat = hold.map((r) => Math.min(level, r.limit));
    const wape = (ys) => error(actual, ys) / sum(actual);
    const score = wape(pred),
      baseScore = wape(baseline),
      flatScore = wape(flat);
    const passed =
      score < 0.95 * Math.min(baseScore, flatScore) && score <= 0.25;
    const validation = {
      blockError: mean(
        [0, 4, 8].map((i) =>
          Math.abs(sum(actual.slice(i, i + 4)) - sum(pred.slice(i, i + 4))),
        ),
      ),
      score,
      baseScore,
      flatScore,
      passed,
      decay,
      scale,
      history: hold.map((r, i) => [r.week, r.y, pred[i], baseline[i], flat[i]]),
    };
    if (!passed) return { ...info, validation };
    const model = fit(rows, rows.length, decay, scale);
    const recent = rows.slice(-4);
    const channels = names.map((name, j) => {
      const x = rows.map((r) => r.spend[j]);
      return {
        name,
        min: Math.min(...x),
        max: Math.max(...x),
        weekly: mean(recent.map((r) => r.spend[j])),
      };
    });
    const forward = channels.map((c) => c.weekly);
    function run(spend, calibration = null) {
      const last = rows.at(-1);
      return model.predict(
        Array.from({ length: 4 }, (_, i) => {
          const t = rows.length + i,
            angle = (2 * Math.PI * t) / 52.18;
          return {
            spend,
            limit: last.limit,
            controls: last.controls
              .slice(0, keys.length)
              .concat(t, Math.sin(angle), Math.cos(angle)),
          };
        }),
        calibration,
      );
    }
    const reference = run(forward);
    const moves = [];
    for (let i = 0; i < channels.length; i++)
      for (let j = 0; j < channels.length; j++) {
        if (i === j) continue;
        const upper = Math.floor(
          4 *
            Math.min(
              forward[i] - channels[i].min,
              channels[j].max - forward[j],
            ),
        );
        if (upper < 1) continue;
        const amount = Math.max(
          1,
          Math.floor(Math.min(upper, forward[i] * 0.4)),
        );
        const moved = forward.slice();
        moved[i] -= amount / 4;
        moved[j] += amount / 4;
        moves.push({
          i,
          j,
          upper,
          amount,
          change: sum(run(moved)) - sum(reference),
        });
      }
    moves.sort((a, b) => b.change - a.change);
    const compare = (index, amount) => {
      const m = moves[index];
      if (!m || !Number.isFinite(amount) || amount < 0 || amount > m.upper)
        throw Error("Stay within the observed weekly spend range.");
      const changed = forward.slice();
      changed[m.i] -= amount / 4;
      changed[m.j] += amount / 4;
      const test = run(changed);
      return {
        amount,
        changed,
        reference,
        test,
        total: sum(forward) * 4,
        delta: sum(test) - sum(reference),
      };
    };
    // Same four-week flight as the manual comparison. Spend is level by week.
    // Bounds combine the observed range with a user-selected change limit.
    function optimise(budget, limit = 25, trial = null) {
      let calibration = null;
      if (trial) {
        const { index, control, treatment, lift, source } = trial,
          c = channels[index];
        if (
          !Number.isInteger(index) ||
          !c ||
          ![control, treatment, lift].every(Number.isFinite) ||
          control < c.min * 4 ||
          treatment > c.max * 4 ||
          control >= treatment ||
          lift < 0 ||
          !source?.trim()
        )
          return {
            error: true,
            reason:
              "Choose a channel and source. Use a higher treatment spend, both totals within its historical range, and a non-negative lift. Investigate negative tests before planning.",
          };
        const at = (cost) =>
          run(forward.map((v, j) => (j === index ? cost / 4 : v)));
        const a = at(control),
          b = at(treatment),
          predicted = sum(b) - sum(a);
        if (
          predicted < 0.01 ||
          [...a, ...b].some((x) => x >= rows.at(-1).limit - 1e-6 || x <= 0)
        )
          return {
            error: true,
            reason:
              "Test contrast is negligible or capacity limited. Choose a different comparison.",
          };
        calibration = {
          index,
          reference: forward,
          predicted,
          factor: lift / predicted,
        };
        const adjusted = (cost) =>
          run(
            forward.map((v, j) => (j === index ? cost / 4 : v)),
            calibration,
          );
        if (
          Math.abs(sum(adjusted(treatment)) - sum(adjusted(control)) - lift) >
          0.001
        )
          return {
            error: true,
            reason:
              "The supplied lift conflicts with capacity or outcome bounds. Check the scope of the test.",
          };
      }
      if (
        !Number.isFinite(limit) ||
        limit < 0 ||
        limit > 100 ||
        !Number.isFinite(budget) ||
        budget < 0
      )
        throw Error("Check the budget and movement limit.");
      const lo = channels.map((c) =>
        Math.max(c.min, c.weekly * (1 - limit / 100)),
      );
      const hi = channels.map((c) =>
        Math.min(c.max, c.weekly * (1 + limit / 100)),
      );
      const min = sum(lo) * 4,
        max = sum(hi) * 4;
      if (budget < min - 1e-6 || budget > max + 1e-6)
        return { min, max, error: true };
      const x = forward.slice(),
        score = (v) => sum(run(v, calibration));
      let gap = budget / 4 - sum(x);
      const direction = Math.sign(gap);
      const bounds = direction > 0 ? hi : lo,
        room = x.map((v, i) => Math.abs(bounds[i] - v));
      if (Math.abs(gap) > 1e-7)
        room.forEach((v, i) => (x[i] += (gap * v) / sum(room)));
      // Coordinate exchange over diminishing steps. Never take a worse move.
      let best = score(x);
      for (let step = Math.max(1, budget / 40); step > 0.02; step /= 2) {
        for (let pass = 0; pass < 50; pass++) {
          let next = null;
          for (let i = 0; i < x.length; i++)
            for (let j = 0; j < x.length; j++) {
              if (i === j) continue;
              const shift = Math.min(step, x[i] - lo[i], hi[j] - x[j]);
              if (shift < 0.001) continue;
              const t = x.slice();
              t[i] -= shift;
              t[j] += shift;
              const s = score(t);
              if (s > best + 1e-8) {
                next = t;
                best = s;
              }
            }
          if (!next) break;
          x.splice(0, x.length, ...next);
        }
      }
      const referenceTotal = sum(reference),
        delta = best - referenceTotal;
      const detail = x.map((v, i) => {
        const curve = [0, 0.25, 0.5, 0.75, 1].map((f) => {
          const t = x.slice();
          t[i] = lo[i] + f * (hi[i] - lo[i]);
          return [t[i] * 4, score(t)];
        });
        const dec = Math.min(v - channels[i].min, Math.max(1, v * 0.05)),
          t = x.slice();
        t[i] -= dec;
        return {
          curve,
          from: 4 * forward[i],
          to: 4 * v,
          lower: 4 * lo[i],
          upper: 4 * hi[i],
          marginal: dec > 1e-6 ? ((best - score(t)) * 1000) / (4 * dec) : null,
        };
      });
      return {
        detail,
        calibration,
        unadjusted: sum(run(x)),
        referenceTotal,
        budget,
        total: best,
        delta,
        min,
        max,
        baseline: sum(forward) * 4,
      };
    }
    return { ...info, validation, channels, moves, compare, optimise };
  }
  // Separate from the user's register. Synthetic series exercises seasonal, lag and saturation effects.
  function example() {
    let state = 209;
    const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
    const market = {
      product: "Solar subscription",
      geo: "Tshwane",
      key: "synthetic",
      results: [],
      placements: [],
    };
    const names = ["Generic search", "Paid social", "Radio"],
      stock = [0, 0, 0];
    for (let t = 0; t < 120; t++) {
      const week = next("2024-09-02", t),
        price = 1600 + 100 * Math.floor(t / 30),
        promotion = +(random() > 0.84),
        demand = Math.round(88 + 24 * random());
      const a = names.map((n, j) => {
        const spend =
          Math.round(
            ((0.14 + random() * 1.7) * [44000, 32000, 24000][j]) / 100,
          ) * 100;
        market.placements.push({
          week,
          channel: n,
          spend,
          flight: "demo-" + j,
        });
        stock[j] = 0.35 * stock[j] + 0.65 * spend;
        return (
          ([33, 18, 6][j] * stock[j]) / (stock[j] + [44000, 32000, 24000][j])
        );
      });
      const outcomes = Math.round(
        16 +
          sum(a) +
          4 * Math.sin((t * 2 * Math.PI) / 52.18) +
          promotion * 5 +
          0.21 * (demand - 100) -
          0.006 * (price - 1600) +
          3 * (random() - 0.5),
      );
      market.results.push({
        week,
        price,
        promotion,
        demand,
        population: 30000,
        capacity: 80,
        outcomes,
        unit: "Installed homes",
        complete: "Yes",
      });
    }
    return market;
  }
  return { analyse, markets, example };
})();
if (typeof module !== "undefined") module.exports = ResponseModel;
