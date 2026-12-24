# DNA Pro Plans website (launch version)

Static site, no build step. Every file sits in the main folder.

## Files
index.html, styles.css, main.js, thanks.html, privacy.html, 404.html,
favicon.svg, apple-touch-icon.png, robots.txt, sitemap.xml, netlify.toml

## Images (export from the Figma frame "WEBSITE IMAGES")
hero-landscape.jpg, cta-seedling.jpg, founder.jpg,
package-data-room.jpg, package-lender.jpg, package-commercial.jpg,
partners-towers.jpg

---

# EPL Group investor portal (`platform/`)

Static build of the Figma page "07 LP portal (app.eplgroup.co)". No build step.
Open `platform/index.html` (sign in), or serve the repo and visit `/platform/`:

    python3 -m http.server 8000   # then http://localhost:8000/platform/

Serve it over HTTP rather than opening the file directly: the sign-in photo
uses a CSS mask that browsers block on `file://`.

## Screens
index.html (sign in), welcome.html (first sign in: what the portal is, then
your information), overview.html, opportunities.html, brief.html,
events.html, invitation.html, seat-confirmed.html, recap.html, updates.html,
members.html, member.html, profile.html, requests.html

## Files
portal.css / portal.js: tokens, shared components, sign in.
portal-opportunities.*, portal-events.*, portal-community.*: per-area styles
and behaviour. assets/: images and icons exported from Figma.

All data is sample data from the design. Forms, replies, comments and requests
work in the page only; nothing is sent or stored on a server.

## Events from Luma (optional)

**Current setup:** the Events page shows Luma's own embed, which works on Luma's free plan with no API key. Put the calendar ID in `platform/portal-config.js` (`lumaCalendar`); while it is empty the sample events stay. The API-based functions described below (`netlify/`) are no longer called by the page.
`platform/events.html` can show EPL's real events and record replies in Luma.
It needs a host that runs the two server functions in `netlify/functions/`
(the Luma API key must never be in the pages themselves).

1. Luma Plus is required for API access. In Luma, open the calendar's
   settings > API keys and create a key.
2. In the Netlify site's environment variables set:
   - `LUMA_API_KEY`: the key from step 1.
   - `PORTAL_INVITED_EMAILS`: comma-separated emails allowed to use the portal
     (keep it in step with `INVITED` in `platform/portal.js`).
   - `LUMA_ACCEPT_STATUS` (optional): what "Request a seat" does for someone not
     yet on the guest list. `pending_approval` (default, EPL confirms in Luma),
     `approved` or `waitlist`.
3. Deploy. The events page then lists upcoming events from the calendar with
   the member's status; without the functions it keeps the sample events.

How replies map to Luma: a guest EPL invited in Luma who accepts becomes
"Going"; someone not on the list is added with `LUMA_ACCEPT_STATUS`; declining
sets the guest to declined. Luma sends its own confirmation emails. Keep events
private and approval-required in Luma; the portal only shows the city, never
the address.

Not production security yet: the functions trust the email the browser sends
and only check it against `PORTAL_INVITED_EMAILS`. Add real sign-in (for
example emailed magic links) before using this with real investors.

### Access levels

`platform/portal.js` lists who may sign in and at which level (`LEVELS`):

- `internal`: the EPL team. Sees everything, plus `team.html` and a "View as" bar to look at the portal as the other two levels.
- `bizdev`: a capital raiser in the EPL network. Sees opportunities, events and updates, gets a personal link per opportunity, and sees the investors from those links on `referrals.html`. No member directory.
- `investor`: an invited investor. The portal as designed.

Pages and blocks are limited with a `data-levels` attribute. Like the sign-in check, this runs in the browser only and is not security; the tables on the two new pages are sample data.

### Live sign-in (`portal-worker/`)

A Cloudflare Worker that serves `platform/` under `/platform` with real sign-in. Pages are only sent to signed-in people, level-limited pages only to the right level, and shared links have their private parts removed on the server.

- People live in the KV namespace bound as `PORTAL`, one key per person: `person:<email>` with `{"name": "...", "level": "internal|bizdev|investor", "active": true}`. Adding a key invites someone; deleting it or setting `active` to `false` ends their access at once.
- Sign-in emails go through Resend when the secret `RESEND_API_KEY` is set (`MAIL_FROM` in `wrangler.jsonc` is the sender). This call has not been tested against the real service.
- Local test: `cd portal-worker && npm install`, put `DEV_SHOW_LINK=1` in `.dev.vars`, add a person with `npx wrangler kv key put --local --binding PORTAL "person:you@example.com" '{"name":"You","level":"internal","active":true}'`, then `npm run dev`. The sign-in page then shows the link instead of emailing it. Never set `DEV_SHOW_LINK` on the live Worker.
- Deploy: create the namespace (`npx wrangler kv namespace create PORTAL`), put its id in `wrangler.jsonc`, `npm run deploy`, then add the route `eplgroup.co/platform*` to the Worker.

### Live content from Notion (`portal-api/`)

`portal-api/worker.js` is a second Cloudflare Worker, routed at `app.eplgroup.co/api/*` behind the same Cloudflare Access login. It checks the Access token, looks the person up in the Notion People database to get their level, and returns only published entries whose Audience includes that level. `platform/portal-data.js` shows that data on the opportunities, brief, events, updates and members pages; when `/api/data` does not answer, the sample content stays.

The Notion key is the Worker secret `NOTION_TOKEN`; database IDs and the Access team domain and AUD tag are plain variables (listed at the top of `worker.js`). Tested against a mock Notion and mock Access tokens only.

The same Worker saves the welcome form: `POST /api/profile` writes the answers to the person's row in People (or adds a `Draft` row), using only the columns that exist there. Level and Status are never taken from the form. Once `/api/data` answers, sample blocks marked `data-sample` are hidden and the sample-only pages (invitation, seat confirmed, recap, member) go back to their list. The footer disclosure text is set in `platform/portal-config.js`.

### Request access form on the website (`epl-website-request-access/`)

A form block for `investors.html` on eplgroup.co. It posts to `/api/request-access`, the one address of `portal-api/worker.js` that needs no sign-in, which adds a People row with Status `Requested`. Optional Worker settings for the Turnstile check and the automatic reply email are listed at the top of `worker.js`.
