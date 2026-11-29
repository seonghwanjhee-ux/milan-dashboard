"""세리에A 엠블럼 수집을 따로 실행 (야간 작업은 매달 1일에 자동으로 한다).

  python -m collectors.scripts.crests
"""
import logging
import sys

from ..common.db import Db
from ..common.settings import Settings
from ..common.storage import Storage
from ..sources.football_data.crests import run_crests


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    s = Settings.load()
    ok = run_crests(s.football_data_api_key, Db(s.supabase_url, s.supabase_secret_key),
                    Storage(s.supabase_url, s.supabase_secret_key), "manual", s.alert_webhook_url)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
