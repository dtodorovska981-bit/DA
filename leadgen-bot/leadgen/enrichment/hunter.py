"""Hunter.io fallback: Domain Search (executives) + Email Finder."""
from __future__ import annotations

import logging
from typing import Optional

from leadgen.config import ICP
from leadgen.http import ApiError, CreditTracker, HttpClient
from leadgen.models import Company, Contact

log = logging.getLogger(__name__)
BASE = "https://api.hunter.io/v2"


class Hunter:
    def __init__(self, cfg, settings, credits: CreditTracker, dry_run: bool = False):
        self.cfg = cfg
        self.key = settings.hunter_api_key
        self.dry_run = dry_run
        self.client = HttpClient("hunter", rate_per_minute=15, credits=credits)
        self.cost_search = cfg.credits.get("hunter_domain_search", 1)
        self.cost_finder = cfg.credits.get("hunter_email_finder", 1)

    @property
    def available(self) -> bool:
        return bool(self.key)

    def domain_search(self, icp: ICP, company: Company) -> Optional[Contact]:
        if not company.domain:
            return None
        params = {"domain": company.domain, "api_key": self.key, "type": "personal", "seniority": "executive", "limit": 10}
        try:
            data = self.client.get_json(f"{BASE}/domain-search", params=params, cost=self.cost_search).get("data", {})
        except ApiError as exc:
            log.warning("Hunter domain search failed for %s: %s", company.domain, exc)
            return None
        for e in data.get("emails", []):
            if icp.title_regex.search(e.get("position") or ""):
                return Contact(first_name=e.get("first_name") or "", last_name=e.get("last_name") or "",
                               title=e.get("position") or "", email=(e.get("value") or "").lower() or None,
                               email_status="unverified", linkedin_url=e.get("linkedin"), source="hunter")
        return None

    def email_finder(self, company: Company, contact: Contact) -> Optional[str]:
        if not (company.domain and contact.first_name and contact.last_name):
            return None
        params = {"domain": company.domain, "first_name": contact.first_name, "last_name": contact.last_name, "api_key": self.key}
        try:
            data = self.client.get_json(f"{BASE}/email-finder", params=params, cost=self.cost_finder).get("data", {})
        except ApiError as exc:
            log.warning("Hunter email finder failed for %s: %s", company.domain, exc)
            return None
        email = data.get("email")
        if email and (data.get("score") or 0) >= 50:
            return email.lower()
        return None

    def complete(self, icp: ICP, company: Company, contact: Optional[Contact]) -> tuple[Optional[Contact], float]:
        """Fill the email (and the person, if none) using Hunter. Returns (contact, credits)."""
        if self.dry_run:
            return contact, 0
        spent = 0.0
        if contact and not contact.email:
            email = self.email_finder(company, contact)
            spent += self.cost_finder
            if email:
                contact.email, contact.email_status, contact.source = email, "unverified", f"{contact.source}+hunter"
                return contact, spent
        if contact is None or not contact.email:
            found = self.domain_search(icp, company)
            spent += self.cost_search
            if found:
                if contact:  # keep Apollo's LinkedIn if Hunter has none
                    found.linkedin_url = found.linkedin_url or contact.linkedin_url
                return found, spent
        return contact, spent

    def account_credits(self) -> dict:
        try:
            return self.client.get_json(f"{BASE}/account", params={"api_key": self.key}).get("data", {}).get("requests", {})
        except ApiError:
            return {}
