(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Loader skeleton (removed on load, hard cap 1.2s)
  const loader = document.createElement('div');
  loader.id = 'ui-loader'; loader.setAttribute('aria-hidden', 'true');
  loader.innerHTML = '<div class="sk"><div class="brand"><span class="mark">▦</span>Tech Learning Library</div><div class="bar"></div><div class="bar"></div><div class="bar short"></div></div>';
  document.body.prepend(loader);
  const done = () => { loader.classList.add('done'); setTimeout(() => loader.remove(), reduced ? 0 : 300); };
  if (document.readyState === 'complete') done();
  else { addEventListener('load', done, { once: true }); setTimeout(done, 1200); }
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
    interview:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4z"/></svg>'};
  const here = location.pathname.split('/').pop() || 'index.html';
  const nav = document.createElement('nav'); nav.id = 'ui-bottom-nav'; nav.setAttribute('aria-label','Primary');
  [['index.html','Home',icons.home],['learning-path.html','Path',icons.path],['practice.html','Practice',icons.practice],['interview-practice.html','Interview',icons.interview]]
    .forEach(([href,label,icon]) => { const a=document.createElement('a'); a.href='./'+href; a.innerHTML=icon+'<span>'+label+'</span>'; if(here===href)a.setAttribute('aria-current','page'); nav.appendChild(a); });
  document.body.appendChild(nav);
  const loaderMark = document.querySelector('#ui-loader .mark'); if (loaderMark) loaderMark.innerHTML = logo;
})();
