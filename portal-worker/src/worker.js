/* EPL portal Worker: sign-in by emailed link, sessions, access levels, and shared links.
   Storage (KV binding PORTAL):
     person:<email>   { name, level: internal|bizdev|investor, active, invitedBy, profile }
     token:<id>       email, 15 minutes       (the link in the sign-in email)
     session:<id>     email, 30 days          (the cookie)
     request:<email>  someone who asked for access from a shared link */

const BASE = '/platform';
const COOKIE = 'epl_session';
const SESSION_DAYS = 30;
const TOKEN_MINUTES = 15;

/* Pages limited to some levels; every other page is open to all three. */
const PAGE_LEVELS = {
  'members.html': ['investor', 'internal'],
  'member.html': ['investor', 'internal'],
  'referrals.html': ['bizdev', 'internal'],
  'team.html': ['internal']
};
/* Pages that open from a shared link without sign-in, and the parts that are removed first. */
const SHARED = {
  'brief.html': '.brief-hero__figures, .brief-hero__text .actions, .brief__section:not(.brief__section--prose), .split__side .panel:not(.share)',
  'invitation.html': '.ev-section:not(.ev-section--tight), .ev-panel:not(.share)'
};

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
const redirect = (url, headers = {}) => new Response(null, { status: 302, headers: { location: url, 'cache-control': 'no-store', ...headers } });
const randomId = () => { const b = new Uint8Array(32); crypto.getRandomValues(b); return Array.from(b, x => x.toString(16).padStart(2, '0')).join(''); };
const cleanEmail = v => String(v || '').trim().toLowerCase();
const validEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254;
const text = (v, max = 200) => String(v == null ? '' : v).trim().slice(0, max);
const list = v => (Array.isArray(v) ? v : []).slice(0, 20).map(x => text(x, 60));

async function getPerson(env, email) {
  const p = await env.PORTAL.get('person:' + email, 'json');
  return p && p.active !== false ? p : null;
}

async function currentUser(request, env) {
  const m = (request.headers.get('cookie') || '').match(new RegExp('(?:^|; )' + COOKIE + '=([a-f0-9]{64})'));
  if (!m) return null;
  const email = await env.PORTAL.get('session:' + m[1]);
  if (!email) return null;
  const person = await getPerson(env, email); /* removing someone from the list ends their access at once */
  return person ? { email, sid: m[1], name: person.name || '', level: person.level || 'investor', profile: person.profile || null } : null;
}

function sameOrigin(request) {
  const origin = request.headers.get('origin');
  return !origin || origin === new URL(request.url).origin;
}

async function sendLink(env, email, link) {
  if (!env.RESEND_API_KEY) return false;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: env.MAIL_FROM, to: [email], subject: 'Your EPL Group portal sign-in link',
      text: 'Open this link to sign in to the EPL Group investor portal:\n\n' + link +
        '\n\nThe link works once and expires in ' + TOKEN_MINUTES + ' minutes. If you did not ask for it, ignore this email.'
    })
  });
  if (!res.ok) console.log('mail failed', res.status);
  return res.ok;
}

async function api(request, env, url, user) {
  const route = url.pathname.slice((BASE + '/api/').length);
  const post = request.method === 'POST';
  if (post && !sameOrigin(request)) return json({ error: 'Not allowed.' }, 403);
  const body = post ? await request.json().catch(() => ({})) : {};

  if (route === 'signin' && post) {
    const email = cleanEmail(body.email);
    if (!validEmail(email)) return json({ error: 'Enter a valid email address.' }, 400);
    const out = { ok: true };
    if (await getPerson(env, email)) {
      const token = randomId();
      await env.PORTAL.put('token:' + token, email, { expirationTtl: TOKEN_MINUTES * 60 });
      const link = url.origin + BASE + '/api/verify?token=' + token;
      const sent = await sendLink(env, email, link);
      /* Local testing only: with DEV_SHOW_LINK=1 and no mail key, the link comes back in the reply. */
      if (!sent && env.DEV_SHOW_LINK === '1') out.dev_link = link;
    }
    return json(out); /* same answer whether or not the address is invited */
  }

  if (route === 'verify' && request.method === 'GET') {
    const token = url.searchParams.get('token') || '';
    const email = /^[a-f0-9]{64}$/.test(token) ? await env.PORTAL.get('token:' + token) : null;
    if (!email) return redirect(BASE + '/index.html?expired=1');
    await env.PORTAL.delete('token:' + token);
    const person = await getPerson(env, email);
    if (!person) return redirect(BASE + '/index.html?expired=1');
    const sid = randomId();
    await env.PORTAL.put('session:' + sid, email, { expirationTtl: SESSION_DAYS * 86400 });
    const secure = url.protocol === 'https:' ? '; Secure' : '';
    return redirect(BASE + (person.profile ? '/overview.html' : '/welcome.html'), {
      'set-cookie': COOKIE + '=' + sid + '; Path=' + BASE + '; HttpOnly; SameSite=Lax; Max-Age=' + SESSION_DAYS * 86400 + secure
    });
  }

  if (route === 'request-access' && post) {
    const email = cleanEmail(body.email);
    if (!validEmail(email)) return json({ error: 'Enter a valid email address.' }, 400);
    await env.PORTAL.put('request:' + email, JSON.stringify({
      name: text(body.name), page: text(body.page, 60), ref: text(body.ref, 80), at: new Date().toISOString()
    }));
    return json({ ok: true });
  }

  if (!user) return json({ error: 'Sign in first.' }, 401);

  if (route === 'profile' && post) {
    const person = await env.PORTAL.get('person:' + user.email, 'json');
    person.profile = {
      email: user.email, name: text(body.name), firm: text(body.firm), role: text(body.role), city: text(body.city),
      phone: text(body.phone, 40), type: text(body.type, 60), stages: list(body.stages), sectors: list(body.sectors),
      smallest: text(body.smallest, 40), largest: text(body.largest, 40)
    };
    if (person.profile.name) person.name = person.profile.name;
    await env.PORTAL.put('person:' + user.email, JSON.stringify(person));
    return json({ ok: true });
  }

  if (route === 'signout' && post) {
    await env.PORTAL.delete('session:' + user.sid);
    return json({ ok: true }, 200, { 'set-cookie': COOKIE + '=; Path=' + BASE + '; HttpOnly; SameSite=Lax; Max-Age=0' });
  }
  return json({ error: 'Not found.' }, 404);
}

/* Tell the page it runs on the server, and who is signed in. */
function withSession(response, user) {
  const data = { email: user ? user.email : null, level: user ? user.level : null, profile: user ? user.profile : null };
  const script = '<script>window.EPL_SERVER=true;window.EPL_SESSION=' +
    (user ? JSON.stringify(data).replace(/</g, '\\u003c') : 'null') + ';</script>';
  const out = new HTMLRewriter().on('head', { element(el) { el.append(script, { html: true }); } }).transform(response);
  const headers = new Headers(out.headers);
  headers.set('cache-control', 'private, no-store');
  headers.set('x-robots-tag', 'noindex, nofollow');
  return new Response(out.body, { status: out.status, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === BASE) return redirect(BASE + '/');
    if (!url.pathname.startsWith(BASE + '/')) return new Response('Not found', { status: 404 });

    const user = await currentUser(request, env);
    if (url.pathname.startsWith(BASE + '/api/')) return api(request, env, url, user);
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });

    let page = url.pathname.slice(BASE.length + 1) || 'index.html';
    const asset = () => env.ASSETS.fetch(new Request(url.origin + BASE + '/' + page, { method: request.method, headers: request.headers }));

    /* Styles, scripts and images carry nothing private. Every page does, so pages need a session. */
    if (!page.endsWith('.html')) return asset();

    if (page === 'index.html') return user ? redirect(BASE + '/overview.html') : withSession(await asset(), null);

    if (!user) {
      if (SHARED[page] && url.searchParams.get('share') === '1') {
        const res = await asset();
        if (res.status !== 200) return res;
        /* The private parts are taken out here, so a shared page never contains them. */
        const stripped = new HTMLRewriter().on(SHARED[page], {
          element(el) { el.setInnerContent('<p class="text share-locked">Hidden until EPL invites you.</p>', { html: true }); el.setAttribute('data-locked', ''); }
        }).transform(res);
        return withSession(stripped, null);
      }
      return redirect(BASE + '/index.html');
    }
    if (PAGE_LEVELS[page] && !PAGE_LEVELS[page].includes(user.level)) return redirect(BASE + '/overview.html');
    if (!user.profile && page !== 'welcome.html') return redirect(BASE + '/welcome.html');
    const res = await asset();
    return res.status === 200 ? withSession(res, user) : res;
  }
};
