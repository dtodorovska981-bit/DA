(function () {
  'use strict';
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- header: hide on scroll down, mobile menu, active link ---------- */
  var header = document.getElementById('siteHeader');
  var toggle = document.getElementById('navToggle');
  var lastY = window.scrollY;
  window.addEventListener('scroll', function () {
    var y = window.scrollY;
    if (!header.classList.contains('open')) {
      header.classList.toggle('is-hidden', y > lastY && y > 200);
    }
    lastY = y;
  }, { passive: true });

  toggle.addEventListener('click', function () {
    var open = header.classList.toggle('open');
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  header.querySelectorAll('.nav-link').forEach(function (a) {
    a.addEventListener('click', function () {
      header.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
    });
  });

  var navLinks = Array.prototype.slice.call(document.querySelectorAll('.nav-link'));
  var sectionIds = navLinks.map(function (a) { return a.getAttribute('href').slice(1); });
  var spy = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      navLinks.forEach(function (a) {
        a.classList.toggle('is-active', a.getAttribute('href') === '#' + e.target.id);
      });
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  sectionIds.forEach(function (id) { var el = document.getElementById(id); if (el) spy.observe(el); });

  /* ---------- reveal on scroll + counters ---------- */
  function countUp(el) {
    var target = parseFloat(el.getAttribute('data-count'));
    if (reduced || !target) return;
    var start = null, dur = 1400;
    function step(t) {
      if (!start) start = t;
      var p = Math.min((t - start) / dur, 1);
      el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(step);
    }
    el.textContent = '0';
    requestAnimationFrame(step);
  }

  var revealer = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      e.target.querySelectorAll('[data-count]').forEach(countUp);
      revealer.unobserve(e.target);
    });
  }, { threshold: 0.2 });
  document.querySelectorAll('.reveal, .metrics, .failure-num, .network-count, .potential, .person').forEach(function (el) {
    revealer.observe(el);
  });

  /* ---------- problem accordion: one open at a time ---------- */
  var acc = document.querySelectorAll('#problemAccordion details');
  acc.forEach(function (d) {
    d.addEventListener('toggle', function () {
      if (!d.open) return;
      acc.forEach(function (o) { if (o !== d) o.open = false; });
    });
  });

  /* ---------- ecosystem diagram ---------- */
  var diagram = document.getElementById('ecoDiagram');
  if (diagram) {
    var W = 1130, H = 800;
    var svg = diagram.querySelector('.eco-lines');
    var nodes = Array.prototype.slice.call(diagram.querySelectorAll('.eco-node'));
    var pts = nodes.map(function (n) { return { x: +n.dataset.x, y: +n.dataset.y }; });
    var lines = [];
    for (var i = 0; i < pts.length; i++) {
      for (var j = i + 1; j < pts.length; j++) {
        var l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        l.setAttribute('x1', pts[i].x); l.setAttribute('y1', pts[i].y);
        l.setAttribute('x2', pts[j].x); l.setAttribute('y2', pts[j].y);
        l.dataset.a = i; l.dataset.b = j;
        svg.appendChild(l);
        lines.push(l);
      }
    }
    var circles = nodes.map(function (n, idx) {
      n.style.setProperty('--lx', n.dataset.lx + '%');
      n.style.setProperty('--ly', n.dataset.ly + '%');
      n.style.setProperty('--cx', (pts[idx].x / W * 100) + '%');
      n.style.setProperty('--cy', (pts[idx].y / H * 100) + '%');
      var c = document.createElement('button');
      c.type = 'button';
      c.className = 'eco-circle';
      c.style.left = (pts[idx].x / W * 100) + '%';
      c.style.top = (pts[idx].y / H * 100) + '%';
      c.setAttribute('aria-label', n.querySelector('b').textContent);
      var img = document.createElement('img');
      img.src = 'assets/icons/' + n.dataset.icon + '.svg';
      img.alt = '';
      c.appendChild(img);
      diagram.appendChild(c);
      function on() { highlight(idx); }
      c.addEventListener('mouseenter', on);
      c.addEventListener('focus', on);
      n.addEventListener('mouseenter', on);
      c.addEventListener('mouseleave', off);
      c.addEventListener('blur', off);
      n.addEventListener('mouseleave', off);
      return c;
    });
    function highlight(idx) {
      svg.classList.add('dim');
      circles.forEach(function (c, k) { c.classList.toggle('hot', k === idx); });
      lines.forEach(function (l) { l.classList.toggle('hot', +l.dataset.a === idx || +l.dataset.b === idx); });
    }
    function off() {
      svg.classList.remove('dim');
      circles.forEach(function (c) { c.classList.remove('hot'); });
      lines.forEach(function (l) { l.classList.remove('hot'); });
    }
  }

  /* ---------- partner map: pins with tooltips + cursor spotlight ---------- */
  var MAP_W = 1837, MAP_H = 855;
  var PINS = [
    { x: 362.7, y: 302.9, label: 'California HQ', hq: true },
    { x: 448.9, y: 333.8, label: 'Texas HQ', hq: true },
    { x: 369.1, y: 246.4, label: 'Washington' },
    { x: 404.0, y: 227.0, label: 'Calgary' },
    { x: 561.3, y: 291.6, label: 'Washington, D.C.' },
    { x: 583.3, y: 277.3, label: 'Connecticut' },
    { x: 907.3, y: 211.3, label: 'United Kingdom' },
    { x: 940.5, y: 219.9, label: 'Amsterdam' },
    { x: 965.6, y: 226.4, label: 'Germany' },
    { x: 955.7, y: 176.8, label: 'Norway' },
    { x: 976.4, y: 275.9, label: 'Italy' },
    { x: 901.4, y: 283.7, label: 'Spain' },
    { x: 1513.7, y: 304.5, label: 'Korea' },
    { x: 1562.8, y: 306.1, label: 'Japan' },
    { x: 1418.2, y: 491.7, label: 'Singapore' },
    { x: 669.9, y: 574.6, label: 'Brazil' }
  ];
  var mapWrap = document.getElementById('mapWrap');
  var pinLayer = document.getElementById('mapPins');
  var mapCanvas = document.getElementById('mapCanvas');
  if (mapWrap && pinLayer && mapCanvas && window.S2LLines && window.S2L_MAP_RUNS) {
    var mapScene = S2LLines.map(mapCanvas, window.S2L_MAP_RUNS, { hoverTarget: mapWrap });
    PINS.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pin' + (p.hq ? ' hq' : '');
      b.style.left = (p.x / MAP_W * 100) + '%';
      b.style.top = (p.y / MAP_H * 100) + '%';
      b.setAttribute('aria-label', p.label);
      var tip = document.createElement('span');
      tip.className = 'tip';
      tip.textContent = p.label;
      b.appendChild(tip);
      function focusPin() {
        var r = mapWrap.getBoundingClientRect(), e = b.getBoundingClientRect();
        mapScene.focus(e.left + e.width / 2 - r.left, e.top + e.height / 2 - r.top);
      }
      b.addEventListener('click', function () {
        var wasOn = b.classList.contains('show');
        pinLayer.querySelectorAll('.pin.show').forEach(function (o) { o.classList.remove('show'); });
        if (!wasOn) { b.classList.add('show'); focusPin(); }
      });
      b.addEventListener('focus', focusPin);
      b.addEventListener('blur', function () { mapScene.blur(); });
      pinLayer.appendChild(b);
    });
  }

  /* ---------- how we work: services swap the visual ---------- */
  var services = Array.prototype.slice.call(document.querySelectorAll('#serviceItems .service'));
  var visuals = Array.prototype.slice.call(document.querySelectorAll('#serviceVisuals canvas'));
  var svcScenes = visuals.map(function (c) {
    return window.S2LLines ? S2LLines.art(c, { src: c.dataset.src, pitch: 3.4, paperBg: !!c.dataset.paper, manual: true, boost: 1.1 }) : null;
  });
  var current = 0, cycleStart = performance.now(), paused = false, CYCLE = 7000;
  function playVisual(idx) {
    var sc = svcScenes[idx]; if (!sc) return;
    var t0 = performance.now();
    (function tick(t) {
      sc.reveal = Math.min(1, (t - t0) / 1300);
      sc.draw();
      if (sc.reveal < 1) requestAnimationFrame(tick);
    })(t0);
  }
  function activate(idx) {
    if (idx !== current) playVisual(idx);
    current = idx; cycleStart = performance.now();
    services.forEach(function (s, k) { s.classList.toggle('is-active', k === idx); s.style.setProperty('--p', 0); });
    visuals.forEach(function (v, k) { v.classList.toggle('is-active', k === idx); });
  }
  var svcGrid = document.querySelector('.service-grid');
  var svcVisible = false;
  if (svcGrid) {
    new IntersectionObserver(function (e) {
      svcVisible = e[0].isIntersecting;
      if (svcVisible && !svcGrid.__played) { svcGrid.__played = true; playVisual(0); cycleStart = performance.now(); }
    }, { threshold: 0.3 }).observe(svcGrid);
    svcGrid.addEventListener('pointerenter', function () { paused = true; });
    svcGrid.addEventListener('pointerleave', function () { paused = false; cycleStart = performance.now() - (parseFloat(services[current].style.getPropertyValue('--p')) || 0) * CYCLE; });
  }
  (function cycle(t) {
    if (svcVisible && !paused && !reduced) {
      var p = Math.min(1, (t - cycleStart) / CYCLE);
      services[current].style.setProperty('--p', p.toFixed(4));
      if (p >= 1) activate((current + 1) % services.length);
    } else if (paused || reduced) {
      services[current].style.setProperty('--p', 1);
    }
    requestAnimationFrame(cycle);
  })(performance.now());
  services.forEach(function (s, idx) {
    s.addEventListener('mouseenter', function () { if (window.matchMedia('(hover: hover)').matches) activate(idx); });
    s.addEventListener('click', function () { activate(idx); });
    s.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(idx); }
    });
  });

  /* ---------- live line illustrations: hero + pinned valley scene ---------- */
  if (window.S2LLines) {
    var hero = document.getElementById('heroCanvas');
    if (hero) S2LLines.art(hero, { src: hero.dataset.src, pitch: 4.2, boost: 1.8, align: 'right', hoverTarget: document.querySelector('.hero') });

    var valley = document.getElementById('valleyCanvas');
    var story = document.getElementById('story');
    var pin = document.getElementById('storyPin');
    var steps = Array.prototype.slice.call(document.querySelectorAll('#steps .step'));
    var tlProgress = document.getElementById('tlProgress');
    if (valley && story && pin) {
      var vScene = S2LLines.art(valley, {
        src: valley.dataset.src, pitch: 4.6, manual: true, boost: 1.1,
        route: [[0.12, 0.54], [0.35, 0.52], [0.6, 0.5], [0.86, 0.47], [1, 0.45]]
      });
      var desktop = window.matchMedia('(min-width: 961px)');
      var measure = function () {
        var h = pin.offsetHeight;
        story.style.setProperty('--pin-h', h + 'px');
        story.style.setProperty('--pin-top', Math.min(70, window.innerHeight - h - 10) + 'px');
      };
      var setProgress = function (reveal, beam) {
        vScene.reveal = reveal; vScene.beam = beam;
        var b = Math.max(0, beam);
        if (tlProgress) tlProgress.style.setProperty('--p', b.toFixed(4));
        steps.forEach(function (s, k) { s.classList.toggle('on', beam >= 0 && b >= k / steps.length + 0.02); });
        vScene.draw();
      };
      var onScroll = function () {
        if (!vScene.ready) return;
        if (reduced) { setProgress(1, 1); return; }
        var r = story.getBoundingClientRect();
        if (desktop.matches) {
          // Before the pin: lines draw in as the picture rises. While pinned: the beam crosses the bridge.
          var vr = valley.getBoundingClientRect();
          var reveal = Math.min(1, Math.max(0, (window.innerHeight - vr.top) / (vr.height * 0.9)));
          var total = story.offsetHeight - pin.offsetHeight;
          var pinned = Math.min(1, Math.max(0, (-r.top + (parseFloat(getComputedStyle(pin).top) || 0)) / Math.max(1, total)));
          setProgress(Math.max(reveal, pinned > 0 ? 1 : 0), pinned > 0 ? pinned : -1);
        } else {
          var p = Math.min(1, Math.max(0, (window.innerHeight * 0.95 - r.top) / (r.height + window.innerHeight * 0.3)));
          setProgress(Math.min(1, p * 2), p > 0.45 ? (p - 0.45) / 0.55 : -1);
        }
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('resize', function () { measure(); onScroll(); });
      var waitReady = function () { if (vScene.ready) { measure(); onScroll(); } else setTimeout(waitReady, 100); };
      waitReady();
    }
  }

  /* ---------- "What we do": words fill with colour as the section scrolls in ---------- */
  var fills = document.querySelectorAll('.fill-words');
  fills.forEach(function (el) {
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function (n) {
      var frag = document.createDocumentFragment();
      n.textContent.split(/(\s+)/).forEach(function (part) {
        if (!part) return;
        if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
        var sp = document.createElement('span'); sp.className = 'w'; sp.textContent = part; frag.appendChild(sp);
      });
      n.parentNode.replaceChild(frag, n);
    });
  });
  var fillWords = function () {
    fills.forEach(function (el) {
      var words = el.querySelectorAll('.w');
      var r = el.getBoundingClientRect();
      var p = reduced ? 1 : Math.min(1, Math.max(0, (window.innerHeight * 0.92 - r.top) / (window.innerHeight * 0.5)));
      var n = Math.round(p * words.length);
      words.forEach(function (w, k) { w.classList.toggle('on', k < n); });
    });
  };
  window.addEventListener('scroll', fillWords, { passive: true });
  fillWords();

  /* ---------- packaging form ---------- */
  var form = document.getElementById('packageForm');
  var status = document.getElementById('formStatus');
  if (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = form.elements.name.value.trim();
      var email = form.elements.email.value.trim();
      var tech = form.elements.technology.value.trim();
      status.classList.remove('error');
      if (!tech || !name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        status.classList.add('error');
        status.textContent = 'Please describe the technology and add your name and a valid email.';
        return;
      }
      var stage = (form.querySelector('input[name=stage]:checked') || {}).value || 'Not specified';
      var needs = Array.prototype.map.call(form.querySelectorAll('input[name=need]:checked'), function (i) { return i.value; });
      var body = [
        'Technology: ' + tech,
        'Stage: ' + stage,
        'Who it is for: ' + (form.elements.audience.value.trim() || 'Not specified'),
        'Needs next: ' + (needs.join(', ') || 'Not specified'),
        '',
        name + ' <' + email + '>'
      ].join('\n');
      window.location.href = 'mailto:hello@search2light.com?subject=' +
        encodeURIComponent('Package the opportunity — ' + name) + '&body=' + encodeURIComponent(body);
      status.textContent = 'Thanks, ' + name + '. Your email app should open with the details filled in.';
    });
  }

  var y = document.getElementById('year');
  if (y) y.textContent = new Date().getFullYear();
})();
