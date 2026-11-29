"""Transfermarkt 파서 단위 테스트. 원본 페이지 대신 같은 구조의 작은 HTML을 직접 만들어 쓴다."""
from datetime import date

import pytest

from collectors.sources.transfermarkt import parse as p
from collectors.sources.transfermarkt.collect import _dedupe


@pytest.mark.parametrize("text,expected", [
    ("€20.00M", 20_000_000),
    ("€900.0K", 900_000),
    ("€900k", 900_000),
    ("€1.20bn", 1_200_000_000),
    (" €16.40M ", 16_400_000),
    ("-", None),
    ("free transfer", None),
    ("loan transfer", None),
    (None, None),
])
def test_parse_money(text, expected):
    assert p.parse_money(text) == expected


def test_parse_date():
    assert p.parse_date("03/07/1995 (31)") == date(1995, 7, 3)
    assert p.parse_date("30/06/2031") == date(2031, 6, 30)
    assert p.parse_date("-") is None
    assert p.parse_date("") is None


@pytest.mark.parametrize("text,expected", [
    ("990'", 990), ("1.234'", 1234), ("-", 0), ("", 0), ("Not used during this season", 0), ("11", 11),
])
def test_parse_count(text, expected):
    assert p.parse_count(text) == expected


def test_height_and_position():
    assert p.parse_height_cm("1,91m") == 191
    assert p.parse_height_cm("") is None
    assert p.position_group("Centre-Back") == "DF"
    assert p.position_group("Right Winger") == "FW"
    assert p.position_group("Defensive Midfield") == "MF"
    assert p.position_group("Something new") is None


def test_absence_kind():
    assert p.absence_kind("Hamstring strain") == "injury"
    assert p.absence_kind("Red card suspension") == "suspension"
    assert p.absence_kind("Yellow card suspension") == "suspension"


SQUAD_HTML = """
<table class="items"><thead><tr>
  <th>#</th><th>Player</th><th>Date of birth/Age</th><th>Nat.</th><th>Height</th><th>Foot</th>
  <th>Joined</th><th>Signed from</th><th>Contract</th><th>Market value</th>
</tr></thead><tbody>
<tr class="odd">
  <td>9</td>
  <td><table class="inline-table">
        <tr><td class="hauptlink"><a href="/test-player/profil/spieler/12345">Test Player</a></td></tr>
        <tr><td>Centre-Forward</td></tr></table></td>
  <td>01/02/2000 (26)</td>
  <td><img title="Italy"/><img title="Brazil"/></td>
  <td>1,85m</td><td>left</td><td>01/07/2024</td><td><img title="Some Club"/></td>
  <td>30/06/2029</td><td>€35.00M</td>
</tr>
<tr class="even">
  <td>-</td>
  <td><table class="inline-table">
        <tr><td class="hauptlink"><a href="/young-guy/profil/spieler/999">Young Guy</a></td></tr>
        <tr><td>Goalkeeper</td></tr></table></td>
  <td>-</td><td></td><td></td><td></td><td>-</td><td></td><td>-</td><td>-</td>
</tr>
</tbody></table>
"""


def test_parse_squad():
    rows = p.parse_squad(SQUAD_HTML)
    assert len(rows) == 2
    first = rows[0]
    assert first == {
        "tm_id": "12345", "tm_slug": "test-player", "name": "Test Player",
        "position": "Centre-Forward", "position_group": "FW", "shirt_number": 9,
        "birth_date": date(2000, 2, 1), "nationality": "Italy", "height_cm": 185, "foot": "left",
        "joined_on": date(2024, 7, 1), "contract_until": date(2029, 6, 30), "market_value_eur": 35_000_000,
    }
    # 정보가 비어 있는 선수도 깨지지 않고 None으로
    second = rows[1]
    assert second["shirt_number"] is None and second["contract_until"] is None
    assert second["market_value_eur"] is None and second["position_group"] == "GK"


def test_parse_squad_detects_layout_change():
    changed = SQUAD_HTML.replace("<th>Contract</th>", "<th>Contract until</th>")
    with pytest.raises(p.ParseError, match="Contract"):
        p.parse_squad(changed)


def test_parse_season_stats_reads_icon_headers():
    icons = ["In squad", "Appearances", "Goals", "Assists", "Yellow cards", "Second yellow cards",
             "Red cards", "Substitutions on", "Substitutions off", "Minutes played"]
    head = "<th>#</th><th>Player</th>" + "".join(f'<th><span title="{t}"></span></th>' for t in icons)
    cells = ["12", "Not used during this season", "-", "-", "2", "-", "-", "-", "-", "-"]
    body = ('<td>9</td><td><a href="/a/profil/spieler/1">A</a></td>'
            + "".join(f"<td>{c}</td>" for c in cells))
    html = f'<table class="items"><thead><tr>{head}</tr></thead><tbody><tr class="odd">{body}</tr></tbody></table>'
    (row,) = p.parse_season_stats(html)
    assert row["squad_calls"] == 12 and row["appearances"] == 0 and row["yellow_cards"] == 2 and row["minutes"] == 0


def test_parse_market_values_keeps_last_per_date():
    data = {"list": [
        {"datum_mw": "01/01/2026", "y": 10, "verein": "A"},
        {"datum_mw": "01/01/2026", "y": 12, "verein": "A"},
        {"datum_mw": "29/05/2026", "y": 20, "verein": "AC Milan"},
        {"datum_mw": "bad", "y": 5},
    ]}
    assert p.parse_market_values(data) == [
        {"valued_on": date(2026, 1, 1), "value_eur": 12, "club_name": "A"},
        {"valued_on": date(2026, 5, 29), "value_eur": 20, "club_name": "AC Milan"},
    ]


def test_parse_transfers_skips_upcoming_and_parses_fee():
    data = {"transfers": [
        {"url": "/x/transfers/spieler/1/transfer_id/111", "dateUnformatted": "2021-07-01", "season": "21/22",
         "fee": "€16.40M", "marketValue": "€25.00M", "from": {"clubName": "Lille"}, "to": {"clubName": "AC Milan"}},
        {"url": "/x/transfers/spieler/1/transfer_id/222", "dateUnformatted": "2009-07-01", "season": "09/10",
         "fee": "free transfer", "marketValue": "-", "from": {"clubName": "A"}, "to": {"clubName": "B"}},
        {"url": "/x/transfers/spieler/1/transfer_id/333", "upcoming": True, "fee": "?", "from": {}, "to": {}},
    ]}
    rows = p.parse_transfers(data)
    assert [r["tm_transfer_id"] for r in rows] == [111, 222]
    assert rows[0]["fee_eur"] == 16_400_000 and rows[0]["market_value_eur"] == 25_000_000
    assert rows[1]["fee_text"] == "free transfer" and rows[1]["fee_eur"] is None and rows[1]["market_value_eur"] is None


def test_last_page():
    assert p.last_page("<table class='items'></table>") == 1
    pager = ('<div class="pager"><a href="/x/verletzungen/spieler/1">1</a>'
             '<a href="/x/verletzungen/spieler/1/page/2">2</a><a href="/x/verletzungen/spieler/1/page/3">3</a></div>')
    assert p.last_page(pager) == 3
    # 마지막 쪽에서도 같은 링크가 있으므로 "다음 쪽 있음"이 아니라 마지막 번호로 판단
    assert p.last_page(pager.replace('page/3">3', 'page/3" class="active">3')) == 3


def test_dedupe_keeps_last():
    rows = [{"k": 1, "v": "a"}, {"k": 2, "v": "b"}, {"k": 1, "v": "c"}]
    assert _dedupe(rows, ("k",)) == [{"k": 1, "v": "c"}, {"k": 2, "v": "b"}]


LINEUP_HTML = """
<div class="large-6 columns aufstellung-box"><div class="row">
  <div class="large-7 aufstellung-vereinsseite columns"><a title="AC Milan" href="/ac-mailand/startseite/verein/5/saison_id/2026">AC Milan</a></div>
  <div class="large-7 aufstellung-vereinsseite columns small-12 unterueberschrift formation-subtitle">Starting Line-up: 3-5-2 flat</div>
  <div class="large-7 columns small-12 aufstellung-vereinsseite"><div>
    <div class="formation-player-container" style="top: 80%; left: 40%;">
      <div class="tm-shirt-number">16</div>
      <span class="formation-number-name"><a href="/mike-maignan/profil/spieler/182906">Maignan</a></span>
    </div>
    {PLAYERS}
  </div></div>
</div></div>
<div class="large-6 columns aufstellung-box">
  <a title="Frosinone" href="/frosinone-calcio/startseite/verein/8970/saison_id/2026">Frosinone</a>
  <div>Starting Line-up: 3-4-1-2</div>
</div>
""".replace("{PLAYERS}", "".join(
    f'<div class="formation-player-container" style="top: {10 + i * 6}%; left: {i * 7}%;"><div class="tm-shirt-number">{i + 2}</div>'
    f'<span class="formation-number-name"><a href="/p{i}/profil/spieler/{1000 + i}">P{i}</a></span>'
    + ('<div class="kapitaenicon-formation"></div>' if i == 3 else "") + "</div>"
    for i in range(10)))


def test_parse_lineup_picks_milan_box():
    lu = p.parse_lineup(LINEUP_HTML)
    assert lu["formation"] == "3-5-2 flat"
    assert len(lu["players"]) == 11
    gk = lu["players"][0]
    assert gk == {"tm_id": "182906", "name": "Maignan", "shirt": 16, "x": 50.0, "y": 85.0, "captain": False}
    assert [x["captain"] for x in lu["players"]].count(True) == 1


def test_parse_lineup_away_column_without_box_class():
    # 원정 경기: 밀란 칸에는 aufstellung-box 클래스가 없다
    html = LINEUP_HTML.replace('large-6 columns aufstellung-box"><div class="row">', 'large-6 columns"><div class="row">', 1)
    assert html.count("aufstellung-box") == 1  # 남은 하나는 상대 팀 칸
    lu = p.parse_lineup(html)
    assert lu is not None and lu["formation"] == "3-5-2 flat"


def test_parse_lineup_none_when_missing():
    assert p.parse_lineup("<html><body>no lineup</body></html>") is None


def _stat_block(label, home, away):
    return (f'<div class="unterueberschrift">{label}</div><div class="sb-statistik"><ul>'
            f'<li class="sb-statistik-heim"><div><div class="sb-statistik-zahl">{home}</div></div></li>'
            f'<li class="sb-statistik-gast"><div><div class="sb-statistik-zahl">{away}</div></div></li></ul></div>')


def test_parse_match_stats():
    html = ('<div class="box"><h2>Statistics</h2><div class="unterueberschrift">Possession</div><div class="sb-st-ballbesitz"></div>'
            + _stat_block("Total shots", 12, 15) + _stat_block("Shots off target", 3, 7) + _stat_block("Corners", 6, 2)
            + _stat_block("Fouls", 9, 14) + '<div class="unterueberschrift">Stadium</div><div>San Siro</div></div>'
            + "<script>'data':[{'name':'Gast','color':'#ff0','y':47},{'name':'Heim','color':'#B50','y':53}]</script>")
    assert p.parse_match_stats(html) == {"shots": (12, 15), "shots_off": (3, 7), "corners": (6, 2), "fouls": (9, 14), "possession": (53, 47)}
    assert p.parse_match_stats("<html></html>") is None
