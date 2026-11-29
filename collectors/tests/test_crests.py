from collectors.sources.football_data.crests import crest_ext, parse_teams


def test_parse_teams():
    data = {"teams": [{"id": 98, "name": "AC Milan", "shortName": "Milan", "tla": "MIL", "crest": "https://crests.football-data.org/98.png"},
                      {"id": None, "name": "x"}]}
    assert parse_teams(data) == [{"fd_team_id": 98, "name": "AC Milan", "short_name": "Milan", "tla": "MIL",
                                  "crest_source_url": "https://crests.football-data.org/98.png"}]


def test_crest_ext_keeps_original_format():
    assert crest_ext("image/svg+xml", "https://c/1.svg") == "svg"
    assert crest_ext("image/png; charset=binary", "https://c/1.png") == "png"
    assert crest_ext("application/octet-stream", "https://c/1.svg") == "svg"
    assert crest_ext("text/html", "https://c/1") is None
