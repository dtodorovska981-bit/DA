"""Google Sheets export via a service account (gspread). One tab per ICP + Exclude, Suppression, Run_Log tabs."""
from __future__ import annotations

import json
import logging
from typing import Iterable

from leadgen.models import Lead

log = logging.getLogger(__name__)

SCOPES = ["https://www.googleapis.com/auth/spreadsheets"]
RUN_LOG_COLUMNS = ["Run started (UTC)", "Mode", "ICP", "Companies found", "After filters", "Contacts enriched",
                   "Emails verified (valid)", "Catch-all", "Leads exported", "Credits used", "Notes"]


class SheetExporter:
    def __init__(self, cfg, settings):
        self.cfg = cfg
        self.settings = settings
        self._sh = None

    @property
    def available(self) -> tuple[bool, str]:
        if not self.settings.google_sheet_id:
            return False, "GOOGLE_SHEET_ID not set"
        if not (self.settings.google_service_account_json or self.settings.google_service_account_file):
            return False, "GOOGLE_SERVICE_ACCOUNT_FILE / _JSON not set"
        return True, ""

    def _open(self):
        if self._sh is not None:
            return self._sh
        import gspread
        from google.oauth2.service_account import Credentials

        if self.settings.google_service_account_json:
            info = json.loads(self.settings.google_service_account_json)
            creds = Credentials.from_service_account_info(info, scopes=SCOPES)
        else:
            creds = Credentials.from_service_account_file(self.settings.google_service_account_file, scopes=SCOPES)
        gc = gspread.authorize(creds)
        self._sh = gc.open_by_key(self.settings.google_sheet_id)
        return self._sh

    def _tab(self, title: str, header: list[str] | None = None):
        import gspread
        sh = self._open()
        try:
            ws = sh.worksheet(title)
        except gspread.WorksheetNotFound:
            ws = sh.add_worksheet(title=title, rows=1000, cols=max(26, len(header or [])))
            if header:
                ws.append_row(header, value_input_option="RAW")
                ws.freeze(rows=1)
            return ws
        if header:
            first = ws.row_values(1)
            if not first:
                ws.append_row(header, value_input_option="RAW")
                ws.freeze(rows=1)
            elif [c.strip() for c in first] != header:
                log.warning("Tab '%s' header differs from config; appending by config column order.", title)
        return ws

    def ensure_layout(self) -> None:
        cols = self.cfg.columns
        for icp in self.cfg.icps:
            self._tab(icp.sheet_tab, cols)
        self._tab(self.cfg.sheets.get("exclude_tab", "Exclude"), ["Company name or domain", "Reason"])
        self._tab(self.cfg.sheets.get("suppression_tab", "Suppression"), ["Email / domain / LinkedIn URL", "Reason", "Date added"])
        self._tab(self.cfg.sheets.get("run_log_tab", "Run_Log"), RUN_LOG_COLUMNS)

    def read_column(self, tab: str) -> list[str]:
        try:
            ws = self._tab(tab)
            values = ws.col_values(1)
            return [v for v in values[1:] if v and v.strip()]
        except Exception as exc:  # noqa: BLE001
            log.warning("Could not read tab %s: %s", tab, exc)
            return []

    def read_exclude(self) -> list[str]:
        return self.read_column(self.cfg.sheets.get("exclude_tab", "Exclude"))

    def read_suppression(self) -> list[str]:
        return self.read_column(self.cfg.sheets.get("suppression_tab", "Suppression"))

    def existing_emails_and_domains(self) -> tuple[set[str], set[str]]:
        """Belt-and-braces dedupe against what is already in the sheet (in case the SQLite file was lost)."""
        cols = self.cfg.columns
        emails, domains = set(), set()
        try:
            e_idx, w_idx = cols.index("Work email"), cols.index("Website")
        except ValueError:
            return emails, domains
        for icp in self.cfg.icps:
            try:
                rows = self._tab(icp.sheet_tab).get_all_values()[1:]
            except Exception as exc:  # noqa: BLE001
                log.warning("Could not read tab %s: %s", icp.sheet_tab, exc)
                continue
            for r in rows:
                if len(r) > e_idx and r[e_idx]:
                    emails.add(r[e_idx].strip().lower())
                if len(r) > w_idx and r[w_idx]:
                    from leadgen.storage import normalise_domain
                    d = normalise_domain(r[w_idx])
                    if d:
                        domains.add(d)
        return emails, domains

    def append_leads(self, tab: str, leads: Iterable[Lead]) -> int:
        rows = [l.to_row(self.cfg.columns) for l in leads]
        if not rows:
            return 0
        ws = self._tab(tab, self.cfg.columns)
        ws.append_rows(rows, value_input_option="USER_ENTERED")
        return len(rows)

    def append_run_log(self, rows: list[list]) -> None:
        if rows:
            self._tab(self.cfg.sheets.get("run_log_tab", "Run_Log"), RUN_LOG_COLUMNS).append_rows(rows, value_input_option="RAW")
