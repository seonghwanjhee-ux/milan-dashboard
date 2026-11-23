from collectors.sources.football_data import parse as p
from collectors.sources.understat.check import is_available


def match(mid, home, away, status="FINISHED", score=(None, None)):
    return {
        "id": mid, "utcDate": "2026-08-23T18:45:00Z", "status": status, "matchday": 1, "stage": "REGULAR_SEASON",
        "competition": {"code": "SA", "name": "Serie A"}, "season": {"startDate": "2026-08-23"},
        "homeTeam": home, "awayTeam": away,
        "score": {"fullTime": {"home": score[0], "away": score[1]}},
    }


MILAN = {"id": 98, "name": "AC Milan", "shortName": "Milan"}
TORINO = {"id": 586, "name": "Torino FC", "shortName": "Torino"}
INTER = {"id": 108, "name": "FC Internazionale Milano", "shortName": "Inter"}


def test_away_win_is_seen_from_milan_side():
    (row,) = p.parse_matches({"matches": [match(1, TORINO, MILAN, score=(1, 2))]})
    assert row["is_home"] is False
    assert row["opponent_name"] == "Torino" and row["opponent_fd_id"] == 586
    assert (row["milan_goals"], row["opponent_goals"]) == (2, 1)
    assert row["season"] == 2026 and row["kickoff_at"] == "2026-08-23T18:45:00Z"


def test_home_and_unplayed():
    (row,) = p.parse_matches({"matches": [match(2, MILAN, INTER, status="TIMED")]})
    assert row["is_home"] is True and row["opponent_name"] == "Inter"
    assert row["milan_goals"] is None and row["opponent_goals"] is None


def test_other_teams_matches_are_ignored():
    assert p.parse_matches({"matches": [match(3, TORINO, INTER)]}) == []


def test_parse_standings():
    data = {
        "season": {"startDate": "2026-08-23", "currentMatchday": 12},
        "standings": [
            {"type": "HOME", "table": [{"position": 9}]},
            {"type": "TOTAL", "table": [{
                "position": 4, "team": MILAN, "playedGames": 12, "won": 8, "draw": 3, "lost": 1,
                "goalsFor": 20, "goalsAgainst": 9, "points": 27}]},
        ],
    }
    season, matchday, rows = p.parse_standings(data, "SA")
    assert (season, matchday) == (2026, 12)
    assert rows == [{"competition_code": "SA", "team_fd_id": 98, "team_name": "Milan", "position": 4,
                     "played": 12, "won": 8, "draw": 3, "lost": 1, "goals_for": 20, "goals_against": 9,
                     "points": 27}]


def test_understat_availability():
    assert not is_available("<p>We will come back soon</p>", 200)
    assert not is_available("AC Milan", 503)
    assert is_available("<h1>AC Milan</h1> var datesData", 200)
