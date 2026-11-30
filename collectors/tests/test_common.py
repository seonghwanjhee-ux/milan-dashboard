from datetime import datetime

from collectors.common.ids import normalize_name
from collectors.common.settings import KST, current_season


def test_normalize_name():
    assert normalize_name("Rafael Leão") == "rafael leao"
    assert normalize_name("  Gonçalo   RAMOS ") == "goncalo ramos"
    assert normalize_name("Tijjani Reijnders") == normalize_name("tijjani reijnders")
    assert normalize_name("N'Golo Kanté") == "n golo kante"


def test_current_season_turns_over_in_july():
    assert current_season(datetime(2026, 11, 23, tzinfo=KST)) == 2026
    assert current_season(datetime(2027, 3, 1, tzinfo=KST)) == 2026
    assert current_season(datetime(2027, 6, 30, tzinfo=KST)) == 2026
    assert current_season(datetime(2027, 7, 1, tzinfo=KST)) == 2027


def test_empty_202_is_treated_as_block(monkeypatch):
    import pytest
    import requests
    from collectors.common.http import Blocked, HttpClient

    resp = requests.Response()
    resp.status_code = 202
    resp._content = b""
    resp.url = "https://example.test/"
    h = HttpClient(delay_sec=0, max_retries=0)
    monkeypatch.setattr(h.session, "get", lambda *a, **k: resp)
    with pytest.raises(Blocked):
        h.get("https://example.test/")
