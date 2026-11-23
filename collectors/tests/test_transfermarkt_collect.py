"""선수별 이력을 다시 받을 대상 고르기 (요청 수를 줄이는 규칙)."""
from datetime import date

from collectors.sources.transfermarkt.collect import TransfermarktCollector


class FakeDb:
    def __init__(self, market_values):
        self.market_values = market_values

    def select(self, table, params=None):
        assert table == "market_values"
        return self.market_values


def make(market_values):
    return TransfermarktCollector(http=None, db=FakeDb(market_values), ids=None, season=2026, run=None)


SQUAD = [
    {"player_id": 1, "name": "same", "is_new": False, "market_value_eur": 20_000_000},
    {"player_id": 2, "name": "changed", "is_new": False, "market_value_eur": 15_000_000},
    {"player_id": 3, "name": "no history yet", "is_new": False, "market_value_eur": 5_000_000},
    {"player_id": 4, "name": "new", "is_new": True, "market_value_eur": 1_000_000},
]
# DB 최신값: 정렬이 player_id, valued_on 내림차순으로 온다
MV = [
    {"player_id": 1, "value_eur": 20_000_000, "valued_on": "2026-05-29"},
    {"player_id": 1, "value_eur": 25_000_000, "valued_on": "2025-12-01"},
    {"player_id": 2, "value_eur": 12_000_000, "valued_on": "2026-05-29"},
    {"player_id": 4, "value_eur": 1_000_000, "valued_on": "2026-05-29"},
]

TUESDAY = date(2026, 11, 24)
MONDAY = date(2026, 11, 23)


def test_weekday_only_changed_new_or_missing():
    picked = make(MV).players_needing_history(SQUAD, TUESDAY)
    assert [p["name"] for p in picked] == ["changed", "no history yet", "new"]


def test_monday_refreshes_everyone():
    assert make(MV).players_needing_history(SQUAD, MONDAY) == SQUAD
