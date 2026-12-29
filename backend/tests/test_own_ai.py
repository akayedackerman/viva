"""The learner's own AI service. No test talks to a real service or uses a real key."""

import asyncio
import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.engines.base import EngineError
from app.engines.remote import SERVICES, Remote, best, fits
from app.engines.simulated import SimulatedEngines
from app.main import create_app
from app.own_ai import OwnAi
from app.secret import hide, show
from app.store import Store

KEY = "AQ.made-up_key-for-tests"
ME = {"username": "lin_yu", "password": "a long password", "email": "lin@example.com"}
SCHEMA = {"type": "object", "properties": {"n": {"type": "integer", "minimum": 1}, "all": {"type": "array", "items": {"type": "string"}, "minItems": 4}}, "required": ["n", "all"], "additionalProperties": False}
GOOD = {"n": 3, "all": ["a"]}


def wrapped(service: str, text: str, whole: bool = True) -> dict:
    if service == "gemini":
        return {"candidates": [{"finishReason": "STOP" if whole else "MAX_TOKENS", "content": {"parts": [{"text": "hm", "thought": True}, {"text": text}]}}]}
    if service == "claude":
        return {"stop_reason": "end_turn" if whole else "max_tokens", "content": [{"type": "thinking", "thinking": ""}, {"type": "text", "text": text}]}
    return {"choices": [{"finish_reason": "stop" if whole else "length", "message": {"role": "assistant", "content": text}}]}


def remote(service: str, answer, model="some-model") -> tuple[Remote, list[httpx.Request]]:
    seen: list[httpx.Request] = []

    def reply(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return answer(request, len(seen))

    return Remote(service, KEY, model, transport=httpx.MockTransport(reply)), seen


@pytest.mark.parametrize("service", SERVICES)
def test_every_service_gets_its_request_and_the_key_only_in_a_header(service):
    own, seen = remote(service, lambda r, n: httpx.Response(200, json=wrapped(service, "```json\n" + json.dumps(GOOD) + "\n```")))
    assert asyncio.run(own.json("Be kind.", "words", SCHEMA)) == GOOD
    [request] = seen
    assert request.url.host == httpx.URL(SERVICES[service].base).host and request.url.scheme == "https"
    assert KEY not in str(request.url) and KEY not in request.content.decode()
    assert any(KEY in v for v in request.headers.values())
    body = request.content.decode()
    assert "Be kind." in body and "words" in body
    if service == "claude":  # it refuses these limits
        sent = json.loads(body)["output_config"]["format"]["schema"]
        assert "minimum" not in json.dumps(sent) and "minItems" not in json.dumps(sent)


@pytest.mark.parametrize("service", ["gemini", "claude"])
def test_a_talk_that_the_app_began_starts_with_the_learner(service):
    own, seen = remote(service, lambda r, n: httpx.Response(200, json=wrapped(service, " Hi! ")))
    talk = [{"role": "system", "content": "You are a waiter."}, {"role": "assistant", "content": "What would you like?"}, {"role": "user", "content": "Tea."}]
    assert asyncio.run(own.text(talk)) == "Hi!"
    body = json.loads(seen[0].content)
    said = body["contents"] if service == "gemini" else body["messages"]
    assert [m["role"] for m in said][0] == "user" and len(said) == 3


@pytest.mark.parametrize("service", SERVICES)
def test_a_reply_that_was_cut_off_or_has_the_wrong_shape_is_not_used(service):
    own, seen = remote(service, lambda r, n: httpx.Response(200, json=wrapped(service, json.dumps(GOOD), whole=False)))
    with pytest.raises(EngineError):
        asyncio.run(own.json("s", "u", SCHEMA))
    own, seen = remote(service, lambda r, n: httpx.Response(200, json=wrapped(service, json.dumps({"n": "3"} if n == 1 else GOOD))))
    assert asyncio.run(own.json("s", "u", SCHEMA)) == GOOD and len(seen) == 2


@pytest.mark.parametrize(
    "status, body, code",
    [(401, "", "own_key"), (400, '{"details":[{"reason":"API_KEY_INVALID"}]}', "own_key"), (429, "", "own_limit"), (402, "", "own_limit"), (404, "", "own_model"), (403, "", "own_refused"), (500, "", "own_failed"), (302, "", "own_failed")],
)
def test_the_learner_hears_what_went_wrong(status, body, code):
    own, _ = remote("gemini", lambda r, n: httpx.Response(status, text=body, headers={"location": "https://elsewhere.example"}))
    with pytest.raises(EngineError) as error:
        asyncio.run(own.text([{"role": "user", "content": "x"}]))
    assert error.value.code == code


def test_no_connection():
    def broken(request, n):
        raise httpx.ConnectError("no")

    own, _ = remote("openai", broken)
    with pytest.raises(EngineError) as error:
        asyncio.run(own.models())
    assert error.value.code == "own_offline"


def test_a_model_without_the_quick_setting_is_asked_again_without_it():
    own, seen = remote("deepseek", lambda r, n: httpx.Response(400) if b"reasoning_effort" in r.content else httpx.Response(200, json=wrapped("deepseek", "Hi")))
    assert asyncio.run(own.text([{"role": "user", "content": "x"}])) == "Hi"
    asyncio.run(own.text([{"role": "user", "content": "x"}]))
    assert len(seen) == 3  # it remembers


def test_the_newest_quick_model_is_suggested():
    assert best("gemini", ["gemini-3.8-flash", "gemini-3.10-flash", "gemini-3.5-flash-lite", "gemini-2.5-pro"]) == "gemini-3.10-flash"
    assert best("claude", ["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"]) == "claude-sonnet-5-6"
    assert best("qwen", []) == "qwen-plus" and best("openai", []) == ""


def test_models_that_cannot_write_text_are_left_out():
    data = {"models": [{"name": "models/gemini-3.8-flash", "supportedGenerationMethods": ["generateContent"]}, {"name": "models/gemini-embedding-1", "supportedGenerationMethods": ["embedContent"]}, {"name": "models/gemini-3-flash-image", "supportedGenerationMethods": ["generateContent"]}]}
    own, _ = remote("gemini", lambda r, n: httpx.Response(200, json=data))
    assert asyncio.run(own.models()) == ["gemini-3.8-flash"]
    own, _ = remote("qwen", lambda r, n: httpx.Response(404))
    assert asyncio.run(own.models()) == []


def test_shapes():
    assert fits(GOOD, SCHEMA) and not fits({"n": True, "all": []}, SCHEMA) and not fits({"n": 1}, SCHEMA) and not fits([], SCHEMA)
    assert not fits("maybe", {"type": "string", "enum": ["yes", "no"]})


def test_the_key_is_kept_unreadable():
    kept = hide(KEY)
    assert KEY not in kept and show(kept) == KEY


# -- in the app


@pytest.fixture
def app(tmp_path, monkeypatch):
    app = create_app(SimulatedEngines(), Store(tmp_path / "data"))
    app.state.answer = lambda r, n: httpx.Response(200, json=wrapped("gemini", json.dumps({"meaning": "from my own AI", "zh": "自己的", "example": "Mine."})))
    seen = app.state.seen = []

    def stand_in(self, service, key, model=""):
        def reply(request):
            seen.append(request)
            return app.state.answer(request, len(seen))

        return Remote(service, key, model, transport=httpx.MockTransport(reply))

    monkeypatch.setattr(OwnAi, "_remote", stand_in)
    return app


@pytest.fixture
def page(app):
    with TestClient(app, base_url="http://127.0.0.1:8750") as client:
        client.post("/api/auth/sign-up", json=ME)
        yield client


MINE = {"service": "gemini", "key": KEY, "model": "gemini-3.8-flash"}
WORD = {"word": "apt", "sentence": "An apt word."}


def test_only_members_can_set_it(app):
    with TestClient(app, base_url="http://127.0.0.1:8750") as visitor:
        assert visitor.get("/api/own-ai").status_code == 401 and visitor.put("/api/own-ai", json=MINE).status_code == 401
        assert visitor.post("/api/own-ai/test", json=MINE).status_code == 401 and not app.state.seen


def test_it_answers_once_it_is_on_and_the_key_never_comes_back(app, page, tmp_path):
    assert page.get("/api/own-ai").json()["now"] is None
    assert page.post("/api/word", json=WORD).json()["meaning"] == "a simulated meaning"
    assert page.post("/api/own-ai/test", json=MINE).json()["zh"] == "自己的"
    assert page.put("/api/own-ai", json=MINE).status_code == 204
    assert page.post("/api/word", json=WORD).json()["meaning"] == "from my own AI"
    everything = page.get("/api/own-ai").text + page.get("/api/me/data").text
    assert KEY not in everything and page.get("/api/own-ai").json()["now"] == {"service": "gemini", "model": "gemini-3.8-flash", "on": True, "problem": None}
    assert not any(KEY.encode() in f.read_bytes() for f in tmp_path.rglob("*") if f.is_file())
    # another model with the same key; another service needs its own
    assert page.put("/api/own-ai", json=MINE | {"key": "", "model": "other"}).status_code == 204
    assert page.put("/api/own-ai", json=MINE | {"key": "", "service": "openai"}).status_code == 422
    assert page.put("/api/own-ai", json=MINE | {"key": "", "on": False}).status_code == 204
    assert page.post("/api/word", json=WORD).json()["meaning"] == "a simulated meaning"
    assert page.delete("/api/own-ai").status_code == 204 and page.get("/api/own-ai").json()["now"] is None


def test_when_it_fails_the_built_in_one_answers_and_the_learner_is_told(app, page):
    page.put("/api/own-ai", json=MINE)
    app.state.answer = lambda r, n: httpx.Response(429)
    assert page.post("/api/word", json=WORD).json()["meaning"] == "a simulated meaning"
    assert page.get("/api/own-ai").json()["now"]["problem"] == "own_limit"


def test_marks_never_come_from_it(app, page):
    page.put("/api/own-ai", json=MINE)
    owner = app.state.context.profiles.recognise(page.cookies["viva"]).id
    llm = app.state.context.ai.of(owner)
    asyncio.run(llm.lean("Give a band.", "essay")), asyncio.run(llm.sure("Is it right?", "x"))
    assert not app.state.seen


def test_it_is_one_learners_own_and_goes_with_the_profile(app, page):
    page.put("/api/own-ai", json=MINE)
    page.post("/api/auth/sign-out")
    page.post("/api/auth/sign-up", json=ME | {"username": "wang_er", "email": "w@example.com"})
    assert page.get("/api/own-ai").json()["now"] is None
    assert page.post("/api/word", json=WORD).json()["meaning"] == "a simulated meaning"
    page.post("/api/auth/sign-out")
    page.post("/api/auth/sign-in", json={"who": "lin_yu", "password": ME["password"]})
    assert page.post("/api/me/delete", json={"password": ME["password"]}).status_code == 204
    with app.state.context.store.db() as db:
        assert db.execute("SELECT count(*) FROM own_ai").fetchone() == (0,)


@pytest.mark.parametrize("bad", [{"key": "with space"}, {"key": "line\nbreak"}, {"model": "../../x"}, {"model": "a/../b"}, {"service": "http://evil"}])
def test_odd_settings_are_refused(page, bad):
    assert page.put("/api/own-ai", json=MINE | bad).status_code == 422
