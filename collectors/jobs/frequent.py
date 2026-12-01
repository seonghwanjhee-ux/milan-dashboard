"""경기 시간에 맞춰 도는 작업 (milan-frequent). 1시간마다 깨어나서 지금 필요한 것만 받고 끝낸다.

언제 무엇을 받나 (plan() 참고)
- 매일 아침 1번 (KST 06시대, 실패하면 다음 시간에 다시): 전부 — 경기·순위·득점, 위키백과, 환율, 배당, Understat 확인
  (매달 1일에는 세리에A 엠블럼도)
- 세리에A 경기나 밀란 경기가 끝난 직후 (킥오프 1시간 45분 ~ 4시간 뒤): football-data 경기 결과·순위·득점 순위
- 밀란 경기가 끝난 뒤 하루 동안 3시간마다: 위키백과 시즌 기록(출장·골·카드)·유로파 순위 (편집자가 늦게 고쳐서)
- 밀란 경기가 끝난 뒤 4일 안에, 기록이 빠진 경기가 있으면: ESPN 출전시간·라인업·팀 기록
- 밀란 경기 4시간 전 안쪽: 배당 한 번 더 (3시간 안에 받았으면 건너뜀)
할 일이 없으면 DB 조회 몇 번만 하고 끝난다.

실행: 저장소 루트에서  python -m collectors.jobs.frequent [--all]
"""
import argparse
import logging
import sys
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

from ..common.db import Db
from ..common.settings import KST, Settings
from ..common.storage import Storage
from ..sources.ecb.fx import run_fx
from ..sources.espn.collect import LOOKBACK, pending_matches, run_espn
from ..sources.football_data.collect import run_football_data
from ..sources.football_data.crests import run_crests
from ..sources.odds.collect import run_odds
from ..sources.understat.check import check_understat
from ..sources.wikipedia.league_phase import run_league_phase
from ..sources.wikipedia.season import run_wikipedia_season

JOB_NAME = "milan-frequent"
DAILY_HOUR_KST = 6                      # ECB 환율(전날 16시 CET 발표) 뒤, 아침에 볼 때 최신이 되게
FINISHED_AFTER = timedelta(hours=1, minutes=45)
RESULT_WINDOW = timedelta(hours=4)      # 이 안에 끝난 경기가 있으면 결과·순위를 받는다
WIKI_WINDOW = timedelta(hours=30)
WIKI_EVERY = timedelta(hours=3)
ODDS_BEFORE = timedelta(hours=4)
ODDS_EVERY = timedelta(hours=3)
# ESPN은 User-Agent에 'bot'이 들어간 요청을 403으로 막는다 (2026-12-01 확인). 이름을 바꿔 피해 가지 않고 꺼 둔다.
# 허용된 다른 출전시간 소스를 찾으면 그쪽으로 바꾼다. 다시 켜려면 True.
ESPN_ENABLED = False

log = logging.getLogger(__name__)


@dataclass
class Plan:
    daily: bool = False
    football_data: bool = False
    wikipedia: bool = False
    espn: bool = False
    odds: bool = False
    crests: bool = False
    why: list[str] = field(default_factory=list)


def _t(s: str) -> datetime:
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def plan(now: datetime, milan: list[dict], league: list[dict], last_ok: dict[str, datetime],
         espn_pending: bool, has_teams: bool) -> Plan:
    """milan: 밀란 경기 [{kickoff_at, result}], league: 리그 경기 [{kickoff_at}], last_ok: 소스별 마지막 성공 시각"""
    p = Plan()
    kst = now.astimezone(KST)
    today_6 = kst.replace(hour=DAILY_HOUR_KST, minute=0, second=0, microsecond=0)
    if kst >= today_6 and last_ok.get("ecb", datetime.min.replace(tzinfo=timezone.utc)) < today_6:
        p.daily = p.football_data = p.wikipedia = p.odds = True
        p.why.append("매일 아침 전체 갱신")
        if kst.day == 1 or not has_teams:
            p.crests = True

    def ended(kick: datetime, window: timedelta) -> bool:
        return now - window <= kick <= now - FINISHED_AFTER

    if any(ended(_t(m["kickoff_at"]), RESULT_WINDOW) for m in milan + league):
        p.football_data = True
        p.why.append("방금 끝난 경기 → 결과·순위")
    # 결과가 아직 안 들어온 밀란 경기 (football-data가 늦을 때) → 들어올 때까지
    if any(m["result"] is None and ended(_t(m["kickoff_at"]), timedelta(days=2)) for m in milan):
        p.football_data = True
        p.why.append("밀란 경기 결과 대기")

    wiki_last = last_ok.get("wikipedia", datetime.min.replace(tzinfo=timezone.utc))
    if any(ended(_t(m["kickoff_at"]), WIKI_WINDOW) for m in milan) and now - wiki_last >= WIKI_EVERY:
        p.wikipedia = True
        p.why.append("밀란 경기 뒤 위키백과 기록")

    if espn_pending:
        p.espn = True
        p.why.append("출전시간·라인업 빠진 경기")

    odds_last = last_ok.get("odds", datetime.min.replace(tzinfo=timezone.utc))
    if any(now < _t(m["kickoff_at"]) <= now + ODDS_BEFORE for m in milan) and now - odds_last >= ODDS_EVERY:
        p.odds = True
        p.why.append("킥오프 전 배당")
    return p


def last_success(db: Db) -> dict[str, datetime]:
    """소스별 마지막 성공 시각. 단 ecb(아침 전체 갱신 표시)는 실패해도 시도한 시각으로 친다
    — 환율 서버가 하루 종일 죽어 있을 때 매시간 전체 갱신을 다시 돌지 않게."""
    rows = db.select("job_runs", {"select": "source,started_at,status",
                                  "source": "in.(ecb,wikipedia,odds,football_data)",
                                  "started_at": f"gte.{(datetime.now(timezone.utc) - timedelta(days=3)).isoformat()}",
                                  "order": "started_at.desc"})
    out: dict[str, datetime] = {}
    for r in rows:
        if r["source"] == "ecb" or r["status"] in ("success", "partial"):
            out.setdefault(r["source"], _t(r["started_at"]))
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--all", action="store_true", help="시간 상관없이 전부 받기 (손으로 돌릴 때)")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    settings = Settings.load()
    db = Db(settings.supabase_url, settings.supabase_secret_key)
    now = datetime.now(timezone.utc)

    around = {"kickoff_at": f"gte.{(now - timedelta(days=2)).isoformat()}"}
    milan = db.select("matches", {"select": "id,competition_code,kickoff_at,result", "season": f"eq.{settings.season}",
                                  **around, "order": "kickoff_at"})
    milan = [m for m in milan if _t(m["kickoff_at"]) <= now + timedelta(days=1)]
    league = db.select("league_results", {"select": "kickoff_at", "season": f"eq.{settings.season}",
                                          "kickoff_at": f"gte.{(now - RESULT_WINDOW).isoformat()}"})
    league = [m for m in league if _t(m["kickoff_at"]) <= now]
    espn_pending = ESPN_ENABLED and bool(pending_matches(db, settings.season, now))
    has_teams = bool(db.select("teams", {"select": "fd_team_id", "limit": "1"}))

    p = plan(now, milan, league, last_success(db), espn_pending, has_teams)
    if args.all:
        p = Plan(daily=True, football_data=True, wikipedia=True, espn=ESPN_ENABLED, odds=True, crests=not has_teams, why=["--all"])
    log.info("이번 실행: %s", ", ".join(p.why) or "할 일 없음")

    ok = True
    if p.football_data:
        ok = run_football_data(settings.football_data_api_key, db, settings.season, JOB_NAME, settings.alert_webhook_url) and ok
    if p.espn:
        ok = run_espn(db, settings.season, JOB_NAME, settings.alert_webhook_url, now) and ok
    if p.wikipedia:
        # 유로파리그 리그 페이즈 순위: 밀란이 이번 시즌 유로파리그 경기가 있을 때만
        if db.select("matches", {"select": "id", "season": f"eq.{settings.season}", "competition_code": "eq.EL", "limit": "1"}):
            ok = run_league_phase(db, settings.season, JOB_NAME, settings.alert_webhook_url) and ok
        # 밀란 대회별 출장·골·도움·카드, 1군 명단·등번호
        ok = run_wikipedia_season(db, settings.season, JOB_NAME, settings.alert_webhook_url) and ok
    if p.odds:
        ok = run_odds(settings.odds_api_key, db, JOB_NAME, settings.alert_webhook_url) and ok
    if p.daily:
        ok = run_fx(db, JOB_NAME, settings.alert_webhook_url) and ok
        # Understat은 점검 중이 예상된 상태라 작업 성공 여부에 넣지 않음
        check_understat(db, settings.season, JOB_NAME, settings.alert_webhook_url)
    if p.crests:  # 승격·강등 반영 (매달 1일) 또는 아직 한 번도 안 받았을 때
        storage = Storage(settings.supabase_url, settings.supabase_secret_key)
        ok = run_crests(settings.football_data_api_key, db, storage, JOB_NAME, settings.alert_webhook_url) and ok
    return 0 if ok else 1


__all__ = ["plan", "Plan", "LOOKBACK"]

if __name__ == "__main__":
    sys.exit(main())
