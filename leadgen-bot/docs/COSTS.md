# Estimated monthly API cost at ~200 verified leads / week

Target: **~870 verified leads per month** (200 × 4.33). Working backwards with typical funnel rates
(80 % of candidate companies yield a matching founder/partner, ~70 % of those get a work email, ~75 % of emails verify "valid"):

| Step | Volume / month | Why |
|---|---|---|
| Candidate companies after filters | ~2,100 | 870 ÷ (0.8 × 0.7 × 0.75) |
| Apollo people searches | ~2,100 | free of credits on paid plans (counts against hourly API rate limits) |
| Apollo email reveals (`people/match`) | ~1,650 | 1 credit each |
| Hunter fallbacks | ~400–600 | 35 % of contacts where Apollo has no email (capped per run in config) |
| Email verifications | ~1,150 | 1 credit each (Apollo emails + Hunter emails) |

Prices below are list prices gathered in late 2026 from third-party pricing round-ups, because the vendors' own pages could not
be fetched from this environment. **Verify on each vendor's pricing page before buying.**

| API | Plan that covers the volume | Approx. monthly cost | Notes |
|---|---|---|---|
| **Apollo.io** | Basic: $49/seat/mo annual (≈2,500 credits/mo) or Professional: $79/seat/mo annual (≈4,000 credits/mo) | **$49–$79** | ~1,650 reveals/mo fits Basic. Search endpoints are free but rate-limited (≈50–100 req/min, hourly/daily caps depend on plan). Credits are pooled per account. |
| **Hunter.io** | Starter: $49/mo ($34 annual) ≈2,000 credits/mo | **$34–$49** | Domain Search and Email Finder each cost 1 credit, verification 0.5. ~600 fallbacks fit comfortably. |
| **ZeroBounce** | Pay-as-you-go 2,000 credits = $39, or monthly subscription at a similar rate | **$39** | ~1,150 validations/mo. Credits never expire on PAYG. |
| NeverBounce (alternative) | PAYG ≈ $0.008/email; 1,150 emails ≈ $9; 10k block $80 | **$10–$20** | Cheaper than ZeroBounce at this volume; slightly less granular sub-statuses. |
| **Crunchbase API** | Enterprise / API licence, sales-quoted | **$0 (skip) or ≈$400–$1,700/mo** | Full API is not sold self-serve. Third-party data puts contracts at roughly $4.4k–$51k/yr, median ≈$20k/yr. Pro ($49–$99/mo) does **not** include API access. Apollo covers funding stage/amount/date well enough to run without it. |
| **SEC EDGAR** | Free | **$0** | Max 10 req/s, descriptive User-Agent required. |
| Y Combinator directory | Free (public JSON) | **$0** | Techstars/Antler/EF/500 have no API: CSV drop or Crunchbase investor filter. |
| **Google Sheets API** | Free | **$0** | Service account, well within quotas. |
| **GitHub Actions** | Free tier (2,000 min/mo private repos) | **$0** | A weekly run is ~5–15 min. |
| **n8n** (if chosen) | Self-hosted: $0 / n8n Cloud Starter ≈ €20–24/mo | **$0–$25** | One execution per week is far below any plan limit. |

**Realistic total without Crunchbase: ≈ $125–$170 per month** (Apollo Basic + Hunter Starter + ZeroBounce PAYG).
**With Crunchbase Enterprise: add roughly $400–$1,700 per month**, which is only worth it if Apollo's funding filters miss too many seed rounds.

Cost controls built into the bot:

* `--dry-run` shows candidate counts and estimated credits per ICP before spending anything.
* `general.max_companies_per_icp_per_run` and `general.max_hunter_fallbacks_per_run` cap spend per run.
* Deduplication (SQLite + sheet) means you never pay twice to enrich or verify the same person.
* Role-based emails (info@, hello@ ...) are dropped locally before verification, saving credits.
