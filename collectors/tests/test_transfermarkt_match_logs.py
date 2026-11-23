"""경기별 선수 기록: 파싱(시즌·구단 거르기)과 '새 경기가 끝났을 때만 받기' 규칙."""
from datetime import date

from collectors.sources.transfermarkt import parse as p
from collectors.sources.transfermarkt.collect import TransfermarktCollector


def game(gid, season=2026, club="5", state="played", minutes=90, start=True, goals=0, assists=0,
         yellow=0, red=False, sub_in=None, sub_out=None):
    cards = {"yellowCardNet": yellow}
    if red:
        cards["redCard"] = {"minute": 80, "minuteOvertime": 0}
    time_ = {"playedMinutes": minutes, "isStarting": start}
    if sub_in:
        time_["substitutedIn"] = {"minute": sub_in, "minuteOvertime": 0}
    if sub_out:
        time_["substitutedOut"] = {"minute": sub_out, "minuteOvertime": 0}
    return {
        "gameInformation": {"gameId": str(gid), "seasonId": season},
        "clubsInformation": {"club": {"clubId": club}},
        "statistics": {
            "generalStatistics": {"participationState": state},
            "goalStatistics": {"goalsScoredTotal": goals, "assists": assists},
            "cardStatistics": cards,
            "playingTimeStatistics": time_,
        },
    }


DATA = {"data": {"performance": [
    game(1, minutes=90, goals=1, yellow=1),
    game(2, minutes=25, start=False, sub_in=65, assists=1),
    game(3, state="in squad", minutes=None, start=False),
    game(4, minutes=80, red=True, sub_out=None),
    game(5, club="3377"),            # 대표팀 경기 → 제외
    game(6, season=2025),            # 지난 시즌 → 제외
]}}


def test_parse_filters_season_and_club():
    rows = p.parse_match_performance(DATA, 2026)
    assert [r["tm_match_id"] for r in rows] == [1, 2, 3, 4]


def test_parse_fields():
    by = {r["tm_match_id"]: r for r in p.parse_match_performance(DATA, 2026)}
    assert by[1] == {"tm_match_id": 1, "participation": "played", "started": True, "minutes": 90, "goals": 1,
                     "assists": 0, "yellow_cards": 1, "red_cards": 0, "sub_on_minute": None, "sub_off_minute": None}
    assert by[2]["started"] is False and by[2]["sub_on_minute"] == 65 and by[2]["assists"] == 1
    assert by[3]["participation"] == "in squad" and by[3]["minutes"] == 0  # 벤치: 출전시간 0
    assert by[4]["red_cards"] == 1


class FakeDb:
    def __init__(self, finished, covered):
        self.finished, self.covered, self.upserts = finished, covered, []

    def select(self, table, params=None):
        if table == "matches":
            return self.finished
        return [{"match_id": m} for m in self.covered]

    def upsert(self, table, rows, on_conflict):
        self.upserts.append(rows)


class FakeHttp:
    def __init__(self):
        self.calls = 0

    def get(self, url, headers=None):
        self.calls += 1

        class R:
            def json(self_inner):
                return DATA
        return R()


class FakeRun:
    def __init__(self):
        self.details, self.items, self.warnings = {}, 0, []

    def add(self, n=1):
        self.items += n

    def mark_partial(self, reason):
        self.warnings.append(reason)


SQUAD = [{"player_id": 7, "tm_id": "182906", "name": "A"}, {"player_id": 8, "tm_id": "1", "name": "B"}]
FINISHED = [{"id": 101, "tm_match_id": 1}, {"id": 102, "tm_match_id": 2}]
TUESDAY, MONDAY = date(2026, 11, 24), date(2026, 11, 23)


def run(covered, today):
    http, db, r = FakeHttp(), FakeDb(FINISHED, covered), FakeRun()
    TransfermarktCollector(http, db, None, 2026, r).match_logs(SQUAD, today)
    return http, db, r


def test_skips_when_every_finished_match_is_covered():
    http, db, r = run(covered=[101, 102], today=TUESDAY)
    assert http.calls == 0 and db.upserts == []


def test_fetches_everyone_when_a_match_is_missing():
    http, db, r = run(covered=[101], today=TUESDAY)
    assert http.calls == 2
    rows = db.upserts[0]
    # 우리 DB에 결과가 있는 경기(1, 2)만 저장, 나머지(3, 4)는 다음 실행으로
    assert sorted(x["match_id"] for x in rows) == [101, 102]
    assert all(x["player_id"] == 7 and x["source"] == "transfermarkt" and "xg" not in x for x in rows)
    assert r.details["match_logs_unmatched_games"] == [3, 4]


def test_monday_refreshes_even_if_covered():
    http, _, _ = run(covered=[101, 102], today=MONDAY)
    assert http.calls == 2
