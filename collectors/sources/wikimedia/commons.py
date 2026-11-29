"""Wikidata·Wikimedia Commons 조회와 라이선스 판정 (네트워크 없이 테스트할 수 있는 부분 포함).

- Wikidata SPARQL: Transfermarkt 선수 ID(P2446) → Wikidata 항목 + 대표 이미지(P18)
- Commons API: 파일 → 600px 썸네일 주소, 파일 페이지, 작가, 라이선스
허용 라이선스: CC0, CC BY, CC BY-SA, 퍼블릭 도메인. 그 밖(NC·ND·저작권 있음 등)은 저장하지 않는다.
"""
import re
from dataclasses import dataclass
from urllib.parse import unquote

from bs4 import BeautifulSoup

from ...common.http import HttpClient

SITE_URL = "https://milan-dashboard-alpha.vercel.app"
# 위키미디어 User-Agent 정책: 봇 이름 + 연락할 수 있는 주소. 개인 이메일은 넣지 않는다.
USER_AGENT = f"MilanHub-image-bot/1.0 (+{SITE_URL})"
SPARQL_URL = "https://query.wikidata.org/sparql"
COMMONS_API = "https://commons.wikimedia.org/w/api.php"
THUMB_WIDTH = 600
BATCH = 50  # SPARQL VALUES·Commons titles 한 번에 묶는 수


def image_http() -> HttpClient:
    """이미지 수집용: 요청 간 1초 이상, 재시도 최대 2회."""
    return HttpClient(delay_sec=1.2, max_retries=2, user_agent=USER_AGENT)


@dataclass(frozen=True)
class WikidataHit:
    qid: str                 # 예: Q2071
    file_title: str | None   # Commons 파일명 (File: 없이), 대표 이미지가 없으면 None


@dataclass(frozen=True)
class CommonsImage:
    file_title: str
    thumb_url: str
    page_url: str
    author: str | None
    license: str
    license_url: str | None


_ALLOWED = re.compile(r"^(cc0|cc[ -]by(-sa)?([ -]\d(\.\d)?)?\b|public domain|pd\b|pd-)", re.I)
_NOT_ALLOWED = re.compile(r"\b(nc|nd)\b|-nc|-nd", re.I)


def license_ok(short_name: str | None) -> bool:
    """'CC BY-SA 4.0', 'CC BY 2.0', 'CC0', 'Public domain' → True / 'CC BY-NC 2.0' 등 → False"""
    if not short_name:
        return False
    s = short_name.strip()
    return bool(_ALLOWED.match(s)) and not _NOT_ALLOWED.search(s)


def html_text(value: str | None) -> str | None:
    """Commons 메타데이터의 HTML(링크·span 등)을 글자만 남긴다."""
    if not value:
        return None
    text = BeautifulSoup(value, "lxml").get_text(" ", strip=True)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:300] or None


def file_title_from_p18(url: str) -> str:
    """'http://commons.wikimedia.org/wiki/Special:FilePath/Mike%20Maignan%202023.jpg' → 'Mike Maignan 2023.jpg'"""
    return unquote(url.rsplit("/", 1)[-1]).replace("_", " ")


def sparql_query(tm_ids: list[str]) -> str:
    values = " ".join(f'"{i}"' for i in tm_ids if i.isdigit())  # 숫자만 (쿼리 주입 방지)
    return ("SELECT ?tm ?player ?img WHERE { VALUES ?tm { %s } ?player wdt:P2446 ?tm . "
            "OPTIONAL { ?player wdt:P18 ?img . } }" % values)


def parse_sparql(data: dict) -> dict[str, WikidataHit]:
    """선수 하나에 사진이 여러 장이면 첫 장만."""
    out: dict[str, WikidataHit] = {}
    for b in data.get("results", {}).get("bindings", []):
        tm = b["tm"]["value"]
        qid = b["player"]["value"].rsplit("/", 1)[-1]
        img = b.get("img", {}).get("value")
        prev = out.get(tm)
        if prev is None or (prev.file_title is None and img):
            out[tm] = WikidataHit(qid, file_title_from_p18(img) if img else None)
    return out


def lookup_wikidata(http: HttpClient, tm_ids: list[str]) -> dict[str, WikidataHit]:
    out: dict[str, WikidataHit] = {}
    for i in range(0, len(tm_ids), BATCH):
        resp = http.get(SPARQL_URL, params={"query": sparql_query(tm_ids[i:i + BATCH]), "format": "json"},
                        headers={"Accept": "application/sparql-results+json"})
        out.update(parse_sparql(resp.json()))
    return out


def parse_imageinfo(data: dict) -> dict[str, CommonsImage | str]:
    """파일명 → CommonsImage. 라이선스가 맞지 않거나 정보가 없으면 그 이유(문자열)."""
    out: dict[str, CommonsImage | str] = {}
    norm = {n["to"]: n["from"] for n in data.get("query", {}).get("normalized", [])}
    for page in data.get("query", {}).get("pages", {}).values():
        title = page.get("title", "").removeprefix("File:")
        asked = norm.get(f"File:{title}", f"File:{title}").removeprefix("File:")
        info = (page.get("imageinfo") or [None])[0]
        if not info:
            out[asked] = "Commons에 파일 없음"
            continue
        meta = info.get("extmetadata", {})
        lic = (meta.get("LicenseShortName") or {}).get("value")
        if not license_ok(lic):
            out[asked] = f"허용하지 않는 라이선스: {lic or '없음'}"
            continue
        out[asked] = CommonsImage(
            file_title=title,
            thumb_url=info.get("thumburl") or info["url"],
            page_url=info.get("descriptionurl") or f"https://commons.wikimedia.org/wiki/File:{title.replace(' ', '_')}",
            author=html_text((meta.get("Artist") or {}).get("value")) or html_text((meta.get("Credit") or {}).get("value")),
            license=html_text(lic) or lic,
            license_url=(meta.get("LicenseUrl") or {}).get("value"),
        )
    return out


def lookup_commons(http: HttpClient, titles: list[str], width: int = THUMB_WIDTH) -> dict[str, CommonsImage | str]:
    out: dict[str, CommonsImage | str] = {}
    for i in range(0, len(titles), BATCH):
        resp = http.get(COMMONS_API, params={
            "action": "query", "titles": "|".join(f"File:{t}" for t in titles[i:i + BATCH]),
            "prop": "imageinfo", "iiprop": "url|extmetadata", "iiurlwidth": str(width), "format": "json",
        })
        out.update(parse_imageinfo(resp.json()))
    return out


def download(http: HttpClient, img: CommonsImage) -> tuple[bytes, str, str]:
    """(내용, Content-Type, 확장자). 썸네일은 보통 jpg, 원본이 png·svg면 png로 온다."""
    resp = http.get(img.thumb_url)
    ctype = resp.headers.get("Content-Type", "image/jpeg").split(";")[0].strip()
    ext = {"image/png": "png", "image/webp": "webp"}.get(ctype, "jpg")
    return resp.content, ctype if ext != "jpg" else "image/jpeg", ext
