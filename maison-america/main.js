/* Maison America — landing page interactions */
(function () {
  'use strict';

  /* Header: turns solid and compact after the first scroll */
  var header = document.querySelector('.header');
  var root = document.documentElement;

  /* Full-screen menu */
  var toggle = document.querySelector('.menu-toggle');
  var menu = document.getElementById('menu');
  function setMenu(open) {
    menu.classList.toggle('is-open', open);
    menu.setAttribute('aria-hidden', String(!open));
    root.classList.toggle('menu-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  }
  if (toggle && menu) {
    toggle.addEventListener('click', function () { setMenu(!menu.classList.contains('is-open')); });
    menu.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && menu.classList.contains('is-open')) { setMenu(false); toggle.focus(); }
    });
  }

  var reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Map: arm the entrance, add pulse rings on each city, play once when it scrolls into view */
  var map = document.querySelector('.map');
  if (map && 'IntersectionObserver' in window && !reduceMotion) {
    Array.prototype.forEach.call(map.querySelectorAll('.map__dot'), function (dot, i) {
      var ring = document.createElement('span');
      ring.className = 'map__pulse';
      ring.style.cssText = dot.style.cssText;
      ring.style.setProperty('--i', i);
      map.insertBefore(ring, dot);
    });
    // North American cities (the last three) arrive after the routes have crossed.
    Array.prototype.forEach.call(map.querySelectorAll('.map__pin, .map__dot, .map__city'), function (el) {
      var i = +el.style.getPropertyValue('--i');
      if (i >= 3) el.style.setProperty('--t', (1.25 + (i - 3) * 0.07) + 's');
    });
    map.classList.add('is-armed');
    var mapIO = new IntersectionObserver(function (entries) {
      if (!entries[0].isIntersecting) return;
      map.classList.add('is-live');
      setTimeout(function () { map.classList.add('is-done'); }, 2000);
      mapIO.disconnect();
    }, { threshold: 0.12 });
    mapIO.observe(map);
  }

  /* Scroll-linked touches: header state, hero and quote photo parallax */
  var heroImg = document.querySelector('.hero__scene img');
  var quoteImg = document.querySelector('.quote__card > img');
  var ticking = false;
  function onScroll() {
    ticking = false;
    var y = window.scrollY;
    header.classList.toggle('is-scrolled', y > 40);
    if (reduceMotion) return;
    if (heroImg && y < 1400) heroImg.style.setProperty('--py', (y * 0.14).toFixed(1) + 'px');
    if (quoteImg) {
      var r = quoteImg.parentNode.getBoundingClientRect();
      if (r.bottom > 0 && r.top < window.innerHeight) {
        var mid = (r.top + r.height / 2 - window.innerHeight / 2) / window.innerHeight;
        quoteImg.style.setProperty('--py', (mid * -44).toFixed(1) + 'px');
      }
    }
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
  }, { passive: true });
  onScroll();

  /* Stat numbers count up the first time they are seen */
  if ('IntersectionObserver' in window && !reduceMotion) {
    var countIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        countIO.unobserve(entry.target);
        var el = entry.target, m = el.textContent.match(/^([\d,]+)(.*)$/);
        if (!m) return;
        var end = parseInt(m[1].replace(/,/g, ''), 10), suffix = m[2], t0 = null;
        el.setAttribute('aria-label', el.textContent);
        (function tick(now) {
          if (t0 === null) t0 = now;
          var p = Math.min((now - t0) / 1600, 1), e = 1 - Math.pow(1 - p, 4);
          el.textContent = Math.round(end * e).toLocaleString('en-US') + suffix;
          if (p < 1) requestAnimationFrame(tick);
        })(performance.now());
      });
    }, { threshold: 0.6 });
    Array.prototype.forEach.call(document.querySelectorAll('.arch__num'), function (el) { countIO.observe(el); });
  }

  /* Scroll reveal: content fades up as it enters the viewport */
  if ('IntersectionObserver' in window && !reduceMotion) {
    var groups = [
      '.manifesto__mark', '.manifesto__quote', '.manifesto__sub', '.pledge__col', '.formats__head', '.formats__grid > li', '.stat',
      '.why .kicker', '.why__head > *', '.map-card', '.step',
      '.services .label', '.services__title', '.service', '.quote__card', '.statement',
      '.network__content > *', '.network__photos',
      '.about .label', '.about__lede', '.about__title', '.partner', '.about__base',
      '.faq__title', '.faq__item', '.cta__photo', '.cta__body > *', '.lockup', '.footer__links'
    ];
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-in');
        io.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    groups.forEach(function (sel) {
      Array.prototype.forEach.call(document.querySelectorAll(sel), function (el, i) {
        if (el.closest('[aria-hidden="true"]')) return;
        el.classList.add('reveal');
        el.style.setProperty('--d', Math.min(i, 4) * 90 + 'ms');
        io.observe(el);
      });
    });
  }
})();
