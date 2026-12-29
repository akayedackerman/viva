import json
import random

import pytest

from app import mock
from app.mock import Library, NoPaper, accepted, band, mark, right


@pytest.mark.parametrize(
    "printed, given, ok",
    [
        ("movie/film", "Film", True),
        ("Wednesdays", "wednesdays ", True),
        ("Wednesdays", "wensdays", False),
        ("(the) sea / ocean", "the ocean", True),
        ("(the) sea / ocean", "sea", True),
        ("practice / practise", "practise", True),
        ("(a) car park", "a car-park", True),
        ("(a) car park", "carpark", True),
        ("2,500", "2500", True),
        ("£50", "£ 50", True),
        ("24/7", "24/7", True),
        ("24/7", "24", False),
        ("9.30 // 9:30 // half past nine", "9.30", True),
        ("Hall NOT Hal", "hall", True),
        ("centre ACCEPT center", "center", True),
        ("NOT GIVEN", "NOT GIVEN", True),
        ("NOT GIVEN", "FALSE", False),
        ("red car/bus", "red bus", True),
        ("egg", "eggs", False),
        ("egg", "", False),
        ("children's", "children’s", True),
        ("C", "c", True),
        ("5th/new taste", "5th taste", True),
        ("5th/new taste", "5th", False),
        ("labour/labor-intensive", "labour intensive", True),
        ("(the) 17th(of) October", "17 October", True),
        ("(the) 17th(of) October", "October 17th", True),
        ("20/ twenty percent", "20 %", False),
        ("20 percent", "20%", True),
        ("third / 3rd", "3rd", True),
    ],
)
def test_marking_is_strict_about_spelling_and_relaxed_about_form(printed, given, ok):
    assert right(given, printed) is ok, accepted(printed)


def test_a_set_of_letters_pays_once_for_each_letter_in_any_order():
    pair = {"any": 21, "opts": ["C", "E"]}
    key = {21: pair, 22: pair}
    assert [r["right"] for r in mark(key, {21: "E", 22: "C"})] == [True, True]
    assert [r["right"] for r in mark(key, {21: "C", 22: "C"})] == [True, False]
    assert [r["right"] for r in mark(key, {21: "A"})] == [False, False]


def test_bands_follow_the_published_points():
    listening, reading = {16: 5, 23: 6, 30: 7, 35: 8}, {15: 5, 23: 6, 30: 7, 35: 8}
    assert all(band("listening", n) == b for n, b in listening.items())
    assert all(band("reading", n) == b for n, b in reading.items())
    assert (band("reading", 40), band("reading", 0), band("reading", 1)) == (9, 0, 1)
    assert [band("listening", n) for n in range(41)] == sorted(band("listening", n) for n in range(41))


@pytest.fixture
def library(tmp_path):
    ready = dict.fromkeys(mock.SKILLS, "ready")
    for t in (1, 2, 3):
        d = tmp_path / "7" / str(t)
        d.mkdir(parents=True)
        edges = [(1, 13), (14, 26), (27, 40)] if t < 3 else [(1, 14), (15, 26), (27, 40)]
        parts = [{"n": i + 1, "groups": [{"first": a, "last": b, "kind": "gap", "lines": [t]}]} for i, (a, b) in enumerate(edges)]
        (d / "reading.json").write_text(json.dumps({"parts": parts, "issues": []}))
        (d / "answers.json").write_text(json.dumps({"reading": {str(n): f"t{t}q{n}" for n in range(1, 41)}}))
        (d / "writing.json").write_text(json.dumps({"tasks": [], "issues": []}))
        (d / "l1.mp3").write_bytes(b"x")
    tests = [ready, ready, ready, ready | {"reading": "no_key"}]
    (tmp_path / "index.json").write_text(json.dumps([{"book": 7, "tests": tests}]))
    return Library(tmp_path)


def test_papers_never_carry_answers_and_mixed_papers_still_number_1_to_40(library):
    paper = library.paper(7, "reading", [1])
    assert "t1q" not in json.dumps(paper)
    for seed in range(20):
        tests = library.mixed(7, "reading", random.Random(seed))
        assert len(set(tests)) > 1
        key = library.key(7, "reading", tests)
        assert list(key) == list(range(1, 41)) and key[1] == f"t{tests[0]}q1" and key[40] == f"t{tests[2]}q40"


def test_what_is_not_ready_cannot_be_opened(library):
    for book, test, skill in ((7, 4, "reading"), (8, 1, "reading"), (99, 1, "reading"), (7, 9, "reading")):
        with pytest.raises(NoPaper):
            library.load(book, test, skill)
    for name in ("answers.json", "../1/answers.json", "l9.mp3", "l2.mp3"):
        with pytest.raises(NoPaper):
            library.media(7, 1, name)
    assert library.media(7, 1, "l1.mp3").is_file()


def test_without_the_folder_every_paper_is_missing(tmp_path):
    empty = Library(tmp_path / "none")
    assert not empty.installed and len(empty.index()) == 21
    assert {v for b in empty.index() for t in b["tests"] for v in t.values()} == {"no_book"}


@pytest.mark.skipif(not mock.Library().installed, reason="needs the learner's own books")
def test_every_ready_paper_opens_and_its_own_answers_get_full_marks():
    library, count = Library(), 0
    wrong = []
    for row in library.index():
        for t, skills in enumerate(row["tests"], 1):
            for skill in ("listening", "reading"):
                if skills[skill] != "ready":
                    continue
                key = library.key(row["book"], skill, [t])
                given = {n: accepted(a["opts"][n - a["any"]] if isinstance(a, dict) else a)[0] for n, a in key.items()}
                wrong += [(row["book"], t, skill, r) for r in mark(key, given) if not r["right"]]
                count += 1
    assert not wrong and count > 60
