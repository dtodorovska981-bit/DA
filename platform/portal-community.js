/* EPL Group investor portal: community screens (Updates, Members, Your profile).
   Static preview: nothing is sent or stored beyond the page. */
(function () {
  'use strict';

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function initials(name) {
    var parts = name.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '';
    var first = parts[0].charAt(0);
    var last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : '';
    return (first + last).toUpperCase();
  }

  /* ---------- 08 updates: comments ---------- */
  var account = document.querySelector('.nav__account');
  var me = { name: 'Alex Morgan', initials: 'AM' };
  if (account && account.firstChild && account.firstChild.nodeType === 3) {
    var accountName = account.firstChild.textContent.trim();
    if (accountName) me = { name: accountName, initials: initials(accountName) };
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-post]'), function (post) {
    var list = post.querySelector('[data-comment-list]');
    var count = post.querySelector('[data-comment-count]');
    var toggle = post.querySelector('[data-comment-toggle]');
    var form = post.querySelector('[data-comment-form]');
    if (!list || !form) return;
    var input = form.querySelector('input');

    function updateCount() {
      var n = list.children.length;
      count.textContent = n === 0 ? 'No comments yet' : n + (n === 1 ? ' comment' : ' comments');
      list.hidden = n === 0;
    }

    if (toggle) {
      toggle.addEventListener('click', function () {
        form.hidden = false;
        toggle.setAttribute('aria-expanded', 'true');
        input.focus();
      });
    }

    input.addEventListener('input', function () { input.removeAttribute('aria-invalid'); });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var value = input.value.replace(/\s+/g, ' ').trim();
      if (!value) {
        input.setAttribute('aria-invalid', 'true');
        input.focus();
        return;
      }
      var now = new Date();
      var item = el('li', 'comment comment--new');
      var avatar = el('span', 'avatar', me.initials);
      avatar.setAttribute('aria-hidden', 'true');
      var text = el('div', 'comment__text');
      var meta = el('p', 'comment__meta');
      var time = el('time', 'text', now.getDate() + ' ' + MONTHS[now.getMonth()] + ' ' + now.getFullYear());
      time.setAttribute('datetime', now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()));
      meta.appendChild(el('span', 'ui', me.name));
      meta.appendChild(document.createTextNode(' '));
      meta.appendChild(time);
      text.appendChild(meta);
      text.appendChild(el('p', 'lead', value));
      item.appendChild(avatar);
      item.appendChild(text);
      list.appendChild(item);
      updateCount();
      input.value = '';
      input.focus();
    });
  });

  /* ---------- 09 members: filter pills ---------- */
  var filters = document.querySelector('[data-member-filters]');
  if (filters) {
    var pills = Array.prototype.slice.call(filters.querySelectorAll('[data-filter]'));
    var cards = Array.prototype.slice.call(document.querySelectorAll('[data-member]'));
    var memberList = document.querySelector('[data-member-list]');
    var empty = document.querySelector('[data-member-empty]');
    var status = document.querySelector('[data-member-status]');

    /* Counts come from the cards, so the pills always tell the truth. */
    pills.forEach(function (pill) {
      var type = pill.getAttribute('data-filter');
      var n = cards.filter(function (card) { return type === 'all' || card.getAttribute('data-type') === type; }).length;
      var out = pill.querySelector('[data-filter-count]');
      if (out) out.textContent = n;
    });

    var apply = function (type) {
      var shown = 0;
      cards.forEach(function (card) {
        var match = type === 'all' || card.getAttribute('data-type') === type;
        card.hidden = !match;
        if (match) shown += 1;
      });
      pills.forEach(function (pill) {
        pill.setAttribute('aria-pressed', pill.getAttribute('data-filter') === type ? 'true' : 'false');
      });
      if (memberList) memberList.hidden = shown === 0;
      if (empty) empty.hidden = shown !== 0;
      if (status) status.textContent = shown + (shown === 1 ? ' member shown' : ' members shown');
    };

    filters.addEventListener('click', function (e) {
      var pill = e.target.closest ? e.target.closest('[data-filter]') : null;
      if (pill) apply(pill.getAttribute('data-filter'));
    });
  }

  /* ---------- 11 your profile ---------- */
  var form = document.getElementById('profile-form');
  if (form) {
    var saved = document.getElementById('profile-saved');
    var cancel = document.getElementById('profile-cancel');
    var cardName = document.getElementById('profile-card-name');
    var cardRole = document.getElementById('profile-card-role');
    var cardInitials = document.getElementById('profile-initials');
    var navInitials = account ? account.querySelector('.avatar') : null;
    var toggles = Array.prototype.slice.call(form.querySelectorAll('.toggle'));
    var savedTimer = null;

    var field = function (id) { return document.getElementById(id); };
    var setError = function (id, message) {
      var input = field(id);
      var error = field(id + '-error');
      if (input && input.tagName === 'INPUT') input.setAttribute('aria-invalid', message ? 'true' : 'false');
      if (error) { error.textContent = message || ''; error.hidden = !message; }
      return !message;
    };
    var clearErrors = function () {
      Array.prototype.forEach.call(form.querySelectorAll('.field__error'), function (error) { error.hidden = true; error.textContent = ''; });
      Array.prototype.forEach.call(form.querySelectorAll('[aria-invalid]'), function (input) { input.removeAttribute('aria-invalid'); });
    };
    var hideSaved = function () {
      if (savedTimer) { clearTimeout(savedTimer); savedTimer = null; }
      saved.hidden = true;
    };

    /* "$300K", "1.5m", "750,000" -> dollars; NaN when it is not an amount. */
    var parseAmount = function (value) {
      var m = /^\$?\s*(\d+(?:\.\d+)?)\s*(k|m|b)?$/i.exec(value.replace(/,/g, '').trim());
      if (!m) return NaN;
      var mult = { k: 1e3, m: 1e6, b: 1e9 }[(m[2] || '').toLowerCase()] || 1;
      return parseFloat(m[1]) * mult;
    };

    var validate = function () {
      var firstInvalid = null;
      var check = function (id, message) {
        if (!setError(id, message) && !firstInvalid) firstInvalid = id;
      };
      [['full-name', 'Enter your full name.'], ['firm', 'Enter your firm.'], ['role', 'Enter your role.'], ['city', 'Enter your city.']].forEach(function (pair) {
        check(pair[0], field(pair[0]).value.trim() ? '' : pair[1]);
      });
      var groupOk = function (name) { return form.querySelectorAll('input[name="' + name + '"]:checked').length > 0; };
      var stagesOk = groupOk('stages');
      setError('stages', stagesOk ? '' : 'Choose at least one stage.');
      if (!stagesOk && !firstInvalid) firstInvalid = 'stages-pre-seed';
      var sectorsOk = groupOk('sectors');
      setError('sectors', sectorsOk ? '' : 'Choose at least one sector.');
      if (!sectorsOk && !firstInvalid) firstInvalid = 'sectors-cybersecurity';

      var min = parseAmount(field('smallest-check').value);
      var max = parseAmount(field('largest-check').value);
      check('smallest-check', isNaN(min) || min <= 0 ? 'Enter an amount, for example 250,000.' : '');
      var maxMessage = '';
      if (isNaN(max) || max <= 0) maxMessage = 'Enter an amount, for example $1M.';
      else if (!isNaN(min) && max < min) maxMessage = 'The largest check must be at least the smallest check.';
      check('largest-check', maxMessage);
      return firstInvalid;
    };

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      hideSaved();
      var firstInvalid = validate();
      if (firstInvalid) { field(firstInvalid).focus(); return; }
      var name = field('full-name').value.trim();
      cardName.textContent = name;
      cardRole.textContent = field('role').value.trim();
      cardInitials.textContent = initials(name);
      if (account) {
        account.firstChild.textContent = name + ' ';
        account.setAttribute('aria-label', 'Your profile: ' + name);
        if (navInitials) navInitials.textContent = initials(name);
      }
      saved.hidden = false;
      savedTimer = setTimeout(hideSaved, 4000);
    });

    form.addEventListener('input', function (e) {
      hideSaved();
      var target = e.target;
      if (target.type === 'checkbox') { setError(target.name, ''); return; }
      if (target.id) setError(target.id, '');
      target.removeAttribute('aria-invalid');
    });

    toggles.forEach(function (toggle) {
      toggle.addEventListener('click', function () {
        hideSaved();
        toggle.setAttribute('aria-checked', toggle.getAttribute('aria-checked') === 'true' ? 'false' : 'true');
      });
    });

    cancel.addEventListener('click', function () {
      form.reset();
      toggles.forEach(function (toggle) { toggle.setAttribute('aria-checked', toggle.getAttribute('data-default')); });
      clearErrors();
      hideSaved();
    });

    /* Add a photo: local preview only, the file never leaves the browser. */
    var photo = document.getElementById('profile-photo');
    var avatar = document.getElementById('profile-avatar');
    if (photo && avatar && window.URL && URL.createObjectURL) {
      photo.addEventListener('change', function () {
        var file = photo.files && photo.files[0];
        if (!file || file.type.indexOf('image/') !== 0) return;
        var img = avatar.querySelector('img');
        if (!img) {
          img = document.createElement('img');
          img.alt = '';
          img.width = 96;
          img.height = 96;
          avatar.appendChild(img);
        } else {
          URL.revokeObjectURL(img.src);
        }
        img.src = URL.createObjectURL(file);
        cardInitials.hidden = true;
      });
    }
  }
})();
