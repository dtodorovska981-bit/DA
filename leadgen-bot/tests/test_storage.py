from leadgen.storage import History, normalise_domain, normalise_name


def test_normalisers():
    assert normalise_domain("https://www.Acme.AI/about?x=1") == "acme.ai"
    assert normalise_domain(None) is None
    assert normalise_name("Acme Labs, Inc.") == normalise_name("ACME LABS")


def test_history_dedupe(tmp_path):
    h = History(str(tmp_path / "h.sqlite"))
    assert not h.company_seen("acme.ai", "Acme")
    h.record_company("https://acme.ai", "Acme Inc", "ICP1_Premium", "apollo")
    assert h.company_seen("www.acme.ai")
    assert h.company_seen(None, "ACME")
    h.record_contact("A@Acme.ai", "acme.ai", "https://linkedin.com/in/a/", "ICP1_Premium")
    assert h.email_seen("a@acme.ai")
    assert h.linkedin_seen("https://linkedin.com/in/a")
    assert h.stats()["contacts"] == 1


def test_keyword_matching_uses_word_boundaries():
    from leadgen.textmatch import any_keyword
    assert any_keyword("Acme AI for hospitals", ["ai"])
    assert not any_keyword("sustainable retail maintenance", ["ai"])
    assert any_keyword("vertical ai-native fintech", ["ai", "fintech"])
