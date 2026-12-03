"""ICP matching and global exclusion rules (headcount cap, agencies, Exclude tab, regions)."""
from __future__ import annotations

from datetime import date
from typing import Iterable

from leadgen.config import ICP, Config
from leadgen.models import Company
from leadgen.scoring import funding_amount_fits, funding_date_fits, headcount_fits
from leadgen.storage import normalise_domain, normalise_name
from leadgen.textmatch import any_keyword, first_keyword


class ExcludeList:
    """Built from the sheet's Exclude tab: company names and/or domains."""

    def __init__(self, entries: Iterable[str]):
        self.domains: set[str] = set()
        self.names: set[str] = set()
        for e in entries:
            e = (e or "").strip()
            if not e:
                continue
            if "." in e and " " not in e:
                self.domains.add(normalise_domain(e) or "")
            else:
                self.names.add(normalise_name(e))

    def matches(self, company: Company) -> bool:
        d = normalise_domain(company.domain or company.website)
        if d and d in self.domains:
            return True
        return normalise_name(company.name) in self.names if company.name else False


class SuppressionList:
    """Built from the sheet's Suppression tab: emails, domains or LinkedIn URLs."""

    def __init__(self, entries: Iterable[str]):
        self.emails: set[str] = set()
        self.domains: set[str] = set()
        self.linkedin: set[str] = set()
        for e in entries:
            e = (e or "").strip().lower()
            if not e:
                continue
            if "linkedin.com" in e:
                self.linkedin.add(e.rstrip("/"))
            elif "@" in e:
                self.emails.add(e)
            else:
                self.domains.add(normalise_domain(e) or e)

    def blocks_email(self, email: str | None) -> bool:
        if not email:
            return False
        email = email.lower()
        return email in self.emails or (email.split("@")[-1] in self.domains)

    def blocks_domain(self, domain: str | None) -> bool:
        d = normalise_domain(domain)
        return bool(d and d in self.domains)

    def blocks_linkedin(self, url: str | None) -> bool:
        return bool(url and url.lower().rstrip("/") in self.linkedin)


def exclusion_reason(cfg: Config, company: Company, exclude: ExcludeList | None) -> str | None:
    ex = cfg.exclusions
    if company.headcount is not None and company.headcount > ex.get("max_headcount", 199):
        return f"headcount {company.headcount} > {ex.get('max_headcount', 199)}"
    kw = first_keyword(company.text_blob(), ex.get("name_or_description_keywords", []))
    if kw:
        return f"keyword '{kw}'"
    if company.industry and company.industry.lower() in {i.lower() for i in ex.get("industries", [])}:
        return f"industry '{company.industry}'"
    if exclude and exclude.matches(company):
        return "on Exclude tab"
    return None


def icp_fit_reason(icp: ICP, company: Company, today: date | None = None) -> str | None:
    """Return None if the company fits the ICP hard filters, else a short reason."""
    if icp.countries and company.country and company.country.upper() not in icp.countries:
        return f"country {company.country} outside regions"
    if company.headcount is not None and not headcount_fits(icp, company):
        return f"headcount {company.headcount} outside {icp.headcount}"
    blob = company.text_blob()
    if icp.required_industries and not any_keyword(blob, icp.required_industries):
        return "missing required industry keyword"
    if icp.industries.get("priority_required") and not any_keyword(blob, icp.priority_industries):
        return "missing priority industry keyword"
    if icp.kind == "startup":
        alumni_ok = icp.funding.get("accelerator_alumni_qualifies") and company.accelerator
        if not alumni_ok:
            stages = {s.lower().replace("-", "_") for s in icp.funding.get("stages", [])}
            stage = (company.funding_stage or "").lower().replace("-", "_")
            if stages and stage and stage not in stages:
                return f"stage '{company.funding_stage}' not in {sorted(stages)}"
            if company.funding_amount is not None and not funding_amount_fits(icp, company):
                return f"amount {company.funding_amount:,.0f} outside range"
            if company.funding_date is not None and not funding_date_fits(icp, company, today):
                return "funding date outside window"
            if company.funding_amount is None and company.funding_date is None and stages:
                return "no funding data"
    elif icp.kind == "fund":
        if company.funding_amount is not None and not funding_amount_fits(icp, company):
            return f"fund size {company.funding_amount:,.0f} outside range"
        if company.funding_date is not None and not funding_date_fits(icp, company, today):
            return "filing date outside window"
    return None
