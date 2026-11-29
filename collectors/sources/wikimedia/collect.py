"""선수 사진: Wikidata → Wikimedia Commons → Supabase Storage(player-photos) → player_images.

- 대상: 1군 중 사진이 아직 없는 선수 (새로 들어온 선수 포함). is_locked 사진은 건드리지 않는다.
- 사진은 600px 썸네일을 그대로 저장하고 편집하지 않는다 (화면에서 CSS로만 자른다).
- Wikidata에 없거나 대표 이미지가 없거나 라이선스가 맞지 않으면 저장하지 않고 실행 기록에 명단을 남긴다.
"""
import logging
from datetime import datetime, timezone

from ...common.db import Db
from ...common.http import HttpClient
from ...common.run_log import JobRun
from ...common.storage import Storage
from . import commons

log = logging.getLogger(__name__)
BUCKET = "player-photos"


def save_photo(http: HttpClient, db: Db, storage: Storage, player_id: int, img: commons.CommonsImage,
               source: str = "commons", locked: bool = False) -> str:
    """썸네일을 받아 Storage에 올리고 player_images에 기록. 저장 경로를 돌려준다."""
    data, ctype, ext = commons.download(http, img)
    path = storage.upload(BUCKET, f"{player_id}.{ext}", data, ctype)
    db.upsert("player_images", [{
        "player_id": player_id, "source": source, "file_title": img.file_title, "storage_path": path,
        "original_url": img.page_url, "author": img.author, "license": img.license,
        "license_url": img.license_url, "is_locked": locked,
        "fetched_at": datetime.now(timezone.utc).isoformat(),
    }], on_conflict="player_id")
    return path


def run_player_photos(http: HttpClient, db: Db, storage: Storage, job_name: str, alert_webhook_url: str = "",
                      only_missing: bool = True) -> bool:
    with JobRun(db, job_name, "wikimedia", alert_webhook_url) as run:
        squad = db.select("player_source_ids", {
            "select": "player_id,source_player_id,players!inner(name,in_squad)",
            "source": "eq.transfermarkt", "players.in_squad": "eq.true",
        })
        existing = {r["player_id"]: r["is_locked"] for r in db.select("player_images", {"select": "player_id,is_locked"})}
        targets = [r for r in squad if not existing.get(r["player_id"]) and (not only_missing or r["player_id"] not in existing)]
        names = {r["player_id"]: r["players"]["name"] for r in squad}
        run.details = {"squad": len(squad), "targets": len(targets), "saved": [], "no_image": [], "rejected": [], "failed": []}
        if not targets:
            log.info("사진을 받을 선수가 없음")
            return run.ok

        # 1) Wikidata: TM ID → 항목·대표 이미지 (한 번에 묶어 조회)
        hits = commons.lookup_wikidata(http, [r["source_player_id"] for r in targets])
        db.upsert("player_source_ids", [
            {"player_id": r["player_id"], "source": "wikidata", "source_player_id": hits[r["source_player_id"]].qid,
             "source_name": r["players"]["name"]}
            for r in targets if r["source_player_id"] in hits
        ], on_conflict="player_id,source")

        with_file = {r["player_id"]: hits[r["source_player_id"]].file_title for r in targets
                     if r["source_player_id"] in hits and hits[r["source_player_id"]].file_title}
        for r in targets:
            if r["player_id"] not in with_file:
                why = "Wikidata에 없음" if r["source_player_id"] not in hits else "대표 이미지(P18) 없음"
                run.details["no_image"].append(f"{names[r['player_id']]} ({why})")

        # 2) Commons: 라이선스·작가 확인 후 저장
        infos = commons.lookup_commons(http, sorted(set(with_file.values())))
        for pid, title in with_file.items():
            info = infos.get(title, "Commons 응답에 없음")
            if isinstance(info, str):
                run.details["rejected"].append(f"{names[pid]}: {info}")
                log.info("사진 제외 %s — %s", names[pid], info)
                continue
            try:
                save_photo(http, db, storage, pid, info)
                run.details["saved"].append(names[pid])
                run.add()
            except Exception as e:  # 한 명 실패가 나머지를 막지 않게
                run.details["failed"].append(f"{names[pid]}: {e}")
                log.warning("사진 저장 실패 %s: %s", names[pid], e)
        if run.details["failed"]:
            run.mark_partial(f"사진 저장 실패 {len(run.details['failed'])}건")
        log.info("사진 저장 %d · 이미지 없음 %d · 라이선스 제외 %d · 실패 %d", len(run.details["saved"]),
                 len(run.details["no_image"]), len(run.details["rejected"]), len(run.details["failed"]))
    return run.ok
