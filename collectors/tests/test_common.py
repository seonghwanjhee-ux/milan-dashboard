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
