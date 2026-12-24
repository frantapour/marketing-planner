// In-app help: the Help panel, and the guides that point at the real controls. The words are in ui/guides.js.
{
  const { guides, terms, pages } = JSON.parse(document.getElementById('helpdata').textContent);
  const RUN = 'mp-help-run', DONE = 'mp-help-done', SEEN = 'mp-help-seen';
  const get = (store, k) => { try { return JSON.parse(store.getItem(k)); } catch { return null; } };
  const put = (store, k, v) => { try { v == null ? store.removeItem(k) : store.setItem(k, JSON.stringify(v)); } catch { /* private window: help still works on this page */ } };
  const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  const button = (text, cls, fn) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
  const helpBtn = document.querySelector('.apphelp');
  const pageNow = () => document.querySelector('.appsub a[aria-current]')?.dataset.nav || '';
  const shown = x => x.getClientRects().length > 0;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  function find(at) {
    for (const one of [].concat(at || [])) {
      const [css, text] = one.split('::');
      for (const x of document.querySelectorAll(css)) if (shown(x) && (!text || x.textContent.includes(text))) return x;
    }
    return null;
  }

  // ---- guides ----
  // run: { id, i, wait }. wait is set after the person presses a control, until its result shows.
  let run = get(sessionStorage, RUN), ring, card, drawn = '', placed = null;
  const guide = () => guides.find(g => g.id === run?.id);
  const step = () => guide()?.steps[run.i];
  const keep = () => put(sessionStorage, RUN, run);

  function openPage(id) {
    if (pageNow() === id) return;
    if (!window.AppNav?.go?.(id)) location.assign(pages[id].href);
  }
  function go(i) {
    const g = guide();
    if (i >= g.steps.length) return finish();
    run = { id: g.id, i: Math.max(0, i) };
    keep(); drawn = '';
    openPage(step().page);
    draw(true);
  }
  function start(id) { closePanel(); hello?.remove(); put(localStorage, SEEN, true); run = { id, i: 0 }; go(0); }
  function stop(focus = true) {
    run = null; keep(); drawn = ''; placed = null;
    ring?.remove(); card?.remove(); ring = card = null; document.body.style.paddingBottom = '';
    if (focus) helpBtn.focus({ preventScroll: true });
  }
  function finish() {
    const g = guide();
    put(localStorage, DONE, [...new Set([...(get(localStorage, DONE) || []), g.id])]);
    stop(false);
    openPanel(g.id);
  }
  function next() {
    const s = step();
    const target = s.open && pageNow() === s.page && find(s.at);
    target ? target.click() : go(run.i + 1); // the click is seen below and moves the guide on
  }

  document.addEventListener('click', e => {
    const s = run && step();
    if (!s || !(s.open || s.act) || run.wait || pageNow() !== s.page) return;
    const target = find(s.at);
    if (!target || !target.contains(e.target) || target.disabled) return;
    if (target.form && !target.form.checkValidity()) return; // the browser says what is missing; stay on this step
    if (s.filled && !find(s.filled)?.value.trim()) return;
    run.wait = Date.now(); keep(); // kept, because the press may load another page
    setTimeout(settle, 150);
  }, true);

  // After a press: move on when the result is there, or go back to waiting for the person.
  function settle() {
    if (!run?.wait) return;
    const s = step(), after = guide().steps[run.i + 1];
    const ok = s.leaves ? pageNow() === after.page : s.done ? find(s.done) : true;
    if (ok) return go(run.i + 1);
    if (Date.now() - run.wait > 6000) { delete run.wait; keep(); drawn = ''; draw(); return; }
    setTimeout(settle, 200);
  }

  function draw(focus) {
    const s = run && step();
    if (!s) return;
    const here = pageNow() === s.page, target = here && find(s.at);
    const key = [run.id, run.i, here, !!target].join();
    if (key !== drawn) { drawn = key; fillCard(s, here, target); settleBy = Date.now() + 1500; if (focus || card.dataset.focus) { card.focus({ preventScroll: true }); delete card.dataset.focus; } }
    document.body.style.paddingBottom = phone() ? card.offsetHeight + 24 + 'px' : ''; // room to scroll the last control clear of the card
    if (target && Date.now() < settleBy) reveal(target); // again for a moment, as pages finish loading after the step opens
    place(target);
  }
  // Once the person scrolls, leave the page where they put it.
  let settleBy = 0;
  for (const ev of ['wheel', 'touchmove', 'keydown']) addEventListener(ev, () => { settleBy = 0; }, { passive: true });

  function fillCard(s, here, target) {
    const g = guide(), last = run.i === g.steps.length - 1;
    if (!card) {
      ring = el('div', 'helpring'); ring.setAttribute('aria-hidden', 'true');
      card = el('section', 'helpcard'); card.tabIndex = -1;
      card.setAttribute('role', 'dialog'); card.setAttribute('aria-labelledby', 'helpstep');
      card.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); stop(); } };
      document.body.append(ring, card);
      card.dataset.focus = 1;
    }
    const top = el('div', 'helptop');
    const x = button('×', 'helpx', () => stop()); x.setAttribute('aria-label', 'Close guide');
    top.append(el('span', '', `${g.title} · ${run.i + 1}\u00a0of\u00a0${g.steps.length}`), x);
    const h = el('h2', '', s.title); h.id = 'helpstep';
    const nav = el('div', 'helpnav');
    if (run.i) nav.append(button('Back', '', () => go(run.i - 1)));
    const body = [top, h];
    if (!here) {
      body.push(el('p', '', `This step is on the ${pages[s.page].label} page.`));
      nav.append(button('Take me there', 'primary', () => { openPage(s.page); draw(true); }));
    } else {
      body.push(el('p', '', s.text));
      if (s.tip) { const t = el('p', 'helptip'); t.append(el('b', '', 'Tip: '), s.tip); body.push(t); }
      if (!target) body.push(el('p', 'helphint', 'This is not on the page right now. It may need an earlier step first, or more data.'));
      else if (s.act) body.push(el('p', 'helphint', 'Your turn: press the highlighted button.'));
      nav.append(button(last ? 'Finish' : s.act && target ? 'Skip' : 'Next', s.act && target ? '' : 'primary', next));
    }
    card.replaceChildren(...body, nav);
  }

  const phone = () => innerWidth <= 700;
  function reveal(target) {
    if (target.closest('.appbar')) return;
    target.scrollIntoView({ block: 'nearest', inline: 'nearest' }); // wide tables scroll sideways
    const r = target.getBoundingClientRect(), bar = document.querySelector('.appbar').offsetHeight + 12;
    const room = innerHeight - (phone() ? card.offsetHeight + 24 : 12);
    if (r.top >= bar && r.bottom <= room) return;
    const y = r.height > room - bar ? r.top - bar : r.top - bar - (room - bar - r.height) / (phone() ? 2 : 3);
    scrollTo({ top: scrollY + y, behavior: calm.matches ? 'auto' : 'smooth' });
  }
  function place(target) {
    if (!card) return;
    ring.hidden = !target;
    const w = card.offsetWidth, h = card.offsetHeight, gap = 14, m = 12;
    let left = innerWidth - w - m, top = innerHeight - h - m; // corner: no target, or one that fills the screen
    if (target) {
      const r = target.getBoundingClientRect();
      Object.assign(ring.style, { left: r.left - 5 + 'px', top: r.top - 5 + 'px', width: r.width + 10 + 'px', height: r.height + 10 + 'px' });
      if (!phone()) {
        const x = Math.min(Math.max(r.left, m), innerWidth - w - m), y = Math.min(Math.max(r.top, m), innerHeight - h - m);
        const spot = [[r.bottom + gap + h < innerHeight, x, r.bottom + gap], [r.top - gap - h > 0, x, r.top - gap - h], [r.right + gap + w < innerWidth, r.right + gap, y], [r.left - gap - w > 0, r.left - gap - w, y]].find(p => p[0]);
        if (spot) [, left, top] = spot;
      }
    }
    if (phone()) { left = m; top = innerHeight - h - m; }
    const at = left + ',' + top;
    if (at !== placed) { placed = at; card.style.left = left + 'px'; card.style.top = top + 'px'; }
  }
  // Pages redraw themselves often, so the target is looked up again rather than remembered.
  setInterval(() => { if (run && !run.wait) draw(); }, 300);
  for (const ev of ['scroll', 'resize']) addEventListener(ev, () => { if (run && card) place(pageNow() === step().page && find(step().at)); }, { passive: true, capture: true });

  // ---- Help panel ----
  let panel;
  function closePanel() { panel?.close(); }
  function openPanel(finished) {
    if (run) stop(false);
    hello?.remove();
    panel?.remove();
    const done = get(localStorage, DONE) || [], now = pageNow();
    panel = el('dialog', 'helppanel'); panel.setAttribute('aria-labelledby', 'helptitle');
    const head = el('div', 'helptop'), h = el('h2', '', 'Help'); h.id = 'helptitle';
    const x = button('×', 'helpx', closePanel); x.setAttribute('aria-label', 'Close help');
    head.append(h, x);
    const ended = guides.find(g => g.id === finished), note = el('p', 'helpdone', ended ? `Done: ${ended.title}. What next?` : '');
    note.setAttribute('role', 'status'); note.hidden = !ended;
    const q = el('input'); q.type = 'search'; q.placeholder = 'How to…, or a word you want explained'; q.setAttribute('aria-label', 'Search the guides');
    const list = el('div', 'helplist');
    const item = g => {
      const b = button('', 'helpitem', () => start(g.id));
      b.append(el('b', '', g.title), el('span', '', `${g.intro} ${g.steps.length} steps.`));
      if (done.includes(g.id)) b.append(el('span', 'tag ok', 'Done'));
      return b;
    };
    const show = () => {
      const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
      const hit = guides.filter(g => words.every(w => [g.title, g.intro, ...g.steps.flatMap(s => [s.title, s.text, s.tip || ''])].join(' ').toLowerCase().includes(w)));
      const here = words.length ? [] : hit.filter(g => g.group !== 'Start here' && g.steps[0].page === now), groups = new Map();
      if (here.length) groups.set('On this page', here);
      for (const g of hit) if (!here.includes(g)) groups.set(g.group, [...(groups.get(g.group) || []), g]);
      list.replaceChildren(...[...groups].flatMap(([name, gs]) => [el('h3', '', name), ...gs.map(item)]));
      const known = terms.filter(t => words.every(w => t.join(' ').toLowerCase().includes(w)));
      if (known.length) {
        const box = el('details', 'helpterms'), dl = el('dl');
        box.open = words.length > 0;
        for (const [word, means] of known) dl.append(el('dt', '', word), el('dd', '', means));
        box.append(el('summary', '', 'What the words mean'), dl); list.append(box);
      }
      if (!hit.length && !known.length) list.append(el('p', '', 'Nothing matches. Try one word, such as budget or report.'));
    };
    q.oninput = show; show();
    panel.append(head, note, q, list);
    panel.onclick = e => { if (e.target === panel) closePanel(); };
    panel.onclose = e => e.target.remove();
    document.body.append(panel);
    panel.showModal();
  }
  helpBtn.onclick = () => openPanel();

  // ---- first visit ----
  let hello;
  if (!run && !get(localStorage, SEEN) && pageNow() === 'overview') {
    const away = () => { put(localStorage, SEEN, true); hello.remove(); };
    hello = el('section', 'helpcard helphello'); hello.setAttribute('aria-label', 'Welcome');
    const nav = el('div', 'helpnav');
    nav.append(button('Not now', '', away), button('Take the tour', 'primary', () => start('tour')));
    hello.append(el('h2', '', 'New here?'), el('p', '', `See what each part of the planner is for in ${guides[0].steps.length} short steps. You can find it later under Help.`), nav);
    document.body.append(hello);
  }
  if (run) guide() && step() ? (run.wait ? settle() : draw(true)) : stop(false);
}
