"""끝난 밀란 경기의 출전시간·선발 라인업·팀 기록 (ESPN 경기 요약, 키 없이 공개된 JSON).

Transfermarkt가 자동 수집을 막아서(2026-11-30) 경기마다 바뀌는 출전시간을 여기서 받는다.
- 이미 기록이 있는 경기는 건드리지 않는다 (Transfermarkt로 받은 지난 경기 그대로).
- 경기당 요청 1회 + 대회별 일정 1회. 기록이 다 찬 경기만 남으면 요청 없이 끝난다.
- 받은 뒤 대회별 시즌 출전시간(player_season_stats.minutes)을 경기별 기록 합계로 다시 맞춘다.
"""
import logging
from datetime import datetime, timedelta, timezone

from ...common.db import Db
from ...common.http import HttpClient
from ...common.ids import normalize_name
from ...common.run_log import JobRun
from ..wikipedia.league_phase import USER_AGENT
from . import parse

log = logging.getLogger(__name__)

API = "https://site.api.espn.com/apis/site/v2/sports/soccer"
LEAGUES = {"SA": "ita.1", "EL": "uefa.europa", "CL": "uefa.champions", "UCL3": "uefa.europa.conf", "CI": "ita.coppa_italia"}
LOOKBACK = timedelta(days=4)        # 이보다 오래된 경기는 다시 찾지 않는다 (지난 경기는 Transfermarkt 기록)
AFTER_KICKOFF = timedelta(hours=1, minutes=50)


def page_url(event_id: str) -> str:
    return f"https://www.espn.com/soccer/match/_/gameId/{event_id}"


def pending_matches(db: Db, season: int, now: datetime) -> list[dict]:
    """최근 끝났을 경기 중 출전시간·라인업·팀 기록 가운데 하나라도 없는 경기"""
    ms = db.select("matches", {"select": "id,competition_code,kickoff_at,is_home", "season": f"eq.{season}",
                               "kickoff_at": f"gte.{(now - LOOKBACK).isoformat()}", "order": "kickoff_at"})
    ms = [m for m in ms if m["competition_code"] in LEAGUES
          and datetime.fromisoformat(m["kickoff_at"]) <= now - AFTER_KICKOFF]
    if not ms:
        return []
    ids = ",".join(str(m["id"]) for m in ms)
    has_stats = {r["match_id"] for r in db.select("player_match_stats", {"select": "match_id", "match_id": f"in.({ids})"})}
    lineups = {r["match_id"]: r["source_name"] for r in db.select("match_lineups", {
        "select": "match_id,source_name", "kind": "eq.actual", "match_id": f"in.({ids})"})}
    has_team = {r["match_id"] for r in db.select("match_team_stats", {"select": "match_id", "match_id": f"in.({ids})"})}
    out = []
    for m in ms:
        need = {
            "players": m["id"] not in has_stats,
            # 기사로 잡은 '공식 선발'은 경기 뒤 실제 기록으로 바꾼다
            "lineup": lineups.get(m["id"]) not in ("Transfermarkt", "ESPN"),
            "team": m["id"] not in has_team,
        }
        if any(need.values()):
            out.append({**m, "need": need})
    return out


def _map_players(db: Db, rows: list[dict]) -> tuple[dict[str, int], list[str]]:
    """ESPN 선수 id → player_id. 저장된 매핑 → 등번호+성 → 이름 순. 새로 맞춘 건 저장해 둔다."""
    known = {r["source_player_id"]: r["player_id"] for r in db.select(
        "player_source_ids", {"select": "player_id,source_player_id", "source": "eq.espn"})}
    players = db.select("players", {"select": "id,name,shirt_number,in_squad"})
    full = {normalize_name(p["name"]): p["id"] for p in players}
    out, new, missing = {}, [], []
    for r in rows:
        pid = known.get(r["espn_id"])
        if pid is None:
            key = normalize_name(r["name"])
            last = key.split(" ")[-1]
            by_shirt = [p for p in players if p["in_squad"] and p["shirt_number"] == r["shirt"]]
            if len(by_shirt) == 1 and normalize_name(by_shirt[0]["name"]).split(" ")[-1] == last:
                pid = by_shirt[0]["id"]
            elif key in full:
                pid = full[key]
            else:
                hits = [p["id"] for p in players if p["in_squad"] and normalize_name(p["name"]).split(" ")[-1] == last]
                pid = hits[0] if len(hits) == 1 else None
            if pid is not None:
                new.append({"player_id": pid, "source": "espn", "source_player_id": r["espn_id"], "source_name": r["name"]})
        if pid is None:
            missing.append(r["name"])
        else:
            out[r["espn_id"]] = pid
    if new:
        db.insert_ignore("player_source_ids", new, on_conflict="source,source_player_id")
    return out, missing


def sync_season_minutes(db: Db, season: int, comps: set[str]) -> int:
    """대회별 시즌 출전시간 = 경기별 기록 합계. 줄어드는 방향으로는 고치지 않는다."""
    rows = db.select("player_match_stats", {
        "select": "player_id,minutes,matches!inner(competition_code,season)",
        "matches.season": f"eq.{season}", "participation": "eq.played"})
    total: dict[tuple[int, str], int] = {}
    for r in rows:
        comp = r["matches"]["competition_code"]
        if comp in comps:
            total[(r["player_id"], comp)] = total.get((r["player_id"], comp), 0) + (r["minutes"] or 0)
    existing = {(r["player_id"], r["competition_code"]): r["minutes"] for r in db.select("player_season_stats", {
        "select": "player_id,competition_code,minutes", "season": f"eq.{season}"})}
    update, insert = [], []
    for (pid, comp), m in total.items():
        if (pid, comp) not in existing:
            insert.append({"player_id": pid, "season": season, "competition_code": comp, "source": "espn", "minutes": m})
        elif m > (existing[(pid, comp)] or 0):
            update.append({"player_id": pid, "season": season, "competition_code": comp, "minutes": m})
    db.upsert("player_season_stats", update, on_conflict="player_id,season,competition_code")
    db.upsert("player_season_stats", insert, on_conflict="player_id,season,competition_code")
    return len(update) + len(insert)


def run_espn(db: Db, season: int, job_name: str, alert_webhook_url: str = "", now: datetime | None = None) -> bool:
    now = now or datetime.now(timezone.utc)
    todo = pending_matches(db, season, now)
    if not todo:
        return True  # 할 일 없음 — 실행 기록도 남기지 않는다
    with JobRun(db, job_name, "espn", alert_webhook_url) as run:
        http = HttpClient(delay_sec=1.0, max_retries=2, user_agent=USER_AGENT)
        schedules: dict[str, dict] = {}
        done, comps = [], set()
        for m in todo:
            league = LEAGUES[m["competition_code"]]
            if league not in schedules:
                schedules[league] = http.get(f"{API}/{league}/teams/{parse.MILAN_ESPN_ID}/schedule",
                                             params={"season": str(season)}).json()
            event = parse.find_event(schedules[league], datetime.fromisoformat(m["kickoff_at"]))
            if event is None:
                run.mark_partial(f"ESPN 일정에서 경기 {m['id']}를 못 찾음")
                continue
            data = parse.parse_summary(http.get(f"{API}/{league}/summary", params={"event": event}).json())
            if data is None:
                continue  # 아직 안 끝남 → 다음 실행 때
            ids, missing = _map_players(db, data["players"])
            played = {p["name"] for p in data["players"] if p["participation"] == "played"}
            missing = [n for n in missing if n in played]  # 안 뛴 유스 교체 명단은 DB에 없어도 괜찮다
            if missing:
                run.mark_partial(f"경기 {m['id']} 이름을 못 맞춘 선수: {', '.join(missing[:5])}")
            stamp = datetime.now(timezone.utc).isoformat()
            if m["need"]["players"]:
                rows = [{"player_id": ids[p["espn_id"]], "match_id": m["id"], "source": "espn",
                         **{k: p[k] for k in ("participation", "started", "minutes", "goals", "assists",
                                              "yellow_cards", "red_cards", "sub_on_minute", "sub_off_minute")}}
                        for p in data["players"] if p["espn_id"] in ids]
                db.upsert("player_match_stats", rows, on_conflict="player_id,match_id")
                comps.add(m["competition_code"])
            starters = [p for p in data["players"] if p["started"]]
            if m["need"]["lineup"] and len(starters) >= 7:
                placed = parse.place(starters, data["formation"])
                db.upsert("match_lineups", [{
                    "match_id": m["id"], "kind": "actual", "formation": data["formation"],
                    "players": [{"player_id": ids.get(p["espn_id"]), "name": p["name"].split(" ")[-1], "shirt": p["shirt"],
                                 "x": p["x"], "y": p["y"], "captain": False} for p in placed],
                    "source_name": "ESPN", "source_url": page_url(event), "article_id": None, "updated_at": stamp,
                }], on_conflict="match_id,kind")
            if m["need"]["team"] and data["stats"]:
                db.upsert("match_team_stats", [{"match_id": m["id"], "stats": data["stats"],
                                                "source_url": page_url(event), "updated_at": stamp}], on_conflict="match_id")
            done.append(m["id"])
        if comps:
            run.details["season_minutes_rows"] = sync_season_minutes(db, season, comps)
        run.details["matches"] = done
        run.add(len(done))
    return run.ok
