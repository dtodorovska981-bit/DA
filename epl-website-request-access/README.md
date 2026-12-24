# EPL website: "Request access" form

Replaces the embedded third-party form on `investors.html` of eplgroup.co.

- `request-access-section.html`: the form block to place on the page
- `request-access.css`, `request-access.js`: add to the site and link from `investors.html`
- `preview.html`: the form on its own, for review

The form posts to `/api/request-access` on the same site. That address is served by
`portal-api/worker.js` through a route `eplgroup.co/api/request-access*`. It adds a row to the
Notion People database with Status "Requested" and nothing else; portal access still needs the
row set to Published with a level, and the address added to the Cloudflare Access policy.
