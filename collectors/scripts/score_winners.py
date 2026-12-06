"""승부 예측 정답자의 참가 코드 뽑기 (커뮤니티 이벤트 당첨자 확인용).

  python -m collectors.scripts.score_winners 14        # 14번 경기
  python -m collectors.scripts.score_winners 14 --all  # 전체 예측 목록까지

예측 코드 = 계정 투표자 해시 앞 6자리 (사이트 예측 칸의 "내 예측 코드"). 닉네임도 같이 나온다.
예측은 서버가 킥오프 뒤로 막으므로 여기 남은 값이 킥오프 때 마지막 예측이다.
"""
import argparse
import random
import sys

from ..common.db import Db
from ..common.settings import Settings


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("match_id", type=int)
    ap.add_argument("--all", action="store_true", help="전체 예측 목록도 출력")
    args = ap.parse_args()

    s = Settings.load()
    db = Db(s.supabase_url, s.supabase_secret_key)
    m = db.select("matches", {"select": "id,opponent_name,kickoff_at,milan_goals,opponent_goals,result", "id": f"eq.{args.match_id}"})
    if not m:
        print("경기 없음")
        return 1
    m = m[0]
    votes = db.select("fan_votes", {"select": "voter,choice,created_at,user_id", "kind": "eq.score",
                                    "target_id": f"eq.{args.match_id}", "order": "created_at.asc"})
    ids = sorted({v["user_id"] for v in votes if v["user_id"]})
    nick = {p["id"]: p["nickname"] for p in db.select("profiles", {"select": "id,nickname", "id": f"in.({','.join(ids)})"})} if ids else {}
    label = lambda v: f"{v['voter'][:6].upper()}({nick.get(v['user_id'], '익명')})"  # noqa: E731
    rows = [(label(v), int(v["choice"]["milan"]), int(v["choice"]["opp"]), v["created_at"]) for v in votes]
    print(f"vs {m['opponent_name']} · 킥오프 {m['kickoff_at']} · 예측 {len(rows)}개")

    if args.all:
        for code, a, b, at in rows:
            print(f"  {code}  {a}:{b}  {at}")

    if m["result"] is None:
        print("아직 결과 없음 (경기 후 다시 실행)")
        return 0

    g, o = m["milan_goals"], m["opponent_goals"]
    sign = lambda a, b: (a > b) - (a < b)  # noqa: E731
    exact = [r for r in rows if (r[1], r[2]) == (g, o)]
    outcome = [r for r in rows if sign(r[1], r[2]) == sign(g, o)]
    print(f"결과 밀란 {g}:{o} {m['opponent_name']}")
    print(f"스코어 정답 {len(exact)}명: " + ", ".join(r[0] for r in exact))
    print(f"승무패 정답 {len(outcome)}명")
    if not exact and outcome:
        print("  (스코어 정답이 없을 때 승무패 정답자 중 추첨용) " + ", ".join(r[0] for r in outcome))
    if len(exact) > 3:
        print("3명 넘음 → 무작위 3명 예시: " + ", ".join(r[0] for r in random.sample(exact, 3)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
