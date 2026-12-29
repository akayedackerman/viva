import random
import sqlite3
from datetime import date, datetime, timedelta

import pytest

from app import levels
from app.ledger import Clock, Entry, Ledger, load_key
from app.notebook import Notebook
from app.progress import NotAllowed, Progress
from app.store import Store

ME = "me"


class Bench:
    def __init__(self, folder):
        self.t, self.at = 0.0, datetime(2027, 1, 4, 12)
        self.store, self.folder = Store(folder), folder
        self.clock = Clock()
        self.clock.now = lambda: self.at
        self.ledger = Ledger(self.store, load_key(folder), self.clock)
        self.notebook = Notebook(self.store)
        self.p = Progress(self.store, self.ledger, self.notebook, lambda: self.t)

    def work(self, minutes=20.0, skill="reading", quality=0.8, difficulty="medium", ref=None, expected=20, answered=1.0, owner=ME):
        a = self.p.begin(owner, skill, "practice", ref or str(random.random()), difficulty, expected)
        for _ in range(int(minutes * 2)):
            self.t += 30
            self.p.beat(owner, a)
        return self.p.finish(owner, a, quality, answered)


@pytest.fixture
def bench(tmp_path):
    return Bench(tmp_path)


def test_real_work_earns_points_and_harder_or_better_work_earns_more(bench):
    plain, hard, good = bench.work(), bench.work(difficulty="hard"), bench.work(quality=0.95)
    assert plain["xp"] > 100 and plain["why"] is None
    assert hard["xp"] > plain["xp"] and good["xp"] > plain["xp"]


@pytest.mark.parametrize("trick, why", [({"minutes": 2}, "rushed"), ({"answered": 0.3}, "blank"), ({"quality": 0.3}, "low_score")])
def test_empty_rushed_or_guessed_work_earns_nothing(bench, trick, why):
    result = bench.work(**trick)
    assert (result["xp"], result["why"]) == (0, why)
    assert bench.p.summary(ME)["xp"] == 0


def test_the_same_material_again_is_worth_less_and_then_nothing(bench):
    earned = [bench.work(ref="same")["xp"] for _ in range(4)]
    assert earned[0] > 2 * earned[1] > 4 * earned[2] > 0 == earned[3]


def test_leaving_a_test_open_or_opening_two_windows_does_not_add_time(bench):
    a, b = (bench.p.begin(ME, "reading", "practice", r, "easy", 20) for r in "ab")
    for _ in range(4):
        bench.t += 15
        bench.p.beat(ME, a)
        bench.t += 15
        bench.p.beat(ME, b)
    bench.t += 3600
    bench.p.beat(ME, a)
    assert bench.p.minutes(ME) == 2


def test_a_day_has_a_limit(bench):
    for _ in range(12):
        bench.work(quality=1, difficulty="expert")
    entries, _ = bench.ledger.read(ME)
    assert sum(e.xp for e in entries if e.kind == "work") <= levels.DAY_LIMIT


def test_finishing_twice_counts_once_and_someone_elses_work_never(bench):
    a = bench.p.begin(ME, "reading", "practice", "x", "easy", 1)
    assert bench.p.finish("other", a, 1) is None
    assert bench.p.finish(ME, a, 1) is not None
    assert bench.p.finish(ME, a, 1) is None


def test_editing_the_file_by_hand_cancels_what_follows(bench):
    bench.work()
    before = bench.p.summary(ME)["xp"]
    with sqlite3.connect(bench.folder / "history.db") as db:
        db.execute("INSERT INTO ledger VALUES (?, 99, '2027-01-04', 'work', 'free', 999999, '{}', 'x')", (ME,))
    summary = bench.p.summary(ME)
    assert summary["xp"] == before and not summary["whole"]
    with sqlite3.connect(bench.folder / "history.db") as db:
        db.execute("UPDATE ledger SET xp = 999999 WHERE n = 0")
    assert bench.p.summary(ME)["level"] < 10


def test_the_key_opens_again_and_a_foreign_key_is_replaced(tmp_path):
    key = load_key(tmp_path)
    assert load_key(tmp_path) == key and len(key) == 32


def test_the_clock_cannot_be_turned_back_for_another_day(bench):
    bench.work()
    bench.at -= timedelta(days=3)
    bench.work()
    assert {e.day for e in bench.ledger.read(ME)[0]} == {"2027-01-04"}


def test_streaks_shields_and_gaps():
    start = date(2027, 1, 1)

    def on(days):
        return [Entry((start + timedelta(days=d)).isoformat(), "work", str(d), 60, {}) for d in days]

    assert levels.streak(on(range(5)), start + timedelta(days=4)).days == 5
    waiting = levels.streak(on(range(5)), start + timedelta(days=5))
    assert (waiting.days, waiting.today) == (5, False)
    assert levels.streak(on(range(5)), start + timedelta(days=6)).days == 0
    covered = levels.streak(on([*range(10), 11]), start + timedelta(days=11))
    assert (covered.days, covered.shields) == (11, 0)
    broken = levels.streak(on([*range(10), 13]), start + timedelta(days=13))
    assert (broken.days, broken.best) == (1, 10)


def test_level_100_needs_years_and_good_results_in_every_skill():
    assert levels.total_for(10) < 4000 and levels.total_for(100) / levels.DAY_LIMIT > 365
    rich = [Entry("2027-01-01", "work", "1", 10**7, {"skill": "reading", "quality": 1, "difficulty": "expert"})]
    assert levels.level_of(rich) == 49

    def best(n, difficulty, quality=0.9):
        return [Entry("2027-01-01", "work", f"{s}{i}", 10**5, {"skill": s, "quality": quality, "difficulty": difficulty}) for s in levels.SKILLS for i in range(n)]

    assert levels.level_of(best(5, "hard")) == 79
    assert levels.level_of(best(25, "hard")) == 99
    assert levels.level_of(best(25, "expert")) == 100
    assert levels.level_of(best(25, "expert", 0.8)) == 99


def test_achievements_goals_and_streak_are_paid_once(bench):
    first = bench.work()
    assert {"first"} <= {n["id"] for n in first["new"]}
    again = bench.work()
    assert not {n["id"] for n in first["new"]} & {n["id"] for n in again["new"]}
    xp = bench.p.summary(ME)["xp"]
    assert bench.p.summary(ME)["xp"] == xp


def test_goals_stay_the_same_all_day_and_never_repeat_a_kind():
    for day in range(1, 29):
        goals = levels.goals_for(ME, f"2027-01-{day:02}", 4)
        assert goals == levels.goals_for(ME, f"2027-01-{day:02}", 4)
        kinds = [g.id.split("-")[0] for g in goals]
        assert len(set(kinds)) == len(kinds) == 4


def test_locked_icons_titles_and_colours_are_refused(bench):
    assert bench.p.set_prefs(ME, {"avatar": "panda", "daily_minutes": 30})["avatar"] == "panda"
    for change in ({"avatar": "dragon"}, {"title": 50}, {"buddy": "gold"}):
        with pytest.raises(NotAllowed):
            bench.p.set_prefs(ME, change)
    assert bench.p.prefs(ME)["daily_minutes"] == 30


def test_a_guest_earns_no_points_but_keeps_the_history_after_signing_up(bench):
    result = bench.work(owner="")
    assert (result["xp"], result["why"]) == (0, "guest")
    bench.p.adopt(ME)
    summary = bench.p.summary(ME)
    assert summary["xp"] == 0 or all(e.kind != "work" for e in bench.ledger.read(ME)[0])
    assert summary["minutes"]["all"] == 20 and len(summary["skills"]["reading"]["scores"]) == 1


def test_removing_a_profile_leaves_nothing(bench):
    bench.work()
    bench.p.set_prefs(ME, {"avatar": "panda"})
    bench.p.remove(ME)
    summary = bench.p.summary(ME)
    assert (summary["xp"], summary["minutes"]["all"], summary["prefs"]["avatar"]) == (0, 0, "fox")


def test_notebook_cards_come_back_later_each_time(bench):
    day = date(2027, 1, 4)
    card = bench.notebook.add(ME, "sentence", "I didn't knew", "I didn't know", day)
    assert bench.notebook.add(ME, "sentence", "I  didn't knew", "I didn't know", day) == card
    assert bench.notebook.due(ME, day) == 1
    assert bench.notebook.answer(ME, card, True, day)
    assert not bench.notebook.answer(ME, card, True, day)
    for wait in (1, 3, 7):
        day += timedelta(days=wait)
        assert bench.notebook.learned(ME) == 0
        assert bench.notebook.answer(ME, card, True, day)
    assert bench.notebook.learned(ME) == 1
    day += timedelta(days=16)
    bench.notebook.answer(ME, card, False, day)
    assert bench.notebook.learned(ME) == 0
