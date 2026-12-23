/* EPL Group investor portal: shared behaviour (static preview, no backend).
   Access check is client-side only: it keeps the preview tidy, it is not security. */
(function () {
  'use strict';

function start(ACCESS) {

  /* Who may enter the portal, and at which access level. Add addresses here, in lower case.
       internal  the EPL team: sees everything, plus the Team page and "View as"
       bizdev    a capital raiser in the EPL network: opportunities, events and their own links
       investor  an invited investor (LP): the portal as designed */
  var LEVELS = { 'dragana@dnaproplans.com': 'internal', 'dragana@eplgroup.co': 'internal' };
  var INVITED = Object.keys(LEVELS);
  var VIEW = 'epl-portal-view-as';    /* the level an internal user is previewing */
  var KEY = 'epl-portal-access';      /* signed-in email, for this browser tab */
  var PROFILE = 'epl-portal-profile'; /* answers from the welcome form, kept in this browser */

  /* On the live site the server checks sign-in and passes the session in; the lists above are then unused. */
  var SERVER = window.EPL_SERVER === true;
  var SESSION = window.EPL_SESSION || null;
  function post(path, data) {
    return fetch('api/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong. Try again.'); return j; }); });
  }

  /* Each returns undefined when storage is unavailable; then nothing is gated. */
  function read() { if (ACCESS) return ACCESS.email; if (SERVER) return SESSION ? SESSION.email : null; try { return sessionStorage.getItem(KEY); } catch (e) { return undefined; } }
  function write(v) { try { sessionStorage.setItem(KEY, v); } catch (e) { /* storage unavailable */ } }
  function readProfile() {
    if (SERVER) return SESSION ? SESSION.profile || null : null;
    try { var raw = localStorage.getItem(PROFILE); return raw ? JSON.parse(raw) : null; } catch (e) { return undefined; }
  }
  function writeProfile(p) { try { localStorage.setItem(PROFILE, JSON.stringify(p)); } catch (e) { /* storage unavailable */ } }
  function byId(id) { return document.getElementById(id); }

  /* Amounts are shown as 250,000. Typing 250k or 1m works too. */
  function amount(v) {
    var m = /^\s*\$?\s*([\d.,]+)\s*([km])?/i.exec(String(v || ''));
    if (!m) return String(v || '').trim();
    var n = parseFloat(m[1].replace(/,/g, '')) * (m[2] ? (m[2].toLowerCase() === 'k' ? 1e3 : 1e6) : 1);
    return isFinite(n) && n > 0 ? Math.round(n).toLocaleString('en-US') : String(v || '').trim();
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-amount]'), function (input) {
    if (input.value) input.value = input.defaultValue = amount(input.value);
    input.addEventListener('blur', function () { if (input.value.trim()) input.value = amount(input.value); });
  });

  /* Footer disclosure, from portal-config.js. */
  var disclosure = window.EPL_CONFIG && String(window.EPL_CONFIG.disclosure || '').trim();
  var footer = document.querySelector('.footer__inner');
  if (disclosure && footer) { var dp = document.createElement('p'); dp.className = 'footer__disclosure'; dp.textContent = disclosure; footer.appendChild(dp); }

  var form = byId('signin-form');
  var welcome = document.body.hasAttribute('data-onboarding');
  var signedIn = read();
  var profile = readProfile();
  /* A profile belongs to the address that filled it in. */
  if (profile && signedIn && profile.email && profile.email !== signedIn) profile = null;

  /* ---------- every page but sign in: require sign in, then the welcome form ---------- */
  /* A shared link (?share=1) on a shareable page opens without sign in; its details are blurred. */
  var sharedView = /[?&]share=1(&|$)/.test(location.search) && document.body.hasAttribute('data-share-private');
  if (!form && !sharedView && signedIn === null) { location.replace('index.html'); return; }
  if (!form && !sharedView && !welcome && profile === null) { location.replace('welcome.html'); return; }

  /* ---------- sign in ---------- */
  if (form && ACCESS) { location.replace(profile ? 'overview.html' : 'welcome.html'); return; }
  if (form) {
    var email = byId('email');
    var error = byId('email-error');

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
      if (SERVER) {
        var button = form.querySelector('button[type="submit"], .btn-pill');
        if (button) button.disabled = true;
        post('signin', { email: value }).then(function (res) {
          var sent = byId('signin-sent') || document.createElement('p');
          sent.id = 'signin-sent'; sent.className = 'lead'; sent.setAttribute('role', 'status');
          sent.textContent = 'If ' + value + ' is on the invitation list, a sign-in link is on its way. It works once and expires in 15 minutes.';
          if (res.dev_link) { var a = document.createElement('a'); a.href = res.dev_link; a.id = 'dev-link'; a.textContent = ' Open the test link'; sent.appendChild(a); }
          form.parentNode.insertBefore(sent, form.nextSibling);
          if (button) button.disabled = false;
        }, function (err) { if (button) button.disabled = false; fail(err.message); });
        return;
      }
      if (INVITED.indexOf(value) === -1) { fail('This address is not on the invitation list. Speak with your EPL partner.'); return; }
      write(value);
      var known = readProfile();
      location.href = known && known.email === value ? 'overview.html' : 'welcome.html';
    });
    if (/[?&]expired=1/.test(location.search)) fail('That sign-in link has expired or was already used. Ask for a new one.');
    email.addEventListener('input', function () {
      email.removeAttribute('aria-invalid');
      error.hidden = true;
    });
    return;
  }

  /* ---------- welcome: what the portal is, then your information ---------- */
  if (welcome) {
    var intro = byId('welcome-intro');
    var details = byId('welcome-details');
    var stepLabel = byId('welcome-step-label');
    var wform = byId('welcome-form');

    var show = function (step) {
      intro.hidden = step !== 1;
      details.hidden = step !== 2;
      stepLabel.textContent = 'Step ' + step + ' of 2';
      window.scrollTo(0, 0);
      byId(step === 1 ? 'welcome-intro-title' : 'welcome-details-title').focus({ preventScroll: true });
    };
    byId('welcome-continue').addEventListener('click', function () { show(2); });
    byId('welcome-back').addEventListener('click', function () { show(1); });
    if (signedIn) byId('w-email').value = signedIn;

    var setError = function (id, message) {
      var el = byId(id + '-error');
      var input = byId(id);
      el.textContent = message || '';
      el.hidden = !message;
      if (input) { if (message) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); }
    };
    var checked = function (name) {
      return Array.prototype.map.call(wform.querySelectorAll('[name="' + name + '"]:checked'), function (i) { return i.value; });
    };
    var REQUIRED = [['w-name', 'Enter your full name.'], ['w-firm', 'Enter your firm.'], ['w-role', 'Enter your role.'], ['w-city', 'Enter your city.'],
      ['w-phone', 'Enter your mobile number.'], ['w-linkedin', 'Enter your LinkedIn profile link.'], ['w-smallest', 'Enter your smallest check, for example 250,000.']];
    var GROUPS = [['type', 'w-type', 'Choose how you invest.'], ['stages', 'w-stages', 'Choose at least one stage.'], ['sectors', 'w-sectors', 'Choose at least one sector.']];

    wform.addEventListener('input', function (e) {
      var t = e.target;
      if (t.id && byId(t.id + '-error')) setError(t.id, '');
      GROUPS.forEach(function (g) { if (t.name === g[0]) setError(g[1], ''); });
    });
    wform.addEventListener('submit', function (e) {
      e.preventDefault();
      var first = null;
      REQUIRED.forEach(function (pair) {
        var bad = !byId(pair[0]).value.trim();
        setError(pair[0], bad ? pair[1] : '');
        if (bad && !first) first = byId(pair[0]);
      });
      GROUPS.forEach(function (g) {
        var bad = !checked(g[0]).length;
        setError(g[1], bad ? g[2] : '');
        if (bad && !first) first = wform.querySelector('[name="' + g[0] + '"]');
      });
      var linkedin = byId('w-linkedin').value.trim();
      if (linkedin && !/^(https?:\/\/)?([a-z]+\.)?linkedin\.com\/.+/i.test(linkedin)) {
        setError('w-linkedin', 'Enter a LinkedIn link, for example https://www.linkedin.com/in/your-name.');
        if (!first) first = byId('w-linkedin');
      }
      if (first) { first.focus(); return; }
      var save = SERVER ? function (data) { return post('profile', data); } : function (data) {
        writeProfile(data);
        if (!ACCESS) return Promise.resolve();
        /* Behind the live login the answers also go to EPL. If that fails now, the next page tries again. */
        try { localStorage.setItem('epl-profile-unsent', '1'); } catch (e) { /* not stored */ }
        return fetch('/api/profile', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
          .then(function (r) { if (r.ok) localStorage.removeItem('epl-profile-unsent'); }).catch(function () { /* retried later */ });
      };
      save({
        email: signedIn || '',
        name: byId('w-name').value.trim(), firm: byId('w-firm').value.trim(),
        role: byId('w-role').value.trim(), city: byId('w-city').value.trim(),
        phone: byId('w-phone').value.trim(), linkedin: byId('w-linkedin').value.trim(), type: checked('type')[0],
        stages: checked('stages'), sectors: checked('sectors'),
        smallest: amount(byId('w-smallest').value), largest: amount(byId('w-largest').value)
      }).then(function () { location.href = 'overview.html'; }, function (err) { setError('w-name', err.message); });
    });
    return;
  }

  /* ---------- portal pages: access level ---------- */
  var own = ACCESS ? ACCESS.level : SERVER ? (SESSION && SESSION.level) || 'investor' : (signedIn && LEVELS[signedIn]) || 'investor';
  var level = own;
  if (own === 'internal') { try { level = sessionStorage.getItem(VIEW) || 'internal'; } catch (e) { /* keep internal */ } }
  var allows = function (el) { return (' ' + el.getAttribute('data-levels') + ' ').indexOf(' ' + level + ' ') !== -1; };
  if (!sharedView) {
    if (document.body.hasAttribute('data-levels') && !allows(document.body)) { location.replace('overview.html'); return; }
    document.documentElement.setAttribute('data-level', level);
    Array.prototype.forEach.call(document.querySelectorAll('body [data-levels]'), function (el) { if (!allows(el)) el.parentNode.removeChild(el); });

    var menu = document.querySelector('.nav__menu');
    var here = location.pathname.split('/').pop();
    if (menu) {
      /* Business developers do not see the investor directory. */
      if (level === 'bizdev') Array.prototype.forEach.call(menu.querySelectorAll('[href="members.html"]'), function (a) { menu.removeChild(a); });
      [['referrals.html', 'My investors', 'bizdev internal'], ['team.html', 'Team', 'internal']].forEach(function (item) {
        if ((' ' + item[2] + ' ').indexOf(' ' + level + ' ') === -1) return;
        var a = document.createElement('a'); a.className = 'nav__item'; a.href = item[0];
        var dot = document.createElement('img'); dot.src = 'assets/dot-coral.svg'; dot.alt = ''; dot.width = 6; dot.height = 6;
        a.appendChild(dot); a.appendChild(document.createTextNode(item[1]));
        if (here === item[0]) a.setAttribute('aria-current', 'page');
        menu.appendChild(a);
      });
    }

    /* The EPL team can look at the portal as each level. */
    if (own === 'internal') {
      var bar = document.createElement('div'); bar.className = 'viewas';
      var inner = document.createElement('div'); inner.className = 'wrap viewas__inner';
      var label = document.createElement('span'); label.className = 'mono mono--white'; label.textContent = 'View as';
      inner.appendChild(label);
      [['internal', 'EPL team'], ['bizdev', 'Business developer'], ['investor', 'Investor']].forEach(function (opt) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'viewas__btn'; b.textContent = opt[1];
        b.setAttribute('aria-pressed', String(opt[0] === level));
        b.addEventListener('click', function () { try { sessionStorage.setItem(VIEW, opt[0]); } catch (e) { return; } location.reload(); });
        inner.appendChild(b);
      });
      bar.appendChild(inner);
      document.body.insertBefore(bar, document.body.firstChild);
    }
  }
  /* Personal links carry the name of the person who shares them. */
  var ref = profile && profile.name ? profile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : 'partner';
  Array.prototype.forEach.call(document.querySelectorAll('[data-share-ref]'), function (el) { el.setAttribute('data-share-ref', ref); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-ref-link]'), function (el) {
    el.value = new URL(el.getAttribute('data-ref-link'), location.href).href + '?share=1&ref=' + ref;
    el.addEventListener('focus', function () { el.select(); });
  });

  /* ---------- portal pages: show the member's own details ---------- */
  if (profile && profile.name) {
    var parts = profile.name.split(/\s+/);
    var initials = (parts[0].charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : '')).toUpperCase();
    var account = document.querySelector('.nav__account');
    if (account) {
      account.firstChild.nodeValue = profile.name + ' ';
      account.setAttribute('aria-label', 'Your profile: ' + profile.name);
      var avatar = account.querySelector('.avatar');
      if (avatar) avatar.textContent = initials;
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-first-name]'), function (el) { el.textContent = parts[0]; });

    /* Your profile: start from the welcome answers (as defaults, so Cancel returns to them). */
    var pform = byId('profile-form');
    if (pform) {
      var fill = function (id, value) { var el = byId(id); if (el && value) { el.value = value; el.defaultValue = value; } };
      fill('full-name', profile.name); fill('firm', profile.firm); fill('role', profile.role); fill('city', profile.city);
      fill('smallest-check', amount(profile.smallest)); fill('largest-check', amount(profile.largest));
      var card = { 'profile-card-name': profile.name, 'profile-card-role': profile.role, 'profile-card-type': profile.type, 'profile-initials': initials };
      Object.keys(card).forEach(function (id) { var el = byId(id); if (el && card[id]) el.textContent = card[id]; });
      [['stages', profile.stages], ['sectors', profile.sectors]].forEach(function (pair) {
        Array.prototype.forEach.call(pform.querySelectorAll('[name="' + pair[0] + '"]'), function (box) {
          box.checked = box.defaultChecked = (pair[1] || []).indexOf(box.value) !== -1;
        });
      });
    }
  }
}

  /* Behind Cloudflare Access the login already happened. Ask Cloudflare who is signed in, and find
     the level by checking which level-only pages this person may open. Asked once per browser tab. */
  var CACHE = 'epl-access';
  var cached;
  try { cached = sessionStorage.getItem(CACHE); } catch (e) { start(null); return; }
  if (cached) { start(cached === 'none' ? null : JSON.parse(cached)); return; }
  var may = function (page) {
    return fetch(page, { method: 'HEAD', credentials: 'same-origin' }).then(function (r) { return r.ok; }, function () { return false; });
  };
  fetch('/cdn-cgi/access/get-identity', { credentials: 'same-origin' })
    .then(function (r) { if (!r.ok) throw new Error('no access'); return r.json(); })
    .then(function (id) {
      if (!id || !id.email) throw new Error('no identity');
      return Promise.all([may('team.html'), may('referrals.html')]).then(function (ok) {
        return { email: String(id.email).toLowerCase(), level: ok[0] ? 'internal' : ok[1] ? 'bizdev' : 'investor' };
      });
    })
    .then(function (identity) { try { sessionStorage.setItem(CACHE, JSON.stringify(identity)); } catch (e) { /* not cached */ } start(identity); },
      function () { try { sessionStorage.setItem(CACHE, 'none'); } catch (e) { /* not cached */ } start(null); });
})();
