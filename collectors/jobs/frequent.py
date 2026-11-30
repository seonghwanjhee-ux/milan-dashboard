"""자주 도는 작업 (milan-frequent, 하루 4회): football-data 경기·순위 + 위키백과(유로파리그 순위, 밀란 시즌 기록·1군 명단) + Understat 복구 확인.

실행: 저장소 루트에서  python -m collectors.jobs.frequent
"""
import logging
import sys

from ..common.db import Db
from ..common.settings import Settings
from ..sources.ecb.fx import run_fx
from ..sources.football_data.collect import run_football_data
from ..sources.odds.collect import run_odds
from ..sources.understat.check import check_understat
from ..sources.wikipedia.league_phase import run_league_phase
from ..sources.wikipedia.season import run_wikipedia_season

JOB_NAME = "milan-frequent"


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    settings = Settings.load()
    db = Db(settings.supabase_url, settings.supabase_secret_key)

    ok = run_football_data(settings.football_data_api_key, db, settings.season, JOB_NAME,
                           settings.alert_webhook_url)
    # 유로파리그 리그 페이즈 순위: 밀란이 이번 시즌 유로파리그 경기가 있을 때만
    if db.select("matches", {"select": "id", "season": f"eq.{settings.season}", "competition_code": "eq.EL", "limit": "1"}):
        ok = run_league_phase(db, settings.season, JOB_NAME, settings.alert_webhook_url) and ok
    # 밀란 대회별 출장·골·도움·카드, 1군 명단·등번호 (Transfermarkt가 막혀서 위키백과로)
    ok = run_wikipedia_season(db, settings.season, JOB_NAME, settings.alert_webhook_url) and ok
    # 연봉 환산용 환율 (ECB 기준 환율, 하루 한 번 바뀜)
    ok = run_fx(db, JOB_NAME, settings.alert_webhook_url) and ok
    # 다음 경기 배당 기반 예상 확률 (키가 있을 때만)
    ok = run_odds(settings.odds_api_key, db, JOB_NAME, settings.alert_webhook_url) and ok
    # Understat은 점검 중이 예상된 상태라 작업 성공 여부에 넣지 않음
    check_understat(db, settings.season, JOB_NAME, settings.alert_webhook_url)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
