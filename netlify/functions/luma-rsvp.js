/* POST /.netlify/functions/luma-rsvp   { event_id, email, name, reply: "accept" | "decline" }
   Records the member's reply on the Luma guest list.
   - Already invited by EPL in Luma: accepting confirms the seat.
   - Not yet on the guest list: accepting adds them as LUMA_ACCEPT_STATUS
     (default "pending_approval", so the EPL team confirms the seat in Luma). */
'use strict';
const { json, luma, guestStatus, invited, configured, LumaError } = require('../lib/luma');

const NEW_GUEST = ['approved', 'pending_approval', 'waitlist'].includes(process.env.LUMA_ACCEPT_STATUS)
  ? process.env.LUMA_ACCEPT_STATUS : 'pending_approval';

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });
  if (!configured()) return json(503, { error: 'Luma is not configured' });

  /* Only accept posts from the portal's own pages. */
  const headers = event.headers || {};
  const origin = headers.origin || '';
  if (origin && origin.replace(/^https?:\/\//, '') !== headers.host) return json(403, { error: 'Forbidden' });

  let input;
  try { input = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Invalid request' }); }
  const email = String(input.email || '').trim().toLowerCase();
  const name = String(input.name || '').trim().slice(0, 120);
  const eventId = String(input.event_id || '');
  const reply = input.reply;
  if (!/^evt-[\w-]+$/.test(eventId) || !['accept', 'decline'].includes(reply)) return json(400, { error: 'Invalid request' });
  if (!invited(email)) return json(403, { error: 'Not on the invitation list' });

  try {
    const current = await guestStatus(eventId, email);
    let status = current;

    if (reply === 'decline') {
      if (current && current !== 'declined') {
        await luma('POST', '/v1/events/guests/update-status', { body: { event_id: eventId, guest_id: email, status: 'declined' } });
      }
      status = 'declined';
    } else if (current === 'invited') {
      await luma('POST', '/v1/events/guests/update-status', { body: { event_id: eventId, guest_id: email, status: 'approved' } });
      status = 'approved';
    } else if (current === 'declined') {
      await luma('POST', '/v1/events/guests/update-status', { body: { event_id: eventId, guest_id: email, status: NEW_GUEST } });
      status = NEW_GUEST;
    } else if (!current) {
      const result = await luma('POST', '/v1/events/guests/add', {
        body: { event_id: eventId, guests: [name ? { email, name } : { email }], approval_status: NEW_GUEST }
      });
      if (result && Array.isArray(result.skipped) && result.skipped.some((g) => String(g.email).toLowerCase() === email)) {
        return json(409, { error: 'Luma could not add this guest' });
      }
      status = NEW_GUEST;
    }
    /* approved, pending_approval and waitlist are left as they are. */
    return json(200, { status });
  } catch (e) {
    return json(e instanceof LumaError && e.status === 429 ? 429 : 502, { error: 'Could not record the reply in Luma' });
  }
};
