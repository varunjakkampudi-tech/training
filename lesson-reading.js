(() => {
  const drawer = document.getElementById('sidebar');
  const control = document.getElementById('menuBtn');
  if (!drawer || !control) return;

  const compact = window.matchMedia('(max-width: 900px)');
  const isOpen = () => drawer.classList.contains('open');
  let drawerHadFocus = drawer.contains(document.activeElement);
  control.setAttribute('aria-controls', drawer.id);
  const sync = () => control.setAttribute('aria-expanded', String(isOpen()));
  sync();
  new MutationObserver(sync).observe(drawer, {attributeFilter: ['class']});

  drawer.addEventListener('click', (event) => {
    const link = event.target instanceof Element && event.target.closest('a[href^="#"]');
    if (!link || !compact.matches || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    // Existing guide handlers still own switching the drawer and changing the URL.
    const fragment = link.getAttribute('href').slice(1);
    const target = document.getElementById(fragment);
    if (!target) return;
    requestAnimationFrame(() => {
      if (isOpen()) return;
      if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
      target.focus({preventScroll:true});
    });
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || !compact.matches || !isOpen()) return;
    if (event.target !== control && !drawer.contains(event.target)) return;
    event.preventDefault();
    drawer.classList.remove('open');
    control.focus();
  });
  document.addEventListener('focusin', (event) => {
    drawerHadFocus = drawer.contains(event.target);
    if (compact.matches && isOpen() && event.target !== control && !drawerHadFocus) {
      drawer.classList.remove('open');
    }
  });
  compact.addEventListener('change', () => {
    // No saved lesson or quiz state is stored or changed by this navigation helper.
    if (!compact.matches) {
      drawer.classList.remove('open');
    } else if (!isOpen() && (drawer.contains(document.activeElement) ||
      (drawerHadFocus && document.activeElement === document.body))) {
      control.focus({preventScroll:true});
    }
  });
})();

// Unlabeled native pre blocks are readable in order. Give only those whose
// contents overflow a tab stop, without altering authored tab orders.
(() => {
  const content = document.querySelector('main');
  if (!content) return;
  const regions = [...content.querySelectorAll('pre, .diagram, figure')].filter(region =>
    !region.hasAttribute('tabindex') && !region.matches('figure:has(pre, .diagram, .lesson-table-scroll)'));
  if (!regions.length) return;
  const managed = new WeakSet();
  let frame = 0;
  const schedule = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      for (const region of regions) {
        const overflow = region.clientWidth > 0 && region.scrollWidth > region.clientWidth + 2;
        const scrollable = overflow && ['auto', 'scroll'].includes(getComputedStyle(region).overflowX);
        if (scrollable && !region.hasAttribute('tabindex')) {
          managed.add(region);
          region.tabIndex = 0;
        } else if (!scrollable && managed.has(region) && document.activeElement !== region) {
          managed.delete(region);
          region.removeAttribute('tabindex');
        }
      }
    });
  };
  new ResizeObserver(schedule).observe(content);
  content.addEventListener('toggle', schedule, true);
  content.addEventListener('focusout', (event) => {
    if (managed.has(event.target)) schedule();
  });
  window.addEventListener('resize', schedule, {passive:true});
  document.fonts?.ready.then(schedule);
  schedule();
})();
