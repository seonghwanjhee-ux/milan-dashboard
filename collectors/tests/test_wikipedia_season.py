from collectors.sources.wikipedia.season import _apps, _match_players, parse_season, season_title

HTML = """
<div class="mw-heading"><h3>Squad information</h3></div>
<table class="wikitable">
<tr><th>No.</th><th>Player</th><th>Nat.</th><th>Position(s)</th><th>Date of birth (age)</th><th>Signed in</th><th>Contract ends</th></tr>
<tr><th colspan="7">Goalkeepers</th></tr>
<tr><td>16</td><td>Mike Maignan ( captain )</td><td></td><td>GK</td><td>1995</td><td>2021</td><td>2031</td></tr>
<tr><th colspan="7">Forwards</th></tr>
<tr><td>9</td><td>Gonçalo Ramos</td><td></td><td>CF</td><td>2001</td><td>2026</td><td>2031</td></tr>
</table>
<div class="mw-heading"><h3>Appearances and goals</h3></div>
<table class="wikitable">
<tr><th rowspan="2">No.</th><th rowspan="2">Pos</th><th rowspan="2">Nat</th><th rowspan="2">Player</th><th colspan="2">Total</th><th colspan="2">Serie A</th><th colspan="2">Europa League</th></tr>
<tr><th>Apps</th><th>Goals</th><th>Apps</th><th>Goals</th><th>Apps</th><th>Goals</th></tr>
<tr><th colspan="10">Goalkeepers</th></tr>
<tr><td>16</td><td>GK</td><td>FRA</td><td>Mike Maignan</td><td>16</td><td>0</td><td>12</td><td>0</td><td>4</td><td>0</td></tr>
<tr><td>9</td><td>FW</td><td>POR</td><td>Gonçalo Ramos</td><td>13</td><td>3</td><td>7+2</td><td>2</td><td>0+4</td><td>1</td></tr>
</table>
<div class="mw-heading"><h3>Assists</h3></div>
<table class="wikitable">
<tr><th>Rank</th><th>No.</th><th>Pos.</th><th>Nat.</th><th>Player</th><th>Serie A</th><th>Europa League</th><th>Total</th></tr>
<tr><td rowspan="2">1</td><td>9</td><td>FW</td><td></td><td>Gonçalo Ramos</td><td>2</td><td>0</td><td>2</td></tr>
<tr><td>16</td><td>GK</td><td></td><td>Mike Maignan</td><td>1</td><td>1</td><td>2</td></tr>
<tr><th colspan="5">Totals</th><td>3</td><td>1</td><td>4</td></tr>
</table>
<div class="mw-heading"><h3>Disciplinary record</h3></div>
<table class="wikitable">
<tr><th rowspan="2">No.</th><th rowspan="2">Pos.</th><th rowspan="2">Nat.</th><th rowspan="2">Player</th><th colspan="3">Serie A</th><th colspan="3">Europa League</th><th colspan="3">Total</th></tr>
<tr><th></th><th></th><th></th><th></th><th></th><th></th><th></th><th></th><th></th></tr>
<tr><td>16</td><td>GK</td><td></td><td>Mike Maignan</td><td></td><td></td><td></td><td></td><td></td><td>1</td><td></td><td></td><td>1</td></tr>
</table>
"""


def test_season_title():
    assert season_title(2026) == "2026–27 AC Milan season"


def test_apps():
    assert _apps("7+2") == (9, 2)
    assert _apps("16") == (16, 0)
    assert _apps("") == (0, 0)


def test_parse_season():
    r = parse_season(HTML)
    assert r["squad"] == [{"shirt": 16, "name": "Mike Maignan", "group": "GK", "contract_until": 2031},
                          {"shirt": 9, "name": "Gonçalo Ramos", "group": "FW", "contract_until": 2031}]
    ramos, maignan = r["stats"]["Gonçalo Ramos"], r["stats"]["Mike Maignan"]
    assert ramos["SA"] == {"appearances": 9, "subs_on": 2, "goals": 2, "assists": 2}
    assert ramos["EL"]["appearances"] == 4 and ramos["EL"]["subs_on"] == 4
    assert maignan["EL"]["assists"] == 1          # 같은 순위로 순위 칸이 합쳐진 줄
    assert maignan["EL"]["red_cards"] == 1 and maignan["SA"]["yellow_cards"] == 0


def test_match_players_full_name_then_unique_surname():
    players = [{"id": 1, "name": "Gonçalo Ramos"}, {"id": 2, "name": "Mike Maignan"}, {"id": 3, "name": "Pietro Terracciano"},
               {"id": 4, "name": "Filippo Terracciano"}]
    ids, missing = _match_players(["Goncalo Ramos", "M. Maignan", "Terracciano", "Nobody Here"], players)
    assert ids == {"Goncalo Ramos": 1, "M. Maignan": 2}
    assert missing == ["Terracciano", "Nobody Here"]
