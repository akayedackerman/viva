import json

import pytest
from fastapi.testclient import TestClient

from app.engines.simulated import SimulatedEngines
from app.listening import _tokens, check, recordings
from app.main import create_app
from app.store import Store


@pytest.mark.parametrize(
    "answer, accepted",
    [
        ("color", "colour"),
        ("fifteen", "15"),
        ("15", "fifteen"),
        ("The Library", "library"),
        ("  library. ", "the library"),
        ("twenty five", "25"),
        ("twenty-five", "25"),
        ("one hundred and twenty", "120"),
        ("£25", "25"),
        ("9:30", "nine thirty"),
        ("oh seven seven double two", "07722"),
        ("four one seven double nine", "41799"),
        ("three o'clock", "3 o'clock"),
        ("1,500", "one thousand five hundred"),
        ("41 ,792", "41792"),
        ("bus stop", "bus-stop"),
    ],
)
def test_same_answer_in_another_form(answer, accepted):
    assert check(answer, [accepted])


@pytest.mark.parametrize(
    "answer, accepted",
    [
        ("fifty", "fifteen"),
        ("50", "15"),
        ("", "library"),
        ("the", "library"),
        ("...", "library"),
        ("libraries", "library"),
        ("not the library", "library"),
        ("52", "25"),
        ("twenty", "25"),
        ("five twenty", "25"),
        ("four one seven", "471"),
    ],
)
def test_different_answers(answer, accepted):
    assert not check(answer, [accepted])


def test_any_accepted_answer_will_do():
    assert check("cycle", ["bike", "cycle"])
    assert not check("car", ["bike", "cycle"])


EVERY = [(v, r) for v in ("us", "uk") for r in recordings(v).values()]


@pytest.fixture
def page(tmp_path):
    with TestClient(create_app(SimulatedEngines(), Store(tmp_path)), base_url="http://127.0.0.1:8750") as client:
        client.post("/api/auth/sign-up", json={"username": "lin_yu", "password": "a long password", "email": "lin@example.com"})
        yield client


@pytest.mark.parametrize("variety, recording", EVERY, ids=lambda x: getattr(x, "id", x))
def test_every_answer_is_said_in_its_line(variety, recording):
    assert len(recording.questions) == 10
    for q in recording.questions:
        said, answer = _tokens(recording.lines[q.line][1]), _tokens(q.accepted[0])
        assert any(said[i : i + len(answer)] == answer for i in range(len(said))), q
        assert "{" not in q.before + "".join(q.accepted)
        assert all(check(a, list(q.accepted)) for a in q.accepted)
    assert [q.line for q in recording.questions] == sorted(q.line for q in recording.questions)


@pytest.mark.parametrize("variety, recording", EVERY, ids=lambda x: getattr(x, "id", x))
def test_answers_are_not_sent_before_submitting(page, variety, recording):
    sent = page.get(f"/api/listening?variety={variety}")
    paper = next(p for p in sent.json() if p["id"] == recording.id)
    assert set(paper) == {"id", "kind", "title", "lines", "questions"}
    assert all(set(q) == {"before", "after"} for q in paper["questions"])
    assert not any(text in json.dumps(paper) for _, text in recording.lines)
    for q, shown in zip(recording.questions, paper["questions"]):
        assert not any(f" {a.lower()} " in f" {shown['before']} {shown['after']} ".lower() for a in q.accepted)


def test_submitting_marks_the_paper(page):
    right = [q.accepted[-1] for q in recordings("uk")["pottery"].questions]
    got = page.post("/api/listening/pottery/submit", json={"variety": "uk", "answers": right}).json()
    assert (got["correct"], got["total"], len(got["script"])) == (10, 10, 22)
    got = page.post("/api/listening/pottery/submit", json={"variety": "uk", "answers": ["Thursday"]}).json()
    assert got["correct"] == 0 and got["results"][0] == {"given": "Thursday", "right": False, "answer": "Tuesdays", "line": 2}
    assert "band" not in json.dumps(got)


def test_recordings_and_spoken_answers(page):
    assert page.get("/api/listening/garden/lines/0?variety=us").content[:4] == b"RIFF"
    assert page.get("/api/listening/garden/lines/99").status_code == 404
    assert page.get("/api/listening/nothing/lines/0").status_code == 404
    assert set(page.post("/api/listening/answer-audio", content=bytes(32000)).json()) == {"text"}
    assert page.post("/api/listening/answer-audio", content=bytes(400_000)).status_code == 413
