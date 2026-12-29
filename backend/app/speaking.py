"""Every kind of spoken session: practice, mock, interview, self-introduction and free talk."""

import random
import re
from datetime import date
from dataclasses import dataclass, field

from . import interview, practice
from .bank import Topic
from .engines.base import EngineError
from .exam import ANSWER_S, MODES, Exam, Step, build_exam, part_two
from .levels import DIFFICULTIES
from .mock import Library

MINUTES = {"full": 12, "part1": 4, "part2": 4, "part3": 5, "free": 5}
QUESTIONS = (3, 5, 8)
STRETCH = {"easy": 1.3, "medium": 1.0, "hard": 0.9, "expert": 0.75}


@dataclass
class Plan:
    """What to ask, and how the work counts."""

    exam: Exam | None  # None: a free conversation
    mode: str
    kind: str = "exam"
    ref: str = ""
    difficulty: str = "medium"
    minutes: float = 5
    title: str = ""
    about: str = ""  # which interview or introduction
    extra: dict = field(default_factory=dict)


def _spoken(text: str) -> str:
    """"[Why/Why not?]" is a note to the examiner, who says "Why, or why not?"."""
    text = re.sub(r"\s*[\[(]\s*Why\s*/\s*Why not\??\s*[\])]", " Why, or why not?", text)
    return re.sub(r"\s*[\[(]\s*(Why\??|Why not\??)\s*[\])]", lambda m: " " + m[1].rstrip("?") + "?", text).strip()


def from_book(paper: dict) -> Exam:
    steps = [Step(1, "question", "book", _spoken(q), ANSWER_S[1]) for q in paper["part1"]["questions"]]
    cue, *rest = paper["card"]
    points = [p for p in rest if not re.match(r"You should say", p)]
    why = points.pop() if points and points[-1].startswith("and ") else ""
    steps.append(Step(2, "cue", "book", cue, 120, prep_s=60, points=tuple(points), why=why))
    steps += [Step(3, "question", "book", _spoken(q), ANSWER_S[3]) for t in paper["part3"] for q in t["questions"]]
    return Exam(steps)


def _stretched(exam: Exam, difficulty: str, count: int | None) -> Exam:
    """Harder means less time to think and answer. count: questions in Part 1 or Part 3."""
    steps, seen = [], 0
    for s in exam.steps:
        seen += s.kind == "question"
        if s.kind == "question" and count and seen > count:
            continue
        s = Step(**{**vars(s), "max_s": round(s.max_s * STRETCH[difficulty]) if s.kind != "cue" else s.max_s, "prep_s": round(s.prep_s * min(1, STRETCH[difficulty]))})
        steps.append(s)
    return Exam(steps)


async def plan(data: dict, llm, library: Library, rng: random.Random) -> Plan:
    """Raises ValueError for settings that do not exist, NoPaper for a book that is not there."""
    mode, variety, difficulty = data.get("mode"), data.get("variety"), data.get("difficulty") or "medium"
    if variety not in ("us", "uk") or difficulty not in DIFFICULTIES:
        raise ValueError("unknown setting")

    def today(name: str) -> str:
        """Speaking about the same thing on another day is good practice, so it counts in full again."""
        return f"{name}@{date.today()}"

    if mode == "free":
        scenario = data.get("scenario") or "chat"
        return Plan(None, mode, "exam", ref=today(scenario), minutes=MINUTES["free"], difficulty="easy", title=scenario)
    if mode == "mock":
        book, test = data.get("book"), data.get("test")
        if type(book) is not int or type(test) is not int:
            raise ValueError("unknown paper")
        exam = from_book(library.paper(book, "speaking", [test]))
        return Plan(exam, "full", "mock", f"{book}:{test}:speaking", "mock", MINUTES["full"], f"Cambridge IELTS {book} · Test {test}", extra={"book": book, "test": test})
    if mode == "interview":
        kind, count, role = data.get("about"), data.get("count"), str(data.get("role") or "").strip()
        interview.build(kind, difficulty, count, rng)  # the settings are checked before the model is asked
        own = await interview.tailor(llm, role, difficulty) if len(role) > 2 else None
        exam = interview.build(kind, difficulty, count, rng, own)
        title = next(k["name"][0] for k in interview.content()["kinds"] if k["id"] == kind)
        return Plan(exam, mode, mode, today(kind), difficulty, count * 1.0, title, kind)
    if mode == "introduction":
        purpose, seconds = data.get("about"), data.get("seconds")
        title = next((i["name"][0] for i in interview.content()["introductions"] if i["id"] == purpose), "")
        return Plan(interview.introduction(purpose, seconds), mode, mode, today(purpose), difficulty, seconds / 60 + 0.5, title, purpose)
    if mode not in MODES:
        raise ValueError("unknown mode")
    count = data.get("count")
    if count is not None and count not in QUESTIONS:
        raise ValueError("unknown length")
    exam = build_exam(mode, variety, rng)
    if data.get("fresh"):
        try:
            new = Topic(**{k: tuple(v) if isinstance(v, list) else v for k, v in (await practice.topic(llm, difficulty, variety, rng)).items()})
            steps = {1: [Step(1, "question", new.id, q, ANSWER_S[1]) for q in new.part1], 2: part_two(new), 3: [Step(3, "question", new.id, q, ANSWER_S[3]) for q in new.part3]}
            first = [s for s in exam.steps if s.part == 1][5:] if mode == "full" else []
            exam = Exam([s for part in MODES[mode] for s in ([*steps[1], *first] if part == 1 else steps[part])])
        except EngineError:  # the question bank is always there
            pass
    exam = _stretched(exam, difficulty, count if mode in ("part1", "part3") else None)
    ref = "|".join(today(topic) for topic in dict.fromkeys(s.topic for s in exam.steps))
    minutes = MINUTES[mode] * (len(exam.steps) / 5 if count else 1)
    return Plan(exam, mode, "exam", ref, difficulty, round(minutes, 1))


