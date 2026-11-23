"""자주 도는 작업 (milan-frequent, 하루 4회): football-data 경기·순위 + Understat 복구 확인.

실행: 저장소 루트에서  python -m collectors.jobs.frequent
"""
import logging
import sys

from ..common.db import Db
from ..common.settings import Settings
from ..sources.football_data.collect import run_football_data
from ..sources.understat.check import check_understat

JOB_NAME = "milan-frequent"


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    settings = Settings.load()
    db = Db(settings.supabase_url, settings.supabase_secret_key)

    ok = run_football_data(settings.football_data_api_key, db, settings.season, JOB_NAME,
                           settings.alert_webhook_url)
    # Understat은 점검 중이 예상된 상태라 작업 성공 여부에 넣지 않음
    check_understat(db, settings.season, JOB_NAME, settings.alert_webhook_url)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
