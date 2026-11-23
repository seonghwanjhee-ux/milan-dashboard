"""football-data.org v4 JSON → dict. 네트워크·DB와 무관한 순수 함수."""

MILAN_TEAM_ID = 98


def _season_year(season: dict | None) -> int | None:
    start = (season or {}).get("startDate") or ""
    return int(start[:4]) if start[:4].isdigit() else None


def parse_matches(data: dict, team_id: int = MILAN_TEAM_ID) -> list[dict]:
    """/v4/teams/{id}/matches → 밀란 기준 경기 행 (matches 테이블 칸 이름)."""
    out = []
    for m in data.get("matches", []):
        home, away = m.get("homeTeam") or {}, m.get("awayTeam") or {}
        if team_id not in (home.get("id"), away.get("id")):
            continue
        is_home = home.get("id") == team_id
        opponent = away if is_home else home
        full = ((m.get("score") or {}).get("fullTime")) or {}
        ours, theirs = (full.get("home"), full.get("away")) if is_home else (full.get("away"), full.get("home"))
        comp = m.get("competition") or {}
        out.append({
            "fd_match_id": m["id"],
            "competition_code": comp.get("code"),
            "competition_name": comp.get("name"),
            "season": _season_year(m.get("season")),
            "matchday": m.get("matchday"),
            "stage": m.get("stage"),
            "kickoff_at": m["utcDate"],
            # SCHEDULED = 날짜만 잡힘 (시각 미정), TIMED = 시각 확정
            "kickoff_time_tbd": m["status"] == "SCHEDULED",
            "status": m["status"],
            "is_home": is_home,
            "opponent_name": opponent.get("shortName") or opponent.get("name"),
            "opponent_fd_id": opponent.get("id"),
            "milan_goals": ours,
            "opponent_goals": theirs,
        })
    return out


def parse_standings(data: dict, competition_code: str) -> tuple[int | None, int | None, list[dict]]:
    """/v4/competitions/{code}/standings → (시즌, 현재 라운드, 전체 순위표 행)."""
    season = data.get("season") or {}
    total = next((s for s in data.get("standings", []) if s.get("type") == "TOTAL"), None)
    rows = []
    for r in (total or {}).get("table", []):
        team = r.get("team") or {}
        rows.append({
            "competition_code": competition_code,
            "team_fd_id": team["id"],
            "team_name": team.get("shortName") or team.get("name"),
            "position": r["position"],
            "played": r["playedGames"],
            "won": r["won"],
            "draw": r["draw"],
            "lost": r["lost"],
            "goals_for": r["goalsFor"],
            "goals_against": r["goalsAgainst"],
            "points": r["points"],
        })
    return _season_year(season), season.get("currentMatchday"), rows
