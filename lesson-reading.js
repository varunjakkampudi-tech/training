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
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || !compact.matches || !isOpen()) return;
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

// Preserve each guide's existing label matching and add the same feedback
// after the guide's input handler has shown or hidden its links.
(() => {
  const filter = document.querySelector('#sidebar #navSearch');
  const search = filter?.closest('.search');
  const nav = document.querySelector('#sidebar :is(#nav, #guide-nav)');
  if (!search || !nav) return;

  const groups = [];
  let group = { heading: null, links: [] };
  groups.push(group);
  for (const item of nav.querySelectorAll(':scope > .section-title, :scope > a[href^="#"]')) {
    if (item.classList.contains('section-title')) {
      group = { heading: item, links: [] };
      groups.push(group);
    } else {
      group.links.push(item);
    }
  }
  const total = groups.reduce((sum, entry) => sum + entry.links.length, 0);
  if (!total) return;

  filter.setAttribute('aria-controls', nav.id);
  const feedback = document.createElement('div');
  feedback.className = 'lesson-topic-feedback';
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-atomic', 'true');
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.textContent = 'Clear';
  clear.setAttribute('aria-label', 'Clear topic filter');
  feedback.append(status, clear);
  search.append(feedback);

  const sync = () => {
    const filtering = filter.value !== '';
    let visible = 0;
    for (const { heading, links } of groups) {
      // Existing in-page filters write element.style.display; no layout reads.
      const matches = filtering ? links.filter(link => link.style.display !== 'none').length : links.length;
      visible += matches;
      if (heading) heading.hidden = filtering && matches === 0;
    }
    const count = visible + (visible === 1 ? ' lesson' : ' lessons');
    const next = !filtering ? count : visible ? count + ' found' : 'No matching lessons. Try a different word.';
    clear.hidden = !filtering;
    if (status.textContent !== next) status.textContent = next;
  };
  const reset = () => {
    filter.value = '';
    filter.focus();
    filter.dispatchEvent(new Event('input', { bubbles: true }));
  };

  search.addEventListener('input', sync);
  filter.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && filter.value && !event.isComposing) {
      event.preventDefault();
      reset();
    }
  });
  clear.addEventListener('click', reset);
  // Also synchronize prefilled/restored input with the original filter.
  if (filter.value) filter.dispatchEvent(new Event('input', { bubbles: true }));
  else sync();
})();
