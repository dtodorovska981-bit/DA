from __future__ import annotations

import logging
from datetime import date, datetime
from typing import Iterable, Optional

from leadgen.config import ICP, Config
from leadgen.http import CreditTracker
from leadgen.models import Company

log = logging.getLogger(__name__)


def parse_date(value) -> Optional[date]:
    if not value:
        return None
    if isinstance(value, date):
        return value
    s = str(value)[:10]
    for fmt in ("%Y-%m-%d", "%Y/%m/%d", "%m/%d/%Y", "%d.%m.%Y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    return None


def parse_money(value) -> Optional[float]:
    if value is None or value == "":
        return None
    if isinstance(value, (int, float)):
        return float(value)
    s = str(value).replace(",", "").replace("$", "").strip().upper()
    mult = 1.0
    if s.endswith("K"):
        mult, s = 1e3, s[:-1]
    elif s.endswith("M"):
        mult, s = 1e6, s[:-1]
    elif s.endswith("B"):
        mult, s = 1e9, s[:-1]
    try:
        return float(s) * mult
    except ValueError:
        return None


class Source:
    name = "base"

    def __init__(self, cfg: Config, settings, credits: CreditTracker, dry_run: bool = False):
        self.cfg = cfg
        self.settings = settings
        self.credits = credits
        self.dry_run = dry_run
        self.options: dict = cfg.sources.get(self.name, {})

    def available(self) -> tuple[bool, str]:
        """(enabled, reason)"""
        if not self.options.get("enabled", True):
            return False, "disabled in config"
        return True, ""

    def discover(self, icp: ICP) -> Iterable[Company]:  # pragma: no cover - interface
        raise NotImplementedError
