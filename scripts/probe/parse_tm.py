"""Transfermarkt 스쿼드/부상 페이지에서 필요한 필드가 뽑히는지 확인."""
import sys, re, pathlib, json
from bs4 import BeautifulSoup

raw = pathlib.Path(sys.argv[1])

def txt(el):
    return el.get_text(" ", strip=True) if el else None

# --- 스쿼드 ---
soup = BeautifulSoup((raw / "squad.html").read_text(encoding="utf-8"), "lxml")
print("title:", txt(soup.title))
table = soup.select_one("table.items")
rows = table.select("tbody > tr.odd, tbody > tr.even") if table else []
heads = [txt(th) for th in table.select("thead th")] if table else []
print("columns:", heads)
players = []
for tr in rows:
    a = tr.select_one("td.hauptlink a[href*='/profil/spieler/']")
    tds = tr.find_all("td", recursive=False)
    pid = re.search(r"/spieler/(\d+)", a["href"]).group(1) if a else None
    pos = txt(tr.select_one("table.inline-table tr:nth-of-type(2) td"))
    injury = tr.select_one("span.verletzt-table, span[title*='njur'], span.icons_sprite.verletzt-table")
    players.append({
        "tm_id": pid, "name": txt(a), "position": pos,
        "cells": [txt(td) for td in tds],
        "injury_icon": injury.get("title") if injury else None,
    })
print("players:", len(players))
for p in players[:3]:
    print(json.dumps(p, ensure_ascii=False))

# --- 부상/징계 ---
soup2 = BeautifulSoup((raw / "injuries.html").read_text(encoding="utf-8"), "lxml")
print("\ninjury page title:", txt(soup2.title))
for i, t in enumerate(soup2.select("table.items")):
    hs = [txt(th) for th in t.select("thead th")]
    rs = t.select("tbody > tr.odd, tbody > tr.even")
    print(f"table[{i}] cols={hs} rows={len(rs)}")
    for tr in rs[:4]:
        print("   ", [txt(td) for td in tr.find_all("td", recursive=False)])
