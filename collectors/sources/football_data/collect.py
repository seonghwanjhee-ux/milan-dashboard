"""football-data.org 수집 → Supabase 저장. 요청 6회 (경기 목록, 순위표, 득점 순위, 리그 전체 결과, 다음 2경기 상대 전적).

무료 등급은 분당 10회 제한이라 요청 사이 7초를 둔다.
유로파리그·코파 이탈리아는 무료 등급에 없어 받을 수 없다.
"""
import logging
from datetime import datetime

from ...common.db import Db
from ...common.http import HttpClient
from ...common.run_log import JobRun
from ...common.settings import KST
from . import parse

log = logging.getLogger(__name__)

API = "https://api.football-data.org/v4"
LEAGUE_CODE = "SA"
H2H_NEXT_MATCHES = 2  # 상대 전적을 받는 다음 경기 수 (경기당 요청 1회)


def run_football_data(api_key: str, db: Db, season: int, job_name: str, alert_webhook_url: str) -> bool:
    with JobRun(db, job_name, "football_data", alert_webhook_url) as run:
        if not api_key:
            raise RuntimeError("FOOTBALL_DATA_API_KEY가 비어 있습니다")
        http = HttpClient(delay_sec=7.0, max_retries=2)
        headers = {"X-Auth-Token": api_key}

        matches = parse.parse_matches(
            http.get(f"{API}/teams/{parse.MILAN_TEAM_ID}/matches?season={season}", headers).json())
        if not matches:
            raise RuntimeError("밀란 경기 0건 — 응답 형식이나 시즌 값을 확인")
        # xG·Understat 칸은 보내지 않아서 덮어쓰지 않음
        db.upsert("matches", matches, on_conflict="fd_match_id")
        run.add(len(matches))
        run.details["matches"] = len(matches)
        run.details["competitions"] = sorted({m["competition_code"] for m in matches})

        st_season, matchday, table = parse.parse_standings(
            http.get(f"{API}/competitions/{LEAGUE_CODE}/standings", headers).json(), LEAGUE_CODE)
        if not table:
            raise RuntimeError("순위표 0행")
        today = datetime.now(KST).date().isoformat()
        # 같은 날 여러 번 돌면 그날 행을 최신 값으로 덮어씀
        db.upsert("standings_snapshots",
                  [{**r, "season": st_season, "snapshot_date": today, "matchday": matchday} for r in table],
                  on_conflict="competition_code,season,snapshot_date,team_fd_id")
        run.add(len(table))
        run.details["standings_rows"] = len(table)
        run.details["matchday"] = matchday

        # 리그 득점·도움 순위 (상위 50명)
        scorers = parse.parse_scorers(http.get(f"{API}/competitions/{LEAGUE_CODE}/scorers?limit=50", headers).json())
        db.upsert("league_scorers",
                  [{**s, "competition_code": LEAGUE_CODE, "season": st_season, "snapshot_date": today} for s in scorers],
                  on_conflict="competition_code,season,snapshot_date,fd_player_id")
        run.details["scorers"] = len(scorers)

        # 리그 전체 경기 결과 (승점·득점 페이스)
        results = parse.parse_league_results(
            http.get(f"{API}/competitions/{LEAGUE_CODE}/matches?season={season}", headers).json(), LEAGUE_CODE)
        db.upsert("league_results", results, on_conflict="fd_match_id")
        run.details["league_results"] = len(results)

        # 지난 시즌 리그 결과 (같은 라운드 승점 페이스 비교용). 끝난 시즌이라 없을 때 한 번만 받는다
        if not db.select("league_results", {"select": "fd_match_id", "season": f"eq.{season - 1}", "limit": "1"}):
            prev = parse.parse_league_results(
                http.get(f"{API}/competitions/{LEAGUE_CODE}/matches?season={season - 1}", headers).json(), LEAGUE_CODE)
            db.upsert("league_results", prev, on_conflict="fd_match_id")
            run.details["league_results_prev"] = len(prev)

        # 다음 경기 상대 전적 (football-data에 있는 다음 2경기)
        upcoming = db.select("matches", {"select": "id,fd_match_id", "result": "is.null", "fd_match_id": "not.is.null",
                                         "order": "kickoff_at", "limit": str(H2H_NEXT_MATCHES)})
        for m in upcoming:
            h2h = parse.parse_h2h(http.get(f"{API}/matches/{m['fd_match_id']}/head2head?limit=10", headers).json())
            db.upsert("match_h2h", [{"match_id": m["id"], **h2h, "updated_at": datetime.now(KST).isoformat()}],
                      on_conflict="match_id")
        run.details["h2h"] = len(upcoming)
        run.details["requests"] = http.request_count
    return run.ok
