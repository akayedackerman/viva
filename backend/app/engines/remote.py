"""AI services that a learner can use with a key of their own. Each service only ever gets its own key.

It offers the same json() and text() as the model on this computer. It has no lean() and sure(): marks are
always given by the model on this computer, the only one whose accuracy was measured."""

import json
import re
import time
from dataclasses import dataclass

import httpx

from .base import EngineError

TIMEOUT_S = 60


@dataclass(frozen=True)
class Service:
    name: str
    base: str
    site: str  # where a key is made
    # Asks for little thinking, so that a learner does not wait long. Left out if the model does not know it.
    quick: dict


SERVICES = {
    "gemini": Service("Google Gemini", "https://generativelanguage.googleapis.com/v1beta", "https://aistudio.google.com/apikey", {"thinkingConfig": {"thinkingLevel": "low"}}),
    "openai": Service("OpenAI", "https://api.openai.com/v1", "https://platform.openai.com/api-keys", {"reasoning_effort": "low"}),
    "claude": Service("Claude", "https://api.anthropic.com/v1", "https://platform.claude.com/settings/keys", {"effort": "low"}),
    "deepseek": Service("DeepSeek", "https://api.deepseek.com", "https://platform.deepseek.com/api_keys", {"reasoning_effort": "none"}),
    "qwen": Service("Qwen (阿里云百炼)", "https://dashscope.aliyuncs.com/compatible-mode/v1", "https://bailian.console.aliyun.com/", {"enable_thinking": False}),
    "openrouter": Service("OpenRouter", "https://openrouter.ai/api/v1", "https://openrouter.ai/keys", {}),
}
_OTHER = re.compile(r"audio|realtime|image|tts|transcribe|whisper|embed|moderation|search|instruct|codex|live|vision|dall|sora|veo|imagen|robotics|computer|ocr|asr|rerank|video|omni")


def fits(value: object, schema: dict) -> bool:
    """Whether a reply has the shape that was asked for."""
    kind = schema.get("type")
    if kind == "object":
        parts = schema.get("properties", {})
        return isinstance(value, dict) and all(k in value for k in schema.get("required", [])) and all(fits(value[k], s) for k, s in parts.items() if k in value)
    if kind == "array":
        return isinstance(value, list) and all(fits(v, schema.get("items", {})) for v in value)
    if "enum" in schema and value not in schema["enum"]:
        return False
    if kind in ("integer", "number"):
        return isinstance(value, int if kind == "integer" else (int, float)) and not isinstance(value, bool)
    return kind not in ("string", "boolean") or isinstance(value, str if kind == "string" else bool)


def _bare(schema: object) -> object:
    """Without the limits that Claude's structured outputs refuse. fits() and the callers check the reply."""
    if isinstance(schema, list):
        return [_bare(s) for s in schema]
    if not isinstance(schema, dict):
        return schema
    out = {k: ({n: _bare(s) for n, s in v.items()} if k == "properties" else _bare(v)) for k, v in schema.items() if k not in ("minimum", "maximum", "minItems", "maxItems", "minLength", "maxLength")}
    return out | ({"additionalProperties": False} if schema.get("type") == "object" else {})


def best(service: str, models: list[str]) -> str:
    """A good first choice: quick, and the newest of its kind. The learner can choose another one."""

    def newest(pattern: str) -> str | None:
        found = [(tuple(int(n) for n in m[1].split(".")), name) for name in models if (m := re.fullmatch(pattern, name))]
        return max(found)[1] if found else None

    def first(*parts: str) -> str | None:
        return next((m for part in parts for m in models if part in m), None)

    choice = {
        "gemini": lambda: newest(r"gemini-([\d.]+)-flash") or first("flash"),
        "openai": lambda: newest(r"gpt-([\d.]+)-mini") or newest(r"gpt-([\d.]+)"),
        "claude": lambda: first("sonnet", "haiku"),
        "deepseek": lambda: first("flash", "chat"),
        "qwen": lambda: first("qwen-plus") or newest(r"qwen([\d.]+)-plus") or "qwen-plus",
        "openrouter": lambda: first("openrouter/auto"),
    }[service]()
    return choice or (models[0] if models else "")


class Remote:
    def __init__(self, service: str, key: str, model: str = "", *, base: str = "", transport: httpx.AsyncBaseTransport | None = None):
        self.service, self.model, self._quick = service, model, dict(SERVICES[service].quick)
        head = {
            "gemini": {"x-goog-api-key": key},
            "claude": {"x-api-key": key, "anthropic-version": "2026-10-21"},
        }.get(service, {"Authorization": f"Bearer {key}"})
        # The key is only in a header, so it cannot end up in a log of addresses. The system's proxy is used: some
        # services can only be reached through one. Redirects are not followed, so the key stays with this service.
        self._http = httpx.AsyncClient(
            base_url=(base or SERVICES[service].base).rstrip("/") + "/", headers=head, transport=transport, timeout=httpx.Timeout(TIMEOUT_S, connect=10), follow_redirects=False,
            trust_env=not base,  # a stand-in is on this computer, where no proxy is needed
        )

    async def close(self) -> None:
        await self._http.aclose()

    # -- requests ------------------------------------------------------------------

    async def _ask(self, method: str, path: str, body: dict | None = None) -> dict:
        try:
            reply = await self._http.request(method, path, json=body)
        except httpx.TransportError as error:
            raise EngineError("own_offline") from error
        if reply.status_code >= 300:
            raise EngineError(self._why(reply))
        try:
            data = reply.json()
        except ValueError as error:
            raise EngineError("own_failed") from error
        if not isinstance(data, dict):
            raise EngineError("own_failed")
        return data

    @staticmethod
    def _why(reply: httpx.Response) -> str:
        """What went wrong, without repeating what the service said: that could contain part of the key."""
        said = reply.text[:4000].lower()
        if reply.status_code == 401 or "api_key_invalid" in said or "api key not valid" in said:
            return "own_key"
        if reply.status_code in (402, 429) or "insufficient" in said or "quota" in said or "credit balance" in said:
            return "own_limit"
        if reply.status_code == 403:
            return "own_refused"
        if reply.status_code == 404 or "model_not_found" in said or "model not exist" in said:
            return "own_model"
        return "own_unknown" if reply.status_code == 400 else "own_failed"

    async def _say(self, messages: list[dict], schema: dict | None) -> str:
        try:
            return await self._once(messages, schema, self._quick)
        except EngineError as error:
            if error.code != "own_unknown":
                raise
            if not self._quick:
                raise EngineError("own_failed") from error
        try:  # perhaps this model does not know the setting for quick answers
            said = await self._once(messages, schema, {})
        except EngineError as error:
            raise EngineError("own_failed" if error.code == "own_unknown" else error.code) from error
        self._quick = {}
        return said

    async def _once(self, messages: list[dict], schema: dict | None, quick: dict) -> str:
        system = "\n\n".join(m["content"] for m in messages if m["role"] == "system")
        talk = [m for m in messages if m["role"] != "system"]
        if talk[0]["role"] == "assistant" and self.service in ("gemini", "claude"):
            talk = [{"role": "user", "content": "Hello."}, *talk]  # a talk that the app began; these want the user first
        try:
            if self.service == "gemini":
                shape = {"responseMimeType": "application/json", "responseJsonSchema": schema} if schema else {}
                body = {
                    "contents": [{"role": "model" if m["role"] == "assistant" else "user", "parts": [{"text": m["content"]}]} for m in talk],
                    "generationConfig": shape | quick,
                } | ({"systemInstruction": {"parts": [{"text": system}]}} if system else {})
                found = (await self._ask("POST", f"models/{self.model}:generateContent", body))["candidates"][0]
                whole, text = found.get("finishReason") == "STOP", "".join(p.get("text", "") for p in found["content"]["parts"] if not p.get("thought"))
            elif self.service == "claude":
                settings = quick | ({"format": {"type": "json_schema", "schema": _bare(schema)}} if schema else {})
                body = {"model": self.model, "max_tokens": 12_000, "messages": talk} | ({"system": system} if system else {}) | ({"output_config": settings} if settings else {})
                found = await self._ask("POST", "messages", body)
                whole, text = found.get("stop_reason") == "end_turn", [b["text"] for b in found["content"] if b["type"] == "text"][-1]
            else:
                body = {"model": self.model, "messages": messages, "stream": False} | quick | ({"response_format": {"type": "json_object"}} if schema else {})
                found = (await self._ask("POST", "chat/completions", body))["choices"][0]
                whole, text = found.get("finish_reason") == "stop", found["message"]["content"]
        except (KeyError, IndexError, TypeError) as error:
            raise EngineError("own_failed") from error
        if not whole or not isinstance(text, str):
            raise EngineError("own_failed")  # cut off or refused
        return text

    # -- what the app asks for -----------------------------------------------------

    async def models(self) -> list[str]:
        """The models this key can use for text. Empty if the service has no list."""
        try:
            if self.service == "gemini":
                data = await self._ask("GET", "models?pageSize=1000")
                names = [m["name"].removeprefix("models/") for m in data["models"] if "generateContent" in m.get("supportedGenerationMethods", ["generateContent"])]
            else:
                data = await self._ask("GET", "models?limit=1000" if self.service == "claude" else "models")
                names = [m["id"] for m in data["data"]]
        except EngineError as error:
            if error.code in ("own_model", "own_unknown"):
                return []
            raise
        except (KeyError, TypeError) as error:
            raise EngineError("own_failed") from error
        return [n for n in names if isinstance(n, str) and not _OTHER.search(n.lower())]

    async def json(self, system: str, user: str, schema: dict, temperature: float = 0.2) -> dict:
        shape = f"{system}\n\nReply with one JSON object and nothing else. It must follow this JSON schema:\n{json.dumps(schema, ensure_ascii=False)}"
        for _ in range(2):
            text = await self._say([{"role": "system", "content": shape}, {"role": "user", "content": user}], schema)
            text = re.sub(r"^\s*```(?:json)?|```\s*$", "", text)
            try:
                value = json.loads(text)
            except ValueError:
                continue
            if fits(value, schema):
                return value
        raise EngineError("own_failed")

    async def text(self, messages: list[dict]) -> str:
        return (await self._say(messages, None)).strip()

    async def test(self) -> dict:
        """One small question in the same form as the real ones. Returns how long it took."""
        start = time.monotonic()
        text = {"type": "string"}
        schema = {"type": "object", "properties": {"meaning": text, "zh": text}, "required": ["meaning", "zh"], "additionalProperties": False}
        said = await self.json('Explain the English word in the user message to a learner. "meaning": at most 12 simple words. "zh": the Chinese translation.', "fluent", schema)
        return {"seconds": round(time.monotonic() - start, 1), "meaning": said["meaning"][:200], "zh": said["zh"][:60]}
