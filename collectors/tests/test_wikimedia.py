from collectors.sources.wikimedia import commons


def test_license_ok():
    for ok in ["CC BY-SA 4.0", "CC BY 2.0", "CC BY-SA 3.0 de", "CC0", "Public domain", "PD-self", "CC-BY-SA-3.0"]:
        assert commons.license_ok(ok), ok
    for bad in ["CC BY-NC 2.0", "CC BY-NC-SA 4.0", "CC BY-ND 4.0", "Copyrighted", "", None, "GFDL"]:
        assert not commons.license_ok(bad), bad


def test_html_text_strips_tags():
    raw = '<a href="//commons.wikimedia.org/wiki/User:Foo" title="User:Foo">Foo</a> <span>(Bar)</span>'
    assert commons.html_text(raw) == "Foo (Bar)"
    assert commons.html_text("") is None


def test_file_title_from_p18():
    url = "http://commons.wikimedia.org/wiki/Special:FilePath/Mike%20Maignan%202023.jpg"
    assert commons.file_title_from_p18(url) == "Mike Maignan 2023.jpg"


def test_sparql_query_keeps_only_numeric_ids():
    q = commons.sparql_query(["123", "45\" } DROP", "678"])
    assert '"123" "678"' in q and "DROP" not in q


def test_parse_sparql_prefers_row_with_image():
    data = {"results": {"bindings": [
        {"tm": {"value": "1"}, "player": {"value": "http://www.wikidata.org/entity/Q1"}},
        {"tm": {"value": "1"}, "player": {"value": "http://www.wikidata.org/entity/Q1"},
         "img": {"value": "http://commons.wikimedia.org/wiki/Special:FilePath/A%20B.jpg"}},
        {"tm": {"value": "2"}, "player": {"value": "http://www.wikidata.org/entity/Q2"}},
    ]}}
    hits = commons.parse_sparql(data)
    assert hits["1"] == commons.WikidataHit("Q1", "A B.jpg")
    assert hits["2"] == commons.WikidataHit("Q2", None)


def test_parse_imageinfo_filters_license():
    data = {"query": {
        "normalized": [{"from": "File:A_b.jpg", "to": "File:A b.jpg"}],
        "pages": {
            "1": {"title": "File:A b.jpg", "imageinfo": [{
                "thumburl": "https://upload.wikimedia.org/thumb/600px-A_b.jpg", "url": "https://upload.wikimedia.org/A_b.jpg",
                "descriptionurl": "https://commons.wikimedia.org/wiki/File:A_b.jpg",
                "extmetadata": {"LicenseShortName": {"value": "CC BY-SA 4.0"}, "Artist": {"value": "<a href='x'>Jo</a>"},
                                "LicenseUrl": {"value": "https://creativecommons.org/licenses/by-sa/4.0"}}}]},
            "2": {"title": "File:C.jpg", "imageinfo": [{"url": "u", "extmetadata": {"LicenseShortName": {"value": "CC BY-NC 2.0"}}}]},
            "-1": {"title": "File:Missing.jpg", "missing": ""},
        }}}
    out = commons.parse_imageinfo(data)
    img = out["A_b.jpg"]
    assert isinstance(img, commons.CommonsImage)
    assert img.author == "Jo" and img.license == "CC BY-SA 4.0" and img.thumb_url.endswith("600px-A_b.jpg")
    assert "허용하지 않는" in out["C.jpg"]
    assert out["Missing.jpg"] == "Commons에 파일 없음"
