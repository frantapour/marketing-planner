"use strict";
const fs = require("node:fs");
const path = require("node:path");
const shell = require("../ui/shell");
const asset = (name) => fs.readFileSync(path.join(__dirname, name), "utf8");
const css = asset("style.css"),
  model = asset("model.js"),
  screen = asset("screen.js"),
  measure = asset("measurement.js"),
  studio = asset("studio.js"),
  response = asset("response.js"),
  analysis = asset("analysis-view.js");
module.exports = function portfolioPage(
  preview = false,
  stage5 = false,
  accountKey = "",
  me = { name: "", role: "viewer" },
  view = "multi",
) {
  const testOnly = preview || stage5;
  return `<!doctype html>
<html lang="en-ZA"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Product portfolio · Wetility Group Marketing Planner</title>${shell.head(preview)}<style>${css}</style></head>
<body>${shell.header(view, preview ? null : me, stage5 ? "V5 · STAGING · TEST DATA" : preview ? "PREVIEW" : "V5")}
<main id="main">${preview ? '<nav id="nav" class="tabs" aria-label="Portfolio"></nav>' : ""}
<div class="pagehead"><div><h1 id="heading" tabindex="-1"></h1>
<p><span id="pagenote"></span>${testOnly ? " Use test data only." : ""}</p></div>
<div class="actions" id="actions"><button onclick="backup()">Save backup</button><button onclick="document.getElementById('restore').click()">Restore backup</button>
<input type="file" accept=".json" id="restore" aria-label="Portfolio backup" hidden>
<button id="reset">Reset to example</button></div></div>
<section class="readiness" id="inputStatus" hidden></section>${preview ? "" : '<div id="team" data-account="' + accountKey + '"></div>'}<div id="body"></div></main><div role="status" id="status"></div>
<div hidden id="dirty">Inputs changed <button onclick="render()">Update results</button></div>
<script>${model}</script><script>${measure}</script><script>${response}</script><script>${analysis}</script><script>${studio}</script><script>${asset("lab.js")}</script><script>${asset("readiness.js")}</script><script>${asset("notify.js")}</script><script>${asset("evidence.js")}</script><script>${screen}</script>${preview ? "" : "<script>" + asset("bridge.js") + "</script>"}</body></html>`;
};
