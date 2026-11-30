from collectors.sources.odds.collect import implied, is_milan, same_team


def test_team_names():
    assert is_milan("AC Milan") and is_milan("Milan") and not is_milan("Inter Milan")
    assert same_team("Cagliari", "Cagliari Calcio") and same_team("Olympiacos", "Olympiacos Piraeus")
    assert not same_team("Parma", "Cagliari")


def _bm(home, draw, away, h="Cagliari", a="AC Milan"):
    return {"markets": [{"key": "h2h", "outcomes": [{"name": h, "price": home}, {"name": "Draw", "price": draw}, {"name": a, "price": away}]}]}


def test_implied_removes_margin_and_uses_milan_side():
    ev = {"home_team": "Cagliari", "away_team": "AC Milan",
          "bookmakers": [_bm(4.0, 3.6, 1.9), _bm(4.2, 3.5, 1.85), _bm(3.9, 3.7, 1.95)]}
    w, d, l, n = implied(ev)
    assert n == 3 and abs(w + d + l - 1) < 0.002
    assert w > 0.45 and l < 0.3          # 밀란(원정)이 배당이 낮으니 승 확률이 높다


def test_implied_none_for_other_teams():
    assert implied({"home_team": "Parma", "away_team": "Inter", "bookmakers": [_bm(2, 3, 4, "Parma", "Inter")]}) is None
