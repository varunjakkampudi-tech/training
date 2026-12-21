(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Loader skeleton (removed on load, hard cap 1.2s)
  const loader = document.createElement('div');
  loader.id = 'ui-loader'; loader.setAttribute('aria-hidden', 'true');
  loader.innerHTML = '<div class="sk"><div class="brand"><span class="mark">▦</span>Tech Learning Library</div><div class="bar"></div><div class="bar"></div><div class="bar short"></div></div>';
  document.body.prepend(loader);
  const done = () => { loader.classList.add('done'); setTimeout(() => loader.remove(), reduced ? 0 : 300); };
  if (document.readyState === 'complete') done();
  else { addEventListener('DOMContentLoaded', done, { once: true }); setTimeout(done, 700); }
  // Lazy reveal
  const targets = document.querySelectorAll('main section, .card, figure');
  if (reduced || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }), { rootMargin: '0px 0px -8% 0px' });
  targets.forEach(t => { t.classList.add('ui-reveal'); io.observe(t); });
  // Safety: reveal all after 3s regardless
  setTimeout(() => targets.forEach(t => t.classList.add('in')), 3000);
})();
(() => {
  const logo = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6a2 2 0 0 1 2 2v14a3 3 0 0 0-3-3H4zM20 4h-6a2 2 0 0 0-2 2v14a3 3 0 0 1 3-3h5z" fill="none" stroke="#14b8a6" stroke-width="1.9" stroke-linejoin="round"/></svg>';
  document.querySelectorAll('.reader-header .home-link, body>header .brand').forEach(el => {
    if (!el.querySelector('svg')) { el.classList.add('ui-logo'); el.insertAdjacentHTML('afterbegin', logo); }
  });
  const icons = {
    home:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 11 12 3l9 8v10h-6v-6H9v6H3z"/></svg>',
    path:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/><path d="M7 19h7a4 4 0 0 0 0-8H9a4 4 0 0 1 0-8"/></svg>',
    practice:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="m8 6-6 6 6 6M16 6l6 6-6 6"/></svg>',
    interview:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4z"/></svg>',
    layers:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/></svg>',
    data:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>'};
  const here = location.pathname.split('/').pop() || 'index.html';
  const courseReader = document.body.classList.contains('reading-course');
  if (!courseReader) {
    document.body.classList.add('ui-app');
    const main = document.querySelector('main');
    if (main && !main.id) main.id = 'content';
    if (main) {
      const skip = document.createElement('a');
      skip.className = 'ui-skip-link'; skip.href = '#' + main.id; skip.textContent = 'Skip to main content';
      const sidebar = document.createElement('aside'); sidebar.id = 'ui-sidebar'; sidebar.setAttribute('aria-label', 'Application navigation');
      const brand = document.createElement('a'); brand.className = 'ui-sidebar-brand'; brand.href = './index.html';
      brand.innerHTML = logo + '<span><strong>Tech Learning</strong><small>Library</small></span>';
      const sideNav = document.createElement('nav'); sideNav.id = 'ui-sidebar-nav'; sideNav.setAttribute('aria-label', 'Primary navigation');
      const links = [
        ['index.html','Home',icons.home],
        ['index.html#sections','Courses',icons.layers],
        ['learning-path.html','Learning path',icons.path],
        ['practice.html','Practice',icons.practice],
        ['interview-practice.html','Interview practice',icons.interview],
        ['syllabus-audit.html','Syllabus audit',icons.data]
      ];
      links.forEach(([href,label,icon]) => {
        const a=document.createElement('a'); a.className='ui-sidebar-link'; a.href='./'+href;
        a.innerHTML=icon+'<span>'+label+'</span>';
        if ((href==='index.html' && here==='index.html' && !location.hash) ||
            (href==='learning-path.html' && here===href) ||
            (href==='practice.html' && here===href) ||
            (href==='interview-practice.html' && here===href) ||
            (href==='syllabus-audit.html' && here===href)) a.setAttribute('aria-current','page');
        sideNav.appendChild(a);
      });
      const footer=document.createElement('div'); footer.className='ui-sidebar-footer';
      footer.innerHTML='<span class="ui-sidebar-dot" aria-hidden="true"></span><span>34 courses · Practice · Interview practice</span>';
      sidebar.append(brand,sideNav,footer);
      document.body.prepend(skip,sidebar);
    }
  }
  if (here === 'index.html') {
    const source=document.getElementById('course-data');
    const filters=document.querySelector('.filters');
    if (source && filters) {
      try {
        const catalog=JSON.parse(source.textContent);
        const sections=catalog.sections || [];
        const courses=sections.flatMap(section=>section.courses || []).filter(course=>course.live !== false);
        const lessonCount=courses.reduce((total,course)=>total+(Number(course.lessons)||0),0);
        const readMinutes=courses.reduce((total,course)=>total+(Number(course.minutes)||0),0);
        let overview=document.querySelector('.ui-library-overview');
        const metrics=[
          [String(courses.length),'Live courses'],
          [String(sections.filter(section=>(section.courses||[]).some(course=>course.live!==false)).length),'Subject areas'],
          [lessonCount.toLocaleString(),'Listed lessons'],
          [Math.round(readMinutes/60)+'h','Estimated reading']
        ];
        if(!overview){
          overview=document.createElement('section'); overview.className='ui-library-overview'; overview.setAttribute('aria-label','Library at a glance');
          metrics.forEach(([value,label])=>{const card=document.createElement('article');card.className='ui-stat';
            const strong=document.createElement('strong');strong.textContent=value;
            const span=document.createElement('span');span.textContent=label;card.append(strong,span);overview.appendChild(card);});
          filters.after(overview);
        }else{
          [...overview.querySelectorAll('.ui-stat')].forEach((card,index)=>{
            if(!metrics[index])return;
            const strong=card.querySelector('strong');const span=card.querySelector('span');
            if(strong)strong.textContent=metrics[index][0];
            if(span)span.textContent=metrics[index][1];
          });
        }
        try {
          const saved=JSON.parse(localStorage.getItem('training:last-read') || 'null');
          const course=saved && courses.find(item=>item.href.replace(/^\.\//,'')===saved.file);
          if (course && /^[a-z0-9][a-z0-9-]*$/i.test(saved.lessonId || '')) {
            const resume=document.createElement('section'); resume.className='ui-continue-card'; resume.setAttribute('aria-label','Continue reading');
            const copy=document.createElement('div'); copy.className='ui-continue-copy';
            const eyebrow=document.createElement('span'); eyebrow.className='ui-eyebrow'; eyebrow.textContent='Continue';
            const heading=document.createElement('h2'); heading.textContent=course.title;
            const lesson=document.createElement('p'); lesson.textContent=saved.lesson || 'Resume your last lesson';
            const note=document.createElement('small'); note.textContent='This browser remembers the last lesson you opened. A visit is not a mastery or completion score.';
            copy.append(eyebrow,heading,lesson,note);
            const resumeLink=document.createElement('a'); resumeLink.className='ui-resume-link';
            resumeLink.href=course.href+'#'+encodeURIComponent(saved.lessonId); resumeLink.textContent='Resume lesson →';
            resume.append(copy,resumeLink); overview.after(resume);
          }
        } catch {}
      } catch {}
    }
  }
  const nav = document.createElement('nav'); nav.id = 'ui-bottom-nav'; nav.setAttribute('aria-label','Primary');
  [['index.html','Home',icons.home],['learning-path.html','Path',icons.path],['practice.html','Practice',icons.practice],['interview-practice.html','Interview',icons.interview]]
    .forEach(([href,label,icon]) => { const a=document.createElement('a'); a.href='./'+href; a.innerHTML=icon+'<span>'+label+'</span>'; if(here===href)a.setAttribute('aria-current','page'); nav.appendChild(a); });
  document.body.appendChild(nav);
  const loaderMark = document.querySelector('#ui-loader .mark'); if (loaderMark) loaderMark.innerHTML = logo;
})();

(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const prefetched = new Set();
  const prefetch = href => {
    if (prefetched.has(href)) return; prefetched.add(href);
    const link = document.createElement('link'); link.rel = 'prefetch'; link.href = href; document.head.append(link);
  };
  const route = a => {
    if (!a || a.target || a.hasAttribute('download')) return null;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || !/\.html$/.test(url.pathname)) return null;
    if (url.pathname === location.pathname) return null;
    return url;
  };
  document.addEventListener('pointerover', e => { const url = route(e.target.closest('a')); if (url) prefetch(url.href); }, {passive:true});
  document.addEventListener('focusin', e => { const url = route(e.target.closest('a')); if (url) prefetch(url.href); });
  document.addEventListener('click', e => {
    if (reduced || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const url = route(e.target.closest('a')); if (!url) return;
    e.preventDefault(); document.body.classList.add('ui-leaving');
    setTimeout(() => { location.href = url.href; }, 150);
  });
  addEventListener('pageshow', () => document.body.classList.remove('ui-leaving'));
})();

(() => {
  // Keep skip links inside the banner landmark so all content sits in a
  // landmark, while staying the first focusable element in that banner.
  const banner = document.querySelector('.reader-header, body > header');
  if (!banner) return;
  document.querySelectorAll('a.skip, a.course-skip, a.skip-link, body > a[href="#main"]:not(.ui-skip-link), body > a[href="#content"]:not(.ui-skip-link)').forEach(a => {
    if (!banner.contains(a)) { a.classList.add('ui-moved-skip-link'); banner.prepend(a); }
  });
})();
