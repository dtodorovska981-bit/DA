/* EPL Group investor portal: events screens (static preview, no backend). */
(function () {
  'use strict';

  var REPLY_KEY = 'epl-invitation-reply';
  var VISIBLE_KEY = 'epl-invitation-visible';

  function read(key) {
    try { return window.sessionStorage.getItem(key); } catch (e) { return null; }
  }
  function write(key, value) {
    try {
      if (value === null) { window.sessionStorage.removeItem(key); }
      else { window.sessionStorage.setItem(key, value); }
    } catch (e) { /* storage unavailable: state lasts for this page only */ }
  }

  /* ---------- invitation reply ---------- */
  var reply = document.querySelector('[data-reply]');
  if (reply) {
    var actions = reply.querySelector('[data-reply-actions]');
    var declined = reply.querySelector('[data-reply-declined]');
    var accept = reply.querySelector('[data-reply-accept]');
    var decline = reply.querySelector('[data-reply-decline]');
    var change = reply.querySelector('[data-reply-change]');

    var showDeclined = function (on, focus) {
      actions.hidden = on;
      declined.hidden = !on;
      if (focus) { (on ? declined : decline).focus(); }
    };

    accept.addEventListener('click', function () { write(REPLY_KEY, 'accepted'); });
    decline.addEventListener('click', function () {
      write(REPLY_KEY, 'declined');
      showDeclined(true, true);
    });
    change.addEventListener('click', function () {
      write(REPLY_KEY, null);
      showDeclined(false, true);
    });
    if (read(REPLY_KEY) === 'declined') { showDeclined(true, false); }
  }

  /* "Change my reply" on the confirmation page reopens the invitation. */
  var reset = document.querySelector('[data-reply-reset]');
  if (reset) {
    reset.addEventListener('click', function () { write(REPLY_KEY, null); });
  }

  /* ---------- visibility switch ---------- */
  var toggle = document.querySelector('[data-visibility-toggle]');
  if (toggle) {
    if (read(VISIBLE_KEY) === 'false') { toggle.setAttribute('aria-checked', 'false'); }
    toggle.addEventListener('click', function () {
      var on = toggle.getAttribute('aria-checked') !== 'true';
      toggle.setAttribute('aria-checked', on ? 'true' : 'false');
      write(VISIBLE_KEY, on ? 'true' : 'false');
    });
  }

  /* ---------- add to calendar (.ics) ---------- */
  function icsEscape(text) {
    return String(text || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
  }
  function icsStamp(date) {
    return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  }
  function download(href, filename) {
    var a = document.createElement('a');
    a.href = href;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-calendar]'), function (button) {
    button.addEventListener('click', function () {
      var d = button.dataset;
      var ics = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//EPL Group//Investor portal//EN',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        'BEGIN:VEVENT',
        'UID:' + d.start + '-' + (d.filename || 'event').replace(/\.ics$/, '') + '@app.eplgroup.co',
        'DTSTAMP:' + icsStamp(new Date()),
        'DTSTART:' + d.start,
        'DTEND:' + d.end,
        'SUMMARY:' + icsEscape(d.title),
        'LOCATION:' + icsEscape(d.location),
        'DESCRIPTION:' + icsEscape(d.description),
        'STATUS:CONFIRMED',
        'END:VEVENT',
        'END:VCALENDAR'
      ].join('\r\n') + '\r\n';
      var url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
      download(url, d.filename || 'event.ics');
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });
  });

  /* ---------- recap: download all photos ---------- */
  Array.prototype.forEach.call(document.querySelectorAll('[data-download-all]'), function (button) {
    button.addEventListener('click', function () {
      var imgs = document.querySelectorAll(button.getAttribute('data-download-all') + ' img');
      Array.prototype.forEach.call(imgs, function (img, i) {
        setTimeout(function () {
          var src = img.getAttribute('src');
          download(src, src.split('/').pop());
        }, i * 250);
      });
    });
  });

  /* ---------- recap: comments ---------- */
  var comments = document.querySelector('[data-comments]');
  if (comments) {
    var form = comments.querySelector('[data-comments-form]');
    var list = comments.querySelector('[data-comments-list]');
    var count = comments.querySelector('[data-comments-count]');
    var input = form.querySelector('input, textarea');
    var error = form.querySelector('.field__error');
    var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    var el = function (tag, className, text) {
      var node = document.createElement(tag);
      if (className) { node.className = className; }
      if (text != null) { node.textContent = text; }
      return node;
    };

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var value = input.value.trim();
      if (!value) {
        input.setAttribute('aria-invalid', 'true');
        error.hidden = false;
        input.focus();
        return;
      }
      var now = new Date();
      var item = el('li', 'ev-comment');
      var avatar = el('span', 'avatar', form.dataset.initials);
      avatar.setAttribute('aria-hidden', 'true');
      var text = el('div', 'ev-comment__text');
      var meta = el('p', 'ev-comment__meta');
      meta.appendChild(el('span', 'ui', form.dataset.author));
      var time = el('time', 'text', now.getDate() + ' ' + MONTHS[now.getMonth()] + ' ' + now.getFullYear());
      time.setAttribute('datetime', now.toISOString().slice(0, 10));
      meta.appendChild(time);
      text.appendChild(meta);
      text.appendChild(el('p', 'lead', value));
      item.appendChild(avatar);
      item.appendChild(text);
      list.appendChild(item);

      var total = list.children.length;
      count.textContent = total + (total === 1 ? ' comment' : ' comments');
      input.value = '';
      input.focus();
    });
    input.addEventListener('input', function () {
      input.removeAttribute('aria-invalid');
      error.hidden = true;
    });
  }
})();
