import asyncio
import itertools
import math
import random
import struct

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app import pronounce as p
from app.engines.base import EngineError, PronResult, PronSound, PronWord
from app.engines.simulated import SimulatedEngines
from app.levels import gate_progress
from app.ledger import Entry
from app.main import create_app
from app.store import Store

ME = {"username": "lin_yu", "password": "a long password", "email": "lin@example.com"}
VOICE = b"\0\0" * 4000 + b"".join(struct.pack("<h", int(6000 * math.sin(i * 0.2))) for i in range(16000))
QUIET = b"\5\0\3\0" * 8000


@pytest.fixture
def app(tmp_path):
    return create_app(SimulatedEngines(), Store(tmp_path / "data"))


@pytest.fixture
def visitor(app):
    with TestClient(app, base_url="http://127.0.0.1:8750") as client:
        yield client


@pytest.fixture
def page(visitor):
    visitor.post("/api/auth/sign-up", json=ME)
    return visitor


def make(page, mode="words", **setting):
    reply = page.post("/api/pronunciation/sets", json={"mode": mode, "count": 5, "difficulty": "easy"} | setting)
    assert reply.status_code == 201, reply.text
    return reply.json()


def say(page, made, n=0, pcm=VOICE):
    return page.post(f"/api/pronunciation/sets/{made['id']}/{n}/voice", content=pcm)


# -- the material


@pytest.mark.parametrize("variety", ["us", "uk"])
def test_every_sound_has_plenty_of_words_that_contain_it(variety):
    for sound in p.guide():
        words = p.make_words(sound, "easy", variety, 20, random.Random(1), set())
        assert len(words) == 20, sound
        lexicon = p.lexicon(variety)
        assert all(p.places(sound, w["text"], lexicon[w["text"]].sounds, variety) for w in words)


def test_the_guide_is_whole_in_both_languages():
    for s in p.guide().values():
        assert all(len(both) == 2 and both[0] and any("\u4e00" <= c <= "\u9fff" for c in both[1]) for both in (s["how"], s["slip"]))
        assert s["sign"]["us"] and s["sign"]["uk"]


def test_a_pair_differs_in_one_sound():
    for variety in ("us", "uk"):
        words = p.lexicon(variety)
        for contrast in p.contrasts(variety):
            for a, b in p.pairs(*contrast, variety):
                x, y = words[a].sounds, words[b].sounds
                assert len(x) == len(y) and sum(i != j for i, j in zip(x, y)) == 1
    assert ("sheep", "ship") in p.pairs("ee", "ih", "uk")


def test_new_words_come_first_and_then_old_ones():
    rng, seen = random.Random(1), set()
    for _ in range(4):
        got = {w["text"] for w in p.make_words("zh", "easy", "uk", 5, rng, seen)}
        assert len(got) == 5 and not got & seen
        seen |= got
    everything = {e.word for e in p._words("zh", "uk")}
    assert len(p.make_words("zh", "easy", "uk", 5, rng, everything)) == 5


def test_stress_is_marked_before_the_syllable():
    words = p.lexicon("uk")
    marked = {w: p.ipa(words[w].sounds, "uk", words[w].stress) for w in ("computer", "photograph", "restrictions", "guitar", "banana") if w in words}
    assert marked["computer"] == "kəmˈpjuːtə" and marked["restrictions"] == "rɪˈstrɪkʃənz"


def test_stress_puzzles_cannot_be_guessed_by_always_choosing_the_first():
    many = p.make_stress("medium", "us", 20, random.Random(1), set())
    assert sum(i["answer"] == 0 for i in many) <= 12


def test_endings_are_real_endings():
    assert not any(p._ending(w, t) for w, t in (("news", "es"), ("shed", "ed"), ("need", "ed"), ("this", "es"), ("glass", "es")))
    assert all(p._ending(w, t) for w, t in (("books", "es"), ("planned", "ed"), ("studies", "es"), ("worked", "ed"), ("boxes", "es")))


def test_unkind_words_are_left_out():
    words = set(p.lexicon("us"))
    assert not words & {"kill", "sex", "bitch", "drug", "stupid", "gun", "suicide", "ass", "rape"}


def test_a_sentence_must_contain_the_sound_and_nothing_strange():
    good = "I think the thin path is south of here."
    assert p.usable(good, "th", "uk", 5, 12, 3) == good
    for bad in ("I like dogs very much today.", "Think of 3 thin things to thank.", "<b>Thin things think.</b>", None, "Think " * 30 + "."):
        assert p.usable(bad, "th", "uk", 5, 12, 2) is None


def test_own_text_is_cut_into_pieces_that_can_be_said():
    items = p.own_text("Hello there! " + "one two three four five " * 12)
    assert items[0]["text"] == "Hello there!" and all(len(i["text"].split()) <= 22 for i in items)
    assert p.own_text("你好 123 !!") == []


# -- feedback


def test_feedback_names_what_was_heard_instead():
    word = PronWord("think", 0, 300, 5, "θ", (PronSound("θ", -6, "s"), PronSound("ɪ", 0, "ɪ"), PronSound("ŋ", -2, "n"), PronSound("k", 0, "k")))
    told = p.feedback(PronResult(6, [word], {}), "uk", "th")
    th, ih, ng, _ = told["words"][0]["sounds"]
    assert (th["state"], th["heard"], th["target"]) == ("off", "s", True)
    assert (ih["state"], ih["heard"], ih["target"]) == ("good", None, False)
    assert (ng["state"], ng["heard"]) == ("close", "n")


def test_the_sound_in_practice_weighs_most():
    def score(th, k):
        word = PronWord("think", 0, 300, 8, "", (PronSound("θ", th, "s"), PronSound("ɪ", 0, "ɪ"), PronSound("ŋ", 0, "ŋ"), PronSound("k", k, "ɡ")))
        return p.feedback(PronResult(8, [word], {}), "uk", "th")["score"]

    assert score(-6, 0) < score(0, -6)


def test_silence_is_not_scored():
    assert not p.heard_something(QUIET) and not p.heard_something(b"") and p.heard_something(VOICE)


# -- the server


@pytest.mark.parametrize("mode", ["words", "say", "sentences", "twisters", "own", "mine"])
def test_a_spoken_set_from_start_to_points(page, mode):
    made = make(page, mode, text="I think it is time to thank the thin man. That is all." if mode == "own" else "")
    assert len(made["items"]) == (2 if mode == "own" else 5)
    assert page.get(f"/api/pronunciation/sets/{made['id']}/0/sound?slow=true").content[:4] == b"RIFF"
    assert say(page, made, pcm=QUIET).json() == {"heard": False}
    told = say(page, made).json()
    assert told["heard"] and not told["other"] and 0 <= told["score"] <= 100 and told["words"]
    for n in range(1, len(made["items"])):
        say(page, made, n)
    result = page.post(f"/api/pronunciation/sets/{made['id']}/finish").json()
    assert result["done"] == result["total"] and result["reward"]["why"] == "rushed"
    assert page.post(f"/api/pronunciation/sets/{made['id']}/finish").status_code == 404


@pytest.mark.parametrize("mode", ["hear", "stress"])
def test_the_answer_stays_on_the_server_and_the_first_choice_counts(page, mode):
    made = make(page, mode)
    assert all(not {"text", "answer"} & set(i) for i in made["items"]) if mode == "hear" else all("answer" not in i and "ipa" not in i for i in made["items"])
    url = f"/api/pronunciation/sets/{made['id']}/0/choice"
    first = page.post(url, json={"choice": 0}).json()
    page.post(url, json={"choice": first["answer"]})
    result = page.post(f"/api/pronunciation/sets/{made['id']}/finish").json()
    assert result["items"][0]["score"] == (100 if first["right"] else 0)
    assert say(page, make(page, mode)).status_code == 404


def test_hard_sounds_are_remembered_for_the_profile_only(app, page):
    for _ in range(3):
        made = make(page, "words", sound="th")
        for n in range(5):
            say(page, made, n)
    found = page.get("/api/pronunciation").json()
    assert found["hardest"][0] == "th" and next(s for s in found["sounds"] if s["id"] == "th")["share"] < 0.5
    assert page.get("/api/me/data").json()["sounds"]["th"]["tries"] >= 15
    page.post("/api/auth/sign-out")
    assert page.get("/api/pronunciation").json()["hardest"] == []


def test_a_visitor_has_a_minute_and_no_marks(app, visitor):
    now = [1_800_000_000.0]
    app.state.context.trials.clock = lambda: now[0]
    made = make(visitor, "words")
    assert made["trial"] == 60 and say(visitor, made).json()["heard"]
    assert visitor.post(f"/api/pronunciation/sets/{made['id']}/finish").status_code == 401
    now[0] += 75
    assert say(visitor, made).status_code == 401
    assert visitor.post("/api/pronunciation/sets", json={"mode": "words"}).json() == {"detail": "trial_over"}
    assert make(visitor, "hear")["trial"] == 60  # another kind has its own minute
    visitor.post("/api/auth/sign-up", json=ME)
    assert say(visitor, made, 1).status_code == 200  # the set goes on in the profile
    assert visitor.post(f"/api/pronunciation/sets/{made['id']}/finish").json()["done"] == 2


def test_nobody_reaches_the_set_of_someone_else(page):
    made = make(page)
    page.post("/api/auth/sign-out")
    page.post("/api/auth/sign-up", json=ME | {"username": "someone_else", "email": "b@example.com"})
    assert say(page, made).status_code == 404


def test_bad_settings_are_refused(page):
    for body in ({"mode": "words", "sound": "xx"}, {"mode": "own", "text": "你好"}, {"mode": "words", "count": 7}, {"mode": "own", "text": "a " * 400}):
        assert page.post("/api/pronunciation/sets", json=body).status_code == 422
    made = make(page)
    assert say(page, made, 99).status_code == 404 and say(page, made, pcm=b"\1\0" * 16000 * 41).status_code == 413


def test_without_a_language_model_sentences_still_come(page, app):
    async def broken(*_, **__):
        raise EngineError("llm_not_running")

    app.state.engines.json = broken
    for mode in ("sentences", "twisters"):
        made = make(page, mode, sound="sh")
        assert len(made["items"]) == 5 and p.with_sound(made["items"][0]["text"], "sh", "uk")

    short = []  # every sound fills a set of every size, also the rare ones
    for kind, variety, target, count in itertools.product(("sentences", "twisters"), ("us", "uk"), p.guide(), (5, 10, 20)):
        texts = [m["text"] for m in asyncio.run(p.Sentences().get(app.state.engines, kind, target, "easy", variety, count, random.Random(1), set()))]
        if len(set(texts)) != count or not p.with_sound(texts[0], target, variety):
            short.append((kind, variety, target, count, len(texts)))
    assert not short


def test_pronunciation_opens_no_level_gate():
    work = {"skill": "speaking", "quality": 1.0, "difficulty": "expert", "again": False}
    entries = [Entry("2026-12-29", "work", str(i), 10, work | {"kind": kind}) for i, kind in enumerate(("pronunciation", "exam"))]
    assert gate_progress(entries, 50)["speaking"] == 1


def test_a_word_is_only_judged_when_the_sound_was_clear():
    lines = p._lines()
    assert set(lines["pairs"]) >= {"l/n", "v/w", "ch/sh"} and sum(x["sure"] for x in lines["pairs"].values()) >= 20
    line = lines["pairs"]["v/w"]
    weights = np.array(line["weights"])
    clear = weights / (weights @ weights)  # moves the result by exactly one
    for side, sound in ((1.0, "v"), (-1.0, "w")):
        seen = clear * (side - line["bias"])
        assert ["w", "v"][p.which(["w", "v"], seen)] == sound == ["v", "w"][p.which(["v", "w"], seen)]
    assert p.which(["v", "w"], clear * (0.1 - line["bias"])) is None  # too close to call
    assert p.which(["v", "w"], None) is None
    unsure = next(k for k, x in lines["pairs"].items() if not x["sure"]).split("/")
    assert p.which(unsure, np.ones(len(weights))) is None  # a pair that cannot be told apart reliably


def test_in_say_the_difference_nothing_is_claimed_when_it_was_not_clear(page):
    told = say(page, make(page, "say")).json()
    assert told["understood"] is None and told["score"] > 60


def test_every_pair_of_words_differs_in_the_sound_it_is_about():
    for variety in ("us", "uk"):
        for item in p.make_pairs("", "expert", variety, 60, random.Random(3), set()):
            a, b = (p.lexicon(variety)[w].sounds for w in item["options"])
            assert len(a) == len(b) and sum(x != y for x, y in zip(a, b)) == 1
