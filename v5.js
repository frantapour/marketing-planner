"use strict";
const { pfSolve, v4Check, pretest } = require("./portfolio/model");
const inputReport = require("./portfolio/readiness");
const { ready } = require("./content");
const { randomUUID } = require("node:crypto");
const seed = () => ({
  "initiatives/v5-solar": {
    name: "Solar subscription · example",
    prop: "sub",
    type: "bau",
    status: "Draft",
    prep: 0,
    launchWeeks: 0,
    launch: "2027-03-01",
    end: "2027-03-31",
    unit: "installs",
    target: 300,
    budget: 1600000,
    salesShape: { "2027-03": 300 },
    spendShape: { "2027-03": 1600000 },
    split: { digital: 65, inperson: 27.5, agency: 7.5 },
    prof: { digital: "even", inperson: "even", agency: "even" },
    items: [],
    audience: "Illustrative household segment",
    rev: { model: "recurring", price: 0, churn: 0 },
  },
  "library/v5-asset": {
    name: "Evening essentials · example",
    init: "v5-solar",
    fmt: "Video",
    ch: ["Paid social"],
    live: "2027-03",
    stt: "In production",
    cut: "Full",
    note: "Synthetic creative for placement testing",
  },
  "media/v5-plan": {
    name: "Solar campaign · example",
    init: "v5-solar",
    seg: "te",
    from: "2027-03",
    to: "2027-03",
    areas: [],
    lines: [
      {
        id: "test-search",
        n: "Search",
        ch: "Digital",
        cost: { "2027-03": 1040000 },
      },
    ],
  },
});
const prefix = "settings/v5_case_";
function validate(month, plan) {
  if (
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
    !plan ||
    typeof plan !== "object"
  )
    throw Error();
  function inspect(node, depth = 0) {
    if (
      depth > 10 ||
      (typeof node === "string" && (node.length > 5000 || /[<>]/.test(node)))
    )
      throw Error();
    if (node && typeof node === "object")
      for (const [k, v] of Object.entries(node)) {
        if (
          ["__proto__", "prototype", "constructor"].includes(k) ||
          !/^\w+$/.test(k)
        )
          throw Error();
        inspect(v, depth + 1);
      }
  }
  inspect(plan);
  if (
    plan.list.some(
      (p) =>
        p.enabled &&
        p.channels.some(
          (c) =>
            c.enabled && c.tests?.some((t) => !t.id?.trim() || !pretest(t)),
        ),
    )
  )
    throw Error();
  v4Check({ month, periods: { [month]: plan } });
  if (!inputReport(plan).complete) throw Error();
  const result = pfSolve(plan);
  if (result.issues.length || !Number.isFinite(result.net)) throw Error();
  return {
    media: result.spend,
    net: result.net,
    total: result.spend + plan.reserve,
    hours: result.hours,
    attain: result.attain,
  };
}
function api({ store, put, json, body }) {
  return async function (req, res, me, role, url) {
    const docs = store.docs;
    const rows = (p) =>
      Object.entries(docs)
        .filter(([k, r]) => k.startsWith(p) && r.data)
        .map(([k, r]) => [k.slice(p.length), r]);
    const stale = (l) =>
      docs["initiatives/" + l.id]?.rev !== l.rev ||
      !!(l.mediaId && docs["media/" + l.mediaId]?.rev !== l.mediaRev);
    const snapshot = (key, doc) => {
      const { name, month, plan, summary, links } = doc.data;
      return {
        key,
        name,
        month,
        summary,
        at: doc.updatedAt,
        by: doc.by,
        mode: plan.mode,
        illustrative: !!plan.demo,
        links,
        changed: links.some(stale),
      };
    };
    const bad = (status, error) => json(res, status, { error });
    if (req.method === "GET") {
      const id = url.searchParams.get("case");
      if (id) {
        if (!/^[a-z0-9-]{36}$/.test(id) || !docs[prefix + id]?.data)
          return bad(404, "Scenario unavailable.");
        return json(res, 200, {
          ...snapshot(id, docs[prefix + id]),
          plan: docs[prefix + id].data.plan,
        });
      }
      const initiatives = rows("initiatives/");
      return json(res, 200, {
        role,
        account: me,
        initiatives: initiatives.map(([id, d]) => ({
          id,
          name: d.data.name,
          rev: d.rev,
        })),
        media: rows("media/").flatMap(([id, d]) => {
          const m = d.data,
            t = m.v5Market;
          if (
            !t ||
            !Array.isArray(m.areas) ||
            t.signature !==
              JSON.stringify([
                m.init,
                m.seg,
                m.areas.map((a) => a.key).sort(),
              ]) ||
            !Number.isInteger(t.eligible) ||
            t.eligible < 0 ||
            t.eligible > t.base
          )
            return [];
          return [
            {
              id,
              rev: d.rev,
              init: m.init,
              from: m.from,
              to: m.to,
              eligible: t.eligible,
              base: t.base,
              name: m.name,
            },
          ];
        }),
        library: rows("library/").map(([id, d]) => ({
          id,
          name: d.data.name,
          format: d.data.fmt,
          cut: d.data.cut,
          channel: d.data.ch?.[0] || "",
          init: d.data.init,
        })),
        calendar: ready(docs),
        tests: rows(prefix)
          .flatMap(([key, d]) => {
            const { plan, name } = d.data;
            return plan.list.flatMap((p) =>
              p.enabled
                ? p.channels.flatMap((c) =>
                    c.enabled
                      ? (c.tests || [])
                          .filter((t) => t.id && pretest(t))
                          .map((t) => ({
                            key,
                            name,
                            product: p.name,
                            channel: c.channel,
                            creative: t.id,
                            version: t.version || "01",
                            at: d.updatedAt,
                            score: pretest(t),
                            demo: !!plan.demo,
                          }))
                      : [],
                  )
                : [],
            );
          })
          .sort((a, b) => b.at.localeCompare(a.at)),
        scenarios: rows(prefix)
          .map(([key, d]) => snapshot(key, d))
          .sort((a, b) => b.at.localeCompare(a.at)),
      });
    }
    if (req.method !== "POST") return bad(405, "Unsupported method.");
    if (
      !["admin", "editor"].includes(role) ||
      req.headers["x-planner-request"] !== "scenario"
    )
      return bad(403, "Only editors and administrators can share scenarios.");
    const input = await body(req);
    if (
      !input ||
      typeof input.name !== "string" ||
      !input.name.trim() ||
      input.name.length > 90 ||
      JSON.stringify(input).length > 250000
    )
      return bad(400, "Check scenario name and size.");
    const { month, plan } = input;
    let summary;
    try {
      summary = validate(month, plan);
    } catch {
      return bad(
        400,
        "Check scenario fields. Complete the economics, both creative IDs and test counts where used. Avoid angle brackets.",
      );
    }
    const links = [];
    for (const p of plan.list) {
      if (!p.originId) continue;
      const src = docs["initiatives/" + p.originId];
      const link = {
        id: p.originId,
        rev: p.originRev,
        mediaId: p.originMediaId,
        mediaRev: p.originMediaRev,
      };
      if (!src?.data || stale(link))
        return bad(
          409,
          "An initiative or media plan changed. Reopen the month from Overview before sharing.",
        );
      links.push({ ...link, name: src.data.name });
    }
    const key = randomUUID(),
      p = prefix + key;
    put(
      p,
      { month, name: input.name.trim(), plan, summary, links },
      me,
      "Shared investment scenario",
    );
    return json(res, 201, snapshot(key, docs[p]));
  };
}
module.exports = { seed, api, prefix, validate };
