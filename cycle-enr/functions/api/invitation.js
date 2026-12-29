// Cloudflare Pages Function: POST /api/invitation
// Receives the two forms of the page. Each request carries `type`:
//   "invitation"  the "Recevoir l'invitation" form
//   "partenaire"  the "Devenir partenaire" form (adds societe and message)
// Configure at least one of:
//   - INVITATIONS          KV namespace binding (each request is stored as one entry)
//   - FORM_WEBHOOK_URL     environment variable (the request is forwarded as JSON)
//   - PARTNER_WEBHOOK_URL  optional, separate destination for partner requests
// With neither configured the endpoint answers 503 and the page shows an error.

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const clean = (value, max) => String(value ?? '').trim().slice(0, max);

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  // Honeypot: bots fill the hidden field, people never see it.
  if (clean(body.site, 200)) return json({ ok: true });

  const type = body.type === 'partenaire' ? 'partenaire' : 'invitation';
  const entry = {
    type,
    prenom: clean(body.prenom, 80),
    nom: clean(body.nom, 80),
    email: clean(body.email, 160).toLowerCase(),
    linkedin: clean(body.linkedin, 200),
    societe: clean(body.societe, 160),
    message: clean(body.message, 2000),
    date: new Date().toISOString(),
  };
  if (!entry.prenom || !entry.nom || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(entry.email)) {
    return json({ error: 'invalid_fields' }, 422);
  }

  const webhook = (type === 'partenaire' && env.PARTNER_WEBHOOK_URL) || env.FORM_WEBHOOK_URL;
  if (!env.INVITATIONS && !webhook) return json({ error: 'not_configured' }, 503);

  if (env.INVITATIONS) {
    await env.INVITATIONS.put(`${type}:${entry.date}:${entry.email}`, JSON.stringify(entry));
  }
  if (webhook) {
    const res = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    });
    if (!res.ok && !env.INVITATIONS) return json({ error: 'delivery_failed' }, 502);
  }
  return json({ ok: true });
}
