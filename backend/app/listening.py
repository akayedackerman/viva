"""Listening tests: the recordings, the questions, and marking answers that were typed or spoken."""

import json
import re
from dataclasses import dataclass
from functools import cache
from itertools import groupby

from .bank import DATA, localise
from .engines.phonemes import sound_the_same

_ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
_TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split()
UNITS = {w: i for i, w in enumerate(_ONES)} | {"oh": 0}
TENS = {w: 20 + 10 * i for i, w in enumerate(_TENS)}
SCALES = {"hundred": 100, "thousand": 1000}


def _digits(words: list[str]) -> list[str]:
    """Number words become digits: twenty five -> 25, nine thirty -> 9 30, double two -> 2 2."""
    out: list[str] = []
    i = 0
    while i < len(words):
        if words[i] == "double" and i + 1 < len(words) and UNITS.get(words[i + 1], 10) < 10:
            out += [str(UNITS[words[i + 1]])] * 2
            i += 2
            continue
        if words[i] not in UNITS and words[i] not in TENS:
            out.append(words[i])
            i += 1
            continue
        total = part = 0
        last = "start"
        while i < len(words):
            w = words[i]
            if w in TENS and last in ("start", "scale"):
                part, last = part + TENS[w], "tens"
            elif w in UNITS and (last in ("start", "scale") or (last == "tens" and 0 < UNITS[w] < 10)):
                part, last = part + UNITS[w], "unit"
            elif w == "hundred" and last in ("unit", "tens") and part < 100:
                part, last = part * 100, "scale"
            elif w == "thousand" and last != "start" and not total:
                total, part, last = part * 1000, 0, "scale"
            elif w == "and" and last == "scale" and i + 1 < len(words) and (words[i + 1] in UNITS or words[i + 1] in TENS):
                pass
            else:
                break
            i += 1
        out.append(str(total + part))
    return out


def _tokens(text: str) -> list[str]:
    text = text.lower().replace("’", "'").replace("'", "")
    text = re.sub(r"(?<=\d)\s*,\s*(?=\d{3}(?!\d))", "", text)
    words = _digits(re.findall(r"[a-z]+|\d+", text))
    while words and words[0] in ("a", "an", "the"):
        words = words[1:]
    # Digits read out one by one, as in a phone number, are one answer: 4 1 7 -> 417.
    joined: list[str] = []
    for single, run in groupby(words, lambda w: len(w) == 1 and w.isdigit()):
        joined += ["".join(run)] if single else run
    return joined


def check(answer: str, accepted: list[str]) -> bool:
    """True if the answer says the same as any accepted one. Spelling variants are fine."""
    given = _tokens(answer)
    return bool(given) and any(_same(given, _tokens(a)) for a in accepted)


def _same(a: list[str], b: list[str]) -> bool:
    if len(a) != len(b):
        return False
    return all(x == y or (x.isalpha() and y.isalpha() and sound_the_same(x, y)) for x, y in zip(a, b))


@dataclass(frozen=True)
class Question:
    before: str
    after: str
    line: int  # the line of the recording that holds the answer
    accepted: tuple[str, ...]  # the first one is shown to the learner


@dataclass(frozen=True)
class Recording:
    id: str
    kind: str
    title: dict[str, str]
    lines: tuple[tuple[str, str], ...]  # who speaks, and the words
    questions: tuple[Question, ...]

    def paper(self) -> dict:
        """What the learner sees before answering. It holds no answers and no transcript."""
        questions = [{"before": q.before, "after": q.after} for q in self.questions]
        return {"id": self.id, "kind": self.kind, "title": self.title, "lines": len(self.lines), "questions": questions}

    def mark(self, answers: list[str]) -> dict:
        given = [*answers, *[""] * len(self.questions)]
        results = [
            {"given": a, "right": check(a, list(q.accepted)), "answer": q.accepted[0], "line": q.line}
            for a, q in zip(given, self.questions)
        ]
        script = [{"who": who, "text": text} for who, text in self.lines]
        return {"correct": sum(r["right"] for r in results), "total": len(results), "results": results, "script": script}


@cache
def recordings(variety: str) -> dict[str, Recording]:
    out = {}
    for item in json.loads((DATA / "listening.json").read_text(encoding="utf-8")):
        questions = tuple(
            Question(localise(q["before"], variety), q["after"], q["line"], tuple(localise(a, variety) for a in q["accepted"]))
            for q in item["questions"]
        )
        lines = tuple((who, localise(text, variety)) for who, text in item["lines"])
        out[item["id"]] = Recording(item["id"], item["kind"], item["title"], lines, questions)
    return out
