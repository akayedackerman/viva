"""Asks the language model for bands and feedback, and keeps only what holds up."""

import json
import logging
from dataclasses import asdict, dataclass, field
from typing import Protocol

from ..engines.phonemes import sound_the_same
from . import rubric
from .bands import share_out
from .corrections import Sentence, find_change, meant, rule_for, sentences
from .evidence import find_quote
from .metrics import FILLERS, Answer, Metrics, normalise

log = logging.getLogger(__name__)
# How the model's leaning turns into a band. It ranks answers well but bunches the good ones together.
# Set from reference answers of our own, not from official recordings: see docs/accuracy.md.
SCALE = ((1, 1), (3, 1.5), (3.8, 3), (4.65, 4), (5.4, 5), (6.75, 6), (7.25, 6.6), (7.5, 7.3), (7.85, 8.3), (8.3, 9), (9, 9))
SENTENCE_WORDS = 4  # average length that shows someone is speaking in sentences


class Llm(Protocol):
    async def json(self, system: str, user: str, schema: dict) -> dict: ...

    async def lean(self, system: str, user: str) -> float: ...

    async def sure(self, system: str, user: str) -> float: ...


@dataclass(frozen=True)
class Criterion:
    band: int | None
    reason: str | None = None  # why there is no band
    comment: dict[str, str] | None = None


@dataclass(frozen=True)
class Mark:
    answer: int
    kind: str
    quote: str
    better: str
    why: dict[str, str]
    start_ms: int
    end_ms: int


@dataclass
class Grading:
    criteria: dict[str, Criterion]
    marks: list[Mark] = field(default_factory=list)
    next_steps: list[dict[str, str]] = field(default_factory=list)
    off_topic: bool = False
    corrections_checked: bool = False  # False: no marks does not mean no mistakes


def _pair(texts: tuple[str, str]) -> dict[str, str]:
    return dict(zip(("en", "zh"), texts))


def _both(item: object) -> dict[str, str] | None:
    if not isinstance(item, dict):
        return None
    texts = {k: item.get(k) for k in ("en", "zh")}
    return texts if all(isinstance(v, str) and v.strip() for v in texts.values()) else None


async def _ask(llm: Llm, system: str, user: str, schema: dict) -> dict:
    try:
        reply = await llm.json(system, user, schema)
        return reply if isinstance(reply, dict) else {}
    except Exception as error:  # one bad reply must not lose the whole test
        log.warning("Grading call failed: %s", type(error).__name__)
        return {}


def _good(raw: object, answers: list[Answer]) -> list[Mark]:
    marks, seen = [], set()
    for item in raw if isinstance(raw, list) else []:
        if not isinstance(item, dict) or item.get("strength") not in rubric.STRENGTHS:
            continue
        index, quote = item.get("answer"), str(item.get("quote") or "")
        if type(index) is not int or not 0 <= index < len(answers):
            continue
        place = find_quote(quote, answers[index].words)
        if place and (index, place) not in seen:
            seen.add((index, place))
            strength = item["strength"] if item["strength"] != "precise_word" or len(quote.split()) <= 4 else "natural_phrase"
            marks.append(Mark(index, "good", quote, "", _pair(rubric.STRENGTHS[strength]), *place))
    return marks


def _fixes(raw: object, said: list[Sentence], same_sound=sound_the_same) -> list[Mark]:
    marks: dict[int, Mark] = {}
    for item in raw if isinstance(raw, list) else []:
        if not isinstance(item, dict):
            continue
        n, corrected = item.get("n"), item.get("corrected")
        n = meant(said, n, corrected) if isinstance(corrected, str) else None
        if n is None or n in marks:
            continue
        if change := find_change(said[n], corrected, same_sound):
            why = _pair(rubric.RULES[rule_for(change, item.get("rule"))])
            marks[n] = Mark(said[n].answer, "fix", change.quote, change.better, why, change.start_ms, change.end_ms)
    return list(marks.values())


REAL = 0.3  # chosen on 40 sentence pairs and confirmed on 40 others: see docs/accuracy.md


async def confirmed(llm: Llm, marks: list[Mark], said: list[Sentence], system: str = rubric.SECOND_LOOK) -> list[Mark]:
    """A second look at every correction, because a small model also "corrects" good English."""
    kept = []
    for mark in marks:
        words = next(s.words for s in said if s.answer == mark.answer and s.words[0].start_ms <= mark.start_ms <= s.words[-1].start_ms)
        whole = " ".join(w.text for w in words if normalise(w.text) not in FILLERS)  # as in the quote
        pair = json.dumps({"said": whole, "corrected": whole.replace(mark.quote, mark.better, 1)}, ensure_ascii=False)
        try:
            if await llm.sure(system, pair) < REAL:
                continue
        except Exception as error:  # without a second look the correction stands
            log.warning("No second look: %s", type(error).__name__)
        kept.append(mark)
    return kept


async def _silent(stage: str) -> None:
    pass


def level_from(leaning: float) -> float:
    for (x0, y0), (x1, y1) in zip(SCALE, SCALE[1:]):
        if leaning <= x1:
            return y0 + (y1 - y0) * max(0.0, leaning - x0) / (x1 - x0)
    return 9.0


def hesitation(m: Metrics) -> int:
    """Bands to take off fluency. Long pauses, repeats and fillers for every 100 words, as measured in the audio."""
    rate = (m.long_pauses + m.repeats + 0.5 * m.fillers) * 100 / max(1, m.words)
    return sum(rate > limit for limit in (5, 12, 25))


async def _bands(llm: Llm, answers: list[Answer], metrics: Metrics) -> tuple[dict[str, int | None], bool]:
    """The bands, and whether the answers did not fit the questions.

    The language is judged from the words alone, because the model let a pause lower the vocabulary band
    and an answer to another question lower everything."""
    texts = [" ".join(w for w in a.text.split() if normalise(w) not in FILLERS) for a in answers]
    words = json.dumps({"answers": [{"learner_said": t} for t in texts]}, ensure_ascii=False)
    asked = json.dumps({"answers": [{"question": a.question, "learner_said": t} for a, t in zip(answers, texts)]}, ensure_ascii=False)
    try:
        lean = {k: await llm.lean(rubric.BAND_SYSTEM, f"{words}\n\nGive {what}: one digit from 1 to 9.") for k, what in rubric.ASPECTS.items()}
        fit = await llm.lean(rubric.BAND_SYSTEM, f"{asked}\n\nGive {rubric.ASPECTS['overall']}: one digit from 1 to 9.")
    except Exception as error:  # one bad reply must not lose the whole test
        log.warning("Grading failed: %s", type(error).__name__)
        return dict.fromkeys(rubric.CRITERIA), False
    level, off_topic = level_from(sum(lean.values()) / len(lean)), lean["overall"] - fit > 1.2
    if off_topic:  # a speech learned by heart must not be worth as much as an answer
        level = max(1.0, level - 1)
    bands = share_out(level, {c: lean[c] for c in rubric.CRITERIA})
    slow = 4 if metrics.wpm < 45 else 5 if metrics.wpm < 70 else 9
    fluent = bands["fluency"]
    bands["fluency"] = max(min(3, fluent), min(slow, fluent - hesitation(metrics)))
    return bands, off_topic


async def grade(llm: Llm, answers: list[Answer], metrics: Metrics, variety: str, on_stage=_silent) -> Grading:
    material = {
        "measured": asdict(metrics),
        "answers": [{"question": a.question, "learner_said": a.text} for a in answers],
    }
    user = json.dumps(material, ensure_ascii=False)
    # One at a time: a laptop runs one local model, and parallel calls would only compete.
    await on_stage("grading")
    bands, off_topic = await _bands(llm, answers, metrics)
    said = sentences(answers)
    if metrics.words >= SENTENCE_WORDS * len(said):
        # Band 2 means isolated words. Someone who speaks in sentences is above that.
        bands = {c: b if b is None else max(3, b) for c, b in bands.items()}

    feedback, corrections = {}, {}
    if any(b is not None for b in bands.values()):
        await on_stage("correcting")
        numbered = json.dumps({"sentences": [{"n": n, "learner_said": s.text} for n, s in enumerate(said)]}, ensure_ascii=False)
        system = rubric.CORRECT_SYSTEM.replace("{variety}", rubric.VARIETY_NAMES[variety])
        corrections = await _ask(llm, system, numbered, rubric.CORRECT_SCHEMA)
        await on_stage("advising")
        user = json.dumps({"bands": bands, **material}, ensure_ascii=False)
        feedback = await _ask(llm, rubric.FEEDBACK_SYSTEM, user, rubric.FEEDBACK_SCHEMA)
    steps = feedback.get("next_steps")
    fixes = await confirmed(llm, _fixes(corrections.get("corrections"), said), said)
    praise = [
        g
        for g in _good(feedback.get("good"), answers)
        if not any(f.answer == g.answer and f.start_ms < g.end_ms and g.start_ms < f.end_ms for f in fixes)
    ]
    return Grading(
        criteria={
            c: Criterion(None, reason="engine_failed")
            if band is None
            else Criterion(band, comment=rubric.level(c, band))
            for c, band in bands.items()
        },
        marks=fixes + praise,
        next_steps=[s for s in map(_both, steps if isinstance(steps, list) else []) if s],
        off_topic=off_topic,
        corrections_checked=isinstance(corrections.get("corrections"), list),
    )
