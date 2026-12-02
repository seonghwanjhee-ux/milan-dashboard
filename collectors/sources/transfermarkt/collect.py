"""Transfermarkt 수집 → Supabase 저장.

하루 1회 (야간 작업):
  1. 스쿼드: 선수 정보·계약·현재 시장가치          요청 1회
  2. 클럽 일정: 유로파리그·코파 보충, 대회 목록       요청 1회
  3. 대회별 선수 기록 (세리에A·유로파리그·코파…)      대회당 요청 1회
  4. 현재 부상·징계                                요청 1회
  5. 경기별 선수 기록                              선수당 요청 1회
     → 끝난 경기 중 기록이 없는 경기가 있을 때, 또는 월요일만
  6. 선수별 이력(시장가치·이적·부상)                선수당 요청 3회
     → 새 선수, 시장가치가 바뀐 선수 + 요일별로 나눈 주간 갱신(선수마다 주 1회, 하루 4명 안팎)
     → 사이트가 요청 제한(405)을 걸면 그날은 멈추고 다음 실행 때 이어서
  7. 끝난 경기 선발 라인업·포메이션                  경기당 요청 1회
  8. 끝난 경기 팀 기록(점유율·슈팅·코너·파울 등)      경기당 요청 1회
     → 7·8 모두 아직 없는 경기만 (보통 하루 0~1경기)
"""
import logging
from datetime import date, datetime, time, timezone
from zoneinfo import ZoneInfo

from ...common.db import Db
from ...common.http import Blocked, HttpClient
from ...common.ids import PlayerIds
from ...common.run_log import JobRun
from ...common.settings import KST
from . import parse

log = logging.getLogger(__name__)

BASE = "https://www.transfermarkt.com"
CLUB_SLUG, CLUB_ID = "ac-mailand", 5
LEAGUE = "IT1"  # 세리에A (일정 페이지에서 대회를 못 읽을 때 대비)
JSON_HEADERS = {"Accept": "application/json"}
WEEKLY_REFRESH_WEEKDAY = 0  # 월요일(KST)
MAX_INJURY_PAGES = 10  # 한 쪽 15건 → 150건까지
MAX_LINEUPS_PER_RUN = 25  # 처음 한 번은 시즌 지난 경기 전부, 그 뒤로는 새 경기만
ITALY = ZoneInfo("Europe/Rome")  # Transfermarkt 일정 시각 기준
# football-data 무료 등급이 주는 대회: 이 대회 경기는 Transfermarkt로 넣지 않고 번호만 연결
FOOTBALL_DATA_COMPETITIONS = {"SA", "CL"}


def fixture_to_match(f: dict, code: str, name: str, season: int) -> dict:
    """Transfermarkt 일정 한 줄 → matches 행 (밀란 기준 점수, UTC 시각)."""
    tbd = f["local_time"] is None
    local = datetime.combine(f["date"], time(*(f["local_time"] or (0, 0))), tzinfo=ITALY)
    finished = f["home_goals"] is not None
    ours, theirs = ((f["home_goals"], f["away_goals"]) if f["is_home"] else (f["away_goals"], f["home_goals"]))
    return {
        "tm_match_id": f["tm_match_id"],
        "competition_code": code,
        "competition_name": name,
        "season": season,
        "matchday": f["matchday"],
        "stage": None if f["matchday"] else f["round_label"] or None,
        "kickoff_at": local.astimezone(timezone.utc).isoformat(),
        "kickoff_time_tbd": tbd,
        # football-data 상태값과 맞춤: 시각 확정 TIMED, 미정 SCHEDULED
        "status": "FINISHED" if finished else ("SCHEDULED" if tbd else "TIMED"),
        "is_home": f["is_home"],
        "opponent_name": f["opponent_name"],
        "milan_goals": ours,
        "opponent_goals": theirs,
    }


def _iso(d: date | None) -> str | None:
    return d.isoformat() if d else None


def _dedupe(rows: list[dict], keys: tuple[str, ...]) -> list[dict]:
    """한 번의 업서트에 같은 키가 두 번 있으면 Postgres가 거부하므로 마지막 것만 남긴다."""
    return list({tuple(r[k] for k in keys): r for r in rows}.values())


ABSENCE_KEY = ("player_id", "kind", "started_on")


class TransfermarktCollector:
    def __init__(self, http: HttpClient, db: Db, ids: PlayerIds, season: int, run: JobRun):
        self.http, self.db, self.ids, self.season, self.run = http, db, ids, season, run

    # 1. 스쿼드 ------------------------------------------------------------
    def squad(self) -> list[dict]:
        html = self.http.get(f"{BASE}/{CLUB_SLUG}/kader/verein/{CLUB_ID}/saison_id/{self.season}/plus/1").text
        squad = parse.parse_squad(html)
        squad_ids = []
        for p in squad:
            pid, created = self.ids.ensure_master(p["tm_id"], p["name"])
            p["player_id"], p["is_new"] = pid, created
            squad_ids.append(pid)
        # players.id는 DB가 매기는 칸이라 업서트 대신 선수별 수정 (28회 정도)
        for p in squad:
            self.db.update("players", {
                "name": p["name"], "position": p["position"],
                "position_group": p["position_group"], "shirt_number": p["shirt_number"],
                "birth_date": _iso(p["birth_date"]), "nationality": p["nationality"],
                "height_cm": p["height_cm"], "foot": p["foot"], "joined_on": _iso(p["joined_on"]),
                "contract_until": _iso(p["contract_until"]), "in_squad": True,
            }, {"id": f"eq.{p['player_id']}"})
        # 스쿼드에서 빠진 선수는 기록은 두고 1군 표시만 해제
        self.db.update("players", {"in_squad": False},
                       {"in_squad": "eq.true", "id": f"not.in.({','.join(map(str, squad_ids))})"})
        self.run.add(len(squad))
        self.run.details["squad"] = len(squad)
        return squad

    # 2. 대회별 선수 기록 ----------------------------------------------------
    def season_stats(self, competitions: dict[str, str]) -> None:
        """competitions: 우리 대회 코드 → Transfermarkt 대회 코드 (예: {'SA': 'IT1', 'EL': 'EL'}).

        총계는 저장하지 않는다. 대회별 합이 Transfermarkt 전체 대회 표와 선수별로 일치함을
        2026-11-23에 확인했고, 화면에서 더해 쓴다.
        """
        per_comp = {}
        for code, tm_comp in competitions.items():
            url = f"{BASE}/{CLUB_SLUG}/leistungsdaten/verein/{CLUB_ID}/reldata/{tm_comp}%26{self.season}/plus/1"
            stats = parse.parse_season_stats(self.http.get(url).text)
            rows = []
            for s in stats:
                # 시즌 중 떠난 선수도 기록이 있으면 선수로 만든다 (1군 표시는 안 함)
                pid, created = self.ids.ensure_master(s["tm_id"], s["name"])
                if created:
                    self.db.update("players", {"in_squad": False}, {"id": f"eq.{pid}"})
                rows.append({"player_id": pid, "season": self.season, "competition_code": code,
                             "source": "transfermarkt",
                             **{k: v for k, v in s.items() if k not in ("tm_id", "name")}})
            rows = _dedupe(rows, ("player_id", "season", "competition_code"))
            self.db.upsert("player_season_stats", rows, on_conflict="player_id,season,competition_code")
            self.run.add(len(rows))
            per_comp[code] = len(rows)
        self.run.details["season_stats"] = per_comp

    # 3. 현재 부상·징계 ------------------------------------------------------
    def current_absences(self) -> None:
        html = self.http.get(f"{BASE}/{CLUB_SLUG}/sperrenundverletzungen/verein/{CLUB_ID}").text
        absences = parse.parse_current_absences(html)
        rows = []
        for a in absences:
            pid, _ = self.ids.ensure_master(a["tm_id"], a["name"])
            rows.append({"player_id": pid, "kind": a["kind"], "reason": a["reason"],
                         "started_on": _iso(a["started_on"]), "until_on": _iso(a["until_on"]),
                         "games_missed": a["games_missed"], "is_current": True})
        rows = _dedupe(rows, ABSENCE_KEY)
        self.db.upsert("absences", rows, on_conflict="player_id,kind,started_on")
        # 목록에서 사라진 결장은 현재 결장 해제
        current = self.db.select("absences", {"select": "id,player_id,kind,started_on", "is_current": "eq.true"})
        keep = {(r["player_id"], r["kind"], r["started_on"]) for r in rows}
        stale = [str(r["id"]) for r in current if (r["player_id"], r["kind"], r["started_on"]) not in keep]
        if stale:
            self.db.update("absences", {"is_current": False}, {"id": f"in.({','.join(stale)})"})
        self.run.add(len(rows))
        self.run.details["current_absences"] = len(rows)
        self.run.details["absences_cleared"] = len(stale)

    # 3-1. 일정 보충 (유로파리그·코파 등) --------------------------------------
    def fixtures(self) -> dict[str, str]:
        """일정 보충 후, 이번 시즌 밀란이 나가는 대회 {우리 코드: Transfermarkt 코드}를 돌려준다."""
        html = self.http.get(f"{BASE}/{CLUB_SLUG}/spielplan/verein/{CLUB_ID}/saison_id/{self.season}").text
        fixtures = parse.parse_fixtures(html)

        supplement, linkable = [], []
        competitions: dict[str, str] = {}
        unknown: set[str] = set()
        for f in fixtures:
            code_name = parse.COMPETITIONS.get(f["competition"])
            if not code_name:
                unknown.add(f["competition"])
                continue
            code, name = code_name
            if f["tm_competition_id"]:
                competitions[code] = f["tm_competition_id"]
            if code in FOOTBALL_DATA_COMPETITIONS:
                linkable.append((code, f))
            else:
                supplement.append(fixture_to_match(f, code, name, self.season))

        supplement = _dedupe(supplement, ("tm_match_id",))
        self.db.upsert("matches", supplement, on_conflict="tm_match_id")

        # football-data 경기에 Transfermarkt 번호 연결: 같은 대회·이탈리아 날짜·홈/원정
        fd_rows = self.db.select("matches", {
            "select": "id,competition_code,kickoff_at,is_home,tm_match_id",
            "competition_code": f"in.({','.join(sorted(FOOTBALL_DATA_COMPETITIONS))})",
            "fd_match_id": "not.is.null"})
        by_key = {(r["competition_code"],
                   datetime.fromisoformat(r["kickoff_at"]).astimezone(ITALY).date(), r["is_home"]): r
                  for r in fd_rows}
        linked = 0
        for code, f in linkable:
            row = by_key.get((code, f["date"], f["is_home"]))
            if row and row["tm_match_id"] != f["tm_match_id"]:
                self.db.update("matches", {"tm_match_id": f["tm_match_id"]}, {"id": f"eq.{row['id']}"})
                linked += 1
        self.run.add(len(supplement))
        self.run.details["fixtures_supplement"] = len(supplement)
        self.run.details["fixtures_by_competition"] = {
            c: sum(1 for m in supplement if m["competition_code"] == c)
            for c in sorted({m["competition_code"] for m in supplement})}
        self.run.details["fixtures_linked"] = linked
        for name in sorted(unknown):
            self.run.mark_partial(f"모르는 대회 '{name}' — 일정·기록 모두 건너뜀")
        if "SA" not in competitions:  # 일정 페이지에서 리그를 못 읽어도 리그 기록은 받는다
            competitions["SA"] = LEAGUE
        self.run.details["competitions"] = competitions
        return competitions

    # 4-1. 경기별 선수 기록 -----------------------------------------------------
    def match_logs(self, squad: list[dict], today: date) -> None:
        """끝난 경기 중 기록이 없는 경기가 있거나 월요일이면, 1군 전원의 경기별 기록을 받는다.

        /ceapi/performance-game/{선수}는 커리어 전체가 오지만 gzip으로 선수당 수십 KB라
        새 경기가 끝난 날에만 받는다. xG·xA 칸은 보내지 않아서 Understat 값을 덮어쓰지 않는다.
        """
        finished = self.db.select("matches", {"select": "id,tm_match_id", "season": f"eq.{self.season}",
                                              "result": "not.is.null", "tm_match_id": "not.is.null"})
        by_tm = {m["tm_match_id"]: m["id"] for m in finished}
        covered = {r["match_id"] for r in self.db.select("player_match_stats",
                                                          {"select": "match_id", "source": "eq.transfermarkt"})}
        missing = [m["id"] for m in finished if m["id"] not in covered]
        self.run.details["match_logs_missing_matches"] = len(missing)
        if not missing and today.weekday() != WEEKLY_REFRESH_WEEKDAY:
            self.run.details["match_logs_players"] = 0
            return

        done, unknown = 0, set()
        for p in squad:
            try:
                data = self.http.get(f"{BASE}/ceapi/performance-game/{p['tm_id']}", JSON_HEADERS).json()
                rows = []
                for g in parse.parse_match_performance(data, self.season):
                    match_id = by_tm.get(g["tm_match_id"])
                    if match_id is None:  # 아직 결과가 안 들어온 경기 등 → 다음 실행 때
                        unknown.add(g["tm_match_id"])
                        continue
                    rows.append({"player_id": p["player_id"], "match_id": match_id, "source": "transfermarkt",
                                 **{k: v for k, v in g.items() if k != "tm_match_id"}})
                self.db.upsert("player_match_stats", _dedupe(rows, ("player_id", "match_id")),
                               on_conflict="player_id,match_id")
                self.run.add(len(rows))
                done += 1
            except Blocked:
                raise
            except Exception as e:
                log.exception("경기별 기록 실패: %s", p["name"])
                self.run.mark_partial(f"경기별 기록 {p['name']} (TM {p['tm_id']}): {type(e).__name__}: {e}"[:300])
        self.run.details["match_logs_players"] = done
        if unknown:
            self.run.details["match_logs_unmatched_games"] = sorted(unknown)[:20]

    # 4-2. 끝난 경기 선발 라인업 ------------------------------------------------
    def lineups(self) -> None:
        if getattr(self, "throttled", False):
            return
        finished = self.db.select("matches", {"select": "id,tm_match_id", "season": f"eq.{self.season}",
                                              "result": "not.is.null", "tm_match_id": "not.is.null",
                                              "order": "kickoff_at.desc"})
        # 뉴스 기사로 잡은 '공식 선발'은 경기 뒤 Transfermarkt 실제 선발로 바꾼다
        have = {r["match_id"] for r in self.db.select("match_lineups", {"select": "match_id,source_name", "kind": "eq.actual"})
                if r["source_name"] in ("Transfermarkt", "ESPN")}
        todo = [m for m in finished if m["id"] not in have][:MAX_LINEUPS_PER_RUN]
        self.run.details["lineups_missing"] = len(todo)
        if not todo:
            return
        tm_to_player = {r["source_player_id"]: r["player_id"] for r in self.db.select(
            "player_source_ids", {"select": "player_id,source_player_id", "source": "eq.transfermarkt"})}
        saved = 0
        for m in todo:
            url = f"{BASE}/spielbericht/index/spielbericht/{m['tm_match_id']}"
            try:
                lu = parse.parse_lineup(self.http.get(url).text)
            except Blocked:
                raise
            except Exception as e:
                log.exception("라인업 실패: 경기 %s", m["id"])
                self.run.mark_partial(f"라인업 경기 {m['id']} (TM {m['tm_match_id']}): {type(e).__name__}: {e}"[:300])
                continue
            if not lu:
                continue  # 아직 페이지에 라인업이 없음 → 다음 실행 때
            players = [{"player_id": tm_to_player.get(p["tm_id"]), **{k: v for k, v in p.items() if k != "tm_id"}}
                       for p in lu["players"]]
            self.db.upsert("match_lineups", [{
                "match_id": m["id"], "kind": "actual", "formation": lu["formation"], "players": players,
                "source_name": "Transfermarkt", "source_url": url, "article_id": None,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }], on_conflict="match_id,kind")
            saved += 1
        self.run.details["lineups_saved"] = saved
        self.run.add(saved)

    # 4-3. 끝난 경기 팀 기록 ---------------------------------------------------
    def team_stats(self) -> None:
        if getattr(self, "throttled", False):
            return
        finished = self.db.select("matches", {"select": "id,tm_match_id,is_home", "season": f"eq.{self.season}",
                                              "result": "not.is.null", "tm_match_id": "not.is.null",
                                              "order": "kickoff_at.desc"})
        have = {r["match_id"] for r in self.db.select("match_team_stats", {"select": "match_id"})}
        todo = [m for m in finished if m["id"] not in have][:MAX_LINEUPS_PER_RUN]
        self.run.details["team_stats_missing"] = len(todo)
        saved = 0
        for m in todo:
            url = f"{BASE}/spielbericht/statistik/spielbericht/{m['tm_match_id']}"
            try:
                stats = parse.parse_match_stats(self.http.get(url).text)
            except Blocked:
                raise
            except Exception as e:
                log.exception("팀 기록 실패: 경기 %s", m["id"])
                self.run.mark_partial(f"팀 기록 경기 {m['id']} (TM {m['tm_match_id']}): {type(e).__name__}: {e}"[:300])
                continue
            if not stats:
                continue
            # TM은 홈·원정 순서 → 늘 [밀란, 상대] 순서로 바꿔 저장
            milan_first = {k: list(v) if m["is_home"] else [v[1], v[0]] for k, v in stats.items()}
            self.db.upsert("match_team_stats", [{"match_id": m["id"], "stats": milan_first, "source_url": url,
                                                 "updated_at": datetime.now(timezone.utc).isoformat()}],
                           on_conflict="match_id")
            saved += 1
        self.run.details["team_stats_saved"] = saved
        self.run.add(saved)

    # 4. 선수별 이력 ---------------------------------------------------------
    def players_needing_history(self, squad: list[dict], today: date) -> list[dict]:
        """새 선수·시장가치가 바뀐 선수·이력이 없는 선수 + 오늘 차례인 선수(선수 ID를 요일로 나눔).

        예전에는 월요일에 28명을 한꺼번에(요청 84회) 받아서 사이트 요청 제한(405)에 걸렸다.
        """
        latest: dict[int, int] = {}
        for r in self.db.select("market_values", {"select": "player_id,value_eur,valued_on",
                                                  "order": "player_id,valued_on.desc"}):
            latest.setdefault(r["player_id"], r["value_eur"])
        return [p for p in squad
                if p["is_new"] or p["player_id"] not in latest
                or (p["market_value_eur"] is not None and latest[p["player_id"]] != p["market_value_eur"])
                or p["player_id"] % 7 == today.weekday()]

    def player_history(self, player: dict) -> None:
        pid, tm_id = player["player_id"], player["tm_id"]

        mv = parse.parse_market_values(
            self.http.get(f"{BASE}/ceapi/marketValueDevelopment/graph/{tm_id}", JSON_HEADERS).json())
        self.db.insert_ignore("market_values", [
            {"player_id": pid, "valued_on": _iso(m["valued_on"]), "value_eur": m["value_eur"],
             "club_name": m["club_name"]} for m in mv], on_conflict="player_id,valued_on")

        transfers = parse.parse_transfers(
            self.http.get(f"{BASE}/ceapi/transferHistory/list/{tm_id}", JSON_HEADERS).json())
        self.db.upsert("transfers", _dedupe([
            {"player_id": pid, **{k: _iso(v) if isinstance(v, date) else v for k, v in t.items()}}
            for t in transfers], ("tm_transfer_id",)), on_conflict="tm_transfer_id")

        injury_url = f"{BASE}/{player['tm_slug']}/verletzungen/spieler/{tm_id}"
        html = self.http.get(injury_url).text
        injuries = parse.parse_injury_history(html)
        pages = parse.last_page(html)
        if pages > MAX_INJURY_PAGES:
            self.run.mark_partial(f"부상 이력 {pages}쪽 (TM {tm_id}) — {MAX_INJURY_PAGES}쪽까지만 저장")
        for page in range(2, min(pages, MAX_INJURY_PAGES) + 1):
            injuries += parse.parse_injury_history(self.http.get(f"{injury_url}/page/{page}").text)
        # is_current는 보내지 않음: 현재 결장 여부는 3번 작업이 관리
        self.db.upsert("absences", _dedupe([
            {"player_id": pid, "kind": i["kind"], "reason": i["reason"], "started_on": _iso(i["started_on"]),
             "until_on": _iso(i["until_on"]), "games_missed": i["games_missed"]}
            for i in injuries], ABSENCE_KEY), on_conflict="player_id,kind,started_on")

        self.run.add(len(mv) + len(transfers) + len(injuries))

    def histories(self, squad: list[dict]) -> None:
        targets = self.players_needing_history(squad, datetime.now(KST).date())
        self.run.details["history_players"] = len(targets)
        done = 0
        for p in targets:
            try:
                self.player_history(p)
                done += 1
            except Blocked as e:
                # 요청 제한·차단: 남은 선수와 뒤 단계(라인업·팀 기록)는 다음 실행으로 미룬다
                self.throttled = True
                self.run.mark_partial(f"Transfermarkt 요청 제한으로 멈춤 ({done}/{len(targets)}명 완료): {e}"[:300])
                break
            except Exception as e:  # 한 선수 실패로 전체를 멈추지 않음
                log.exception("선수 이력 실패: %s", p["name"])
                self.run.mark_partial(f"{p['name']} (TM {p['tm_id']}): {type(e).__name__}: {e}"[:300])
        self.run.details["history_done"] = done


def run_transfermarkt(http: HttpClient, db: Db, season: int, job_name: str, alert_webhook_url: str) -> bool:
    with JobRun(db, job_name, "transfermarkt", alert_webhook_url) as run:
        ids = PlayerIds(db)
        c = TransfermarktCollector(http, db, ids, season, run)
        squad = c.squad()
        competitions = c.fixtures()  # 대회 목록을 먼저 알아야 대회별 기록을 받는다
        c.season_stats(competitions)
        c.current_absences()
        c.match_logs(squad, datetime.now(KST).date())  # 일정(결과) 갱신 뒤에 돌아야 새 경기를 안다
        c.histories(squad)
        c.lineups()
        c.team_stats()
        run.details["requests"] = http.request_count
    return run.ok
