"""Scores how closely each word's sounds match American or British English.

A phoneme model gives, for every 20 ms of audio, the probability of each sound.
The expected sounds are aligned to the audio, and each is compared with the most
likely sound at that moment. A word is tried in both accents and keeps the better.

The step from these measurements to a 0-10 score was fitted to expert scores of
Mandarin speakers (tools/evaluate_pronunciation.py), and is stored in data/pronunciation.json.
"""

import json
from pathlib import Path

import numpy as np
import onnxruntime as ort

from ..scoring.metrics import Word
from .base import SAMPLE_RATE, EngineError, PronResult, PronSound, PronWord
from .pron_model import PronModel, confidence_features, sentence_features, word_features
from .phonemes import pronunciations, sounds

FRAME_MS = 20
MARGIN_MS = 200  # word times from speech recognition are approximate
GROUP_GAP_MS = 400  # words closer than this are aligned together
CHUNK_S = 20
FLOOR = -12.0


# The phoneme model knows many languages. For each English sound, these are other signs for the same sound, or
# for one that listeners accept in its place: the Mandarin twin, the American or British form, a softer ending.
TWINS = {
    "iː": "i i5 iɜ i1 iə5 ii.5 ᵻ", "i": "iː i5 iɜ i1 ɪ ᵻ", "ɪ": "i ᵻ i5 ei5 iɛ5 e ɪ5 ə y", "ᵻ": "ɪ i ə i5", "ɛ": "e æ ɛ5 iɛ5 ei5 ɛː ɛɹ", "eɪ": "ei5 eiɜ ei e eː e5 ɛɪ",
    "æ": "a a5 aɜ ɛ ai5 iɛ5 aː", "a": "æ a5 aɜ aː ai5", "ʌ": "ɐ ə a ɑ ɑ5 a5 ɑː ə5 əɜ ɔ", "ɐ": "ʌ ə a ɑ ɑ5 a5 ə5 əɜ", "ə": "ɐ ʌ ᵻ ɪ ɚ ə5 əɜ ə1 a ɛ ʊ", "ɚ": "ɜː ə ɜ oɜ ə5 əɜ ɹ əɹ",
    "ɜː": "ɚ ɜ ə əɜ ə5", "ɑː": "ɑ ɒ ɔ ɔː ɑ5 ɑɜ ɑu5 a aː o ʌ", "ɒ": "ɑː ɔ ɔː ɑ ɑ5 ɑu5 uo5 uoɜ o ʌ", "ɔː": "ɔ ɒ ɑː o oː ɑu5 ou5 o5 uo5 uoɜ ɔːɹ oːɹ ɑ", "ɔ": "ɔː ɒ ɑː o oː ɑu5 ou5 o5 ʌ ɑ5 ɑ",
    "ʊ": "u u5 uː uɜ ʊ5 ʉ ə", "uː": "u u5 uɜ ʊ ʉ ou5 y5 y", "aɪ": "ai5 aiɜ ai ai1 aː", "aʊ": "ɑu5 ɑuɜ au ɑu", "ɔɪ": "oi oi5 ɔi uɨ", "oʊ": "əʊ ou5 ouɜ o oː ou o5 ɔ", "əʊ": "oʊ ou5 ouɜ o oː ou o5 əɜ əu",
    "ɑːɹ": "ɑː ɑ ɑ5 ɑɜ aː", "ɔːɹ": "ɔː ɔ oːɹ oː o uoɜ uo5 ʊɹ", "ɛɹ": "eə ɛ ɛː eː ei5 iɛ5 æ", "eə": "ɛɹ ɛ ɛː eː ei5 iɛ5 æ", "ɪɹ": "iə ɪ i i5 iː ᵻ", "iə": "ɪɹ i ɪ i5 iː ə iɛ5 iɜ", "ʊɹ": "ʊə ɔːɹ oːɹ ɔː ʊ uː u5 ɚ", "ʊə": "ʊɹ ɔː ʊ uː u5 ə",
    "aɪɚ": "aɪə aɪ ai5 aiɜ", "aɪə": "aɪɚ aɪ ai5 aiɜ", "əl": "l ɔ o ʊ ə u5 uː ɑu5 ou5 ɫ ʌ", "n̩": "n ən ə",
    "p": "ph b pʰ", "b": "p", "t": "th ɾ ʔ d tʰ t̪ ts. tsh", "d": "t ɾ ts. t̪ ɗ", "k": "kh ɡ kʰ c", "ɡ": "k", "ɾ": "t d ɹ ð l r", "ʔ": "t d k", "f": "fʲ", "v": "ʋ β w", "ð": "d̪ z d l θ", "θ": "t̪",
    "s": "ɕ s. z sʲ", "z": "s s. zʲ dz ts", "ʃ": "ɕ s. ʂ sch", "ʒ": "ʃ s. ʐ ɕ ʑ", "tʃ": "tɕ tɕh ts.h tʂ ts. tʃʲ", "dʒ": "tɕ ts. ʒ dʑ dʐ tʃ", "h": "x χ ħ ç", "m": "mʲ", "n": "nʲ ɲ ŋ", "ŋ": "n ɡ", "l": "ɫ lʲ ɭ", "ɹ": "r ɻ s.. ɚ ʐ ɾ", "w": "ʋ u uː", "j": "i i5 iː ʝ",
}  # fmt: skip


def look(logp: np.ndarray, at: tuple[int, int]) -> np.ndarray:
    """What a moment of speech looks like to the model: how likely each sign was, on average."""
    return np.maximum(logp[at[0] : at[1]], -15).mean(axis=0) / 15


def align(logp: np.ndarray, tokens: list[int], blank: int) -> list[tuple[int, int]] | None:
    """Best frame span of each token (CTC Viterbi), or None if the audio is too short."""
    frames, states = len(logp), 2 * len(tokens) + 1
    labels = [blank if s % 2 == 0 else tokens[s // 2] for s in range(states)]
    emit = logp[:, labels]
    score = np.full(states, -np.inf)
    score[0], score[1] = emit[0, 0], emit[0, 1]
    back = np.zeros((frames, states), dtype=np.int8)
    can_skip = np.array([s >= 2 and s % 2 == 1 and labels[s] != labels[s - 2] for s in range(states)])
    for t in range(1, frames):
        step = np.concatenate(([-np.inf], score[:-1]))
        skip = np.where(can_skip, np.concatenate(([-np.inf, -np.inf], score[:-2])), -np.inf)
        options = np.stack((score, step, skip))
        back[t] = options.argmax(axis=0)
        score = options.max(axis=0) + emit[t]
    state = states - 1 if score[-1] >= score[-2] else states - 2
    if not np.isfinite(score[state]):
        return None
    spans: dict[int, list[int]] = {}
    for t in range(frames - 1, -1, -1):
        if state % 2:
            spans.setdefault(state // 2, [t, t])[0] = t
        state -= int(back[t, state])  # a plain int: int8 overflows past 127
    return [tuple(spans[i]) for i in range(len(tokens))]


class Pronouncer:
    def __init__(self, folder: Path, threads: int = 4, model: PronModel | None = None):
        options = ort.SessionOptions()
        options.intra_op_num_threads = threads
        self._session = ort.InferenceSession(folder / "model.onnx", options, providers=["CPUExecutionProvider"])
        self._input = self._session.get_inputs()[0].name
        self._scorer = Scorer(folder / "vocab.json", model or PronModel.load())

    def posteriors(self, pcm: bytes) -> np.ndarray:
        """Log-probabilities of every sound, one row per 20 ms."""
        audio = np.frombuffer(pcm[: len(pcm) // 2 * 2], dtype="<i2").astype(np.float32) / 32768
        rows = []
        size = CHUNK_S * SAMPLE_RATE
        for start in range(0, len(audio), size):
            chunk = audio[start : start + size]
            wanted = round(len(chunk) / SAMPLE_RATE * 1000 / FRAME_MS)
            if len(chunk) < 400:
                break
            chunk = (chunk - chunk.mean()) / np.sqrt(chunk.var() + 1e-7)
            logits = self._session.run(None, {self._input: chunk[None]})[0][0].astype(np.float64)
            logits -= logits.max(axis=1, keepdims=True)
            logp = logits - np.log(np.exp(logits).sum(axis=1, keepdims=True))
            rows.append(logp[np.minimum(np.arange(wanted), len(logp) - 1)])
        return np.concatenate(rows) if rows else np.zeros((0, 0))

    def score(self, pcm: bytes, words: list[Word]) -> PronResult:
        try:
            return self._scorer.score(self.posteriors(pcm), words)
        except Exception as error:
            raise EngineError("engine_failed") from error

    def score_text(self, pcm: bytes, words: list[str]) -> PronResult:
        """A sentence that was read aloud, so that its words are known."""
        try:
            return self._scorer.score_text(self.posteriors(pcm), words)
        except Exception as error:
            raise EngineError("engine_failed") from error

    def moment(self, pcm: bytes, words: list[str], at: int, variety: str) -> np.ndarray | None:
        try:
            return self._scorer.moment(self.posteriors(pcm), words, at, variety)
        except Exception as error:
            raise EngineError("engine_failed") from error


class Scorer:
    """Turns sound probabilities and a transcript into scores. Needs no neural network."""

    def __init__(self, vocab: Path, model: PronModel):
        self._vocab: dict[str, int] = json.loads(vocab.read_text(encoding="utf-8"))
        self._names = {i: s for s, i in self._vocab.items()}
        self._blank = self._vocab["<pad>"]
        self._special = [i for s, i in self._vocab.items() if s.startswith("<")]
        self._model = model
        self._same = {t: [t] + [self._vocab[x] for x in TWINS.get(s, "").split() if x in self._vocab] for s, t in self._vocab.items()}

    def _closeness(self, speech: np.ndarray, token: int) -> tuple[float, str]:
        """How far the best rival is ahead of the expected sound or its twins, and what that rival was."""
        same = self._same[token]
        others = speech.copy()
        others[:, same] = -np.inf
        ahead = np.logaddexp.reduce(speech[:, same], axis=1) - others.max(axis=1)
        at = int(ahead.argmax())
        return max(FLOOR, min(0.0, float(ahead[at]))), self._names[int(others[at].argmax())]

    def score(self, logp: np.ndarray, words: list[Word]) -> PronResult:
        """Words with approximate times, as speech recognition gives them."""
        groups: list[list[Word]] = []
        for w in words:
            if groups and w.start_ms - groups[-1][-1].end_ms < GROUP_GAP_MS:
                groups[-1].append(w)
            else:
                groups.append([w])
        found = []
        for g in groups:
            a = max(0, (g[0].start_ms - MARGIN_MS) // FRAME_MS)
            b = (g[-1].end_ms + MARGIN_MS) // FRAME_MS + 1
            found += self._group(logp[a:b], [w.text for w in g], a)
        return self._result(found, [w.confidence for w in words])

    def score_text(self, logp: np.ndarray, words: list[str]) -> PronResult:
        """A known sentence with no times."""
        return self._result(self._group(logp, words, 0))

    def moment(self, logp: np.ndarray, words: list[str], at: int, variety: str) -> np.ndarray | None:
        """What was heard where two words differ, such as the vowel of ship and sheep. Both words are laid
        over the recording, because nobody knows yet which one was said. at: the number of the sound."""
        seen = []
        for word in words:
            tokens = self._tokens(sounds(word, variety))
            spans = align(logp, tokens, self._blank)
            if spans and at < len(spans):
                seen.append(look(logp, (spans[at][0], spans[at][1] + 1)))
        return np.mean(seen, axis=0) if seen else None

    def _tokens(self, sounds: tuple[str, ...]) -> list[int]:
        return [self._vocab[s] for s in sounds if s in self._vocab]

    def _group(self, logp: np.ndarray, words: list[str], offset: int) -> list[tuple]:
        """(word, first frame, last frame, [ratios], [peaks], weakest sound, sounds) for each word."""
        ways = [(w, [t for p in pronunciations(w) if (t := self._tokens(p))]) for w in words]
        ways = [(w, options) for w, options in ways if options]
        first = [t for _, options in ways for t in options[0]]
        spans = align(logp, first, self._blank) if first and len(logp) else None
        if spans is None:
            return []
        places, i = [], 0
        for _, options in ways:
            part = spans[i : i + len(options[0])]
            places.append((part[0][0], part[-1][1]))
            i += len(options[0])

        speech = logp.copy()
        speech[:, self._special] = -np.inf
        rival = speech.max(axis=1)
        found = []
        for k, (word, options) in enumerate(ways):
            # A word may use everything between its neighbours, but none of their sounds.
            a = places[k - 1][1] + 1 if k else 0
            b = places[k + 1][0] if k + 1 < len(ways) else len(logp)
            best = None
            for tokens in options:
                inner = align(logp[a:b], tokens, self._blank) if b - a >= len(tokens) else None
                if inner is None:
                    continue
                at = [(a + s, a + e + 1) for s, e in inner]
                ratios = [max(FLOOR, float((logp[s:e, t] - rival[s:e]).max())) for (s, e), t in zip(at, tokens)]
                peaks = [max(FLOOR, float(logp[s:e, t].max())) for (s, e), t in zip(at, tokens)]
                if best is None or np.mean(ratios) > np.mean(best[3]):
                    weakest = self._names[tokens[int(np.argmin(ratios))]]
                    close = [self._closeness(speech[s:e], t) for (s, e), t in zip(at, tokens)]
                    each = tuple(PronSound(self._names[t], round(r, 2), h if r < 0 else self._names[t], (offset + s, offset + e)) for t, (r, h), (s, e) in zip(tokens, close, at))
                    best = (word, offset + at[0][0], offset + at[-1][1], ratios, peaks, weakest, each)
            found.append(best or (word, offset + places[k][0], offset + places[k][1] + 1, [FLOOR], [FLOOR], "", ()))
        return found

    def _result(self, found: list[tuple], confidence: list[float] | None = None) -> PronResult:
        if not found:
            return PronResult(None, [], {})
        words = [
            PronWord(w, a * FRAME_MS, b * FRAME_MS, self._model.word(word_features(r, p)), weakest, each)
            for w, a, b, r, p, weakest, each in found
        ]
        measured = sentence_features([(r, p) for _, _, _, r, p, _, _ in found])
        rule = self._model.sentence
        if confidence:
            measured |= confidence_features(confidence)
            rule = self._model.spoken or rule
        return PronResult(rule(measured), words, measured)
