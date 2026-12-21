/* Share with a friend. ?share=1 shows the page with private details blurred (static preview). */
(function () {
  'use strict';
  var body = document.body;
  var shared = /[?&]share=1(&|$)/.test(location.search);
  var base = location.href.split('#')[0].split('?')[0] + '?share=1';
  var links = document.querySelectorAll('[data-share-link]');
  Array.prototype.forEach.call(links, function (el) { var ref = el.getAttribute('data-share-ref'); el.value = base + (ref ? '&ref=' + ref : ''); el.addEventListener('focus', function () { el.select(); }); });
  var link = links[0];
  var copy = document.querySelector('[data-share-copy]');
  var status = document.querySelector('[data-share-status]');
  if (copy && link) copy.addEventListener('click', function () {
    var done = function () { if (status) status.hidden = false; };
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(link.value).then(done, function () { link.select(); }); }
    else { link.select(); try { document.execCommand('copy'); done(); } catch (e) { /* select only */ } }
  });
  if (!shared) return;
  body.classList.add('is-shared');
  var sel = body.getAttribute('data-share-private');
  if (sel) Array.prototype.forEach.call(document.querySelectorAll(sel), function (el) {
    if (el.closest('.share-banner')) return;
    el.classList.add('share-blur'); el.setAttribute('aria-hidden', 'true'); el.setAttribute('inert', '');
  });
  var keep = body.getAttribute('data-share-keep');
  if (keep) { var k = document.querySelector(keep); var sec = k && k.closest('.share-blur'); if (sec) { sec.classList.remove('share-blur'); sec.removeAttribute('aria-hidden'); sec.removeAttribute('inert'); } }
  var kind = body.getAttribute('data-share-kind') || 'page';
  var banner = document.createElement('div'); banner.className = 'share-banner';
  banner.innerHTML = '<div class="wrap share-banner__inner"><p class="lead">' + (/[?&]ref=/.test(location.search) ? 'An EPL partner' : 'A member') + ' shared this ' + kind + ' with you. The details are hidden until EPL invites you.</p><a class="btn btn--coral" href="index.html">Request access</a></div>';
  var nav = document.querySelector('.nav'); if (nav && nav.parentNode) nav.parentNode.insertBefore(banner, nav.nextSibling);
})();
