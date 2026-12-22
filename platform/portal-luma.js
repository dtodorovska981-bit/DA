/* Events from Luma, shown with Luma's own embed (free plan, no API key).
   Guests RSVP inside the embed; approvals and the guest list are managed in Luma. */
(function () {
  'use strict';
  var section = document.querySelector('[data-luma-events]');
  var config = window.EPL_CONFIG || {};
  var match = /cal-[A-Za-z0-9]+/.exec(String(config.lumaCalendar || ''));
  if (!section || !match) return; /* no calendar set: the sample events stay */

  Array.prototype.forEach.call(document.querySelectorAll('[data-luma-sample]'), function (el) { el.hidden = true; });
  var title = section.querySelector('[data-luma-title]');
  if (title) title.textContent = 'Upcoming events';

  var note = document.createElement('p');
  note.className = 'lead';
  note.textContent = 'Choose an event to RSVP. The EPL team confirms each seat, and confirmed guests can see who else is coming.';

  var frame = document.createElement('iframe');
  frame.className = 'luma-embed';
  frame.title = 'EPL Group events on Luma';
  frame.src = 'https://lu.ma/embed/calendar/' + match[0] + '/events';
  frame.setAttribute('loading', 'lazy');
  frame.setAttribute('allowfullscreen', '');

  var list = section.querySelector('[data-luma-list]');
  if (list) { list.parentNode.insertBefore(note, list); list.parentNode.replaceChild(frame, list); }
  else { section.appendChild(note); section.appendChild(frame); }
})();
