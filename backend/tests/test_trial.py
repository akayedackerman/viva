import time

import pytest
from test_api import ME, SECOND, app, library, page, wait  # noqa: F401  (fixtures)

from app.store import Store
from app.trial import NotFree, Trials

DAY = 24 * 3600
NOON = time.mktime((2027, 1, 5, 12, 0, 0, 0, 0, -1))
EXAM = "ws://127.0.0.1:8750/ws/exam"
SHORT = {"skill": "reading", "difficulty": "easy", "variety": "uk", "length": "short"}


@pytest.fixture
def trials(app):
    """The app's free minutes, with a clock that only moves when it is told to."""
    found = app.state.context.trials
    found.at = NOON
    found.clock = lambda: found.at
    return found


def over(reply, code="trial_over"):
    assert (reply.status_code, reply.json()) == (401, {"detail": code}), reply.text


def test_the_minute_runs_once_a_day_whatever_happens_to_the_clock(tmp_path):
    now = [NOON]
    trials = Trials(Store(tmp_path), lambda: now[0])
    assert trials.left("a") == 60 and not trials.running("a") and trials.all() == {}
    assert trials.begin("a") == 60
    now[0] += 45
    assert trials.begin("a") == 15, "starting again does not start over"
    assert trials.left("b") == 60, "every test has its own minute"
    now[0] += 15
    for later in (0, 3600):
        now[0] = NOON + 60 + later
        with pytest.raises(NotFree):
            trials.begin("a")
    now[0] = NOON - 3 * DAY  # someone turned the clock back
    with pytest.raises(NotFree):
        trials.begin("a")
    now[0] = NOON + DAY
    assert trials.begin("a") == 60
    assert Trials(Store(tmp_path), lambda: now[0] + 61).left("a") == 0, "a restart changes nothing"


def test_a_minute_that_crosses_midnight_is_not_given_twice(tmp_path):
    now = [NOON + 12 * 3600 - 20]
    trials = Trials(Store(tmp_path), lambda: now[0])
    trials.begin("a")
    now[0] += 40
    assert trials.begin("a") == 20


def test_a_guest_can_look_at_every_page_but_change_nothing(page):
    for path in ("me", "progress", "notebook", "mock", "attempts", "papers", "history", "interviews", "listening", "sample-report", "status"):
        assert page.get(f"/api/{path}").status_code == 200, path
    over(page.patch("/api/prefs", json={"avatar": "panda"}), "profile_needed")
    over(page.post("/api/notebook", json={"kind": "word", "front": "a", "back": "b"}), "profile_needed")
    over(page.post("/api/notebook/x", json={"knew": True}), "profile_needed")
    over(page.post("/api/word", json={"word": "brisk"}), "profile_needed")
    over(page.post("/api/listening/pottery/submit", json={"variety": "uk", "answers": []}), "profile_needed")
    over(page.post("/api/listening/answer-audio", content=bytes(3200)), "profile_needed")


def test_a_guest_sees_a_mock_paper_for_one_minute_and_it_is_never_marked(page, trials):
    start = {"book": 7, "test": 1, "skill": "reading"}
    paper = page.post("/api/mock/start", json=start | {"shuffle": True}).json()
    key = paper["key"]
    assert (paper["paper"], paper["trial"], paper["tests"]) == (None, 60, [1]), "no questions before the minute starts"
    assert page.get(f"/api/attempts/{key}").json()["paper"] is None
    over(page.put(f"/api/attempts/{key}", json={"answers": {"1": "x"}}))
    begun = page.post(f"/api/attempts/{key}/try").json()
    assert begun["trial"] == 60 and len(begun["paper"]["parts"]) == 3
    trials.at += 40
    assert page.put(f"/api/attempts/{key}", json={"answers": {"1": "secret1"}, "left": 3560}).status_code == 204
    again = page.get(f"/api/attempts/{key}").json()
    assert again["trial"] == 20 and again["paper"], "loading the page again goes on, it does not start over"
    over(page.post(f"/api/attempts/{key}/hand-in"), "profile_needed")
    trials.at += 25
    assert page.put(f"/api/attempts/{key}", json={"answers": {"1": "secret1", "2": "secret2"}}).status_code == 204, "the last answers arrive late"
    trials.at += 10
    over(page.put(f"/api/attempts/{key}", json={"answers": {}}))
    assert page.get(f"/api/attempts/{key}").json()["paper"] is None
    over(page.post(f"/api/attempts/{key}/try"))
    page.delete(f"/api/attempts/{key}")
    over(page.post("/api/mock/start", json=start))
    assert page.get("/api/me").json()["trials"] == {key: 0}
    assert page.post("/api/mock/start", json=start | {"test": 2}).status_code == 200, "another test has its own minute"


@pytest.mark.parametrize("way", ["sign-up", "sign-in"])
def test_the_test_goes_on_after_signing_up_or_in(page, trials, way):
    if way == "sign-in":
        page.post("/api/auth/sign-up", json=ME)
        page.post("/api/auth/sign-out")
    key = page.post("/api/mock/start", json={"book": 7, "test": 1, "skill": "reading"}).json()["key"]
    page.post(f"/api/attempts/{key}/try")
    page.put(f"/api/attempts/{key}", json={"answers": {str(n): f"secret{n}" for n in range(1, 30)}, "left": 3541})
    trials.at += 300
    page.post(f"/api/auth/{way}", json=ME if way == "sign-up" else {"who": ME["username"], "password": ME["password"], "take": key})
    paper = page.get(f"/api/attempts/{key}").json()
    assert paper["left"] == 3541 and len(paper["answers"]) == 29 and paper["paper"]["parts"] and "trial" not in paper
    result = wait(page, page.post(f"/api/attempts/{key}/hand-in"))
    marked = page.get(f"/api/papers/{result['id']}").json()
    assert marked["correct"] == 29 and marked["reward"]["why"] == "rushed", "it counts for the profile"
    assert page.get("/api/me").json()["trials"] == {}


def test_signing_in_never_replaces_work_that_is_already_there(page, trials):
    start = {"book": 7, "test": 1, "skill": "reading"}
    page.post("/api/auth/sign-up", json=ME)
    key = page.post("/api/mock/start", json=start).json()["key"]
    page.put(f"/api/attempts/{key}", json={"answers": {"1": "mine"}})
    page.post("/api/auth/sign-out")
    page.post("/api/mock/start", json=start)
    page.post("/api/auth/sign-in", json={"who": ME["username"], "password": ME["password"], "take": key})
    assert page.get(f"/api/attempts/{key}").json()["answers"] == {"1": "mine"}


def test_new_exercises_share_one_minute(page, trials):
    def make():
        return page.post("/api/practice/make", json=SHORT)

    first, second = (wait(page, make())["exercise"] for _ in range(2))
    key = page.post("/api/practice/start", json=SHORT | {"exercise": first}).json()["key"]
    page.post(f"/api/attempts/{key}/try")
    trials.at += 61
    over(page.post("/api/practice/start", json=SHORT | {"exercise": second}))
    over(make())
    listening = SHORT | {"skill": "listening"}
    exercise = wait(page, page.post("/api/practice/make", json=listening))["exercise"]
    key = page.post("/api/practice/start", json=listening | {"exercise": exercise}).json()["key"]
    over(page.get(f"/api/practice/{exercise}/lines/0"))
    page.post(f"/api/attempts/{key}/try")
    assert page.get(f"/api/practice/{exercise}/lines/0").status_code == 200
    trials.at += 61
    over(page.get(f"/api/practice/{exercise}/lines/0"))


def test_recordings_play_for_one_minute(page, trials, library):
    over(page.get("/api/listening/garden/lines/0"))
    assert page.post("/api/listening/nothing/try").status_code == 404
    assert page.post("/api/listening/garden/try").json() == {"trial": 60}
    assert page.get("/api/listening/garden/lines/0").status_code == 200
    assert page.post("/api/listening/answer-audio", content=bytes(3200)).status_code == 200
    trials.at += 61
    over(page.get("/api/listening/garden/lines/0"))
    over(page.post("/api/listening/garden/try"))
    over(page.post("/api/listening/answer-audio", content=bytes(3200)), "profile_needed")
    over(page.get("/api/mock/media/7/1/l1.mp3"))
    page.post("/api/auth/sign-up", json=ME)
    assert page.post("/api/listening/garden/try").json() == {"trial": None}
    assert page.get("/api/listening/garden/lines/0").status_code == 200


def answer(ws):
    ws.send_json({"type": "answer_start"})
    ws.send_bytes(SECOND)
    ws.send_json({"type": "answer_end"})


def test_a_spoken_test_stops_after_the_minute_and_goes_on_after_signing_up(page, app):
    app.state.context.trials.seconds = 0.6
    ask = {"type": "start", "variety": "uk", "mode": "part1", "count": 3}
    with page.websocket_connect(EXAM) as ws:
        ws.send_json(ask)
        session = ws.receive_json()["id"]
        first = ws.receive_json()
        assert first["type"] == "step" and 0 < first["trial"] <= 0.6
        answer(ws)
        assert ws.receive_json() == {"type": "saved"}
        second = ws.receive_json()
        assert second["type"] == "step" and "trial" not in second
        assert ws.receive_json() == {"type": "trial_over"}, "the server ends it by itself"
        answer(ws)
        assert ws.receive_json() == {"type": "trial_over"}
    with page.websocket_connect(EXAM) as ws:
        ws.send_json({"type": "resume", "session": session})
        assert ws.receive_json() == {"type": "trial_over"}, "coming back does not help"
    with page.websocket_connect(EXAM) as ws:
        ws.send_json(ask)
        assert ws.receive_json() == {"type": "trial_over"}, "neither does a new test of the same kind"
    page.post("/api/auth/sign-up", json=ME)
    with page.websocket_connect(EXAM) as ws:
        ws.send_json({"type": "resume", "session": session})
        assert ws.receive_json()["text"] == second["text"], "the question that was cut off is asked again"
        for _ in range(2):
            answer(ws)
            assert ws.receive_json() == {"type": "saved"}
            message = ws.receive_json()
        while message["type"] == "scoring":
            message = ws.receive_json()
        assert len(message["report"]["answers"]) == 3 and message["report"]["reward"]["why"] != "guest"
    assert len(page.get("/api/history").json()) == 1


def test_a_guest_who_finishes_early_gets_no_report_until_signing_in(page):
    page.post("/api/auth/sign-up", json=ME)
    page.post("/api/auth/sign-out")
    with page.websocket_connect(EXAM) as ws:
        ws.send_json({"type": "start", "variety": "uk", "mode": "introduction", "about": "class", "seconds": 30})
        session = ws.receive_json()["id"]
        ws.receive_json()
        answer(ws)
        assert [ws.receive_json()["type"] for _ in range(2)] == ["saved", "trial_over"]
        ws.send_json({"type": "finish"})
        assert ws.receive_json()["type"] == "trial_over"
    assert page.get("/api/history").json() == []
    page.post("/api/auth/sign-in", json={"who": ME["username"], "password": ME["password"]})
    with page.websocket_connect(EXAM) as ws:
        ws.send_json({"type": "resume", "session": session})
        while (message := ws.receive_json())["type"] == "scoring":
            pass
        assert message["report"]["coaching"]["kind"] == "class"


def test_a_session_of_a_profile_is_never_handed_to_another(page):
    page.post("/api/auth/sign-up", json=ME)
    with page.websocket_connect(EXAM) as ws:
        ws.send_json({"type": "start", "variety": "uk", "mode": "part1", "count": 3})
        session = ws.receive_json()["id"]
        ws.receive_json()
    for sign in (lambda: page.post("/api/auth/sign-out"), lambda: page.post("/api/auth/sign-up", json=ME | {"username": "other", "email": "o@example.com"})):
        sign()
        with page.websocket_connect(EXAM) as ws:
            ws.send_json({"type": "resume", "session": session})
            assert ws.receive_json() == {"type": "error", "code": "session_lost"}
