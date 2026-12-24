"use strict";
const fs = require("node:fs"),
  path = require("node:path");
const { check, clean, validate, uid, fields } = require("./measurement");
const { inventory, pull, fromFile } = require("./providers");
const active = new Set();
// One report per source, week and scope: a newer one replaces it.
function store(db, report) {
  db.reports = db.reports.filter(
    (r) =>
      r.id !== report.id || r.week !== report.week || r.scope !== report.scope,
  );
  db.reports.unshift(report);
}
function registry(dir, env = process.env, request = fetch) {
  const file = dir && path.join(dir, "measurement-v1.json");
  const read = () =>
    file && fs.existsSync(file)
      ? JSON.parse(fs.readFileSync(file, "utf8"))
      : { version: 0, placements: [], results: [], reports: [] };
  const write = (db) => {
    const value = JSON.stringify(db);
    check(
      Buffer.byteLength(value) < 24 * 1024 * 1024,
      "Storage limit. Export before adding more history.",
    );
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file + ".tmp", value, { mode: 0o600 });
    fs.renameSync(file + ".tmp", file);
  };
  // loaded(file name, number of reports) is told when reports came in from a file.
  return async function handle(req, res, role, loaded = () => {}) {
    function reply(status, data) {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(JSON.stringify(data));
    }
    const admin = role === "admin",
      edit = admin || role === "editor";
    const response = (db) =>
      reply(200, {
        ...db,
        edit: !!file && edit,
        admin: !!file && admin,
        storage: !!file,
        providers: inventory(env),
      });
    try {
      if (!["admin", "editor", "finance", "viewer"].includes(role))
        return reply(403, { error: "Access denied." });
      if (req.method === "GET") return response(read());
      if (req.method !== "POST")
        return reply(405, { error: "Unsupported method." });
      if (
        !edit ||
        req.headers["x-planner-request"] !== "measure" ||
        !/^application\/json\b/i.test(req.headers["content-type"] || "") ||
        (req.headers.origin &&
          new URL(req.headers.origin).host !== req.headers.host)
      )
        return reply(403, { error: "Editor access on this site is required." });
      check(file, "A storage volume is required.");
      let chunks = [],
        size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        check(size <= 2e6, "Split the import into smaller files.");
        chunks.push(chunk);
      }
      const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      let db = read();
      const conflict = () =>
        reply(409, {
          error:
            "Another user changed the register. Reload before resubmitting.",
        });
      if (input.version !== db.version) return conflict();
      const { action, type } = input;
      if (action === "sync") {
        if (!admin)
          return reply(403, { error: "Only admins can run a connector." });
        check(!active.has(input.id), "This provider is already running.");
        let report;
        active.add(input.id);
        try {
          report = await pull(input.id, input.week, env, request);
        } finally {
          active.delete(input.id);
        }
        // Keep a finished pull even if someone saved meanwhile, so its API calls are not spent twice.
        db = read();
        store(db, report);
      } else if (action === "load") {
        check(
          Array.isArray(input.reports) &&
            input.reports.length > 0 &&
            input.reports.length <= 60,
          "This file is not a set of V5 source reports.",
        );
        for (const report of input.reports
          .map(fromFile)
          .sort((a, b) => a.week.localeCompare(b.week)))
          store(db, report);
      } else {
        check(Object.hasOwn(fields, type), "Unknown record type.");
        if (action === "remove" || action === "update") {
          const i = db[type].findIndex((r) => uid(type, r) === input.key);
          check(i >= 0, "Reload to see the latest record.");
          if (action === "remove") {
            if (!admin)
              return reply(403, { error: "Only admins can remove records." });
            db[type].splice(i, 1);
          } else
            db[type][i] = {
              ...clean(type, input.row),
              updated: new Date().toISOString(),
            };
        } else {
          check(
            action === "add" &&
              Array.isArray(input.rows) &&
              input.rows.length > 0 &&
              input.rows.length <= 2000,
            "Submit 1–2,000 records at once.",
          );
          for (const row of input.rows)
            db[type].push({
              ...clean(type, row),
              updated: new Date().toISOString(),
            });
        }
        validate(db);
      }
      db.version++;
      write(db);
      if (action === "load") loaded(input.name, input.reports.length);
      response(db);
    } catch (e) {
      reply(e.safe ? 400 : 500, {
        error: e.safe
          ? e.message
          : "Could not complete this request. Check storage or provider configuration.",
      });
    }
  };
}
module.exports = registry;
