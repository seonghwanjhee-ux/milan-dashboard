"""시즌 연봉(추정치) 넣기. 연봉은 시즌에 한 번 언론이 정리해 발표하는 값이라 수집하지 않고 표로 옮겨 둔다.

  python -m collectors.scripts.load_salaries config/salaries_2026.csv --season 2026 \\
      --source "Calcio e Finanza" --url https://www.calcioefinanza.it/2026/09/07/stipendi-milan-2026-2027-monte-ingaggi-maignan-ramos/

CSV 칸: player,net_eur,gross_eur  (선수 이름은 사이트의 이름과 같거나 성이 한 명에게만 맞으면 됨)
화면에는 "추정치"와 출처를 함께 보여준다.
"""
import argparse
import csv
import sys
from pathlib import Path

from ..common.db import Db
from ..common.settings import Settings
from ..sources.wikipedia.season import _match_players

NOTE = "언론 추정치 · 보너스 제외 · 세후(netto)와 세전(lordo)"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("csv", type=Path)
    ap.add_argument("--season", type=int, required=True)
    ap.add_argument("--source", required=True)
    ap.add_argument("--url")
    args = ap.parse_args()

    rows = list(csv.DictReader(args.csv.open(encoding="utf-8")))
    s = Settings.load()
    db = Db(s.supabase_url, s.supabase_secret_key)
    ids, missing = _match_players([r["player"] for r in rows], db.select("players", {"select": "id,name"}))
    out = [{"player_id": ids[r["player"]], "season": args.season, "net_annual_eur": int(r["net_eur"]),
            "gross_annual_eur": int(r["gross_eur"]) if r.get("gross_eur") else None,
            "source_name": args.source, "source_url": args.url, "note": NOTE}
           for r in rows if r["player"] in ids]
    db.upsert("salaries", out, on_conflict="player_id,season")
    print(f"저장 {len(out)}명" + (f" · 못 맞춘 이름: {', '.join(missing)}" if missing else ""))
    return 0 if not missing else 1


if __name__ == "__main__":
    sys.exit(main())
