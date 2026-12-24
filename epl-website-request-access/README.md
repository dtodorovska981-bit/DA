# EPL website: "Request access" form on investors.html

The changed files of the eplgroup.co website (the rest of the site is not kept in this repository):

- `investors.html`: the embedded third-party form is replaced by a native form
- `js/request-access.js`: new; sends the form to `/api/request-access`
- `css/styles.css`: one block added at the end, scoped to `.ra`
- `js/main.js`: one comment changed

The form posts to `/api/request-access` on the same site, served by `portal-api/worker.js` through a
route on eplgroup.co. It adds a row to the Notion People database with Status "Requested" and nothing
else; portal access still needs a level, Status "Published" and the address in the Cloudflare Access policy.
