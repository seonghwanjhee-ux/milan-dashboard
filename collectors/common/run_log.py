"""수집 작업 실행 이력(job_runs) 기록과 실패 알림."""
import logging
import traceback
from datetime import datetime, timezone
from urllib.parse import urlparse

import requests

from .db import Db
from .http import Blocked

log = logging.getLogger(__name__)


def send_alert(webhook_url: str, text: str) -> None:
    """수집 실패 알림. 주소가 없으면 로그만 남긴다."""
    if not webhook_url:
        log.warning("알림 주소 없음 — 알림 생략: %s", text)
        return
    host = urlparse(webhook_url).hostname or ""
    payload = {"content": text[:1900]} if "discord" in host else {"text": text[:4000]}
    try:
        requests.post(webhook_url, json=payload, timeout=15).raise_for_status()
    except requests.RequestException as e:
        log.error("알림 전송 실패: %s", e)


class JobRun:
    """with 블록 하나 = job_runs 한 행.

    정상 종료 → success (mark_partial()을 불렀으면 partial)
    Blocked 예외 → blocked, 그 외 예외 → failed. 예외는 삼키고 ok=False로 남긴다.
    """

    def __init__(self, db: Db, job_name: str, source: str, alert_webhook_url: str = ""):
        self.db = db
        self.job_name = job_name
        self.source = source
        self.alert_webhook_url = alert_webhook_url
        self.items = 0
        self.details: dict = {}
        self.warnings: list[str] = []
        self.ok = True
        self._id: int | None = None

    def add(self, n: int = 1) -> None:
        self.items += n

    def mark_partial(self, reason: str) -> None:
        self.warnings.append(reason)

    def __enter__(self) -> "JobRun":
        row = self.db.insert("job_runs", {"job_name": self.job_name, "source": self.source, "status": "running"})
        self._id = row["id"]
        log.info("[%s/%s] 시작 (run %s)", self.job_name, self.source, self._id)
        return self

    def __exit__(self, exc_type, exc, tb) -> bool:
        error = None
        if exc is None:
            status = "partial" if self.warnings else "success"
        elif isinstance(exc, Blocked):
            status, error = "blocked", str(exc)
        else:
            status = "failed"
            error = f"{exc_type.__name__}: {exc}\n" + "".join(traceback.format_tb(tb))[-1500:]
        self.ok = status in ("success", "partial")
        if self.warnings:
            self.details["warnings"] = self.warnings[:50]

        try:
            self.db.update("job_runs", {
                "status": status,
                "finished_at": datetime.now(timezone.utc).isoformat(),
                "items_processed": self.items,
                "error_message": error[:2000] if error else None,
                "details": self.details or None,
            }, {"id": f"eq.{self._id}"})
        except Exception as e:  # 기록 실패가 원래 에러를 가리지 않게
            log.error("job_runs 기록 실패: %s", e)

        log.info("[%s/%s] %s — %d건%s", self.job_name, self.source, status, self.items,
                 f" / {error.splitlines()[0]}" if error else "")
        if status in ("failed", "blocked"):
            send_alert(self.alert_webhook_url,
                       f"[밀란 대시보드] {self.job_name}/{self.source} {status}: {error.splitlines()[0]}")
        return True  # 예외를 삼키고 다음 소스 작업을 계속
