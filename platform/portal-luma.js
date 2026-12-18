/* EPL Group investor portal: live events from Luma.
   Talks to the portal's own server functions (netlify/functions), which hold the
   Luma API key. Where those functions are not available (the static preview),
   nothing changes and the sample events stay on the page. */
(function () {
  'use strict';

  var section = document.querySelector('[data-luma-events]');
  if (!section) return;

  var email, profile;
  try { email = sessionStorage.getItem('epl-portal-access'); } catch (e) { /* storage unavailable */ }
  try { profile = JSON.parse(localStorage.getItem('epl-portal-profile') || 'null'); } catch (e) { /* storage unavailable */ }
  if (!email) return;

  var API = '/.netlify/functions/';
  var LABELS = {
    approved: ['Seat confirmed', 'chip--coral', 'dot-white.svg'],
    pending_approval: ['Awaiting confirmation', 'chip--blush', 'dot-coral.svg'],
    waitlist: ['On the waitlist', 'chip--blush', 'dot-coral.svg'],
    invited: ['You are invited', 'chip--coral', 'dot-white.svg'],
    declined: ['Declined', '', 'dot-navy.svg'],
    none: ['Open to RSVP', 'chip--blush', 'dot-coral.svg'],
    closed: ['Registration closed', '', 'dot-navy.svg']
  };

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function dot(file) {
    var img = el('img');
    img.src = 'assets/' + file; img.alt = ''; img.width = 6; img.height = 6;
    return img;
  }
  function chip(key) {
    var def = LABELS[key] || LABELS.none;
    var node = el('span', 'chip ' + def[1]);
    node.appendChild(dot(def[2]));
    node.appendChild(document.createTextNode(def[0]));
    return node;
  }
  function when(event) {
    var options = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' };
    try { options.timeZone = event.timezone; return new Date(event.start_at).toLocaleString('en-US', options); }
    catch (e) { delete options.timeZone; return new Date(event.start_at).toLocaleString('en-US', options); }
  }

  function card(event) {
    var article = el('article', 'ev-card');
    var photo = el('div', 'photo ev-card__photo ev-card__photo--plain luma-card__photo');
    if (event.cover_url) {
      var img = el('img', 'photo__img');
      img.src = event.cover_url; img.alt = ''; img.loading = 'lazy';
      photo.appendChild(img);
    }
    var date = el('span', 'chip chip--white');
    date.appendChild(dot('dot-coral.svg'));
    date.appendChild(document.createTextNode(when(event)));
    photo.appendChild(date);

    var body = el('div', 'ev-card__body');
    var text = el('div', 'ev-card__text');
    text.appendChild(el('h3', 'h3', event.name));
    var place = event.online ? 'Online' : (event.city || 'Location shared with confirmed guests');
    text.appendChild(el('p', 'lead', place + (event.spots_remaining !== null ? ' · ' + event.spots_remaining + (event.spots_remaining === 1 ? ' seat left' : ' seats left') : '')));
    var note = el('p', 'text luma-card__note');
    note.setAttribute('role', 'status');
    text.appendChild(note);

    var footer = el('div', 'ev-card__footer');
    var actions = el('div', 'actions');
    body.appendChild(text); body.appendChild(footer);
    article.appendChild(photo); article.appendChild(body);

    function reply(kind, button) {
      Array.prototype.forEach.call(actions.querySelectorAll('button'), function (b) { b.disabled = true; });
      note.textContent = 'Sending your reply…';
      fetch(API + 'luma-rsvp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ event_id: event.id, email: email, name: profile && profile.name, reply: kind })
      }).then(function (res) {
        return res.json().then(function (data) { if (!res.ok) throw new Error(data.error); return data; });
      }).then(function (data) {
        event.status = data.status;
        draw();
        note.textContent = {
          approved: 'Your seat is confirmed. Luma has emailed you the details.',
          pending_approval: 'Thank you. The EPL team will confirm your seat.',
          waitlist: 'You are on the waitlist. We will tell you if a seat opens.',
          declined: 'You have declined this invitation.'
        }[data.status] || '';
      }).catch(function () {
        draw();
        note.textContent = 'We could not record your reply. Try again, or tell your EPL partner.';
      });
    }

    function draw() {
      footer.textContent = ''; actions.textContent = '';
      var status = event.status || (event.registration_open ? 'none' : 'closed');
      footer.appendChild(chip(status));
      var canAccept = event.registration_open && (status === 'none' || status === 'invited' || status === 'declined');
      var canDecline = status === 'invited' || status === 'approved' || status === 'pending_approval' || status === 'waitlist';
      if (canAccept) {
        var accept = el('button', 'btn btn--coral', status === 'invited' ? 'Accept' : 'Request a seat');
        accept.type = 'button';
        accept.setAttribute('aria-label', accept.textContent + ': ' + event.name);
        accept.addEventListener('click', function () { reply('accept', accept); });
        actions.appendChild(accept);
      }
      if (canDecline) {
        var decline = el('button', 'btn btn--outline', status === 'invited' ? 'Decline' : 'Cancel my seat');
        decline.type = 'button';
        decline.setAttribute('aria-label', decline.textContent + ': ' + event.name);
        decline.addEventListener('click', function () { reply('decline', decline); });
        actions.appendChild(decline);
      }
      if (actions.childNodes.length) footer.appendChild(actions);
    }
    draw();
    return article;
  }

  fetch(API + 'luma-events?email=' + encodeURIComponent(email), { headers: { accept: 'application/json' } })
    .then(function (res) {
      if (!res.ok || (res.headers.get('content-type') || '').indexOf('application/json') === -1) throw new Error('unavailable');
      return res.json();
    })
    .then(function (data) {
      if (!data || !Array.isArray(data.events)) return;
      var grid = section.querySelector('[data-luma-list]');
      var title = section.querySelector('[data-luma-title]');
      /* The page's sample event blocks give way to the live list. */
      Array.prototype.forEach.call(document.querySelectorAll('[data-luma-sample]'), function (node) { node.hidden = true; });
      if (title) title.textContent = 'Upcoming events';
      grid.textContent = '';
      if (!data.events.length) {
        grid.appendChild(el('p', 'lead', 'No events are scheduled right now. Your EPL partner will tell you when the next one opens.'));
        return;
      }
      data.events.forEach(function (event) { grid.appendChild(card(event)); });
    })
    .catch(function () { /* functions not available: keep the sample events */ });
})();
