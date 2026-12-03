"""Orchestration: discover -> filter -> dedupe -> enrich -> verify -> score -> export -> log."""
from __future__ import annotations

import json
import logging
from collections import Counter
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

import requests

from leadgen.config import ICP, Config, Settings
from leadgen.enrichment.apollo_people import ApolloPeople
from leadgen.enrichment.hunter import Hunter
from leadgen.export.gsheets import SheetExporter
from leadgen.filters import ExcludeList, SuppressionList, exclusion_reason, icp_fit_reason
from leadgen.fixtures import CsvExporter, FixtureHunter, FixturePeople, FixtureSource, FixtureVerifier
from leadgen.http import CreditTracker
from leadgen.models import Company, Contact, Lead
from leadgen.scoring import score_lead
from leadgen.sources.accelerators import AcceleratorSource
from leadgen.sources.apollo import ApolloSource
from leadgen.sources.crunchbase import CrunchbaseSource
from leadgen.sources.sec_edgar import SecEdgarSource
from leadgen.storage import History, normalise_domain
from leadgen.verification import get_verifier
from leadgen.website_signals import detect_brand_signals

log = logging.getLogger(__name__)
SOURCE_CLASSES = {"crunchbase": CrunchbaseSource, "apollo": ApolloSource, "sec_edgar": SecEdgarSource, "accelerators": AcceleratorSource}


@dataclass
class IcpStats:
    tag: str
    companies_found: int = 0
    after_filters: int = 0
    skipped: Counter = field(default_factory=Counter)
    contacts_enriched: int = 0
    emails_found: int = 0
    emails_valid: int = 0
    emails_catch_all: int = 0
    emails_dropped: Counter = field(default_factory=Counter)
    below_score: int = 0
    exported: int = 0
    estimate: dict = field(default_factory=dict)

    def as_dict(self) -> dict:
        d = self.__dict__.copy()
        d["skipped"] = dict(self.skipped)
        d["emails_dropped"] = dict(self.emails_dropped)
        return d


class Pipeline:
    def __init__(self, cfg: Config, settings: Settings, dry_run: bool = False, fixtures_dir: Optional[str] = None,
                 csv_out: Optional[str] = None, only_icps: Optional[list[str]] = None, limit: Optional[int] = None,
                 check_websites: bool = True):
        self.cfg = cfg
        self.settings = settings
        self.dry_run = dry_run
        self.fixtures = Path(fixtures_dir) if fixtures_dir else None
        self.only_icps = set(only_icps or [])
        self.limit = limit
        self.check_websites = check_websites and not dry_run
        self.credits = CreditTracker()
        self.history = History(settings.db_path)
        self.started = datetime.now(timezone.utc)
        self.web = requests.Session()
        self.stats: dict[str, IcpStats] = {}
        self.source_status: dict[str, str] = {}
        self._build_backends(csv_out)

    # ------------------------------------------------------------------ setup
    def _build_backends(self, csv_out: Optional[str]) -> None:
        if self.fixtures:
            self.sources = {"fixtures": FixtureSource(self.fixtures / "companies.json")}
            self.people = FixturePeople(self.fixtures / "people.json", self.dry_run)
            self.hunter = FixtureHunter(self.fixtures / "hunter.json", self.dry_run)
            self.verifier = FixtureVerifier(self.fixtures / "verification.json", self.cfg, self.dry_run)
            excl = json.loads((self.fixtures / "sheet_lists.json").read_text()) if (self.fixtures / "sheet_lists.json").exists() else {}
            self.exporter = CsvExporter(self.cfg, Path(csv_out or "logs/leads_fixture.csv"), excl.get("exclude"), excl.get("suppression"))
            return
        self.sources = {}
        for name, klass in SOURCE_CLASSES.items():
            src = klass(self.cfg, self.settings, self.credits, self.dry_run)
            ok, why = src.available()
            self.source_status[name] = "enabled" if ok else f"skipped ({why})"
            if ok:
                self.sources[name] = src
        self.people = ApolloPeople(self.cfg, self.settings, self.credits, self.dry_run)
        self.hunter = Hunter(self.cfg, self.settings, self.credits, self.dry_run)
        self.verifier = get_verifier(self.cfg, self.settings, self.credits, self.dry_run)
        if csv_out:
            self.exporter = CsvExporter(self.cfg, Path(csv_out))
        else:
            self.exporter = SheetExporter(self.cfg, self.settings)

    # ------------------------------------------------------------------ run
    def run(self) -> dict:
        ok, why = self.exporter.available
        if not ok and not self.dry_run:
            raise SystemExit(f"Google Sheets export not configured: {why}. Use --dry-run or --csv-out.")
        exclude, suppression, sheet_emails, sheet_domains = ExcludeList([]), SuppressionList([]), set(), set()
        if ok:
            try:
                self.exporter.ensure_layout()
                exclude = ExcludeList(self.exporter.read_exclude())
                suppression = SuppressionList(self.exporter.read_suppression())
                sheet_emails, sheet_domains = self.exporter.existing_emails_and_domains()
            except Exception as exc:  # noqa: BLE001
                if not self.dry_run:
                    raise
                log.warning("Sheet not reachable in dry-run (%s); continuing without Exclude/Suppression lists", exc)
        self.history.import_suppression(suppression.emails)
        log.info("Sources: %s", self.source_status or list(self.sources))
        hunter_budget = self.cfg.general.get("max_hunter_fallbacks_per_run", 50)

        for icp in self.cfg.icps:
            if self.only_icps and icp.tag not in self.only_icps:
                continue
            st = self.stats[icp.tag] = IcpStats(icp.tag)
            candidates = self._discover_and_filter(icp, st, exclude, suppression, sheet_domains)
            if self.dry_run:
                st.estimate = self._estimate(len(candidates))
                continue
            leads: list[Lead] = []
            for company in candidates:
                lead, hunter_budget = self._build_lead(icp, company, st, suppression, sheet_emails, hunter_budget)
                if lead:
                    leads.append(lead)
            leads.sort(key=lambda l: l.score, reverse=True)
            st.exported = self.exporter.append_leads(icp.sheet_tab, leads)
            for l in leads:
                self.history.record_company(l.company.domain, l.company.name, icp.tag, l.company.source)
                self.history.record_contact(l.contact.email, l.company.domain, l.contact.linkedin_url, icp.tag)
            log.info("%s: exported %d leads", icp.tag, st.exported)
        return self._finish()

    # ------------------------------------------------------------------ steps
    def _discover_and_filter(self, icp: ICP, st: IcpStats, exclude: ExcludeList, suppression: SuppressionList,
                             sheet_domains: set[str]) -> list[Company]:
        seen_keys: set[str] = set()
        candidates: list[Company] = []
        cap = self.limit or self.cfg.general.get("max_companies_per_icp_per_run", 150)
        wanted = ["fixtures"] if self.fixtures else icp.sources
        for name in wanted:
            src = self.sources.get(name)
            if not src:
                continue
            for company in src.discover(icp):
                st.companies_found += 1
                key = normalise_domain(company.domain or company.website) or f"name:{company.name.lower()}"
                if key in seen_keys:
                    st.skipped["duplicate in run"] += 1
                    continue
                seen_keys.add(key)
                reason = exclusion_reason(self.cfg, company, exclude) or icp_fit_reason(icp, company)
                if reason:
                    st.skipped[reason.split(" ")[0] if reason.startswith(("headcount", "country", "stage", "amount")) else reason] += 1
                    continue
                if self.history.company_seen(company.domain, company.name) or (company.domain and company.domain in sheet_domains):
                    st.skipped["already exported (history)"] += 1
                    continue
                if suppression.blocks_domain(company.domain):
                    st.skipped["suppressed domain"] += 1
                    continue
                candidates.append(company)
                if len(candidates) >= cap:
                    log.info("%s: reached cap of %d companies", icp.tag, cap)
                    break
            if len(candidates) >= cap:
                break
        st.after_filters = len(candidates)
        log.info("%s: %d found, %d candidates after filters/dedupe. Skipped: %s", icp.tag, st.companies_found, st.after_filters, dict(st.skipped))
        return candidates

    def _contact_from_form_d(self, icp: ICP, company: Company) -> Optional[Contact]:
        for p in company.related_people:
            rels = " ".join(p.get("relationships", [])).lower()
            if p.get("first_name") and ("executive" in rels or "promoter" in rels or "director" in rels):
                title = p.get("title") or "Managing Partner"
                return Contact(first_name=p["first_name"], last_name=p["last_name"], title=title, source="sec_form_d")
        return None

    def _build_lead(self, icp: ICP, company: Company, st: IcpStats, suppression: SuppressionList,
                    sheet_emails: set[str], hunter_budget: int) -> tuple[Optional[Lead], int]:
        contact: Optional[Contact] = None
        if self.people.available:
            contact, _ = self.people.find_contact(icp, company)
        if contact is None and company.related_people:
            contact = self._contact_from_form_d(icp, company)
        if (contact is None or not contact.email) and self.hunter.available and hunter_budget > 0:
            contact, spent = self.hunter.complete(icp, company, contact)
            if spent:
                hunter_budget -= 1
        if contact is None:
            st.skipped["no decision-maker found"] += 1
            return None, hunter_budget
        st.contacts_enriched += 1
        if suppression.blocks_linkedin(contact.linkedin_url) or self.history.linkedin_seen(contact.linkedin_url):
            st.skipped["suppressed/duplicate LinkedIn"] += 1
            return None, hunter_budget

        if contact.email:
            email = contact.email.lower()
            if suppression.blocks_email(email):
                st.emails_dropped["suppressed"] += 1
                return None, hunter_budget
            if self.history.email_seen(email) or email in sheet_emails:
                st.emails_dropped["duplicate"] += 1
                return None, hunter_budget
            st.emails_found += 1
            vr = self.verifier.verify(email)
            if vr.status == "valid":
                contact.email_status = "valid"
                st.emails_valid += 1
            elif vr.status == "catch-all":
                contact.email_status = "catch-all"
                st.emails_catch_all += 1
            else:
                st.emails_dropped[vr.status] += 1
                contact.email, contact.email_status = None, vr.status
        else:
            contact.email_status = "missing"
        if not contact.email and not contact.linkedin_url:
            st.skipped["no email and no LinkedIn"] += 1
            return None, hunter_budget

        signals = detect_brand_signals(self.cfg, company, self.web) if self.check_websites else []
        score, breakdown = score_lead(self.cfg, icp, company, contact, signals)
        if score < self.cfg.general.get("min_export_score", 60):
            st.below_score += 1
            return None, hunter_budget
        return Lead(icp_tag=icp.tag, company=company, contact=contact, score=score, score_breakdown=breakdown, brand_signals=signals), hunter_budget

    def _estimate(self, n_candidates: int) -> dict:
        cr = self.cfg.credits
        hunter_cap = self.cfg.general.get("max_hunter_fallbacks_per_run", 50)
        contacts = n_candidates * cr.get("expected_contact_found_rate", 0.8)
        apollo = contacts * cr.get("apollo_people_match_per_contact", 1)
        hunter_calls = min(hunter_cap, contacts * cr.get("hunter_fallback_rate", 0.35))
        hunter = hunter_calls * max(cr.get("hunter_domain_search", 1), cr.get("hunter_email_finder", 1))
        emails = contacts * cr.get("expected_email_hit_rate", 0.7)
        verification = emails * cr.get("verification_per_email", 1)
        leads = emails * cr.get("expected_valid_rate", 0.75)
        return {"candidates": n_candidates, "contacts_to_enrich": round(contacts), "apollo_credits": round(apollo),
                "hunter_credits": round(hunter), "verification_credits": round(verification), "expected_leads": round(leads)}

    # ------------------------------------------------------------------ finish
    def _finish(self) -> dict:
        summary = {
            "started_at": self.started.isoformat(),
            "finished_at": datetime.now(timezone.utc).isoformat(),
            "dry_run": self.dry_run,
            "sources": self.source_status,
            "icps": {tag: s.as_dict() for tag, s in self.stats.items()},
            "credits_used": self.credits.summary(),
            "history": self.history.stats(),
        }
        run_id = self.history.record_run(self.started, self.dry_run, summary)
        summary["run_id"] = run_id
        Path("logs").mkdir(exist_ok=True)
        out = Path("logs") / f"run_{self.started.strftime('%Y%m%dT%H%M%SZ')}{'_dry' if self.dry_run else ''}.json"
        out.write_text(json.dumps(summary, indent=2, default=str), encoding="utf-8")
        summary["log_file"] = str(out)
        if not self.dry_run and getattr(self.exporter, "available", (False, ""))[0]:
            rows = []
            for tag, s in self.stats.items():
                rows.append([self.started.strftime("%Y-%m-%d %H:%M"), "live", tag, s.companies_found, s.after_filters,
                             s.contacts_enriched, s.emails_valid, s.emails_catch_all, s.exported,
                             json.dumps(self.credits.summary()), json.dumps({"skipped": dict(s.skipped), "dropped": dict(s.emails_dropped), "below_score": s.below_score})])
            try:
                self.exporter.append_run_log(rows)
            except Exception as exc:  # noqa: BLE001
                log.warning("Could not write Run_Log: %s", exc)
        self.history.close()
        return summary
