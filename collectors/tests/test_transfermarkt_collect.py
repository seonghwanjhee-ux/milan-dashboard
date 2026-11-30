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


def test_changed_new_or_missing_always_picked():
    # 월요일(weekday 0)은 ID 7·14…의 차례라 1~4번은 차례가 아님
    picked = make(MV).players_needing_history(SQUAD, MONDAY)
    assert [p["name"] for p in picked] == ["changed", "no history yet", "new"]


def test_weekly_refresh_spread_over_days():
    # 화요일(weekday 1)은 ID % 7 == 1 인 선수 차례 → 바뀐 게 없는 1번도 갱신
    assert "same" in [p["name"] for p in make(MV).players_needing_history(SQUAD, TUESDAY)]
    # 일주일이면 모든 선수가 한 번씩 차례가 온다
    week = [date(2026, 11, 23 + i) for i in range(7)]
    seen = {p["player_id"] for d in week for p in make(MV).players_needing_history(SQUAD, d)}
    assert seen == {1, 2, 3, 4}
