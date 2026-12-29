import numpy as np

from app.engines.phonemes import pronunciations, sounds
from app.engines.base import PronResult
from app.engines.pron_model import Linear, PronModel
from app.engines.pronunciation import Scorer, align
from app.scoring.metrics import Word


def frames(path, tokens=5):
    logp = np.full((len(path), tokens), np.log(0.01))
    logp[np.arange(len(path)), path] = np.log(0.96)
    return logp


def test_align_finds_each_sound():
    assert align(frames([0, 1, 1, 0, 2, 0, 3, 3]), [1, 2, 3], blank=0) == [(1, 2), (4, 4), (6, 7)]


def test_align_repeated_sound_needs_a_gap():
    assert align(frames([1, 0, 1]), [1, 1], blank=0) == [(0, 0), (2, 2)]
    assert align(frames([1, 1]), [1, 1], blank=0) is None


def test_align_too_short():
    assert align(frames([1]), [1, 2, 3], blank=0) is None


def test_both_accents_are_accepted():
    assert sounds("tomato", "us") != sounds("tomato", "uk")
    assert len(pronunciations("tomato")) == len(pronunciations("schedule")) == 2
    assert len(pronunciations("yes")) == 1


def test_reduced_words_are_accepted():
    assert ("ə",) in pronunciations("are") and ("ə", "n") in pronunciations("And,")


def test_every_weak_form_is_known_to_the_model():
    from app.engines.phonemes import WEAK_FORMS

    known = set("ə ɐ n d ɚ z t b k f ɹ m h v ð i ɪ ʊ w j".split())
    assert {s for ways in WEAK_FORMS.values() for way in ways for s in way} <= known


MODEL = PronModel(Linear(10, {"log": 1}), Linear(10, {"log": 1}), 5)


def scorer(tmp_path):
    import json

    vocab = {s: i for i, s in enumerate(["<pad>", *sorted({*sounds("yes", "us"), *sounds("no", "us"), *sounds("no", "uk")})])}
    (tmp_path / "vocab.json").write_text(json.dumps(vocab), encoding="utf-8")
    return Scorer(tmp_path / "vocab.json", MODEL), vocab


def test_said_words_beat_unsaid_words(tmp_path):
    s, vocab = scorer(tmp_path)
    said = frames([0] + [i for x in sounds("yes", "us") for i in (vocab[x], 0)] + [0] * 6, len(vocab))
    times = lambda w: [Word(w, 0, len(said) * 20)]
    assert s.score(said, times("Yes.")).accuracy > 9.5
    assert s.score(said, times("no")).accuracy < 7


def test_nothing_to_score_is_none_not_zero(tmp_path):
    s, vocab = scorer(tmp_path)
    assert s.score(np.zeros((0, len(vocab))), []) == PronResult(None, [], {})
    assert s.score(frames([0], len(vocab)), [Word("yes", 0, 20)]).accuracy is None


def test_fit_recovers_a_known_rule():
    rng = np.random.default_rng(1)
    rows = [{"a": a, "b": b} for a, b in rng.normal(size=(500, 2))]
    line = Linear.fit(("a", "b"), rows, [5 + r["a"] - 0.5 * r["b"] for r in rows], ridge=0.001)
    assert abs(line({"a": 1, "b": 1}) - 5.5) < 0.05


def test_free_speech_uses_recogniser_confidence(tmp_path):
    s, vocab = scorer(tmp_path)
    s._model = PronModel(MODEL.sentence, MODEL.word, 5, Linear(0, {"sure": 10}))
    said = frames([0] + [i for x in sounds("yes", "us") for i in (vocab[x], 0)] + [0] * 6, len(vocab))
    assert s.score(said, [Word("yes", 0, len(said) * 20, 0.4)]).accuracy == 4
    assert s.score_text(said, ["yes"]).accuracy > 9.5


def test_a_two_minute_answer_can_be_scored(tmp_path):
    s, vocab = scorer(tmp_path)
    one = [i for x in sounds("yes", "us") for i in (vocab[x], 0)] + [0] * 10
    said = frames(one * 330, len(vocab))
    words = [Word("yes", k * len(one) * 20, (k + 1) * len(one) * 20 - 200) for k in range(330)]
    result = s.score(said, words)
    assert len(result.words) == 330 and result.accuracy > 9.5
    assert abs(result.words[329].start_ms - words[329].start_ms) <= 100
