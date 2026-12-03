from datetime import date, timedelta

import pytest

from leadgen.config import Config
from leadgen.filters import ExcludeList, SuppressionList, exclusion_reason, icp_fit_reason
from leadgen.models import Company, Contact
from leadgen.scoring import score_lead


@pytest.fixture(scope="module")
def cfg():
    return Config.load("config.yaml")


def seed_company(**kw) -> Company:
    base = dict(name="Acme AI", domain="acme.ai", website="https://acme.ai", industry="Digital Health",
                description="AI for hospitals", country="US", headcount=20, funding_stage="seed",
                funding_amount=4_000_000, funding_date=date.today() - timedelta(days=150), keywords=["ai", "health"])
    base.update(kw)
    return Company(**base)


def test_perfect_icp1_lead_scores_100(cfg):
    icp = cfg.icp("ICP1_Premium")
    contact = Contact(first_name="A", last_name="B", title="CEO", email="a@acme.ai", email_status="valid", linkedin_url="https://linkedin.com/in/ab")
    score, breakdown = score_lead(cfg, icp, seed_company(), contact, ["site builder (webflow.io)"])
    assert score == 100
    assert breakdown["funding"] == 25 and breakdown["brand"] == 10


def test_catch_all_not_counted_as_verified(cfg):
    icp = cfg.icp("ICP1_Premium")
    contact = Contact(email="a@acme.ai", email_status="catch-all", linkedin_url="x")
    score, breakdown = score_lead(cfg, icp, seed_company(), contact, [])
    assert breakdown["email"] == 0
    assert score == 75


def test_accelerator_alumni_without_round_gets_funding_points(cfg):
    icp = cfg.icp("ICP2_Starter")
    c = seed_company(funding_stage=None, funding_amount=None, funding_date=None, accelerator="Y Combinator Fall 2025", headcount=4)
    score, breakdown = score_lead(cfg, icp, c, Contact(email="x@acme.ai", email_status="valid"), [])
    assert breakdown["funding"] == 25 and breakdown["funding_date"] == 20
    assert icp_fit_reason(icp, c) is None


def test_icp1_hard_filters(cfg):
    icp = cfg.icp("ICP1_Premium")
    assert icp_fit_reason(icp, seed_company()) is None
    assert "country" in icp_fit_reason(icp, seed_company(country="IN"))
    assert "amount" in icp_fit_reason(icp, seed_company(funding_amount=12_000_000))
    assert "date" in icp_fit_reason(icp, seed_company(funding_date=date.today() - timedelta(days=400)))
    assert "stage" in icp_fit_reason(icp, seed_company(funding_stage="series_a"))
    assert "priority" in icp_fit_reason(icp, seed_company(industry="Logistics", description="AI for trucks", keywords=["ai"]))
    assert "required" in icp_fit_reason(icp, seed_company(name="Acme Health", industry="Health", description="telehealth for retail clinics", keywords=[]))


def test_global_exclusions(cfg):
    assert "headcount" in exclusion_reason(cfg, seed_company(headcount=250), None)
    assert "keyword" in exclusion_reason(cfg, seed_company(name="Acme Agency"), None)
    ex = ExcludeList(["acme.ai", "Other Client GmbH"])
    assert exclusion_reason(cfg, seed_company(), ex) == "on Exclude tab"
    assert exclusion_reason(cfg, seed_company(name="Other Client", domain="oc.com", website=None), ex) == "on Exclude tab"
    assert exclusion_reason(cfg, seed_company(), None) is None


def test_suppression_list():
    s = SuppressionList(["bob@x.com", "blocked.com", "https://www.linkedin.com/in/jane/"])
    assert s.blocks_email("Bob@x.com")
    assert s.blocks_email("anyone@blocked.com")
    assert s.blocks_domain("www.blocked.com")
    assert s.blocks_linkedin("https://www.linkedin.com/in/jane")
    assert not s.blocks_email("ok@fine.com")


def test_fund_icp_filters(cfg):
    icp = cfg.icp("ICP3_FundManager")
    fund = Company(name="X Ventures", fund_name="X Ventures Fund I LP", funding_amount=40e6, funding_date=date.today() - timedelta(days=10), country="US")
    assert icp_fit_reason(icp, fund) is None
    assert "fund size" in icp_fit_reason(icp, Company(name="Y", funding_amount=500e6, funding_date=date.today()))
