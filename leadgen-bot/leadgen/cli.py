"""Command-line entry point.

  python -m leadgen run                 # live run -> Google Sheet
  python -m leadgen run --dry-run       # discovery only; prints lead + credit estimates, spends no paid credits
  python -m leadgen run --fixtures tests/fixtures --csv-out logs/demo.csv   # offline demo, no keys needed
  python -m leadgen check               # which keys/sources are configured, credits left
  python -m leadgen init-sheet          # create tabs + headers in the Google Sheet
"""
from __future__ import annotations

import argparse
import logging
import sys

from rich.console import Console
from rich.table import Table

from leadgen.config import Config, Settings

console = Console()


def setup_logging(level: str) -> None:
    logging.basicConfig(level=getattr(logging, level.upper(), logging.INFO),
                        format="%(asctime)s %(levelname)-7s %(name)s: %(message)s", stream=sys.stderr)
    logging.getLogger("urllib3").setLevel(logging.WARNING)


def cmd_run(args: argparse.Namespace) -> int:
    from leadgen.pipeline import Pipeline

    cfg = Config.load(args.config)
    settings = Settings.from_env(args.env)
    setup_logging(args.log_level or settings.log_level)
    p = Pipeline(cfg, settings, dry_run=args.dry_run, fixtures_dir=args.fixtures, csv_out=args.csv_out,
                 only_icps=args.icp, limit=args.limit, check_websites=not args.no_website_check)
    summary = p.run()
    print_summary(summary, cfg)
    return 0


def print_summary(summary: dict, cfg: Config) -> None:
    mode = "DRY RUN (no paid credits spent)" if summary["dry_run"] else "LIVE RUN"
    console.rule(f"[bold]{mode}")
    if summary.get("sources"):
        console.print("Sources: " + ", ".join(f"{k}: {v}" for k, v in summary["sources"].items()))
    t = Table(title="Per ICP")
    for col in ["ICP", "Found", "Candidates", "Enriched", "Emails", "Valid", "Catch-all", "Below 60", "Exported"]:
        t.add_column(col, justify="right" if col != "ICP" else "left")
    for tag, s in summary["icps"].items():
        t.add_row(tag, str(s["companies_found"]), str(s["after_filters"]), str(s["contacts_enriched"]), str(s["emails_found"]),
                  str(s["emails_valid"]), str(s["emails_catch_all"]), str(s["below_score"]), str(s["exported"]))
    console.print(t)
    for tag, s in summary["icps"].items():
        if s["skipped"]:
            console.print(f"[dim]{tag} skipped:[/dim] " + ", ".join(f"{k}={v}" for k, v in s["skipped"].items()))
        if s["emails_dropped"]:
            console.print(f"[dim]{tag} emails dropped:[/dim] " + ", ".join(f"{k}={v}" for k, v in s["emails_dropped"].items()))
    if summary["dry_run"]:
        e = Table(title="Dry-run estimate (edit `credits:` in config.yaml to match your plans)")
        for col in ["ICP", "Candidates", "Contacts to enrich", "Apollo credits", "Hunter credits", "Verification credits", "Expected leads"]:
            e.add_column(col, justify="right" if col != "ICP" else "left")
        tot = [0] * 6
        for tag, s in summary["icps"].items():
            est = s.get("estimate") or {}
            vals = [est.get(k, 0) for k in ["candidates", "contacts_to_enrich", "apollo_credits", "hunter_credits", "verification_credits", "expected_leads"]]
            tot = [a + b for a, b in zip(tot, vals)]
            e.add_row(tag, *[str(v) for v in vals])
        e.add_row("[bold]TOTAL", *[f"[bold]{v}" for v in tot])
        console.print(e)
    c = Table(title="API calls / credits actually used this run")
    c.add_column("Provider"); c.add_column("Calls", justify="right"); c.add_column("Credits", justify="right")
    for prov, v in summary["credits_used"].items():
        c.add_row(prov, str(v["calls"]), str(v["credits"]))
    console.print(c)
    console.print(f"History: {summary['history']}  |  log: {summary.get('log_file')}")


def cmd_check(args: argparse.Namespace) -> int:
    cfg = Config.load(args.config)
    settings = Settings.from_env(args.env)
    setup_logging(args.log_level or "WARNING")
    t = Table(title="Configuration check")
    t.add_column("Item"); t.add_column("Status")
    keys = [("CRUNCHBASE_API_KEY", settings.crunchbase_api_key, "optional (ICP1/2 discovery)"),
            ("APOLLO_API_KEY", settings.apollo_api_key, "required (discovery + people)"),
            ("SEC_USER_AGENT", settings.sec_user_agent, "required for ICP3"),
            ("HUNTER_API_KEY", settings.hunter_api_key, "optional fallback"),
            ("ZEROBOUNCE_API_KEY", settings.zerobounce_api_key, "if provider=zerobounce"),
            ("NEVERBOUNCE_API_KEY", settings.neverbounce_api_key, "if provider=neverbounce"),
            ("GOOGLE_SHEET_ID", settings.google_sheet_id, "required for export"),
            ("GOOGLE_SERVICE_ACCOUNT_*", settings.google_service_account_json or settings.google_service_account_file, "required for export")]
    for name, val, note in keys:
        t.add_row(name, ("[green]set[/green]" if val else "[red]missing[/red]") + f"  [dim]{note}[/dim]")
    t.add_row("config.yaml", f"[green]OK[/green] {len(cfg.icps)} ICPs: " + ", ".join(i.tag for i in cfg.icps))
    t.add_row("verification provider", cfg.verification.get("provider", "?"))
    console.print(t)
    if args.credits:
        from leadgen.http import CreditTracker
        from leadgen.verification import get_verifier
        from leadgen.enrichment.hunter import Hunter
        v = get_verifier(cfg, settings, CreditTracker())
        if v.available:
            console.print(f"{v.name} credits left: {v.credits_left()}")
        h = Hunter(cfg, settings, CreditTracker())
        if h.available:
            console.print(f"hunter account: {h.account_credits()}")
    return 0


def cmd_init_sheet(args: argparse.Namespace) -> int:
    from leadgen.export.gsheets import SheetExporter

    cfg = Config.load(args.config)
    settings = Settings.from_env(args.env)
    setup_logging(args.log_level or "INFO")
    exp = SheetExporter(cfg, settings)
    ok, why = exp.available
    if not ok:
        console.print(f"[red]{why}[/red]")
        return 1
    exp.ensure_layout()
    console.print("[green]Sheet tabs and headers are in place.[/green]")
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="leadgen", description="ICP lead-generation bot")
    p.add_argument("--config", default="config.yaml")
    p.add_argument("--env", default=".env")
    p.add_argument("--log-level", default=None)
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run", help="run the pipeline")
    r.add_argument("--dry-run", action="store_true", help="discovery + filters only; estimate leads and credits")
    r.add_argument("--icp", action="append", help="limit to ICP tag(s)")
    r.add_argument("--limit", type=int, help="max companies per ICP (overrides config cap)")
    r.add_argument("--fixtures", help="offline mode: directory with companies.json/people.json/... (no API keys)")
    r.add_argument("--csv-out", help="write leads to this CSV instead of Google Sheets")
    r.add_argument("--no-website-check", action="store_true", help="skip homepage fetch for brand signals")
    r.set_defaults(func=cmd_run)
    c = sub.add_parser("check", help="show which keys/sources are configured")
    c.add_argument("--credits", action="store_true", help="also query remaining credits")
    c.set_defaults(func=cmd_check)
    i = sub.add_parser("init-sheet", help="create tabs and headers in the Google Sheet")
    i.set_defaults(func=cmd_init_sheet)
    return p


def main(argv: list[str] | None = None) -> None:
    args = build_parser().parse_args(argv)
    sys.exit(args.func(args))
