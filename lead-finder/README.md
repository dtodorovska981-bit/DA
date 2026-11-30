# Lead finder

Finds US startups (1 to 50 people; AI, fintech, energy/climate) that show a sign
of an upcoming or open pre-seed, seed or Series A raise, with the founder/CEO's
name, LinkedIn, and a best-guess email.

```bash
SEC_USER_AGENT="DNA Pro Plans office@dnaproplans.com" python3 lead-finder/find_leads.py
```

The first run takes about 10 minutes (it downloads two years of filings); later runs reuse the cache.
Output goes to `lead-finder/out/` (not committed, not served by Netlify):
`leads.csv` (opens in Excel/Sheets), `leads.json`, and `dashboard.html` (open in a browser).

## Running it on your own computer

Double-click `Start Lead Bot.bat` (Windows) or `Start Lead Bot.command` (Mac). This opens
`DNA Lead Bot.pyw`, a desktop window with a sortable lead table, search, tier filter, per-lead
status, and buttons to run a search, open the list in Excel and open the source page. Data is kept
in `Documents/DNA Lead Bot`. The SEC contact is read from `config.json`.

## Categorization

Every lead gets a fit score (0 to 100): timing of the raise (up to 50), sector match (25 for
confirmed AI, fintech or energy/climate; 12 for unclassified tech) and reachability of the
decision maker (up to 25). Tiers: A 78+, B 62+, C 48+, D below; recently funded leads are capped
at B. Each lead also gets a segment (raising now, preparing next round, recently funded) and the
DNA Pro Plans offer that fits its stage.

## Sources and signals (US companies only)

| Source | Signal | Contact data |
| --- | --- | --- |
| SEC Form D | Round open now (money still unsold), or a pre-seed/seed round closed in the past 24 months, which puts the next round in reach | Executive officer name; LinkedIn is a search link; no website or email |
| SEC Form C | Crowdfunding round open now, with deadline and target | CEO/founder name and title, website, employee count, guessed email |
| Funding news (VC News Daily) | Announced pre-seed or seed round in the past 24 months | Company and city; founder name only when the article quotes one |

Accelerator-backed companies are removed: any lead whose name matches the Y Combinator directory, or whose announcement mentions an accelerator, is dropped, because those founders get deck help in the programme. `--include-accelerators` adds Y Combinator companies back.

A company found in several sources becomes one row with all its signals and a higher score.
Without `SEC_USER_AGENT` both SEC sources are skipped: the SEC rejects requests that do not declare a contact.

## Options

- `--sec-months 24`: how far back to read Form D filings.

## Emails

Without a Hunter key, emails are a `first@domain` guess and are marked unverified.
Verify them before sending, and follow CAN-SPAM (real sender identity, physical
address, working unsubscribe).
