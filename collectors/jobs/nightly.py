"""야간 작업 (milan-nightly): Transfermarkt 수집 + 주 1회(월요일 KST) 선수 사진 + 월 1회(1일) 세리에A 엠블럼.

실행: 저장소 루트에서  python -m collectors.jobs.nightly
Cloud Run Jobs와 로컬 PC(클라우드 IP가 막힐 때 대안)에서 같은 코드로 돈다.
"""
import logging
import sys
from datetime import datetime

from ..common.db import Db
from ..common.http import HttpClient
from ..common.settings import KST, Settings
from ..common.storage import Storage
from ..sources.football_data.crests import run_crests
from ..sources.transfermarkt.collect import run_transfermarkt
from ..sources.wikimedia.collect import run_player_photos
from ..sources.wikimedia.commons import image_http

JOB_NAME = "milan-nightly"


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    settings = Settings.load()
    db = Db(settings.supabase_url, settings.supabase_secret_key)
    http = HttpClient(delay_sec=4.0, max_retries=2)

    ok = run_transfermarkt(http, db, settings.season, JOB_NAME, settings.alert_webhook_url)
    # 선수 사진: 사진 없는 선수(새로 들어온 선수 포함)만. 스케줄러 작업을 늘리지 않으려고 여기에 묶음
    today = datetime.now(KST)
    storage = Storage(settings.supabase_url, settings.supabase_secret_key)
    if today.weekday() == 0:
        ok = run_player_photos(image_http(), db, storage, JOB_NAME, settings.alert_webhook_url) and ok
    # 엠블럼: 매달 1일(승격·강등 반영), 또는 아직 한 번도 안 받았을 때
    if today.day == 1 or not db.select("teams", {"select": "fd_team_id", "limit": "1"}):
        ok = run_crests(settings.football_data_api_key, db, storage, JOB_NAME, settings.alert_webhook_url) and ok
    return 0 if ok else 1  # 실패하면 Cloud Run에서도 실패로 보이게


if __name__ == "__main__":
    sys.exit(main())
