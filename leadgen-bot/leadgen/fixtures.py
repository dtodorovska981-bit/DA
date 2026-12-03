"""Offline fixtures so the whole pipeline can run (and be tested) without any API key."""
from __future__ import annotations

import csv
import json
from pathlib import Path
from typing import Iterable, Optional

from leadgen.models import Company, Contact, Lead
from leadgen.sources.base import parse_date, parse_money
from leadgen.verification.base import VerifyResult


class FixtureSource:
    name = "fixtures"

    def __init__(self, path: Path):
        self.data = json.loads(path.read_text(encoding="utf-8"))

    def available(self):
        return True, ""

    def discover(self, icp) -> Iterable[Company]:
        for raw in self.data.get(icp.tag, []):
            raw = dict(raw)
            raw["funding_date"] = parse_date(raw.get("funding_date"))
            raw["funding_amount"] = parse_money(raw.get("funding_amount"))
            yield Company(**raw)


class FixturePeople:
    available = True

    def __init__(self, path: Path, dry_run: bool = False):
        self.data = json.loads(path.read_text(encoding="utf-8"))
        self.dry_run = dry_run

    def find_contact(self, icp, company) -> tuple[Optional[Contact], int]:
        raw = self.data.get(company.domain or company.name)
        if not raw:
            return None, 0
        c = Contact(**raw)
        if self.dry_run:
            c.email = None
        return c, (0 if self.dry_run else 1)


class FixtureHunter:
    available = True

    def __init__(self, path: Path, dry_run: bool = False):
        self.data = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        self.dry_run = dry_run

    def complete(self, icp, company, contact):
        if self.dry_run:
            return contact, 0
        raw = self.data.get(company.domain or company.name)
        if raw:
            if contact is None:
                return Contact(**raw), 1
            contact.email = contact.email or raw.get("email")
            contact.email_status = "unverified" if contact.email else ""
        return contact, 1


class FixtureVerifier:
    name = "fixture_verifier"
    available = True

    def __init__(self, path: Path, cfg, dry_run: bool = False):
        self.data = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        self.role_parts = {p.lower() for p in cfg.verification.get("role_local_parts", [])}
        self.dry_run = dry_run

    def verify(self, email: str) -> VerifyResult:
        if email.split("@")[0].lower() in self.role_parts:
            return VerifyResult("role", "fixture", "role_based")
        if self.dry_run:
            return VerifyResult("unknown", "dry_run")
        return VerifyResult(self.data.get(email, "valid"), "fixture")

    def credits_left(self) -> str:
        return "fixture"


class CsvExporter:
    """Writes leads to a local CSV (one file, with the ICP tag column) instead of Google Sheets."""

    def __init__(self, cfg, path: Path, exclude: list[str] | None = None, suppression: list[str] | None = None):
        self.cfg = cfg
        self.path = path
        self._exclude = exclude or []
        self._suppression = suppression or []
        self.available = (True, "")
        self.path.parent.mkdir(parents=True, exist_ok=True)
        if not self.path.exists():
            with open(self.path, "w", newline="", encoding="utf-8") as fh:
                csv.writer(fh).writerow(cfg.columns)

    def ensure_layout(self):
        pass

    def read_exclude(self):
        return self._exclude

    def read_suppression(self):
        return self._suppression

    def existing_emails_and_domains(self):
        return set(), set()

    def append_leads(self, tab: str, leads: Iterable[Lead]) -> int:
        rows = [l.to_row(self.cfg.columns) for l in leads]
        with open(self.path, "a", newline="", encoding="utf-8") as fh:
            csv.writer(fh).writerows(rows)
        return len(rows)

    def append_run_log(self, rows):
        pass
