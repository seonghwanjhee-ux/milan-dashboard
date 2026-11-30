"""ESPN 경기 요약 JSON → 선수별 출전시간·선발 위치·팀 기록.

summary 응답에서 쓰는 곳
- header.competitions[0].status.type   경기 끝났는지 (completed), 연장 여부 (STATUS_FINAL_AET 등)
- rosters[].roster[]                   선발 여부, 교체 시각(plays[].clock), 포지션 약어, 골·도움·카드
- rosters[].formation                  포메이션 ("3-4-2-1")
- boxscore.teams[].statistics          점유율·슈팅·코너킥 등 팀 기록
"""
import re
from datetime import datetime, timedelta

MILAN_ESPN_ID = "103"

_MINUTE_RE = re.compile(r"(\d+)")


def minute(clock: str | None) -> int | None:
    """"71'" → 71, "90'+3'" → 90 (추가시간은 그 분으로 본다)."""
    m = _MINUTE_RE.search(clock or "")
    return int(m.group(1)) if m else None


def find_event(schedule: dict, kickoff: datetime, max_gap: timedelta = timedelta(hours=30)) -> str | None:
    """팀 일정에서 킥오프 시각이 가장 가까운 경기 id. 밀란은 하루에 두 경기를 하지 않는다."""
    best, gap = None, max_gap
    for e in schedule.get("events", []):
        when = datetime.fromisoformat(e["date"].replace("Z", "+00:00"))
        d = abs(when - kickoff)
        if d <= gap:
            best, gap = str(e["id"]), d
    return best


# ---- 선발 위치 (경기장 그림 좌표, 공격 방향이 위) ----------------------------------
# 포지션 약어로 줄(세로)과 좌우 순서를 정한 뒤, 줄마다 가로로 고르게 놓는다.
_LINES = [  # (줄 이름, y%, 약어 머리)
    ("GK", 88, ("G",)),
    ("DF", 70, ("CD", "LB", "RB", "SW", "D", "LWB", "RWB")),
    ("DM", 58, ("DM",)),
    ("MF", 48, ("CM", "LM", "RM", "M")),
    ("AM", 34, ("AM", "LW", "RW")),
    ("FW", 17, ("F", "CF", "LCF", "RCF", "LF", "RF", "ST")),
]


def _line(abbr: str) -> str:
    head = abbr.split("-")[0]
    for name, _, heads in _LINES:
        if head in heads:
            return name
    return "MF"


def _side(abbr: str) -> int:
    """왼쪽 끝 0 … 가운데 2 … 오른쪽 끝 4"""
    head, _, tail = abbr.partition("-")
    if head in ("LB", "LM", "LW", "LWB", "LF"):
        return 0
    if head in ("RB", "RM", "RW", "RWB", "RF"):
        return 4
    if tail == "L" or head == "LCF":
        return 1
    if tail == "R" or head == "RCF":
        return 3
    return 2


_ORDER = {name: i for i, (name, _, _) in enumerate(_LINES)}


def _depth(abbr: str) -> int:
    """골문에서 먼 정도. 공격수 중에선 가운데 'F'가 가장 앞 (3-4-2-1의 CF-L·CF-R은 그 뒤 2명)"""
    line = _line(abbr)
    d = _ORDER[line] * 10
    if line == "FW" and _side(abbr) == 2:
        d += 1
    return d


def _rows(formation: str | None, n_outfield: int) -> list[int] | None:
    try:
        rows = [int(x) for x in (formation or "").split("-")]
    except ValueError:
        return None
    return rows if rows and sum(rows) == n_outfield else None


def place(starters: list[dict], formation: str | None = None) -> list[dict]:
    """starters: [{"pos": "CD-L", ...}] → 같은 순서로 x, y(%)를 붙여 돌려준다.

    포메이션("3-4-2-1")이 맞으면 골문에서 가까운 순으로 줄을 나누고, 아니면 포지션 약어의 줄로 나눈다.
    줄 안에서는 왼쪽→오른쪽으로 고르게 놓는다.
    """
    gk = [p for p in starters if _line(p["pos"]) == "GK"]
    field = [p for p in starters if _line(p["pos"]) != "GK"]
    rows = _rows(formation, len(field)) if len(gk) == 1 else None
    groups: list[list[dict]] = []
    if rows:
        ordered = sorted(field, key=lambda p: (_depth(p["pos"]), p.get("place", 0)))
        i = 0
        for n in rows:
            groups.append(ordered[i:i + n])
            i += n
        ys = [round(70 - k * (53 / max(1, len(rows) - 1)), 1) for k in range(len(rows))]
    else:
        by: dict[str, list[dict]] = {}
        for p in field:
            by.setdefault(_line(p["pos"]), []).append(p)
        names = sorted(by, key=_ORDER.get)
        groups = [by[n] for n in names]
        ys = [next(y for name, y, _ in _LINES if name == n) for n in names]
    groups.append(gk)
    ys.append(88)
    out = {}
    for ps, y in zip(groups, ys):
        ps = sorted(ps, key=lambda p: (_side(p["pos"]), p.get("place", 0)))
        n = len(ps)
        step = min(26.0, 84.0 / max(n, 1))
        for i, p in enumerate(ps):
            out[id(p)] = (round(50 + (i - (n - 1) / 2) * step, 1), y)
    return [{**p, "x": out[id(p)][0], "y": out[id(p)][1]} for p in starters]


# ---- 팀 기록 ----------------------------------------------------------------
def _stat(team: dict) -> dict[str, float]:
    out = {}
    for s in team.get("statistics", []):
        try:
            out[s["name"]] = float(s.get("displayValue") or 0)
        except ValueError:
            continue
    return out


def team_stats(summary: dict, milan_id: str = MILAN_ESPN_ID) -> dict | None:
    """{"possession": [밀란, 상대], "shots": [..], ...} — 늘 [밀란, 상대] 순서. 기록이 없으면 None."""
    teams = (summary.get("boxscore") or {}).get("teams") or []
    if len(teams) != 2:
        return None
    mine = next((t for t in teams if str(t["team"]["id"]) == milan_id), None)
    if mine is None:
        return None
    other = teams[1] if mine is teams[0] else teams[0]
    a, b = _stat(mine), _stat(other)
    if "totalShots" not in a or "totalShots" not in b:
        return None

    def off(s: dict) -> int:  # 빗나간 슈팅 = 전체 − 유효 − 막힌 슈팅
        return max(0, int(s.get("totalShots", 0) - s.get("shotsOnTarget", 0) - s.get("blockedShots", 0)))

    keys = {"possession": "possessionPct", "shots": "totalShots", "saves": "saves", "corners": "wonCorners",
            "fouls": "foulsCommitted", "offsides": "offsides"}
    out = {k: [round(a[v]), round(b[v])] for k, v in keys.items() if v in a and v in b}
    out["shots_off"] = [off(a), off(b)]
    return out


# ---- 선수별 기록 --------------------------------------------------------------
def _clock_list(p: dict, flag: str) -> list[int]:
    return sorted(m for pl in p.get("plays", []) if pl.get(flag) and (m := minute((pl.get("clock") or {}).get("displayValue"))) is not None)


def parse_summary(summary: dict, milan_id: str = MILAN_ESPN_ID) -> dict | None:
    """끝난 경기만. {"formation", "players": [...], "stats": {...}|None}. 안 끝났거나 명단이 없으면 None."""
    comp = ((summary.get("header") or {}).get("competitions") or [{}])[0]
    status = (comp.get("status") or {}).get("type") or {}
    if not status.get("completed"):
        return None
    end = 120 if any(k in (status.get("name") or "") for k in ("AET", "PEN", "EXTRA")) else 90
    roster = next((r for r in summary.get("rosters", []) if str(r["team"]["id"]) == milan_id), None)
    if not roster or not roster.get("roster"):
        return None

    players = []
    for p in roster["roster"]:
        st = {s["name"]: s.get("value") or 0 for s in p.get("stats", [])}
        subs = _clock_list(p, "substitution")
        red = _clock_list(p, "redCard")
        started, came_on, went_off = bool(p.get("starter")), bool(p.get("subbedIn")), bool(p.get("subbedOut"))
        on = 0 if started else (subs[0] if came_on and subs else None)
        off_at = subs[-1] if went_off and subs else None
        if red:
            off_at = min(off_at or end, red[0])
        played = started or came_on
        minutes = 0
        if played and on is not None:
            minutes = max(1, (off_at if off_at is not None else end) - on)
        jersey = p.get("jersey")
        players.append({
            "espn_id": str(p["athlete"]["id"]),
            "name": p["athlete"].get("displayName") or "",
            "shirt": int(jersey) if str(jersey or "").isdigit() else None,
            "pos": (p.get("position") or {}).get("abbreviation") or "",
            "place": int(p["formationPlace"]) if str(p.get("formationPlace") or "").isdigit() else 0,
            "participation": "played" if played else "in squad",
            "started": started,
            "minutes": minutes,
            "goals": int(st.get("totalGoals", 0)),
            "assists": int(st.get("goalAssists", 0)),
            "yellow_cards": int(st.get("yellowCards", 0)),
            "red_cards": int(st.get("redCards", 0)),
            "sub_on_minute": on if came_on and not started else None,
            "sub_off_minute": off_at if went_off else None,
        })
    return {"formation": roster.get("formation"), "players": players, "stats": team_stats(summary, milan_id)}
