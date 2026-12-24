"use strict";
// Server only. Reduce provider payloads in memory. Do not persist contact or job records.
const { monday, offset, check } = require("./measurement");
const spec = {
  freshsales: [
    "Freshsales",
    "New deals in the selected view",
    ["FRESHSALES_DOMAIN", "FRESHSALES_API_KEY", "FRESHSALES_VIEW_ID"],
  ],
  zuper: [
    "Zuper",
    "Jobs reaching Completed in the selected category",
    ["ZUPER_REGION", "ZUPER_API_KEY", "ZUPER_CATEGORY_UID"],
  ],
  windsor: [
    "Windsor.ai",
    "Ad spend and delivery by placement",
    ["WINDSOR_API_KEY", "WINDSOR_NETWORK", "WINDSOR_CURRENCY"],
  ],
  amplitude: [
    "Amplitude",
    "Event occurrences in the project",
    ["AMPLITUDE_API_KEY", "AMPLITUDE_SECRET_KEY", "AMPLITUDE_EVENT"],
  ],
  respond: [
    "respond.io",
    "New contacts in the workspace",
    ["RESPOND_API_TOKEN"],
  ],
};
function inventory(env) {
  return Object.entries(spec).map(([id, [name, measure, keys]]) => ({
    id,
    name,
    measure,
    keys,
    missing: keys.filter((k) => !env[k]?.trim()),
  }));
}
const day = (x) => {
  const t = new Date(
    typeof x === "number" && x < 1e11 ? x * 1000 : x,
  ).getTime();
  check(Number.isFinite(t) && x != null, "Check the provider date mapping.");
  return new Date(t + 7200000).toISOString().slice(0, 10);
};
const list = (a) => {
  check(
    Array.isArray(a),
    "Unexpected provider response. Check field mappings.",
  );
  return a;
};
// Pasted keys often carry spaces, quotes or a "Bearer " prefix.
const tidy = (v) =>
  v
    .trim()
    .replace(/^(["'])(.*)\1$/s, "$2")
    .replace(/^Bearer\s+/i, "")
    .trim();
async function pull(id, week, env = process.env, request = fetch) {
  env = Object.fromEntries(
    Object.entries(env).map(([k, v]) => [
      k,
      /_(API_KEY|SECRET_KEY|API_TOKEN)$/.test(k) ? tidy(v) : v,
    ]),
  );
  const entry = inventory(env).find((x) => x.id === id);
  check(
    entry && !entry.missing.length,
    "Set the required Railway variables first.",
  );
  check(monday(week), "Choose a Monday.");
  const end = offset(week, 6),
    startTime = week + "T00:00:00+02:00";
  check(end < day(Date.now()), "Choose a completed reporting week.");
  let deadline = Date.now() + 65000;
  async function query(base, params = {}, headers = {}, body) {
    const url = new URL(base);
    url.search = new URLSearchParams(params).toString();
    let r, x;
    try {
      if (Date.now() >= deadline) throw Error();
      r = await request(url, {
        method: body ? "POST" : "GET",
        headers: { "Content-Type": "application/json", ...headers },
        body: body ? JSON.stringify(body) : undefined,
        redirect: "error",
        signal: AbortSignal.timeout(
          Math.min(20000, Math.max(1, deadline - Date.now())),
        ),
      });
      if (r.ok) {
        const raw = await r.text();
        if (raw.length > 1e7) throw Error();
        x = JSON.parse(raw);
      }
    } catch {
      check(
        false,
        "No usable response. Check the provider, date range and access.",
      );
    }
    check(
      r.ok,
      "Provider returned HTTP " +
        r.status +
        ". Check credentials, permissions and limits.",
    );
    check(
      x && !x.error && !x.errors?.length,
      "Provider rejected the query. Check the account settings and mappings.",
    );
    return x;
  }
  const days = Array.from({ length: 7 }, (_, i) => ({
      date: offset(week, i),
      count: 0,
    })),
    seen = new Set();
  function count(key, date) {
    check(key != null && String(key).length, "Missing record ID.");
    if (seen.has(String(key))) return;
    seen.add(String(key));
    const d = days.find((d) => d.date === date);
    if (d) d.count++;
  }
  let rows = [],
    scope = "";
  if (id === "windsor") {
    const network = env.WINDSOR_NETWORK;
    check(
      ["facebook", "google_ads", "tiktok"].includes(network) &&
        env.WINDSOR_CURRENCY === "ZAR",
      "Choose facebook, google_ads or tiktok with ZAR billing.",
    );
    const extra =
      network === "facebook" ? ["publisher_platform", "platform_position"] : [];
    const fields = [
      "date",
      "account_id",
      "campaign_id",
      "ad_id",
      ...extra,
      "spend",
      "impressions",
      "clicks",
    ];
    const x = await query("https://connectors.windsor.ai/" + network, {
      api_key: env.WINDSOR_API_KEY,
      date_from: week,
      date_to: end,
      fields: fields.join(","),
    });
    check(
      !x.next && !x.pagination?.next && !x.next_page,
      "Incomplete export. Narrow the account scope.",
    );
    const map = new Map();
    for (const a of list(x.data)) {
      check(
        fields.every((k) => a[k] != null && String(a[k]).trim()) &&
          days.some((d) => d.date === a.date),
        "Missing ad fields. Verify the provider dimensions.",
      );
      const key = [
        network,
        a.account_id,
        a.campaign_id,
        a.ad_id,
        ...extra.map((k) => a[k]),
      ].join("/");
      check(
        key.length <= 200 && /^[a-zA-Z0-9_ .:/-]+$/.test(key),
        "Check external ad identifiers.",
      );
      const z = map.get(key) || {
        key,
        channel: network,
        placement: extra.map((k) => a[k]).join(" · "),
        campaign: String(a.campaign_id),
        spend: 0,
        impressions: 0,
        clicks: 0,
      };
      for (const k of ["spend", "impressions", "clicks"]) {
        const n = Number(a[k]);
        check(
          Number.isFinite(n) &&
            n >= 0 &&
            (k === "spend" || Number.isInteger(n)),
          "Invalid ad delivery.",
        );
        z[k] += n;
      }
      map.set(key, z);
    }
    rows = Array.from(map.values()).sort((a, b) => b.spend - a.spend);
    rows.forEach((z) => (z.spend = +z.spend.toFixed(2)));
    scope = network;
  } else if (id === "amplitude") {
    const site =
      env.AMPLITUDE_REGION === "EU"
        ? "analytics.eu.amplitude.com"
        : "amplitude.com";
    const u = await query(
      "https://" + site + "/api/2/events/segmentation",
      {
        e: JSON.stringify({ event_type: env.AMPLITUDE_EVENT }),
        m: "totals",
        i: "1",
        start: week.replaceAll("-", ""),
        end: end.replaceAll("-", ""),
      },
      {
        Authorization:
          "Basic " +
          Buffer.from(
            env.AMPLITUDE_API_KEY + ":" + env.AMPLITUDE_SECRET_KEY,
          ).toString("base64"),
      },
    );
    const v = u.data;
    check(
      v?.series?.length === 1 &&
        v.xValues?.length === 7 &&
        v.series[0].length === 7,
      "Expected seven daily event totals.",
    );
    days.forEach((d, i) => {
      const n = v.series[0][i];
      check(
        d.date === v.xValues[i] && Number.isSafeInteger(n) && n >= 0,
        "Check the event series and project timezone.",
      );
      d.count = n;
    });
    scope = env.AMPLITUDE_EVENT;
  } else {
    scope =
      id === "zuper"
        ? env.ZUPER_CATEGORY_UID
        : id === "freshsales"
          ? env.FRESHSALES_VIEW_ID
          : "Workspace";
    let cursor = null;
    for (let page = 1; ; page++) {
      check(
        page <= 100,
        "Page limit reached. Narrow the source view before retrying.",
      );
      if (id === "freshsales") {
        let host = env.FRESHSALES_DOMAIN.replace(/^https:\/\//, "").replace(
          /\/$/,
          "",
        );
        if (!host.includes(".")) host += ".myfreshworks.com";
        check(
          /^[\w-]+\.(myfreshworks\.com|freshsales\.io)$/.test(host) &&
            /^\d+$/.test(env.FRESHSALES_VIEW_ID),
          "Check Freshsales host and numeric view ID.",
        );
        const x = await query(
          "https://" +
            host +
            (host.endsWith(".io") ? "" : "/crm/sales") +
            "/api/deals/view/" +
            env.FRESHSALES_VIEW_ID,
          { page, per_page: 100, sort: "created_at", sort_type: "desc" },
          { Authorization: "Token token=" + env.FRESHSALES_API_KEY },
        );
        const deals = list(x.deals);
        for (const d of deals) count(d.id, day(d.created_at));
        if (
          !deals.length ||
          page >= Number(x.meta?.total_pages) ||
          day(deals.at(-1).created_at) < week
        )
          break;
      } else if (id === "zuper") {
        check(
          /^[a-z0-9-]+$/.test(env.ZUPER_REGION),
          "Enter the Zuper region prefix only.",
        );
        const x = await query(
          "https://" + env.ZUPER_REGION + ".zuperpro.com/api/zuperql",
          {},
          { "x-api-key": env.ZUPER_API_KEY },
          {
            query: `query Completions($after:String,$since:DateTime!,$category:ID!){jobs(first:100,after:$after,filter:{updated_after:$since,category_uid:$category}){nodes{id current_status{status_name status_type} status_history{status_type created_at}} page_info{has_next_page end_cursor}}}`,
            variables: {
              after: cursor,
              since: startTime,
              category: env.ZUPER_CATEGORY_UID,
            },
          },
        );
        const j = x.data?.jobs;
        for (const job of list(j?.nodes)) {
          // Approved jobs still count. Cancelled jobs and those now marked for rework do not.
          const now = job.current_status;
          check(
            typeof now?.status_name === "string",
            "Missing job status name. Check field mappings.",
          );
          if (
            /^CANCELL?ED$/.test(now.status_type) ||
            /rework/i.test(now.status_name)
          )
            continue;
          const dates = list(job.status_history)
            .filter((z) => z.status_type === "COMPLETED")
            .map((z) => day(z.created_at))
            .sort();
          if (dates.length) count(job.id, dates[0]);
        }
        check(
          typeof j.page_info?.has_next_page === "boolean",
          "Missing job pagination.",
        );
        if (!j.page_info.has_next_page) break;
        cursor = j.page_info.end_cursor;
        check(cursor, "Missing job cursor.");
      } else {
        const base = "https://api.respond.io/v2/contact/list";
        const x = await query(
          base,
          cursor || { limit: 100 },
          { Authorization: "Bearer " + env.RESPOND_API_TOKEN },
          {
            // The API needs a search value, even an empty one, and local times without an offset.
            search: "",
            timezone: "Africa/Johannesburg",
            filter: {
              $and: [
                {
                  category: "contactField",
                  field: "createdAt",
                  operator: "isTimestampBetween",
                  value: {
                    from: week + " 00:00",
                    to: offset(week, 7) + " 00:00",
                  },
                },
              ],
            },
          },
        );
        for (const c of list(x.items)) count(c.id, day(c.created_at));
        if (!x.pagination?.next) break;
        const next = new URL(x.pagination.next, base);
        check(
          next.origin + next.pathname === base && next.search,
          "Unrecognised contact pagination.",
        );
        cursor = Object.fromEntries(next.searchParams);
      }
    }
  }
  return {
    id,
    week,
    scope,
    at: new Date().toISOString(),
    days: id === "windsor" ? [] : days,
    rows,
  };
}
// A source report read from a file, for weeks pulled outside this server. Same shape as pull(); unknown fields are dropped.
function fromFile(x) {
  const bad = "This file is not a set of V5 source reports.";
  check(x && typeof x === "object" && Object.hasOwn(spec, x.id), bad);
  check(
    typeof x.week === "string" &&
      monday(x.week) &&
      offset(x.week, 6) < day(Date.now()),
    "Each report must cover a completed Monday–Sunday week.",
  );
  const text = (v, re = /^[\w .:/·-]{1,200}$/) => {
    check(typeof v === "string" && re.test(v), bad);
    return v;
  };
  const whole = (n) => {
    check(Number.isSafeInteger(n) && n >= 0, "Check the report totals.");
    return n;
  };
  const report = {
    id: x.id,
    week: x.week,
    scope: text(x.scope),
    at: new Date(text(x.at, /^\d{4}-\d\d-\d\dT[\d:.]{8,12}Z$/)).toISOString(),
    days: [],
    rows: [],
    file: true,
  };
  if (x.id === "windsor") {
    const rows = list(x.rows);
    check(rows.length > 0 && rows.length <= 5000, bad);
    report.rows = rows.map((r) => {
      check(
        r && Number.isFinite(r.spend) && r.spend >= 0 && r.spend < 1e9,
        "Check the report totals.",
      );
      return {
        key: text(r.key),
        channel: text(r.channel),
        placement: r.placement ? text(r.placement) : "",
        campaign: text(r.campaign),
        spend: r.spend,
        impressions: whole(r.impressions),
        clicks: whole(r.clicks),
      };
    });
    check(new Set(rows.map((r) => r.key)).size === rows.length, bad);
  } else {
    const days = list(x.days);
    check(days.length === 7, bad);
    report.days = days.map((d, i) => {
      check(d && d.date === offset(x.week, i), bad);
      return { date: d.date, count: whole(d.count) };
    });
  }
  return report;
}
// Tries each source once, or only those named after the week ("2026-12-14 amplitude"), for a completed week and logs one line per source: a total or the reason it failed. Stores nothing.
// Describes a key's form without showing any of it.
function keyForm(v) {
  const key = tidy(v),
    parts = key.split(".");
  let form = `${key.length} characters`;
  if (key !== v) form += ", extra characters removed";
  if (/\s/.test(key)) form += ", contains a space or line break";
  if (parts.length === 3)
    try {
      const x = JSON.parse(Buffer.from(parts[1], "base64url").toString());
      const date = (n) => new Date(n * 1000).toISOString().slice(0, 10);
      form += ", token format";
      if (x.iat) form += ", created " + date(x.iat);
      if (x.exp) form += ", expires " + date(x.exp);
    } catch {}
  return form;
}
async function checkConnections(
  setting,
  env = process.env,
  request = fetch,
  log = console.log,
) {
  const [week, ...only] = setting.trim().split(/[\s,]+/);
  for (const { id, name, keys, missing } of inventory(env)) {
    if (only.length && !only.includes(id)) continue;
    let line = "missing " + missing.join(", "),
      reason = "";
    const secrets = keys.filter((k) => /_(KEY|TOKEN)$/.test(k));
    if (!missing.length)
      try {
        const r = await pull(id, week, env, async (u, o) => {
          const x = await request(u, o);
          if (!x.ok)
            try {
              reason = String((await x.clone().json()).message).slice(0, 120);
            } catch {}
          return x;
        });
        line =
          id === "windsor"
            ? `OK, ${r.rows.length} rows, spend ${r.rows.reduce((s, x) => s + x.spend, 0).toFixed(2)}`
            : `OK, total ${r.days.reduce((s, d) => s + d.count, 0)}`;
      } catch (e) {
        line = "FAILED: " + e.message;
        if (reason && !secrets.some((k) => reason.includes(tidy(env[k]))))
          line += ` Reason given: ${reason}.`;
        line += secrets.map((k) => ` ${k}: ${keyForm(env[k])}.`).join("");
      }
    log(`Connection check, week ${week}, ${name}: ${line}`);
  }
}
module.exports = { pull, inventory, fromFile, checkConnections };
