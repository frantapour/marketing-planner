"use strict";
const Measure = (() => {
  const check = (ok, message) => {
    if (!ok) {
      const e = new Error(message);
      e.safe = true;
      throw e;
    }
  };
  const iso = (s) =>
    typeof s === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s;
  const monday = (s) => iso(s) && new Date(s).getUTCDay() === 1;
  const offset = (s, n) =>
    new Date(Date.parse(s) + 86400000 * n).toISOString().slice(0, 10);
  const key = (...a) =>
    JSON.stringify(a.map((v) => String(v).trim().toLowerCase()));
  const dims = ["week", "product", "geo"];
  const fields = {
    placements: [
      ...dims,
      "flight",
      "creative",
      "version",
      "format",
      "message",
      "role",
      "campaign",
      "channel",
      "publisher",
      "placement",
      "route",
      "start",
      "end",
      "detail",
      "external",
      "spend",
      "impressions",
      "reach",
      "clicks",
      "spots",
      "recall",
      "understanding",
      "credibility",
      "source",
    ],
    results: [
      ...dims,
      "unit",
      "outcomes",
      "population",
      "price",
      "promotion",
      "capacity",
      "demand",
      "source",
      "complete",
    ],
  };
  const numbers = [
    "spend",
    "impressions",
    "reach",
    "clicks",
    "spots",
    "recall",
    "understanding",
    "credibility",
    "outcomes",
    "population",
    "price",
    "promotion",
    "capacity",
    "demand",
  ];
  const optional = [
    "detail",
    "external",
    "reach",
    "clicks",
    "spots",
    "recall",
    "understanding",
    "credibility",
    "price",
    "promotion",
    "capacity",
    "demand",
  ];
  const group = (r) => key(...dims.map((k) => r[k]));
  const uid = (type, r) =>
    type === "results" ? group(r) : key(r.week, r.flight);
  function clean(type, row) {
    check(
      Object.hasOwn(fields, type) && row && typeof row === "object",
      "Choose an available record.",
    );
    let out = {};
    for (let k of fields[type]) {
      const v = String(row[k] ?? "").trim();
      check(
        v || optional.includes(k),
        "Enter " + k + ". Use zero only for measured zeros.",
      );
      check(
        v.length <= 200 && !/[\x00-\x1f]/.test(v),
        "Shorten " + k + " or remove control characters.",
      );
      if (numbers.includes(k) && v) {
        const n = Number(v);
        check(Number.isFinite(n) && n >= 0 && n <= 1e12, "Check " + k + ".");
        if (
          ![
            "price",
            "spend",
            "recall",
            "understanding",
            "credibility",
            "demand",
          ].includes(k)
        )
          check(Number.isInteger(n), "Enter a whole number for " + k + ".");
        if (["recall", "understanding", "credibility"].includes(k))
          check(n <= 100, "Test percentages cannot exceed 100.");
        out[k] = n;
      } else out[k] = v;
    }
    check(monday(out.week), "Choose a Monday for the week starting date.");
    if (type === "placements") {
      check(
        iso(out.start) &&
          iso(out.end) &&
          out.start <= out.end &&
          out.start <= offset(out.week, 6) &&
          out.end >= out.week,
        "The flight must overlap the selected week.",
      );
      check(
        out.reach === "" || out.reach <= out.impressions,
        "Reach cannot exceed impressions.",
      );
      check(
        out.impressions || !out.spend || out.spots,
        "Enter impressions or verified spots for paid media.",
      );
    } else {
      check(
        out.population > 0 && ["Yes", "No"].includes(out.complete),
        "Enter population and confirm media coverage.",
      );
      check(
        out.promotion === "" || out.promotion <= 1,
        "Promotion must be 0 or 1.",
      );
    }
    return out;
  }
  function validate(db) {
    const assets = new Map(),
      external = new Set(),
      flights = new Map(),
      units = new Map();
    for (const type of Object.keys(fields)) {
      const seen = new Set();
      for (const r of db[type]) {
        const k = uid(type, r);
        check(
          !seen.has(k),
          "Duplicate week and " +
            (type === "placements"
              ? "flight. Edit the existing entry."
              : "market outcome. Record each KPI once."),
        );
        seen.add(k);
        function consistent(bucket, id, values, error) {
          const val = key(...values);
          check(!bucket.has(id) || bucket.get(id) === val, error);
          bucket.set(id, val);
        }
        if (type === "results") {
          consistent(
            units,
            key(r.product),
            [r.unit],
            "Use the same KPI unit for each product.",
          );
          continue;
        }
        consistent(
          assets,
          key(r.creative, r.version),
          [r.format, r.message, r.role],
          "Change the version when the creative, role or format changes.",
        );
        consistent(
          flights,
          key(r.flight),
          [
            r.product,
            r.geo,
            r.creative,
            r.version,
            r.campaign,
            r.channel,
            r.publisher,
            r.placement,
            r.route,
            r.external,
          ],
          "Use a new flight ID when the audience, creative or placement changes.",
        );
        if (r.external) {
          const code = key(r.week, r.external);
          check(
            !external.has(code),
            "This external placement is already counted for that week.",
          );
          external.add(code);
        }
      }
    }
  }
  function dataset(db) {
    validate(db);
    const series = new Map(),
      buckets = new Map(),
      issues = [],
      channels = new Set(),
      history = new Map();
    for (const r of db.results) {
      const k = group(r);
      buckets.set(k, { r, media: new Map() });
      const h = key(r.product, r.geo);
      if (!history.has(h)) history.set(h, []);
      history.get(h).push(r.week);
      if (r.complete !== "Yes")
        issues.push([r.week, r.product, r.geo, "Confirm full media coverage"]);
      if (["price", "promotion", "capacity", "demand"].some((x) => r[x] === ""))
        issues.push([r.week, r.product, r.geo, "Missing business controls"]);
    }
    for (const p of db.placements) {
      const k = group(p);
      if (!buckets.has(k)) {
        issues.push([p.week, p.product, p.geo, "Missing KPI and controls"]);
        buckets.set(k, {
          r: { week: p.week, geo: p.geo, product: p.product },
          media: new Map(),
        });
      }
      const channel = p.channel.toLowerCase();
      channels.add(channel);
      const m = buckets.get(k).media;
      if (!m.has(channel)) m.set(channel, [0, 0, 0]);
      const v = m.get(channel);
      v[0] += p.spend;
      if (v[1] !== null) v[1] += p.impressions;
      v[2] = p.spots === "" || v[2] === "" ? "" : v[2] + p.spots;
      if (!p.impressions && p.spend) {
        v[1] = null;
        issues.push([
          p.week,
          p.product,
          p.geo,
          "Spots only · verify exposure measure for " + p.flight,
        ]);
      }
      const id = key(p.creative, p.version, p.format);
      if (!series.has(id))
        series.set(id, {
          creative: p.creative,
          version: p.version,
          format: p.format,
          n: 0,
          channels: new Set(),
          spend: 0,
          impressions: 0,
          clicks: 0,
        });
      const s = series.get(id);
      s.n++;
      s.spend += p.spend;
      s.impressions += p.impressions;
      s.channels.add(p.channel);
      s.clicks =
        p.clicks === "" || s.clicks === null ? null : s.clicks + p.clicks;
    }
    for (const [key, weeks] of history) {
      weeks.sort();
      const [product, geo] = JSON.parse(key);
      for (let i = 1; i < weeks.length; i++)
        if (offset(weeks[i - 1], 7) !== weeks[i])
          issues.push([weeks[i], product, geo, "Gap after " + weeks[i - 1]]);
      if (weeks.length < 52)
        issues.push([
          weeks[0],
          product,
          geo,
          "Short history · " + weeks.length + " weeks. Check seasonality.",
        ]);
    }
    const names = Array.from(channels).sort(),
      header = fields.results.concat(
        names.flatMap((n) => [
          n + "_spend_zar",
          n + "_impressions",
          n + "_spots",
        ]),
      );
    const panel = Array.from(buckets.values())
      .sort((a, b) => group(a.r).localeCompare(group(b.r)))
      .map(({ r, media }) =>
        fields.results
          .map((k) => r[k] ?? "")
          .concat(
            names.flatMap(
              (n) =>
                media.get(n)?.map((v) => v ?? "") ??
                Array(3).fill(r.complete === "Yes" ? 0 : ""),
            ),
          ),
      );
    return {
      header,
      panel,
      issues,
      series: Array.from(series.values()).sort((a, b) => b.spend - a.spend),
    };
  }
  function marginal(delta, gain, limit, margin) {
    if (!(delta > 0 && gain > 0 && limit > 0 && margin > 0)) return null;
    const needed = Math.max(
      Math.ceil(delta / limit - 1e-9),
      Math.floor(delta / margin) + 1,
    );
    return { needed, cost: delta / gain, share: needed / gain };
  }
  return {
    check,
    iso,
    offset,
    monday,
    fields,
    clean,
    validate,
    uid,
    dataset,
    marginal,
    numbers,
    optional,
  };
})();
if (typeof module !== "undefined") module.exports = Measure;
