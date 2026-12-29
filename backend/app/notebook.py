"""The learner's own mistakes and words, brought back at growing intervals until they stick."""

import hashlib
from datetime import date, timedelta

from .store import Store

WAIT_DAYS = (0, 1, 3, 7, 16, 35)  # after each time the learner knew it
LEARNED = 4  # known this many times in a row, over about four weeks
KINDS = ("sentence", "word", "answer")
MOST = 5000


class Notebook:
    def __init__(self, store: Store):
        self._store = store
        with store.db() as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS cards (owner TEXT, id TEXT, kind TEXT, front TEXT, back TEXT, note TEXT, source TEXT,"
                " made TEXT, due TEXT, step INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (owner, id))"
            )

    def add(self, owner: str, kind: str, front: str, back: str, today: date, note: str = "", source: str = "") -> str:
        """The same card twice stays one card."""
        front, back = " ".join(front.split())[:400], " ".join(back.split())[:400]
        card = hashlib.sha256(f"{kind}\n{front.lower()}".encode()).hexdigest()[:16]
        with self._store.db() as db:
            if db.execute("SELECT COUNT(*) FROM cards WHERE owner = ?", (owner,)).fetchone()[0] < MOST:
                row = (owner, card, kind, front, back, note[:400], source[:80], today.isoformat(), today.isoformat())
                db.execute("INSERT OR IGNORE INTO cards (owner, id, kind, front, back, note, source, made, due) VALUES (?,?,?,?,?,?,?,?,?)", row)
        return card

    def cards(self, owner: str, today: date) -> list[dict]:
        with self._store.db() as db:
            rows = db.execute(
                "SELECT id, kind, front, back, note, source, made, due, step FROM cards WHERE owner = ? ORDER BY due, made DESC", (owner,)
            ).fetchall()
        names = ("id", "kind", "front", "back", "note", "source", "made", "due", "step")
        return [dict(zip(names, r)) | {"ready": r[7] <= today.isoformat() and r[8] < len(WAIT_DAYS), "learned": r[8] >= LEARNED} for r in rows]

    def answer(self, owner: str, card: str, knew: bool, today: date) -> bool:
        """Only a card that is due moves on, so tapping through a card again changes nothing."""
        with self._store.db() as db:
            row = db.execute("SELECT step, due FROM cards WHERE owner = ? AND id = ?", (owner, card)).fetchone()
            if not row or row[1] > today.isoformat():
                return False
            step = min(row[0] + 1, len(WAIT_DAYS)) if knew else 0
            wait = WAIT_DAYS[min(step, len(WAIT_DAYS) - 1)] if knew else 1
            db.execute("UPDATE cards SET step = ?, due = ? WHERE owner = ? AND id = ?", (step, (today + timedelta(days=wait)).isoformat(), owner, card))
        return True

    def remove(self, owner: str, card: str) -> None:
        with self._store.db() as db:
            db.execute("DELETE FROM cards WHERE owner = ? AND id = ?", (owner, card))

    def learned(self, owner: str) -> int:
        with self._store.db() as db:
            return db.execute("SELECT COUNT(*) FROM cards WHERE owner = ? AND step >= ?", (owner, LEARNED)).fetchone()[0]

    def due(self, owner: str, today: date) -> int:
        return sum(c["ready"] for c in self.cards(owner, today))
