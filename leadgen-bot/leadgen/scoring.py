"""Lead scoring (0-100) driven by config.yaml weights."""
from __future__ import annotations

from datetime import date

from leadgen.config import ICP, Config
from leadgen.models import Company, Contact
from leadgen.textmatch import any_keyword


def funding_amount_fits(icp: ICP, company: Company) -> bool:
    f = icp.funding
    if company.funding_amount is None:
        return False
    lo, hi = f.get("min_amount", 0), f.get("max_amount", float("inf"))
    return lo <= company.funding_amount <= hi


def funding_date_fits(icp: ICP, company: Company, today: date | None = None) -> bool:
    f = icp.funding
    if company.funding_date is None:
        return False
    today = today or date.today()
    age = (today - company.funding_date).days
    return f.get("closed_min_days_ago", 0) <= age <= f.get("closed_max_days_ago", 10**6)


def is_priority_industry(icp: ICP, company: Company) -> bool:
    return any_keyword(company.text_blob(), icp.priority_industries)


def headcount_fits(icp: ICP, company: Company) -> bool:
    if company.headcount is None:
        return False
    return icp.headcount.get("min", 0) <= company.headcount <= icp.headcount.get("max", 10**9)


def score_lead(cfg: Config, icp: ICP, company: Company, contact: Contact, brand_signals: list[str], today: date | None = None) -> tuple[int, dict]:
    w = cfg.scoring
    breakdown: dict[str, int] = {}
    breakdown["funding"] = w["funding_amount_fits"] if funding_amount_fits(icp, company) else 0
    breakdown["funding_date"] = w["funding_date_fits"] if funding_date_fits(icp, company, today) else 0
    # Accelerator alumni without a disclosed round still "fit" ICP2 by definition
    if icp.funding.get("accelerator_alumni_qualifies") and company.accelerator and not company.funding_amount:
        breakdown["funding"] = w["funding_amount_fits"]
        breakdown["funding_date"] = w["funding_date_fits"]
    breakdown["industry"] = w["priority_industry"] if is_priority_industry(icp, company) else 0
    breakdown["headcount"] = w["headcount_fits"] if headcount_fits(icp, company) else 0
    verified = contact.email_status == "valid" or (
        contact.email_status == "catch-all" and w.get("count_catch_all_as_verified", False)
    )
    breakdown["email"] = w["verified_email"] if verified else 0
    breakdown["linkedin"] = w["linkedin_found"] if contact.linkedin_url else 0
    min_sig = cfg.brand_signals.get("min_signals", 1)
    breakdown["brand"] = w["weak_brand_signals"] if len(brand_signals) >= min_sig else 0
    return min(100, sum(breakdown.values())), breakdown
