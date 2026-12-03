# n8n version (no-code option)

`leadgen_workflow.json` is an importable n8n workflow that mirrors the Python pipeline:

```
Schedule (Mon 07:00 Europe/Berlin)
 ├─ Read Exclude / Suppression / ICP1 / ICP2 / ICP3 tabs ─► Build blocklists (dedupe + suppression)
 │     └─► ICP config (ICP1, ICP2) ─► Apollo org search ─► Filter + dedupe ─► Loop
 │              Loop ─► Apollo people search ─► Pick decision-maker ─► Apollo reveal email
 │                   ─► Has email? ─(no)─► Hunter email finder
 │                   ─► ZeroBounce validate ─► Score lead (≥60) ─► Append to ICP tab
 │              Loop done ─► Run_Log
 └─► SEC EDGAR Form D search ─► Keep Fund I/II ─► Loop funds ─► Fetch Form D XML ─► Parse
          ─► Apollo: find GP at firm ─► Pick GP ─► (joins the reveal/verify/score/append chain)
```

## Import and set up (10 minutes)

1. n8n → **Workflows → Import from file** → choose `leadgen_workflow.json`.
2. **Workflow settings → Timezone = Europe/Berlin** (the trigger is `0 7 * * 1`).
3. Create credentials and attach them to the nodes marked `REPLACE_ME`:
   | Credential | Type | Field |
   |---|---|---|
   | Apollo | Header Auth | name `x-api-key`, value = Apollo API key |
   | Hunter | Query Auth | name `api_key` |
   | ZeroBounce | Query Auth | name `api_key` (NeverBounce: `key`, URL `https://api.neverbounce.com/v4/single/check`) |
   | Google Sheets | Google Sheets OAuth2 (or service account) | share the sheet with it |
4. **Variables** (Settings → Variables, needs n8n Pro/self-host env vars; otherwise hard-code in the nodes):
   `GOOGLE_SHEET_ID`, `SEC_USER_AGENT` (e.g. `MyConsultancy LeadBot you@yourdomain.com`).
5. Create the tabs once (run the Python `init-sheet` command, or create them by hand with the headers from `config.yaml`).
6. Run once manually with **Test workflow**, check the ICP tabs, then **Activate**.

## What differs from the Python version

* ICP filters live in the **ICP config** Code node instead of `config.yaml`.
* Deduplication uses the sheet itself (all three ICP tabs + Suppression + Exclude are read at the start) rather than SQLite.
* Brand-weakness signal is simplified to "no website" (the Python version also fetches the homepage and detects site-builder templates and missing investor/pitch pages).
* No dry-run credit estimate. Use the Python `--dry-run` for that, or run only the **Apollo: organization search → Filter + dedupe** nodes with *Test step* and count the output items.
* Crunchbase and the accelerator CSV source are not wired in (add an HTTP Request node for `POST https://api.crunchbase.com/api/v4/searches/funding_rounds` feeding the same **Filter + dedupe companies** shape if you have a licence).

## Hybrid option (simplest "no-code" schedule)

If you self-host n8n, the cheapest reliable setup is one **Schedule Trigger → Execute Command** node running
`cd /path/to/leadgen-bot && python -m leadgen run`. You get the n8n UI, alerts and run history with zero logic to maintain in two places.
