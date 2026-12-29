import asyncio
import random

import pytest

from app import practice
from app.engines.base import EngineError
from app.engines.simulated import SimulatedEngines
from app.practice import sound, split

TEXT = "The bridge opened in 1932. It was painted grey. Two hundred people walked across it, and a brass band played. Rain fell all day."
LINES = split(TEXT)


async def stage(*_, **__):
    pass


def test_a_gap_must_rest_on_words_that_are_really_there():
    good = {"s": 2, "sentence": "Music came from a ___ on the first day.", "answer": "brass band"}
    assert sound("gap", good, LINES)["answer"] == "brass band"
    assert sound("gap", good | {"s": 1}, LINES)["at"] == 2, "a neighbouring sentence is found"
    for bad in ({"answer": "jazz band"}, {"answer": "the"}, {"answer": "a brass band played"}, {"s": 99}, {"s": "2"}, {"sentence": "A brass band played ___ and ___ all day."}):
        assert sound("gap", good | bad, LINES) is None, bad
    forgotten = {"s": 0, "sentence": "The new bridge was opened in 1932 by the mayor.", "answer": "1932"}
    assert sound("gap", forgotten, LINES)["text"] == "The new bridge was opened in ___ by the mayor."


def test_a_choice_needs_four_different_options():
    good = {"s": 1, "question": "What colour was the bridge at first?", "options": ["A. grey", "red", "blue", "green"], "answer": 0}
    assert sound("choice", good, LINES)["options"][0] == "grey"
    for bad in ({"options": ["grey", "Grey", "blue", "green"]}, {"answer": 4}, {"answer": True}, {"options": ["grey", "red"]}, {"options": None}):
        assert sound("choice", good | bad, LINES) is None, bad


def test_a_question_the_model_cannot_answer_again_is_dropped():
    class Doubting(SimulatedEngines):
        async def json(self, system, user, schema, temperature=0.2):
            reply = await super().json(system, user, schema, temperature)
            for a in reply.get("answers", []):
                if a["answer"] == "storm":
                    a["answer"] = "flood"
            return reply

    made = asyncio.run(practice.reading(Doubting(), "easy", "short", "uk", random.Random(3), stage))
    assert "storm" not in made["key"].values() and len(made["key"]) >= 4


@pytest.mark.parametrize("skill, length", [("reading", "short"), ("reading", "medium"), ("listening", "short")])
def test_a_finished_exercise_is_complete_and_numbered(skill, length):
    made = asyncio.run(getattr(practice, skill)(SimulatedEngines(), "medium", length, "uk", random.Random(1), stage))
    numbers = [n for g in made["parts"][0]["groups"] for n in range(g["first"], g["last"] + 1)]
    assert numbers == list(range(1, len(made["key"]) + 1)) and set(made["proof"]) == set(made["key"])
    assert str(made["key"]) not in str(made["parts"])
    for g in made["parts"][0]["groups"]:
        if g["kind"] == "gap":
            assert [x for line in g["lines"] for x in line["t"] if isinstance(x, int)] == list(range(g["first"], g["last"] + 1))
        if g["kind"] == "choice":
            for item in g["items"]:
                letters = dict(item["options"])
                assert set(letters) == set("ABCD")


def test_nonsense_from_the_model_ends_in_an_error_and_not_in_a_bad_exercise():
    class Broken(SimulatedEngines):
        async def json(self, *_, **__):
            return {"title": 5, "paragraphs": ["x"], "questions": "no", "answers": None}

    with pytest.raises(EngineError, match="no_exercise"):
        asyncio.run(practice.reading(Broken(), "easy", "short", "uk", random.Random(), stage))


def test_charts_have_figures_for_every_name():
    for seed in range(60):
        c = practice.chart(random.Random(seed))
        assert len(c["rows"]) == len(c["names"]) >= 2 and all(len(r) == len(c["columns"]) for r in c["rows"])
        assert "{" not in c["about"] and all(v >= 0 for r in c["rows"] for v in r)


@pytest.mark.parametrize("kind", ["essay", "letter", "report"])
def test_writing_tasks(kind):
    made = asyncio.run(practice.writing(SimulatedEngines(), kind, "medium", 150, "uk", random.Random(2), stage))
    (task,) = made["tasks"]
    assert task["words"] == 150 and len(" ".join(task["text"]).split()) > 20 and ("chart" in task) == (kind == "report")
