/* EPL Group website: "Request access" form. Sends the answers to /api/request-access.
   The thank-you message appears only when the server confirms the request was saved. */
(function () {
  'use strict';
  var box = document.getElementById('request-access');
  if (!box) return;
  var form = box.querySelector('form'), done = box.querySelector('.ra__done'), status = box.querySelector('.ra__status');
  var button = form.querySelector('[type="submit"]'), text = button.querySelector('span') || button, label = text.textContent, opened = Date.now();
  var REQUIRED = { name: 'Enter your full name.', email: 'Enter your work email, for example name@company.com.', company: 'Enter your company.',
    type: 'Choose your investor type.', ticket: 'Choose your typical ticket size.', platform: 'Choose a platform of interest.', consent: 'Tick the box to continue.' };

  function field(name) { return form.elements[name]; }
  function mark(name, message) {
    var input = field(name), note = document.getElementById('ra-' + name + '-error');
    if (!input || !note) return;
    note.textContent = message || ''; note.hidden = !message;
    if (message) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
  }
  function say(message) { status.textContent = message || ''; status.hidden = !message; }
  function show(errors) {
    var first = null;
    Object.keys(REQUIRED).forEach(function (name) { mark(name, errors[name]); if (errors[name] && !first) first = field(name); });
    if (first) first.focus();
    return !first;
  }

  /* Cloudflare Turnstile, only when a site key is set on the section. */
  var siteKey = box.getAttribute('data-turnstile');
  if (siteKey) {
    var slot = box.querySelector('[data-turnstile-slot]'); slot.hidden = false;
    var widget = document.createElement('div'); widget.className = 'cf-turnstile'; widget.setAttribute('data-sitekey', siteKey); slot.appendChild(widget);
    var s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js'; s.async = true; s.defer = true; document.head.appendChild(s);
  }

  form.addEventListener('input', function (e) { if (e.target.name) mark(e.target.name, ''); });
  form.addEventListener('change', function (e) { if (e.target.name) mark(e.target.name, ''); });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    say('');
    var v = { name: field('name').value.trim(), email: field('email').value.trim(), company: field('company').value.trim(), type: field('type').value,
      ticket: field('ticket').value, platform: field('platform').value, message: field('message').value.trim(), consent: field('consent').checked,
      website: field('website').value, elapsed: Date.now() - opened };
    var token = form.querySelector('[name="cf-turnstile-response"]'); if (token) v.turnstile = token.value;
    var errors = {};
    if (v.name.length < 2) errors.name = REQUIRED.name;
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v.email)) errors.email = REQUIRED.email;
    if (!v.company) errors.company = REQUIRED.company;
    if (!v.type) errors.type = REQUIRED.type;
    if (!v.ticket) errors.ticket = REQUIRED.ticket;
    if (!v.platform) errors.platform = REQUIRED.platform;
    if (!v.consent) errors.consent = REQUIRED.consent;
    if (!show(errors)) return;

    button.disabled = true; text.textContent = 'Sending…';
    var failed = 'We could not send your request. Check your connection and try again, or write to us directly.';
    fetch(box.getAttribute('data-endpoint') || '/api/request-access', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) })
      .then(function (r) {
        return r.text().then(function (t) {
          var j = null; try { j = JSON.parse(t); } catch (err) { /* not the endpoint's answer */ }
          return { ok: r.ok && j && j.ok === true, data: j || {} };
        });
      })
      .then(function (res) {
        if (res.ok) {
          form.hidden = true; done.hidden = false; done.focus();
          return;
        }
        if (res.data.fields) show(res.data.fields);
        say(res.data.error || failed);
        if (window.turnstile) { try { window.turnstile.reset(); } catch (err) { /* no widget */ } }
      })
      .catch(function () { say(failed); })
      .then(function () { button.disabled = false; text.textContent = label; });
  });
})();
