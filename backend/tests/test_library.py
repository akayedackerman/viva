import json

from tools.check_library import check, state


def _paper(folder, skill, paper, answers=None):
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{skill}.json").write_text(json.dumps(paper))
    if answers is not None:
        (folder / "answers.json").write_text(json.dumps({skill: answers}))


def _parts(*spans, **extra):
    return {"parts": [{"n": i + 1, "groups": [{"first": a, "last": b, "kind": "gap", "ask": [], **extra}]} for i, (a, b) in enumerate(spans)], "issues": []}


ALL = {str(n): "x" for n in range(1, 41)}


def test_a_complete_reading_paper_is_ready(tmp_path):
    _paper(tmp_path, "reading", _parts((1, 13), (14, 26), (27, 40)), ALL)
    assert state(tmp_path, "reading") == ("ready", [])


def test_gaps_in_numbers_answers_pictures_or_sound_are_named(tmp_path):
    _paper(tmp_path / "a", "reading", _parts((1, 13), (15, 40)), ALL)
    assert state(tmp_path / "a", "reading")[0] == "not_ready"
    _paper(tmp_path / "b", "reading", _parts((1, 40)), ALL | {"7": ""})
    assert state(tmp_path / "b", "reading") == ("no_key", ["no answer for [7]"])
    _paper(tmp_path / "c", "reading", _parts((1, 40), picture="q1.webp"), ALL)
    assert state(tmp_path / "c", "reading") == ("not_ready", ["picture q1.webp is missing"])
    _paper(tmp_path / "d", "listening", _parts((1, 40)), ALL)
    assert state(tmp_path / "d", "listening")[0] == "no_recording"
    assert state(tmp_path / "e", "listening")[0] == "no_book"


def test_the_index_lists_every_book(tmp_path):
    _paper(tmp_path / "3" / "2", "writing", {"tasks": [{}, {}], "issues": []})
    index, notes = check(tmp_path)
    assert len(index) == 21 and index[2]["tests"][1]["writing"] == "ready" and index[2]["tests"][1]["reading"] == "not_ready" and notes == []
