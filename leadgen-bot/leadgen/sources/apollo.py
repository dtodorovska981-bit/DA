"""Apollo.io organisation search (POST /api/v1/mixed_companies/search)."""
from __future__ import annotations

import logging
from datetime import date, timedelta
from typing import Iterable

from leadgen.config import ICP
from leadgen.http import ApiError, HttpClient
from leadgen.models import Company
from leadgen.sources.base import Source, parse_date, parse_money
from leadgen.storage import normalise_domain

log = logging.getLogger(__name__)

BASE = "https://api.apollo.io/api/v1"
# Apollo headcount buckets
APOLLO_RANGES = [(1, 10), (11, 20), (21, 50), (51, 100), (101, 200), (201, 500), (501, 1000)]
COUNTRY_TO_ISO = {
    "united states": "US", "united kingdom": "GB", "canada": "CA", "germany": "DE", "austria": "AT",
    "switzerland": "CH", "sweden": "SE", "norway": "NO", "denmark": "DK", "finland": "FI", "iceland": "IS",
    "netherlands": "NL", "belgium": "BE", "luxembourg": "LU", "united arab emirates": "AE",
}
STAGE_NORMALISE = {"pre-seed": "pre_seed", "pre seed": "pre_seed", "seed": "seed", "angel": "angel",
                   "series a": "series_a", "venture (round not specified)": "venture", "venture": "venture"}


def apollo_client(settings, credits, name="apollo") -> HttpClient:
    return HttpClient(
        name, rate_per_minute=50, credits=credits,
        base_headers={"x-api-key": settings.apollo_api_key, "Content-Type": "application/json",
                      "Cache-Control": "no-cache"},
    )


def headcount_ranges(lo: int, hi: int) -> list[str]:
    return [f"{a},{b}" for a, b in APOLLO_RANGES if b >= lo and a <= hi]


def org_to_company(o: dict, source: str = "apollo") -> Company:
    stage_raw = (o.get("latest_funding_stage") or "").lower()
    stage = STAGE_NORMALISE.get(stage_raw, stage_raw.replace(" ", "_") or None)
    events = o.get("funding_events") or []
    amount = None
    lead_investors: list[str] = []
    fdate = parse_date(o.get("latest_funding_round_date"))
    if events:
        latest = sorted(events, key=lambda e: e.get("date") or "", reverse=True)[0]
        amount = parse_money(latest.get("amount"))
        fdate = fdate or parse_date(latest.get("date"))
        inv = latest.get("investors")
        if inv:
            lead_investors = [i.strip() for i in str(inv).split(",") if i.strip()][:5]
        if not stage and latest.get("type"):
            stage = STAGE_NORMALISE.get(latest["type"].lower(), latest["type"].lower())
    website = o.get("website_url")
    return Company(
        name=o.get("name", ""),
        domain=normalise_domain(o.get("primary_domain") or website),
        website=website,
        industry=o.get("industry"),
        description=o.get("short_description"),
        country=COUNTRY_TO_ISO.get((o.get("country") or "").lower(), o.get("country")),
        headcount=o.get("estimated_num_employees"),
        funding_stage=stage,
        funding_amount=amount,
        funding_date=fdate,
        lead_investors=lead_investors,
        keywords=list(o.get("keywords") or [])[:30],
        source=source,
        source_id=o.get("id"),
    )


class ApolloSource(Source):
    name = "apollo"

    def __init__(self, *a, **kw):
        super().__init__(*a, **kw)
        self.client = apollo_client(self.settings, self.credits)

    def available(self) -> tuple[bool, str]:
        ok, why = super().available()
        if not ok:
            return ok, why
        if not self.settings.apollo_api_key:
            return False, "APOLLO_API_KEY not set"
        return True, ""

    def build_params(self, icp: ICP, page: int) -> dict:
        f = icp.funding
        today = date.today()
        params: dict = {
            "page": page,
            "per_page": self.options.get("page_size", 100),
            "organization_num_employees_ranges": headcount_ranges(icp.headcount.get("min", 1), icp.headcount.get("max", 10**6)),
        }
        if icp.apollo_locations:
            params["organization_locations"] = icp.apollo_locations
        tags = icp.priority_industries or icp.required_industries
        if icp.kind == "fund":
            tags = ["venture capital", "private equity"]
        if tags:
            params["q_organization_keyword_tags"] = tags[:10]
        if icp.kind == "startup" and f.get("min_amount") is not None:
            params["latest_funding_amount_range[min]"] = int(f["min_amount"])
            params["latest_funding_amount_range[max]"] = int(f["max_amount"])
            params["latest_funding_date_range[min]"] = (today - timedelta(days=f.get("closed_max_days_ago", 365))).isoformat()
            params["latest_funding_date_range[max]"] = (today - timedelta(days=f.get("closed_min_days_ago", 0))).isoformat()
        params.update(self.options.get("extra_params") or {})
        return params

    def discover(self, icp: ICP) -> Iterable[Company]:
        for page in range(1, self.options.get("max_pages", 3) + 1):
            try:
                data = self.client.post_json(f"{BASE}/mixed_companies/search", json=self.build_params(icp, page),
                                             cost=self.cfg.credits.get("apollo_org_search_per_page", 0))
            except ApiError as exc:
                log.error("Apollo org search failed: %s", exc)
                return
            orgs = data.get("organizations") or data.get("accounts") or []
            for o in orgs:
                yield org_to_company(o)
            pagination = data.get("pagination") or {}
            if page >= int(pagination.get("total_pages") or 1):
                return
