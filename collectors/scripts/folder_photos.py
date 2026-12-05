"""photos/players/ 폴더에 넣은 선수 사진을 사이트에 올린다.

  python -m collectors.scripts.folder_photos              # 폴더 사진 올리기
  python -m collectors.scripts.folder_photos --dry-run    # 무엇이 올라갈지만 보기
  python -m collectors.scripts.folder_photos --credit "AC Milan"   # 사진 밑 출처 표기
  python -m collectors.scripts.folder_photos --clear 16   # 16번 사진 빼기 (등번호 카드로)
  python -m collectors.scripts.folder_photos --no-commons # 폴더 사진이 없는 선수의 위키미디어 사진도 빼기

파일 이름 = 등번호. 예) photos/players/16.jpg → 16번 Maignan. 등번호가 없거나 겹치면 id14.jpg 처럼 선수 ID(/players/14).
jpg·jpeg·png·webp. 4:5 세로로 잘라(머리 쪽을 남김) 600×750 JPEG로 올린다.
올린 사진·뺀 자리는 잠금되어 밤마다 도는 위키미디어 자동 수집이 덮어쓰지 않는다.
photos/ 폴더는 .gitignore 에 있어 GitHub에 올라가지 않는다.
"""
import argparse
import hashlib
import io
import sys
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image, ImageOps

from ..common.db import Db
from ..common.settings import Settings
from ..common.storage import Storage

FOLDER = Path("photos/players")
BUCKET = "player-photos"
EXTS = {".jpg", ".jpeg", ".png", ".webp"}
W, H = 600, 750


def to_card(data: bytes) -> bytes:
    """4:5 세로로 자르고(위쪽 10% 지점 기준이라 머리가 안 잘림) 600×750 JPEG"""
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(data)))
    if img.mode in ("RGBA", "LA", "P"):
        # 투명 여백은 잘라내고, 남은 투명 부분은 흰 바탕으로
        img = img.convert("RGBA")
        box = img.getchannel("A").getbbox()
        if box:
            img = img.crop(box)
        bg = Image.new("RGB", img.size, (255, 255, 255))
        bg.paste(img, mask=img.getchannel("A"))
        img = bg
    img = img.convert("RGB")
    w, h = img.size
    if w / h > W / H:  # 옆으로 넓음 → 가운데 기준 좌우 자르기
        nw = round(h * W / H)
        img = img.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    else:              # 위아래로 김 → 머리 쪽을 남기고 아래 자르기
        nh = round(w * H / W)
        top = round((h - nh) * 0.1)
        img = img.crop((0, top, w, top + nh))
    out = io.BytesIO()
    img.resize((W, H), Image.LANCZOS).save(out, "JPEG", quality=86, optimize=True, progressive=True)
    return out.getvalue()


def lock_empty(db: Db, player_id: int, why: str) -> None:
    """사진 없음으로 잠금 (storage_path 비움 → 화면은 등번호 카드, 자동 수집은 건너뜀)"""
    db.upsert("player_images", [{
        "player_id": player_id, "source": "manual", "file_title": why, "storage_path": "",
        "original_url": "", "author": None, "license": "", "license_url": None, "is_locked": True,
        "fetched_at": datetime.now(timezone.utc).isoformat(),
    }], on_conflict="player_id")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true", help="올리지 않고 매칭 결과만")
    ap.add_argument("--credit", default=None, help="사진 밑 출처 표기 (예: AC Milan). 없으면 표기 안 함")
    ap.add_argument("--clear", nargs="+", metavar="등번호", help="이 등번호 선수 사진을 빼고 등번호 카드로")
    ap.add_argument("--no-commons", action="store_true", help="폴더 사진이 없는 선수의 위키미디어 사진도 뺀다")
    args = ap.parse_args()

    s = Settings.load()
    db = Db(s.supabase_url, s.supabase_secret_key)
    storage = Storage(s.supabase_url, s.supabase_secret_key)
    squad = db.select("players", {"select": "id,name,shirt_number", "in_squad": "eq.true"})
    by_shirt: dict[int, list[dict]] = {}
    for p in squad:
        if p["shirt_number"] is not None:
            by_shirt.setdefault(p["shirt_number"], []).append(p)
    by_id = {p["id"]: p for p in squad}

    def find(stem: str) -> tuple[dict | None, str]:
        if stem.lower().startswith("id") and stem[2:].isdigit():
            p = by_id.get(int(stem[2:]))
            return p, "" if p else f"선수 ID {stem[2:]} 없음 (스쿼드 밖)"
        if stem.isdigit():
            hits = by_shirt.get(int(stem), [])
            if len(hits) == 1:
                return hits[0], ""
            return None, f"등번호 {stem}: " + ("선수 없음" if not hits else "여러 명 → id<선수ID>.jpg 로")
        return None, "파일 이름은 등번호(16.jpg) 또는 id<선수ID>(id14.jpg)"

    if args.clear:
        for stem in args.clear:
            p, why = find(stem)
            if not p:
                print(f"  ✗ {stem}: {why}")
                continue
            if not args.dry_run:
                lock_empty(db, p["id"], "사진 뺌")
            print(f"  - {stem} {p['name']}: 사진 뺌")
        return 0

    files = sorted(f for f in FOLDER.glob("*") if f.suffix.lower() in EXTS) if FOLDER.exists() else []
    if not files and not args.no_commons:
        FOLDER.mkdir(parents=True, exist_ok=True)
        print(f"{FOLDER} 폴더가 비어 있어요. 16.jpg 처럼 등번호 이름으로 사진을 넣고 다시 실행하세요.")
        return 0

    done: set[int] = set()
    bad = 0
    for f in files:
        p, why = find(f.stem)
        if not p:
            print(f"  ✗ {f.name}: {why}")
            bad += 1
            continue
        if p["id"] in done:
            print(f"  ✗ {f.name}: {p['name']} 사진이 이미 있음 (파일 하나만)")
            bad += 1
            continue
        try:
            data = to_card(f.read_bytes())
        except Exception as e:  # noqa: BLE001 — 이미지가 아닌 파일 등
            print(f"  ✗ {f.name}: 이미지를 못 읽음 ({e})")
            bad += 1
            continue
        done.add(p["id"])
        print(f"  ✓ {f.name} → {p['shirt_number']} {p['name']} ({len(data) // 1024}KB)")
        if args.dry_run:
            continue
        # 경로에 내용 해시를 넣어, 같은 선수 사진을 바꿔도 브라우저 캐시에 옛 사진이 남지 않게
        path = storage.upload(BUCKET, f"manual/{p['id']}-{hashlib.sha1(data).hexdigest()[:8]}.jpg", data, "image/jpeg")
        db.upsert("player_images", [{
            "player_id": p["id"], "source": "manual", "file_title": f.name, "storage_path": path,
            "original_url": "", "author": args.credit, "license": "", "license_url": None, "is_locked": True,
            "fetched_at": datetime.now(timezone.utc).isoformat(),
        }], on_conflict="player_id")

    if args.no_commons:
        commons = db.select("player_images", {"select": "player_id", "source": "eq.commons"})
        for r in commons:
            if r["player_id"] in done or r["player_id"] not in by_id:
                continue
            if not args.dry_run:
                lock_empty(db, r["player_id"], "위키미디어 사진 뺌")
            print(f"  - {by_id[r['player_id']]['name']}: 위키미디어 사진 뺌 (등번호 카드)")

    print(f"{'(미리보기) ' if args.dry_run else ''}올림 {len(done)}명, 실패 {bad}개")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
