from datetime import date

from collectors.sources.wikipedia.match_events import events_for_match, parse_match_boxes

GOAL = '<span class="fb-goal"><span typeof="mw:File"><span title="Goal"><img alt="" src="x"/></span></span> <span>{t}</span></span>'
CARD = '<span typeof="mw:File"><a href="/wiki/File:Yellow_card.svg"><img alt="{alt}" src="y"/></a></span><span>&#160;{t}</span>'

HTML = f"""
<table class="mw-collapsible vevent tmpl-football-box-collapsible"><tbody>
<tr><td><span>22 November 2026</span> <small>12</small></td><td class="vcard attendee"><b> Milan </b></td>
<td><b>3–1</b></td><td class="vcard attendee"><b> <a href="/wiki/F">Frosinone</a> </b></td><td>Milan</td></tr>
<tr><td>15:00</td>
<td><ul>
<li><a href="/wiki/C">Calvani</a> {GOAL.format(t="4' (o.g.)")}</li>
<li><a href="/wiki/R">Ramos</a> {GOAL.format(t="19'")}{GOAL.format(t="90+3' (pen.)")}</li>
<li><a href="/wiki/D">Diawara</a> {CARD.format(alt="Yellow card", t="29'")}</li>
</ul></td><td>Report</td>
<td><ul><li><a href="/wiki/M">Masini</a> {GOAL.format(t="25'")} {CARD.format(alt="Red card", t="80'")}</li></ul></td>
<td>Stadium</td></tr></tbody></table>
<table class="tmpl-football-box-collapsible"><tbody>
<tr><td>1 December 2026</td><td>Inter</td><td>1–0</td><td>Roma</td><td>x</td></tr><tr><td></td><td></td><td></td><td></td><td></td></tr>
</tbody></table>
"""


def test_parse_box_goals_cards_and_sides():
    boxes = parse_match_boxes(HTML)
    assert len(boxes) == 1                       # 밀란 경기가 아닌 상자는 건너뜀
    b = boxes[0]
    assert b["date"] == date(2026, 11, 22) and b["score"] == (3, 1)
    ev = events_for_match(b, milan_home=True)
    kinds = [(e["minute"], e["stoppage"], e["kind"], e["side"], e["player_name"]) for e in ev]
    assert kinds == [
        (4, None, "own_goal", "milan", "Calvani"),
        (19, None, "goal", "milan", "Ramos"),
        (25, None, "goal", "opponent", "Masini"),
        (29, None, "yellow", "milan", "Diawara"),
        (80, None, "red", "opponent", "Masini"),
        (90, 3, "penalty_goal", "milan", "Ramos"),
    ]
    assert [e["seq"] for e in ev] == list(range(6))


def test_away_match_flips_sides():
    ev = events_for_match(parse_match_boxes(HTML)[0], milan_home=False)
    assert {e["side"] for e in ev if e["player_name"] == "Masini"} == {"milan"}
