"""Understat 복구 여부 확인 (2026-11-02경부터 사이트 전체 점검 중).

복구 전: job_runs에 blocked로 남기고 알림은 보내지 않는다 (이미 아는 상태).
복구 감지: 알림 한 번. 복구 뒤 사이트 형식을 확인하고 xG 수집 모듈을 붙인다.
"""
import logging
from datetime import datetime, timezone

import requests

from ...common.db import Db
from ...common.http import USER_AGENT
from ...common.run_log import send_alert

log = logging.getLogger(__name__)

CHECK_URL = "https://understat.com/team/AC_Milan/{season}"
MAINTENANCE_MARKER = "We will come back soon"


def is_available(html: str, status_code: int) -> bool:
    return status_code == 200 and MAINTENANCE_MARKER not in html and "AC Milan" in html


def check_understat(db: Db, season: int, job_name: str, alert_webhook_url: str) -> bool:
    url = CHECK_URL.format(season=season)
    started = datetime.now(timezone.utc).isoformat()
    try:
        resp = requests.get(url, headers={"User-Agent": USER_AGENT}, timeout=30)
        available, note = is_available(resp.text, resp.status_code), f"HTTP {resp.status_code}"
    except requests.RequestException as e:
        available, note = False, f"{type(e).__name__}: {e}"

    previous = db.select("job_runs", {"select": "status", "source": "eq.understat",
                                      "order": "started_at.desc", "limit": "1"})
    was_available = bool(previous) and previous[0]["status"] == "success"

    db.insert("job_runs", {
        "job_name": job_name, "source": "understat", "started_at": started,
        "finished_at": datetime.now(timezone.utc).isoformat(),
        "status": "success" if available else "blocked",
        "error_message": None if available else f"사이트 이용 불가 ({note})",
        "details": {"check_only": True, "available": available},
    })
    log.info("Understat %s (%s)", "이용 가능" if available else "이용 불가", note)
    if available and not was_available:
        send_alert(alert_webhook_url, "[밀란 대시보드] Understat 복구 감지 — xG 수집 모듈을 붙일 차례입니다")
    return available
