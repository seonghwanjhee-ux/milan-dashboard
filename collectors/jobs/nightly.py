"""가끔 손으로 돌리는 작업 (milan-nightly, 예약 없음): Transfermarkt 수집 + 사진 없는 선수 사진 받기.

실행: 저장소 루트에서
  python -m collectors.jobs.nightly                      전부
  python -m collectors.jobs.nightly --skip-transfermarkt  사진만 (Cloud Run: gcloud run jobs execute milan-nightly)
  python -m collectors.jobs.nightly --only-transfermarkt  Transfermarkt만 (이 PC에서, 시장가치·계약 갱신할 때)

출전시간·라인업·팀 기록은 ESPN으로(milan-frequent), 엠블럼은 milan-frequent 아침 갱신(매달 1일)으로 옮겼다.

Transfermarkt는 Google Cloud IP에 봇 확인 화면(HTTP 202, 빈 응답)을 보내서 클라우드에서는 받을 수 없다
(2026-11-30 확인). 그래서 Transfermarkt만 집 PC에서 돌리고 나머지는 Cloud Run에서 돈다.
"""
import argparse
import logging
import sys

from ..common.db import Db
from ..common.http import HttpClient
from ..common.settings import Settings
from ..common.storage import Storage
from ..sources.transfermarkt.collect import run_transfermarkt
from ..sources.wikimedia.collect import run_player_photos
from ..sources.wikimedia.commons import image_http

JOB_NAME = "milan-nightly"


def main() -> int:
    ap = argparse.ArgumentParser()
    part = ap.add_mutually_exclusive_group()
    part.add_argument("--skip-transfermarkt", action="store_true", help="Transfermarkt를 빼고 사진만 (Cloud Run)")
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

    # 선수 사진: 사진 없는 선수(새로 들어온 선수 포함)만
    storage = Storage(settings.supabase_url, settings.supabase_secret_key)
    ok = run_player_photos(image_http(), db, storage, JOB_NAME, settings.alert_webhook_url) and ok
    return 0 if ok else 1  # 실패하면 Cloud Run에서도 실패로 보이게


if __name__ == "__main__":
    sys.exit(main())
