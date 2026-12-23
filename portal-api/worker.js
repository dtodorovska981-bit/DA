/* EPL portal data: reads opportunities, events, updates and members from Notion and returns
   only what the signed-in person's level may see. Runs behind Cloudflare Access on app.eplgroup.co/api/*.

   Secret (Settings, Variables and Secrets, type Secret):
     NOTION_TOKEN              the Notion integration secret. Reading needs "Read content". Saving the
                               welcome form to People also needs "Update content" and "Insert content".
   Variables (type Text):
     NOTION_DB_PEOPLE          database IDs, the 32 characters in each database's link
     NOTION_DB_OPPORTUNITIES
     NOTION_DB_EVENTS
     NOTION_DB_UPDATES
     ACCESS_TEAM_DOMAIN        for example eplgroup.cloudflareaccess.com
     ACCESS_AUD                the "Application Audience (AUD) tag" of the EPL portal Access application */

const CACHE_SECONDS = 60;                 /* how long a Notion answer is reused; edits show within a minute */
const LEVELS = { 'epl team': 'internal', 'business developer': 'bizdev', 'investor': 'investor' };
const AUDIENCE = { internal: 'epl team', bizdev: 'business developers', investor: 'investors' };

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' }
});

/* ---------- who is asking: verify the Cloudflare Access token ---------- */
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const decode = s => JSON.parse(new TextDecoder().decode(bytes(s)));
let keys = null, keysAt = 0;

async function accessEmail(request, env) {
  const token = request.headers.get('cf-access-jwt-assertion');
  if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  let header, payload;
  try { header = decode(parts[0]); payload = decode(parts[1]); } catch (e) { return null; }
  if (header.alg !== 'RS256') return null;
  if (!keys || Date.now() - keysAt > 3600e3) {
    const res = await fetch(env.ACCESS_CERTS_URL || 'https://' + env.ACCESS_TEAM_DOMAIN + '/cdn-cgi/access/certs');
    if (!res.ok) return null;
    keys = (await res.json()).keys || []; keysAt = Date.now();
  }
  const jwk = keys.find(k => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const good = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  if (!good) return null;
  if (![].concat(payload.aud || []).includes(env.ACCESS_AUD)) return null;
  if (!payload.exp || payload.exp * 1000 < Date.now()) return null;
  if (payload.iss !== 'https://' + env.ACCESS_TEAM_DOMAIN) return null;
  return payload.email ? String(payload.email).toLowerCase() : null;
}

/* ---------- Notion ---------- */
const store = new Map();

async function rows(env, databaseId) {
  if (!databaseId) return [];
  const hit = store.get(databaseId);
  if (hit && Date.now() - hit.at < CACHE_SECONDS * 1000) return hit.rows;
  const out = [];
  let cursor;
  for (let page = 0; page < 5; page++) {
    const res = await fetch((env.NOTION_API_BASE || 'https://api.notion.com') + '/v1/databases/' + databaseId + '/query', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + env.NOTION_TOKEN, 'notion-version': '2022-06-28', 'content-type': 'application/json' },
      body: JSON.stringify(cursor ? { page_size: 100, start_cursor: cursor } : { page_size: 100 })
    });
    if (!res.ok) throw new Error('Notion answered ' + res.status + ' for database ' + databaseId.slice(0, 6));
    const data = await res.json();
    for (const r of data.results || []) out.push(row(r));
    if (!data.has_more) break;
    cursor = data.next_cursor;
  }
  store.set(databaseId, { at: Date.now(), rows: out });
  return out;
}

/* One Notion page as a plain object: column name in lower case, simple value. */
function row(page) {
  const out = { id: String(page.id || '').replace(/-/g, '') };
  for (const [name, p] of Object.entries(page.properties || {})) out[name.trim().toLowerCase()] = value(p);
  /* The one-pager is a tracked Papermark link. Either column name works. */
  if (!out['deck link'] && out['one-pager link']) out['deck link'] = out['one-pager link'];
  return out;
}
const plain = list => (list || []).map(t => t.plain_text || '').join('').trim();
function value(p) {
  switch (p.type) {
    case 'title': return plain(p.title);
    case 'rich_text': return plain(p.rich_text);
    case 'select': return p.select ? p.select.name : '';
    case 'status': return p.status ? p.status.name : '';
    case 'multi_select': return (p.multi_select || []).map(o => o.name);
    case 'number': return p.number == null ? '' : String(p.number);
    case 'checkbox': return !!p.checkbox;
    case 'url': return /^https:\/\//i.test(p.url || '') ? p.url : '';
    case 'email': return (p.email || '').trim().toLowerCase();
    case 'date': return p.date ? p.date.start : '';
    default: return '';
  }
}

/* ---------- the welcome form: saved on the person's row in People ---------- */
const FORM = { name: ['name'], firm: ['firm'], role: ['role'], city: ['city'], phone: ['phone', 'mobile'], linkedin: ['linkedin'],
  type: ['type'], stages: ['stages'], sectors: ['focus', 'sectors'], smallest: ['smallest check'], largest: ['largest check'] };
const clean = v => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 300);

async function notion(env, method, path, body) {
  const res = await fetch((env.NOTION_API_BASE || 'https://api.notion.com') + '/v1/' + path, {
    method, headers: { authorization: 'Bearer ' + env.NOTION_TOKEN, 'notion-version': '2022-06-28', 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!res.ok) throw new Error('Notion answered ' + res.status + ' for ' + method + ' ' + path.split('/')[0]);
  return res.json();
}

/* Only columns that exist in People are written, each in that column's own type. */
function formProperties(schema, form, email, isNew) {
  const columns = {};
  for (const [name, p] of Object.entries(schema.properties || {})) columns[name.trim().toLowerCase()] = { name, type: p.type };
  const out = {};
  const put = (col, v) => {
    if (!col) return;
    const list = [].concat(v || []).map(clean).filter(Boolean).slice(0, 20);
    const text = list.join(', ');
    switch (col.type) {
      case 'title': if (text) out[col.name] = { title: [{ text: { content: text } }] }; break;
      case 'rich_text': out[col.name] = { rich_text: text ? [{ text: { content: text } }] : [] }; break;
      case 'select': if (text) out[col.name] = { select: { name: list[0].replace(/,/g, ' ') } }; break;
      case 'multi_select': out[col.name] = { multi_select: list.map(n => ({ name: n.replace(/,/g, ' ') })) }; break;
      case 'phone_number': out[col.name] = { phone_number: text || null }; break;
      case 'url': out[col.name] = { url: /^https:\/\//i.test(text) ? text : text ? 'https://' + text.replace(/^http:\/\//i, '') : null }; break;
      case 'number': { const n = Number(text.replace(/[^0-9.]/g, '')); out[col.name] = { number: text && isFinite(n) ? n : null }; break; }
      case 'email': out[col.name] = { email: text || null }; break;
      case 'checkbox': out[col.name] = { checkbox: v === true }; break;
      case 'date': if (text) out[col.name] = { date: { start: text } }; break;
    }
  };
  for (const [field, names] of Object.entries(FORM)) put(columns[names.find(n => columns[n])], form[field]);
  put(columns['onboarded'], true);
  put(columns['form sent'], new Date().toISOString().slice(0, 10));
  if (isNew) { put(columns['email'], email); put(columns['status'], 'Draft'); }
  return out;
}

async function saveProfile(request, env, email) {
  /* Only the portal's own pages may post here. */
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return json({ error: 'Not allowed.' }, 403);
  let form;
  try { form = JSON.parse((await request.text()).slice(0, 8000)); } catch (e) { return json({ error: 'The form could not be read.' }, 400); }
  if (!form || typeof form !== 'object' || !clean(form.name)) return json({ error: 'Enter your full name.' }, 400);
  try {
    const schema = await notion(env, 'GET', 'databases/' + env.NOTION_DB_PEOPLE);
    const found = await notion(env, 'POST', 'databases/' + env.NOTION_DB_PEOPLE + '/query',
      { page_size: 1, filter: { property: 'Email', email: { equals: email } } });
    const page = (found.results || [])[0];
    if (page) await notion(env, 'PATCH', 'pages/' + page.id, { properties: formProperties(schema, form, email, false) });
    else await notion(env, 'POST', 'pages', { parent: { database_id: env.NOTION_DB_PEOPLE }, properties: formProperties(schema, form, email, true) });
    store.delete(env.NOTION_DB_PEOPLE);
    return json({ ok: true });
  } catch (e) {
    console.log(e.message);
    return json({ error: 'Your details could not be saved. Try again shortly.' }, 502);
  }
}

const published = r => String(r.status || '').toLowerCase() === 'published';
/* The EPL team sees every published entry. Others see an entry only when its Audience names their level.
   An entry with no Audience is for the EPL team only. */
const allowed = level => r => level === 'internal' ||
  [].concat(r.audience || []).some(a => String(a).toLowerCase() === AUDIENCE[level]);
const pick = (r, fields) => { const o = { id: r.id }; for (const f of fields) o[f.replace(/ /g, '_')] = r[f] === undefined ? '' : r[f]; return o; };
const byOrder = (a, b) => (Number(a.order) || 999) - (Number(b.order) || 999);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const saving = request.method === 'POST' && /\/api\/profile\/?$/.test(url.pathname);
    if (!saving && (request.method !== 'GET' || !/\/api\/data\/?$/.test(url.pathname))) return json({ error: 'Not found.' }, 404);
    if (!env.NOTION_TOKEN) return json({ error: 'Not set up yet.' }, 503);

    const email = await accessEmail(request, env);
    if (!email) return json({ error: 'Sign in first.' }, 401);
    if (saving) return saveProfile(request, env, email);

    let people, opportunities, events, updates;
    try {
      [people, opportunities, events, updates] = await Promise.all([
        rows(env, env.NOTION_DB_PEOPLE), rows(env, env.NOTION_DB_OPPORTUNITIES),
        rows(env, env.NOTION_DB_EVENTS), rows(env, env.NOTION_DB_UPDATES)
      ]);
    } catch (e) {
      console.log(e.message);
      return json({ error: 'The content could not be loaded. Try again shortly.' }, 502);
    }

    /* The level comes from the People database, never from the browser. */
    const me = people.find(p => p.email === email && published(p));
    const level = me ? LEVELS[String(me.level || '').toLowerCase()] : null;
    if (!level) return json({ error: 'Your access is not set up yet. Speak with your EPL partner.' }, 403);
    const mine = list => list.filter(published).filter(allowed(level));

    return json({
      me: { name: me.name, level, onboarded: me.onboarded === true },
      opportunities: mine(opportunities).sort(byOrder).map(r => pick(r, ['name', 'type', 'availability', 'summary', 'stage', 'sector', 'minimum', 'featured', 'overview', 'deck link'])),
      events: mine(events).sort((a, b) => String(a.date).localeCompare(String(b.date))).map(r => pick(r, ['name', 'date', 'city', 'format', 'theme', 'summary', 'rsvp link'])),
      updates: mine(updates).sort((a, b) => String(b.date).localeCompare(String(a.date))).map(r => pick(r, ['name', 'date', 'category', 'summary', 'link'])),
      /* The directory is for investors and the EPL team. Email addresses are never sent. */
      members: level === 'bizdev' ? [] : people
        .filter(p => published(p) && p['show in directory'] === true && String(p.level || '').toLowerCase() === 'investor')
        .map(r => pick(r, ['name', 'firm', 'role', 'city', 'type', 'focus'])),
      /* The Team page, for the EPL team only. */
      team: level !== 'internal' ? [] : people.filter(p => p.name || p.email)
        .map(r => pick(r, ['name', 'email', 'level', 'status', 'firm', 'onboarded']))
    });
  }
};
