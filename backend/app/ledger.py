"""The record of earned points. Each entry is sealed to the one before it.

Someone who edits the database file by hand breaks the seal, and nothing from that entry on counts.
The sealing key is protected by the learner's Windows account. This makes cheating hard and visible.
It cannot make it impossible: the program and its data are on the learner's own computer."""

import hashlib
import hmac
import json
import secrets
import sys
import time
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from pathlib import Path

from .store import Store


@dataclass(frozen=True)
class Entry:
    day: str
    kind: str  # work, achievement, goal, streak
    ref: str
    xp: int
    detail: dict


class Clock:
    """Reads the computer's clock once and then counts, so changing the clock while Viva runs does nothing."""

    def __init__(self):
        self._start, self._ticks = datetime.now().astimezone(), time.monotonic()

    def now(self) -> datetime:
        return self._start + timedelta(seconds=time.monotonic() - self._ticks)


def _protect(data: bytes, undo: bool = False) -> bytes:
    """Windows data protection for the signed-in Windows account. Elsewhere the bytes stay as they are."""
    if sys.platform != "win32":
        return data
    import ctypes
    from ctypes import wintypes

    class Blob(ctypes.Structure):
        _fields_ = [("size", wintypes.DWORD), ("data", ctypes.POINTER(ctypes.c_char))]

    given, out = Blob(len(data), ctypes.create_string_buffer(data, len(data))), Blob()
    call = ctypes.windll.crypt32.CryptUnprotectData if undo else ctypes.windll.crypt32.CryptProtectData
    if not call(ctypes.byref(given), None, None, None, None, 0, ctypes.byref(out)):
        raise OSError("Windows could not open the key")
    try:
        return ctypes.string_at(out.data, out.size)
    finally:
        ctypes.windll.kernel32.LocalFree(out.data)


def load_key(folder: Path) -> bytes:
    file = folder / "seal.key"
    if file.exists():
        try:
            return _protect(file.read_bytes(), undo=True)
        except OSError:  # copied from another computer or account
            pass
    key = secrets.token_bytes(32)
    file.write_bytes(_protect(key))
    return key


class Ledger:
    def __init__(self, store: Store, key: bytes, clock: Clock | None = None):
        self._store, self._key, self.clock = store, key, clock or Clock()
        with store.db() as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS ledger (owner TEXT, n INTEGER, day TEXT, kind TEXT, ref TEXT, xp INTEGER, detail TEXT,"
                " seal TEXT, PRIMARY KEY (owner, n))"
            )
            db.execute("CREATE UNIQUE INDEX IF NOT EXISTS once ON ledger (owner, kind, ref)")

    def _seal(self, before: str, row: tuple) -> str:
        return hmac.new(self._key, json.dumps([before, *row], ensure_ascii=False).encode(), hashlib.sha256).hexdigest()

    def _rows(self, db, owner: str) -> tuple[list[tuple], bool]:
        good, before = [], ""
        rows = db.execute("SELECT owner, n, day, kind, ref, xp, detail, seal FROM ledger WHERE owner = ? ORDER BY n", (owner,)).fetchall()
        for i, (*row, seal) in enumerate(rows):
            if row[1] != i or not hmac.compare_digest(seal, self._seal(before, tuple(row))):
                return good, False
            good.append((*row, seal))
            before = seal
        return good, True

    def read(self, owner: str) -> tuple[list[Entry], bool]:
        """The entries that hold, and whether all of them do."""
        with self._store.db() as db:
            rows, whole = self._rows(db, owner)
        return [Entry(day, kind, ref, xp, json.loads(detail)) for _, _, day, kind, ref, xp, detail, _ in rows], whole

    def today(self, entries: list[Entry]) -> date:
        """Never earlier than the last entry, so turning the clock back opens no second day."""
        today = self.clock.now().date()
        return max(today, date.fromisoformat(entries[-1].day)) if entries else today

    def add(self, owner: str, new: list[Entry]) -> None:
        """A kind and ref pair can be entered once. A second one is dropped."""
        with self._store.db() as db:
            db.execute("BEGIN IMMEDIATE")
            rows, whole = self._rows(db, owner)
            if not whole:
                db.execute("DELETE FROM ledger WHERE owner = ? AND n >= ?", (owner, len(rows)))
            known = {(r[3], r[4]) for r in rows}
            before, n = rows[-1][-1] if rows else "", len(rows)
            for e in new:
                if (e.kind, e.ref) in known:
                    continue
                known.add((e.kind, e.ref))
                row = (owner, n, e.day, e.kind, e.ref, e.xp, json.dumps(e.detail, ensure_ascii=False))
                before = self._seal(before, row)
                db.execute("INSERT INTO ledger VALUES (?, ?, ?, ?, ?, ?, ?, ?)", (*row, before))
                n += 1
