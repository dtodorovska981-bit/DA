"""Apollo People Search + People Match (email reveal) to find the decision-maker at a company."""
from __future__ import annotations

import logging
from typing import Optional

from leadgen.config import ICP
from leadgen.http import ApiError, CreditTracker
from leadgen.models import Company, Contact
from leadgen.sources.apollo import BASE, apollo_client

log = logging.getLogger(__name__)


class ApolloPeople:
    def __init__(self, cfg, settings, credits: CreditTracker, dry_run: bool = False):
        self.cfg = cfg
        self.settings = settings
        self.dry_run = dry_run
        self.client = apollo_client(settings, credits, name="apollo_people")
        self.match_cost = cfg.credits.get("apollo_people_match_per_contact", 1)

    @property
    def available(self) -> bool:
        return bool(self.settings.apollo_api_key)

    def _rank(self, icp: ICP, people: list[dict]) -> list[dict]:
        """Prefer exact title matches in config order, then regex matches."""
        titles = [t.lower() for t in icp.person.get("titles", [])]

        def key(p: dict):
            t = (p.get("title") or "").lower()
            exact = next((i for i, x in enumerate(titles) if x == t), len(titles))
            contains = next((i for i, x in enumerate(titles) if x in t), len(titles))
            return (exact, contains, 0 if p.get("linkedin_url") else 1)

        return sorted(people, key=key)

    def search(self, icp: ICP, company: Company) -> list[dict]:
        body: dict = {
            "page": 1,
            "per_page": 10,
            "person_titles": icp.person.get("titles", []),
            "person_seniorities": icp.person.get("apollo_seniorities", []),
        }
        if company.domain:
            body["q_organization_domains_list"] = [company.domain]
        elif company.source_id and company.source.startswith("apollo"):
            body["organization_ids"] = [company.source_id]
        else:
            body["q_organization_name"] = company.name
        try:
            data = self.client.post_json(f"{BASE}/mixed_people/search", json=body,
                                         cost=self.cfg.credits.get("apollo_people_search_per_page", 0))
        except ApiError as exc:
            log.warning("Apollo people search failed for %s: %s", company.name, exc)
            return []
        people = (data.get("people") or []) + (data.get("contacts") or [])
        people = [p for p in people if icp.title_regex.search(p.get("title") or "")]
        # Make sure the person really belongs to this company
        if company.domain:
            people = [p for p in people if (p.get("organization") or {}).get("primary_domain", company.domain) == company.domain]
        return self._rank(icp, people)

    def reveal(self, person: dict, company: Company) -> dict:
        """POST /people/match consumes 1 credit per reveal (configurable)."""
        body = {"reveal_personal_emails": False, "reveal_phone_number": False}
        if person.get("id"):
            body["id"] = person["id"]
        else:
            body.update({"first_name": person.get("first_name"), "last_name": person.get("last_name"),
                         "domain": company.domain, "organization_name": company.name})
        try:
            data = self.client.post_json(f"{BASE}/people/match", json=body, cost=self.match_cost)
            return data.get("person") or {}
        except ApiError as exc:
            log.warning("Apollo people match failed for %s: %s", company.name, exc)
            return {}

    def find_contact(self, icp: ICP, company: Company) -> tuple[Optional[Contact], int]:
        """Returns (contact, apollo_credits_spent). In dry-run no reveal is performed."""
        people = self.search(icp, company)
        if not people:
            return None, 0
        p = people[0]
        contact = Contact(first_name=p.get("first_name", ""), last_name=p.get("last_name", ""),
                          title=p.get("title", ""), linkedin_url=p.get("linkedin_url"), source="apollo", apollo_id=p.get("id"))
        if self.dry_run:
            return contact, 0
        full = self.reveal(p, company)
        email = full.get("email")
        status = (full.get("email_status") or "").lower()
        if email and status not in ("unavailable",):
            contact.email = email.lower()
            contact.email_status = "unverified"  # verified separately by ZeroBounce/NeverBounce
        contact.linkedin_url = contact.linkedin_url or full.get("linkedin_url")
        contact.title = contact.title or full.get("title", "")
        return contact, self.match_cost
