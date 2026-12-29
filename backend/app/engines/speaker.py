"""The examiner's voice: one local model with American and British speakers."""

import io
import wave
from pathlib import Path
from threading import Lock

import numpy as np
import onnxruntime as ort
from kokoro_onnx import Kokoro

from .base import EngineError

LANGS = {"us": "en-us", "uk": "en-gb"}
VOICES = {
    "examiner": {"us": "af_heart", "uk": "bf_emma"},
    "guest": {"us": "am_michael", "uk": "bm_george"},  # the second speaker in listening tests
}


class Speaker:
    def __init__(self, folder: Path, threads: int = 4):
        options = ort.SessionOptions()
        options.intra_op_num_threads = threads
        session = ort.InferenceSession(folder / "kokoro.onnx", options, providers=["CPUExecutionProvider"])
        self._model = Kokoro.from_session(session, str(folder / "voices-v1.0.bin"))
        self._lock = Lock()

    def say(self, text: str, variety: str, who: str = "examiner", speed: float = 0.95) -> bytes:
        """The text as a WAV file."""
        try:
            with self._lock:
                audio, rate = self._model.create(text, voice=VOICES[who][variety], speed=speed, lang=LANGS[variety])
        except Exception as error:
            raise EngineError("engine_failed") from error
        out = io.BytesIO()
        with wave.open(out, "wb") as f:
            f.setnchannels(1)
            f.setsampwidth(2)
            f.setframerate(rate)
            f.writeframes((np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes())
        return out.getvalue()
