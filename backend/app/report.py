"""Puts measurements, bands and marks into the report the learner sees."""

import uuid
from collections.abc import Awaitable, Callable
from dataclasses import asdict
from datetime import UTC, datetime

from .analyse import Analysed
from .engines.pron_model import PronModel
from .scoring import rubric
from .scoring.bands import overall_band
from .scoring.grading import Criterion, Grading, Llm, grade
from .scoring.metrics import FILLERS, enough_speech, long_pauses, measure, normalise

MAX_DOUBTFUL = 6
Stage = Callable[[str], Awaitable[None]]


def _pronunciation(done: list[Analysed]) -> dict:
    """Out of 10, on the scale of the experts it was tuned on. It is not a band."""
    scored = [(i, a) for i, a in enumerate(done) if a.pronunciation and a.pronunciation.accuracy is not None]
    if not scored:
        problem = next((a.pronunciation_problem for a in done if a.pronunciation_problem), "engine_failed")
        return {"score": None, "reason": problem, "unclear": []}
    weights = [len(a.answer.words) for _, a in scored]
    score = sum(a.pronunciation.accuracy * w for (_, a), w in zip(scored, weights)) / sum(weights)
    limit = PronModel.load().doubtful_below
    words = [
        {"answer": i, "text": w.text, "start_ms": w.start_ms, "score": w.score}
        for i, a in scored
        for w in a.pronunciation.words
        if w.score < limit and normalise(w.text) not in FILLERS
    ]
    lowest: dict[str, dict] = {}  # each word once
    for w in sorted(words, key=lambda w: w["score"]):
        lowest.setdefault(normalise(w["text"]), w)
    unclear = list(lowest.values())[:MAX_DOUBTFUL]
    for w in unclear:
        del w["score"]
    return {"score": round(score, 1), "reason": None, "unclear": unclear}


def assemble(mode: str, variety: str, done: list[Analysed], grading: Grading, pronunciation: dict, **extra) -> dict:
    answers = [a.answer for a in done]
    marks = [asdict(m) for m in grading.marks]
    for i, answer in enumerate(answers):
        for pause in long_pauses(answer.words):
            end = pause.start_ms + pause.length_ms
            marks.append({"answer": i, "kind": "pause", "quote": "", "better": "", "why": None, "start_ms": pause.start_ms, "end_ms": end})
    marks.sort(key=lambda m: (m["answer"], m["start_ms"]))
    return {
        "id": uuid.uuid4().hex,
        "created": datetime.now(UTC).isoformat(timespec="seconds"),
        "mode": mode,
        "variety": variety,
        # From fluency, vocabulary and grammar. Pronunciation has no tested link to bands.
        "overall": overall_band([grading.criteria[c].band for c in rubric.CRITERIA]),
        "criteria": {c: asdict(grading.criteria[c]) for c in rubric.CRITERIA},
        "pronunciation": pronunciation,
        "metrics": asdict(measure(answers)),
        "answers": [
            {"part": a.part, "question": a.question, "text": a.text, "duration_ms": a.duration_ms, "envelope": a.envelope}
            for a in answers
        ],
        "marks": marks,
        "off_topic": grading.off_topic,
        "corrections_checked": grading.corrections_checked,
        "next_steps": grading.next_steps,
        "answers_lost": 0,
        "sample": False,
        "simulated": False,
        **extra,
    }


def _unscored(reason: str) -> Grading:
    return Grading({c: Criterion(None, reason=reason) for c in rubric.CRITERIA})


async def build_report(llm: Llm, mode: str, variety: str, done: list[Analysed], lost: int, on_stage: Stage, **extra) -> dict:
    """lost: answers that speech recognition failed on. They are reported, never guessed."""
    answers = [a.answer for a in done]
    metrics = measure(answers)
    if not done and lost:
        grading, pronunciation = _unscored("engine_failed"), {"score": None, "reason": "engine_failed", "unclear": []}
    elif not enough_speech(metrics, mode):
        reason = "engine_failed" if lost else "not_enough_speech"
        grading, pronunciation = _unscored(reason), {"score": None, "reason": reason, "unclear": []}
    else:
        grading, pronunciation = await grade(llm, answers, metrics, variety, on_stage), _pronunciation(done)
    return assemble(mode, variety, done, grading, pronunciation, answers_lost=lost, **extra)
