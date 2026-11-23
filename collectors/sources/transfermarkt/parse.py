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

def _soup(html: str) -> BeautifulSoup:
    return BeautifulSoup(html, "lxml")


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
