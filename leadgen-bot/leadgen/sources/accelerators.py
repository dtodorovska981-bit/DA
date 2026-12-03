"""Accelerator alumni: Y Combinator public directory JSON + CSV drops for Techstars / Antler / EF / 500 Global."""
from __future__ import annotations

import csv
import logging
from pathlib import Path
from typing import Iterable

from leadgen.config import ICP
from leadgen.http import ApiError, HttpClient
from leadgen.models import Company
from leadgen.storage import normalise_domain
from leadgen.sources.base import Source

log = logging.getLogger(__name__)

YC_REGION_TO_ISO = {
    "United States of America": "US", "United States": "US", "United Kingdom": "GB", "Canada": "CA", "Germany": "DE",
    "Austria": "AT", "Switzerland": "CH", "Sweden": "SE", "Norway": "NO", "Denmark": "DK", "Finland": "FI",
    "Netherlands": "NL", "Belgium": "BE", "Luxembourg": "LU", "United Arab Emirates": "AE",
}


class AcceleratorSource(Source):
    name = "accelerators"

    def __init__(self, *a, **kw):
        super().__init__(*a, **kw)
        self.client = HttpClient("accelerators", rate_per_minute=60, credits=self.credits,
                                 base_headers={"User-Agent": self.cfg.general.get("user_agent", "LeadGenBot/1.0")})

    def _yc(self) -> Iterable[Company]:
        base = self.options.get("yc_api_base", "https://yc-oss.github.io/api").rstrip("/")
        for batch in self.options.get("yc_batches", []):
            slug = batch.lower().replace(" ", "-")
            try:
                companies = self.client.get_json(f"{base}/batches/{slug}.json")
            except ApiError as exc:
                log.warning("YC batch %s unavailable: %s", batch, exc)
                continue
            for c in companies:
                regions = c.get("regions") or []
                iso = next((YC_REGION_TO_ISO[r] for r in regions if r in YC_REGION_TO_ISO), None)
                tags = [t.lower() for t in (c.get("tags") or [])] + [str(c.get("industry") or "").lower(), str(c.get("subindustry") or "").lower()]
                website = c.get("website")
                yield Company(
                    name=c.get("name", ""), domain=normalise_domain(website), website=website,
                    industry=c.get("industry"), description=c.get("one_liner") or c.get("long_description"),
                    country=iso, headcount=c.get("team_size"), funding_stage="pre_seed",
                    accelerator=f"Y Combinator {batch}", keywords=tags, source="yc_directory", source_id=c.get("slug"),
                )

    def _csv(self) -> Iterable[Company]:
        d = Path(self.options.get("csv_dir", "./data/accelerators"))
        if not d.exists():
            return
        for path in sorted(d.glob("*.csv")):
            with open(path, newline="", encoding="utf-8") as fh:
                for row in csv.DictReader(fh):
                    name = (row.get("name") or "").strip()
                    if not name:
                        continue
                    website = (row.get("website") or "").strip() or None
                    acc = (row.get("accelerator") or path.stem).strip()
                    cohort = (row.get("cohort") or "").strip()
                    yield Company(
                        name=name, domain=normalise_domain(website), website=website,
                        description=row.get("description"), country=(row.get("country") or "").strip().upper() or None,
                        funding_stage="pre_seed", accelerator=f"{acc} {cohort}".strip(), source=f"csv:{path.name}",
                    )

    def discover(self, icp: ICP) -> Iterable[Company]:
        if not icp.funding.get("accelerator_alumni_qualifies"):
            return
        yield from self._yc()
        yield from self._csv()
