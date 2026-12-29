"""Turns our 24 kHz voice into the 16 kHz sound the recogniser hears."""

import io
import wave

import numpy as np


def pcm16k(wav: bytes) -> bytes:
    with wave.open(io.BytesIO(wav)) as f:
        x, rate = np.frombuffer(f.readframes(f.getnframes()), "<i2").astype(np.float32), f.getframerate()
    n = int(len(x) * 16000 / rate)
    kernel = np.sinc(np.arange(-32, 33) * 16000 / rate) * np.hamming(65)
    return np.interp(np.arange(n) * rate / 16000, np.arange(len(x)), np.convolve(x, kernel / kernel.sum(), "same")).astype("<i2").tobytes()
