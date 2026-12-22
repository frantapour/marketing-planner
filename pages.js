// Small server-rendered pages: sign in, first admin setup, set password, messages.
'use strict';
const stage5=process.env.V5_STAGING==='1';
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function shell(title, inner) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>:root{color-scheme:light dark;--bg:light-dark(#eef4f7,#0f1a20);--card:light-dark(#fff,#16252d);--ink:light-dark(#13242e,#e7f0f4);--mute:light-dark(#4a5d68,#a9bcc6);--line:light-dark(#c9d6dd,#2c3f49);--hot:#e0186a}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;padding:24px}
form,.card{width:min(380px,100%);display:grid;gap:14px;background:var(--card);padding:28px;border-radius:14px;border:1px solid var(--line)}
h1{font-size:26px;line-height:1.2;margin:0}p{margin:0;color:var(--mute)}label{display:grid;gap:4px;font-weight:500}
input,button{font:inherit;min-height:44px;border-radius:8px;padding:8px 12px;border:1px solid var(--line);background:transparent;color:inherit;width:100%}
input:focus-visible,button:focus-visible{outline:3px solid var(--hot);outline-offset:2px}
button{background:var(--hot);color:#fff;border:0;font-weight:600;cursor:pointer}.m{color:light-dark(#b0103a,#ff8fae);min-height:1.5em}a{color:inherit}</style></head><body>${inner}</body></html>`;
}

exports.login = (msg, email) => shell('Wetility Group Marketing Planner: sign in', `<form method="post" action="/login">
<h1>Wetility Group Marketing Planner</h1><p>${stage5?'<strong>V5 · Staging</strong><br>Use your staging email or the planner test account.':'Sign in with your email and password.'}</p>
<label>${stage5?'Email or username':'Email'}<input type="${stage5?'text':'email'}" name="email" value="${esc(email)}" autocomplete="username" required ${email ? '' : 'autofocus'}></label>
<label>Password<input type="password" name="password" autocomplete="current-password" required ${email ? 'autofocus' : ''}></label>
<button>Sign in</button><p class="m" role="alert">${esc(msg)}</p>
<p style="font-size:14px">${stage5?'<a href="/setup">First administrator setup</a> · Test data only':'No password yet, or forgot it? Ask your admin for a link.'}</p></form>`);

exports.setup = msg => shell('Wetility Group Marketing Planner: admin setup', `<form method="post" action="/setup">
<h1>Admin setup</h1><p>For the admins named in Railway. Use the setup code to choose your password once.</p>
<label>Admin email<input type="email" name="email" autocomplete="username" required autofocus></label>
<label>Setup code<input type="password" name="code" autocomplete="off" required></label>
<label>New password (10+ characters)<input type="password" name="password" autocomplete="new-password" minlength="10" required></label>
<button>Save and sign in</button><p class="m" role="alert">${esc(msg)}</p></form>`);

exports.setPassword = (email, name, t, msg) => shell('Wetility Group Marketing Planner: set your password', `<form method="post" action="/set-password?t=${encodeURIComponent(t)}">
<h1>Welcome${name ? ', ' + esc(name) : ''}</h1><p>Choose a password for <strong>${esc(email)}</strong>. You'll use it with this email to sign in.</p>
<input type="email" name="email" value="${esc(email)}" autocomplete="username" hidden readonly>
<label>Password (10+ characters)<input type="password" name="password" autocomplete="new-password" minlength="10" required autofocus></label>
<button>Save and sign in</button><p class="m" role="alert">${esc(msg)}</p></form>`);

exports.message = msg => shell('Wetility Group Marketing Planner', `<div class="card"><h1>Wetility Group Marketing Planner</h1><p>${esc(msg)}</p><p><a href="/">Go to sign in</a></p></div>`);
