import json
import time

import pytest
from fastapi.testclient import TestClient

from app import interview, mock
from app.engines.simulated import SimulatedEngines
from app.main import create_app
from app.mock import Library
from app.store import Store

SECOND = b"\1\0" * 16000
ME = {"username": "lin_yu", "password": "a long password", "email": "lin@example.com"}


@pytest.fixture
def library(tmp_path):
    root = tmp_path / "library"
    ready = dict.fromkeys(mock.SKILLS, "ready")
    for t in (1, 2):
        d = root / "7" / str(t)
        d.mkdir(parents=True)
        parts = [{"n": i + 1, "title": f"P{i}", "paras": [], "groups": [{"first": a, "last": b, "kind": "gap", "ask": [], "lines": []}]} for i, (a, b) in enumerate([(1, 13), (14, 26), (27, 40)])]
        (d / "reading.json").write_text(json.dumps({"parts": parts, "issues": []}))
        (d / "answers.json").write_text(json.dumps({"reading": {str(n): f"secret{n}" for n in range(1, 41)}}))
        tasks = [{"text": ["Describe the chart below in your own words."], "pictures": ["w1.webp"], "words": 150, "minutes": 20}, {"text": ["City or country?"], "pictures": [], "words": 250, "minutes": 40}]
        (d / "writing.json").write_text(json.dumps({"tasks": tasks, "issues": []}))
        speaking = {"part1": {"title": "Music", "questions": ["Do you like music? [Why/Why not?]", "When do you sing?"]}, "card": ["Describe a song.", "You should say:", "what it is", "who sings it", "and explain why you like it."], "part3": [{"title": "Songs", "questions": ["Why do songs change?"]}], "issues": []}
        (d / "speaking.json").write_text(json.dumps(speaking))
    missing = dict.fromkeys(mock.SKILLS, "not_ready")
    (root / "index.json").write_text(json.dumps([{"book": 7, "tests": [ready, ready, missing, missing]}]))
    return Library(root)


@pytest.fixture
def app(tmp_path, library):
    return create_app(SimulatedEngines(), Store(tmp_path / "data"), library)


@pytest.fixture
def page(app):
    with TestClient(app, base_url="http://127.0.0.1:8750") as client:
        yield client


def wait(page, reply):
    assert reply.status_code == 202, reply.text
    for _ in range(200):
        job = page.get(f"/api/jobs/{reply.json()['job']}").json()
        if job["done"]:
            assert job["error"] is None, job
            return job["result"]
        time.sleep(0.03)
    raise AssertionError("too slow")


def test_signing_up_out_and_in_again(page):
    assert page.get("/api/me").json() == {"profile": None, "phone_codes": False, "trials": {}}
    reply = page.post("/api/auth/sign-up", json=ME)
    assert reply.status_code == 201 and len(reply.json()["recovery"]) == 19
    cookie = reply.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie
    assert page.get("/api/me").json()["profile"]["username"] == "lin_yu"
    page.post("/api/auth/sign-out")
    assert page.get("/api/me").json()["profile"] is None
    assert page.post("/api/auth/sign-in", json={"who": "lin_yu", "password": "wrong"}).json() == {"detail": "wrong_sign_in"}
    assert page.post("/api/auth/sign-in", json={"who": "lin@example.com", "password": ME["password"]}).status_code == 200


def test_a_forgotten_password_and_a_new_one(page):
    code = page.post("/api/auth/sign-up", json=ME).json()["recovery"]
    page.post("/api/auth/sign-out")
    wrong = page.post("/api/auth/reset", json={"username": "lin_yu", "code": "AAAA-AAAA-AAAA-AAAA", "password": "another one here"})
    assert wrong.json()["detail"] == "wrong_code"
    good = {"username": "Lin_Yu", "code": code.lower(), "password": "another one here"}
    again = page.post("/api/auth/reset", json=good)
    assert again.status_code == 200 and again.json()["recovery"] != code
    assert page.post("/api/auth/reset", json=good).json()["detail"] == "wrong_code"
    assert page.post("/api/me/password", json={"old": "x", "new": "yet another one"}).json()["detail"] == "wrong_password"
    assert page.post("/api/me/password", json={"old": "another one here", "new": "yet another one"}).status_code == 200


def test_phone_codes_are_off_until_a_service_is_set_up(tmp_path, page):
    assert page.post("/api/auth/code", json={"phone": "13800138000"}).json() == {"detail": "codes_off"}
    sent = {}
    app = create_app(SimulatedEngines(), Store(tmp_path / "other"), Library(tmp_path), send_code=sent.__setitem__)
    with TestClient(app, base_url="http://127.0.0.1:8750") as other:
        assert other.post("/api/auth/code", json={"phone": "13800138000"}).status_code == 204
        body = {"username": "wei", "password": "a long password", "phone": "13800138000", "code": sent["+8613800138000"]}
        assert other.post("/api/auth/sign-up", json=body).status_code == 201


def test_deleting_a_profile_needs_the_password_and_removes_everything(page):
    page.post("/api/auth/sign-up", json=ME)
    page.post("/api/notebook", json={"kind": "word", "front": "brisk", "back": "quick"})
    assert page.post("/api/me/delete", json={"password": "no"}).status_code == 400
    assert page.post("/api/me/delete", json={"password": ME["password"]}).status_code == 204
    assert page.get("/api/me").json()["profile"] is None
    page.post("/api/auth/sign-up", json=ME)
    assert page.get("/api/notebook").json() == []


def test_a_reading_mock_from_start_to_review_without_leaking_answers(page):
    page.post("/api/auth/sign-up", json=ME)
    start = page.post("/api/mock/start", json={"book": 7, "test": 1, "skill": "reading"})
    paper = start.json()
    assert "secret" not in start.text and paper["left"] == 3600 and len(paper["paper"]["parts"]) == 3
    key = paper["key"]
    answers = {str(n): f"secret{n}" for n in range(1, 36)}
    assert page.put(f"/api/attempts/{key}", json={"answers": answers, "flags": [3], "left": 3000}).status_code == 204
    page.put(f"/api/attempts/{key}", json={"left": 99999})
    again = page.post("/api/mock/start", json={"book": 7, "test": 1, "skill": "reading", "shuffle": True}).json()
    assert (again["key"], again["left"], again["answers"], again["flags"]) == (key, 3000, answers, [3]), "it continues"
    assert page.get("/api/attempts").json()[0]["answered"] == 35
    result = wait(page, page.post(f"/api/attempts/{key}/hand-in"))
    marked = page.get(f"/api/papers/{result['id']}").json()
    assert (marked["correct"], marked["total"], marked["band"]) == (35, 40, 8)
    assert marked["reward"]["why"] == "rushed" and marked["paper"]["parts"]
    assert page.get("/api/attempts").json() == []
    assert page.get("/api/papers").json()[0]["title"] == "Cambridge IELTS 7 · Test 1"
    assert page.post("/api/mock/start", json={"book": 7, "test": 3, "skill": "reading"}).json() == {"detail": "no_paper"}


def test_a_writing_mock_gets_bands_and_fills_the_notebook(page):
    page.post("/api/auth/sign-up", json=ME)
    key = page.post("/api/mock/start", json={"book": 7, "test": 1, "skill": "writing"}).json()["key"]
    said = "I want to talk about it. Um, there are many. When I was in my first year I didn't knew anybody, and I met my best friend in one of this restaurants. "
    text = said + " ".join(f"On day {i} we walked to shop number {i} and it was a little better than the last one." for i in range(12))
    page.put(f"/api/attempts/{key}", json={"answers": {"1": text, "2": text}})
    result = wait(page, page.post(f"/api/attempts/{key}/hand-in"))
    marked = page.get(f"/api/papers/{result['id']}").json()
    assert marked["band"] >= 6 and len(marked["tasks"]) == 2 and marked["reward"]["why"] == "rushed"
    cards = page.get("/api/notebook").json()
    assert cards and cards[0]["kind"] == "sentence" and "know" in cards[0]["back"]
    assert page.post(f"/api/notebook/{cards[0]['id']}", json={"knew": True}).json()["moved"]


@pytest.mark.parametrize("skill, extra", [("reading", {"length": "short"}), ("listening", {"length": "short"}), ("writing", {"kind": "report", "words": 150})])
def test_new_exercises_can_be_made_done_and_reviewed(page, skill, extra):
    page.post("/api/auth/sign-up", json=ME)
    setting = {"skill": skill, "difficulty": "medium", "variety": "uk", **extra}
    exercise = wait(page, page.post("/api/practice/make", json=setting))["exercise"]
    started = page.post("/api/practice/start", json=setting | {"exercise": exercise, "minutes": 10})
    paper = started.json()
    assert paper["left"] == 600 and "proof" not in started.text and '"script"' not in started.text
    if skill == "listening":
        assert page.get(f"/api/practice/{exercise}/lines/0").headers["content-type"] == "audio/wav"
        assert page.get(f"/api/practice/{exercise}/lines/99").status_code == 404
    page.put(f"/api/attempts/{paper['key']}", json={"answers": {"1": "storm " + "word " * 160 if skill == "writing" else "storm"}})
    result = wait(page, page.post(f"/api/attempts/{paper['key']}/hand-in"))
    marked = page.get(f"/api/papers/{result['id']}").json()
    assert marked["skill"] == skill and (skill == "writing" or marked["rows"][0]["answer"])
    assert bool(marked["script"]) == (skill == "listening")


def test_settings_that_mean_nothing_are_refused(page):
    for bad in ({"length": None}, {"difficulty": "god"}, {"skill": "speaking"}, {"length": "short", "surprise": 1}):
        body = {"skill": "reading", "difficulty": "easy", "variety": "uk", "length": "short"} | bad
        assert page.post("/api/practice/make", json=body).status_code == 422, bad


def test_nobody_sees_another_profiles_work(app, page):
    page.post("/api/auth/sign-up", json=ME)
    key = page.post("/api/mock/start", json={"book": 7, "test": 1, "skill": "reading"}).json()["key"]
    with TestClient(app, base_url="http://127.0.0.1:8750") as other:
        other.post("/api/auth/sign-up", json=ME | {"username": "someone", "email": "x@example.com"})
        assert other.get(f"/api/attempts/{key}").status_code == 404
        assert other.get("/api/attempts").json() == [] == other.get("/api/papers").json()


def test_prefs_and_locked_icons(page):
    page.post("/api/auth/sign-up", json=ME)
    assert page.patch("/api/prefs", json={"avatar": "panda", "target_band": 7, "exam_date": "2027-03-01"}).json()["avatar"] == "panda"
    assert page.patch("/api/prefs", json={"avatar": "dragon"}).json() == {"detail": "locked"}
    assert page.patch("/api/prefs", json={"daily_minutes": 2}).status_code == 422
    progress = page.get("/api/progress").json()
    assert progress["prefs"]["target_band"] == 7 and progress["level"] == 1 and len(progress["ranks"]) == 11


def talk(page, **settings):
    with page.websocket_connect("ws://127.0.0.1:8750/ws/exam") as ws:
        ws.send_json({"type": "start", "variety": "uk"} | settings)
        first = ws.receive_json()
        if first["type"] != "session":
            return first, []
        steps, step = [], ws.receive_json()
        while step["type"] == "step":
            steps.append(step)
            ws.send_json({"type": "answer_start"})
            ws.send_bytes(SECOND)
            ws.send_json({"type": "answer_end"})
            assert ws.receive_json()["type"] == "saved"
            step = ws.receive_json()
        while step["type"] == "scoring":
            step = ws.receive_json()
        return step["report"], steps


def test_a_speaking_mock_asks_what_the_book_asks(page):
    page.post("/api/auth/sign-up", json=ME)
    report, steps = talk(page, mode="mock", book=7, test=1)
    assert steps[0]["text"] == "Do you like music? Why, or why not?"
    assert (steps[2]["kind"], steps[2]["points"], steps[2]["why"]) == ("cue", ["what it is", "who sings it"], "and explain why you like it.")
    assert (report["kind"], report["book"], report["title"]) == ("mock", 7, "Cambridge IELTS 7 · Test 1")
    assert report["reward"]["why"] == "rushed"
    assert talk(page, mode="mock", book=7, test=4)[0] == {"type": "error", "code": "no_paper"}


def test_an_interview_for_the_learners_own_role_with_coaching(page):
    page.post("/api/auth/sign-up", json=ME)
    report, steps = talk(page, mode="interview", about="job", count=4, difficulty="medium", role="Baker")
    texts = [s["text"] for s in steps if s["kind"] == "question"]
    assert len(texts) == 4 and any("in this role" in t for t in texts)
    assert report["coaching"]["points"][0]["mean"] == 4 and len(report["coaching"]["answers"]) == len(report["answers"])


def test_a_self_introduction(page):
    page.post("/api/auth/sign-up", json=ME)
    report, steps = talk(page, mode="introduction", about="class", seconds=30)
    assert len(steps) == 1 and steps[0]["prep_s"] == 60 and len(steps[0]["points"]) == 4
    assert report["coaching"]["kind"] == "class" and report["coaching"]["pace"] == 110


def test_bad_spoken_settings_are_refused(page):
    for bad in ({"mode": "interview", "about": "x", "count": 4}, {"mode": "interview", "about": "job", "count": 999}, {"mode": "introduction", "about": "job", "seconds": 5}, {"mode": "part1", "count": 99}, {"mode": "mock"}, {}):
        assert talk(page, **bad)[0] == {"type": "error", "code": "bad_message"}, bad


def test_every_interview_has_the_length_that_was_chosen():
    import random

    for kind in interview.content()["kinds"]:
        for difficulty in interview.HARDEST:
            for count in interview.COUNTS:
                exam = interview.build(kind["id"], difficulty, count, random.Random(1), ["Own question?"] * 3)
                assert len(exam.steps) == count, (kind["id"], difficulty, count)
        assert all(q[1].endswith(("?", ".")) and q[2] and q[3] for q in kind["questions"])


def test_a_learner_can_take_their_data_away(page):
    page.post("/api/auth/sign-up", json=ME)
    page.post("/api/notebook", json={"kind": "word", "front": "haggle", "back": "argue about a price"})
    reply = page.get("/api/me/data")
    assert "attachment" in reply.headers["content-disposition"]
    found = reply.json()
    assert found["profile"]["username"] == ME["username"] and found["notebook"][0]["front"] == "haggle"
    assert ME["password"] not in reply.text and "hash" not in reply.text
    page.post("/api/auth/sign-out")
    assert page.get("/api/me/data").json()["notebook"] == []


def test_every_reply_tells_the_browser_to_stay_inside(page):
    headers = page.get("/api/me").headers
    assert "default-src 'self'" in headers["content-security-policy"] and "frame-ancestors 'none'" in headers["content-security-policy"]
    assert headers["x-content-type-options"] == "nosniff"


def test_a_paper_handed_in_twice_counts_once(page):
    page.post("/api/auth/sign-up", json=ME)
    key = page.post("/api/mock/start", json={"book": 7, "test": 1, "skill": "writing"}).json()["key"]
    page.put(f"/api/attempts/{key}", json={"answers": {"1": "word " * 160, "2": "word " * 260}})
    replies = [page.post(f"/api/attempts/{key}/hand-in") for _ in range(2)]
    ends = [wait(page, reply) for reply in replies]
    assert ends[0]["id"] and ends[0] == ends[1]
    assert len(page.get("/api/papers").json()) == 1
    # a save that was still on its way must not reopen the paper
    page.put(f"/api/attempts/{key}", json={"answers": {"1": "late"}})
    assert page.get("/api/attempts").json() == []
