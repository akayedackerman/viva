import asyncio
import json
import math

import httpx
import pytest

from app.engines.base import EngineError
from app.engines.llm import Llm


def llm(handler):
    client = Llm("model:4b")
    client._http = httpx.AsyncClient(base_url="http://test", transport=httpx.MockTransport(handler))
    return client


def chat(content, **extra):
    return lambda request: httpx.Response(200, json={"message": {"content": content}, "done_reason": "stop", **extra})


def refuse(request):
    raise httpx.ConnectError("refused")


def code_of(call):
    with pytest.raises(EngineError) as error:
        asyncio.run(call)
    return error.value.code


def test_status():
    assert asyncio.run(llm(refuse).status()) == "llm_not_running"
    tags = lambda name: lambda r: httpx.Response(200, json={"models": [{"name": name}]})
    assert asyncio.run(llm(tags("model:4b")).status()) == "ready"
    assert asyncio.run(llm(tags("other:1b")).status()) == "model_missing"


def test_schema_is_enforced_by_the_engine():
    seen = {}

    def handler(request):
        seen.update(json.loads(request.content))
        return chat('{"a": 1}')(request)

    schema = {"type": "object"}
    assert asyncio.run(llm(handler).json("s", "u", schema)) == {"a": 1}
    assert seen["format"] == schema and seen["think"] is False


def test_failures_have_clear_codes():
    assert code_of(llm(refuse).json("s", "u", {})) == "llm_not_running"
    assert code_of(llm(lambda r: httpx.Response(404, json={})).json("s", "u", {})) == "model_missing"
    assert code_of(llm(lambda r: httpx.Response(500)).json("s", "u", {})) == "engine_failed"
    assert code_of(llm(chat("not json")).json("s", "u", {})) == "engine_failed"
    assert code_of(llm(chat("[1]")).json("s", "u", {})) == "engine_failed"


def test_cut_off_reply_is_not_trusted():
    assert code_of(llm(chat('{"a": 1}', done_reason="length")).json("s", "u", {})) == "engine_failed"


def test_pull_progress():
    lines = [{"status": "pulling", "total": 100, "completed": 50}, {"status": "x", "total": 100, "completed": 100}]
    body = "\n".join(json.dumps(line) for line in lines)

    async def run():
        return [p async for p in llm(lambda r: httpx.Response(200, text=body)).pull()]

    assert asyncio.run(run()) == [0.5, 1.0]


def test_a_leaning_is_the_likely_digits_weighed_together():
    def tops(*pairs):
        return [{"token": pairs[0][0], "top_logprobs": [{"token": t, "logprob": math.log(p)} for t, p in pairs]}]

    seen = {}

    def reply(request):
        seen.update(json.loads(request.content))
        return chat("6", logprobs=tops(("6", 0.6), (" 7", 0.2), ("The", 0.2)))(request)

    assert asyncio.run(llm(reply).lean("s", "u")) == pytest.approx(6.25)
    assert seen["options"]["num_predict"] == 1
    assert code_of(llm(chat("The", logprobs=tops(("The", 0.95), ("6", 0.05)))).lean("s", "u")) == "engine_failed"
    assert code_of(llm(chat("6")).lean("s", "u")) == "engine_failed"
