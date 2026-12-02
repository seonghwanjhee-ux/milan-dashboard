"""Transfermarkt 페이지·JSON → 파이썬 dict. 네트워크·DB와 무관한 순수 함수만 둔다.

표의 칸은 순서가 아니라 제목으로 찾는다. 필요한 제목이 없으면 ParseError를 내서
사이트 구조가 바뀐 걸 바로 알 수 있게 한다.
"""
import re
from datetime import date, datetime

from bs4 import BeautifulSoup, Tag


class ParseError(Exception):
    pass


# --- 값 변환 ---------------------------------------------------------------

def parse_date(text: str | None) -> date | None:
    """'03/07/1995 (31)' · '30/06/2031' → date. 형식이 아니면 None."""
    m = re.search(r"(\d{2})/(\d{2})/(\d{4})", text or "")
    return date(int(m[3]), int(m[2]), int(m[1])) if m else None


def parse_money(text: str | None) -> int | None:
    """'€20.00M' → 20000000, '€900.0K'·'€900k' → 900000, '€1.20bn' → 1200000000. 금액이 아니면 None."""
    m = re.fullmatch(r"\s*€\s*([\d.,]+)\s*(bn|m|k|th\.?)?\s*", (text or "").lower())
    if not m:
        return None
    value = float(m[1].replace(",", ""))
    unit = {"bn": 1_000_000_000, "m": 1_000_000, "k": 1_000, "th": 1_000, "th.": 1_000}.get(m[2] or "", 1)
    return round(value * unit)


def parse_count(text: str | None) -> int:
    """기록 칸: '-'·빈칸·'Not used...'는 0, "990'" → 990, '1.234' → 1234."""
    digits = re.sub(r"[^\d]", "", text or "")
    return int(digits) if digits else 0


def parse_height_cm(text: str | None) -> int | None:
    """'1,91m' → 191"""
    m = re.search(r"(\d)[,.](\d{2})\s*m", text or "")
    return int(m[1] + m[2]) if m else None


POSITION_GROUPS = {
    "goalkeeper": "GK",
    "centre-back": "DF", "left-back": "DF", "right-back": "DF", "defender": "DF",
    "defensive midfield": "MF", "central midfield": "MF", "attacking midfield": "MF",
    "left midfield": "MF", "right midfield": "MF", "midfield": "MF",
    "left winger": "FW", "right winger": "FW", "centre-forward": "FW",
    "second striker": "FW", "attack": "FW",
}


def position_group(position: str | None) -> str | None:
    return POSITION_GROUPS.get((position or "").strip().lower())


def absence_kind(reason: str) -> str:
    """부상·징계가 한 표에 섞여 있어서 사유 문구로 구분한다."""
    r = reason.lower()
    return "suspension" if ("suspen" in r or "card" in r) else "injury"


# --- 표 공통 ---------------------------------------------------------------

try:  # lxml이 빠르지만, 아이폰(a-Shell)처럼 설치가 안 되는 곳에서는 파이썬 내장 파서로 (테스트 전부 통과 확인)
    import lxml  # noqa: F401
    _PARSER = "lxml"
except ImportError:
    _PARSER = "html.parser"


def _soup(html: str) -> BeautifulSoup:
    return BeautifulSoup(html, _PARSER)


def _header_index(table: Tag, required: list[str]) -> dict[str, int]:
    """thead 제목 → 칸 번호. 아이콘 제목은 span/title 속성에 들어 있다."""
    names = []
    for th in table.select("thead th"):
        icon = th.select_one("[title]")
        text = th.get_text(" ", strip=True)
        names.append((icon.get("title") if icon and not text else text) or "")
    index = {n: i for i, n in enumerate(names)}
    missing = [r for r in required if r not in index]
    if missing:
        raise ParseError(f"표 제목 없음: {missing} (현재 제목: {names})")
    return index


def _rows(table: Tag) -> list[list[Tag]]:
    return [tr.find_all("td", recursive=False) for tr in table.select("tbody > tr.odd, tbody > tr.even")]


def _tm_id(cell: Tag) -> str | None:
    a = cell.select_one("a[href*='/spieler/']")
    m = re.search(r"/spieler/(\d+)", a["href"]) if a else None
    return m[1] if m else None


def _tm_slug(cell: Tag) -> str | None:
    """'/mike-maignan/profil/spieler/182906' → 'mike-maignan'"""
    a = cell.select_one("a[href*='/spieler/']")
    m = re.match(r"/([^/]+)/", a["href"]) if a else None
    return m[1] if m else None


def _player_name(cell: Tag) -> str:
    a = cell.select_one("td.hauptlink a[href*='/spieler/']") or cell.select_one("a[href*='/spieler/']")
    if not a:
        raise ParseError("선수 이름 링크 없음")
    return a.get_text(" ", strip=True)


def _player_position(cell: Tag) -> str | None:
    rows = cell.select("table.inline-table tr")
    return rows[1].get_text(" ", strip=True) if len(rows) > 1 else None


def _items_table(soup: BeautifulSoup) -> Tag:
    table = soup.select_one("table.items")
    if table is None:
        raise ParseError("table.items 없음")
    return table


# --- 페이지별 파서 -----------------------------------------------------------

def parse_squad(html: str) -> list[dict]:
    """스쿼드 상세(/kader/.../plus/1)."""
    table = _items_table(_soup(html))
    col = _header_index(table, ["#", "Player", "Date of birth/Age", "Nat.", "Height", "Foot",
                                "Joined", "Contract", "Market value"])
    out = []
    for tds in _rows(table):
        if len(tds) < len(col):
            continue
        tm_id = _tm_id(tds[col["Player"]])
        if not tm_id:
            continue
        nat = [img.get("title") for img in tds[col["Nat."]].select("img[title]")]
        number = tds[col["#"]].get_text(strip=True)
        position = _player_position(tds[col["Player"]])
        out.append({
            "tm_id": tm_id,
            "tm_slug": _tm_slug(tds[col["Player"]]),
            "name": _player_name(tds[col["Player"]]),
            "position": position,
            "position_group": position_group(position),
            "shirt_number": int(number) if number.isdigit() else None,
            "birth_date": parse_date(tds[col["Date of birth/Age"]].get_text()),
            "nationality": nat[0] if nat else None,
            "height_cm": parse_height_cm(tds[col["Height"]].get_text()),
            "foot": tds[col["Foot"]].get_text(strip=True) or None,
            "joined_on": parse_date(tds[col["Joined"]].get_text()),
            "contract_until": parse_date(tds[col["Contract"]].get_text()),
            "market_value_eur": parse_money(tds[col["Market value"]].get_text(strip=True)),
        })
    if not out:
        raise ParseError("스쿼드 선수 0명")
    return out


def parse_current_absences(html: str) -> list[dict]:
    """현재 부상·징계자(/sperrenundverletzungen/). 결장자가 없으면 빈 목록."""
    soup = _soup(html)
    table = soup.select_one("table.items")
    if table is None:
        return []
    col = _header_index(table, ["Player", "Reason", "since", "Expected return", "Missed matches"])
    out = []
    for tds in _rows(table):
        tm_id = _tm_id(tds[col["Player"]])
        if not tm_id:
            continue
        reason = tds[col["Reason"]].get_text(" ", strip=True)
        started = parse_date(tds[col["since"]].get_text())
        if not started:
            continue
        out.append({
            "tm_id": tm_id,
            "name": _player_name(tds[col["Player"]]),
            "kind": absence_kind(reason),
            "reason": reason,
            "started_on": started,
            "until_on": parse_date(tds[col["Expected return"]].get_text()),
            "games_missed": parse_count(tds[col["Missed matches"]].get_text()),
        })
    return out


def parse_season_stats(html: str) -> list[dict]:
    """팀 선수 기록(/leistungsdaten/.../reldata/IT1&{season}/plus/1)."""
    table = _items_table(_soup(html))
    fields = {
        "In squad": "squad_calls", "Appearances": "appearances", "Goals": "goals", "Assists": "assists",
        "Yellow cards": "yellow_cards", "Second yellow cards": "second_yellow_cards", "Red cards": "red_cards",
        "Substitutions on": "subs_on", "Substitutions off": "subs_off", "Minutes played": "minutes",
    }
    col = _header_index(table, ["Player", *fields])
    out = []
    for tds in _rows(table):
        if len(tds) < len(col):
            continue
        tm_id = _tm_id(tds[col["Player"]])
        if not tm_id:
            continue
        row = {"tm_id": tm_id, "name": _player_name(tds[col["Player"]])}
        for header, key in fields.items():
            row[key] = parse_count(tds[col[header]].get_text(" ", strip=True))
        out.append(row)
    return out


def parse_injury_history(html: str) -> list[dict]:
    """선수 부상 이력(/verletzungen/spieler/{id})."""
    soup = _soup(html)
    table = soup.select_one("table.items")
    if table is None:
        return []
    col = _header_index(table, ["Season", "Injury", "from", "until", "Games missed"])
    out = []
    for tr in table.select("tbody > tr"):
        tds = tr.find_all("td", recursive=False)
        if len(tds) < len(col):
            continue
        started = parse_date(tds[col["from"]].get_text())
        if not started:
            continue
        reason = tds[col["Injury"]].get_text(" ", strip=True)
        out.append({
            "kind": absence_kind(reason),
            "reason": reason,
            "started_on": started,
            "until_on": parse_date(tds[col["until"]].get_text()),
            "games_missed": parse_count(tds[col["Games missed"]].get_text()),
        })
    return out


# 일정 페이지 대회 상자 제목 → (우리 코드, 표시 이름)
COMPETITIONS = {
    "Serie A": ("SA", "Serie A"),
    "UEFA Champions League": ("CL", "UEFA Champions League"),
    "UEFA Europa League": ("EL", "UEFA Europa League"),
    "UEFA Conference League": ("UCL3", "UEFA Conference League"),
    "Italy Cup": ("CI", "Coppa Italia"),
    "Coppa Italia": ("CI", "Coppa Italia"),
    "Supercoppa Italiana": ("SCI", "Supercoppa Italiana"),
    "Italy Super Cup": ("SCI", "Supercoppa Italiana"),
}
FIXTURE_HEADERS = ["Matchday", "Date", "Time", "Venue", "Opponent", "Result"]


def _expanded_header_index(table: Tag, required: list[str]) -> tuple[dict[str, int], int]:
    """colspan을 펼친 제목 → 칸 번호 (여러 칸이면 마지막 칸). (색인, 전체 칸 수)"""
    names: list[str] = []
    for th in table.select("thead th"):
        names += [th.get_text(" ", strip=True)] * int(th.get("colspan") or 1)
    index = {n: i for i, n in enumerate(names)}
    missing = [r for r in required if r not in index]
    if missing:
        raise ParseError(f"일정 표 제목 없음: {missing} (현재 제목: {names})")
    return index, len(names)


def parse_local_time(text: str) -> tuple[int, int] | None:
    """'8:45 PM' → (20, 45). 'Unknown'·'-' → None."""
    m = re.fullmatch(r"\s*(\d{1,2}):(\d{2})\s*([AP]M)?\s*", text or "", re.I)
    if not m:
        return None
    hour, minute, ampm = int(m[1]), int(m[2]), (m[3] or "").upper()
    if ampm == "PM" and hour != 12:
        hour += 12
    elif ampm == "AM" and hour == 12:
        hour = 0
    return hour, minute


def parse_fixtures(html: str) -> list[dict]:
    """클럽 일정(/spielplan/verein/{id}/saison_id/{season}) → 대회별 경기.

    시각은 이탈리아 현지 시간 그대로(local_time), 결과는 홈:원정 순서.
    """
    out = []
    for box in _soup(html).select("div.box"):
        headline = box.select_one("h2")
        table = box.select_one("table")
        if not headline or not table:
            continue
        heads = [th.get_text(" ", strip=True) for th in table.select("thead th")]
        if not all(h in heads for h in ("Matchday", "Date", "Result")):
            continue  # 기록 요약·순위표 같은 다른 상자
        competition = headline.get_text(" ", strip=True)
        # 제목 링크 '/serie-a/startseite/wettbewerb/IT1/...' → 'IT1' (대회별 기록 페이지에 씀)
        comp_link = headline.select_one("a[href*='/wettbewerb/']")
        comp_m = re.search(r"/wettbewerb/([^/]+)", comp_link["href"]) if comp_link else None
        col, width = _expanded_header_index(table, FIXTURE_HEADERS)
        for tr in table.select("tbody > tr"):
            tds = tr.find_all("td", recursive=False)
            if len(tds) != width:
                if len(tds) > 1:
                    raise ParseError(f"일정 표 칸 수 {len(tds)} ≠ 제목 칸 수 {width} ({competition})")
                continue
            link = tr.select_one("a[href*='/spielbericht/']")
            m = re.search(r"/spielbericht/(\d+)", link["href"]) if link else None
            day = parse_date(tds[col["Date"]].get_text())
            if not m or not day:
                continue
            result = re.fullmatch(r"\s*(\d+):(\d+)\s*", tds[col["Result"]].get_text(" ", strip=True))
            opponent = tds[col["Opponent"]].select_one("a")
            round_label = tds[col["Matchday"]].get_text(" ", strip=True)
            out.append({
                "competition": competition,
                "tm_competition_id": comp_m[1] if comp_m else None,
                "tm_match_id": int(m[1]),
                "round_label": round_label,
                "matchday": int(round_label) if round_label.isdigit() else None,
                "date": day,
                "local_time": parse_local_time(tds[col["Time"]].get_text(" ", strip=True)),
                "is_home": tds[col["Venue"]].get_text(strip=True) == "H",
                "opponent_name": (opponent.get_text(strip=True) if opponent else None)
                                 or tds[col["Opponent"]].get_text(" ", strip=True),
                "home_goals": int(result[1]) if result else None,
                "away_goals": int(result[2]) if result else None,
            })
    return out


def parse_match_performance(data: dict, season: int, club_id: str = "5") -> list[dict]:
    """/ceapi/performance-game/{선수} JSON → 이번 시즌 밀란 경기 기록.

    응답에는 커리어 전체·대표팀 경기가 섞여 있어 시즌과 구단으로 거른다.
    """
    out = []
    for p in (data.get("data") or {}).get("performance", []):
        game, clubs, st = p.get("gameInformation") or {}, p.get("clubsInformation") or {}, p.get("statistics") or {}
        if game.get("seasonId") != season or str((clubs.get("club") or {}).get("clubId")) != club_id:
            continue
        general = st.get("generalStatistics") or {}
        goals = st.get("goalStatistics") or {}
        cards = st.get("cardStatistics") or {}
        time_ = st.get("playingTimeStatistics") or {}
        sub_on, sub_off = time_.get("substitutedIn") or {}, time_.get("substitutedOut") or {}
        out.append({
            "tm_match_id": int(game["gameId"]),
            "participation": general.get("participationState"),
            "started": bool(time_.get("isStarting")),
            "minutes": time_.get("playedMinutes") or 0,
            "goals": goals.get("goalsScoredTotal") or 0,
            "assists": goals.get("assists") or 0,
            "yellow_cards": cards.get("yellowCardNet") or 0,
            "red_cards": 1 if cards.get("redCard") else 0,
            "sub_on_minute": sub_on.get("minute"),
            "sub_off_minute": sub_off.get("minute"),
        })
    return out


def last_page(html: str) -> int:
    """쪽 번호 링크('/page/3')에서 가장 큰 번호. 쪽 나눔이 없으면 1."""
    pages = [int(m[1]) for a in _soup(html).select("div.pager a[href], ul.tm-pagination a[href]")
             if (m := re.search(r"/page/(\d+)", a["href"]))]
    return max(pages, default=1)


def parse_market_values(data: dict) -> list[dict]:
    """/ceapi/marketValueDevelopment/graph/{id} JSON."""
    out = {}
    for p in data.get("list", []):
        d = parse_date(p.get("datum_mw"))
        if d and p.get("y") is not None:
            out[d] = {"valued_on": d, "value_eur": int(p["y"]), "club_name": p.get("verein") or None}
    return list(out.values())  # 같은 날짜가 두 번 오면 마지막 값


def parse_transfers(data: dict) -> list[dict]:
    """/ceapi/transferHistory/list/{id} JSON. 예정된(미래) 이적은 제외."""
    out = []
    for t in data.get("transfers", []):
        if t.get("upcoming") or t.get("futureTransfer"):
            continue
        m = re.search(r"/transfer_id/(\d+)", t.get("url") or "")
        if not m:
            continue
        d = t.get("dateUnformatted")
        fee = (t.get("fee") or "").strip()
        out.append({
            "tm_transfer_id": int(m[1]),
            "transfer_date": datetime.strptime(d, "%Y-%m-%d").date() if d else parse_date(t.get("date")),
            "season_label": t.get("season") or None,
            "from_club": (t.get("from") or {}).get("clubName"),
            "to_club": (t.get("to") or {}).get("clubName"),
            "fee_text": fee if fee and fee != "-" else None,
            "fee_eur": parse_money(fee),
            "market_value_eur": parse_money(t.get("marketValue")),
        })
    return out


_POS_RE = re.compile(r"top:\s*([\d.]+)%;\s*left:\s*([\d.]+)%")
_FORMATION_RE = re.compile(r"Starting Line-up:\s*(.+)")


def parse_lineup(html: str, club_id: str = "5") -> dict | None:
    """경기 페이지(spielbericht/index) → 그 팀 선발 포메이션과 선수 위치.

    TM 경기장 그림은 선수 칸의 왼쪽 위 모서리를 %로 준다(공격 방향이 위, 골키퍼가 아래).
    칸 가운데를 쓰려고 x는 +10, y는 +5 한다. 라인업이 아직 없으면 None.
    """
    soup = _soup(html)
    # 팀별 칸: 홈팀 칸에만 aufstellung-box 클래스가 붙어서, 경기장 그림이 든 large-6 칸으로 찾는다
    boxes = [d for d in soup.select("div.large-6") if d.select_one(".formation-player-container")]
    for box in boxes:
        team = box.select_one("a[href*='/startseite/verein/']")
        if not team or f"/verein/{club_id}/" not in (team.get("href") or "") + "/":
            continue
        label = box.find(string=_FORMATION_RE)
        formation = _FORMATION_RE.search(label).group(1).strip() if label else None
        players = []
        for c in box.select(".formation-player-container"):
            m = _POS_RE.search(c.get("style") or "")
            link = c.select_one(".formation-number-name a")
            if not m or not link:
                continue
            shirt = c.select_one(".tm-shirt-number")
            num = shirt.get_text(strip=True) if shirt else ""
            players.append({
                "tm_id": _tm_id(c.select_one(".formation-number-name")),
                "name": link.get_text(strip=True),
                "shirt": int(num) if num.isdigit() else None,
                "x": round(min(100.0, float(m.group(2)) + 10), 1),
                "y": round(min(100.0, float(m.group(1)) + 5), 1),
                "captain": c.select_one(".kapitaenicon-formation") is not None,
            })
        return {"formation": formation, "players": players} if len(players) >= 7 else None
    return None


_STAT_KEYS = {
    "total shots": "shots", "shots off target": "shots_off", "shots saved": "saves", "corners": "corners",
    "free kicks": "free_kicks", "fouls": "fouls", "offsides": "offsides",
}
_POSSESSION_RE = re.compile(r"'name':'(Heim|Gast)'[^}]*?'y':(\d+)")


def parse_match_stats(html: str) -> dict[str, tuple[int, int]] | None:
    """경기 통계 페이지 → {"shots": (홈, 원정), ..., "possession": (홈, 원정)}. 통계가 없으면 None.

    점유율은 그래프 스크립트(Highcharts) 안의 Heim(홈)·Gast(원정) 값에서 읽는다.
    """
    soup = _soup(html)
    out: dict[str, tuple[int, int]] = {}
    for label in soup.select(".box .unterueberschrift"):
        key = _STAT_KEYS.get(label.get_text(" ", strip=True).lower())
        block = label.find_next_sibling("div")
        if not key or not block or "sb-statistik" not in (block.get("class") or []):
            continue
        home = block.select_one(".sb-statistik-heim .sb-statistik-zahl")
        away = block.select_one(".sb-statistik-gast .sb-statistik-zahl")
        h, a = (home.get_text(strip=True) if home else ""), (away.get_text(strip=True) if away else "")
        if h.isdigit() and a.isdigit():
            out[key] = (int(h), int(a))
    pos = dict(_POSSESSION_RE.findall(html))
    if "Heim" in pos and "Gast" in pos:
        out["possession"] = (int(pos["Heim"]), int(pos["Gast"]))
    return out if len(out) >= 3 else None
