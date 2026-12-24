// Shared navigation. A page that can switch views without reloading sets AppNav.go = id => true when it did.
{
  const all = s => [...document.querySelectorAll(s)];
  const menu = document.querySelector('.appmenu');
  const open = on => { document.body.classList.toggle('menuopen', on); menu.setAttribute('aria-expanded', String(on)); };
  window.AppNav = {
    go: null,
    set(id) {
      const a = document.querySelector('.appsub a[data-nav="' + id + '"]');
      if (!a) return;
      for (const x of all('.appsub a')) x === a ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current');
      const g = a.parentElement.dataset.group;
      for (const x of all('.appnav [data-group],.appsub [data-group]')) x.classList.toggle('on', x.dataset.group === g);
      document.title = a.textContent + ' · Wetility Group Marketing Planner';
      if (a.parentElement.scrollWidth > innerWidth) a.scrollIntoView({ block: 'nearest', inline: 'center' });
    },
  };
  menu.onclick = () => open(menu.getAttribute('aria-expanded') !== 'true');
  // On a phone, filters stay folded away until asked for.
  document.addEventListener('click', e => { const b = e.target.closest?.('.fold'); if (b) b.setAttribute('aria-expanded', String(b.getAttribute('aria-expanded') !== 'true')); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') { open(false); menu.focus(); } });
  document.addEventListener('click', e => {
    const a = e.target.closest?.('a[data-nav]');
    if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    if (AppNav.go?.(a.dataset.nav)) { e.preventDefault(); open(false); }
  });
}
