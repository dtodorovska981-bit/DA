"""Weak website / brand signal detection (no website, site-builder template, missing investor/pitch pages)."""
from __future__ import annotations

import logging

import requests

from leadgen.config import Config
from leadgen.models import Company

log = logging.getLogger(__name__)


def detect_brand_signals(cfg: Config, company: Company, session: requests.Session | None = None) -> list[str]:
    bs = cfg.brand_signals
    timeout = cfg.general.get("website_check_timeout_seconds", 8)
    headers = {"User-Agent": cfg.general.get("user_agent", "LeadGenBot/1.0")}
    url = company.website or (f"https://{company.domain}" if company.domain else None)
    if not url:
        return ["no website"]
    if not url.startswith("http"):
        url = "https://" + url
    s = session or requests.Session()
    signals: list[str] = []
    try:
        resp = s.get(url, timeout=timeout, headers=headers, allow_redirects=True)
    except requests.RequestException as exc:
        log.debug("website unreachable %s: %s", url, exc)
        return ["website unreachable"]
    if resp.status_code >= 400:
        return [f"website HTTP {resp.status_code}"]
    html = resp.text or ""
    low = html.lower()
    for marker in bs.get("site_builder_markers", []):
        if marker.lower() in low:
            signals.append(f"site builder ({marker})")
            break
    if len(html.encode("utf-8", "ignore")) < bs.get("min_homepage_html_bytes", 0):
        signals.append("thin homepage")
    expected = bs.get("expected_pages", [])
    if expected and not any(p.lower() in low for p in expected):
        # cheap second check: HEAD the first two expected paths
        found = False
        base = resp.url.rstrip("/")
        for p in expected[:2]:
            try:
                r = s.head(base + p, timeout=timeout, headers=headers, allow_redirects=True)
                if r.status_code < 400:
                    found = True
                    break
            except requests.RequestException:
                continue
        if not found:
            signals.append("no investor/pitch/press page")
    return signals
