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

  /* Brand formats carousel: drifts continuously, loops forever; the arrow jumps one card ahead */
  var carousel = document.querySelector('.carousel');
  if (carousel) {
    var viewport = carousel.querySelector('.carousel__viewport');
    var track = carousel.querySelector('.carousel__track');
    var originals = Array.prototype.slice.call(track.children);
    var count = originals.length;
    var SPEED = 28;            // px per second of idle drift
    var offset = 0;            // px travelled within one full set
    var jump = null;           // active arrow / swipe tween
    var paused = false, visible = true, dragging = false, last = 0;

    function clone(card) {
      var c = card.cloneNode(true);
      c.setAttribute('aria-hidden', 'true');
      return c;
    }
    // One full set before (so the previous card peeks in on the left) and one after.
    originals.forEach(function (card) { track.appendChild(clone(card)); });
    originals.slice().reverse().forEach(function (card) { track.insertBefore(clone(card), track.firstChild); });

    function step() {
      return originals[0].getBoundingClientRect().width + parseFloat(getComputedStyle(track).columnGap || 0);
    }
    var stepW = step();
    function render() {
      var span = count * stepW;
      offset = ((offset % span) + span) % span;
      track.style.transform = 'translate3d(' + (-(span + offset)) + 'px,0,0)';
    }
    function go(dir) {
      // Land on the next card boundary in that direction.
      var pos = offset + (jump ? jump.remaining : 0);
      var target = dir > 0 ? (Math.floor(pos / stepW + 0.02) + 1) * stepW : (Math.ceil(pos / stepW - 0.02) - 1) * stepW;
      jump = { remaining: target - offset, total: target - offset, t: 0 };
    }
    function frame(now) {
      var dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      if (jump) {
        jump.t = Math.min(jump.t + dt / 0.7, 1);
        var eased = 1 - Math.pow(1 - jump.t, 3);
        var done = jump.total * eased;
        offset += done - (jump.total - jump.remaining);
        jump.remaining = jump.total - done;
        if (jump.t >= 1) jump = null;
        render();
      } else if (!reduceMotion && !paused && !dragging && visible) {
        offset += SPEED * dt;
        render();
      }
      requestAnimationFrame(frame);
    }

    viewport.scrollLeft = 0;
    carousel.classList.add('is-ready');
    render();
    window.addEventListener('resize', function () {
      var ratio = offset / stepW;
      stepW = step();
      offset = ratio * stepW;
      render();
    });
    requestAnimationFrame(function (now) { last = now; frame(now); });

    viewport.addEventListener('mouseenter', function () { paused = true; });
    viewport.addEventListener('mouseleave', function () { paused = false; });
    carousel.addEventListener('focusin', function (e) { if (e.target.matches(':focus-visible')) paused = true; });
    carousel.addEventListener('focusout', function () { paused = false; });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (e) { visible = e[0].isIntersecting; }).observe(carousel);
    }

    carousel.querySelector('.carousel__next').addEventListener('click', function () { go(1); });
    carousel.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    });

    // Drag / swipe
    var startX = null, startOffset = 0;
    viewport.addEventListener('pointerdown', function (e) { startX = e.clientX; startOffset = offset; jump = null; });
    viewport.addEventListener('pointermove', function (e) {
      if (startX === null) return;
      var dx = e.clientX - startX;
      if (Math.abs(dx) > 6) dragging = true;
      if (dragging) { offset = startOffset - dx; render(); }
    });
    function release() { startX = null; dragging = false; }
    viewport.addEventListener('pointerup', release);
    viewport.addEventListener('pointercancel', release);
    viewport.addEventListener('pointerleave', release);
    viewport.addEventListener('dragstart', function (e) { e.preventDefault(); });
  }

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
      '.stat', '.brands__title', '.carousel',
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
