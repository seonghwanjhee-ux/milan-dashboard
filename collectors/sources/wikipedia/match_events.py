"""위키백과 시즌 문서의 경기 상자(football box) → 경기별 득점·경고·퇴장 (시간 포함).

시즌 기록과 같은 문서라 요청을 더 하지 않는다 (season.py가 받은 HTML을 그대로 넘긴다).
상자 구조: 첫 줄 = 날짜 · 홈팀 · 스코어 · 원정팀, 둘째 줄 = 홈 사건 칸 · 가운데 · 원정 사건 칸 · 경기장.
사건 칸의 <li> 하나 = 선수 하나. 득점은 span.fb-goal ("4' (o.g.)", "45+2' (pen.)"),
카드는 Yellow card / Yellow-red card / Red card 그림 뒤의 시간.
"""
import re
from datetime import date, datetime

from bs4 import BeautifulSoup, Tag

_MIN_RE = re.compile(r"(\d+)(?:\s*\+\s*(\d+))?\s*'")
MONTHS = {m: i for i, m in enumerate(["January", "February", "March", "April", "May", "June", "July", "August",
                                      "September", "October", "November", "December"], 1)}
CARD_KIND = {"yellow card": "yellow", "yellow-red card": "second_yellow", "red card": "red"}


def _minutes(text: str) -> list[tuple[int, int | None]]:
    return [(int(a), int(b) if b else None) for a, b in _MIN_RE.findall(text)]


def _date(text: str) -> date | None:
    m = re.search(r"(\d{1,2}) (\w+) (\d{4})", text)
    if not m or m.group(2) not in MONTHS:
        return None
    return date(int(m.group(3)), MONTHS[m.group(2)], int(m.group(1)))


def _events(cell: Tag) -> list[dict]:
    out = []
    for li in cell.select("li"):
        a = li.find("a")
        name = (a.get_text(strip=True) if a else li.get_text(" ", strip=True).split(" ")[0]).strip()
        for g in li.select("span.fb-goal"):
            t = g.get_text(" ", strip=True)
            kind = "own_goal" if "o.g." in t else "penalty_goal" if "pen." in t else "goal"
            for minute, extra in _minutes(t):
                out.append({"minute": minute, "stoppage": extra, "kind": kind, "player_name": name})
        # 카드: 그림(alt) 바로 뒤 글자에 시간이 있다
        for img in li.select("img[alt]"):
            kind = CARD_KIND.get(img["alt"].strip().lower())
            if not kind:
                continue
            holder = img.find_parent("span", attrs={"typeof": "mw:File"}) or img
            nxt = holder.find_next_sibling("span")
            for minute, extra in _minutes(nxt.get_text(" ", strip=True) if nxt else ""):
                out.append({"minute": minute, "stoppage": extra, "kind": kind, "player_name": name})
    return out


def parse_match_boxes(html: str) -> list[dict]:
    """[{date, home, away, score: (h, a) | None, home_events, away_events}] — 밀란 경기만"""
    soup = BeautifulSoup(html, "html.parser")
    boxes = []
    for table in soup.select("table.tmpl-football-box-collapsible, div.footballbox table"):
        rows = table.find_all("tr", recursive=False) or table.select("tbody > tr")
        if len(rows) < 2:
            continue
        top = rows[0].find_all("td", recursive=False)
        bottom = rows[1].find_all("td", recursive=False)
        if len(top) < 4 or len(bottom) < 4:
            continue
        home, away = top[1].get_text(" ", strip=True), top[3].get_text(" ", strip=True)
        if "Milan" not in (home, away):
            continue
        sc = re.match(r"\s*(\d+)\s*[–-]\s*(\d+)", top[2].get_text(" ", strip=True))
        boxes.append({
            "date": _date(top[0].get_text(" ", strip=True)),
            "home": home, "away": away,
            "score": (int(sc.group(1)), int(sc.group(2))) if sc else None,
            "home_events": _events(bottom[1]), "away_events": _events(bottom[3]),
        })
    return boxes


def events_for_match(box: dict, milan_home: bool) -> list[dict]:
    """경기 상자 하나 → 시간순 사건 (side: 밀란/상대)"""
    rows = [{**e, "side": "milan" if milan_home else "opponent"} for e in box["home_events"]]
    rows += [{**e, "side": "opponent" if milan_home else "milan"} for e in box["away_events"]]
    rows.sort(key=lambda e: (e["minute"], e["stoppage"] or 0))
    return [{**e, "seq": i} for i, e in enumerate(rows)]


def rome_date(kickoff_iso: str) -> date:
    """킥오프(UTC) → 이탈리아 날짜. 위키백과 상자 날짜는 현지 날짜다 (겨울 UTC+1, 여름 UTC+2를 넉넉히 +1시간으로 보고 경계는 아래에서 ±1일 허용)"""
    from zoneinfo import ZoneInfo
    return datetime.fromisoformat(kickoff_iso.replace("Z", "+00:00")).astimezone(ZoneInfo("Europe/Rome")).date()


def save_match_events(db, season: int, html: str, source_url: str) -> dict:
    """시즌 문서 HTML → match_events. 끝난 경기만, 상자의 골 수가 DB 스코어와 같을 때만 (편집 실수 방지).
    돌려주는 값은 실행 기록(details)용 요약."""
    from datetime import timedelta, timezone
    from ...common.ids import normalize_name
    from ..odds.collect import same_team

    boxes = [b for b in parse_match_boxes(html) if b["date"] and b["score"]]
    matches = db.select("matches", {"select": "id,kickoff_at,is_home,opponent_name,milan_goals,opponent_goals",
                                    "season": f"eq.{season}", "result": "not.is.null"})
    players = db.select("players", {"select": "id,name,in_squad"})

    def pid(name: str) -> int | None:
        key = normalize_name(name)
        last = key.split(" ")[-1]
        hits = [p["id"] for p in players if p["in_squad"] and (normalize_name(p["name"]) == key or normalize_name(p["name"]).split(" ")[-1] == last)]
        return hits[0] if len(set(hits)) == 1 else None

    def _same(a: str, b: str) -> bool:
        # 위키백과는 'Internazionale', football-data는 'Inter'
        alias = lambda x: normalize_name(x).replace("internazionale", "inter")
        return alias(a) == alias(b) or same_team(a, b) or alias(a).split(" ")[0] == alias(b).split(" ")[0]

    saved, skipped = 0, []
    now = datetime.now(timezone.utc).isoformat()
    for m in matches:
        day = rome_date(m["kickoff_at"])
        box = next((b for b in boxes if abs((b["date"] - day).days) <= 1
                    and _same(b["away"] if b["home"] == "Milan" else b["home"], m["opponent_name"])), None)
        if box is None:
            continue
        milan_home = box["home"] == "Milan"
        ev = events_for_match(box, milan_home)
        goals = (sum(1 for e in ev if "goal" in e["kind"] and e["side"] == "milan"),
                 sum(1 for e in ev if "goal" in e["kind"] and e["side"] == "opponent"))
        if goals != (m["milan_goals"], m["opponent_goals"]):
            skipped.append(m["id"])
            continue
        rows = [{"match_id": m["id"], "seq": e["seq"], "minute": e["minute"], "stoppage": e["stoppage"], "kind": e["kind"],
                 "side": e["side"], "player_name": e["player_name"],
                 # 자책골은 상대 선수, 상대 쪽 사건도 상대 선수 → 밀란 선수만 연결
                 "player_id": pid(e["player_name"]) if (e["side"] == "milan") != (e["kind"] == "own_goal") else None,
                 "source_url": source_url, "updated_at": now} for e in ev]
        db.delete("match_events", {"match_id": f"eq.{m['id']}", "seq": f"gte.{len(rows)}"})
        db.upsert("match_events", rows, on_conflict="match_id,seq")
        saved += 1
    return {"event_matches": saved, "event_mismatch": skipped}
