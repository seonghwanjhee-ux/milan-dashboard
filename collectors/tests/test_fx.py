from collectors.sources.ecb.fx import parse_rates

XML = """<gesmes:Envelope><Cube><Cube time='2026-11-27'>
<Cube currency='USD' rate='1.0957'/><Cube currency='JPY' rate='165.1'/><Cube currency='GBP' rate='0.83504'/>
<Cube currency='KRW' rate='1462.65'/></Cube></Cube></gesmes:Envelope>"""


def test_parse_rates():
    day, rates = parse_rates(XML)
    assert day == "2026-11-27"
    assert rates == {"USD": 1.0957, "GBP": 0.83504, "KRW": 1462.65}
