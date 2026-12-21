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
  const mode = element('button','Show full guide');
  mode.type = 'button';
  const step = element('progress');
  step.max = lessons.length;
  step.setAttribute('aria-label','Position in course');
  bar.append(count, select, step);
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
  const courseHeading = document.querySelector('h1');
  const course = courseHeading.textContent.trim().replace(/\s+/g, ' ');
  const header = element('header', '', 'reader-header');
  const home = element('a');
  home.innerHTML = '<svg class="reader-logo" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7z"/></svg><span>Tech Learning Library</span>';
  home.href = './index.html';
  const outlineButton = element('button', 'Lessons');
  const size = element('button', 'A+', 'reader-size-button');
  size.setAttribute('aria-label', 'A+ larger text');
  const focus = element('button', 'Focus');
  courseHeading.classList.add('reader-course');
  courseHeading.textContent = course;
  const menuButton = element('button', 'More', 'reader-menu-button');
  menuButton.setAttribute('aria-label', 'More options');
  menuButton.setAttribute('aria-haspopup', 'true');
  menuButton.setAttribute('aria-expanded', 'false');
  const menu = element('div', '', 'reader-menu');
  menu.hidden = true;
  const libraryLink = element('a', 'Back to Courses');
  libraryLink.href = './index.html';
  menu.append(mode, libraryLink);
  header.append(home, courseHeading, outlineButton, size, focus, menuButton, menu);
  const closeMenu = (restoreFocus = false) => {
    if (menu.hidden) return;
    menu.hidden = true;
    menuButton.setAttribute('aria-expanded', 'false');
    if (restoreFocus) menuButton.focus();
  };
  menuButton.onclick = () => {
    menu.hidden = !menu.hidden;
    menuButton.setAttribute('aria-expanded', String(!menu.hidden));
  };
  document.addEventListener('click', e => {
    if (!menu.contains(e.target) && e.target !== menuButton) closeMenu();
  });
  const outline = element('nav', '', 'reader-outline');
  outline.id = 'lesson-outline';
  outline.setAttribute('aria-label', 'Course lessons');
  outlineButton.setAttribute('aria-controls', outline.id);
  outlineButton.setAttribute('aria-expanded', 'false');
  const words = main.textContent.trim().split(/\s+/).length;
  const minutes = Math.max(1, Math.round(words / 180));
  const duration = minutes >= 60 ? Math.floor(minutes / 60) + 'h ' + String(minutes % 60).padStart(2, '0') + 'm' : minutes + 'm';
  outline.append(element('strong', 'Course curriculum'), element('p', lessons.length + ' lessons • ' + duration + ' read'));
  const groups = new Map();
  let category = '';
  const categories = new Map();
  for (const node of document.querySelectorAll('#nav .section-title, #nav a[href^="#"]')) {
    if (node.matches('.section-title')) category = title(node);
    else categories.set(node.hash, category);
  }
  const groupNames = [];
  const choices = lessons.map((lesson, i) => {
    const label = lesson.querySelector('.lesson')?.textContent.split('·')[0].split('/')[0].trim();
    const group = categories.get('#' + lesson.id) || label ||
      (lessons.length <= 12 ? 'Course lessons' : 'Lessons ' + (Math.floor(i / 8) * 8 + 1) + '–' + Math.min(lessons.length, Math.floor(i / 8) * 8 + 8));
    groupNames.push(group);
    if (!groups.has(group)) {
      const node = element('details');
      node.append(element('summary', (groups.size + 1) + '. ' + group));
      outline.append(node);
      groups.set(group, node);
    }
    const link = element('a', labels[i]);
    link.href = '#' + lesson.id;
    groups.get(group).append(link);
    return link;
  });
  const visitedKey = 'visited:' + location.pathname;
  let visited = new Set();
  try { visited = new Set(JSON.parse(localStorage.getItem(visitedKey) || '[]')); } catch {}
  const markVisited = id => {
    if (visited.has(id)) return;
    visited.add(id);
    try { localStorage.setItem(visitedKey, JSON.stringify([...visited])); } catch {}
  };
  const crumb = element('span', '', 'reader-crumb');
  bar.prepend(crumb);
  outlineButton.onclick = () => {
    const open = outlineButton.getAttribute('aria-expanded') !== 'true';
    outlineButton.setAttribute('aria-expanded', String(open));
    outline.classList.toggle('reader-open', open);
  };
  outline.addEventListener('click', event => {
    if (event.target.closest('a') && outline.classList.contains('reader-open')) outlineButton.click();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (!menu.hidden) closeMenu(true);
    else if (outline.classList.contains('reader-open')) {
      outlineButton.click();
      outlineButton.focus();
    }
  });
  size.onclick = () => size.setAttribute('aria-pressed', String(document.body.classList.toggle('reader-large')));
  focus.onclick = () => {
    focus.setAttribute('aria-pressed', String(document.body.classList.toggle('reader-focus')));
    outline.classList.remove('reader-open');
    outlineButton.setAttribute('aria-expanded', 'false');
  };
  size.setAttribute('aria-pressed', 'false');
  focus.setAttribute('aria-pressed', 'false');
  document.body.prepend(header, outline);
  const syncHeaderHeight = () => {
    document.documentElement.style.setProperty('--reader-header-height',
      Math.ceil(header.getBoundingClientRect().height) + 'px');
  };
  syncHeaderHeight();
  const syncBarHeight = () => {
    document.documentElement.style.setProperty('--reader-bar-height',
      Math.ceil(bar.getBoundingClientRect().height) + 'px');
  };
  syncBarHeight();
  if ('ResizeObserver' in window) {
    new ResizeObserver(syncHeaderHeight).observe(header);
    new ResizeObserver(syncBarHeight).observe(bar);
  } else addEventListener('resize', () => { syncHeaderHeight(); syncBarHeight(); }, { passive: true });
  const first = lessons[0];
  first.before(bar);
  let all = false;
  let index = 0;
  const getTarget = () => {
    try { return document.getElementById(decodeURIComponent(location.hash.slice(1))); }
    catch { return null; }
  };
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  function show(target, move, smooth = true) {
    const chapter = lessons.findIndex(item => item.contains(target));
    if (chapter >= 0) index = chapter;
    else if (!target || target === main) index = 0;
    else {
      const child = lessons.findIndex(item => target.contains(item));
      if (child >= 0) index = child;
    }
    const current = lessons[index];
    lessons.forEach((lesson,i) => lesson.classList.toggle('reader-away', !all && i !== index));
    count.textContent = all ? lessons.length + ' lessons' : 'Lesson ' + (index+1) + ' of ' + lessons.length + '  |  position in course';
    crumb.innerHTML = '';
    crumb.append(groupNames[index] + '  /  ', element('strong', labels[index]));
    markVisited(current.id);
    try {
      localStorage.setItem('training:last-read', JSON.stringify({
        file: location.pathname.split('/').pop(), lessonId: current.id, lesson: labels[index]
      }));
    } catch {}
    choices.forEach((link, i) => {
      const seen = visited.has(lessons[i].id) && i !== index;
      link.classList.toggle('reader-visited', seen);
      link.title = seen ? 'Visited' : '';
      link.setAttribute('aria-label', labels[i] + (seen ? ' (visited)' : ''));
      link.classList.toggle('reader-before', i < index);
      link.classList.toggle('reader-current', i === index);
      link.classList.toggle('reader-after', i > index);
      if (i === index) {
        link.setAttribute('aria-current', 'location');
        link.parentElement.open = true;
      } else link.removeAttribute('aria-current');
    });
    step.value = index+1;
    step.hidden = all;
    mode.textContent = all ? 'Show one lesson' : 'Show full guide';
    mode.setAttribute('aria-pressed', String(all));
    select.value = current.id;
    prev.href = index ? '#' + lessons[index-1].id : './index.html';
    prev.textContent = index ? '← Previous' : '← Courses';
    next.href = index+1 < lessons.length ? '#' + lessons[index+1].id : './index.html';
    next.textContent = index+1 < lessons.length ? 'Next  →' : 'Back to Courses  →';
    next.setAttribute('aria-label', index+1 < lessons.length ? 'Next lesson: ' + labels[index+1] : 'Back to Courses');
    pager.hidden = all;
    current.after(pager);
    if (move && target) {
      // Next/Previous/outline: land at the very top of the topic heading,
      // below the sticky header + reader bar (scroll-margin in CSS).
      const heading = target === current ? (current.querySelector('h2,h3') || current) : target;
      if (!heading.hasAttribute('tabindex') && !heading.matches('a,button,input,select,summary')) heading.tabIndex = -1;
      current.classList.remove('reader-enter'); void current.offsetWidth; current.classList.add('reader-enter');
      requestAnimationFrame(() => {
        const offset = header.getBoundingClientRect().height + bar.getBoundingClientRect().height + 12;
        const top = Math.max(0, heading.getBoundingClientRect().top + scrollY - offset);
        scrollTo({top, behavior: smooth && !reducedMotion.matches ? 'smooth' : 'auto'});
        heading.focus({preventScroll:true});
      });
    }
  }
  select.onchange = () => {
    if (location.hash === '#' + select.value) show(getTarget(),true);
    else location.hash = select.value;
  };
  mode.onclick = () => {
    all = !all;
    show(lessons[index],false);
    bar.scrollIntoView({block:'start', behavior: reducedMotion.matches ? 'auto' : 'smooth'});
  };
  window.addEventListener('hashchange', () => show(getTarget(),true));
  document.addEventListener('click', e => {
    const link = e.target.closest('a[href^="#"]');
    if (link && link.hash === location.hash && !e.defaultPrevented) show(getTarget(),true);
  });
  const splitLines = node => {
    if (node.nodeType === 3) return node.nodeValue.split('\n').map(part => part ? [document.createTextNode(part)] : []);
    const lines = [[]];
    for (const child of [...node.childNodes]) {
      splitLines(child).forEach((part, i) => {
        if (i) lines.push([]);
        if (part.length) {
          const clone = node.cloneNode(false);
          clone.removeAttribute('id');
          clone.append(...part);
          lines[lines.length - 1].push(clone);
        }
      });
    }
    return lines;
  };
  for (const code of main.querySelectorAll('pre')) {
    if (!code.textContent.includes('\n')) continue;
    const lines = [[]];
    for (const node of [...code.childNodes]) {
      splitLines(node).forEach((part, i) => {
        if (i) lines.push([]);
        lines[lines.length - 1].push(...part);
      });
    }
    if (lines.length && !lines[lines.length - 1].length) lines.pop();
    if (lines.length < 2) continue;
    code.textContent = '';
    lines.forEach(nodes => {
      const span = element('span', '', 'reader-line');
      if (nodes.length) span.append(...nodes); else span.textContent = ' ';
      code.append(span, document.createTextNode('\n'));
    });
    code.classList.add('reader-numbered');
  }
  for (const code of main.querySelectorAll('pre')) {
    const toolbar = element('div', '', 'reader-code-tools');
    const hint = element('span', 'Scroll sideways for long lines', 'reader-code-hint');
    const wrap = element('button', 'Wrap code', 'reader-code-wrap-button');
    wrap.type = 'button';
    wrap.setAttribute('aria-pressed', 'false');
    wrap.onclick = () => {
      const wrapped = code.classList.toggle('reader-code-wrapped');
      wrap.setAttribute('aria-pressed', String(wrapped));
      wrap.textContent = wrapped ? 'Unwrap code' : 'Wrap code';
      hint.hidden = wrapped;
    };
    toolbar.append(hint, wrap);
    code.before(toolbar);
    requestAnimationFrame(() => {
      const scrollable = code.scrollWidth > code.clientWidth + 1;
      code.classList.toggle('reader-code-scrollable', scrollable);
      hint.hidden = !scrollable || code.classList.contains('reader-code-wrapped');
      if (scrollable) {
        code.tabIndex = 0;
        code.setAttribute('aria-label', 'Code block. Scroll sideways for long lines, or use the Wrap code button.');
      }
    });
  }
  document.body.classList.add('reading-course');
  const target = getTarget();
  show(target, !!target, false);
})();
