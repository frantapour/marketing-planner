"use strict";
const fs = require("node:fs");
const path = require("node:path");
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
) {
  const fonts = preview
    ? ""
    : '<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">';
  const testOnly = preview || stage5;
  return `<!doctype html>
<html lang="en-ZA"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Wetility · Product portfolio</title>${fonts}<style>${css}</style></head>
<body><header class="top"><div><div class="title">Product portfolio</div><div class="stage">${stage5 ? "V5 · STAGING · TEST DATA" : preview ? "PREVIEW" : "V5"}</div></div>
${preview ? "" : '<div><a href="/">Back to planner</a> · <a href="/media">Media planner</a> · <span id="who"></span><a href="/logout">Sign out</a></div>'}</header>
<main><nav id="nav" aria-label="Portfolio"></nav>
<div class="between pagehead"><div><h1 id="heading" tabindex="-1"></h1>
<p class="small space">${preview ? "Portfolio scenarios stay in this tab. Save a backup to keep them." : "Drafts stay in this tab until you save a shared scenario. Creative records are shared."}${testOnly ? " Use test data only." : ""}</p></div>
<div class="row" id="actions"><button onclick="backup()">Save backup</button><button onclick="document.getElementById('restore').click()">Restore backup</button>
<input type="file" accept=".json" id="restore" aria-label="Portfolio backup" hidden>
<button id="reset">Reset to example</button></div></div>
<section class="readiness" id="inputStatus" hidden></section>${preview ? "" : '<div id="team" data-account="' + accountKey + '"></div>'}<div id="body"></div></main><div role="status" id="status"></div>
<div hidden id="dirty">Inputs changed <button onclick="render()">Update results</button></div>
<script>${model}</script><script>${measure}</script><script>${response}</script><script>${analysis}</script><script>${studio}</script><script>${asset("lab.js")}</script><script>${asset("readiness.js")}</script><script>${asset("notify.js")}</script><script>${asset("evidence.js")}</script><script>${screen}</script>${preview ? "" : "<script>" + asset("bridge.js") + "</script>"}</body></html>`;
};
