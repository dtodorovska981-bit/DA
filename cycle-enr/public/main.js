/* Cycle EnR · interactions légères, sans dépendance */
(function () {
  var doc = document.documentElement;
  doc.classList.add('js');
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* En-tête : se resserre au défilement, menu mobile */
  var header = document.querySelector('[data-header]');
  var toggle = document.querySelector('.header__toggle');
  var nav = document.getElementById('nav');
  function onScroll() { header.classList.toggle('is-scrolled', window.scrollY > 24); }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  function setMenu(open) {
    nav.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
  }
  toggle.addEventListener('click', function () { setMenu(!nav.classList.contains('is-open')); });
  nav.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });

  /* Galeries horizontales (sections 1 et 7) : défilement automatique, flèches, glisser */
  var DELAY = 5000;
  document.querySelectorAll('[data-gallery]').forEach(function (root) {
    var track = root.querySelector('.gallery__track');
    var prev = root.querySelector('[data-prev]');
    var next = root.querySelector('[data-next]');
    var current = root.querySelector('[data-current]');
    var total = track.children.length;
    var timer = null, visible = false, hover = false, focus = false;
    root.querySelector('[data-total]').textContent = total;
    function index() { return Math.round(track.scrollLeft / track.clientWidth); }
    function go(i) {
      var n = (i + total) % total;
      track.scrollTo({ left: n * track.clientWidth, behavior: reduced ? 'auto' : 'smooth' });
    }
    function update() { current.textContent = index() + 1; }
    function stop() { window.clearTimeout(timer); timer = null; }
    function start() {
      stop();
      if (reduced || !visible || hover || focus || document.hidden) return;
      timer = window.setTimeout(function () { go(index() + 1); start(); }, DELAY);
    }
    prev.addEventListener('click', function () { go(index() - 1); start(); });
    next.addEventListener('click', function () { go(index() + 1); start(); });
    track.addEventListener('scroll', function () { window.requestAnimationFrame(update); }, { passive: true });
    track.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(index() + 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(index() - 1); }
    });
    /* Pause au survol des flèches, au clavier et au toucher ; reprise ensuite */
    var navEl = root.querySelector('.gallery__nav');
    navEl.addEventListener('mouseenter', function () { hover = true; stop(); });
    navEl.addEventListener('mouseleave', function () { hover = false; start(); });
    root.addEventListener('focusin', function () { focus = true; stop(); });
    root.addEventListener('focusout', function () { focus = false; start(); });
    track.addEventListener('touchstart', stop, { passive: true });
    track.addEventListener('touchend', start, { passive: true });
    document.addEventListener('visibilitychange', start);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        start();
      }, { threshold: 0.35 }).observe(root);
    } else { visible = true; start(); }
    window.addEventListener('resize', function () { track.scrollLeft = index() * track.clientWidth; });
    update();
  });

  /* Apparition douce au défilement */
  var items = document.querySelectorAll('[data-reveal]');
  if (reduced || !('IntersectionObserver' in window)) {
    items.forEach(function (el) { el.classList.add('is-in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      var n = 0;
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.style.setProperty('--d', (n++ * 80) + 'ms');
        entry.target.classList.add('is-in');
        io.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    items.forEach(function (el) { io.observe(el); });
  }

  /* Fenêtre « Devenir partenaire » */
  document.querySelectorAll('[data-open-dialog]').forEach(function (btn) {
    var dialog = document.getElementById(btn.getAttribute('data-open-dialog'));
    if (!dialog || !dialog.showModal) return;
    btn.addEventListener('click', function () { dialog.showModal(); });
    dialog.addEventListener('click', function (e) {
      if (e.target === dialog || e.target.closest('[data-close-dialog]')) dialog.close();
    });
  });

  /* Formulaires : invitation et partenariat */
  document.querySelectorAll('[data-form]').forEach(function (form) {
    var status = form.querySelector('.form__status');
    var button = form.querySelector('button[type="submit"]');
    function say(text, kind) {
      status.hidden = false;
      status.textContent = text;
      status.className = 'form__status ' + kind;
    }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var data = Object.fromEntries(new FormData(form).entries());
      var kind = data.Demande;
      button.disabled = true;
      fetch(form.action.replace('formsubmit.co/', 'formsubmit.co/ajax/'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(data)
      })
        .then(function (res) { return res.ok ? res.json() : Promise.reject(new Error(String(res.status))); })
        .then(function (body) {
          if (String(body.success) !== 'true') throw new Error('refused');
          form.reset();
          say(form.getAttribute('data-success'), 'is-ok');
          (window.dataLayer = window.dataLayer || []).push({ event: 'form_submit', form_type: kind });
        })
        .catch(function () {
          say('L’envoi n’a pas abouti. Merci de réessayer dans un instant.', 'is-error');
        })
        .then(function () { button.disabled = false; });
    });
  });
})();
