from __future__ import annotations

import os
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import yaml
from dotenv import load_dotenv


@dataclass
class Settings:
    """Secrets and runtime settings from the environment (.env). Never hard-code keys."""
    crunchbase_api_key: str = ""
    apollo_api_key: str = ""
    sec_user_agent: str = ""
    hunter_api_key: str = ""
    zerobounce_api_key: str = ""
    neverbounce_api_key: str = ""
    google_sheet_id: str = ""
    google_service_account_file: str = ""
    google_service_account_json: str = ""
    db_path: str = "./data/leadgen.sqlite"
    log_level: str = "INFO"

    @classmethod
    def from_env(cls, env_file: str | None = ".env") -> "Settings":
        if env_file and Path(env_file).exists():
            load_dotenv(env_file, override=False)
        g = lambda k, d="": os.getenv(k, d).strip()  # noqa: E731
        return cls(
            crunchbase_api_key=g("CRUNCHBASE_API_KEY"),
            apollo_api_key=g("APOLLO_API_KEY"),
            sec_user_agent=g("SEC_USER_AGENT"),
            hunter_api_key=g("HUNTER_API_KEY"),
            zerobounce_api_key=g("ZEROBOUNCE_API_KEY"),
            neverbounce_api_key=g("NEVERBOUNCE_API_KEY"),
            google_sheet_id=g("GOOGLE_SHEET_ID"),
            google_service_account_file=g("GOOGLE_SERVICE_ACCOUNT_FILE"),
            google_service_account_json=g("GOOGLE_SERVICE_ACCOUNT_JSON"),
            db_path=g("LEADGEN_DB_PATH", "./data/leadgen.sqlite"),
            log_level=g("LOG_LEVEL", "INFO"),
        )

    def missing_for(self, names: list[str]) -> list[str]:
        return [n for n in names if not getattr(self, n)]


class ICP:
    """Thin wrapper over one ICP entry from config.yaml with convenience accessors."""

    def __init__(self, raw: dict[str, Any], regions_cfg: dict[str, Any]):
        self.raw = raw
        self.tag: str = raw["tag"]
        self.name: str = raw.get("name", self.tag)
        self.sheet_tab: str = raw.get("sheet_tab", self.tag)
        self.kind: str = raw.get("kind", "startup")
        self.sources: list[str] = raw.get("sources", [])
        self.funding: dict = raw.get("funding", {})
        self.headcount: dict = raw.get("headcount", {"min": 0, "max": 10**9})
        self.industries: dict = raw.get("industries", {})
        self.person: dict = raw.get("person", {})
        self.region_names: list[str] = raw.get("regions", [])
        self.countries: set[str] = set()
        self.apollo_locations: list[str] = []
        for r in self.region_names:
            spec = regions_cfg.get(r, {})
            self.countries.update(c.upper() for c in spec.get("countries", []))
            self.apollo_locations.extend(spec.get("apollo", []))
        self.title_regex = re.compile(self.person.get("title_regex", r"(?i)founder|ceo"))

    @property
    def priority_industries(self) -> list[str]:
        return [s.lower() for s in self.industries.get("priority", [])]

    @property
    def required_industries(self) -> list[str]:
        return [s.lower() for s in self.industries.get("required_any", [])]

    def __repr__(self) -> str:
        return f"ICP({self.tag})"


class Config:
    def __init__(self, raw: dict[str, Any], path: str):
        self.raw = raw
        self.path = path
        self.general: dict = raw.get("general", {})
        self.scoring: dict = raw.get("scoring", {})
        self.brand_signals: dict = raw.get("brand_signals", {})
        self.exclusions: dict = raw.get("exclusions", {})
        self.verification: dict = raw.get("verification", {})
        self.sources: dict = raw.get("sources", {})
        self.sheets: dict = raw.get("sheets", {})
        self.credits: dict = raw.get("credits", {})
        regions = self.general.get("regions", {})
        self.icps: list[ICP] = [ICP(i, regions) for i in raw.get("icps", [])]

    @classmethod
    def load(cls, path: str = "config.yaml") -> "Config":
        with open(path, "r", encoding="utf-8") as fh:
            raw = yaml.safe_load(fh) or {}
        cfg = cls(raw, path)
        cfg.validate()
        return cfg

    def validate(self) -> None:
        tags = [i.tag for i in self.icps]
        if len(tags) != len(set(tags)):
            raise ValueError(f"Duplicate ICP tags in {self.path}: {tags}")
        if not self.sheets.get("columns"):
            raise ValueError("sheets.columns must be defined in config.yaml")
        total = sum(v for k, v in self.scoring.items() if isinstance(v, (int, float)))
        if total != 100:
            raise ValueError(f"Scoring weights must sum to 100 (got {total})")
        if self.verification.get("provider") not in ("zerobounce", "neverbounce"):
            raise ValueError("verification.provider must be zerobounce or neverbounce")

    def icp(self, tag: str) -> ICP:
        for i in self.icps:
            if i.tag == tag:
                return i
        raise KeyError(tag)

    @property
    def columns(self) -> list[str]:
        return list(self.sheets["columns"])
