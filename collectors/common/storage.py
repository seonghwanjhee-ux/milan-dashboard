"""Supabase Storage 업로드 (secret key 사용). 버킷은 마이그레이션에서 공개 읽기로 만들어 둔다."""
import requests


class StorageError(Exception):
    pass


class Storage:
    def __init__(self, url: str, secret_key: str, timeout: float = 60.0):
        self.base = f"{url}/storage/v1"
        self.public_base = f"{url}/storage/v1/object/public"
        self.timeout = timeout
        self.session = requests.Session()
        self.session.headers.update({"apikey": secret_key, "Authorization": f"Bearer {secret_key}"})

    def upload(self, bucket: str, path: str, data: bytes, content_type: str) -> str:
        """같은 경로가 있으면 덮어쓴다. 버킷 안 경로를 돌려준다."""
        resp = self.session.post(
            f"{self.base}/object/{bucket}/{path}", data=data,
            headers={"Content-Type": content_type, "x-upsert": "true", "Cache-Control": "max-age=86400"},
            timeout=self.timeout)
        if not resp.ok:
            raise StorageError(f"업로드 실패 {bucket}/{path} → {resp.status_code}: {resp.text[:300]}")
        return path

    def public_url(self, bucket: str, path: str) -> str:
        return f"{self.public_base}/{bucket}/{path}"
