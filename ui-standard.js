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
