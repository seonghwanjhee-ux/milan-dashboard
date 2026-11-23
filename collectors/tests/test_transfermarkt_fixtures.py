"""Transfermarkt 일정 보충: 파싱, 시간대 변환, 밀란 기준 점수."""
from datetime import date

import pytest

from collectors.sources.football_data import parse as fd
from collectors.sources.transfermarkt import parse as p
from collectors.sources.transfermarkt.collect import fixture_to_match

HEAD = ("<thead><tr><th>Matchday</th><th>Date</th><th>Time</th><th>Venue</th><th>Ranking</th>"
        '<th colspan="2">Opponent</th><th>System of play</th><th>Attendance</th><th>Result</th></tr></thead>')


def row(md, day, tm, venue, opp, result, mid):
    return (f"<tr><td>{md}</td><td>{day}</td><td>{tm}</td><td>{venue}</td><td></td>"
            f'<td><a href="/x/startseite/verein/1"><img alt="{opp} FC"/></a></td>'
            f'<td><a href="/x/startseite/verein/1">{opp}</a> (3.)</td><td></td><td></td>'
            f'<td><a href="/spielbericht/index/spielbericht/{mid}">{result}</a></td></tr>')


def box(title, rows, comp=None):
    head = f'<a href="/x/startseite/wettbewerb/{comp}/saison_id/2026">{title}</a>' if comp else title
    return f'<div class="box"><h2>{head}</h2><table>{HEAD}<tbody>{"".join(rows)}</tbody></table></div>'


HTML = (
    '<div class="box"><h2>Record 26/27</h2><table><thead><tr><th>Matches</th></tr></thead>'
    "<tbody><tr><td>4</td></tr></tbody></table></div>"
    + box("Serie A", comp="IT1", rows=[row("1", "Sun 23/08/2026", "8:45 PM", "A", "Torino", "1:2", 111)])
    + box("UEFA Europa League", comp="EL", rows=[
        row("Group Stage", "Thu 15/10/2026", "6:45 PM", "A", "Salzburg", "0:4", 222),
        row("Group Stage", "Thu 28/01/2027", "9:00 PM", "H", "Ararat-Armenia", "-:-", 333)])
    + box("Italy Cup", [row("Round of 16", "Wed 13/01/2027", "Unknown", "H", "Monza", "-:-", 444)])
)


def test_parse_fixtures_reads_competition_boxes_only():
    rows = p.parse_fixtures(HTML)
    assert [(r["competition"], r["tm_match_id"]) for r in rows] == [
        ("Serie A", 111), ("UEFA Europa League", 222), ("UEFA Europa League", 333), ("Italy Cup", 444)]
    torino = rows[0]
    assert torino["matchday"] == 1 and torino["date"] == date(2026, 8, 23) and torino["local_time"] == (20, 45)
    assert torino["opponent_name"] == "Torino" and torino["is_home"] is False
    assert (torino["home_goals"], torino["away_goals"]) == (1, 2)
    assert rows[1]["matchday"] is None and rows[1]["round_label"] == "Group Stage"
    assert rows[3]["local_time"] is None and rows[3]["home_goals"] is None
    # 대회 코드는 상자 제목 링크에서. 링크가 없으면 None
    assert [r["tm_competition_id"] for r in rows] == ["IT1", "EL", "EL", None]


def test_parse_fixtures_detects_column_change():
    broken = HTML.replace('<th colspan="2">Opponent</th>', "<th>Opponent</th>")
    with pytest.raises(p.ParseError, match="칸 수"):
        p.parse_fixtures(broken)


@pytest.mark.parametrize("text,expected", [
    ("8:45 PM", (20, 45)), ("12:30 PM", (12, 30)), ("12:00 AM", (0, 0)), ("6:00 AM", (6, 0)),
    ("18:45", (18, 45)), ("Unknown", None), ("-", None),
])
def test_parse_local_time(text, expected):
    assert p.parse_local_time(text) == expected


def by_id(mid):
    return next(f for f in p.parse_fixtures(HTML) if f["tm_match_id"] == mid)


def test_away_win_summer_time():
    m = fixture_to_match(by_id(222), "EL", "UEFA Europa League", 2026)
    # 이탈리아 10/15 18:45 (여름 시간 UTC+2) → 16:45 UTC
    assert m["kickoff_at"] == "2026-10-15T16:45:00+00:00"
    assert (m["milan_goals"], m["opponent_goals"]) == (4, 0)  # 원정 0:4 → 밀란 4골
    assert m["status"] == "FINISHED" and m["stage"] == "Group Stage" and m["matchday"] is None
    assert m["kickoff_time_tbd"] is False


def test_scheduled_winter_time():
    m = fixture_to_match(by_id(333), "EL", "UEFA Europa League", 2026)
    # 이탈리아 1/28 21:00 (겨울 시간 UTC+1) → 20:00 UTC
    assert m["kickoff_at"] == "2027-01-28T20:00:00+00:00"
    assert m["status"] == "TIMED" and m["milan_goals"] is None


def test_time_unknown_is_tbd():
    m = fixture_to_match(by_id(444), "CI", "Coppa Italia", 2026)
    assert m["kickoff_time_tbd"] is True and m["status"] == "SCHEDULED"
    assert m["kickoff_at"] == "2027-01-12T23:00:00+00:00"  # 현지 1/13 0시


def test_football_data_tbd_flag():
    base = {"id": 1, "utcDate": "2027-05-30T00:00:00Z", "competition": {"code": "SA"}, "season": {},
            "homeTeam": {"id": 98}, "awayTeam": {"id": 2, "shortName": "Udinese"}, "score": {}}
    (scheduled,) = fd.parse_matches({"matches": [{**base, "status": "SCHEDULED"}]})
    (timed,) = fd.parse_matches({"matches": [{**base, "status": "TIMED"}]})
    assert scheduled["kickoff_time_tbd"] is True and timed["kickoff_time_tbd"] is False
