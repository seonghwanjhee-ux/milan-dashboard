"""유럽중앙은행(ECB) 기준 환율 → fx_rates. 요청 1회, 공개 자료.

연봉을 프리미어리그식 주급(파운드, 세전 ÷ 52주)과 원화로 바꿔 보여줄 때 쓴다.
"""
import logging
import re
from datetime import datetime, timezone

from ...common.db import Db
from ...common.http import HttpClient
from ...common.run_log import JobRun

log = logging.getLogger(__name__)

URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml"
CURRENCIES = ("GBP", "KRW", "USD")


def parse_rates(xml: str) -> tuple[str | None, dict[str, float]]:
    day = re.search(r"time=['\"](\d{4}-\d{2}-\d{2})['\"]", xml)
    rates = {c: float(r) for c, r in re.findall(r"currency=['\"]([A-Z]{3})['\"]\s+rate=['\"]([\d.]+)['\"]", xml) if c in CURRENCIES}
    return (day.group(1) if day else None), rates


def run_fx(db: Db, job_name: str, alert_webhook_url: str = "") -> bool:
    with JobRun(db, job_name, "ecb", alert_webhook_url) as run:
        day, rates = parse_rates(HttpClient(delay_sec=0.5, max_retries=2).get(URL).text)
        if not day or "GBP" not in rates:
            raise RuntimeError("ECB 환율 형식이 바뀐 것 같음")
        now = datetime.now(timezone.utc).isoformat()
        db.upsert("fx_rates", [{"currency": c, "rate": r, "rate_date": day, "updated_at": now} for c, r in rates.items()],
                  on_conflict="currency")
        run.add(len(rates))
        run.details = {"date": day, **rates}
    return run.ok
