import struct

from app.scoring.metrics import Answer, Word, enough_speech, envelope, long_pauses, measure


def say(text, gap=100, start=0, length=300):
    words, t = [], start
    for w in text.split():
        words.append(Word(w, t, t + length))
        t += length + gap
    return words


def answer(words, duration=None):
    return Answer(part=2, question="q", words=words, duration_ms=duration or (words[-1].end_ms if words else 0))


def test_one_long_pause():
    words = say("it is in") + say("Qibao town", start=3500)
    pauses = long_pauses(words)
    assert len(pauses) == 1
    assert pauses[0].length_ms == 3500 - words[2].end_ms


def test_short_gap_is_not_a_long_pause():
    assert long_pauses(say("one two three", gap=900)) == []


def test_fillers_and_repeats():
    m = measure([answer(say("Um, I I like uh the the market"))])
    assert m.fillers == 2
    assert m.repeats == 2
    assert m.words == 6  # I I like the the market: fillers are not counted as words


def test_that_that_is_not_a_repeat():
    assert measure([answer(say("I think that that is fine"))]).repeats == 0


def test_silence_is_safe():
    m = measure([answer([], duration=5000)])
    assert (m.words, m.wpm, m.mattr) == (0, 0, 0)


def test_wpm_uses_speaking_time_not_waiting_time():
    late = say("one two three four five", start=10_000, gap=200)
    assert measure([answer(late, duration=60_000)]).wpm == round(5 / ((late[-1].end_ms - 10_000) / 60_000))


def test_a_few_words_are_never_enough():
    m = measure([answer(say("I like it very much"))])
    assert not any(enough_speech(m, mode) for mode in ("full", "part1", "part2", "part3", "free"))


def test_vocabulary_range_does_not_fall_just_because_someone_talks_longer():
    text = "we walk along the river every single morning before breakfast because fresh air helps me think"
    short, long = measure([answer(say(text))]), measure([answer(say(" ".join([text] * 8)))])
    assert long.mattr > 0.25 and short.mattr >= long.mattr


def test_envelope():
    loud = struct.pack("<1600h", *([20000, -20000] * 800))
    assert envelope(b"\0" * 3200, 10) == [0.0] * 10
    shape = envelope(loud + b"\0" * 3200, 10)
    assert shape[0] == 1.0 and shape[-1] == 0.0
    assert len(envelope(loud + b"\1", 10)) == 10  # odd length
    assert envelope(b"", 10) == [0.0] * 10
