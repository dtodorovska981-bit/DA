"""Crunchbase API v4: funding-round search -> organisation lookup."""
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

BASE = "https://api.crunchbase.com/api/v4"
EMPLOYEE_ENUM = {  # Crunchbase num_employees_enum -> (min, max)
    "c_00001_00010": (1, 10), "c_00011_00050": (11, 50), "c_00051_00100": (51, 100),
    "c_00101_00250": (101, 250), "c_00251_00500": (251, 500), "c_00501_01000": (501, 1000),
    "c_01001_05000": (1001, 5000), "c_05001_10000": (5001, 10000), "c_10001_max": (10001, 10**6),
}
STAGE_MAP = {"seed": "seed", "pre_seed": "pre_seed", "angel": "angel", "series_a": "series_a"}


def enum_for_headcount(lo: int, hi: int) -> list[str]:
    return [k for k, (a, b) in EMPLOYEE_ENUM.items() if b >= lo and a <= hi]


class CrunchbaseSource(Source):
    name = "crunchbase"

    def __init__(self, *a, **kw):
        super().__init__(*a, **kw)
        self.client = HttpClient(
            "crunchbase", rate_per_minute=150, credits=self.credits,
            base_headers={"X-cb-user-key": self.settings.crunchbase_api_key, "Content-Type": "application/json"},
        )

    def available(self) -> tuple[bool, str]:
        ok, why = super().available()
        if not ok:
            return ok, why
        if not self.settings.crunchbase_api_key:
            return False, "CRUNCHBASE_API_KEY not set"
        return True, ""

    # --- query builders -------------------------------------------------
    def _round_query(self, icp: ICP) -> dict:
        f = icp.funding
        today = date.today()
        since = today - timedelta(days=f.get("closed_max_days_ago", 365))
        until = today - timedelta(days=f.get("closed_min_days_ago", 0))
        query = [
            {"type": "predicate", "field_id": "announced_on", "operator_id": "between",
             "values": [since.isoformat(), until.isoformat()]},
        ]
        stages = [STAGE_MAP.get(s.lower().replace("-", "_"), s) for s in f.get("stages", [])]
        if stages:
            query.append({"type": "predicate", "field_id": "investment_type", "operator_id": "includes", "values": stages})
        if f.get("min_amount") is not None:
            query.append({"type": "predicate", "field_id": "money_raised", "operator_id": "between",
                          "values": [{"value": f["min_amount"], "currency": "USD"}, {"value": f["max_amount"], "currency": "USD"}]})
        if icp.countries:
            query.append({"type": "predicate", "field_id": "funded_organization_location", "operator_id": "includes",
                          "values": self._location_uuids_placeholder(icp)})
        return {
            "field_ids": ["identifier", "announced_on", "investment_type", "money_raised", "lead_investor_identifiers",
                          "investor_identifiers", "funded_organization_identifier", "funded_organization_description",
                          "funded_organization_categories", "funded_organization_location"],
            "order": [{"field_id": "announced_on", "sort": "desc"}],
            "limit": self.options.get("page_size", 50),
            "query": query,
        }

    def _location_uuids_placeholder(self, icp: ICP) -> list[str]:
        # Crunchbase location predicates expect location *permalinks/uuids*. Country permalinks are stable
        # (e.g. "united-states", "united-kingdom"). We map ISO codes -> Crunchbase country permalinks.
        iso_to_permalink = {
            "US": "united-states", "GB": "united-kingdom", "CA": "canada", "DE": "germany", "AT": "austria",
            "CH": "switzerland", "SE": "sweden", "NO": "norway", "DK": "denmark", "FI": "finland", "IS": "iceland",
            "NL": "the-netherlands", "BE": "belgium", "LU": "luxembourg", "AE": "united-arab-emirates",
        }
        return [iso_to_permalink[c] for c in sorted(icp.countries) if c in iso_to_permalink]

    def _accelerator_query(self, icp: ICP) -> dict:
        acc = self.cfg.sources.get("accelerators", {})
        since = date.today() - timedelta(days=acc.get("accelerator_lookback_days", 365))
        q = self._round_query(icp)
        q["query"] = [
            {"type": "predicate", "field_id": "announced_on", "operator_id": "gte", "values": [since.isoformat()]},
            {"type": "predicate", "field_id": "investor_identifiers", "operator_id": "includes",
             "values": acc.get("crunchbase_investor_permalinks", [])},
        ]
        return q

    # --- API calls ------------------------------------------------------
    def _search_rounds(self, body: dict) -> Iterable[dict]:
        after = None
        for _ in range(self.options.get("max_pages", 4)):
            if after:
                body = dict(body, after_id=after)
            try:
                data = self.client.post_json(f"{BASE}/searches/funding_rounds", json=body,
                                             cost=self.cfg.credits.get("crunchbase_per_request", 0))
            except ApiError as exc:
                log.error("Crunchbase search failed: %s", exc)
                return
            entities = data.get("entities", [])
            yield from entities
            if len(entities) < body["limit"]:
                return
            after = entities[-1]["uuid"]

    def _org_details(self, permalink: str) -> dict:
        fields = "website_url,num_employees_enum,short_description,categories,location_identifiers,last_funding_type,last_funding_at,funding_total,linkedin"
        try:
            data = self.client.get_json(f"{BASE}/entities/organizations/{permalink}", params={"field_ids": fields},
                                        cost=self.cfg.credits.get("crunchbase_per_request", 0))
            return data.get("properties", {})
        except ApiError as exc:
            log.warning("Crunchbase org lookup failed for %s: %s", permalink, exc)
            return {}

    @staticmethod
    def _country_iso(location_ids: list[dict]) -> str | None:
        name_to_iso = {
            "United States": "US", "United Kingdom": "GB", "Canada": "CA", "Germany": "DE", "Austria": "AT",
            "Switzerland": "CH", "Sweden": "SE", "Norway": "NO", "Denmark": "DK", "Finland": "FI", "Iceland": "IS",
            "The Netherlands": "NL", "Netherlands": "NL", "Belgium": "BE", "Luxembourg": "LU", "United Arab Emirates": "AE",
        }
        for loc in location_ids or []:
            if loc.get("location_type") == "country":
                return name_to_iso.get(loc.get("value", ""), loc.get("value"))
        return None

    def _to_company(self, rnd: dict, source_label: str) -> Company | None:
        p = rnd.get("properties", rnd)
        org = p.get("funded_organization_identifier") or {}
        if not org:
            return None
        permalink = org.get("permalink")
        details = self._org_details(permalink) if permalink and not self.dry_run else {}
        hc = None
        if details.get("num_employees_enum") in EMPLOYEE_ENUM:
            lo, hi = EMPLOYEE_ENUM[details["num_employees_enum"]]
            hc = (lo + hi) // 2
        money = p.get("money_raised") or {}
        website = details.get("website_url")
        cats = [c.get("value") for c in (p.get("funded_organization_categories") or details.get("categories") or [])]
        c = Company(
            name=org.get("value", ""),
            domain=normalise_domain(website),
            website=website,
            industry=", ".join(cats[:4]) if cats else None,
            description=p.get("funded_organization_description") or details.get("short_description"),
            country=self._country_iso(p.get("funded_organization_location") or details.get("location_identifiers") or []),
            headcount=hc,
            funding_stage=(p.get("investment_type") or details.get("last_funding_type") or "").lower() or None,
            funding_amount=parse_money(money.get("value_usd") or money.get("value")),
            funding_date=parse_date(p.get("announced_on")),
            lead_investors=[i.get("value") for i in p.get("lead_investor_identifiers") or []],
            keywords=cats,
            source=source_label,
            source_id=permalink,
        )
        investors = {i.get("value", "") for i in p.get("investor_identifiers") or []}
        for acc in self.cfg.sources.get("accelerators", {}).get("crunchbase_investor_permalinks", []):
            pretty = acc.replace("-", " ").title().replace("Y Combinator", "Y Combinator")
            if any(acc.replace("-", " ") in inv.lower() for inv in investors):
                c.accelerator = pretty
        return c

    def discover(self, icp: ICP) -> Iterable[Company]:
        seen: set[str] = set()
        for rnd in self._search_rounds(self._round_query(icp)):
            c = self._to_company(rnd, "crunchbase")
            if c and c.name not in seen:
                seen.add(c.name)
                yield c
        if icp.funding.get("accelerator_alumni_qualifies") and "accelerators" in icp.sources:
            for rnd in self._search_rounds(self._accelerator_query(icp)):
                c = self._to_company(rnd, "crunchbase/accelerator")
                if c and c.name not in seen:
                    seen.add(c.name)
                    yield c
