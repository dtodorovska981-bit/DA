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
    menu.addEventListener('click', function (e) {
      if (e.target === menu || e.target.closest('a') || e.target.closest('.drawer__close')) setMenu(false);
    });
    // "Our brands" and "Services" each show their own list in the side panel
    Array.prototype.forEach.call(menu.querySelectorAll('.drawer__nav a[data-panel]'), function (link) {
      function activate() {
        Array.prototype.forEach.call(menu.querySelectorAll('.drawer__nav a'), function (l) { l.classList.toggle('is-current', l === link); });
        Array.prototype.forEach.call(menu.querySelectorAll('.drawer__panel'), function (pnl) {
          pnl.classList.toggle('is-active', pnl.getAttribute('data-panel') === link.getAttribute('data-panel'));
        });
      }
      link.addEventListener('mouseenter', activate);
      link.addEventListener('focus', activate);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && menu.classList.contains('is-open')) { setMenu(false); toggle.focus(); }
    });
  }

  var yearEl = document.querySelector('[data-year]');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  /* Application form: a peek until "Apply for Expansion" is clicked */
  var pform = document.querySelector('.pform');
  var pformOpen = pform && pform.querySelector('.pform__open');
  if (pformOpen) {
    pformOpen.addEventListener('click', function () {
      pform.classList.add('is-open');
      pformOpen.setAttribute('aria-expanded', 'true');
      var frame = pform.querySelector('iframe');
      if (frame) { frame.removeAttribute('tabindex'); frame.focus(); }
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
    Array.prototype.forEach.call(map.querySelectorAll('.map__halo, .map__dot, .map__city'), function (el) {
      var i = +el.style.getPropertyValue('--i');
      if (i >= 3) el.style.setProperty('--t', (1.5 + (i - 3) * 0.07) + 's');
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

  /* Hero photo slider: slides on its own, dots jump to a photo */
  var hero = document.querySelector('.hero');
  if (hero) {
    var track = hero.querySelector('.hero__track');
    var slides = hero.querySelectorAll('.hero__slide');
    var dots = hero.querySelectorAll('.hero__dots button');
    var current = 0, timer = null, hovering = false;
    function show(n) {
      current = (n + slides.length) % slides.length;
      track.style.transform = 'translate3d(' + (-current * 100) + '%,0,0)';
      Array.prototype.forEach.call(slides, function (sl, i) {
        sl.classList.toggle('is-active', i === current);
        var img = sl.querySelector('img');
        if (img && img.loading === 'lazy') img.loading = 'eager';
      });
      Array.prototype.forEach.call(dots, function (d, i) {
        d.classList.toggle('is-active', i === current);
        d.setAttribute('aria-selected', String(i === current));
      });
    }
    function play() {
      clearInterval(timer);
      if (reduceMotion) return;
      timer = setInterval(function () { if (!hovering && !document.hidden) show(current + 1); }, 6000);
    }
    Array.prototype.forEach.call(dots, function (d, i) {
      d.addEventListener('click', function () { show(i); play(); });
    });
    hero.addEventListener('mouseenter', function () { hovering = true; });
    hero.addEventListener('mouseleave', function () { hovering = false; });
    var sx = null;
    hero.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; }, { passive: true });
    hero.addEventListener('touchend', function (e) {
      if (sx === null) return;
      var dx = e.changedTouches[0].clientX - sx; sx = null;
      if (Math.abs(dx) > 40) { show(current + (dx < 0 ? 1 : -1)); play(); }
    });
    show(0);
    play();
  }

  /* Floating call button steps aside once the contact form is on screen */
  var floating = document.querySelector('.floating-cta');
  var contact = document.getElementById('contact');
  if (floating && contact && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (e) { floating.classList.toggle('is-hidden', e[0].isIntersecting); }, { rootMargin: '0px 0px -30% 0px' }).observe(contact);
  }

  /* Scroll-linked touches: header state, hero and quote photo parallax */
  var heroImg = document.querySelector('.hero__scene img');
  var quoteImg = document.querySelector('.quote__card > img');
  var ticking = false;
  function onScroll() {
    ticking = false;
    var y = window.scrollY;
    header.classList.toggle('is-scrolled', y > 60);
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
