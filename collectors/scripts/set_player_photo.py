"""선수 사진을 직접 고른 Commons 파일로 바꾼다 (라이선스·작가 정보도 다시 받음).

  python -m collectors.scripts.set_player_photo <선수 ID> "<Commons 파일명>"
  예) python -m collectors.scripts.set_player_photo 14 "Ardon Jashari 2024.jpg"

선수 ID는 사이트 주소 /players/<ID> 의 숫자. 파일명은 Commons 페이지 제목에서 'File:'을 뺀 것.
바꾼 사진은 잠금(is_locked)되어 자동 수집이 덮어쓰지 않는다. 잠금을 풀려면 --unlock.
"""
import argparse
import logging
import sys

from ..common.db import Db
from ..common.settings import Settings
from ..common.storage import Storage
from ..sources.wikimedia import commons
from ..sources.wikimedia.collect import save_photo


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("player_id", type=int)
    ap.add_argument("file_title", help="Commons 파일명 (File: 없이)")
    ap.add_argument("--unlock", action="store_true", help="잠그지 않음 (다음 자동 수집 대상이 될 수 있음)")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    s = Settings.load()
    db = Db(s.supabase_url, s.supabase_secret_key)
    if not db.select("players", {"select": "id", "id": f"eq.{args.player_id}"}):
        print(f"선수 ID {args.player_id} 가 없습니다")
        return 1

    http = commons.image_http()
    title = args.file_title.removeprefix("File:").replace("_", " ")
    info = commons.lookup_commons(http, [title]).get(title, "Commons 응답에 없음")
    if isinstance(info, str):
        print(f"저장하지 않음: {info}")
        return 1
    path = save_photo(http, db, Storage(s.supabase_url, s.supabase_secret_key), args.player_id, info,
                      source="manual", locked=not args.unlock)
    print(f"저장: {path} · {info.author or '작가 미상'} / {info.license}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
