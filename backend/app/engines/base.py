"""Shared types for the engines that run on the learner's computer."""

from dataclasses import dataclass

SAMPLE_RATE = 16_000


class EngineError(Exception):
    """code: llm_missing, llm_not_running, model_missing or engine_failed."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


@dataclass(frozen=True)
class PronSound:
    sound: str  # the expected sound, as the phoneme model writes it
    ratio: float  # 0 is a perfect match; the further below, the clearer another sound was
    heard: str  # the most likely sound at that moment
    at: tuple[int, int] = (0, 0)  # first frame, and the one after the last


@dataclass(frozen=True)
class PronWord:
    text: str
    start_ms: int
    end_ms: int
    score: float  # 0-10, estimated expert score, against the nearer of US and UK
    weakest: str = ""  # the expected sound that matched worst
    sounds: tuple[PronSound, ...] = ()


@dataclass(frozen=True)
class PronResult:
    accuracy: float | None  # 0-10, estimated expert score; None if nothing could be aligned
    words: list[PronWord]
    features: dict[str, float]
