"""The order and timing of a speaking test. No network, no audio."""

import random
from dataclasses import dataclass

from .bank import Topic, load_topics

# Parts 1 and 3 last 4-5 minutes, so no new question starts after 4.5.
LAST_QUESTION_MS = 270_000
ANSWER_S = {1: 45, 2: 40, 3: 75}
MODES = {"full": (1, 2, 3), "part1": (1,), "part2": (2,), "part3": (3,)}


@dataclass(frozen=True)
class Step:
    part: int
    kind: str  # question, cue, follow_up, reaction, chat
    topic: str
    text: str
    max_s: int
    prep_s: int = 0
    points: tuple[str, ...] = ()
    why: str = ""


class Exam:
    def __init__(self, steps: list[Step]):
        self.steps = steps
        self.index = 0
        self._part_ms = 0

    def current(self) -> Step | None:
        return self.steps[self.index] if self.index < len(self.steps) else None

    def after(self) -> Step | None:
        """What comes next if the time limit is not reached."""
        return self.steps[self.index + 1] if self.index + 1 < len(self.steps) else None

    def insert(self, step: Step) -> None:
        """Ask this before the rest."""
        self.steps.insert(self.index, step)

    def complete(self, elapsed_ms: int) -> None:
        """Finish the current step. elapsed_ms covers the question and the answer."""
        done = self.current()
        if done is None:
            return
        self._part_ms += elapsed_ms
        self.index += 1
        if done.part != 2 and self._part_ms >= LAST_QUESTION_MS:
            while (step := self.current()) and step.part == done.part:
                self.index += 1
        if (step := self.current()) and step.part != done.part:
            self._part_ms = 0


def _part1(topics: list[Topic]) -> list[Step]:
    return [Step(1, "question", t.id, q, ANSWER_S[1]) for t in topics for q in t.part1]


def part_two(t: Topic) -> list[Step]:
    cue = Step(2, "cue", t.id, t.cue, max_s=120, prep_s=60, points=t.cue_points, why=t.cue_why)
    return [cue, *(Step(2, "follow_up", t.id, q, ANSWER_S[2]) for q in t.follow_ups)]


def _part3(t: Topic) -> list[Step]:
    return [Step(3, "question", t.id, q, ANSWER_S[3]) for q in t.part3]


def build_exam(mode: str, variety: str, rng: random.Random) -> Exam:
    if mode not in MODES:
        raise ValueError(f"unknown mode: {mode}")
    main, *warm_up = rng.sample(load_topics(variety), 4)
    parts = {1: _part1(warm_up), 2: part_two(main), 3: _part3(main)}
    return Exam([step for part in MODES[mode] for step in parts[part]])
