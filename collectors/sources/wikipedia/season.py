"""밀란 시즌 기록: 영어 위키백과 "20XX–YY AC Milan season" 문서 (MediaWiki API, 요청 1회).

Transfermarkt가 자동 수집을 막아서(2026-11-30) 경기마다 바뀌는 기록을 여기서 받는다.
- 1군 명단(등번호·포지션)            → players.shirt_number, in_squad
- 대회별 출장(선발+교체)·골          → player_season_stats.appearances, subs_on, goals
- 도움 / 카드(경고·경고 2회·퇴장)     → assists, yellow_cards, second_yellow_cards, red_cards
출전시간(분)은 이 문서에 없어서 건드리지 않는다 (마지막 Transfermarkt 값 유지).
위키백과는 편집자가 경기 뒤 갱신해서 몇 시간 늦을 수 있다. 출처(CC BY-SA)를 화면에 표시한다.
"""
import logging
import re
from datetime import date, datetime, timedelta

from bs4 import BeautifulSoup, Tag

from ...common.db import Db
from ...common.http import HttpClient
from ...common.ids import normalize_name
from ...common.run_log import JobRun
from ...common.settings import KST
from .league_phase import API, USER_AGENT, page_url
from .match_events import save_match_events

log = logging.getLogger(__name__)

COMP = {"serie a": "SA", "coppa italia": "CI", "europa league": "EL", "champions league": "CL",
        "conference league": "UCL3", "supercoppa italiana": "SCI"}
GROUP = {"goalkeepers": "GK", "defenders": "DF", "midfielders": "MF", "forwards": "FW"}


def season_title(season: int) -> str:
    return f"{season}–{(season + 1) % 100:02d} AC Milan season"


def _num(text: str) -> int:
    m = re.search(r"\d+", text or "")
    return int(m.group(0)) if m else 0


def _apps(text: str) -> tuple[int, int]:
    """'7+2' → (출장 9, 교체 2) / '16' → (16, 0)"""
    parts = [_num(p) for p in (text or "0").split("+")]
    return sum(parts), (parts[1] if len(parts) > 1 else 0)


def _clean_name(text: str) -> str:
    """'Mike Maignan ( captain )' → 'Mike Maignan'"""
    return re.sub(r"\s*\(.*?\)\s*", " ", text).strip()


def _heading(table: Tag) -> str:
    h = table.find_previous(["h2", "h3", "h4"])
    return h.get_text(" ", strip=True).lower() if h else ""


def _comp_columns(header: Tag) -> list[str | None]:
    """대회 이름이 적힌 머리 줄 → 대회 코드 목록 (Total 등은 None)"""
    out = []
    for c in header.select("th,td"):
        code = COMP.get(c.get_text(" ", strip=True).lower())
        out.extend([code] * int(c.get("colspan") or 1))
    return out


def parse_season(html: str) -> dict:
    """문서 → {"squad": [...], "stats": {이름: {대회: {...}}}}"""
    soup = BeautifulSoup(html, "lxml")
    tables = soup.select("table.wikitable")
    squad, stats = [], {}

    def bucket(name: str, comp: str) -> dict:
        return stats.setdefault(name, {}).setdefault(comp, {})

    for t in tables:
        rows = t.select("tr")
        if not rows:
            continue
        head = [c.get_text(" ", strip=True) for c in rows[0].select("th,td")]
        title = _heading(t)

        # 1군 명단: No. | Player | ... | Contract ends
        if head[:2] == ["No.", "Player"] and "Contract ends" in head and not squad:
            group = None
            for tr in rows[1:]:
                cells = tr.select("th,td")
                if len(cells) == 1:
                    group = GROUP.get(cells[0].get_text(" ", strip=True).lower(), group)
                    continue
                txt = [c.get_text(" ", strip=True) for c in cells]
                if len(txt) < 4 or not txt[1]:
                    continue
                squad.append({"shirt": _num(txt[0]) or None, "name": _clean_name(txt[1]), "group": group,
                              "contract_until": _num(txt[head.index("Contract ends")]) or None})
            continue

        # 출장·골: 머리 줄 2개 (대회 / Apps·Goals)
        if "appearances" in title and len(rows) > 2 and "Player" in head:
            comps = _comp_columns(rows[0])
            sub = [c.get_text(" ", strip=True) for c in rows[1].select("th,td")]
            lead = head.index("Player") + 1           # 선수 이름 칸까지 몇 칸
            for tr in rows[2:]:
                txt = [c.get_text(" ", strip=True) for c in tr.select("th,td")]
                if len(txt) < lead + len(sub):
                    continue                          # 구분 줄 (Goalkeepers, Players transferred out …)
                name = _clean_name(txt[lead - 1])
                vals = txt[lead:]
                for i, kind in enumerate(sub):
                    comp = comps[lead + i] if lead + i < len(comps) else None  # comps는 칸마다 펼쳐 둠
                    if not comp:
                        continue
                    b = bucket(name, comp)
                    if kind.lower().startswith("app"):
                        b["appearances"], b["subs_on"] = _apps(vals[i])
                    elif kind.lower().startswith("goal"):
                        b["goals"] = _num(vals[i])
            continue

        # 도움 (순위표): Rank | No. | Pos. | Nat. | Player | 대회… | Total
        if "assist" in title and "Player" in head:
            p = head.index("Player")
            for tr in rows[1:]:
                txt = [c.get_text(" ", strip=True) for c in tr.select("th,td")]
                # 같은 순위면 순위 칸이 위 줄과 합쳐져 칸이 하나 적다 → 오른쪽 끝을 기준으로 맞춘다
                shift = len(head) - len(txt)
                if shift not in (0, 1) or p - shift < 0 or txt[0].lower().startswith("total"):
                    continue
                name = _clean_name(txt[p - shift])
                for j, h in enumerate(head[p + 1:], start=p + 1):
                    comp = COMP.get(h.lower())
                    if comp:
                        bucket(name, comp)["assists"] = _num(txt[j - shift])
            continue

        # 카드: 대회마다 3칸 (경고, 경고 2회 퇴장, 퇴장)
        if "disciplin" in title and "Player" in head:
            p = head.index("Player")
            comps = [COMP.get(h.lower()) for h in head[p + 1:]]
            for tr in rows[2:]:
                txt = [c.get_text(" ", strip=True) for c in tr.select("th,td")]
                if len(txt) < p + 1 + 3 * len(comps):
                    continue
                for k, comp in enumerate(comps):
                    if not comp:
                        continue
                    y, yy, r = (txt[p + 1 + 3 * k + n] for n in range(3))
                    b = bucket(_clean_name(txt[p]), comp)
                    b["yellow_cards"], b["second_yellow_cards"], b["red_cards"] = _num(y), _num(yy), _num(r)
    return {"squad": squad, "stats": stats}


def _match_players(names: list[str], players: list[dict]) -> tuple[dict[str, int], list[str]]:
    """위키백과 이름 → player_id. 전체 이름이 같거나, 성(마지막 단어들)이 한 명에게만 맞으면."""
    full = {normalize_name(p["name"]): p["id"] for p in players}
    out, missing = {}, []
    for n in names:
        key = normalize_name(n)
        pid = full.get(key)
        if pid is None:
            last = key.split(" ")[-1]
            hits = [p["id"] for p in players if normalize_name(p["name"]).split(" ")[-1] == last]
            pid = hits[0] if len(hits) == 1 else None
        if pid is None:
            missing.append(n)
        else:
            out[n] = pid
    return out, missing


def run_wikipedia_season(db: Db, season: int, job_name: str, alert_webhook_url: str = "") -> bool:
    with JobRun(db, job_name, "wikipedia", alert_webhook_url) as run:
        title = season_title(season)
        http = HttpClient(delay_sec=1.0, max_retries=2, user_agent=USER_AGENT)
        data = http.get(API, params={"action": "parse", "page": title, "prop": "text", "format": "json", "redirects": "1"}).json()
        if "error" in data:
            run.mark_partial(f"위키백과 문서 없음: {title}")
            return run.ok
        parsed = parse_season(data["parse"]["text"]["*"])
        squad, stats = parsed["squad"], parsed["stats"]
        if len(squad) < 18 or len(stats) < 15:
            raise RuntimeError(f"문서 형식이 바뀐 것 같음: 명단 {len(squad)}명, 기록 {len(stats)}명 ({title})")

        players = db.select("players", {"select": "id,name,in_squad"})
        ids, missing = _match_players(sorted({s["name"] for s in squad} | set(stats)), players)

        # 1) 1군 명단: 등번호·소속 갱신, 처음 보는 선수는 기본 정보로 추가 (사진·이력은 나중에)
        in_squad = set()
        for s in squad:
            pid = ids.get(s["name"])
            if pid is None:
                row = db.insert("players", {"name": s["name"], "position_group": s["group"], "shirt_number": s["shirt"], "in_squad": True})
                ids[s["name"]] = pid = row["id"]
                missing = [m for m in missing if m != s["name"]]
                run.details.setdefault("new_players", []).append(s["name"])
            in_squad.add(pid)
            db.update("players", {"shirt_number": s["shirt"], "in_squad": True}, {"id": f"eq.{pid}"})
        # 나간 선수는 자동으로 빼지 않는다: 소스끼리 다를 때가 있고(임대 등) 이적시장 때만 생기는 일이라 기록만 남긴다
        gone = [p["name"] for p in players if p["in_squad"] and p["id"] not in in_squad]
        if gone:
            run.details["not_in_wikipedia_squad"] = gone

        # 2) 대회별 기록 (출전시간은 보내지 않아 기존 값 유지). 표에 없으면 도움·카드 0
        #    시즌 중 기록은 줄지 않으니 기존 값보다 작으면 기존 값을 둔다 (위키백과 편집이 늦을 때 되돌리지 않게)
        existing = {(r["player_id"], r["competition_code"]): r for r in db.select("player_season_stats", {
            "select": "player_id,competition_code,appearances,subs_on,goals,assists,yellow_cards,second_yellow_cards,red_cards",
            "season": f"eq.{season}"})}
        rows = []
        for name, comps in stats.items():
            pid = ids.get(name)
            if pid is None:
                continue
            for comp, v in comps.items():
                if "appearances" not in v:
                    continue  # 출장 표에 없는 대회
                old = existing.get((pid, comp), {})
                new = {"appearances": v["appearances"], "subs_on": v.get("subs_on", 0), "goals": v.get("goals", 0),
                       "assists": v.get("assists", 0), "yellow_cards": v.get("yellow_cards", 0),
                       "second_yellow_cards": v.get("second_yellow_cards", 0), "red_cards": v.get("red_cards", 0)}
                merged = {k: max(n, old.get(k) or 0) for k, n in new.items()}
                if merged != {k: old.get(k) for k in new}:
                    rows.append({"player_id": pid, "season": season, "competition_code": comp, "source": "wikipedia", **merged})
        db.upsert("player_season_stats", rows, on_conflict="player_id,season,competition_code")
        run.add(len(rows))

        # 3) 결장 정리 (Transfermarkt가 더 이상 갱신하지 않으니):
        #    복귀 예정일이 지났거나, 복귀일 없이 21일이 지난 기록은 끝난 것으로 본다 (계속 빠지면 새 부상 기사로 다시 잡힘)
        today = datetime.now(KST).date()
        db.update("absences", {"is_current": False}, {"is_current": "eq.true", "until_on": f"lt.{(today - timedelta(days=1)).isoformat()}"})
        db.update("absences", {"is_current": False}, {"is_current": "eq.true", "until_on": "is.null",
                                                      "started_on": f"lt.{(today - timedelta(days=21)).isoformat()}"})

        # 4) 경기별 득점·카드 시간 (같은 문서의 경기 상자, 요청 추가 없음)
        try:
            run.details.update(save_match_events(db, season, data["parse"]["text"]["*"], page_url(title)))
        except Exception as e:  # 경기 상자 형식이 바뀌어도 시즌 기록 수집은 성공으로 둔다
            log.exception("경기 사건 실패")
            run.mark_partial(f"경기 상자(득점 시간) 읽기 실패: {type(e).__name__}: {e}"[:300])

        run.details.update({"page": title, "squad": len(squad), "stat_rows": len(rows), "unmatched": missing[:30]})
        if missing:
            run.mark_partial(f"이름을 못 맞춘 선수 {len(missing)}명: {', '.join(missing[:5])}")
    return run.ok


def page_link(season: int) -> str:
    return page_url(season_title(season))


__all__ = ["parse_season", "run_wikipedia_season", "season_title", "page_link", "date"]
