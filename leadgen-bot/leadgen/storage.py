"""SQLite history for cross-run deduplication and run logging."""
from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable, Optional

SCHEMA = """
CREATE TABLE IF NOT EXISTS companies (
    domain TEXT PRIMARY KEY,
    name TEXT,
    icp_tag TEXT,
    first_seen TEXT,
    source TEXT
);
CREATE TABLE IF NOT EXISTS contacts (
    email TEXT PRIMARY KEY,
    domain TEXT,
    linkedin_url TEXT,
    icp_tag TEXT,
    first_seen TEXT
);
CREATE INDEX IF NOT EXISTS idx_contacts_linkedin ON contacts(linkedin_url);
CREATE TABLE IF NOT EXISTS seen_companies (
    key TEXT PRIMARY KEY,        -- normalised company name when no domain is known
    first_seen TEXT
);
CREATE TABLE IF NOT EXISTS runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    started_at TEXT,
    finished_at TEXT,
    dry_run INTEGER,
    summary_json TEXT
);
"""


def normalise_domain(domain_or_url: Optional[str]) -> Optional[str]:
    if not domain_or_url:
        return None
    d = domain_or_url.strip().lower()
    for prefix in ("https://", "http://"):
        if d.startswith(prefix):
            d = d[len(prefix):]
    d = d.split("/")[0].split("?")[0]
    if d.startswith("www."):
        d = d[4:]
    return d or None


def normalise_name(name: str) -> str:
    import re
    n = re.sub(r"[^a-z0-9]+", " ", (name or "").lower())
    n = re.sub(r"\b(inc|ltd|llc|gmbh|ag|bv|ab|oy|as|lp|l p|limited|corp|co|the)\b", " ", n)
    return " ".join(n.split())


class History:
    def __init__(self, path: str):
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(path)
        self.conn.executescript(SCHEMA)

    # ---- dedupe checks -------------------------------------------------
    def company_seen(self, domain: Optional[str], name: str = "") -> bool:
        d = normalise_domain(domain)
        if d:
            row = self.conn.execute("SELECT 1 FROM companies WHERE domain=?", (d,)).fetchone()
            if row:
                return True
        if name:
            row = self.conn.execute("SELECT 1 FROM seen_companies WHERE key=?", (normalise_name(name),)).fetchone()
            if row:
                return True
        return False

    def email_seen(self, email: Optional[str]) -> bool:
        if not email:
            return False
        return self.conn.execute("SELECT 1 FROM contacts WHERE email=?", (email.lower(),)).fetchone() is not None

    def linkedin_seen(self, url: Optional[str]) -> bool:
        if not url:
            return False
        return self.conn.execute("SELECT 1 FROM contacts WHERE linkedin_url=?", (url.lower().rstrip("/"),)).fetchone() is not None

    # ---- record --------------------------------------------------------
    def record_company(self, domain: Optional[str], name: str, icp_tag: str, source: str) -> None:
        now = datetime.now(timezone.utc).isoformat()
        d = normalise_domain(domain)
        if d:
            self.conn.execute(
                "INSERT OR IGNORE INTO companies(domain,name,icp_tag,first_seen,source) VALUES (?,?,?,?,?)",
                (d, name, icp_tag, now, source),
            )
        if name:
            self.conn.execute("INSERT OR IGNORE INTO seen_companies(key,first_seen) VALUES (?,?)", (normalise_name(name), now))
        self.conn.commit()

    def record_contact(self, email: Optional[str], domain: Optional[str], linkedin_url: Optional[str], icp_tag: str) -> None:
        if not email and not linkedin_url:
            return
        now = datetime.now(timezone.utc).isoformat()
        key = (email or f"li:{linkedin_url}").lower()
        self.conn.execute(
            "INSERT OR IGNORE INTO contacts(email,domain,linkedin_url,icp_tag,first_seen) VALUES (?,?,?,?,?)",
            (key, normalise_domain(domain), (linkedin_url or "").lower().rstrip("/") or None, icp_tag, now),
        )
        self.conn.commit()

    def record_run(self, started_at: datetime, dry_run: bool, summary: dict) -> int:
        cur = self.conn.execute(
            "INSERT INTO runs(started_at,finished_at,dry_run,summary_json) VALUES (?,?,?,?)",
            (started_at.isoformat(), datetime.now(timezone.utc).isoformat(), int(dry_run), json.dumps(summary)),
        )
        self.conn.commit()
        return int(cur.lastrowid)

    def import_suppression(self, emails: Iterable[str]) -> None:
        """Optional: mirror the sheet's suppression list locally (not required for correctness)."""
        now = datetime.now(timezone.utc).isoformat()
        for e in emails:
            self.conn.execute(
                "INSERT OR IGNORE INTO contacts(email,domain,linkedin_url,icp_tag,first_seen) VALUES (?,?,?,?,?)",
                (e.lower(), None, None, "SUPPRESSED", now),
            )
        self.conn.commit()

    def stats(self) -> dict:
        q = lambda sql: self.conn.execute(sql).fetchone()[0]  # noqa: E731
        return {"companies": q("SELECT COUNT(*) FROM companies"), "contacts": q("SELECT COUNT(*) FROM contacts"), "runs": q("SELECT COUNT(*) FROM runs")}

    def close(self) -> None:
        self.conn.close()
