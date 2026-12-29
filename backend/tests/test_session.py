import json
from contextlib import contextmanager

import pytest
from fastapi.testclient import TestClient

from app.engines.base import EngineError
from app.engines.simulated import SimulatedEngines
from app.main import create_app
from app.store import Store

SECOND = b"\1\0" * 16000


@contextmanager
def page(tmp_path, engines=None):
    app = create_app(engines or SimulatedEngines(), Store(tmp_path))
    with TestClient(app, base_url="http://127.0.0.1:8750") as client:
        client.post("/api/auth/sign-up", json={"username": "lin_yu", "password": "a long password", "email": "lin@example.com"})
        yield client


def start(ws, **settings):
    ws.send_json({"type": "start", "mode": "part2", "variety": "uk"} | settings)
    session = ws.receive_json()
    assert session["type"] == "session"
    return session["id"], ws.receive_json()


def answer(ws, seconds=1):
    ws.send_json({"type": "answer_start"})
    for _ in range(seconds):
        ws.send_bytes(SECOND)
    ws.send_json({"type": "answer_end"})
    assert ws.receive_json() == {"type": "saved"}


def until_report(ws):
    stages = []
    while (message := ws.receive_json())["type"] == "scoring":
        stages.append(message["stage"])
    assert message["type"] == "report", message
    return stages, message["report"]


def test_a_part_two_test_from_start_to_history(tmp_path):
    with page(tmp_path) as client, client.websocket_connect("ws://127.0.0.1:8750/ws/exam") as ws:
        _, cue = start(ws)
        assert (cue["kind"], cue["prep_s"], cue["max_s"], len(cue["points"])) == ("cue", 60, 120, 3)
        assert cue["audio"]
        for kind in ("follow_up", "follow_up"):
            answer(ws)
            assert ws.receive_json()["kind"] == kind
        answer(ws)
        stages, report = until_report(ws)
        assert stages[-3:] == ["grading", "correcting", "advising"]
        assert {c: v["band"] for c, v in report["criteria"].items()} == {"fluency": 6, "vocabulary": 7, "grammar": 5}
        assert report["overall"] == 6 and report["pronunciation"]["score"] == 7.4 and report["simulated"]
        assert {"fix", "good", "pause"} <= {m["kind"] for m in report["marks"]}
        assert [h["id"] for h in client.get("/api/history").json()] == [report["id"]]
        assert client.get(f"/api/reports/{report['id']}").json() == report
        assert client.delete("/api/history").status_code == 204
        assert client.get("/api/history").json() == []
        assert client.get(f"/api/reports/{report['id']}").status_code == 404


def test_a_dropped_connection_returns_to_the_same_question(tmp_path):
    engines = SimulatedEngines()
    heard = []
    transcribe = engines.transcribe
    engines.transcribe = lambda pcm: heard.append(len(pcm)) or transcribe(pcm)
    with page(tmp_path, engines) as client:
        with client.websocket_connect("ws://127.0.0.1:8750/ws/exam") as ws:
            session, _ = start(ws)
            answer(ws)
            before = ws.receive_json()
            ws.send_json({"type": "answer_start"})
            ws.send_bytes(SECOND * 9)
        with client.websocket_connect("ws://127.0.0.1:8750/ws/exam") as ws:
            ws.send_json({"type": "resume", "session": session})
            again = ws.receive_json()
            assert (again["number"], again["text"]) == (before["number"], before["text"])
            answer(ws, seconds=2)
            ws.receive_json()
            answer(ws)
            _, report = until_report(ws)
    assert len(report["answers"]) == 3
    assert heard == [len(SECOND), 2 * len(SECOND), len(SECOND)]  # the unfinished nine seconds are gone


def test_unknown_session_and_bad_messages(tmp_path):
    with page(tmp_path) as client:
        with client.websocket_connect("ws://127.0.0.1:8750/ws/exam") as ws:
            ws.send_json({"type": "resume", "session": "nope"})
            assert ws.receive_json() == {"type": "error", "code": "session_lost"}
            for text in ("not json", "[]", '{"type": "answer_end"}', '{"type": "start", "mode": "x", "variety": "uk"}'):
                ws.send_text(text)
                assert ws.receive_json() == {"type": "error", "code": "bad_message"}
            start(ws)


def test_audio_past_the_limit_is_not_even_kept(tmp_path):
    engines = SimulatedEngines()
    heard = []
    engines.transcribe = lambda pcm: heard.append(len(pcm)) or []
    with page(tmp_path, engines) as client, client.websocket_connect("ws://127.0.0.1:8750/ws/exam") as ws:
        start(ws)
        answer(ws, seconds=125)
        ws.receive_json()
        ws.send_json({"type": "finish"})
        until_report(ws)
    assert heard == [120 * len(SECOND)]


def test_silence_is_not_enough_speech_and_is_not_saved(tmp_path):
    engines = SimulatedEngines()
    engines.transcribe = lambda pcm: []
    with page(tmp_path, engines) as client, client.websocket_connect("ws://127.0.0.1:8750/ws/exam") as ws:
        start(ws)
        answer(ws)
        ws.receive_json()
        ws.send_json({"type": "finish"})
        _, report = until_report(ws)
        assert report["overall"] is None and report["pronunciation"]["score"] is None
        assert all(c == {"band": None, "reason": "not_enough_speech", "comment": None} for c in report["criteria"].values())
        assert client.get("/api/history").json() == []


def fail(*_):
    raise EngineError("engine_failed")


async def fail_async(*_):
    raise EngineError("engine_failed")


@pytest.mark.parametrize(
    "broken, overall, pronunciation",
    [("transcribe", None, None), ("score", 6, None), ("lean", None, 7.4), ("json", 6, 7.4), ("say", 6, 7.4)],
)
def test_one_failure_only_costs_its_own_part(tmp_path, broken, overall, pronunciation):
    engines = SimulatedEngines()
    setattr(engines, broken, fail_async if broken in ("json", "lean") else fail)
    with page(tmp_path, engines) as client, client.websocket_connect("ws://127.0.0.1:8750/ws/exam") as ws:
        _, step = start(ws)
        assert (step["audio"] is None) == (broken == "say")
        answer(ws)
        ws.receive_json()
        ws.send_json({"type": "finish"})
        _, report = until_report(ws)
        assert (report["overall"], report["pronunciation"]["score"]) == (overall, pronunciation)
        assert report["answers_lost"] == (1 if broken == "transcribe" else 0)
        assert len(client.get("/api/history").json()) == (0 if overall is None else 1)


def test_part_three_reacts_to_the_answer_then_goes_on(tmp_path):
    with page(tmp_path) as client, client.websocket_connect("ws://127.0.0.1:8750/ws/exam") as ws:
        start(ws, mode="part3")
        kinds = []
        for _ in range(4):
            answer(ws)
            step = ws.receive_json()
            kinds.append(step["kind"])
            if step["kind"] == "reaction":
                assert step["text"] == "Why do you think that is?"
        assert kinds == ["reaction", "question", "reaction", "question"]


def test_part_three_uses_prepared_questions_when_the_model_rambles(tmp_path):
    engines = SimulatedEngines()

    async def ramble(messages):
        return "Great answer! As an AI, I think... " * 9

    engines.text = ramble
    with page(tmp_path, engines) as client, client.websocket_connect("ws://127.0.0.1:8750/ws/exam") as ws:
        start(ws, mode="part3")
        answer(ws)
        assert ws.receive_json()["kind"] == "question"


def test_free_conversation(tmp_path):
    with page(tmp_path) as client, client.websocket_connect("ws://127.0.0.1:8750/ws/exam") as ws:
        _, step = start(ws, mode="free", scenario="restaurant")
        assert step["kind"] == "chat" and "menu" in step["text"]
        answer(ws)
        assert ws.receive_json()["text"] == "Why do you think that is?"
        ws.send_json({"type": "finish"})
        _, report = until_report(ws)
        assert report["mode"] == "free" and len(report["answers"]) == 1


def test_other_websites_are_refused(tmp_path):
    with page(tmp_path) as client:
        assert client.get("/api/history").status_code == 200
        assert client.get("/api/history", headers={"Origin": "http://127.0.0.1:8750"}).status_code == 200
        for headers in (
            {"Origin": "https://evil.example"},
            {"Origin": "null"},
            {"Origin": "http://127.0.0.1:9999"},
            {"Host": "evil.example"},
            {"Host": "evil.example:8750"},
        ):
            assert client.get("/api/history", headers=headers).status_code == 403
            assert client.delete("/api/history", headers=headers).status_code == 403
        with pytest.raises(Exception), client.websocket_connect("ws://127.0.0.1:8750/ws/exam", headers={"Origin": "https://evil.example"}) as ws:
            ws.receive_json()


def test_sample_report_is_marked_as_a_sample(tmp_path):
    with page(tmp_path) as client:
        sample = client.get("/api/sample-report").json()
        assert sample["sample"] and sample["overall"] == 6.5
        assert {"fix", "good", "pause"} == {m["kind"] for m in sample["marks"]}
        assert client.get("/api/history").json() == []


def test_setup_reports_when_done(tmp_path):
    with page(tmp_path) as client, client.websocket_connect("ws://127.0.0.1:8750/ws/setup") as ws:
        assert ws.receive_json()["type"] == "done"
        assert json.dumps(client.get("/api/status").json()["engines"])


def test_hearing_a_word(tmp_path):
    with page(tmp_path) as client:
        assert client.post("/api/say", json={"text": "vegetables", "variety": "us"}).content[:4] == b"RIFF"
        assert client.post("/api/say", json={"text": "", "variety": "us"}).status_code == 422
        assert client.post("/api/say", json={"text": "x" * 301, "variety": "us"}).status_code == 422
