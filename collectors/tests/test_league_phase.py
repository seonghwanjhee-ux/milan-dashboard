from collectors.sources.wikipedia.league_phase import page_title, parse_league_table

HTML = """
<table class="wikitable"><tr><th>Pos</th><th>Team</th><th>Pld</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th><th>Pts</th><th>Qualification</th></tr>
<tr><th>1</th><td>Bournemouth (X)</td><td>5</td><td>5</td><td>0</td><td>0</td><td>13</td><td>3</td><td>+10</td><th>15</th><td>Advance</td></tr>
<tr><th>2</th><td>Milan</td><td>5</td><td>3</td><td>0</td><td>2</td><td>9</td><td>8</td><td>+1</td><th>9</th></tr>
<tr><th>36</th><td>Ferencváros (E)</td><td>5</td><td>0</td><td>0</td><td>5</td><td>2</td><td>14</td><td>−12</td><th>0</th></tr>
</table>
<table class="wikitable"><tr><th>Home</th><th>Away</th></tr></table>
"""


def test_page_title_uses_en_dash():
    assert page_title("EL", 2026) == "2026–27 UEFA Europa League league phase"
    assert page_title("EL", 2099) == "2099–00 UEFA Europa League league phase"


def test_parse_league_table():
    rows = parse_league_table(HTML)
    assert [r["team_name"] for r in rows] == ["Bournemouth", "Milan", "Ferencváros"]
    assert rows[0] == {"position": 1, "team_name": "Bournemouth", "played": 5, "won": 5, "draw": 0, "lost": 0,
                       "goals_for": 13, "goals_against": 3, "points": 15}
    assert rows[2]["goals_against"] == 14 and rows[2]["points"] == 0
