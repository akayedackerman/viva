"""One free minute in every test for someone without a profile.

The minute runs on this server's clock, from the moment the test is shown. Loading the page again, leaving
or opening a second window does not stop it. Nothing is marked: that always needs a profile."""

import time
from collections.abc import Callable
from datetime import date

from .store import Store

TRIAL_S = 60
GRACE_S = 10  # the last answers may still be on their way when the minute ends


class NotFree(Exception):
    """code: trial_over or profile_needed"""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


class Trials:
    def __init__(self, store: Store, clock: Callable[[], float] = time.time):
        self._store, self.clock, self.seconds = store, clock, TRIAL_S
        with store.db() as db:
            db.execute("CREATE TABLE IF NOT EXISTS trials (test TEXT PRIMARY KEY, started REAL NOT NULL)")

    def _gone(self, test: str) -> float | None:
        """Seconds since this test's minute began, or None if it can still begin today. A computer may have
        many visitors, so the minute comes back the next day. Turning the clock back does not bring it back."""
        with self._store.db() as db:
            row = db.execute("SELECT started FROM trials WHERE test = ?", (test,)).fetchone()
        if not row:
            return None
        gone = self.clock() - row[0]
        if gone < 0:
            return float("inf")
        if gone > self.seconds + GRACE_S and date.fromtimestamp(row[0]) != date.fromtimestamp(self.clock()):
            return None
        return gone

    def left(self, test: str) -> float:
        """The whole minute if it has not begun, 0 if it is over."""
        gone = self._gone(test)
        return self.seconds if gone is None else max(0.0, self.seconds - gone)

    def running(self, test: str, grace: float = 0) -> bool:
        gone = self._gone(test)
        return gone is not None and gone < self.seconds + grace

    def check(self, test: str) -> None:
        if not self.left(test):
            raise NotFree("trial_over")

    def begin(self, test: str) -> float:
        """Seconds left. A minute that is running already goes on."""
        self.check(test)
        if self._gone(test) is None:
            with self._store.db() as db:
                db.execute("INSERT OR REPLACE INTO trials VALUES (?, ?)", (test, self.clock()))
        return self.left(test)

    def all(self) -> dict[str, int]:
        """Whole seconds left in every test that was tried today."""
        with self._store.db() as db:
            tests = [test for (test,) in db.execute("SELECT test FROM trials").fetchall()]
        return {test: int(self.left(test)) for test in tests if self._gone(test) is not None}


def talk_name(mode: str, about: str, extra: dict) -> str:
    """The name of a spoken test. The page makes the same names, in lib/trial.ts."""
    if "book" in extra:
        return f"mock-{extra['book']}-{extra['test']}-speaking"
    return f"{mode}-{about}" if about else f"speaking-{mode}"
