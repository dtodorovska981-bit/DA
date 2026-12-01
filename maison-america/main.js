/* Maison America — landing page interactions */
(function () {
  'use strict';

  /* Header menu */
  var toggle = document.querySelector('.menu-toggle');
  var menu = document.getElementById('menu');
  function setMenu(open) {
    menu.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  }
  if (toggle && menu) {
    toggle.addEventListener('click', function () { setMenu(menu.hidden); });
    menu.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !menu.hidden) { setMenu(false); toggle.focus(); }
    });
    document.addEventListener('click', function (e) {
      if (!menu.hidden && !e.target.closest('.header')) setMenu(false);
    });
  }

  /* Brand formats carousel: infinite loop, one card per step */
  var carousel = document.querySelector('.carousel');
  if (carousel) {
    var viewport = carousel.querySelector('.carousel__viewport');
    var track = carousel.querySelector('.carousel__track');
    var originals = Array.prototype.slice.call(track.children);
    var count = originals.length;
    var index = 0;
    var busy = false;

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
    function place(animate) {
      carousel.classList.toggle('is-animating', !!animate);
      track.style.transform = 'translate3d(' + (-(count + index) * step()) + 'px,0,0)';
    }
    function go(dir) {
      if (busy) return;
      busy = true;
      index += dir;
      place(true);
    }
    track.addEventListener('transitionend', function (e) {
      if (e.target !== track) return;
      if (index >= count) index -= count;
      if (index < 0) index += count;
      place(false);
      busy = false;
    });

    viewport.scrollLeft = 0;
    carousel.classList.add('is-ready');
    place(false);
    window.addEventListener('resize', function () { place(false); });

    carousel.querySelector('.carousel__next').addEventListener('click', function () { go(1); });
    carousel.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    });

    // Swipe
    var startX = null;
    viewport.addEventListener('pointerdown', function (e) { startX = e.clientX; });
    viewport.addEventListener('pointerup', function (e) {
      if (startX === null) return;
      var dx = e.clientX - startX;
      startX = null;
      if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
    });
    viewport.addEventListener('pointercancel', function () { startX = null; });
  }

  /* Scroll reveal: content fades up as it enters the viewport */
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    var groups = [
      '.hero__intro > *', '.glance .kicker', '.tile', '.glance__note', '.brands__title', '.carousel',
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
