"""The local language model, through Ollama. Nothing else in the app knows about Ollama."""

import json
import math
from collections.abc import AsyncIterator

import httpx

from .base import EngineError

CONTEXT = 8192


class Llm:
    def __init__(self, model: str, base_url: str = "http://127.0.0.1:11434", timeout_s: float = 240):
        self.model = model
        # trust_env=False: a system proxy must not carry local traffic.
        self._http = httpx.AsyncClient(base_url=base_url, trust_env=False, timeout=httpx.Timeout(timeout_s, connect=3))

    async def close(self) -> None:
        await self._http.aclose()

    async def status(self) -> str:
        """ready, llm_not_running or model_missing."""
        try:
            reply = await self._http.get("/api/tags", timeout=5)
            names = {m["name"] for m in reply.raise_for_status().json()["models"]}
        except (httpx.HTTPError, ValueError, KeyError):
            return "llm_not_running"
        return "ready" if self.model in names else "model_missing"

    async def _send(self, messages: list[dict], **extra) -> dict:
        body = {
            "model": self.model,
            "messages": messages,
            "stream": False,
            "think": False,
            "keep_alive": "10m",
            **extra,
        }
        try:
            reply = await self._http.post("/api/chat", json=body)
        except httpx.ConnectError as error:
            raise EngineError("llm_not_running") from error
        except httpx.HTTPError as error:
            raise EngineError("engine_failed") from error
        if reply.status_code == 404:
            raise EngineError("model_missing")
        try:
            data = reply.raise_for_status().json()
            data["message"]["content"]
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as error:
            raise EngineError("engine_failed") from error
        return data

    async def _chat(self, messages: list[dict], **extra) -> str:
        data = await self._send(messages, **extra)
        if data.get("done_reason") == "length":
            raise EngineError("engine_failed")  # cut off, so not trustworthy
        return data["message"]["content"]

    async def json(self, system: str, user: str, schema: dict, temperature: float = 0.2) -> dict:
        messages = [{"role": "system", "content": system}, {"role": "user", "content": user}]
        options = {"temperature": temperature, "num_ctx": CONTEXT, "num_predict": 2000}
        text = await self._chat(messages, format=schema, options=options)
        try:
            value = json.loads(text)
        except ValueError as error:
            raise EngineError("engine_failed") from error
        if not isinstance(value, dict):
            raise EngineError("engine_failed")
        return value

    async def _first_word(self, system: str, user: str, allowed: list[str]) -> dict[str, float]:
        """How likely the model found each allowed word as its answer. They add up to 1."""
        messages = [{"role": "system", "content": system}, {"role": "user", "content": user}]
        options = {"temperature": 0, "num_ctx": CONTEXT, "num_predict": 1}
        data = await self._send(messages, options=options, logprobs=True, top_logprobs=20)
        try:
            seen = [(t["token"].strip().lower(), math.exp(t["logprob"])) for t in data["logprobs"][0]["top_logprobs"]]
        except (KeyError, IndexError, TypeError) as error:
            raise EngineError("engine_failed") from error
        found = {w: sum(p for t, p in seen if t == w) for w in allowed}
        whole = sum(found.values())
        if whole < 0.2:  # it wanted to say something else
            raise EngineError("engine_failed")
        return {w: p / whole for w, p in found.items()}

    async def lean(self, system: str, user: str) -> float:
        """Asks for one digit and returns the average of 1 to 9, weighted by how likely the model found each.

        Finer and steadier than the digit itself, and it needs one word of output."""
        found = await self._first_word(system, user, list("123456789"))
        return sum(int(digit) * p for digit, p in found.items())

    async def sure(self, system: str, user: str) -> float:
        """Asks a yes or no question and returns how likely the model found "yes"."""
        return (await self._first_word(system, user, ["yes", "no"]))["yes"]

    async def text(self, messages: list[dict]) -> str:
        options = {"temperature": 0.7, "num_ctx": CONTEXT, "num_predict": 200}
        return (await self._chat(messages, options=options)).strip()

    async def pull(self) -> AsyncIterator[float]:
        """Download the model, yielding progress from 0 to 1."""
        try:
            async with self._http.stream("POST", "/api/pull", json={"model": self.model}, timeout=None) as reply:
                reply.raise_for_status()
                async for line in reply.aiter_lines():
                    event = json.loads(line)
                    if "error" in event:
                        raise EngineError("engine_failed")
                    if event.get("total"):
                        yield event.get("completed", 0) / event["total"]
        except httpx.ConnectError as error:
            raise EngineError("llm_not_running") from error
        except (httpx.HTTPError, ValueError) as error:
            raise EngineError("engine_failed") from error
