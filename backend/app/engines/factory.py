"""Loads the engines. Each one can be missing or fail without stopping the others."""

import asyncio
import logging
import os
from collections.abc import Callable
from pathlib import Path

from .base import EngineError
from .llm import Llm
from .ollama_process import OllamaProcess, find_ollama

log = logging.getLogger(__name__)
MODEL = "qwen3.5:4b"


def models_folder() -> Path:
    default = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "Viva/models"
    return Path(os.environ.get("VIVA_MODELS", default))


class Engines:
    simulated = False

    def __init__(self, models: Path):
        self.models = models
        exe = find_ollama(models)
        self.ollama = OllamaProcess(exe, models) if exe else None
        self.llm = Llm(MODEL, self.ollama.url if self.ollama else "http://127.0.0.1:11434")
        self._loaded: dict[str, object] = {}
        self._lock = asyncio.Lock()
        self.state = dict.fromkeys(("speaker", "recogniser", "pronouncer", "llm"), "loading")

    async def _get(self, name: str, needs: list[str], load: Callable[[], object]):
        async with self._lock:
            if name not in self._loaded:
                if not all((self.models / f).is_file() for f in needs):
                    raise EngineError("model_missing")
                try:
                    self._loaded[name] = await asyncio.to_thread(load)
                except Exception as error:
                    log.exception("Could not load %s", name)
                    raise EngineError("engine_failed") from error
            return self._loaded[name]

    # Imported on use: these libraries take seconds to load.
    async def recogniser(self):
        def load():
            from .recogniser import Recogniser

            return Recogniser(self.models / "whisper-small.en")

        return await self._get("recogniser", ["whisper-small.en/model.bin"], load)

    async def pronouncer(self):
        def load():
            from .pronunciation import Pronouncer

            return Pronouncer(self.models / "phonemes")

        return await self._get("pronouncer", ["phonemes/model.onnx", "phonemes/vocab.json"], load)

    async def speaker(self):
        def load():
            from .speaker import Speaker

            return Speaker(self.models / "kokoro")

        return await self._get("speaker", ["kokoro/kokoro.onnx", "kokoro/voices-v1.0.bin"], load)

    async def start_llm(self) -> str:
        """ready, llm_missing, llm_not_running or model_missing."""

        async def answers() -> bool:
            return await self.llm.status() != "llm_not_running"

        if not await answers():
            if self.ollama is None:
                return "llm_missing"
            if not await self.ollama.start(answers):
                return "llm_not_running"
        return await self.llm.status()

    async def warm_up(self) -> None:
        """Load everything before it is needed, and record what works."""

        async def one(name: str) -> None:
            try:
                await getattr(self, name)()
                self.state[name] = "ready"
            except EngineError as error:
                self.state[name] = error.code

        async def language_model() -> None:
            self.state["llm"] = "loading"
            state = await self.start_llm()
            if state == "ready":
                try:  # the first call loads the model, which takes seconds
                    await self.llm.text([{"role": "user", "content": "Say ready."}])
                except EngineError as error:
                    state = error.code
            self.state["llm"] = state

        await asyncio.gather(*(one(n) for n in ("speaker", "recogniser", "pronouncer")), language_model())

    async def close(self) -> None:
        await self.llm.close()
        if self.ollama:
            await asyncio.to_thread(self.ollama.stop)
