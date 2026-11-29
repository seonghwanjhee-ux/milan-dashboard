"""세리에A 20팀 엠블럼: football-data.org 팀 목록 → Storage(team-crests) → teams.

엠블럼은 경기·일정·순위표에서 팀을 구분하는 작은 아이콘(64px 이하)으로만 쓴다.
원본 형식(SVG·PNG)을 그대로 저장한다. 월 1회(승격·강등 반영) + teams가 비어 있을 때 실행.
"""
import logging
from datetime import datetime, timezone

from ...common.db import Db
from ...common.http import HttpClient
from ...common.run_log import JobRun
from ...common.storage import Storage
from ..wikimedia.commons import image_http

log = logging.getLogger(__name__)

API = "https://api.football-data.org/v4"
BUCKET = "team-crests"
EXT = {"image/svg+xml": "svg", "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}


def parse_teams(data: dict) -> list[dict]:
    return [{
        "fd_team_id": t["id"], "name": t["name"], "short_name": t.get("shortName"), "tla": t.get("tla"),
        "crest_source_url": t.get("crest"),
    } for t in data.get("teams", []) if t.get("id") and t.get("name")]


def crest_ext(content_type: str, url: str) -> str | None:
    ctype = content_type.split(";")[0].strip().lower()
    if ctype in EXT:
        return EXT[ctype]
    tail = url.rsplit(".", 1)[-1].lower()
    return tail if tail in EXT.values() else None


def run_crests(api_key: str, db: Db, storage: Storage, job_name: str, alert_webhook_url: str = "",
               competition: str = "SA") -> bool:
    with JobRun(db, job_name, "football_data", alert_webhook_url) as run:
        if not api_key:
            raise RuntimeError("FOOTBALL_DATA_API_KEY가 비어 있습니다")
        api = HttpClient(delay_sec=7.0, max_retries=2)
        teams = parse_teams(api.get(f"{API}/competitions/{competition}/teams", {"X-Auth-Token": api_key}).json())
        if len(teams) < 18:
            raise RuntimeError(f"팀 {len(teams)}개 — 응답 형식을 확인")

        img = image_http()  # 요청 간 1초 이상, 재시도 2회
        saved, failed = [], []
        now = datetime.now(timezone.utc).isoformat()
        rows = []
        for t in teams:
            path = None
            if t["crest_source_url"]:
                try:
                    resp = img.get(t["crest_source_url"])
                    ext = crest_ext(resp.headers.get("Content-Type", ""), t["crest_source_url"])
                    if not ext:
                        raise ValueError(f"이미지 형식 아님: {resp.headers.get('Content-Type')}")
                    ctype = next(k for k, v in EXT.items() if v == ext)
                    path = storage.upload(BUCKET, f"{t['fd_team_id']}.{ext}", resp.content, ctype)
                    saved.append(t["name"])
                except Exception as e:
                    failed.append(f"{t['name']}: {e}")
                    log.warning("엠블럼 실패 %s: %s", t["name"], e)
            rows.append({**t, "crest_storage_path": path, "updated_at": now})
        db.upsert("teams", rows, on_conflict="fd_team_id")
        run.add(len(saved))
        run.details = {"teams": len(teams), "saved": len(saved), "failed": failed}
        if failed:
            run.mark_partial(f"엠블럼 실패 {len(failed)}건")
    return run.ok
