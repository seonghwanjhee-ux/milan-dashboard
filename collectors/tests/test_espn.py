from datetime import datetime, timedelta, timezone

from collectors.jobs.frequent import plan
from collectors.sources.espn.parse import find_event, minute, parse_summary, place, team_stats


def _p(pid, name, jersey, pos, starter=False, on=False, off=False, plays=(), goals=0, red=0):
    return {"athlete": {"id": pid, "displayName": name}, "jersey": str(jersey), "starter": starter, "subbedIn": on,
            "subbedOut": off, "formationPlace": "0", "position": {"abbreviation": pos},
            "plays": list(plays), "stats": [{"name": "totalGoals", "value": goals}, {"name": "redCards", "value": red}]}


def _sub(clock):
    return {"substitution": True, "clock": {"displayValue": clock}}


def _summary(roster, status="STATUS_FULL_TIME", completed=True):
    box = [{"team": {"id": "103"}, "statistics": [
        {"name": "possessionPct", "displayValue": "53.4"}, {"name": "totalShots", "displayValue": "12"},
        {"name": "shotsOnTarget", "displayValue": "6"}, {"name": "blockedShots", "displayValue": "3"},
        {"name": "wonCorners", "displayValue": "2"}]},
        {"team": {"id": "9"}, "statistics": [
        {"name": "possessionPct", "displayValue": "46.6"}, {"name": "totalShots", "displayValue": "15"},
        {"name": "shotsOnTarget", "displayValue": "4"}, {"name": "blockedShots", "displayValue": "4"},
        {"name": "wonCorners", "displayValue": "9"}]}]
    return {"header": {"competitions": [{"status": {"type": {"name": status, "completed": completed}}}]},
            "rosters": [{"team": {"id": "103"}, "formation": "3-4-2-1", "roster": roster}],
            "boxscore": {"teams": box}}


def test_minute():
    assert minute("71'") == 71 and minute("90'+3'") == 90 and minute(None) is None


def test_minutes_starter_sub_and_red():
    roster = [
        _p(1, "Mike Maignan", 16, "G", starter=True),
        _p(2, "Davide Bartesaghi", 33, "LM", starter=True, off=True, plays=[_sub("45'")]),
        _p(3, "Ardon Jashari", 30, "CM", on=True, plays=[_sub("45'")], goals=1),
        _p(4, "Late Sub", 7, "F", on=True, plays=[_sub("90'+2'")]),
        _p(5, "Sent Off", 5, "CD", starter=True, plays=[{"redCard": True, "clock": {"displayValue": "60'"}}], red=1),
        _p(6, "Bench Guy", 96, "G"),
    ]
    d = parse_summary(_summary(roster))
    by = {p["name"]: p for p in d["players"]}
    assert by["Mike Maignan"]["minutes"] == 90 and by["Mike Maignan"]["participation"] == "played"
    assert by["Davide Bartesaghi"]["minutes"] == 45 and by["Davide Bartesaghi"]["sub_off_minute"] == 45
    assert by["Ardon Jashari"]["minutes"] == 45 and by["Ardon Jashari"]["sub_on_minute"] == 45 and by["Ardon Jashari"]["goals"] == 1
    assert by["Late Sub"]["minutes"] == 1
    assert by["Sent Off"]["minutes"] == 60 and by["Sent Off"]["red_cards"] == 1
    assert by["Bench Guy"]["participation"] == "in squad" and by["Bench Guy"]["minutes"] == 0
    assert d["formation"] == "3-4-2-1"


def test_extra_time_and_unfinished():
    roster = [_p(1, "A", 1, "G", starter=True)]
    assert parse_summary(_summary(roster, "STATUS_FINAL_AET"))["players"][0]["minutes"] == 120
    assert parse_summary(_summary(roster, "STATUS_IN_PROGRESS", completed=False)) is None


def test_team_stats_milan_first():
    s = team_stats(_summary([]))
    assert s["possession"] == [53, 47] and s["shots"] == [12, 15] and s["corners"] == [2, 9]
    assert s["shots_off"] == [3, 7]


def test_place_lines_left_to_right():
    ps = place([{"pos": "G"}, {"pos": "CD-R"}, {"pos": "CD"}, {"pos": "CD-L"}, {"pos": "RM"}, {"pos": "LM"},
                {"pos": "CM-L"}, {"pos": "CM-R"}, {"pos": "CF-L"}, {"pos": "CF-R"}, {"pos": "F"}])
    xy = {p["pos"]: (p["x"], p["y"]) for p in ps}
    assert xy["G"] == (50.0, 88)
    assert xy["CD-L"][0] < xy["CD"][0] < xy["CD-R"][0]
    assert xy["LM"][0] < xy["CM-L"][0] < xy["CM-R"][0] < xy["RM"][0]
    assert xy["CF-L"][0] < xy["F"][0] < xy["CF-R"][0] and xy["F"][1] < xy["CM-L"][1] < xy["CD"][1]


def test_find_event_closest():
    sched = {"events": [{"id": "1", "date": "2026-11-22T17:00Z"}, {"id": "2", "date": "2026-11-26T17:45Z"}]}
    assert find_event(sched, datetime(2026, 11, 26, 17, 45, tzinfo=timezone.utc)) == "2"
    assert find_event(sched, datetime(2026, 12, 6, 19, 45, tzinfo=timezone.utc)) is None


UTC = timezone.utc
KICK = datetime(2026, 11, 30, 19, 45, tzinfo=UTC)          # KST 12/1 04:45
FRESH = {"ecb": datetime(2026, 11, 30, 21, 17, tzinfo=UTC), "wikipedia": KICK - timedelta(days=1),
         "odds": KICK - timedelta(hours=10)}


def _plan(now, milan=None, league=(), last=FRESH, espn=False):
    milan = milan if milan is not None else [{"kickoff_at": KICK.isoformat(), "result": None}]
    return plan(now, milan, list(league), last, espn, True)


def test_quiet_hour_does_nothing():
    p = _plan(KICK - timedelta(hours=8))
    assert not (p.daily or p.football_data or p.wikipedia or p.espn or p.odds)


def test_pre_match_odds_once():
    assert _plan(KICK - timedelta(hours=3)).odds
    assert not _plan(KICK - timedelta(hours=3), last={**FRESH, "odds": KICK - timedelta(hours=4)}).odds


def test_after_match_results_and_wiki():
    p = _plan(KICK + timedelta(hours=2), espn=True)
    assert p.football_data and p.wikipedia and p.espn and not p.daily
    # 결과가 들어왔으면 4시간 뒤엔 football-data 안 함, 위키백과는 3시간 간격
    done = [{"kickoff_at": KICK.isoformat(), "result": "W"}]
    p = _plan(KICK + timedelta(hours=5), milan=done, last={**FRESH, "wikipedia": KICK + timedelta(hours=3)})
    assert not p.football_data and not p.wikipedia


def test_other_league_match_updates_standings():
    p = _plan(KICK - timedelta(hours=8), league=[{"kickoff_at": (KICK - timedelta(hours=10)).isoformat()}])
    assert p.football_data and not p.wikipedia


def test_daily_once_after_6_kst():
    morning = datetime(2026, 12, 1, 21, 17, tzinfo=UTC)    # KST 12/2 06:17
    assert _plan(morning, milan=[]).daily
    assert not _plan(morning, milan=[], last={**FRESH, "ecb": morning - timedelta(minutes=5)}).daily
    assert not _plan(datetime(2026, 12, 1, 20, 17, tzinfo=UTC), milan=[], last={**FRESH, "ecb": morning - timedelta(days=1)}).daily


def test_place_follows_formation_rows():
    # 3-4-2-1: CF-L·CF-R는 가운데 F 뒤 2명 줄
    ps = place([{"pos": "G"}, {"pos": "CD"}, {"pos": "CD-L"}, {"pos": "CD-R"}, {"pos": "LM"}, {"pos": "CM-L"},
                {"pos": "CM-R"}, {"pos": "RM"}, {"pos": "CF-L"}, {"pos": "CF-R"}, {"pos": "F"}], "3-4-2-1")
    y = {p["pos"]: p["y"] for p in ps}
    assert y["CF-L"] == y["CF-R"] > y["F"] and y["LM"] == y["CM-R"] > y["CF-L"] and y["G"] == 88
    # 4-2-3-1: LM·RM 두 명이 수비형 2명 줄
    ps = place([{"pos": "G"}, {"pos": "LB"}, {"pos": "CD-L"}, {"pos": "CD-R"}, {"pos": "RB"}, {"pos": "LM"}, {"pos": "RM"},
                {"pos": "AM-L"}, {"pos": "AM"}, {"pos": "AM-R"}, {"pos": "F"}], "4-2-3-1")
    y = {p["pos"]: p["y"] for p in ps}
    assert y["LB"] > y["LM"] == y["RM"] > y["AM"] == y["AM-L"] > y["F"]
