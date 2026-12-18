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
