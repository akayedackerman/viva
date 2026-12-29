"""Work that takes longer than a page should wait for. The page asks how far it is."""

import asyncio
import logging
import secrets
import time
from collections.abc import Awaitable, Callable

from .engines.base import EngineError

log = logging.getLogger(__name__)
KEEP_S = 600


class Jobs:
    def __init__(self):
        self._jobs: dict[str, dict] = {}

    def start(self, owner: str, work: Callable[..., Awaitable[dict]]) -> str:
        """work(on_stage) returns the result."""
        for key, old in list(self._jobs.items()):
            if old["done"] and time.monotonic() - old["at"] > KEEP_S:
                del self._jobs[key]
        key = secrets.token_urlsafe(12)
        job = {"owner": owner, "stage": {"stage": "starting"}, "done": False, "result": None, "error": None, "at": time.monotonic()}
        self._jobs[key] = job

        async def on_stage(stage: str, **detail) -> None:
            kept = {k: v for k, v in job["stage"].items() if k in ("title", "paras")}
            job["stage"] = kept | {"stage": stage, **detail}

        async def run() -> None:
            try:
                job["result"] = await work(on_stage)
            except EngineError as error:
                job["error"] = error.code
            except Exception:
                log.exception("A job failed")
                job["error"] = "engine_failed"
            finally:
                job["done"], job["at"] = True, time.monotonic()

        job["task"] = asyncio.create_task(run())
        return key

    def look(self, owner: str, key: str) -> dict | None:
        job = self._jobs.get(key)
        return {k: job[k] for k in ("stage", "done", "result", "error")} if job and job["owner"] == owner else None

    def cancel(self, owner: str, key: str) -> None:
        job = self._jobs.get(key)
        if job and job["owner"] == owner:
            job["task"].cancel()
            del self._jobs[key]

    def close(self) -> None:
        for job in self._jobs.values():
            job["task"].cancel()
