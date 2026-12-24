'use strict';
// The frame every page shares: styles, header, navigation. Pages carry two markers,
// <!--APP_HEAD--> in <head> and <!--APP_HEADER--> as the first thing in <body>.
const fs = require('node:fs');
const path = require('node:path');
const css = fs.readFileSync(path.join(__dirname, 'app.css'), 'utf8');
const logo = fs.readFileSync(path.join(__dirname, 'logo.svg'), 'utf8').trim(); // the official wordmark from wetility.energy, unchanged
const client = fs.readFileSync(path.join(__dirname, 'nav.js'), 'utf8');
const helpCss = fs.readFileSync(path.join(__dirname, 'help.css'), 'utf8');
const helpClient = fs.readFileSync(path.join(__dirname, 'help.js'), 'utf8');
const botCss = fs.readFileSync(path.join(__dirname, 'companion.css'), 'utf8');
const botClient = fs.readFileSync(path.join(__dirname, 'companion.js'), 'utf8');
const { guidesFor, TERMS } = require('./guides');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const plan = (id, label) => [id, label, '/?tab=' + id];
const portfolio = (id, label) => [id, label, '/portfolio?view=' + id];
// Section, then its pages: [id, label, address, who sees it (left out = everyone)]. The first page is where the section opens.
const NAV = [
  ['Overview', [plan('overview', 'Overview'), ['companion', 'Companion', '/companion']]],
  ['Plan', [plan('initiatives', 'Initiatives'), plan('calendar', 'Spend calendar'), plan('budgets', 'Budgets'), ['media', 'Media planner', '/media'], ['audience', 'Audience insights', '/audience'], plan('partners', 'Suppliers and partners')]],
  ['Content', [['content', 'Content calendar', '/content'], plan('library', 'Content library'), portfolio('creatives', 'Creatives')]],
  ['Portfolio', [portfolio('multi', 'Product portfolio'), portfolio('product', 'Product plan'), portfolio('tracking', 'Product results'), portfolio('mix', 'Mix data'), portfolio('analysis', 'Marketing mix modelling')]],
  ['Results', [plan('actuals', 'Actuals'), plan('close', 'Month close'), plan('reports', 'Reports')]],
  ['Data', [['load', 'Load files', '/load', ['admin', 'editor']], portfolio('connectors', 'Connectors')]],
];
const ADMIN = ['Admin', [['people', 'People', '/people'], ['history', 'History', '/history']]];

const FONTS = '<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">';
const head = (offline = false) => (offline ? '' : FONTS) + `<style>${css}${helpCss}${botCss}</style>`;

const brand = (stage, link) => `<${link ? 'a href="/?tab=overview"' : 'div'} class="appbrand" aria-label="Wetility Group Marketing Planner">${logo.replace('<svg', '<svg aria-hidden="true"')}<b>Marketing Planner</b>${stage ? `<span>${esc(stage)}</span>` : ''}</${link ? 'a' : 'div'}>`;

// me: { name, role }. Without it (sign-in pages, the offline preview) only the name of the app shows.
function header(active, me, stage) {
  if (!me) return `<header class="appbar">${brand(stage, false)}</header>`;
  const groups = (me.role === 'admin' ? [...NAV, ADMIN] : NAV).map(([name, pages]) => [name, pages.filter(([, , , who]) => !who || who.includes(me.role))]);
  const link = ([id, label, href], text) => `<a href="${href}" data-nav="${id}"${id === active && !text ? ' aria-current="page"' : ''}>${esc(text || label)}</a>`;
  const on = pages => pages.some(([id]) => id === active);
  return `<a class="skip" href="#main">Skip to content</a><header class="appbar">${brand(stage, true)}
<button type="button" class="appmenu" aria-expanded="false" aria-controls="appnav">Menu</button>
<nav class="appnav" id="appnav" aria-label="Main">${groups.map(([name, pages]) => `<a class="appgroup${on(pages) ? ' on' : ''}" href="${pages[0][2]}" data-nav="${pages[0][0]}" data-group="${name}">${name}</a>`).join('')}</nav>
<button type="button" class="appbot" aria-haspopup="dialog">Companion <span hidden></span></button>
<button type="button" class="apphelp" aria-haspopup="dialog">Help</button>
<div class="appuser"><a href="/people"${me.role === 'admin' ? '' : ' data-nav="people"'} title="Your account and password">${esc(me.name)}</a><a href="/api/export" title="Download all plans as a file">Export</a><a href="/logout">Sign out</a></div></header>
<nav class="appsub" aria-label="Pages in this section">${groups.map(([name, pages]) => `<div data-group="${name}"${on(pages) ? ' class="on"' : ''}><span>${name}</span>${pages.map(p => link(p)).join('')}</div>`).join('')}</nav>
<script>${client}</script>${help(groups, me.role)}`;
}

// The guides this person can use, and where each page is. "<" is escaped so the text cannot end the script.
function help(groups, role) {
  const pages = Object.fromEntries(groups.flatMap(([, list]) => list.map(([id, label, href]) => [id, { label, href }])));
  const data = JSON.stringify({ guides: guidesFor(role), terms: TERMS, pages }).replace(/</g, '\\u003c');
  return `<script type="application/json" id="helpdata">${data}</script><script>addEventListener('DOMContentLoaded',()=>{${helpClient}\n${botClient}});</script>`;
}

const fill = (page, active, me, stage) => String(page).replace('<!--APP_HEAD-->', () => head()).replace('<!--APP_HEADER-->', () => header(active, me, stage));
module.exports = { fill, head, header, NAV, ADMIN };
