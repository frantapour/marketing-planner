// The Companion on every page: a count when something needs a decision, and a panel with what is worth knowing here.
{
  const btn = document.querySelector('.appbot'), badge = btn.querySelector('span');
  const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  const link = (href, title, text) => { const li = el('li'), a = el('a'); a.href = href; a.append(el('b', '', title), el('span', '', text)); li.append(a); return li; };
  const button = (text, fn, cls) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
  const send = async (url, d) => { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) }), j = await r.json().catch(() => ({})); if (!r.ok) throw Error(j.error || (r.status === 401 ? 'You are signed out. Reload to sign in.' : 'Something went wrong. Try again.')); return j; };
  let data = null, panel;
  async function load() {
    const r = await fetch('/api/companion?brief', { cache: 'no-store' });
    if (!r.ok) throw Error(r.status === 401 ? 'You are signed out. Reload to sign in.' : 'The Companion cannot be reached right now.');
    data = await r.json();
    badge.hidden = !data.needsYou; badge.textContent = data.needsYou;
    window.companionBrief = data; dispatchEvent(new Event('companion-brief')); // Overview lists the first few
    btn.setAttribute('aria-label', data.needsYou ? 'Companion, ' + data.needsYou + ' waiting for you' : 'Companion');
  }
  function fill(body) {
    const now = document.querySelector('.appsub a[aria-current]')?.dataset.nav || '', out = [];
    const list = (title, items) => { if (items.length) { const ul = el('ul', 'botlist'); ul.append(...items); out.push(el('h3', '', title), ul); } };
    const decide = data.items.filter(f => f.kind === 'decide'), told = data.items.filter(f => f.kind === 'told').length, rest = data.items.filter(f => !['decide', 'told'].includes(f.kind)), here = rest.filter(f => f.page === now).slice(0, 5);
    list('You asked me to tell you', data.items.filter(f => f.kind === 'told').map(f => link(f.href, f.title, f.why)));
    list('Needs a decision', [...data.cases.map(c => link('/companion?tab=align', c.judge ? 'Settle: ' + c.label : 'Agree on: ' + c.label, c.who)), ...decide.map(f => link(f.href, f.title, f.todo))]);
    list('On this page', here.map(f => link(f.href, f.title, f.todo)));
    const more = data.open - decide.length - told - here.length;
    if (!out.length) out.push(el('p', '', 'Nothing needs you ' + (more ? 'here.' : 'right now.')));
    const all = el('p'), a = el('a', '', more > 0 ? 'See ' + more + ' more on the Companion page' : 'Open the Companion page'); a.href = '/companion'; all.append(a); out.push(all);
    body.replaceChildren(...out);
  }

  // ---- Ask and Instruct ----
  // Ask answers from the planner. Instruct first shows how the words were understood; only Save keeps them.
  const MODES = { ask: ['Ask', 'Ask about the plans', 'What is due this week?'], tell: ['Instruct', 'Tell me what to watch for', 'Warn me a week before a gate'] };
  function talk(refresh) {
    const box = el('section', 'bottalk'), seg = el('div', 'botmodes'), form = el('form'), label = el('label', '', ''), input = el('input'), go = el('button', 'primary'), out = el('div', 'botsaid'), mine = el('div');
    let mode = 'ask', editing = null, turn = 0;
    input.maxLength = 300; input.required = true; input.autocomplete = 'off'; out.setAttribute('role', 'status'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'What do you want to do?');
    const note = text => el('p', 'botnote', text), again = text => { input.value = text; form.requestSubmit(); };
    const tries = list => { const d = el('div', 'bottries'); d.append(...list.map(x => button(x, () => again(x)))); return d; };
    function set(to, keep) {
      mode = to; editing = null; turn++;
      seg.replaceChildren(...Object.entries(MODES).map(([k, [name]]) => { const b = button(name, () => { set(k); input.focus(); }); b.setAttribute('aria-pressed', k === mode); return b; }));
      label.replaceChildren(MODES[mode][1], input); input.placeholder = MODES[mode][2]; go.textContent = MODES[mode][0] === 'Ask' ? 'Ask' : 'Check it';
      if (!keep) { input.value = ''; out.replaceChildren(...(mode === 'tell' ? [note('I show you how I understood it before anything is saved. I never change a plan, a budget or a post.')] : [])); }
      list();
    }
    function list() {
      if (mode !== 'tell' || !data?.told.length) return mine.replaceChildren();
      const ul = el('ul', 'botlist');
      ul.append(...data.told.map(i => {
        const li = el('li', 'bottold'), acts = el('div', 'botacts'), run = async (d, b) => { b.disabled = true; try { await send('/api/companion', d); await refresh(); list(); out.replaceChildren(); } catch (e) { b.disabled = false; out.replaceChildren(note(e.message)); } };
        li.append(el('b', '', i.text), el('span', '', i.means), el('span', '', (i.mine ? (i.all ? 'For everyone' : 'Only for you') : 'For everyone, by ' + i.by) + (i.on ? '' : i.mine ? ' · switched off' : ' · switched off for you')));
        const sw = button(i.on ? 'Switch off' : 'Switch on', () => run({ action: 'switch', id: i.id, on: !i.on }, sw)); acts.append(sw);
        if (i.edit) { const del = button('Delete', () => run({ action: 'forget', id: i.id }, del)); acts.append(button('Edit', () => { set('tell'); editing = i.id; input.value = i.text; input.focus(); }), del); }
        for (const b of acts.children) b.setAttribute('aria-label', b.textContent + ': ' + i.text);
        li.append(acts); return li;
      }));
      mine.replaceChildren(el('h3', '', 'What I follow'), ul);
    }
    function answer(a) {
      const parts = [el('p', a.ok ? 'botanswer' : '', a.text)];
      if (a.items.length) { const ul = el('ul', 'botlist'); ul.append(...a.items.map(i => { const li = link(i.href, i.title, i.text); if (i.guide) li.firstChild.onclick = () => { try { sessionStorage.setItem('mp-help-run', JSON.stringify({ id: i.guide, i: 0 })); } catch { /* private window: the page opens without the guide */ } }; return li; })); parts.push(ul); }
      if (a.more) parts.push(note('And ' + a.more + ' more. Add a brand, an initiative or a week to narrow it down.'));
      if (a.tries?.length) parts.push(tries(a.tries));
      if (a.note) parts.push(note(a.note));
      if (a.instruct) parts.push(button('Use it as an instruction', () => { const v = input.value; set('tell', true); again(v); }));
      return parts;
    }
    function check(p, text) {
      if (!p.ok) return [el('p', '', p.text), ...(p.tries?.length ? [tries(p.tries)] : []), ...(p.ask ? [button('Ask it instead', () => { const v = input.value; set('ask', true); again(v); })] : [])];
      const parts = [el('p', 'botanswer', 'This is how I understand it: ' + p.means), ...(p.now ? [note(p.now)] : [])], id = editing;
      let all;
      if (p.choose) { const l = el('label', 'botall'); all = el('input'); all.type = 'checkbox'; all.checked = p.everyone; l.append(all, 'Do this for everyone, not only for me'); parts.push(l); }
      else parts.push(note(p.only === 'all' ? 'This holds for everyone.' : 'This holds only for you.'));
      const acts = el('div', 'botacts'), save = button('Save', async () => {
        save.disabled = true;
        try { await send('/api/companion', { action: 'instruct', text, everyone: !!all?.checked, ...(id ? { id } : {}) }); await refresh(); set('tell'); const done = note('Saved. I follow it from now on.'); if (p.only === 'all') { const a = el('a', '', 'See it under Wording rules'); a.href = '/companion?tab=watch'; done.append(' ', a, '.'); } out.replaceChildren(done); input.focus(); }
        catch (e) { save.disabled = false; out.append(note(e.message)); }
      }, 'primary');
      acts.append(save, button('Not what I meant', () => { out.replaceChildren(note('Nothing is saved. Say it another way, or use one of these:'), tries(['Flag any post that says "free forever"', 'Warn me a week before a gate', 'Tell me when a budget changes'])); input.focus(); }));
      parts.push(acts); return parts;
    }
    form.onsubmit = async e => {
      e.preventDefault(); const text = input.value.trim(), now = ++turn, asking = mode === 'ask'; if (!text) return;
      out.replaceChildren(note(asking ? 'Looking…' : 'Reading…'));
      try { const r = await send('/api/companion/' + (asking ? 'ask' : 'instruct'), asking ? { q: text } : { text }); if (now === turn) out.replaceChildren(...(asking ? answer(r) : check(r, text))); }
      catch (x) { if (now === turn) out.replaceChildren(note(x.message)); }
    };
    const line = el('div', 'botline'); line.append(label, go); form.append(line); box.append(seg, form, out, mine); set('ask');
    return { box, list };
  }

  btn.onclick = async () => {
    panel?.remove();
    panel = el('dialog', 'helppanel botpanel'); panel.setAttribute('aria-labelledby', 'bottitle');
    const head = el('div', 'helptop'), h = el('h2', '', 'Companion'), x = el('button', 'helpx', '×'), body = el('div'); h.id = 'bottitle';
    x.type = 'button'; x.setAttribute('aria-label', 'Close Companion'); x.onclick = () => panel.close();
    const said = talk(async () => { await load(); fill(body); });
    head.append(h, x); body.append(el('p', '', 'Looking…')); panel.append(head, said.box, body);
    panel.onclick = e => { if (e.target === panel) panel.close(); };
    panel.onclose = e => e.target.remove();
    document.body.append(panel); panel.showModal();
    try { await load(); fill(body); said.list(); } catch (e) { body.replaceChildren(el('p', '', e.message)); }
  };
  const quiet = () => { if (!document.hidden) load().catch(() => {}); };
  addEventListener('companion', quiet); // the Companion page says when something was dealt with
  quiet(); setInterval(quiet, 5 * 60e3);
}
