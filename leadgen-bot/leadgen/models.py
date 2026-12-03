from __future__ import annotations

from dataclasses import dataclass, field, asdict
from datetime import date
from typing import Optional


@dataclass
class Company:
    name: str
    domain: Optional[str] = None
    website: Optional[str] = None
    industry: Optional[str] = None
    description: Optional[str] = None
    country: Optional[str] = None            # ISO-2
    headcount: Optional[int] = None
    funding_stage: Optional[str] = None      # seed / pre_seed / angel / fund_i ...
    funding_amount: Optional[float] = None   # USD
    funding_date: Optional[date] = None
    lead_investors: list[str] = field(default_factory=list)
    accelerator: Optional[str] = None
    source: str = ""
    source_id: Optional[str] = None
    keywords: list[str] = field(default_factory=list)
    # fund-specific
    fund_name: Optional[str] = None
    related_people: list[dict] = field(default_factory=list)  # from SEC Form D
    notes: list[str] = field(default_factory=list)

    def text_blob(self) -> str:
        parts = [self.name or "", self.industry or "", self.description or "", " ".join(self.keywords)]
        return " ".join(parts).lower()


@dataclass
class Contact:
    first_name: str = ""
    last_name: str = ""
    title: str = ""
    email: Optional[str] = None
    email_status: str = ""           # valid / catch-all / unknown / invalid / missing
    linkedin_url: Optional[str] = None
    source: str = ""
    apollo_id: Optional[str] = None


@dataclass
class Lead:
    icp_tag: str
    company: Company
    contact: Contact
    score: int = 0
    score_breakdown: dict = field(default_factory=dict)
    brand_signals: list[str] = field(default_factory=list)
    date_found: date = field(default_factory=date.today)

    def to_row(self, columns: list[str]) -> list:
        c, p = self.company, self.contact
        notes = list(c.notes)
        if self.brand_signals:
            notes.append("Brand: " + "; ".join(self.brand_signals))
        if c.accelerator:
            notes.append(f"Accelerator: {c.accelerator}")
        if c.fund_name:
            notes.append(f"Fund: {c.fund_name}")
        notes.append("Score: " + ", ".join(f"{k}+{v}" for k, v in self.score_breakdown.items() if v))
        values = {
            "Date found": self.date_found.isoformat(),
            "ICP tag": self.icp_tag,
            "Score": self.score,
            "Company": c.name,
            "Website": c.website or "",
            "Industry": c.industry or "",
            "Country": c.country or "",
            "Headcount": c.headcount if c.headcount is not None else "",
            "Funding stage": c.funding_stage or "",
            "Funding amount": int(c.funding_amount) if c.funding_amount else "",
            "Funding date": c.funding_date.isoformat() if c.funding_date else "",
            "Lead investors": ", ".join(c.lead_investors),
            "First name": p.first_name,
            "Last name": p.last_name,
            "Title": p.title,
            "Work email": p.email or "",
            "Email status": p.email_status,
            "LinkedIn URL": p.linkedin_url or "",
            "Source": " + ".join(filter(None, [c.source, p.source])),
            "Notes": " | ".join(notes),
            "Outreach status": "",
        }
        return [values.get(col, "") for col in columns]

    def to_dict(self) -> dict:
        d = asdict(self)
        d["date_found"] = self.date_found.isoformat()
        if self.company.funding_date:
            d["company"]["funding_date"] = self.company.funding_date.isoformat()
        return d
