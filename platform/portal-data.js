/* Live content from Notion, through /api/data. The server sends only what this person's level may see.
   When the address does not answer (the preview, or before Notion is connected) the sample content stays. */
(function () {
  'use strict';
  var page = location.pathname.split('/').pop().replace(/\.html$/, '') || 'index';
  if (/[?&]share=1(&|$)/.test(location.search)) return;
  /* Pages that only hold sample content go back to their list once the portal is live. */
  var SAMPLE_ONLY = { invitation: 'events.html', 'seat-confirmed': 'events.html', recap: 'events.html', member: 'members.html' };
  var LIVE = 'epl-live';
  var wasLive = false; try { wasLive = sessionStorage.getItem(LIVE) === '1'; } catch (e) { /* not stored */ }
  if (wasLive) {
    if (SAMPLE_ONLY[page]) { location.replace(SAMPLE_ONLY[page]); return; }
    document.documentElement.classList.add('is-live');
  }
  var today = new Date().toISOString().slice(0, 10);
  function upcoming(list) { return list.filter(function (e) { return !e.date || String(e.date).slice(0, 10) >= today; }); }

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function chip(text, cls, dot) {
    var c = el('span', 'chip' + (cls ? ' ' + cls : ''));
    var i = el('img'); i.src = 'assets/' + (dot || 'dot-coral.svg'); i.alt = ''; i.width = 6; i.height = 6;
    c.appendChild(i); c.appendChild(document.createTextNode(text)); return c;
  }
  function slug(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function day(iso, long) {
    var d = new Date(String(iso).slice(0, 10) + 'T12:00:00');
    if (!iso || isNaN(d)) return '';
    return d.toLocaleDateString('en-GB', long ? { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function https(u) { return /^https:\/\//i.test(u || '') ? u : ''; }
  function facts(o) {
    return [['Stage', o.stage], ['Sector', o.sector], ['Minimum', o.minimum]].filter(function (f) { return f[1]; });
  }

  /* ---------- opportunities ---------- */
  function opportunities(items) {
    var list = document.querySelector('[data-opp-list]');
    if (!list) return;
    var featured = document.querySelector('.featured');
    var first = items.filter(function (o) { return o.featured; })[0];
    if (featured) {
      featured.hidden = !first;
      if (first) {
        featured.setAttribute('data-type', slug(first.type));
        var chips = featured.querySelector('.chips'); chips.textContent = '';
        chips.appendChild(chip('Featured ' + String(first.type || 'opportunity').toLowerCase(), 'chip--white'));
        if (first.availability) chips.appendChild(chip(first.availability, 'chip--coral', 'dot-white.svg'));
        featured.querySelector('.display').textContent = first.name;
        featured.querySelector('.lead').textContent = first.summary;
        var view = featured.querySelector('a.btn'); view.href = 'brief.html?id=' + first.id; view.setAttribute('aria-label', 'View one-pager: ' + first.name);
        var fig = featured.querySelector('.featured__figures'); fig.textContent = '';
        facts(first).forEach(function (f) {
          var d = el('div', 'figure'); d.appendChild(el('dd', 'figure__value', f[1])); d.appendChild(el('dt', 'figure__label', f[0])); fig.appendChild(d);
        });
      }
    }
    list.textContent = '';
    items.filter(function (o) { return o !== first; }).forEach(function (o) {
      var a = el('article', 'card opp-row'); a.setAttribute('data-opp', ''); a.setAttribute('data-type', slug(o.type));
      var text = el('div', 'opp-row__text'); var chips = el('div', 'chips');
      if (o.type) chips.appendChild(chip(o.type));
      if (o.availability) chips.appendChild(chip(o.availability, 'chip--blush'));
      text.appendChild(chips); text.appendChild(el('h2', 'h3', o.name)); text.appendChild(el('p', 'lead', o.summary));
      var dl = el('dl', 'facts opp-row__facts');
      facts(o).forEach(function (f) { var d = el('div', 'fact'); d.appendChild(el('dd', 'h4', f[1])); d.appendChild(el('dt', 'text', f[0])); dl.appendChild(d); });
      var link = el('a', 'btn btn--outline', 'View one-pager'); link.href = 'brief.html?id=' + o.id; link.setAttribute('aria-label', 'View one-pager: ' + o.name);
      a.appendChild(text); a.appendChild(dl); a.appendChild(link); list.appendChild(a);
    });
    var title = document.querySelector('.page-head__title .h2-light');
    if (title) title.textContent = items.length === 1 ? 'One opportunity' : items.length + ' opportunities';

    /* Filters: rebuilt for the live list. */
    var old = document.querySelector('[data-filters]');
    if (!old) return;
    var bar = old.cloneNode(false); old.parentNode.replaceChild(bar, old);
    var types = [['all', 'All']];
    items.forEach(function (o) { var s = slug(o.type); if (s && !types.some(function (t) { return t[0] === s; })) types.push([s, o.type]); });
    var all = function () { return Array.prototype.slice.call(document.querySelectorAll('[data-opp]')).filter(function (n) { return n !== featured || first; }); };
    types.forEach(function (t, i) {
      var b = el('button', 'filter'); b.type = 'button'; b.setAttribute('aria-pressed', String(i === 0));
      var count = t[0] === 'all' ? items.length : items.filter(function (o) { return slug(o.type) === t[0]; }).length;
      b.appendChild(document.createTextNode(t[1] + ' ')); b.appendChild(el('span', '', String(count)));
      b.addEventListener('click', function () {
        Array.prototype.forEach.call(bar.children, function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        all().forEach(function (n) { n.hidden = !(t[0] === 'all' || n.getAttribute('data-type') === t[0]); });
      });
      bar.appendChild(b);
    });
  }

  /* ---------- one opportunity ---------- */
  function brief(items) {
    var id = (/[?&]id=([a-f0-9]{32})/.exec(location.search) || [])[1];
    var o = items.filter(function (x) { return x.id === id; })[0] || (id ? null : items.filter(function (x) { return x.featured; })[0] || items[0]);
    if (!o) { location.replace('opportunities.html'); return; }
    document.title = o.name + ' | EPL Group investor portal';
    var hero = document.querySelector('.brief-hero');
    hero.querySelector('[aria-current="page"]').textContent = o.name;
    var chips = hero.querySelector('.chips'); chips.textContent = '';
    if (o.type) chips.appendChild(chip(o.type, 'chip--navy'));
    if (o.availability) chips.appendChild(chip(o.availability, 'chip--coral', 'dot-white.svg'));
    hero.querySelector('.display').textContent = o.name;
    hero.querySelector('.lead').textContent = o.summary;
    var fig = hero.querySelector('.brief-hero__figures'); fig.textContent = '';
    facts(o).forEach(function (f) { var d = el('div', 'figure'); d.appendChild(el('dd', 'figure__value', f[1])); d.appendChild(el('dt', 'figure__label', f[0])); fig.appendChild(d); });
    Array.prototype.forEach.call(document.querySelectorAll('.brief__section'), function (s) {
      if (!s.classList.contains('brief__section--prose')) { s.hidden = true; return; }
      Array.prototype.forEach.call(s.querySelectorAll('p'), function (p) { p.parentNode.removeChild(p); });
      String(o.overview || o.summary || '').split(/\n+/).forEach(function (t) { if (t.trim()) s.appendChild(el('p', 'lead', t.trim())); });
    });
    /* Shared links cannot open behind the login, so the share panel is not shown on live briefs. */
    Array.prototype.forEach.call(document.querySelectorAll('.share'), function (n) { n.hidden = true; });
    var materials = document.getElementById('materials');
    if (materials) {
      var deck = https(o.deck_link);
      Array.prototype.slice.call(materials.children).forEach(function (c, i) { if (i > 0) materials.removeChild(c); });
      if (deck) { var a = el('a', 'btn btn--navy', 'Open the one-pager'); a.href = deck; a.target = '_blank'; a.rel = 'noopener'; materials.appendChild(a); }
      else materials.appendChild(el('p', 'text', 'Materials are shared on request. Use "Request materials" above.'));
    }
  }

  /* ---------- events ---------- */
  function events(all) {
    /* Events that have taken place move to the past list. */
    var past = document.querySelector('[data-past]');
    var done = all.filter(function (e) { return e.date && String(e.date).slice(0, 10) < today; }).reverse();
    if (past) {
      past.hidden = !done.length;
      var ul = past.querySelector('ul'); ul.textContent = '';
      done.forEach(function (e) {
        var li = el('li'); var row = el('div', 'ev-past__row');
        row.appendChild(el('span', 'lead ev-past__date', day(e.date)));
        var t = el('span', 'ev-past__text'); t.appendChild(el('span', 'card-title', e.name)); t.appendChild(el('span', 'lead', [e.city, e.format].filter(Boolean).join(' · ')));
        row.appendChild(t); li.appendChild(row); ul.appendChild(li);
      });
    }
    var items = upcoming(all);
    var list = document.querySelector('[data-luma-list]');
    if (!list) return; /* the Luma calendar embed is in use */
    Array.prototype.forEach.call(document.querySelectorAll('[data-luma-sample]'), function (n) { n.hidden = true; });
    var title = document.querySelector('[data-luma-title]'); if (title) title.textContent = 'Upcoming events';
    list.textContent = '';
    if (!items.length) { list.appendChild(el('p', 'lead', 'No events are open to you right now.')); return; }
    var photos = { dinner: 'event-dinner.png', breakfast: 'event-breakfast.png', briefing: 'event-briefing.png', reception: 'event-reception.png' };
    items.forEach(function (e) {
      var card = el('article', 'ev-card');
      var photo = el('div', 'photo ev-card__photo'); var img = el('img', 'photo__img'); img.src = 'assets/' + (photos[slug(e.format)] || 'event-dinner.png'); img.alt = '';
      photo.appendChild(img); if (e.date) photo.appendChild(chip(day(e.date, true), 'chip--white'));
      var body = el('div', 'ev-card__body'); var text = el('div', 'ev-card__text');
      text.appendChild(el('h3', 'h3', e.name));
      text.appendChild(el('p', 'lead', [e.city, e.format].filter(Boolean).join(' · ')));
      if (e.theme) text.appendChild(el('p', 'text', 'Theme: ' + e.theme));
      if (e.summary) text.appendChild(el('p', 'text', e.summary));
      var foot = el('div', 'ev-card__footer'); var link = https(e.rsvp_link);
      foot.appendChild(chip(link ? 'Open to RSVP' : 'Details to follow', 'chip--blush'));
      if (link) { var a = el('a', 'btn btn--outline', 'RSVP'); a.href = link; a.target = '_blank'; a.rel = 'noopener'; a.setAttribute('aria-label', 'RSVP: ' + e.name); foot.appendChild(a); }
      body.appendChild(text); body.appendChild(foot); card.appendChild(photo); card.appendChild(body); list.appendChild(card);
    });
  }

  /* ---------- updates ---------- */
  function updates(items) {
    var posts = document.querySelectorAll('[data-post]');
    if (!posts.length) return;
    var parent = posts[0].parentNode, before = posts[0];
    items.forEach(function (u) {
      var a = el('article', 'card post');
      var head = el('header', 'post__author'); var av = el('span', 'avatar avatar--56', 'EPL'); av.setAttribute('aria-hidden', 'true');
      var who = el('div', 'post__author-text'); who.appendChild(el('p', 'h4', u.name));
      who.appendChild(el('p', 'text', [u.category, day(u.date)].filter(Boolean).join('  ·  ')));
      head.appendChild(av); head.appendChild(who); a.appendChild(head);
      String(u.summary || '').split(/\n+/).forEach(function (t) { if (t.trim()) a.appendChild(el('p', 'lead lead--navy', t.trim())); });
      var link = https(u.link);
      if (link) { var b = el('a', 'btn btn--outline', 'Read more'); b.href = link; b.target = '_blank'; b.rel = 'noopener'; a.appendChild(b); }
      parent.insertBefore(a, before);
    });
    if (!items.length) parent.insertBefore(el('p', 'lead', 'No updates yet.'), before);
    Array.prototype.forEach.call(posts, function (p) { parent.removeChild(p); });
  }

  /* ---------- members ---------- */
  function members(items) {
    var list = document.querySelector('[data-member-list]');
    if (!list) return;
    var filters = document.querySelector('[data-member-filters]'); if (filters) filters.hidden = true;
    list.textContent = '';
    items.forEach(function (m) {
      var li = el('li', 'member');
      var parts = String(m.name).split(/\s+/);
      var av = el('span', 'avatar avatar--64', (parts[0].charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : '')).toUpperCase()); av.setAttribute('aria-hidden', 'true');
      var text = el('div', 'member__text'); text.appendChild(el('h2', 'card-title', m.name));
      text.appendChild(el('p', 'lead', [m.role, m.type || m.firm].filter(Boolean).join(' · ')));
      if (m.city) text.appendChild(el('p', 'text', m.city));
      var chips = el('div', 'chips'); [].concat(m.focus || []).forEach(function (f) { chips.appendChild(el('span', 'chip', f)); });
      var foot = el('div', 'member__footer'); var a = el('a', 'btn btn--outline', 'Request introduction'); a.href = 'requests.html'; a.setAttribute('aria-label', 'Request introduction to ' + m.name);
      foot.appendChild(a); li.appendChild(av); li.appendChild(text); li.appendChild(chips); li.appendChild(foot); list.appendChild(li);
    });
    var empty = document.querySelector('[data-member-empty]'); if (empty) empty.hidden = items.length > 0;
  }

  /* ---------- overview ---------- */
  function overview(d) {
    function story(href, title, lead) {
      var s = document.querySelector('.story[href="' + href + '"]'); if (!s) return;
      s.querySelector('.h3').textContent = title; if (lead) s.querySelector('.lead').textContent = lead;
    }
    var n = d.opportunities.length;
    story('opportunities.html', n === 0 ? 'No opportunities are open right now.' : n === 1 ? 'One opportunity is open to you.' : n + ' opportunities are open to you.',
      'Open a one-pager to see the terms and ask for the materials.');
    var next = upcoming(d.events)[0];
    story('events.html', next ? 'Next: ' + next.name + '.' : 'No events are scheduled yet.',
      next ? [day(next.date, true), next.city].filter(Boolean).join(' · ') : 'Dinners, breakfasts and briefings appear here when they open.');
    var last = d.updates[0];
    story('updates.html', last ? last.name : 'News from EPL.', last ? 'Posted ' + day(last.date) + '. Read the latest from the EPL team.' : 'Updates from the EPL team appear here.');
  }

  /* ---------- "Coming up" on the updates page ---------- */
  function comingUp(all) {
    var ul = document.querySelector('[data-coming-up]'); if (!ul) return;
    ul.textContent = '';
    var items = upcoming(all).slice(0, 3);
    items.forEach(function (e) {
      var li = el('li', 'panel__event'); var t = el('time', 'text', day(e.date)); t.setAttribute('datetime', String(e.date).slice(0, 10));
      var a = el('a', 'h4', e.name); a.href = 'events.html'; li.appendChild(t); li.appendChild(a); ul.appendChild(li);
    });
    if (!items.length) ul.appendChild(el('li', 'text', 'No events are scheduled yet.'));
  }

  /* ---------- team page: the People database ---------- */
  function team(people) {
    var body = document.querySelector('[data-people]'), head = document.querySelector('[data-people-head]'); if (!body) return;
    head.textContent = ''; var hr = el('tr');
    ['Name', 'Email', 'Level', 'Status', 'Welcome form'].forEach(function (h) { var th = el('th', '', h); th.scope = 'col'; hr.appendChild(th); });
    head.appendChild(hr); body.textContent = '';
    people.forEach(function (p) {
      var tr = el('tr');
      [p.name || '(no name)', p.email, p.level || 'Not set', p.status || 'Not set', p.onboarded === true ? 'Received' : 'Not yet'].forEach(function (v) { tr.appendChild(el('td', '', v)); });
      body.appendChild(tr);
    });
  }

  function live(d) {
    try { sessionStorage.setItem(LIVE, '1'); } catch (e) { /* not stored */ }
    if (SAMPLE_ONLY[page]) { location.replace(SAMPLE_ONLY[page]); return; }
    document.documentElement.classList.add('is-live');
    Array.prototype.forEach.call(document.querySelectorAll('[data-live-only]'), function (n) { n.hidden = false; });
    /* Welcome answers that did not reach EPL earlier are sent again. */
    try {
      var saved = localStorage.getItem('epl-portal-profile');
      if (saved && (localStorage.getItem('epl-profile-unsent') === '1' || !d.me.onboarded && !sessionStorage.getItem('epl-profile-tried'))) {
        sessionStorage.setItem('epl-profile-tried', '1');
        fetch('/api/profile', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: saved })
          .then(function (r) { if (r.ok) localStorage.removeItem('epl-profile-unsent'); }).catch(function () { /* next page tries again */ });
      }
    } catch (e) { /* storage unavailable */ }
    if (page === 'overview') overview(d);
    if (page === 'updates') comingUp(d.events);
    if (page === 'team') team(d.team || []);
  }

  fetch('/api/data', { credentials: 'same-origin', headers: { accept: 'application/json' } })
    .then(function (r) { if (!r.ok || !/json/.test(r.headers.get('content-type') || '')) throw new Error('no live data'); return r.json(); })
    .then(function (d) {
      if (!d || !d.me) return;
      d.opportunities = d.opportunities || []; d.events = d.events || []; d.updates = d.updates || [];
      live(d);
      if (page === 'opportunities') opportunities(d.opportunities || []);
      if (page === 'brief') brief(d.opportunities || []);
      if (page === 'events') events(d.events || []);
      if (page === 'updates') updates(d.updates || []);
      if (page === 'members') members(d.members || []);
    })
    .catch(function () {
      /* No live data: the sample content stays, and comes back if it was hidden. */
      try { sessionStorage.removeItem(LIVE); } catch (e) { /* not stored */ }
      document.documentElement.classList.remove('is-live');
    });
})();
