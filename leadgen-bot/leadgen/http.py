"""HTTP client with per-API rate limiting, retry/backoff and credit accounting."""
from __future__ import annotations

import logging
import random
import threading
import time
from collections import defaultdict
from typing import Any, Optional

import requests

log = logging.getLogger(__name__)

RETRYABLE_STATUS = {408, 425, 429, 500, 502, 503, 504}


class RateLimiter:
    """Simple token bucket: at most `rate` calls per `per` seconds (thread-safe)."""

    def __init__(self, rate: int, per: float = 60.0):
        self.rate = max(1, rate)
        self.per = per
        self._tokens = float(self.rate)
        self._last = time.monotonic()
        self._lock = threading.Lock()

    def acquire(self) -> None:
        with self._lock:
            while True:
                now = time.monotonic()
                self._tokens = min(self.rate, self._tokens + (now - self._last) * (self.rate / self.per))
                self._last = now
                if self._tokens >= 1:
                    self._tokens -= 1
                    return
                time.sleep((1 - self._tokens) * (self.per / self.rate))


class CreditTracker:
    """Counts API credits / calls consumed per provider during a run."""

    def __init__(self) -> None:
        self.credits: dict[str, float] = defaultdict(float)
        self.calls: dict[str, int] = defaultdict(int)

    def add(self, provider: str, credits: float = 0, calls: int = 1) -> None:
        self.credits[provider] += credits
        self.calls[provider] += calls

    def summary(self) -> dict[str, dict[str, float]]:
        keys = set(self.credits) | set(self.calls)
        return {k: {"calls": self.calls[k], "credits": round(self.credits[k], 2)} for k in sorted(keys)}


class ApiError(Exception):
    def __init__(self, message: str, status: Optional[int] = None, body: str = ""):
        super().__init__(message)
        self.status = status
        self.body = body


class HttpClient:
    """requests.Session wrapper: rate limit + exponential backoff with jitter + Retry-After support."""

    def __init__(
        self,
        name: str,
        rate_per_minute: int = 60,
        max_retries: int = 5,
        timeout: float = 30.0,
        base_headers: Optional[dict[str, str]] = None,
        credits: Optional[CreditTracker] = None,
        dry_run: bool = False,
    ):
        self.name = name
        self.limiter = RateLimiter(rate_per_minute, 60.0)
        self.max_retries = max_retries
        self.timeout = timeout
        self.session = requests.Session()
        self.session.headers.update(base_headers or {})
        self.credits = credits or CreditTracker()
        self.dry_run = dry_run

    def request(self, method: str, url: str, *, cost: float = 0, **kwargs: Any) -> requests.Response:
        kwargs.setdefault("timeout", self.timeout)
        attempt = 0
        while True:
            self.limiter.acquire()
            try:
                resp = self.session.request(method, url, **kwargs)
            except (requests.ConnectionError, requests.Timeout) as exc:
                attempt += 1
                if attempt > self.max_retries:
                    raise ApiError(f"{self.name}: network error after {attempt} attempts: {exc}") from exc
                self._sleep(attempt, None)
                continue

            if resp.status_code in RETRYABLE_STATUS and attempt < self.max_retries:
                attempt += 1
                self._sleep(attempt, resp.headers.get("Retry-After"))
                continue
            if resp.status_code >= 400:
                raise ApiError(f"{self.name}: HTTP {resp.status_code} for {url}", resp.status_code, resp.text[:500])
            self.credits.add(self.name, cost)
            return resp

    def get_json(self, url: str, *, cost: float = 0, **kwargs: Any) -> Any:
        return self.request("GET", url, cost=cost, **kwargs).json()

    def post_json(self, url: str, *, cost: float = 0, **kwargs: Any) -> Any:
        return self.request("POST", url, cost=cost, **kwargs).json()

    def _sleep(self, attempt: int, retry_after: Optional[str]) -> None:
        delay = min(60.0, (2 ** attempt) + random.uniform(0, 1))
        if retry_after:
            try:
                delay = max(delay, float(retry_after))
            except ValueError:
                pass
        log.warning("%s: retrying in %.1fs (attempt %d)", self.name, delay, attempt)
        time.sleep(delay)
