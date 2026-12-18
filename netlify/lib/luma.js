/* Shared helpers for the EPL portal's Luma functions.
   Luma API reference: https://docs.luma.com/reference/getting-started-with-your-api
   The API key stays on the server (Netlify environment variable LUMA_API_KEY). */
'use strict';

const BASE = process.env.LUMA_API_BASE || 'https://public-api.luma.com';

function json(statusCode, body) {
  return { statusCode, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: JSON.stringify(body) };
}

class LumaError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function luma(method, path, { query, body } = {}) {
  const url = new URL(path, BASE);
  Object.entries(query || {}).forEach(([k, v]) => { if (v !== undefined && v !== null) url.searchParams.set(k, v); });
  const res = await fetch(url, {
    method,
    headers: { 'x-luma-api-key': process.env.LUMA_API_KEY, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { /* not JSON */ }
  if (!res.ok) throw new LumaError(res.status, (data && (data.message || data.error)) || 'Luma request failed');
  return data;
}

/* The guest's status on an event, or null when they are not on the guest list. */
async function guestStatus(eventId, email) {
  try {
    const data = await luma('GET', '/v1/events/guests/get', { query: { event_id: eventId, id: email } });
    const guest = (data && data.guest) || data;
    return (guest && guest.approval_status) || null;
  } catch (e) {
    if (e.status === 404 || e.status === 400) return null;
    throw e;
  }
}

/* Who may use these functions: PORTAL_INVITED_EMAILS, comma separated. */
function invited(email) {
  const list = (process.env.PORTAL_INVITED_EMAILS || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
  return list.includes(String(email || '').trim().toLowerCase());
}

function configured() { return Boolean(process.env.LUMA_API_KEY && process.env.PORTAL_INVITED_EMAILS); }

module.exports = { json, luma, guestStatus, invited, configured, LumaError };
