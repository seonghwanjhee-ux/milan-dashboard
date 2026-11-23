"""대회별 선수 기록: 대회마다 다른 페이지를 받아 각 대회 코드로 저장."""
from collectors.sources.transfermarkt.collect import TransfermarktCollector

ICONS = ["In squad", "Appearances", "Goals", "Assists", "Yellow cards", "Second yellow cards",
         "Red cards", "Substitutions on", "Substitutions off", "Minutes played"]


def stats_page(goals: int) -> str:
    head = "<th>#</th><th>Player</th>" + "".join(f'<th><span title="{t}"></span></th>' for t in ICONS)
    cells = ["3", "3", str(goals), "0", "1", "-", "-", "-", "-", "270'"]
    body = '<td>9</td><td><a href="/a/profil/spieler/1">A</a></td>' + "".join(f"<td>{c}</td>" for c in cells)
    return f'<table class="items"><thead><tr>{head}</tr></thead><tbody><tr class="odd">{body}</tr></tbody></table>'


class Resp:
    def __init__(self, text):
        self.text = text


class FakeHttp:
    def __init__(self):
        self.urls = []

    def get(self, url, headers=None):
        self.urls.append(url)
        goals = 5 if "IT1" in url else 1
        return Resp(stats_page(goals))


class FakeDb:
    def __init__(self):
        self.upserts = []

    def upsert(self, table, rows, on_conflict):
        self.upserts.append((table, rows, on_conflict))

    def update(self, *a, **k):
        pass


class FakeIds:
    def ensure_master(self, tm_id, name):
        return 42, False


class FakeRun:
    def __init__(self):
        self.details, self.items = {}, 0

    def add(self, n=1):
        self.items += n


def test_each_competition_saved_under_its_own_code():
    http, db, run = FakeHttp(), FakeDb(), FakeRun()
    TransfermarktCollector(http, db, FakeIds(), 2026, run).season_stats({"SA": "IT1", "EL": "EL"})

    assert [u.split("/reldata/")[1] for u in http.urls] == ["IT1%262026/plus/1", "EL%262026/plus/1"]
    saved = {rows[0]["competition_code"]: rows[0] for table, rows, _ in db.upserts if table == "player_season_stats"}
    assert saved["SA"]["goals"] == 5 and saved["EL"]["goals"] == 1
    assert saved["SA"]["player_id"] == 42 and saved["SA"]["season"] == 2026
    assert run.details["season_stats"] == {"SA": 1, "EL": 1}
