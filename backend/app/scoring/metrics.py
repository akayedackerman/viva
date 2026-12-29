"""What can be measured in an answer without any AI judgement."""

import re
import sys
from array import array
from dataclasses import dataclass

LONG_PAUSE_MS = 1000
FILLERS = {"um", "umm", "uh", "uhh", "er", "erm", "hmm", "mm", "ah"}
NATURAL_DOUBLES = {"that", "had"}  # "I think that that is fine"
MIN_WORDS = {"full": 150, "part1": 40, "part2": 40, "part3": 40, "free": 40, "interview": 40, "introduction": 20}
VOCABULARY_WINDOW = 50


@dataclass(frozen=True)
class Word:
    text: str
    start_ms: int
    end_ms: int
    confidence: float = 1.0  # how sure speech recognition was, 0-1


@dataclass(frozen=True)
class Answer:
    part: int
    question: str
    words: list[Word]
    duration_ms: int
    envelope: tuple[float, ...] = ()

    @property
    def text(self) -> str:
        return " ".join(w.text for w in self.words)


@dataclass(frozen=True)
class Pause:
    start_ms: int
    length_ms: int


@dataclass(frozen=True)
class Metrics:
    words: int
    unique_words: int
    speaking_ms: int
    wpm: int
    long_pauses: int
    fillers: int
    repeats: int
    mattr: float  # share of different words, averaged over a moving window


def normalise(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.lower().replace("’", "'"))


def long_pauses(words: list[Word]) -> list[Pause]:
    gaps = (Pause(a.end_ms, b.start_ms - a.end_ms) for a, b in zip(words, words[1:]))
    return [g for g in gaps if g.length_ms >= LONG_PAUSE_MS]


def _variety(tokens: list[str]) -> float:
    if not tokens:
        return 0
    size = min(VOCABULARY_WINDOW, len(tokens))
    windows = [tokens[i : i + size] for i in range(len(tokens) - size + 1)]
    return round(sum(len(set(w)) / size for w in windows) / len(windows), 3)


def measure(answers: list[Answer]) -> Metrics:
    tokens: list[str] = []
    fillers = repeats = pauses = speaking_ms = 0
    for answer in answers:
        spoken = [t for t in (normalise(w.text) for w in answer.words) if t]
        real = [t for t in spoken if t not in FILLERS]
        fillers += len(spoken) - len(real)
        repeats += sum(a == b and a not in NATURAL_DOUBLES for a, b in zip(real, real[1:]))
        pauses += len(long_pauses(answer.words))
        if answer.words:
            speaking_ms += answer.words[-1].end_ms - answer.words[0].start_ms
        tokens += real
    return Metrics(
        words=len(tokens),
        unique_words=len(set(tokens)),
        speaking_ms=speaking_ms,
        wpm=round(len(tokens) / (speaking_ms / 60_000)) if speaking_ms else 0,
        long_pauses=pauses,
        fillers=fillers,
        repeats=repeats,
        mattr=_variety(tokens),
    )


def enough_speech(metrics: Metrics, mode: str) -> bool:
    return metrics.words >= MIN_WORDS[mode]


def envelope(pcm: bytes, points: int = 160) -> list[float]:
    """Loudness over time, 0-1, for drawing the voice line. The audio is not kept."""
    samples = array("h", pcm[: len(pcm) // 2 * 2])
    if sys.byteorder == "big":
        samples.byteswap()
    if not samples:
        return [0.0] * points
    levels = []
    for i in range(points):
        chunk = samples[i * len(samples) // points : (i + 1) * len(samples) // points]
        levels.append((sum(s * s for s in chunk) / len(chunk)) ** 0.5 if chunk else 0.0)
    peak = max(levels)
    return [round(v / peak, 3) for v in levels] if peak else [0.0] * points
