/* EPL Group investor portal: shared behaviour (static preview, no backend).
   Access check is client-side only: it keeps the preview tidy, it is not security. */
(function () {
  'use strict';

  /* Emails that may enter the portal. Add more addresses here, in lower case. */
  var INVITED = ['dragana@dnaproplans.com'];
  var KEY = 'epl-portal-access';

  function read() { try { return sessionStorage.getItem(KEY); } catch (e) { return undefined; } }
  function write(v) { try { sessionStorage.setItem(KEY, v); } catch (e) { /* storage unavailable */ } }

  var form = document.getElementById('signin-form');

  /* ---------- portal pages: require sign in ---------- */
  /* read() is undefined when storage is unavailable; then the pages stay open. */
  if (!form && read() === null) {
    location.replace('index.html');
    return;
  }

  /* ---------- sign in ---------- */
  if (form) {
    var email = document.getElementById('email');
    var error = document.getElementById('email-error');

    var fail = function (message) {
      error.textContent = message;
      error.hidden = false;
      email.setAttribute('aria-invalid', 'true');
      email.focus();
    };

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var value = email.value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) { fail('Enter a valid email address.'); return; }
      if (INVITED.indexOf(value) === -1) { fail('This address is not on the invitation list. Speak with your EPL partner.'); return; }
      write(value);
      location.href = 'overview.html';
    });
    email.addEventListener('input', function () {
      email.removeAttribute('aria-invalid');
      error.hidden = true;
    });
  }
})();
