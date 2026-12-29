import asyncio
import json

import pytest

from app.writing import count_words, level_from, mark_task, own_words, total

TEXT = (
    "Many people thinks that cities are better. However, the countryside offers clean air and quiet streets."
    " I definately prefer it because my family live there and we can walk every day."
)


class FakeLlm:
    def __init__(self, bands=(6, 6, 7, 5)):
        self.bands, self.asked = bands, []

    async def json(self, system, user, schema):
        self.asked.append((system, user))
        if "corrections" in schema["properties"]:
            last = "I definitely prefer it because my family live there and we can walk every day."
            return {
                "corrections": [
                    {"n": 0, "corrected": "Many people think that cities are better.", "rule": "agreement"},
                    {"n": 2, "corrected": last, "rule": "other"},
                ]
            }
        if "next_steps" in schema["properties"]:
            good = [{"answer": 0, "quote": "clean air and quiet streets", "strength": "natural_phrase"}]
            return {"good": good, "next_steps": [{"en": "a", "zh": "b"}]}
        raise AssertionError("nothing else is asked as JSON")

    async def sure(self, system, user):
        self.looked = [*getattr(self, "looked", []), json.loads(user)]
        return getattr(self, "real", 0.9)

    async def lean(self, system, user):
        self.asked.append((system, user))
        names = {"fully": 0, "organisation": 1, "precision": 2, "accuracy": 3}
        return next((self.bands[i] for word, i in names.items() if word in user.rsplit("Give", 1)[1]), sum(self.bands) / 4)


async def stage(*_, **__):
    pass


def run(text=TEXT, need=30, llm=None, **extra):
    return asyncio.run(mark_task(llm or FakeLlm(), "City or country?", text, need, "uk", stage, **extra))


def test_marks_point_at_the_text_and_spelling_is_corrected():
    result = run()
    assert result["band"] == 6.5  # the model leans to 6.0, and it is stricter than an examiner
    assert sum(m["kind"] == "fix" for m in result["marks"]) == 2
    assert next(m["why"]["en"] for m in result["marks"] if "definitely" in m["better"]) == "Check the spelling of this word."
    for m in result["marks"]:
        assert TEXT[m["start_ms"] : m["end_ms"]].rstrip(".") == m["quote"].rstrip(".")


def test_a_short_text_cannot_get_a_high_task_band():
    high = FakeLlm((9, 9, 9, 9))
    assert run(need=250, llm=high)["criteria"]["task"]["band"] <= 5
    assert run("Too short.")["reason"] == "too_short"
    assert run("")["band"] == 0


def test_a_failing_model_gives_no_band():
    class Broken(FakeLlm):
        async def json(self, *_):
            raise RuntimeError

        lean = json

    result = run(llm=Broken())
    assert (result["band"], result["reason"]) == (None, "engine_failed")


def test_an_unseen_picture_is_admitted_to_the_model():
    llm = FakeLlm()
    run(llm=llm, picture=True)
    assert '"picture": true' in llm.asked[0][1]


def test_task_two_counts_twice():
    assert total([{"band": 5}, {"band": 7}]) == 6.5
    assert total([{"band": 6}]) == 6
    assert total([{"band": None}, {"band": 7}]) is None


def test_words_are_counted_like_a_reader_would():
    assert count_words("It's well-known - 20% of them, e.g. cats.") == 7


def test_copied_and_repeated_words_do_not_count():
    task = "Some people think that children should learn a language at primary school. Do you agree?"
    assert own_words(task, "Cats are nice. Cats are nice. Dogs are nice.") == 6
    assert own_words(task, task) < 6
    assert own_words(task, "I think that schools need more teachers.") == 7
    padded = run("I like the city because there are many things to do in it. " * 30, need=250)
    assert padded["reason"] == "too_short" and padded["own"] < 20 < padded["words"]


def test_text_that_is_not_english_gets_the_lowest_band():
    letters = " ".join(f"zq{i} wert yuiop" for i in range(100))
    assert run(letters, llm=FakeLlm((9, 9, 9, 9)))["band"] == 1


@pytest.mark.parametrize("leaning, length, low, high", [(7.65, 1.13, 8, 8.5), (6.5, 0.9, 5.5, 6.5), (4.6, 0.5, 3.5, 4.5), (3.8, 0.16, 1, 2.5), (3.1, 0.9, 2, 3.5)])
def test_the_scale_runs_from_very_weak_to_very_strong(leaning, length, low, high):
    assert low <= level_from(leaning, length) <= high


def test_the_criteria_average_to_the_overall_band():
    result = run(llm=FakeLlm((7, 6, 5, 5)))
    bands = [c["band"] for c in result["criteria"].values()]
    assert bands == sorted(bands, reverse=True) and abs(sum(bands) / 4 - result["band"]) <= 0.25
