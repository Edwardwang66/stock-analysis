"""SEC 请求头:默认占位邮箱,可由环境变量换成真实邮箱。"""
from stock_core import sec


def test_default_user_agent_uses_placeholder(monkeypatch):
    monkeypatch.delenv("SEC_CONTACT_EMAIL", raising=False)
    assert sec.user_agent() == {"User-Agent": "stock-analysis-dashboard admin@example.com"}


def test_contact_email_overrides_placeholder(monkeypatch):
    monkeypatch.setenv("SEC_CONTACT_EMAIL", "  owner@example.org ")
    assert sec.user_agent()["User-Agent"] == "stock-analysis-dashboard owner@example.org"


def test_malformed_contact_email_falls_back(monkeypatch):
    for bad in ("", "not-an-email", "a b@example.org"):
        monkeypatch.setenv("SEC_CONTACT_EMAIL", bad)
        assert sec.user_agent()["User-Agent"].endswith("admin@example.com")
