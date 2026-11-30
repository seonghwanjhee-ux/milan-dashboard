"""환경변수 읽기. 로컬에서는 저장소 루트의 .env, Cloud Run에서는 작업 환경변수."""
import os
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

from dotenv import load_dotenv

KST = timezone(timedelta(hours=9))

# 로컬 실행 시 .env 읽기 (이미 설정된 환경변수는 덮어쓰지 않음)
load_dotenv(Path(__file__).resolve().parents[2] / ".env", override=False)


def current_season(now: datetime | None = None) -> int:
    """시즌 시작 연도. 7월부터 새 시즌으로 본다 (2026-11 → 2026, 2027-03 → 2026)."""
    now = now or datetime.now(KST)
    return now.year if now.month >= 7 else now.year - 1


@dataclass(frozen=True)
class Settings:
    supabase_url: str
    supabase_secret_key: str
    football_data_api_key: str
    alert_webhook_url: str
    season: int
    odds_api_key: str = ""

    @classmethod
    def load(cls) -> "Settings":
        def need(name: str) -> str:
            value = os.environ.get(name, "").strip()
            if not value:
                raise RuntimeError(f"환경변수 {name}가 비어 있습니다 (.env 확인)")
            return value

        return cls(
            supabase_url=need("SUPABASE_URL").rstrip("/"),
            supabase_secret_key=need("SUPABASE_SECRET_KEY"),
            football_data_api_key=os.environ.get("FOOTBALL_DATA_API_KEY", "").strip(),
            alert_webhook_url=os.environ.get("ALERT_WEBHOOK_URL", "").strip(),
            season=int(os.environ.get("SEASON") or current_season()),
            odds_api_key=os.environ.get("ODDS_API_KEY", "").strip(),
        )
