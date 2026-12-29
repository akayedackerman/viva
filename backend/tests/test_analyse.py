import asyncio

import pytest

from app.analyse import analyse
from app.engines.base import EngineError, PronResult
from app.engines.phonemes import pronunciations, sounds
from app.scoring.metrics import Word

WORDS = [Word("Hello", 0, 400), Word("there.", 420, 800)]


class FakeEngines:
    def __init__(self, words=WORDS, hearing=None, pron=None):
        self.words, self.hearing, self.pron, self.heard = words, hearing, pron, None

    async def recogniser(self):
        if self.hearing:
            raise self.hearing
        return self

    async def pronouncer(self):
        if self.pron:
            raise self.pron
        return self

    def transcribe(self, pcm):
        self.heard = pcm
        return self.words

    def score(self, pcm, words):
        return PronResult(7.5, [], {})


def run(engines, pcm=b"\0\0" * 16000):
    return asyncio.run(analyse(engines, pcm, 1, "Hi?", max_s=2))


def test_words_and_pronunciation():
    result = run(FakeEngines())
    assert result.answer.text == "Hello there." and result.answer.duration_ms == 1000
    assert result.pronunciation.accuracy == 7.5


def test_a_failing_pronouncer_leaves_recognition_unaffected():
    result = run(FakeEngines(pron=EngineError("model_missing")))
    assert result.answer.text == "Hello there."
    assert result.pronunciation is None and result.pronunciation_problem == "model_missing"


def test_silence_has_no_pronunciation_score():
    result = run(FakeEngines(words=[]))
    assert result.pronunciation is None and result.pronunciation_problem is None


def test_audio_past_the_limit_is_cut():
    engines = FakeEngines()
    result = run(engines, b"\0\0" * 16000 * 9)
    assert len(engines.heard) == 2 * 16000 * 2 and result.answer.duration_ms == 2000


def test_failed_recognition_is_an_error_not_an_empty_answer():
    with pytest.raises(EngineError):
        run(FakeEngines(hearing=EngineError("engine_failed")))


@pytest.mark.parametrize("word", ["tomato", "schedule", "vitamin"])
def test_both_accents_are_accepted_whatever_the_setting(word):
    assert sounds(word, "us") != sounds(word, "uk")
    assert {sounds(word, "us"), sounds(word, "uk")} <= set(pronunciations(word))
