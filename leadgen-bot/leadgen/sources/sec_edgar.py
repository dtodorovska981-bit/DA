"""SEC EDGAR Form D: new pooled-investment-fund filings (Fund I / Fund II) via the free full-text search API."""
from __future__ import annotations

import logging
import re
import xml.etree.ElementTree as ET
from datetime import date, timedelta
from typing import Iterable

from leadgen.config import ICP
from leadgen.http import ApiError, HttpClient
from leadgen.models import Company
from leadgen.sources.base import Source, parse_date

log = logging.getLogger(__name__)

EFTS = "https://efts.sec.gov/LATEST/search-index"
ARCHIVES = "https://www.sec.gov/Archives/edgar/data"

FUND_SUFFIX_RE = re.compile(
    r"\s*(,?\s*(L\.?P\.?|LP|LLC|L\.L\.C\.|Ltd\.?|Limited|SCSp|GmbH & Co\. KG))?\s*$", re.I)
FUND_WORD_RE = re.compile(r"\b(Fund|Partners|Capital|Ventures|Opportunities|Growth|Seed)\b.*$", re.I)


class SecEdgarSource(Source):
    name = "sec_edgar"

    def __init__(self, *a, **kw):
        super().__init__(*a, **kw)
        # SEC asks for <=10 req/s and a descriptive User-Agent with contact info.
        self.client = HttpClient("sec_edgar", rate_per_minute=300, credits=self.credits,
                                 base_headers={"User-Agent": self.settings.sec_user_agent or "LeadGenBot contact@example.com",
                                               "Accept-Encoding": "gzip, deflate"})
        self.fund_re = re.compile(self.options.get("fund_name_regex", r"Fund\s+(I|II)\b"), re.I)
        self.exclude_re = re.compile(self.options.get("exclude_fund_name_regex", r"\bIII\b"), re.I)

    def available(self) -> tuple[bool, str]:
        ok, why = super().available()
        if not ok:
            return ok, why
        if not self.settings.sec_user_agent:
            return False, "SEC_USER_AGENT not set (SEC requires a contact User-Agent)"
        return True, ""

    # --- full text search ----------------------------------------------
    def _search(self) -> Iterable[dict]:
        lookback = self.options.get("lookback_days", 90)
        start = (date.today() - timedelta(days=lookback)).isoformat()
        end = date.today().isoformat()
        page_size = self.options.get("page_size", 100)
        for page in range(self.options.get("max_pages", 5)):
            params = {"q": self.options.get("query", '"Pooled Investment Fund"'), "forms": "D",
                      "dateRange": "custom", "startdt": start, "enddt": end, "from": page * page_size}
            try:
                data = self.client.get_json(EFTS, params=params)
            except ApiError as exc:
                log.error("EDGAR full-text search failed: %s", exc)
                return
            hits = (data.get("hits") or {}).get("hits") or []
            yield from hits
            if len(hits) < page_size:
                return

    def _fetch_form_d(self, cik: str, adsh: str) -> ET.Element | None:
        folder = adsh.replace("-", "")
        url = f"{ARCHIVES}/{int(cik)}/{folder}/primary_doc.xml"
        try:
            resp = self.client.request("GET", url)
            return ET.fromstring(resp.content)
        except (ApiError, ET.ParseError) as exc:
            log.debug("Form D fetch failed %s: %s", url, exc)
            return None

    # --- parsing ---------------------------------------------------------
    @staticmethod
    def _text(root: ET.Element, path: str) -> str:
        el = root.find(path)
        return (el.text or "").strip() if el is not None and el.text else ""

    def _parse(self, root: ET.Element, hit: dict) -> Company | None:
        ns_strip = lambda tag: tag.split("}")[-1]  # noqa: E731
        # Strip namespaces so paths are simple
        for el in root.iter():
            el.tag = ns_strip(el.tag)
        issuer = root.find(".//primaryIssuer") or root.find(".//issuer")
        if issuer is None:
            return None
        fund_name = self._text(issuer, "entityName")
        if not self.fund_re.search(fund_name) or self.exclude_re.search(fund_name):
            return None
        if self._text(root, ".//offeringData/industryGroup/industryGroupType") != "Pooled Investment Fund":
            return None
        fund_type = self._text(root, ".//investmentFundInfo/investmentFundType")
        if fund_type and fund_type not in ("Venture Capital Fund", "Private Equity Fund"):
            return None
        is_amend = self._text(root, ".//typeOfFiling/newOrAmendment/isAmendment").lower() == "true"
        total = self._text(root, ".//offeringSalesAmounts/totalOfferingAmount")
        sold = self._text(root, ".//offeringSalesAmounts/totalAmountSold")
        try:
            target = float(total) if total and total.lower() != "indefinite" else None
        except ValueError:
            target = None
        country = self._text(issuer, "issuerAddress/stateOrCountry")
        us_states = len(country) == 2 and country.isalpha() and country.upper() not in ("CA", "GB", "DE", "FR", "NL", "SE", "DK", "NO", "FI", "AE", "CH", "AT", "BE", "LU")
        iso = "US" if us_states else (country or None)
        if country.upper() == "CA" and self._text(issuer, "issuerAddress/zipCode").isdigit():
            iso = "US"  # California
        people = []
        for rp in root.findall(".//relatedPersonsList/relatedPersonInfo"):
            rels = [r.text for r in rp.findall("relatedPersonRelationshipList/relationship") if r.text]
            people.append({
                "first_name": self._text(rp, "relatedPersonName/firstName"),
                "last_name": self._text(rp, "relatedPersonName/lastName"),
                "relationships": rels,
                "title": self._text(rp, "relationshipClarification"),
            })
        firm = FUND_WORD_RE.sub("", FUND_SUFFIX_RE.sub("", fund_name)).strip(" ,-") or fund_name
        adsh = hit["_id"].split(":")[0]
        notes = [f"Form D {'amendment' if is_amend else 'new'} {hit['_source'].get('file_date')}",
                 f"Sold so far: {sold}" if sold else "", f"Type: {fund_type}" if fund_type else ""]
        return Company(
            name=firm,
            fund_name=fund_name,
            industry=fund_type or "Venture Capital Fund",
            description=f"{fund_name} ({fund_type})",
            country=iso,
            funding_stage="Fund I" if re.search(r"\b(I|1|One)\b(?!I)", fund_name) else "Fund II",
            funding_amount=target,
            funding_date=parse_date(hit["_source"].get("file_date")),
            related_people=people,
            source="sec_edgar",
            source_id=adsh,
            keywords=["venture capital", "private equity", "fund"],
            notes=[n for n in notes if n],
        )

    def discover(self, icp: ICP) -> Iterable[Company]:
        seen: set[str] = set()
        for hit in self._search():
            src = hit.get("_source", {})
            names = " ".join(src.get("display_names") or [])
            if not self.fund_re.search(names) or self.exclude_re.search(names):
                continue
            ciks = src.get("ciks") or []
            if not ciks:
                continue
            if self.dry_run:
                # avoid fetching every XML in dry-run; build a light company from the hit
                adsh = hit["_id"].split(":")[0]
                fund_name = re.sub(r"\s*\(CIK.*\)", "", (src.get("display_names") or [""])[0])
                if fund_name in seen:
                    continue
                seen.add(fund_name)
                yield Company(name=FUND_WORD_RE.sub("", fund_name).strip(" ,-") or fund_name, fund_name=fund_name,
                              funding_date=parse_date(src.get("file_date")), source="sec_edgar", source_id=adsh,
                              industry="Venture Capital Fund", keywords=["venture capital"])
                continue
            root = self._fetch_form_d(ciks[0], hit["_id"].split(":")[0])
            if root is None:
                continue
            c = self._parse(root, hit)
            if c and c.fund_name not in seen:
                seen.add(c.fund_name)
                yield c
