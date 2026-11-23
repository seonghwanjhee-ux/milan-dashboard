"""야간 작업 (milan-nightly): Transfermarkt 수집.

실행: 저장소 루트에서  python -m collectors.jobs.nightly
Cloud Run Jobs와 로컬 PC(클라우드 IP가 막힐 때 대안)에서 같은 코드로 돈다.
"""
import logging
import sys

from ..common.db import Db
from ..common.http import HttpClient
from ..common.settings import Settings
from ..sources.transfermarkt.collect import run_transfermarkt

JOB_NAME = "milan-nightly"


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    settings = Settings.load()
    db = Db(settings.supabase_url, settings.supabase_secret_key)
    http = HttpClient(delay_sec=4.0, max_retries=2)

    ok = run_transfermarkt(http, db, settings.season, JOB_NAME, settings.alert_webhook_url)
    return 0 if ok else 1  # 실패하면 Cloud Run에서도 실패로 보이게


if __name__ == "__main__":
    sys.exit(main())
