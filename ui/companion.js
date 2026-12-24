// The Companion on every page: a count when something needs a decision, and a panel with what is worth knowing here.
{
  const btn = document.querySelector('.appbot'), badge = btn.querySelector('span');
  const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  const link = (href, title, text) => { const li = el('li'), a = el('a'); a.href = href; a.append(el('b', '', title), el('span', '', text)); li.append(a); return li; };
  let data = null, panel;
  async function load() {
    const r = await fetch('/api/companion?brief', { cache: 'no-store' });
    if (!r.ok) throw Error(r.status === 401 ? 'You are signed out. Reload to sign in.' : 'The Companion cannot be reached right now.');
    data = await r.json();
    badge.hidden = !data.needsYou; badge.textContent = data.needsYou;
    btn.setAttribute('aria-label', data.needsYou ? 'Companion, ' + data.needsYou + ' waiting for you' : 'Companion');
  }
  function fill(body) {
    const now = document.querySelector('.appsub a[aria-current]')?.dataset.nav || '', out = [];
    const list = (title, items) => { if (items.length) { const ul = el('ul', 'botlist'); ul.append(...items); out.push(el('h3', '', title), ul); } };
    const decide = data.items.filter(f => f.kind === 'decide'), rest = data.items.filter(f => f.kind !== 'decide'), here = rest.filter(f => f.page === now).slice(0, 5);
    list('Needs a decision', [...data.cases.map(c => link('/companion?tab=align', c.judge ? 'Settle: ' + c.label : 'Agree on: ' + c.label, c.who)), ...decide.map(f => link(f.href, f.title, f.todo))]);
    list('On this page', here.map(f => link(f.href, f.title, f.todo)));
    const more = data.open - decide.length - here.length;
    if (!out.length) out.push(el('p', '', 'Nothing needs you ' + (more ? 'here.' : 'right now.')));
    const all = el('p'), a = el('a', '', more > 0 ? 'See ' + more + ' more on the Companion page' : 'Open the Companion page'); a.href = '/companion'; all.append(a); out.push(all);
    body.replaceChildren(...out);
  }
  btn.onclick = async () => {
    panel?.remove();
    panel = el('dialog', 'helppanel botpanel'); panel.setAttribute('aria-labelledby', 'bottitle');
    const head = el('div', 'helptop'), h = el('h2', '', 'Companion'), x = el('button', 'helpx', '×'), body = el('div'); h.id = 'bottitle';
    x.type = 'button'; x.setAttribute('aria-label', 'Close Companion'); x.onclick = () => panel.close();
    head.append(h, x); body.append(el('p', '', 'Looking…')); panel.append(head, body);
    panel.onclick = e => { if (e.target === panel) panel.close(); };
    panel.onclose = e => e.target.remove();
    document.body.append(panel); panel.showModal();
    try { await load(); fill(body); } catch (e) { body.replaceChildren(el('p', '', e.message)); }
  };
  const quiet = () => { if (!document.hidden) load().catch(() => {}); };
  addEventListener('companion', quiet); // the Companion page says when something was dealt with
  quiet(); setInterval(quiet, 5 * 60e3);
}
