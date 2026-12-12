// Builds public/index.html (and optionally seed/initial-data.json) from the planner page
// published on claude.ai, so both versions share one source.
// Usage: node tools/build-page.js "<path to planner index.html>" [--seed]
'use strict';
const fs = require('fs');
const path = require('path');

const src = process.argv[2];
if (!src) { console.error('Give the path to the planner index.html'); process.exit(1); }
let s = fs.readFileSync(src, 'utf8').replace(/\r\n/g, '\n');
// split/join, not replace(): the new text contains $ signs that replace() would treat as patterns
const must = (a, b) => { const parts = s.split(a); if (parts.length !== 2) throw new Error('Expected exactly one match for: ' + a.slice(0, 80)); s = parts.join(b); };

// 1. Pull the embedded snapshot out (it becomes the seed; the server holds the live data).
const i = s.indexOf('<script id="snapshot">'), j = s.indexOf('</script>', i) + 9;
if (i < 0) throw new Error('No snapshot block found');
const snapBlock = s.slice(i, j);
s = s.slice(0, i) + s.slice(j);
if (process.argv.includes('--seed')) {
  const body = snapBlock.slice(snapBlock.indexOf('window.PLANNER_SNAPSHOT=') + 24, snapBlock.lastIndexOf(';'));
  const snap = Function('"use strict";return (' + body + ')')();
  const seed = {};
  for (const x of snap.initiatives) { const { id, ...d } = x; seed['initiatives/' + id] = d; }
  fs.writeFileSync(path.join(__dirname, '..', 'seed', 'initial-data.json'), JSON.stringify(seed, null, 1));
  console.log('Seed written:', Object.keys(seed).length, 'documents');
}

// 2. Server database adapter, same calls the page makes on claude.ai.
const shim = `function serverDb(){const cache=new Map(),subs=new Set();let rev=0,timer=null;
 const colOf=p=>p.split('/')[0];
 const colSnap=n=>({docs:[...cache].filter(([p])=>colOf(p)===n).map(([p,d])=>({id:p.slice(n.length+1),data:()=>d})),metadata:{fromCache:false}});
 const docSnap=p=>({exists:cache.has(p),data:()=>cache.get(p)});
 const fire=s=>{try{s.cb(s.col?colSnap(s.col):docSnap(s.doc))}catch(e){console.error(e)}};
 const apply=ch=>{const hit=new Set();for(const c of ch){if(c.data==null)cache.delete(c.path);else cache.set(c.path,c.data);hit.add(c.path)}
  for(const s of subs)if(s.col?[...hit].some(p=>colOf(p)===s.col):hit.has(s.doc))fire(s)};
 const poll=async()=>{clearTimeout(timer);try{const r=await fetch('/api/changes?since='+rev,{credentials:'same-origin',cache:'no-store'});
   if(r.status===401){$('sub').textContent='You are signed out. Reload the page to sign in again.';return}
   if(r.ok){const j=await r.json();if(j.changes.length)apply(j.changes);rev=j.rev}}catch(e){}
  timer=setTimeout(poll,document.hidden?15000:3000)};
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&rev)poll()});
 const write=async(p,method,data)=>{const r=await fetch('/api/doc/'+p,{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:method==='PUT'?JSON.stringify(data):undefined});
  if(r.status===401)throw new Error('Signed out: reload the page to sign in');if(!r.ok)throw new Error('Save failed ('+r.status+')')};
 const db={doc:p=>({set:d=>{cache.set(p,JSON.parse(JSON.stringify(d)));return write(p,'PUT',d)},delete:()=>{cache.delete(p);return write(p,'DELETE')},
   onSnapshot:(cb)=>{const s={doc:p,cb};subs.add(s);setTimeout(()=>fire(s),0);return()=>subs.delete(s)}}),
  collection:n=>({onSnapshot:(cb)=>{const s={col:n,cb};subs.add(s);setTimeout(()=>fire(s),0);return()=>subs.delete(s)}})};
 return fetch('/api/changes?since=0',{credentials:'same-origin',cache:'no-store'}).then(r=>r.ok?r.json():null).then(j=>{if(!j)return null;for(const c of j.changes)if(c.data!=null)cache.set(c.path,c.data);rev=j.rev;timer=setTimeout(poll,3000);return db}).catch(()=>null)}
`;
must("(async()=>{const use=window.claude&&window.claude.use;if(!use){loadSnapshot('Saving is off in this view. Changes last until you close the page.');return}\n const timer=setTimeout(()=>{if(!st.loaded)$('sub').textContent='Still loading saved initiatives…'},10000);\n let db=null;try{db=await window.claude.use('db')}catch(e){}\n if(!db){clearTimeout(timer);loadSnapshot('Saving is off in this view (sign in to save). Changes last until you close the page.');return}",
  shim + "(async()=>{const timer=setTimeout(()=>{if(!st.loaded)$('sub').textContent='Still loading saved initiatives…'},10000);\n const db=await serverDb();\n if(!db){clearTimeout(timer);$('sub').textContent='Could not reach the planner server. Check your connection and reload.';return}");

// 2a. Fonts load without holding up the first paint (the page shows in system fonts for a moment).
must('<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">', '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600&family=Inter:wght@400;500;600&display=swap" rel="stylesheet" media="print" onload="this.media=\'all\'">');
// 2b. Media planner tab (a page of its own on the server).
must('<button role="tab" data-view="partners">Suppliers and partners</button></div>', '<button role="tab" data-view="partners">Suppliers and partners</button><a href="/media" style="align-self:center;padding:8px 12px;color:var(--soft);text-decoration:none;font-weight:500">Media planner ↗</a></div>');
// 3. No claude.ai banner on the server; add sign out and a data export link.
must("const bn=$('banner');bn.hidden=false;bn.innerHTML=", "const bn=$('banner');bn.hidden=true;bn.innerHTML=");
must('<button id="newbtn"', '<span id="who" style="align-self:center;font-size:14px"></span> <button id="newbtn"');
// Who is signed in, links to account and people, and a note for view-only people.
// '</body>' also appears inside the print template, so insert before the last one.
const lastBody = s.lastIndexOf('</body>');
s = s.slice(0, lastBody) + `<style>#who a,#who a:visited{color:inherit;text-decoration:underline;text-underline-offset:3px;text-decoration-color:color-mix(in srgb,currentColor 45%,transparent)}#who a:hover{color:var(--hot);text-decoration-color:currentColor}#who a:focus-visible{outline:2px solid var(--hot);outline-offset:2px;border-radius:2px}<</style>
<script>
fetch('/api/me',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(me=>{if(!me)return;
 const w=document.getElementById('who'),e=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 w.innerHTML=e(me.name||me.email)+' · '+(me.role==='admin'?'<a href="/people">People</a> · <a href="/history">History</a>':'<a href="/people">Password</a>')+' · <a href="/api/export">Export</a> · <a href="/logout">Sign out</a>';
 if(me.role==='viewer'){const bn=document.getElementById('banner');bn.hidden=false;bn.textContent='View only: you can look around, but changes are not saved. Ask an admin for edit access.';
  const nb=document.getElementById('newbtn');if(nb)nb.hidden=true}
});
</script>
` + s.slice(lastBody);

fs.writeFileSync(path.join(__dirname, '..', 'public', 'index.html'), s);
console.log('public/index.html written,', s.length, 'bytes');
