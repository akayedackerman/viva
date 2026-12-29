"""From sound measurements to the 0-10 scale the experts used."""

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

FILE = Path(__file__).parents[1] / "data/pronunciation.json"
WORD = ("log", "log_capped", "worst", "peak_log", "prob", "peak_prob", "lost")
SENTENCE = ("log", "prob", "clear", "lost", "peak_log", "worst_word", "worst")


SPOKEN = (*SENTENCE, "sure", "least_sure")


def confidence_features(confidence: list[float]) -> dict[str, float]:
    """Unclear words make speech recognition unsure, even when it then writes a plausible word."""
    c = np.array(confidence)
    return {"sure": float(c.mean()), "least_sure": float(np.percentile(c, 10))}


def word_features(ratios: list[float], peaks: list[float]) -> dict[str, float]:
    r, p = np.array(ratios), np.array(peaks)
    return {
        "log": float(r.mean()),
        "log_capped": float(np.clip(r, -6, 0).mean()),
        "worst": float(r.min()),
        "peak_log": float(p.mean()),
        "prob": float(np.exp(r).mean()),
        "peak_prob": float(np.exp(p).mean()),
        "lost": float((r < -3).mean()),
    }


def sentence_features(words: list[tuple[list[float], list[float]]]) -> dict[str, float]:
    r = np.array([x for ratios, _ in words for x in ratios])
    p = np.array([x for _, peaks in words for x in peaks])
    return {
        "log": float(r.mean()),
        "prob": float(np.exp(r).mean()),
        "clear": float((r > -0.7).mean()),
        "lost": float((r < -4).mean()),
        "peak_log": float(p.mean()),
        "worst_word": float(np.mean([min(ratios) for ratios, _ in words])),
        "worst": float(np.percentile(r, 10)),
    }


@dataclass(frozen=True)
class Linear:
    base: float
    weights: dict[str, float]

    def __call__(self, features: dict[str, float]) -> float:
        raw = self.base + sum(w * features[name] for name, w in self.weights.items())
        return round(min(10.0, max(0.0, raw)), 2)

    @classmethod
    def fit(cls, names: tuple[str, ...], rows: list[dict[str, float]], target: list[float], ridge: float = 1.0) -> "Linear":
        x = np.array([[r[n] for n in names] for r in rows])
        y = np.array(target, float)
        mean, spread = x.mean(0), x.std(0) + 1e-9
        z = (x - mean) / spread
        w = np.linalg.solve(z.T @ z + ridge * np.eye(len(names)), z.T @ (y - y.mean())) / spread
        return cls(round(float(y.mean() - w @ mean), 5), {n: round(float(v), 5) for n, v in zip(names, w)})


@dataclass(frozen=True)
class PronModel:
    sentence: Linear  # the words are known, as in reading aloud
    word: Linear
    doubtful_below: float  # words under this are worth listening to again
    spoken: Linear | None = None  # the words had to be recognised, as in free speech

    @classmethod
    def load(cls, file: Path = FILE) -> "PronModel":
        d = json.loads(file.read_text(encoding="utf-8"))
        return cls(Linear(**d["sentence"]), Linear(**d["word"]), d["doubtful_below"], Linear(**d["spoken"]))
