"""Supabase 데이터 API(PostgREST)를 secret key로 호출하는 얇은 래퍼."""
import requests

BATCH_SIZE = 500


class DbError(Exception):
    pass


class Db:
    def __init__(self, url: str, secret_key: str, timeout: float = 30.0):
        self.base = f"{url}/rest/v1"
        self.timeout = timeout
        self.session = requests.Session()
        self.session.headers.update({
            "apikey": secret_key,
            "Authorization": f"Bearer {secret_key}",
            "Content-Type": "application/json",
        })

    def _check(self, resp: requests.Response) -> requests.Response:
        if not resp.ok:
            raise DbError(f"{resp.request.method} {resp.url.split('?')[0]} → {resp.status_code}: {resp.text[:500]}")
        return resp

    def select(self, table: str, params: dict | None = None) -> list[dict]:
        """params는 PostgREST 문법 그대로. 예: {"select": "id,name", "in_squad": "eq.true"}"""
        rows: list[dict] = []
        offset = 0
        while True:  # 1,000행 넘는 결과도 끝까지 받기
            headers = {"Range-Unit": "items", "Range": f"{offset}-{offset + 999}"}
            resp = self._check(self.session.get(f"{self.base}/{table}", params=params, headers=headers, timeout=self.timeout))
            page = resp.json()
            rows.extend(page)
            if len(page) < 1000:
                return rows
            offset += 1000

    def insert(self, table: str, row: dict) -> dict:
        resp = self._check(self.session.post(
            f"{self.base}/{table}", json=row, headers={"Prefer": "return=representation"}, timeout=self.timeout))
        return resp.json()[0]

    def upsert(self, table: str, rows: list[dict], on_conflict: str) -> int:
        """on_conflict 열이 같으면 보낸 칸만 갱신, 없으면 추가. 보낸 행 수를 돌려준다."""
        if not rows:
            return 0
        _check_same_keys(rows)
        for i in range(0, len(rows), BATCH_SIZE):
            self._check(self.session.post(
                f"{self.base}/{table}",
                params={"on_conflict": on_conflict},
                json=rows[i:i + BATCH_SIZE],
                headers={"Prefer": "resolution=merge-duplicates,return=minimal"},
                timeout=self.timeout,
            ))
        return len(rows)

    def insert_ignore(self, table: str, rows: list[dict], on_conflict: str) -> int:
        """이미 있는 행은 건드리지 않고 새 행만 추가."""
        if not rows:
            return 0
        _check_same_keys(rows)
        for i in range(0, len(rows), BATCH_SIZE):
            self._check(self.session.post(
                f"{self.base}/{table}",
                params={"on_conflict": on_conflict},
                json=rows[i:i + BATCH_SIZE],
                headers={"Prefer": "resolution=ignore-duplicates,return=minimal"},
                timeout=self.timeout,
            ))
        return len(rows)

    def update(self, table: str, values: dict, filters: dict) -> None:
        if not filters:
            raise ValueError("조건 없는 update는 막아 둠")
        self._check(self.session.patch(
            f"{self.base}/{table}", params=filters, json=values,
            headers={"Prefer": "return=minimal"}, timeout=self.timeout))

    def delete(self, table: str, filters: dict) -> None:
        if not filters:
            raise ValueError("조건 없는 delete는 막아 둠")
        self._check(self.session.delete(
            f"{self.base}/{table}", params=filters, headers={"Prefer": "return=minimal"}, timeout=self.timeout))


def _check_same_keys(rows: list[dict]) -> None:
    # PostgREST는 여러 행을 한 번에 보낼 때 첫 행의 칸 목록을 기준으로 삼는다
    keys = set(rows[0])
    for r in rows[1:]:
        if set(r) != keys:
            raise ValueError(f"행마다 칸이 다릅니다: {sorted(keys ^ set(r))}")
