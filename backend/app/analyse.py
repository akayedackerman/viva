"""One recorded answer in, words and pronunciation out. The audio is not kept."""

import asyncio
import logging
from dataclasses import dataclass

from .engines.base import SAMPLE_RATE, EngineError, PronResult
from .engines.factory import Engines
from .scoring.metrics import Answer, envelope

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class Analysed:
    answer: Answer
    pronunciation: PronResult | None
    pronunciation_problem: str | None = None  # an EngineError code


async def analyse(engines: Engines, pcm: bytes, part: int, question: str, max_s: int) -> Analysed:
    """pcm is 16 kHz mono 16-bit. Raises EngineError only if speech recognition fails."""
    pcm = pcm[: max_s * SAMPLE_RATE * 2]
    recogniser = await engines.recogniser()
    words = await asyncio.to_thread(recogniser.transcribe, pcm)
    answer = Answer(part, question, words, len(pcm) * 1000 // (SAMPLE_RATE * 2), tuple(envelope(pcm)))
    if not words:
        return Analysed(answer, None)
    try:
        pronouncer = await engines.pronouncer()
        return Analysed(answer, await asyncio.to_thread(pronouncer.score, pcm, words))
    except EngineError as error:
        log.warning("No pronunciation for this answer: %s", error.code)
        return Analysed(answer, None, error.code)
