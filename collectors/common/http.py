"""외부 사이트 요청: 요청 간 지연, 제한된 재시도, 차단 감지.

차단(403·429·봇 확인 화면)은 재시도하지 않고 Blocked 예외로 바로 멈춘다.
"""
import logging
import time

import requests

log = logging.getLogger(__name__)

# 일반 브라우저 UA. 개인정보(이메일 등)는 넣지 않는다.
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/130.0 Safari/537.36"
)

_CHALLENGE_MARKERS = ("<title>Just a moment", "cf-chl-", "/cdn-cgi/challenge-platform")


class Blocked(Exception):
    """소스가 요청을 막았다. 재시도하지 않는다."""


class HttpClient:
    def __init__(self, delay_sec: float = 4.0, max_retries: int = 2, timeout: float = 30.0,
                 user_agent: str = USER_AGENT):
        self.delay_sec = delay_sec
        self.max_retries = max_retries
        self.timeout = timeout
        self.session = requests.Session()
        self.session.headers.update({"User-Agent": user_agent, "Accept-Language": "en-US,en;q=0.9"})
        self._last_request = 0.0
        self.request_count = 0

    def _wait(self, extra: float = 0.0) -> None:
        wait = self.delay_sec + extra - (time.monotonic() - self._last_request)
        if wait > 0:
            time.sleep(wait)
        self._last_request = time.monotonic()

    def get(self, url: str, headers: dict | None = None, params: dict | None = None) -> requests.Response:
        last_error: Exception | None = None
        for attempt in range(self.max_retries + 1):
            self._wait(extra=self.delay_sec * attempt)  # 재시도할수록 더 오래 쉼
            self.request_count += 1
            try:
                resp = self.session.get(url, headers=headers or {}, params=params, timeout=self.timeout)
            except requests.RequestException as e:
                last_error = e
                log.warning("요청 실패 (%d/%d) %s: %s", attempt + 1, self.max_retries + 1, url, e)
                continue

            # 405는 Transfermarkt가 요청이 많을 때 내는 제한 응답
            if resp.status_code in (403, 405, 429):
                raise Blocked(f"HTTP {resp.status_code}: {url}")
            # 빈 202 = 봇 확인(WAF) 화면. 데이터센터 IP에서 흔하다 — 우회하지 않고 멈춘다
            if resp.status_code == 202 and not resp.content:
                raise Blocked(f"봇 확인 화면 (HTTP 202, 빈 응답): {url}")
            if resp.status_code >= 500:
                last_error = requests.HTTPError(f"HTTP {resp.status_code}: {url}")
                log.warning("서버 오류 (%d/%d) %s", attempt + 1, self.max_retries + 1, url)
                continue
            resp.raise_for_status()

            # 봇 확인 화면은 HTML로만 온다 (이미지 같은 이진 파일은 검사하지 않음)
            is_html = "html" in resp.headers.get("Content-Type", "")
            if is_html and any(m in resp.text[:3000] for m in _CHALLENGE_MARKERS):
                raise Blocked(f"봇 확인 화면: {url}")
            return resp

        raise last_error or RuntimeError(f"요청 실패: {url}")
