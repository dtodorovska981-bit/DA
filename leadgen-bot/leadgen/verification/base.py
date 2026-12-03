"""Email verification providers. Normalised statuses: valid | catch-all | invalid | disposable | role | unknown."""
from __future__ import annotations

import logging
from dataclasses import dataclass

from leadgen.http import ApiError, CreditTracker, HttpClient

log = logging.getLogger(__name__)


@dataclass
class VerifyResult:
    status: str          # normalised
    raw_status: str = ""
    sub_status: str = ""


class Verifier:
    name = "verifier"

    def __init__(self, cfg, settings, credits: CreditTracker, dry_run: bool = False):
        self.cfg = cfg
        self.settings = settings
        self.dry_run = dry_run
        self.cost = cfg.credits.get("verification_per_email", 1)
        self.client = HttpClient(self.name, rate_per_minute=100, credits=credits)
        self.role_parts = {p.lower() for p in cfg.verification.get("role_local_parts", [])}

    @property
    def available(self) -> bool:  # pragma: no cover
        return False

    def is_role_based(self, email: str) -> bool:
        return email.split("@")[0].lower() in self.role_parts

    def verify(self, email: str) -> VerifyResult:
        if self.cfg.verification.get("drop_role_based", True) and self.is_role_based(email):
            return VerifyResult("role", "local", "role_based")
        if self.dry_run:
            return VerifyResult("unknown", "dry_run")
        return self._verify(email)

    def _verify(self, email: str) -> VerifyResult:  # pragma: no cover
        raise NotImplementedError

    def credits_left(self) -> str:
        return "n/a"


class ZeroBounce(Verifier):
    name = "zerobounce"
    BASE = "https://api.zerobounce.net/v2"

    @property
    def available(self) -> bool:
        return bool(self.settings.zerobounce_api_key)

    def _verify(self, email: str) -> VerifyResult:
        try:
            d = self.client.get_json(f"{self.BASE}/validate", params={"api_key": self.settings.zerobounce_api_key,
                                                                     "email": email, "ip_address": ""}, cost=self.cost)
        except ApiError as exc:
            log.warning("ZeroBounce failed for %s: %s", email, exc)
            return VerifyResult("unknown", "error")
        status, sub = (d.get("status") or "").lower(), (d.get("sub_status") or "").lower()
        if "role_based" in sub:
            return VerifyResult("role", status, sub)
        if sub == "disposable" or status == "do_not_mail" and sub in ("disposable", "toxic"):
            return VerifyResult("disposable", status, sub)
        if status == "valid":
            return VerifyResult("valid", status, sub)
        if status == "catch-all":
            return VerifyResult("catch-all", status, sub)
        if status in ("invalid", "spamtrap", "abuse", "do_not_mail"):
            return VerifyResult("invalid", status, sub)
        return VerifyResult("unknown", status, sub)

    def credits_left(self) -> str:
        try:
            return str(self.client.get_json(f"{self.BASE}/getcredits", params={"api_key": self.settings.zerobounce_api_key}).get("Credits"))
        except ApiError:
            return "n/a"


class NeverBounce(Verifier):
    name = "neverbounce"
    BASE = "https://api.neverbounce.com/v4"

    @property
    def available(self) -> bool:
        return bool(self.settings.neverbounce_api_key)

    def _verify(self, email: str) -> VerifyResult:
        try:
            d = self.client.get_json(f"{self.BASE}/single/check", params={"key": self.settings.neverbounce_api_key,
                                                                         "email": email, "address_info": 1}, cost=self.cost)
        except ApiError as exc:
            log.warning("NeverBounce failed for %s: %s", email, exc)
            return VerifyResult("unknown", "error")
        result, flags = (d.get("result") or "").lower(), [f.lower() for f in d.get("flags") or []]
        if "role_account" in flags:
            return VerifyResult("role", result, "role_account")
        if result == "disposable":
            return VerifyResult("disposable", result)
        if result == "valid":
            return VerifyResult("valid", result)
        if result == "catchall":
            return VerifyResult("catch-all", result)
        if result == "invalid":
            return VerifyResult("invalid", result)
        return VerifyResult("unknown", result)

    def credits_left(self) -> str:
        try:
            info = self.client.get_json(f"{self.BASE}/account/info", params={"key": self.settings.neverbounce_api_key})
            return str((info.get("credits_info") or {}).get("paid_credits_remaining"))
        except ApiError:
            return "n/a"


def get_verifier(cfg, settings, credits: CreditTracker, dry_run: bool = False) -> Verifier:
    provider = cfg.verification.get("provider", "zerobounce")
    return {"zerobounce": ZeroBounce, "neverbounce": NeverBounce}[provider](cfg, settings, credits, dry_run)
