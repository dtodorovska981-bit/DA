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

  /* Galeries horizontales (sections 1 et 7) : défilement natif + flèches */
  document.querySelectorAll('[data-gallery]').forEach(function (root) {
    var track = root.querySelector('.gallery__track');
    var prev = root.querySelector('[data-prev]');
    var next = root.querySelector('[data-next]');
    var current = root.querySelector('[data-current]');
    var total = track.children.length;
    root.querySelector('[data-total]').textContent = total;
    function index() { return Math.round(track.scrollLeft / track.clientWidth); }
    function go(i) {
      track.scrollTo({ left: Math.max(0, Math.min(total - 1, i)) * track.clientWidth, behavior: reduced ? 'auto' : 'smooth' });
    }
    function update() {
      var i = index();
      current.textContent = i + 1;
      prev.disabled = i === 0;
      next.disabled = i === total - 1;
    }
    prev.addEventListener('click', function () { go(index() - 1); });
    next.addEventListener('click', function () { go(index() + 1); });
    track.addEventListener('scroll', function () { window.requestAnimationFrame(update); }, { passive: true });
    track.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(index() + 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(index() - 1); }
    });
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

  /* Formulaire d'invitation */
  var form = document.querySelector('[data-form]');
  if (form) {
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
      button.disabled = true;
      fetch(form.action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
        .then(function (res) {
          if (!res.ok) throw new Error(String(res.status));
          form.reset();
          say('Merci. Votre demande est bien enregistrée, vous recevrez la prochaine invitation par email.', 'is-ok');
        })
        .catch(function () {
          say('L’envoi n’a pas abouti. Merci de réessayer dans un instant.', 'is-error');
        })
        .then(function () { button.disabled = false; });
    });
  }
})();
