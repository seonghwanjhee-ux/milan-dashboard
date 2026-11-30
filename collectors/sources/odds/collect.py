"""다음 경기 배당 기반 예상 확률: The Odds API (무료 등급 월 500 크레딧).

- 대회마다 요청 1회(h2h 시장, eu 지역 = 1크레딧). 밀란 경기가 7일 안에 있는 대회만 부른다.
- 업체별 1/배당을 합 1로 맞춰 마진을 빼고, 업체들의 중앙값을 밀란 기준 승·무·패로 저장.
- 키(ODDS_API_KEY)가 없으면 아무것도 하지 않는다.
"""
import logging
import statistics
from datetime import datetime, timedelta, timezone

from ...common.db import Db
from ...common.http import HttpClient
from ...common.ids import normalize_name
from ...common.run_log import JobRun

log = logging.getLogger(__name__)

API = "https://api.the-odds-api.com/v4/sports/{sport}/odds"
SPORTS = {"SA": "soccer_italy_serie_a", "EL": "soccer_uefa_europa_league", "CI": "soccer_italy_coppa_italia"}
WINDOW_DAYS = 7


def is_milan(name: str) -> bool:
    n = normalize_name(name)
    return n in ("ac milan", "milan") or (n.endswith(" milan") and "inter" not in n)


def same_team(a: str, b: str) -> bool:
    """'Cagliari Calcio' ~ 'Cagliari', 'FC Porto' ~ 'Porto' — 긴 단어 하나라도 겹치면 같은 팀"""
    wa = {w for w in normalize_name(a).split() if len(w) >= 4 and w not in ("calcio", "club")}
    wb = {w for w in normalize_name(b).split() if len(w) >= 4 and w not in ("calcio", "club")}
    return bool(wa & wb)


def implied(event: dict) -> tuple[float, float, float, int] | None:
    """이벤트 → (밀란 승, 무, 패, 업체 수). 업체마다 마진을 빼서 정규화한 뒤 중앙값."""
    milan_home = is_milan(event["home_team"])
    if not milan_home and not is_milan(event["away_team"]):
        return None
    wins, draws, losses = [], [], []
    for b in event.get("bookmakers", []):
        market = next((m for m in b.get("markets", []) if m.get("key") == "h2h"), None)
        if not market:
            continue
        price = {o["name"]: o["price"] for o in market.get("outcomes", []) if o.get("price")}
        home, away, draw = price.get(event["home_team"]), price.get(event["away_team"]), price.get("Draw")
        if not (home and away and draw):
            continue
        ph, pd, pa = 1 / home, 1 / draw, 1 / away
        total = ph + pd + pa
        w, l = (ph, pa) if milan_home else (pa, ph)
        wins.append(w / total); draws.append(pd / total); losses.append(l / total)
    if not wins:
        return None
    w, d, l = statistics.median(wins), statistics.median(draws), statistics.median(losses)
    s = w + d + l
    return round(w / s, 3), round(d / s, 3), round(l / s, 3), len(wins)


def run_odds(api_key: str, db: Db, job_name: str, alert_webhook_url: str = "") -> bool:
    if not api_key:
        log.info("ODDS_API_KEY 없음 — 배당 수집 건너뜀")
        return True
    with JobRun(db, job_name, "odds", alert_webhook_url) as run:
        now = datetime.now(timezone.utc)
        upcoming = db.select("matches", {
            "select": "id,competition_code,kickoff_at,opponent_name", "result": "is.null",
            "kickoff_at": f"gte.{now.isoformat()}", "order": "kickoff_at"})
        upcoming = [m for m in upcoming if datetime.fromisoformat(m["kickoff_at"]) <= now + timedelta(days=WINDOW_DAYS)]
        http = HttpClient(delay_sec=1.0, max_retries=1)
        saved, used = 0, []
        for code in sorted({m["competition_code"] for m in upcoming if m["competition_code"] in SPORTS}):
            resp = http.get(API.format(sport=SPORTS[code]), params={
                "apiKey": api_key, "regions": "eu", "markets": "h2h", "oddsFormat": "decimal"})
            used.append(resp.headers.get("x-requests-remaining"))
            for ev in resp.json():
                kick = datetime.fromisoformat(ev["commence_time"].replace("Z", "+00:00"))
                opp = ev["away_team"] if is_milan(ev["home_team"]) else ev["home_team"]
                match = next((m for m in upcoming if m["competition_code"] == code
                              and abs(datetime.fromisoformat(m["kickoff_at"]) - kick) <= timedelta(hours=6)
                              and same_team(m["opponent_name"], opp)), None)
                probs = implied(ev) if match else None
                if not probs:
                    continue
                w, d, l, n = probs
                db.upsert("match_odds", [{"match_id": match["id"], "win": w, "draw": d, "loss": l, "bookmakers": n,
                                          "updated_at": now.isoformat()}], on_conflict="match_id")
                saved += 1
        run.add(saved)
        run.details = {"matches_in_window": len(upcoming), "saved": saved, "credits_remaining": used[-1] if used else None}
    return run.ok
