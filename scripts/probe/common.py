"""0단계 검증 공용 HTTP 유틸: 요청 간 지연, 재시도 상한, 개인정보 없는 UA."""
import os, time, pathlib, requests

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/130.0 Safari/537.36")
DELAY_SEC = 4          # 요청 사이 최소 대기
MAX_RETRY = 2          # 실패 시 최대 재시도 (무한 재시도 금지)
RAW_DIR = pathlib.Path(os.environ.get("PROBE_RAW_DIR", "./_raw"))
RAW_DIR.mkdir(parents=True, exist_ok=True)

_session = requests.Session()
_session.headers.update({"User-Agent": UA, "Accept-Language": "en-US,en;q=0.9"})
_last = 0.0

def get(url, save_as=None, headers=None):
    """GET + 지연 + 제한된 재시도. 403/429는 차단으로 보고 재시도하지 않음."""
    global _last
    for attempt in range(MAX_RETRY + 1):
        wait = DELAY_SEC - (time.time() - _last)
        if wait > 0:
            time.sleep(wait)
        _last = time.time()
        t0 = time.time()
        try:
            r = _session.get(url, headers=headers or {}, timeout=30)
        except requests.RequestException as e:
            if attempt == MAX_RETRY:
                return {"url": url, "status": None, "error": str(e)}
            continue
        info = {"url": url, "status": r.status_code, "bytes": len(r.content),
                "sec": round(time.time() - t0, 2), "text": r.text}
        if save_as:
            (RAW_DIR / save_as).write_text(r.text, encoding="utf-8")
        if r.status_code in (403, 429) or r.status_code < 500:
            return info
    return info
