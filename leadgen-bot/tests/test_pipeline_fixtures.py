import csv
import os

from leadgen.config import Config, Settings
from leadgen.pipeline import Pipeline


def run(tmp_path, dry_run: bool, db_name="h.sqlite"):
    cfg = Config.load("config.yaml")
    settings = Settings(db_path=str(tmp_path / db_name))
    out = tmp_path / "leads.csv"
    cwd = os.getcwd()
    os.chdir(tmp_path)  # logs/ are written relative to cwd
    try:
        p = Pipeline(cfg, settings, dry_run=dry_run, fixtures_dir=os.path.join(cwd, "tests/fixtures"), csv_out=str(out), check_websites=False)
        summary = p.run()
    finally:
        os.chdir(cwd)
    return summary, out


def test_live_fixture_run_exports_expected_leads(tmp_path):
    summary, out = run(tmp_path, dry_run=False)
    rows = list(csv.DictReader(open(out, encoding="utf-8")))
    by_company = {r["Company"]: r for r in rows}
    # ICP1: Medivance (valid), KlimaGrid (catch-all via Hunter) exported; consulting/headcount/old round/excluded/suppressed dropped
    assert "Medivance AI" in by_company and by_company["Medivance AI"]["Email status"] == "valid"
    assert by_company["Medivance AI"]["ICP tag"] == "ICP1_Premium"
    assert by_company["KlimaGrid"]["Email status"] == "catch-all"
    assert by_company["KlimaGrid"]["Work email"] == "jonas.weber@klimagrid.de"
    for bad in ["BigCorp Consulting", "LateStage Health", "OldRound AI", "Excluded Client Ltd", "Suppressed Inc", "Wrong Region Co", "Megafund Partners"]:
        assert bad not in by_company, bad
    # ICP2: Loopwise only had a role-based email (info@) -> kept on LinkedIn but email dropped; Nordic Bits YC alumni exported
    assert by_company["Nordic Bits"]["ICP tag"] == "ICP2_Starter"
    # Medivance appears once only (cross-ICP dedupe by domain)
    assert sum(1 for r in rows if r["Company"] == "Medivance AI") == 1
    # ICP3: Harbor Ridge via SEC related person + Hunter email
    assert by_company["Harbor Ridge Ventures"]["First name"] == "Dana"
    assert by_company["Harbor Ridge Ventures"]["Email status"] == "valid"
    s1 = summary["icps"]["ICP1_Premium"]
    assert s1["skipped"]["on Exclude tab"] == 1 and s1["emails_dropped"]["suppressed"] == 1
    assert summary["icps"]["ICP2_Starter"]["emails_dropped"]["role"] == 1
    assert all(int(r["Score"]) >= 60 for r in rows)
    assert list(rows[0].keys())[-1] == "Outreach status" and rows[0]["Outreach status"] == ""


def test_second_run_is_fully_deduped(tmp_path):
    run(tmp_path, dry_run=False)
    summary, out = run(tmp_path, dry_run=False)
    assert all(s["exported"] == 0 for s in summary["icps"].values())
    assert summary["icps"]["ICP1_Premium"]["skipped"]["already exported (history)"] >= 2


def test_dry_run_spends_nothing_and_estimates(tmp_path):
    summary, out = run(tmp_path, dry_run=True)
    assert summary["dry_run"] is True
    assert all(s["exported"] == 0 for s in summary["icps"].values())
    est = summary["icps"]["ICP1_Premium"]["estimate"]
    assert est["candidates"] == 3 and est["apollo_credits"] > 0
    assert len(list(csv.reader(open(out)))) == 1  # header only
