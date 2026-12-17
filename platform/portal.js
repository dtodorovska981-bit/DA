/* EPL Group investor portal: shared behaviour (static preview, no backend). */
(function () {
  'use strict';

  /* ---------- sign in ---------- */
  var form = document.getElementById('signin-form');
  if (form) {
    var email = document.getElementById('email');
    var error = document.getElementById('email-error');
    var sent = document.getElementById('signin-sent');
    var sentEmail = document.getElementById('signin-sent-email');
    var back = document.getElementById('signin-back');

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var value = email.value.trim();
      var ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
      email.setAttribute('aria-invalid', ok ? 'false' : 'true');
      error.hidden = ok;
      if (!ok) { email.focus(); return; }
      sentEmail.textContent = value;
      form.hidden = true;
      sent.hidden = false;
    });
    email.addEventListener('input', function () {
      email.removeAttribute('aria-invalid');
      error.hidden = true;
    });
    back.addEventListener('click', function () {
      sent.hidden = true;
      form.hidden = false;
      email.focus();
    });
  }
})();
