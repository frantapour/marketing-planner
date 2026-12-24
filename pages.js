// Small server-rendered pages: sign in, first admin setup, set password, messages.
'use strict';
const stage5=process.env.V5_STAGING==='1';
const { head, header } = require('./ui/shell');
const STAGE = stage5 ? 'V5 · STAGING · TEST DATA' : 'V5';
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function shell(title, inner) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>${head()}
<style>.signin{min-height:calc(100vh - var(--barh));display:grid;place-content:center;justify-items:center;gap:18px;background:linear-gradient(40deg,#ffc709,#ffa700 17%,#ff8d00 37%,#ff7400 62%,#fe5444 82%,#e90d61);padding:24px var(--gutter)}
.signin .tagline{color:#0b0e13;font-weight:700}.signin .card{border:0;border-radius:12px;width:min(400px,100%);display:grid;gap:14px;padding:24px}.signin h1{font-size:24px}.signin p{color:var(--soft)}
.signin label{display:grid;gap:4px}.signin input,.signin button{min-height:44px;width:100%}.signin .m{color:var(--bad);font-weight:500}.signin .m:empty{display:none}.signin .fine{font-size:14px}</style></head><body>${header('', null, STAGE)}<main class="signin" id="main">${inner}<p class="tagline">The Power of Certainty</p></main></body></html>`;
}

exports.login = (msg, email) => shell('Wetility Group Marketing Planner: sign in', `<form class="card" method="post" action="/login">
<h1>Sign in</h1><p>${stage5?'Use your staging email or the planner test account.':'Use your email and password.'}</p>
<label>${stage5?'Email or username':'Email'}<input type="${stage5?'text':'email'}" name="email" value="${esc(email)}" autocomplete="username" required ${email ? '' : 'autofocus'}></label>
<label>Password<input type="password" name="password" autocomplete="current-password" required ${email ? 'autofocus' : ''}></label>
<button class="primary">Sign in</button><p class="m" role="alert">${esc(msg)}</p>
<p class="fine">${stage5?'<a href="/setup">First administrator setup</a> · Test data only':'No password yet, or forgot it? Ask your admin for a link.'}</p></form>`);

exports.setup = msg => shell('Wetility Group Marketing Planner: admin setup', `<form class="card" method="post" action="/setup">
<h1>Admin setup</h1><p>For the admins named in Railway. Use the setup code to choose your password once.</p>
<label>Admin email<input type="email" name="email" autocomplete="username" required autofocus></label>
<label>Setup code<input type="password" name="code" autocomplete="off" required></label>
<label>New password (10+ characters)<input type="password" name="password" autocomplete="new-password" minlength="10" required></label>
<button class="primary">Save and sign in</button><p class="m" role="alert">${esc(msg)}</p></form>`);

exports.setPassword = (email, name, t, msg) => shell('Wetility Group Marketing Planner: set your password', `<form class="card" method="post" action="/set-password?t=${encodeURIComponent(t)}">
<h1>Welcome${name ? ', ' + esc(name) : ''}</h1><p>Choose a password for <strong>${esc(email)}</strong>. You'll use it with this email to sign in.</p>
<input type="email" name="email" value="${esc(email)}" autocomplete="username" hidden readonly>
<label>Password (10+ characters)<input type="password" name="password" autocomplete="new-password" minlength="10" required autofocus></label>
<button class="primary">Save and sign in</button><p class="m" role="alert">${esc(msg)}</p></form>`);

exports.message = msg => shell('Wetility Group Marketing Planner', `<div class="card"><h1>Sign-in link</h1><p>${esc(msg)}</p><p><a href="/">Go to sign in</a></p></div>`);
