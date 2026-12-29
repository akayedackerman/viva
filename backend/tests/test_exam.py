import random
import re

import pytest

from app.bank import load_topics, localise
from app.exam import build_exam

SEEDS = range(25)


def walk(exam, ms=20_000):
    steps = []
    while step := exam.current():
        steps.append(step)
        exam.complete(ms)
    return steps


def test_bank_is_complete():
    topics = load_topics("uk")
    assert len(topics) >= 12
    assert len({t.id for t in topics}) == len(topics)
    assert sum("china" in t.tags for t in topics) >= 4
    for t in topics:
        assert len(t.part1) == 4 and len(t.cue_points) == 3 and len(t.follow_ups) == 2 and len(t.part3) == 5
        assert all(q.endswith("?") or q.startswith(("Tell", "Describe")) for q in t.part1 + t.follow_ups + t.part3)


def test_no_question_is_repeated():
    questions = [q for t in load_topics("us") for q in t.part1 + t.follow_ups + t.part3]
    assert len(questions) == len(set(questions))


@pytest.mark.parametrize("variety, good, bad", [("uk", "favourite", "favorite"), ("us", "favorite", "favourite")])
def test_wording_follows_the_variety(variety, good, bad):
    text = " ".join(q for t in load_topics(variety) for q in [t.cue, t.cue_why, *t.part1, *t.cue_points, *t.follow_ups, *t.part3])
    assert good in text and bad not in text
    assert not re.search(r"[{}|]", text)


def test_localise():
    assert localise("my {favourite|favorite} {flat|apartment}", "us") == "my favorite apartment"


@pytest.mark.parametrize("seed", SEEDS)
def test_full_exam_order_and_timing(seed):
    steps = walk(build_exam("full", "uk", random.Random(seed)))
    parts = [s.part for s in steps]
    assert parts == sorted(parts) and set(parts) == {1, 2, 3}
    cue = next(s for s in steps if s.kind == "cue")
    assert (cue.prep_s, cue.max_s) == (60, 120)
    assert [s.kind for s in steps if s.part == 2] == ["cue", "follow_up", "follow_up"]
    assert len({s.topic for s in steps if s.part in (2, 3)}) == 1
    assert cue.topic not in {s.topic for s in steps if s.part == 1}


def test_no_new_question_once_the_part_is_out_of_time():
    exam = build_exam("part1", "us", random.Random(1))
    assert len(walk(exam, ms=100_000)) == 3  # 0 s, 100 s, 200 s, then 300 s is too late


def test_single_parts():
    for n in (1, 2, 3):
        assert {s.part for s in walk(build_exam(f"part{n}", "us", random.Random(0)))} == {n}


def test_current_does_not_move_until_the_answer_is_complete():
    exam = build_exam("part2", "uk", random.Random(0))
    assert exam.current() == exam.current()


def test_unknown_mode():
    with pytest.raises(ValueError):
        build_exam("part9", "uk", random.Random(0))
