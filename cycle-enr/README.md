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

## Invitation form

The form posts to `/api/invitation`. Until a destination is configured it answers 503.
Set one of these in the Pages project settings:
- KV namespace binding `INVITATIONS` (requests are stored there), or
- environment variable `FORM_WEBHOOK_URL` (requests are forwarded as JSON, e.g. to Make, Zapier or n8n)
