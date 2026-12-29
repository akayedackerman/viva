"""A learner's own AI service. It writes exercises, questions, explanations and advice for that learner.

Marks never come from it: bands and points would no longer mean the same for everyone."""

import asyncio
import json
import logging
import os

from .engines.base import EngineError
from .engines.remote import SERVICES, Remote, best
from .secret import hide, show
from .store import GUEST, Store

log = logging.getLogger(__name__)


class Personal:
    """The learner's service for writing, the model on this computer for marking and whenever the service fails."""

    def __init__(self, own: Remote, local, tell):
        self._own, self._local, self._tell = own, local, tell

    async def _first(self, asked, instead):
        try:
            reply = await asked()
        except EngineError as error:
            log.warning("The learner's own AI failed: %s", error.code)
            self._tell(error.code)
            return await instead()
        self._tell(None)
        return reply

    async def json(self, *args, **more) -> dict:
        return await self._first(lambda: self._own.json(*args, **more), lambda: self._local.json(*args, **more))

    async def text(self, messages: list[dict]) -> str:
        return await self._first(lambda: self._own.text(messages), lambda: self._local.text(messages))

    async def lean(self, system: str, user: str) -> float:
        return await self._local.lean(system, user)

    async def sure(self, system: str, user: str) -> float:
        return await self._local.sure(system, user)


class OwnAi:
    def __init__(self, store: Store, engines):
        self._store, self._engines = store, engines
        self._ready: dict[str, Personal] = {}
        self._open: list[Remote] = []
        self._problems: dict[str, str | None] = {}
        # Only for trying the app out with made-up engines: a stand-in instead of the real services.
        self._stand_in = os.environ.get("VIVA_AI_STAND_IN", "") if engines.simulated else ""
        with store.db() as db:
            db.execute("CREATE TABLE IF NOT EXISTS own_ai (owner TEXT PRIMARY KEY, body TEXT)")

    def _kept(self, owner: str) -> dict | None:
        with self._store.db() as db:
            row = db.execute("SELECT body FROM own_ai WHERE owner = ?", (owner,)).fetchone()
        return json.loads(row[0]) if row else None

    def _remote(self, service: str, key: str, model: str = "") -> Remote:
        return Remote(service, key, model, base=f"{self._stand_in}/{service}" if self._stand_in else "")

    def of(self, owner: str):
        """Whatever writes for this learner."""
        if owner == GUEST:
            return self._engines.llm
        if owner not in self._ready:
            kept = self._kept(owner)
            if not kept or not kept["on"]:
                return self._engines.llm
            try:
                own = self._remote(kept["service"], show(kept["key"]), kept["model"])
            except (OSError, ValueError):  # moved from another computer: the key has to be entered again
                self._problems[owner] = "own_key"
                return self._engines.llm
            self._open.append(own)
            self._ready[owner] = Personal(own, self._engines.llm, lambda code: self._problems.__setitem__(owner, code))
        return self._ready[owner]

    def setting(self, owner: str) -> dict:
        """For the page. The key itself is never sent back."""
        kept = self._kept(owner)
        now = {"service": kept["service"], "model": kept["model"], "on": kept["on"], "problem": self._problems.get(owner)} if kept else None
        return {"services": [{"id": k, "name": s.name, "site": s.site} for k, s in SERVICES.items()], "now": now}

    def _key(self, owner: str, service: str, key: str) -> str:
        """The key that was typed, or the one that is already kept for the same service."""
        if key:
            return key
        kept = self._kept(owner)
        if not kept or kept["service"] != service:
            raise EngineError("own_key")
        try:
            return show(kept["key"])
        except (OSError, ValueError) as error:
            raise EngineError("own_key") from error

    async def _with(self, owner: str, service: str, key: str, model: str, use):
        own = self._remote(service, self._key(owner, service, key), model)
        try:
            return await use(own)
        finally:
            await own.close()

    async def models(self, owner: str, service: str, key: str) -> dict:
        found = await self._with(owner, service, key, "", lambda own: own.models())
        return {"models": found, "best": best(service, found)}

    async def test(self, owner: str, service: str, key: str, model: str) -> dict:
        return await self._with(owner, service, key, model, lambda own: own.test())

    def keep(self, owner: str, service: str, key: str, model: str, on: bool) -> None:
        body = {"service": service, "model": model, "on": on, "key": hide(self._key(owner, service, key))}
        with self._store.db() as db:
            db.execute("INSERT OR REPLACE INTO own_ai (owner, body) VALUES (?, ?)", (owner, json.dumps(body)))
        self._ready.pop(owner, None)
        self._problems.pop(owner, None)

    def forget(self, owner: str) -> None:
        with self._store.db() as db:
            db.execute("DELETE FROM own_ai WHERE owner = ?", (owner,))
        self._ready.pop(owner, None)
        self._problems.pop(owner, None)

    async def close(self) -> None:
        await asyncio.gather(*(own.close() for own in self._open))
