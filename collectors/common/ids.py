"""소스별 선수 ID ↔ 내부 player_id 매핑.

- Transfermarkt는 기준(마스터) 소스: 처음 보는 선수는 players에 새로 만든다.
- 다른 소스는 이름을 정규화해 맞추고, 실패하면 unmapped_players에 남긴다.
  직접 player_source_ids에 한 줄 넣으면 다음 수집 때 연결되고 목록에서 지워진다.
"""
import logging
import re
import unicodedata
from datetime import datetime, timezone

from .db import Db

log = logging.getLogger(__name__)


def normalize_name(name: str) -> str:
    """'Rafael Leão' → 'rafael leao'. 악센트·대소문자·기호 제거."""
    s = unicodedata.normalize("NFKD", name)
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = re.sub(r"[^a-z0-9 ]+", " ", s.lower())
    return re.sub(r"\s+", " ", s).strip()


class PlayerIds:
    def __init__(self, db: Db):
        self.db = db
        self._by_source: dict[tuple[str, str], int] = {}
        self._names: dict[str, set[int]] = {}
        self._unmapped: set[tuple[str, str]] = set()
        self.reload()

    def reload(self) -> None:
        self._by_source.clear()
        self._names.clear()
        for p in self.db.select("players", {"select": "id,name"}):
            self._names.setdefault(normalize_name(p["name"]), set()).add(p["id"])
        for m in self.db.select("player_source_ids", {"select": "player_id,source,source_player_id,source_name"}):
            self._by_source[(m["source"], m["source_player_id"])] = m["player_id"]
            if m.get("source_name"):
                self._names.setdefault(normalize_name(m["source_name"]), set()).add(m["player_id"])
        self._unmapped = {(u["source"], u["source_player_id"])
                          for u in self.db.select("unmapped_players", {"select": "source,source_player_id"})}

    def get(self, source: str, source_id: str) -> int | None:
        return self._by_source.get((source, str(source_id)))

    def ensure_master(self, source_id: str, name: str) -> tuple[int, bool]:
        """Transfermarkt 선수를 찾거나 새로 만든다. (player_id, 새로 만들었는지)"""
        source_id = str(source_id)
        pid = self.get("transfermarkt", source_id)
        if pid:
            return pid, False
        pid = self.db.insert("players", {"name": name})["id"]
        self._link(pid, "transfermarkt", source_id, name)
        log.info("새 선수: %s (TM %s) → player %s", name, source_id, pid)
        return pid, True

    def resolve(self, source: str, source_id: str, name: str, context: dict | None = None) -> int | None:
        """마스터가 아닌 소스의 선수를 내부 ID로. 못 찾으면 unmapped_players에 기록하고 None."""
        source_id = str(source_id)
        pid = self.get(source, source_id)
        if pid is None:
            candidates = self._names.get(normalize_name(name), set())
            if len(candidates) == 1:
                pid = next(iter(candidates))
                self._link(pid, source, source_id, name)
                log.info("이름으로 매핑: %s/%s '%s' → player %s", source, source_id, name, pid)
        if pid is not None:
            if (source, source_id) in self._unmapped:
                self.db.delete("unmapped_players", {"source": f"eq.{source}", "source_player_id": f"eq.{source_id}"})
                self._unmapped.discard((source, source_id))
            return pid

        now = datetime.now(timezone.utc).isoformat()
        row = {"source": source, "source_player_id": source_id, "source_name": name,
               "context": context or {}, "last_seen_at": now}
        if (source, source_id) not in self._unmapped:
            row["first_seen_at"] = now
            self.db.upsert("unmapped_players", [row], on_conflict="source,source_player_id")
            self._unmapped.add((source, source_id))
        else:
            self.db.update("unmapped_players", {"last_seen_at": now, "context": context or {}},
                           {"source": f"eq.{source}", "source_player_id": f"eq.{source_id}"})
        log.warning("매핑 실패: %s/%s '%s'", source, source_id, name)
        return None

    def _link(self, player_id: int, source: str, source_id: str, name: str) -> None:
        self.db.insert("player_source_ids", {"player_id": player_id, "source": source,
                                             "source_player_id": source_id, "source_name": name})
        self._by_source[(source, source_id)] = player_id
        self._names.setdefault(normalize_name(name), set()).add(player_id)
