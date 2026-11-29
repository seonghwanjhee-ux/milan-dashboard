"""배경 사진: config/background_images.json 의 Commons 파일을 라이선스 확인 후 Storage(backgrounds)에 저장.

  python -m collectors.scripts.backgrounds
  python -m collectors.scripts.backgrounds --config 다른/경로.json

설정 형식: {"images": [{"slug": "hero", "file": "Stadio San Siro ....jpg"}]}
  slug "hero" = 첫 화면(오늘) 배경. 목록에서 빠진 slug는 DB 기록을 지운다(파일은 남김).
허용 라이선스: CC0, CC BY, CC BY-SA, 퍼블릭 도메인. 파일은 편집하지 않고 1600px 썸네일을 그대로 저장한다.
"""
import argparse
import json
import logging
import sys
from datetime import datetime, timezone
from pathlib import Path

from ..common.db import Db
from ..common.settings import Settings
from ..common.storage import Storage
from ..sources.wikimedia import commons

BUCKET = "backgrounds"
WIDTH = 1600
DEFAULT_CONFIG = Path(__file__).resolve().parents[2] / "config" / "background_images.json"
log = logging.getLogger(__name__)


def load_config(path: Path) -> list[dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    items = data.get("images", []) if isinstance(data, dict) else data
    out = []
    for it in items:
        slug, file = str(it.get("slug", "")).strip(), str(it.get("file", "")).strip()
        if not slug or not file or not slug.replace("-", "").isalnum():
            raise ValueError(f"slug(영문·숫자·하이픈)와 file이 필요합니다: {it}")
        out.append({"slug": slug, "file": file.removeprefix("File:").replace("_", " ")})
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--config", type=Path, default=DEFAULT_CONFIG)
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    s = Settings.load()
    db = Db(s.supabase_url, s.supabase_secret_key)
    storage = Storage(s.supabase_url, s.supabase_secret_key)
    items = load_config(args.config)

    http = commons.image_http()
    infos = commons.lookup_commons(http, [it["file"] for it in items], width=WIDTH) if items else {}
    ok = True
    for it in items:
        info = infos.get(it["file"], "Commons 응답에 없음")
        if isinstance(info, str):
            log.warning("저장하지 않음 %s (%s): %s", it["slug"], it["file"], info)
            ok = False
            continue
        data, ctype, ext = commons.download(http, info)
        path = storage.upload(BUCKET, f"{it['slug']}.{ext}", data, ctype)
        db.upsert("backgrounds", [{
            "slug": it["slug"], "file_title": info.file_title, "storage_path": path, "original_url": info.page_url,
            "author": info.author, "license": info.license, "license_url": info.license_url,
            "fetched_at": datetime.now(timezone.utc).isoformat(),
        }], on_conflict="slug")
        log.info("저장 %s → %s · %s / %s", it["slug"], path, info.author or "작가 미상", info.license)

    keep = {it["slug"] for it in items}
    for row in db.select("backgrounds", {"select": "slug"}):
        if row["slug"] not in keep:
            db.delete("backgrounds", {"slug": f"eq.{row['slug']}"})
            log.info("목록에서 빠져 기록 삭제: %s", row["slug"])
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
