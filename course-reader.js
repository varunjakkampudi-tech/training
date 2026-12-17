// Enhance existing lesson anchors without replacing their content or history.
(() => {
  const main = document.querySelector('main');
  if (!main) return;
  const lessons = [...main.querySelectorAll('section[id]')]
    .filter(section => !section.parentElement.closest('section'));
  if (lessons.length < 2) return;
  const element = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const title = node => node.textContent.trim().replace(/\s+/g, ' ').replace(/^\d+[a-z]?[. ·:–-]+/i, '');
  const labels = lessons.map(section => title(section.querySelector('h2,h3') ||
    document.querySelector('a[href="#' + CSS.escape(section.id) + '"]') || section).slice(0,120));
  const bar = element('div', '', 'reader-bar');
  const count = element('span');
  const select = element('select');
  select.setAttribute('aria-label','Choose a lesson');
  lessons.forEach((lesson, i) => select.add(new Option((i+1) + '. ' + labels[i],lesson.id)));
  const mode = element('button','Full guide');
  mode.type = 'button';
  const step = element('progress');
  step.max = lessons.length;
  step.setAttribute('aria-label','Position in course');
  bar.append(count, select, mode, step);
  const pager = element('div', '', 'reader-pager');
  const prev = element('a');
  const next = element('a');
  pager.append(prev, next);
  const outlines = [...document.querySelectorAll('nav[aria-label="On this page"],body > nav[aria-label="Course outline"]')];
  for (const nav of outlines) {
    if (nav.closest('aside')) continue;
    // Preserve navigation to subtopics and resources outside lesson sections.
    const other = element('optgroup');
    other.label = 'More topics';
    for (const link of nav.querySelectorAll('a[href^="#"]')) {
      const id = link.hash.slice(1);
      if (document.getElementById(id) && !lessons.some(item => item.id === id))
        other.append(new Option(title(link),id));
    }
    if (other.children.length) select.append(other);
    nav.classList.add('reader-old-outline');
  }
  const first = lessons[0];
  first.before(bar);
  let all = false;
  let index = 0;
  const getTarget = () => {
    try { return document.getElementById(decodeURIComponent(location.hash.slice(1))); }
    catch { return null; }
  };
  function show(target, move) {
    const chapter = lessons.findIndex(item => item.contains(target));
    if (chapter >= 0) index = chapter;
    else if (!target || target === main) index = 0;
    else {
      const child = lessons.findIndex(item => target.contains(item));
      if (child >= 0) index = child;
    }
    const current = lessons[index];
    lessons.forEach((lesson,i) => lesson.classList.toggle('reader-away', !all && i !== index));
    count.textContent = all ? lessons.length + ' lessons' : (index+1) + ' of ' + lessons.length;
    step.value = index+1;
    step.hidden = all;
    mode.textContent = all ? 'One lesson' : 'Full guide';
    mode.setAttribute('aria-pressed', String(all));
    select.value = current.id;
    prev.href = index ? '#' + lessons[index-1].id : './index.html';
    prev.textContent = index ? '← Previous' : '← Library';
    next.href = index+1 < lessons.length ? '#' + lessons[index+1].id : './index.html';
    next.textContent = index+1 < lessons.length ? 'Next · ' + labels[index+1] + ' →' : 'Back to library →';
    pager.hidden = all;
    current.after(pager);
    if (move && target) {
      const dest = target === current ? bar : target;
      if (!target.hasAttribute('tabindex') && !target.matches('a,button,input,select,summary')) target.tabIndex = -1;
      target.focus({preventScroll:true});
      dest.scrollIntoView({block:'start'});
    }
  }
  select.onchange = () => {
    if (location.hash === '#' + select.value) show(getTarget(),true);
    else location.hash = select.value;
  };
  mode.onclick = () => {
    all = !all;
    show(lessons[index],false);
    bar.scrollIntoView({block:'start'});
  };
  window.addEventListener('hashchange', () => show(getTarget(),true));
  document.addEventListener('click', e => {
    const link = e.target.closest('a[href^="#"]');
    if (link && link.hash === location.hash && !e.defaultPrevented) show(getTarget(),true);
  });
  // Keep the existing menu's active marker in sync when other sections are hidden.
  const drawer = document.querySelector('#sidebar');
  if (drawer) {
    const sync = () => {
      if (all) return;
      const active = '#' + lessons[index].id;
      for (const a of drawer.querySelectorAll('a[href^="#"]')) {
        a.classList.toggle('active', a.hash === active);
        if (a.hash === active) a.setAttribute('aria-current','location');
        else a.removeAttribute('aria-current');
      }
    };
    window.addEventListener('scroll', sync, {passive:true});
    window.addEventListener('hashchange',sync);
    mode.addEventListener('click',sync);
    requestAnimationFrame(sync);
  }
  document.body.classList.add('reading-course');
  const target = getTarget();
  show(target, !!target);
})();
