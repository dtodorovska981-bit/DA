/* EPL Group investor portal: Opportunities, Opportunity brief, Requests.
   Static preview: nothing is sent anywhere. */
(function () {
  'use strict';

  /* ---------- opportunities: type filters ---------- */
  var filters = document.querySelector('[data-filters]');
  if (filters) {
    var buttons = filters.querySelectorAll('[data-filter]');
    var items = document.querySelectorAll('[data-opp]');
    var list = document.querySelector('[data-opp-list]');
    var status = document.querySelector('[data-filter-status]');

    filters.addEventListener('click', function (e) {
      var button = e.target.closest('[data-filter]');
      if (!button) return;
      var type = button.getAttribute('data-filter');
      var shown = 0;
      var inList = 0;
      Array.prototype.forEach.call(buttons, function (b) {
        b.setAttribute('aria-pressed', b === button ? 'true' : 'false');
      });
      Array.prototype.forEach.call(items, function (item) {
        var match = type === 'all' || item.getAttribute('data-type') === type;
        item.hidden = !match;
        if (match) {
          shown += 1;
          if (list && list.contains(item)) inList += 1;
        }
      });
      if (list) list.hidden = inList === 0;
      if (status) status.textContent = 'Showing ' + shown + ' of ' + items.length + ' opportunities.';
    });
  }

  /* ---------- request buttons with an in-page confirmation ---------- */
  Array.prototype.forEach.call(document.querySelectorAll('[data-request]'), function (button) {
    button.addEventListener('click', function () {
      var key = button.getAttribute('data-request');
      var note = document.querySelector('[data-request-status="' + key + '"]');
      button.textContent = button.getAttribute('data-done-label') || button.textContent;
      button.disabled = true;
      if (note) note.hidden = false;
      if (key === 'materials') {
        Array.prototype.forEach.call(document.querySelectorAll('[data-material-label]'), function (label) {
          label.textContent = 'Requested';
        });
      }
    });
  });

  /* ---------- requests: ask for something new ---------- */
  var form = document.getElementById('ask-form');
  if (form) {
    var title = document.getElementById('ask-form-title');
    var note = document.getElementById('ask-note');
    var error = document.getElementById('ask-note-error');
    var cancel = document.getElementById('ask-cancel');
    var requests = document.getElementById('request-list');
    var template = document.getElementById('request-template');
    var opener = null;

    var close = function () {
      form.hidden = true;
      form.reset();
      note.removeAttribute('aria-invalid');
      error.hidden = true;
    };

    Array.prototype.forEach.call(document.querySelectorAll('[data-ask]'), function (button) {
      button.addEventListener('click', function () {
        opener = button;
        title.textContent = button.getAttribute('data-ask');
        form.hidden = false;
        form.scrollIntoView({ block: 'center' });
        note.focus({ preventScroll: true });
      });
    });

    note.addEventListener('input', function () {
      note.removeAttribute('aria-invalid');
      error.hidden = true;
    });

    cancel.addEventListener('click', function () {
      close();
      if (opener) opener.focus();
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var value = note.value.trim();
      if (!value) {
        note.setAttribute('aria-invalid', 'true');
        error.hidden = false;
        note.focus();
        return;
      }
      var card = template.content.firstElementChild.cloneNode(true);
      card.querySelector('[data-slot="title"]').textContent = title.textContent;
      card.querySelector('[data-slot="note"]').textContent = value;
      requests.insertBefore(card, requests.firstChild);
      close();
      card.scrollIntoView({ block: 'center' });
      card.focus({ preventScroll: true });
    });
  }
})();
