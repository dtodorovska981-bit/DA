# ICP Lead-Generation Bot

Finds companies and decision-makers for three Ideal Client Profiles, enriches the founder / partner, verifies the work
email, scores every lead 0–100 and appends leads scoring 60+ to a Google Sheet (one tab per ICP). Runs every Monday 07:00 CET.

| ICP | Who | Sources |
|---|---|---|
| `ICP1_Premium` | Founder/CEO of vertical-AI seed startups ($2–8M, closed 3–9 months ago, 5–50 people) in health, fintech, climate | Crunchbase (optional), Apollo |
| `ICP2_Starter` | Founder/CEO of pre-seed/angel startups ($250K–1M, last 6 months, 1–15 people) or recent YC/Techstars/Antler/EF/500 alumni | Crunchbase (optional), Apollo, YC directory + accelerator CSVs |
| `ICP3_FundManager` | Managing/General/Founding Partner raising Fund I/II ($10–100M) | SEC EDGAR Form D (free), Apollo |

Enrichment: Apollo People Search + People Match → Hunter.io fallback. Verification: ZeroBounce or NeverBounce
(keeps `valid`, flags `catch-all`, drops invalid/disposable/role-based). Official APIs only, no LinkedIn scraping.

## Project layout

```
leadgen-bot/
├── config.yaml              # ALL ICP filters, scoring weights, exclusions, sheet columns, credit model
├── .env.example             # API keys (copy to .env — never commit .env)
├── requirements.txt
├── leadgen/
│   ├── cli.py               # `python -m leadgen run|check|init-sheet`
│   ├── pipeline.py          # discover → filter → dedupe → enrich → verify → score → export → log
│   ├── config.py, models.py, scoring.py, filters.py, textmatch.py, website_signals.py
│   ├── http.py              # rate limiting, retries with backoff, credit tracking
│   ├── storage.py           # SQLite history (dedupe by domain + email + LinkedIn across runs)
│   ├── sources/             # crunchbase.py, apollo.py, sec_edgar.py, accelerators.py
│   ├── enrichment/          # apollo_people.py, hunter.py
│   ├── verification/        # zerobounce + neverbounce
│   ├── export/gsheets.py    # Google Sheets tabs, Exclude / Suppression / Run_Log
│   └── fixtures.py          # offline mode for demos and tests
├── tests/                   # pytest suite + offline fixtures
├── n8n/                     # importable n8n workflow + setup notes (no-code option)
├── docs/COSTS.md            # monthly cost estimate per API
└── data/accelerators/       # drop Techstars/Antler/EF/500 portfolio CSVs here
../.github/workflows/weekly-leadgen.yml   # GitHub Actions cron (Monday 07:00 Europe/Berlin)
```

## Setup (Python + GitHub Actions)

1. **Install**
   ```bash
   cd leadgen-bot
   python -m venv .venv && source .venv/bin/activate
   pip install -r requirements.txt
   cp .env.example .env
   ```
2. **Get API keys** and paste them into `.env`:
   * Apollo: *Settings → Integrations → API* → create key (`APOLLO_API_KEY`). Required.
   * ZeroBounce (`ZEROBOUNCE_API_KEY`) **or** NeverBounce (`NEVERBOUNCE_API_KEY`); set `verification.provider` in `config.yaml`.
   * Hunter (`HUNTER_API_KEY`), optional fallback.
   * Crunchbase (`CRUNCHBASE_API_KEY`), optional; the source auto-disables when empty.
   * `SEC_USER_AGENT="Your Company LeadBot you@yourdomain.com"` (SEC rejects anonymous clients).
3. **Google Sheet**
   * Create a Google Cloud project → enable *Google Sheets API* → create a **service account** → download its JSON key
     to `leadgen-bot/service_account.json` (or paste the JSON into `GOOGLE_SERVICE_ACCOUNT_JSON`).
   * Create a blank spreadsheet, share it with the service-account email as **Editor**, copy the id from the URL into `GOOGLE_SHEET_ID`.
   * `python -m leadgen init-sheet` creates the tabs `ICP1_Premium`, `ICP2_Starter`, `ICP3_FundManager`, `Exclude`,
     `Suppression`, `Run_Log` with headers.
   * Put existing clients (name or domain, one per row) in **Exclude**; unsubscribes (email, domain or LinkedIn URL) in **Suppression**.
4. **Check and dry-run**
   ```bash
   python -m leadgen check --credits
   python -m leadgen run --dry-run
   ```
   The dry run performs discovery only (search calls are free on Apollo/SEC/YC), applies every filter and prints how
   many candidates each ICP has and the estimated Apollo / Hunter / verification credits a live run would spend.
5. **Live run**
   ```bash
   python -m leadgen run                  # all ICPs
   python -m leadgen run --icp ICP3_FundManager --limit 20
   ```
6. **Schedule with GitHub Actions**
   * Push this repo to GitHub. Add the `.env` values as **repository secrets** (same names; for Google use
     `GOOGLE_SERVICE_ACCOUNT_JSON` with the whole JSON file content).
   * `.github/workflows/weekly-leadgen.yml` fires at 05:00 and 06:00 UTC every Monday and lets only the run that is
     07:00 in `Europe/Berlin` continue, so it is correct in both CET and CEST.
   * The SQLite history is persisted through the Actions cache; the sheet is also read for existing emails/domains, so a
     lost cache never causes duplicates. Run logs are uploaded as artifacts. *Actions → Weekly lead generation → Run workflow*
     lets you trigger a manual or dry run.

   Alternative: any server with cron — `0 7 * * 1 cd /path/leadgen-bot && .venv/bin/python -m leadgen run` with `TZ=Europe/Berlin`.

## Setup (n8n, no-code)

See [`n8n/README.md`](n8n/README.md): import `n8n/leadgen_workflow.json`, attach four credentials, set the timezone, activate.

## Editing the ICPs

Everything is in `config.yaml`:

* `icps[]` – funding stages, amount range, closing window (`closed_min/max_days_ago`), headcount, regions, required and
  priority industry keywords, titles and the Apollo seniority filter. Keywords match on word boundaries, so `ai` does not match `retail`.
* `general.regions` – country groups (ISO-2 codes + Apollo location names).
* `scoring` – weights (must sum to 100), `general.min_export_score` – export threshold (60).
* `exclusions` – headcount cap (199), agency/consultancy keywords, industries.
* `brand_signals` – site-builder markers and expected investor/pitch/press pages.
* `sources.*` – page sizes/caps, EDGAR query and Fund I/II regexes, YC batches, accelerator CSV folder.
* `credits` – your plan's credit costs and funnel assumptions used by `--dry-run`.

## Scoring

| Criterion | Points |
|---|---|
| Funding amount in ICP range (accelerator alumni count for ICP2) | 25 |
| Funding date in ICP window | 20 |
| Priority industry | 15 |
| Headcount fits | 10 |
| Email verified `valid` (catch-all = 0 unless `count_catch_all_as_verified`) | 15 |
| LinkedIn URL found | 5 |
| Weak brand signals: no website, site-builder template, thin homepage, no investor/pitch/press page | 10 |

Only leads with score ≥ 60 are exported. The breakdown is written to the *Notes* column.

## Rules implemented

* One contact per company; max companies per ICP per run and max Hunter calls per run are configurable.
* Dedupe by company domain, normalised company name, email and LinkedIn URL across all runs (SQLite) and against the sheet.
* Suppression tab entries (email / domain / LinkedIn) are never exported; Exclude tab (clients) never enriched.
* Companies with 200+ employees, agencies, consultancies, staffing firms excluded.
* Per-API token-bucket rate limits, exponential backoff with jitter, `Retry-After` honoured, 429/5xx retried.
* Every run logs companies found, candidates after filters, contacts enriched, emails verified/catch-all/dropped,
  leads exported and credits used, to `logs/run_*.json`, the SQLite `runs` table and the `Run_Log` tab.

## Offline demo and tests

```bash
python -m pytest -q
python -m leadgen run --fixtures tests/fixtures --csv-out logs/demo.csv --no-website-check
python -m leadgen run --fixtures tests/fixtures --csv-out logs/demo.csv --dry-run
```

## Known limitations

* Apollo's organization-search funding filters confirmed in its docs are `latest_funding_amount_range[min|max]` and
  `latest_funding_date_range[min|max]`; funding **stage** is enforced client-side from `latest_funding_stage`. If Apollo
  exposes a stage filter on your plan, add it under `sources.apollo.extra_params`.
* Crunchbase location predicates use country permalinks; verify them against your licence's `location_identifiers` autocomplete.
* Techstars, Antler, EF and 500 Global have no public API; use the CSV drop or the Crunchbase investor filter.
* Form D lists the fund's related persons but not emails; the GP's email comes from Apollo/Hunter using the firm name/domain.
