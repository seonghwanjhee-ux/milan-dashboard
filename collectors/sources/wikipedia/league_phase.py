"""유로파리그 리그 페이즈 순위: 영어 위키백과 문서를 MediaWiki API로 읽는다 (요청 1회).

football-data 무료 등급에 유로파리그가 없고, Transfermarkt 대회 순위는 화면에서 스크립트로 그려서
읽을 수 없다. 위키백과 순위표는 편집자가 경기 직후 갱신한다. 출처(위키백과, CC BY-SA)를 화면에 표시한다.
"""
import logging
import re
from datetime import datetime

from bs4 import BeautifulSoup

from ...common.db import Db
from ...common.http import HttpClient
from ...common.run_log import JobRun
from ...common.settings import KST
from ..wikimedia.commons import SITE_URL

log = logging.getLogger(__name__)

API = "https://en.wikipedia.org/w/api.php"
USER_AGENT = f"MilanHub-bot/1.0 (+{SITE_URL})"
COMPETITIONS = {"EL": "UEFA Europa League"}
NEEDED = ["Pos", "Team", "Pld", "W", "D", "L", "GF", "GA", "Pts"]


def page_title(code: str, season: int) -> str:
    """2026 → '2026–27 UEFA Europa League league phase' (en dash)"""
    return f"{season}–{(season + 1) % 100:02d} {COMPETITIONS[code]} league phase"


def page_url(title: str) -> str:
    return "https://en.wikipedia.org/wiki/" + title.replace(" ", "_")


def _int(text: str) -> int:
    m = re.search(r"[-−+]?\d+", text)
    return int(m.group(0).replace("−", "-")) if m else 0


def parse_league_table(html: str) -> list[dict]:
    """Pos·Team·Pld·W·D·L·GF·GA·Pts 칸이 있는 가장 큰 표 → 행 목록. 팀 이름 뒤 (X)(E) 같은 표시는 뗀다."""
    soup = BeautifulSoup(html, "lxml")
    best: list[dict] = []
    for table in soup.select("table.wikitable"):
        rows = table.select("tr")
        if not rows:
            continue
        heads = [th.get_text(" ", strip=True) for th in rows[0].select("th")]
        if not all(h in heads for h in NEEDED):
            continue
        idx = {h: heads.index(h) for h in NEEDED}
        out = []
        for row in rows[1:]:
            cells = row.select("th,td")
            if len(cells) < len(heads) - 1:
                continue
            get = lambda h: cells[idx[h]].get_text(" ", strip=True) if idx[h] < len(cells) else ""
            team = re.sub(r"\s*\([A-Z]{1,2}\)\s*$", "", get("Team")).strip()
            if not team or not get("Pos").strip().isdigit():
                continue
            out.append({"position": _int(get("Pos")), "team_name": team, "played": _int(get("Pld")),
                        "won": _int(get("W")), "draw": _int(get("D")), "lost": _int(get("L")),
                        "goals_for": _int(get("GF")), "goals_against": _int(get("GA")), "points": _int(get("Pts"))})
        if len(out) > len(best):
            best = out
    return best


def run_league_phase(db: Db, season: int, job_name: str, alert_webhook_url: str = "", code: str = "EL") -> bool:
    with JobRun(db, job_name, "wikipedia", alert_webhook_url) as run:
        title = page_title(code, season)
        http = HttpClient(delay_sec=1.0, max_retries=2, user_agent=USER_AGENT)
        data = http.get(API, params={"action": "parse", "page": title, "prop": "text", "format": "json", "redirects": "1"}).json()
        if "error" in data:  # 아직 문서가 없거나(시즌 전) 이름이 바뀐 경우
            run.mark_partial(f"위키백과 문서 없음: {title}")
            return run.ok
        rows = parse_league_table(data["parse"]["text"]["*"])
        if len(rows) < 30:
            raise RuntimeError(f"순위표 {len(rows)}행 — 문서 형식을 확인 ({title})")
        today = datetime.now(KST).date().isoformat()
        db.upsert("cup_standings", [{**r, "competition_code": code, "season": season, "snapshot_date": today,
                                     "source_url": page_url(title)} for r in rows],
                  on_conflict="competition_code,season,snapshot_date,team_name")
        run.add(len(rows))
        run.details = {"competition": code, "rows": len(rows), "page": title}
    return run.ok
