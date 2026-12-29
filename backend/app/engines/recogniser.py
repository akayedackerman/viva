"""Speech to text, with a time for every word."""

from pathlib import Path

import numpy as np
from faster_whisper import WhisperModel

from ..scoring.metrics import Word
from .base import EngineError

# Whisper tidies speech up. Showing it hesitant text makes it keep more "um" and "uh".
HESITANT = "Um, well, uh, I I think, er, it's, um, it's like, you know, uh, yeah."


class Recogniser:
    def __init__(self, folder: Path, threads: int = 4):
        self._model = WhisperModel(str(folder), device="cpu", compute_type="int8", cpu_threads=threads)

    def transcribe(self, pcm: bytes) -> list[Word]:
        audio = np.frombuffer(pcm[: len(pcm) // 2 * 2], dtype="<i2").astype(np.float32) / 32768
        if not len(audio):
            return []
        try:
            segments, _ = self._model.transcribe(
                audio,
                language="en",
                beam_size=5,
                word_timestamps=True,
                vad_filter=True,  # silence otherwise produces invented sentences
                condition_on_previous_text=False,
                initial_prompt=HESITANT,
            )
            return [
                Word(w.word.strip(), round(w.start * 1000), round(w.end * 1000), round(w.probability, 3))
                for s in segments
                for w in s.words or []
                if w.word.strip()
            ]
        except Exception as error:
            raise EngineError("engine_failed") from error
