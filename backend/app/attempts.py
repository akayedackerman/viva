"""Papers being worked on, from any section: started, kept, handed in and marked."""

import json
import random
import uuid

from . import mock, practice, writing
from .levels import DIFFICULTIES, band_quality
from .notebook import Notebook
from .own_ai import OwnAi
from .progress import Progress
from .store import Store, now

SPARE = 1  # exercises made ahead for each setting, so the next one starts at once


class Attempts:
    def __init__(self, store: Store, progress: Progress, notebook: Notebook, library: mock.Library, engines, ai: OwnAi):
        self._store, self._progress, self._notebook, self.library, self._engines, self._ai = store, progress, notebook, library, engines, ai

    # -- mock papers ---------------------------------------------------------------

    def start_mock(self, owner: str, book: int, test: int, skill: str, shuffle: bool) -> dict:
        """Continues an unfinished paper if there is one. shuffle: parts from other tests of the same book."""
        key = f"mock-{book}-{test}-{skill}"
        if key in self._store.unfinished(owner):
            return self.open(owner, key)
        tests = self.library.mixed(book, skill, random.Random()) if shuffle else [test]
        self.library.paper(book, skill, tests)
        ref = "|".join(f"{book}:{t}:{i}" for i, t in enumerate(tests * (4 if len(tests) == 1 else 1)))
        minutes = mock.MINUTES[skill]
        work = {
            "source": "mock", "skill": skill, "book": book, "test": test, "tests": tests, "minutes": minutes, "difficulty": "mock",
            "title": f"Cambridge IELTS {book} · Test {test}" + (" · mixed" if len(tests) > 1 or tests != [test] else ""),
            "activity": self._progress.begin(owner, skill, "mock", ref, "mock", minutes),
        }  # fmt: skip
        return self._new(owner, key, work)

    # -- exercises -----------------------------------------------------------------

    async def make(self, owner: str, skill: str, setting: dict, on_stage) -> str:
        """A new exercise, kept until someone opens it. setting: difficulty, variety, and length or kind and words."""
        rng, with_ = random.Random(), self._ai.of(owner)
        if skill == "writing":
            body = await practice.writing(with_, setting["kind"], setting["difficulty"], setting["words"], setting["variety"], rng, on_stage)
        else:
            maker = practice.reading if skill == "reading" else practice.listening
            body = await maker(with_, setting["difficulty"], setting["length"], setting["variety"], rng, on_stage)
        exercise = uuid.uuid4().hex
        with self._store.db() as db:
            row = (exercise, owner, skill, _setting(setting), json.dumps(body, ensure_ascii=False), now())
            db.execute("INSERT INTO exercises (id, owner, skill, setting, body, made) VALUES (?, ?, ?, ?, ?, ?)", row)
        return exercise

    def spare(self, owner: str, skill: str, setting: dict) -> str | None:
        with self._store.db() as db:
            query = "SELECT id FROM exercises WHERE owner = ? AND skill = ? AND setting = ? AND used IS NULL ORDER BY made"
            row = db.execute(query, (owner, skill, _setting(setting))).fetchone()
        return row and row[0]

    def exercise(self, owner: str, exercise: str) -> dict:
        with self._store.db() as db:
            row = db.execute("SELECT body FROM exercises WHERE id = ? AND owner = ?", (exercise, owner)).fetchone()
        if not row:
            raise mock.NoPaper
        return json.loads(row[0])

    def start_exercise(self, owner: str, exercise: str, setting: dict, minutes: int | None) -> dict:
        """minutes: the time limit the learner chose. None means no limit. Points use the expected time, not this."""
        body = self.exercise(owner, exercise)
        key = f"practice-{exercise}"
        if key in self._store.unfinished(owner):
            return self.open(owner, key)
        with self._store.db() as db:
            db.execute("UPDATE exercises SET used = ? WHERE id = ?", (now(), exercise))
        skill, difficulty = body["skill"], setting["difficulty"]
        work = {
            "source": "practice", "skill": skill, "exercise": exercise, "minutes": minutes, "difficulty": difficulty, "title": body["title"],
            "setting": setting, "activity": self._progress.begin(owner, skill, "practice", exercise, difficulty, body["minutes"]),
        }  # fmt: skip
        return self._new(owner, key, work)

    # -- any paper -------------------------------------------------------------------

    def _new(self, owner: str, key: str, work: dict) -> dict:
        work |= {"answers": {}, "flags": [], "notes": [], "at": 0, "left": work["minutes"] * 60 if work["minutes"] else None, "phase": "ready"}
        self._store.keep(key, work, owner)
        return self.open(owner, key)

    def _paper(self, owner: str, work: dict) -> dict:
        if work["source"] == "mock":
            return self.library.paper(work["book"], work["skill"], work["tests"])
        body = self.exercise(owner, work["exercise"])
        shown = {k: body[k] for k in ("parts", "tasks") if k in body}
        return shown | ({"lines": len(body["script"])} if "script" in body else {})

    def open(self, owner: str, key: str) -> dict:
        work = self._store.unfinished(owner).get(key)
        if not work:
            raise mock.NoPaper
        return {"key": key, **work, "paper": self._paper(owner, work)}

    @staticmethod
    def trial(work: dict) -> str:
        """The name of the test for a visitor's free minute. Every exercise of one skill shares one minute."""
        return f"mock-{work['book']}-{work['test']}-{work['skill']}" if work["source"] == "mock" else f"practice-{work['skill']}"

    def take(self, owner: str, key: str) -> None:
        """The test a visitor was trying goes on in the profile that signed in. One that is open there already stays as it is."""
        work = self._store.unfinished().get(key)
        if not work or key in self._store.unfinished(owner):
            return
        with self._store.db() as db:
            db.execute("UPDATE unfinished SET owner = ? WHERE owner = '' AND test = ?", (owner, key))
            db.execute("UPDATE activities SET owner = ? WHERE owner = '' AND id = ?", (owner, work["activity"]))
            db.execute("UPDATE exercises SET owner = ? WHERE owner = '' AND id = ?", (owner, work.get("exercise")))

    def waiting(self, owner: str) -> list[dict]:
        """Unfinished papers, the newest first."""
        names = ("source", "skill", "title", "book", "test", "minutes", "left", "difficulty", "saved")
        return [
            {"key": key, **{n: w.get(n) for n in names}, "answered": sum(bool(str(a).strip()) for a in w["answers"].values())}
            for key, w in self._store.unfinished(owner).items()
        ]

    def keep(self, owner: str, key: str, change: dict) -> None:
        work = self._store.unfinished(owner).get(key)
        if not work:
            raise mock.NoPaper
        if change.get("left") is not None and work["left"] is not None:
            change["left"] = max(0, min(change["left"], work["left"]))  # time never comes back
        else:
            change.pop("left", None)
        self._store.keep(key, {k: v for k, v in work.items() if k != "saved"} | change, owner, new=False)

    def drop(self, owner: str, key: str) -> None:
        self._store.drop(key, owner)

    async def hand_in(self, owner: str, key: str, variety: str, on_stage) -> dict:
        work = self._store.unfinished(owner).get(key)
        if not work:
            raise mock.NoPaper
        given = {int(n): str(a) for n, a in work["answers"].items()}
        keep = {k: work.get(k) for k in ("source", "skill", "book", "test", "tests", "exercise", "difficulty", "title", "minutes", "setting")}
        paper = {"id": uuid.uuid4().hex, "created": now(), "attempt": key, **keep, "band": None}
        if work["skill"] == "writing":
            quality, answered = await self._mark_writing(owner, work, given, paper, variety, on_stage)
        else:
            quality, answered = self._mark(owner, work, given, paper)
        # Without marks there is nothing to learn from: the paper stays open, so that it can be handed in again.
        if quality is None:
            return {"id": None, "reason": "engine_failed"}
        still = self._store.unfinished(owner).get(key)
        if not still or still["activity"] != work["activity"]:  # handed in twice, and the other one was faster
            return {"id": next((p["id"] for p in self._store.papers(owner) if p["attempt"] == key), None)}
        self._store.save_paper(paper, owner)
        paper["reward"] = self._progress.finish(owner, work["activity"], quality, answered, work["title"])
        self._store.save_paper(paper, owner)
        self._note(owner, paper)
        return {"id": paper["id"]}

    def _mark(self, owner: str, work: dict, given: dict[int, str], paper: dict) -> tuple[float, float]:
        if work["source"] == "mock":
            key = self.library.key(work["book"], work["skill"], work["tests"])
        else:
            body = self.exercise(owner, work["exercise"])
            key = {int(n): a for n, a in body["key"].items()}
            paper["proof"] = body["proof"]
        rows = mock.mark(key, given)
        correct = sum(r["right"] for r in rows)
        paper |= {"rows": rows, "correct": correct, "total": len(rows)}
        if work["source"] == "mock":
            paper["band"] = mock.band(work["skill"], correct)
        return correct / len(rows), sum(bool(r["given"]) for r in rows) / len(rows)

    async def _mark_writing(self, owner: str, work: dict, given: dict[int, str], paper: dict, variety: str, on_stage) -> tuple[float | None, float]:
        tasks, marked = self._paper(owner, work)["tasks"], []
        for i, task in enumerate(tasks):
            async def stage(name, i=i, **detail):
                await on_stage(name, task=i + 1, tasks=len(tasks), **detail)

            result = await writing.mark_task(
                self._ai.of(owner), "\n".join(task["text"]), given.get(i + 1, ""), task["words"], variety, stage, data=task.get("chart"), picture=bool(task["pictures"])
            )
            marked.append(result)
        paper |= {"tasks": marked, "band": writing.total(marked), "simulated": getattr(self._engines, "simulated", False)}
        done = sum(min(1, t["words"] / (t["need"] * 0.8)) for t in marked) / len(marked)
        return (band_quality(paper["band"]) if paper["band"] is not None else None), done

    def _note(self, owner: str, paper: dict) -> None:
        """Mistakes go to the notebook, so that they come back until they are learned."""
        today = self._progress.day(owner)
        for task in paper.get("tasks", []):
            for m in task["marks"]:
                if m["kind"] == "fix":
                    self._notebook.add(owner, "sentence", m["quote"], m["better"], today, m["why"]["en"], paper["title"])

    def result(self, owner: str, paper_id: str) -> dict | None:
        """A marked paper with its questions, for looking back."""
        paper = next((p for p in self._store.papers(owner) if p["id"] == paper_id), None)
        if not paper:
            return None
        try:
            shown = self._paper(owner, paper)
        except mock.NoPaper:  # the book was removed
            shown = None
        script = self.exercise(owner, paper["exercise"]).get("script") if paper["source"] == "practice" else None
        return paper | {"paper": shown, "script": script}

    def results(self, owner: str) -> list[dict]:
        names = ("id", "created", "test", "source", "skill", "book", "difficulty", "title", "band", "correct", "total")
        return [{n: p.get(n) for n in names} for p in self._store.papers(owner)]


def _setting(setting: dict) -> str:
    assert setting["difficulty"] in DIFFICULTIES
    return json.dumps(setting, sort_keys=True)
