"""야간 작업 (milan-nightly): Transfermarkt 수집 + 주 1회(월요일 KST) 선수 사진 + 월 1회(1일) 세리에A 엠블럼.

실행: 저장소 루트에서
  python -m collectors.jobs.nightly                      전부
  python -m collectors.jobs.nightly --skip-transfermarkt  Cloud Run용 (사진·엠블럼만)
  python -m collectors.jobs.nightly --only-transfermarkt  이 PC 예약 실행용

Transfermarkt는 Google Cloud IP에 봇 확인 화면(HTTP 202, 빈 응답)을 보내서 클라우드에서는 받을 수 없다
(2026-11-30 확인). 그래서 Transfermarkt만 집 PC에서 돌리고 나머지는 Cloud Run에서 돈다.
"""
import argparse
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
    ap = argparse.ArgumentParser()
    part = ap.add_mutually_exclusive_group()
    part.add_argument("--skip-transfermarkt", action="store_true", help="Transfermarkt를 빼고 사진·엠블럼만 (Cloud Run)")
    part.add_argument("--only-transfermarkt", action="store_true", help="Transfermarkt만 (집 PC 예약 실행)")
    args = ap.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    settings = Settings.load()
    db = Db(settings.supabase_url, settings.supabase_secret_key)
    ok = True

    if not args.skip_transfermarkt:
        ok = run_transfermarkt(HttpClient(delay_sec=4.0, max_retries=2), db, settings.season, JOB_NAME, settings.alert_webhook_url)
    if args.only_transfermarkt:
        return 0 if ok else 1

    today = datetime.now(KST)
    storage = Storage(settings.supabase_url, settings.supabase_secret_key)
    # 선수 사진: 사진 없는 선수(새로 들어온 선수 포함)만. 스케줄러 작업을 늘리지 않으려고 여기에 묶음
    if today.weekday() == 0:
        ok = run_player_photos(image_http(), db, storage, JOB_NAME, settings.alert_webhook_url) and ok
    # 엠블럼: 매달 1일(승격·강등 반영), 또는 아직 한 번도 안 받았을 때
    if today.day == 1 or not db.select("teams", {"select": "fd_team_id", "limit": "1"}):
        ok = run_crests(settings.football_data_api_key, db, storage, JOB_NAME, settings.alert_webhook_url) and ok
    return 0 if ok else 1  # 실패하면 Cloud Run에서도 실패로 보이게


if __name__ == "__main__":
    sys.exit(main())
