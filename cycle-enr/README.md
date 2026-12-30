# Cycle EnR · Institut Walden (landing page)

Static site, no build step. Source design: Figma frame "Landing page v4 · Français · Desktop 1440".

- `public/` is what gets published (index.html, styles.css, main.js, assets/)
- `functions/api/invitation.js` receives the invitation form (Cloudflare Pages Function)

## Deploy on Cloudflare Pages

Dashboard: Workers & Pages → Create → Pages → connect this repository, then
- Root directory: `cycle-enr`
- Build command: none
- Build output directory: `public`

Or from a terminal inside `cycle-enr/`: `npx wrangler pages deploy`

## Forms

Both forms ("Recevoir l'invitation" and "Devenir partenaire") are emailed to
contact@institutwalden.org through FormSubmit (formsubmit.co). No server is needed.
The first submission triggers a one-time activation email to that address: the
link in it must be clicked before requests are delivered.

`functions/api/invitation.js` is an unused alternative receiver (Cloudflare KV or webhook).

## Analytics

Google Tag Manager container GTM-W9FRNXC4 is installed in `public/index.html`.
A `form_submit` event (with `form_type`) is pushed to the dataLayer on each successful form.
