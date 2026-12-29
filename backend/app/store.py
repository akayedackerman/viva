"""Results and unfinished tests, in one file on the learner's computer.

Every row belongs to a profile. GUEST is anyone who has not signed in."""

import json
import os
import sqlite3
from collections.abc import Iterator
from contextlib import closing, contextmanager
from datetime import UTC, datetime
from pathlib import Path


def data_folder() -> Path:
    default = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "Viva"
    return Path(os.environ.get("VIVA_DATA", default))


GUEST = ""


class Store:
    def __init__(self, folder: Path):
        folder.mkdir(parents=True, exist_ok=True)
        self.folder, self._file = folder, folder / "history.db"
        with self.db() as db:
            db.execute("CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, created TEXT, body TEXT)")
            if "owner" not in [row[1] for row in db.execute("PRAGMA table_info(reports)")]:
                db.execute("ALTER TABLE reports ADD COLUMN owner TEXT NOT NULL DEFAULT ''")
            db.execute("CREATE TABLE IF NOT EXISTS papers (owner TEXT, id TEXT, created TEXT, body TEXT, PRIMARY KEY (owner, id))")
            db.execute("CREATE TABLE IF NOT EXISTS unfinished (owner TEXT, test TEXT, saved TEXT, body TEXT, PRIMARY KEY (owner, test))")
            db.execute(
                "CREATE TABLE IF NOT EXISTS exercises (id TEXT PRIMARY KEY, owner TEXT, skill TEXT, setting TEXT, body TEXT, made TEXT, used TEXT)"
            )

    @contextmanager
    def db(self) -> Iterator[sqlite3.Connection]:
        with closing(sqlite3.connect(self._file)) as db, db:
            db.execute("PRAGMA secure_delete = ON")  # deleted text is overwritten, not just unlinked
            yield db

    # Speaking reports

    def save(self, report: dict, owner: str = GUEST) -> bool:
        """Keeps finished results only. A report without an overall band is not a result."""
        if report["overall"] is None:
            return False
        with self.db() as db:
            row = (report["id"], report["created"], _dump(report), owner)
            db.execute("INSERT OR REPLACE INTO reports (id, created, body, owner) VALUES (?, ?, ?, ?)", row)
        return True

    def results(self, owner: str = GUEST) -> list[dict]:
        with self.db() as db:
            rows = db.execute("SELECT body FROM reports WHERE owner = ? ORDER BY created DESC", (owner,)).fetchall()
        reports = [json.loads(body) for (body,) in rows]
        return [
            {
                **{k: r[k] for k in ("id", "created", "mode", "overall")},
                **{k: r.get(k, "") for k in ("kind", "title", "about")},
                "bands": {c: v["band"] for c, v in r["criteria"].items()},
                "pronunciation": r["pronunciation"]["score"],
            }
            for r in reports
        ]

    def get(self, report_id: str, owner: str = GUEST) -> dict | None:
        with self.db() as db:
            row = db.execute("SELECT body FROM reports WHERE id = ? AND owner = ?", (report_id, owner)).fetchone()
        return json.loads(row[0]) if row else None

    # Mock test papers

    def save_paper(self, paper: dict, owner: str = GUEST) -> None:
        """A marked paper. It replaces the unfinished one."""
        with self.db() as db:
            db.execute("INSERT OR REPLACE INTO papers VALUES (?, ?, ?, ?)", (owner, paper["id"], paper["created"], _dump(paper)))
            db.execute("DELETE FROM unfinished WHERE owner = ? AND test = ?", (owner, paper["attempt"]))

    def papers(self, owner: str = GUEST) -> list[dict]:
        with self.db() as db:
            rows = db.execute("SELECT body FROM papers WHERE owner = ? ORDER BY created DESC", (owner,)).fetchall()
        return [json.loads(body) for (body,) in rows]

    def keep(self, test: str, work: dict, owner: str = GUEST, new: bool = True) -> None:
        """Work on a test that is not finished yet, so that it can be continued later.
        new=False only updates it: a late save must not reopen a paper that has just been marked."""
        with self.db() as db:
            if not new:
                db.execute("UPDATE unfinished SET saved = ?, body = ? WHERE owner = ? AND test = ?", (now(), _dump(work), owner, test))
                return
            db.execute("INSERT OR REPLACE INTO unfinished VALUES (?, ?, ?, ?)", (owner, test, now(), _dump(work)))

    def unfinished(self, owner: str = GUEST) -> dict[str, dict]:
        with self.db() as db:
            rows = db.execute("SELECT test, saved, body FROM unfinished WHERE owner = ? ORDER BY saved DESC", (owner,)).fetchall()
        return {test: json.loads(body) | {"saved": saved} for test, saved, body in rows}

    def drop(self, test: str, owner: str = GUEST) -> None:
        with self.db() as db:
            db.execute("DELETE FROM unfinished WHERE owner = ? AND test = ?", (owner, test))

    def clear(self, owner: str = GUEST) -> None:
        with self.db() as db:
            for table in ("reports", "papers", "unfinished"):
                db.execute(f"DELETE FROM {table} WHERE owner = ?", (owner,))


def now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _dump(value: dict) -> str:
    return json.dumps(value, ensure_ascii=False)
