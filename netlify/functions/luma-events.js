/* GET /.netlify/functions/luma-events?email=<member email>
   Upcoming events on EPL's Luma calendar, with the member's status on each. */
'use strict';
const { json, luma, guestStatus, invited, configured, LumaError } = require('../lib/luma');

const MAX_EVENTS = 12;

exports.handler = async (event) => {
  if (event.httpMethod !== 'GET') return json(405, { error: 'Method not allowed' });
  if (!configured()) return json(503, { error: 'Luma is not configured' });
  const email = String((event.queryStringParameters || {}).email || '').trim().toLowerCase();
  if (!invited(email)) return json(403, { error: 'Not on the invitation list' });

  try {
    const data = await luma('GET', '/v1/calendars/events/list', {
      query: { after: new Date().toISOString(), sort_column: 'start_at', sort_direction: 'asc', pagination_limit: MAX_EVENTS }
    });
    const entries = ((data && data.entries) || []).map((entry) => entry.event || entry).slice(0, MAX_EVENTS);
    const events = await Promise.all(entries.map(async (e) => {
      const address = e.geo_address_json || {};
      return {
        id: e.id || e.api_id,
        name: e.name,
        start_at: e.start_at,
        end_at: e.end_at,
        timezone: e.timezone,
        cover_url: e.cover_url || null,
        online: Boolean(e.location_type && !['offline', 'missing', 'unknown'].includes(e.location_type)),
        /* City only: the full address is for confirmed guests, and Luma sends it to them. */
        city: address.city_state || address.city || null,
        visibility: e.visibility,
        require_approval: Boolean(e.require_approval),
        registration_open: e.registration_open !== false,
        spots_remaining: typeof e.spots_remaining === 'number' ? e.spots_remaining : null,
        status: await guestStatus(e.id || e.api_id, email)
      };
    }));
    return json(200, { events });
  } catch (e) {
    return json(e instanceof LumaError && e.status === 429 ? 429 : 502, { error: 'Could not load events from Luma' });
  }
};
