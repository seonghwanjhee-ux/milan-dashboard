"""선수 사진 수집을 따로 실행.

  python -m collectors.scripts.player_photos           사진 없는 1군 선수만
  python -m collectors.scripts.player_photos --all     잠긴 사진을 뺀 1군 전체 다시 받기
"""
import argparse
import logging
import sys

from ..common.db import Db
from ..common.settings import Settings
from ..common.storage import Storage
from ..sources.wikimedia.collect import run_player_photos
from ..sources.wikimedia.commons import image_http


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--all", action="store_true", help="잠긴 사진을 뺀 1군 전체를 다시 받는다")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    s = Settings.load()
    ok = run_player_photos(image_http(), Db(s.supabase_url, s.supabase_secret_key),
                           Storage(s.supabase_url, s.supabase_secret_key), "manual", s.alert_webhook_url,
                           only_missing=not args.all)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
