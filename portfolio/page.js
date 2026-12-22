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
module.exports = function portfolioPage(preview = false) {
  return `<!doctype html>
<html lang="en-ZA"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Wetility · Product portfolio</title><style>${css}</style></head>
<body><header><div class="between"><div class="brand"><i></i><i></i><i></i> wetility</div>
<nav id="nav" aria-label="Portfolio"></nav>
<div class="row" id="actions">${preview ? "" : '<a href="/">Group planner</a>'}
<button onclick="backup()">Save backup</button><button onclick="document.getElementById('restore').click()">Restore</button>
<input type="file" accept=".json" id="restore" aria-label="Portfolio backup" hidden>
<button id="reset">Reset example</button></div></div></header>
<main><div class="between" style="margin:8px 0 20px"><div>
<div class="eyebrow">STAGING &nbsp; / &nbsp; MULTI-PRODUCT PLANNING</div><h1 id="heading" tabindex="-1"></h1></div>
<div class="small">Portfolio scenarios stay in this tab · Save a backup<br>Creative records are shared. Use test data only.</div></div>
<div id="body"></div></main><div role="status" id="status"></div>
<div hidden id="dirty">Inputs changed <button onclick="render()">Update results</button></div>
<script>${model}</script><script>${measure}</script><script>${response}</script><script>${analysis}</script><script>${studio}</script><script>${screen}</script></body></html>`;
};
