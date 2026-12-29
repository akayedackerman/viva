"""Points, levels, ranks, streaks, achievements and goals. Plain rules on a list of entries, nothing stored here."""

import hashlib
from collections import Counter, defaultdict
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, timedelta

from .ledger import Entry

SKILLS = ("listening", "reading", "writing", "speaking")
DIFFICULTIES = ("easy", "medium", "hard", "expert")
WEIGHT = {"easy": 1.0, "medium": 1.25, "hard": 1.6, "expert": 2.0, "mock": 2.0}
PER_MINUTE = 8
RUSHED = 0.25  # finished in less than this share of the expected time
BLANK = 0.6  # answered less than this share of the questions
GUESSED = 0.35  # about what guessing gets on multiple choice
REPEAT = (1.0, 0.4, 0.1)  # the first, second and third time with the same material, then nothing
FULL_UNTIL, HALF_UNTIL, DAY_LIMIT = 700, 1200, 1500
TOP_LEVEL = 100
STREAK_XP = 50  # points earned in a day for it to count
SHIELD_EVERY, SHIELDS = 10, 2


def total_for(level: int) -> int:
    """All points needed to stand at a level."""
    return round(25 * (level - 1) ** 2.2)


def work_xp(minutes: float, expected: float, difficulty: str, quality: float, answered: float, times_before: int) -> tuple[int, str | None]:
    """Points for one finished piece of work, and the reason if there are none.
    minutes: active time the app itself counted. quality: 0-1."""
    if answered < BLANK:
        return 0, "blank"
    if minutes < expected * RUSHED:
        return 0, "rushed"
    if quality <= GUESSED:
        return 0, "low_score"
    if times_before >= len(REPEAT):
        return 0, "repeat"
    counted = min(minutes, expected * 1.25)
    return round(counted * PER_MINUTE * WEIGHT[difficulty] * quality**1.5 * REPEAT[times_before]), None


def within_day(earned: int, today_so_far: int) -> int:
    """The daily limit: full, then half, then a quarter, then nothing."""
    out = 0.0
    for upto, share in ((FULL_UNTIL, 1), (HALF_UNTIL, 0.5), (DAY_LIMIT, 0.25)):
        room = (upto - today_so_far - out) / share
        if room <= 0:
            continue
        used = min(earned, room)
        out += used * share
        earned -= used
        if earned <= 0:
            break
    return int(out)


# What a band is worth on the same 0-1 scale as marks out of 40.
_BANDS = ((0, 0), (4, 0.3), (5, 0.4), (6, 0.58), (7, 0.75), (8, 0.875), (9, 1))


def band_quality(band: float) -> float:
    for (b0, q0), (b1, q1) in zip(_BANDS, _BANDS[1:]):
        if band <= b1:
            return q0 + (q1 - q0) * (band - b0) / (b1 - b0)
    return 1


# Points alone do not open these levels. Good results in every skill are needed too:
# level -> results per skill, lowest quality, difficulties that count.
GATES = {
    50: (5, 0.70, ("hard", "expert", "mock")),
    80: (15, 0.80, ("hard", "expert", "mock")),
    100: (25, 0.85, ("expert", "mock")),
}


@dataclass(frozen=True)
class Rank:
    level: int
    name: tuple[str, str]
    icon: str  # also the name of its frame
    perk: str


RANKS = (
    Rank(1, ("Newcomer", "新手"), "seed", "start"),
    Rank(10, ("Explorer", "探索者"), "compass", "shield"),
    Rank(20, ("Conversationalist", "会话者"), "wave", "buddy_sky"),
    Rank(30, ("Storyteller", "讲述者"), "quill", "quest"),
    Rank(40, ("Communicator", "沟通者"), "bridge", "buddy_mint"),
    Rank(50, ("Debater", "辩手"), "spark", "shield"),
    Rank(60, ("Orator", "演说家"), "torch", "buddy_plum"),
    Rank(70, ("Scholar", "学者"), "owl", "quest"),
    Rank(80, ("Ambassador", "大使"), "globe", "buddy_ember"),
    Rank(90, ("Master", "大师"), "crown", "shield"),
    Rank(100, ("Legend", "传奇"), "dragon", "buddy_gold"),
)
FREE_ICONS = ("fox", "panda", "cat", "whale", "tiger", "rabbit", "penguin", "koala", "robot", "rocket", "leaf", "star")


def _whole(work: dict) -> bool:
    """Real exam work. Single words and sentences earn points, but they cannot open a level or a score award."""
    return work.get("kind") != "pronunciation"


def gate_progress(entries: list[Entry], level: int) -> dict[str, int]:
    need, lowest, counts = GATES[level]
    done = Counter(
        e.detail["skill"] for e in entries if e.kind == "work" and _whole(e.detail) and not e.detail.get("again") and e.detail["quality"] >= lowest and e.detail["difficulty"] in counts
    )
    return {s: min(need, done[s]) for s in SKILLS}


def level_of(entries: list[Entry]) -> int:
    xp, level = sum(e.xp for e in entries), 1
    while level < TOP_LEVEL and xp >= total_for(level + 1):
        if level + 1 in GATES and any(n < GATES[level + 1][0] for n in gate_progress(entries, level + 1).values()):
            break
        level += 1
    return level


def rank_of(level: int) -> Rank:
    return next(r for r in reversed(RANKS) if level >= r.level)


@dataclass
class Streak:
    days: int = 0
    best: int = 0
    shields: int = 0
    today: bool = False


def streak(entries: list[Entry], today: date, extra_shields: int = 0) -> Streak:
    """Days in a row with real work. A shield, earned every ten days, covers one missed day."""
    earned: dict[date, int] = defaultdict(int)
    for e in entries:
        if e.kind == "work":
            earned[date.fromisoformat(e.day)] += e.xp
    good = sorted(d for d, xp in earned.items() if xp >= STREAK_XP)
    s, last = Streak(), None
    for d in [*good, None]:
        missed = ((d or today) - last).days - 1 if last else 0
        if missed > 0:
            if missed <= s.shields:
                s.shields -= missed
            else:
                s.days = s.shields = 0
        if d is None:
            break
        s.days += 1
        if s.days % SHIELD_EVERY == 0:
            s.shields = min(SHIELDS + extra_shields, s.shields + 1)
        s.best, last = max(s.best, s.days), d
    s.today = last == today
    return s


@dataclass
class Facts:
    """Counts that achievements and goals look at."""

    work: list[dict] = field(default_factory=list)  # details, with day
    streak_best: int = 0
    level: int = 1
    minutes: int = 0  # all practice time
    words: int = 0  # words and corrections learned in the notebook

    def count(self, **want) -> int:
        lowest = want.pop("quality", 0)
        return sum(w["quality"] >= lowest and all(w.get(k) == v for k, v in want.items()) for w in self.work)

    def skills(self, difficulty: str | None = None) -> int:
        return len({w["skill"] for w in self.work if difficulty in (None, w["difficulty"])})


@dataclass(frozen=True)
class Achievement:
    id: str
    name: tuple[str, str]
    what: tuple[str, str]
    xp: int
    need: int
    have: Callable[[Facts], int]
    group: str


def _steps(group, id_, names, what, steps, have):
    return [Achievement(f"{id_}-{n}", name, tuple(w.replace("#", str(n)) for w in what), xp, n, have, group) for name, (n, xp) in zip(names, steps)]


ACHIEVEMENTS: tuple[Achievement, ...] = (
    Achievement("first", ("First steps", "第一步"), ("Finish your first piece of marked work", "完成第一次有评分的练习"), 20, 1, lambda f: len(f.work), "start"),
    Achievement("all-four", ("All four", "四项全能"), ("Finish work in all four skills", "听说读写各完成一次"), 60, 4, lambda f: f.skills(), "start"),
    Achievement("interview", ("Good first impression", "良好的第一印象"), ("Finish an interview", "完成一次面试练习"), 40, 1, lambda f: f.count(kind="interview"), "start"),
    Achievement("intro", ("Nice to meet you", "很高兴认识你"), ("Finish a self-introduction", "完成一次自我介绍"), 30, 1, lambda f: f.count(kind="introduction"), "start"),
    *_steps("streak", "streak", [("Warming up", "渐入状态"), ("One full week", "整整一周"), ("A month of days", "坚持一个月"), ("Hundred days", "百日坚持"), ("A whole year", "整整一年")],
            ("Practise # days in a row", "连续练习 # 天"), [(3, 30), (7, 80), (30, 400), (100, 1500), (365, 6000)], lambda f: f.streak_best),
    *_steps("time", "hours", [("Ten hours in", "十小时"), ("Fifty hours", "五十小时"), ("Two hundred hours", "两百小时"), ("Five hundred hours", "五百小时")],
            ("Practise for # hours in total", "累计练习 # 小时"), [(10, 100), (50, 500), (200, 2000), (500, 5000)], lambda f: f.minutes // 60),
    *[a for skill, en, zh in (("listening", "listening", "听力"), ("reading", "reading", "阅读"), ("writing", "writing", "写作"), ("speaking", "speaking", "口语"))
      for a in _steps(skill, skill, [(f"Ten in {en}", f"{zh}十次"), (f"Fifty in {en}", f"{zh}五十次"), (f"Two hundred in {en}", f"{zh}两百次")],
                      (f"Finish # pieces of {en} work", f"完成 # 次{zh}练习"), [(10, 80), (50, 400), (200, 1600)], lambda f, s=skill: sum(w["skill"] == s and _whole(w) for w in f.work))],
    *_steps("speaking", "sounds", [("Clear start", "清晰起步"), ("Clearer every day", "越来越清晰"), ("Crystal clear", "字正腔圆")],
            ("Finish # pronunciation sets", "完成 # 组发音练习"), [(5, 50), (50, 400), (200, 1500)], lambda f: f.count(kind="pronunciation")),
    *_steps("mock", "mock", [("Exam day", "考试日"), ("Ten papers", "十套试卷"), ("Fifty papers", "五十套试卷"), ("Every paper in sight", "百套试卷")],
            ("Finish # mock papers", "完成 # 份模拟试卷"), [(1, 60), (10, 300), (50, 1500), (100, 3000)], lambda f: f.count(difficulty="mock")),
    Achievement("full-mock", ("The whole exam", "完整考试"), ("Finish a mock paper in all four skills", "四个科目各完成一份模拟试卷"), 200, 4, lambda f: f.skills("mock"), "mock"),
    *_steps("score", "sharp", [("Sharp", "敏锐"), ("Very sharp", "非常敏锐"), ("Razor sharp", "锋利无比")],
            ("Score 85% or more on # hard, expert or mock papers", "在 # 份困难、专家或模拟试卷中得到 85% 以上"), [(1, 80), (20, 800), (100, 4000)],
            lambda f: sum(w["quality"] >= 0.85 and _whole(w) and not w.get("again") and w["difficulty"] in ("hard", "expert", "mock") for w in f.work)),
    Achievement("perfect", ("Not one mistake", "零失误"), ("Get everything right on a hard, expert or mock paper", "在困难、专家或模拟试卷中全部答对"), 300, 1,
                lambda f: sum(w["quality"] >= 1 and _whole(w) and not w.get("again") and w["difficulty"] in ("hard", "expert", "mock") for w in f.work), "score"),
    Achievement("improved", ("Better than before", "超越自己"), ("Beat your own first score by 20% in any skill", "任一科目比自己的首次成绩提高 20%"), 150, 20, lambda f: _improved(f), "score"),
    *_steps("notebook", "words", [("Twenty learned", "学会二十个"), ("Two hundred learned", "学会两百个"), ("A thousand learned", "学会一千个")],
            ("Learn # notebook cards by heart", "熟记 # 张笔记卡片"), [(20, 80), (200, 700), (1000, 3500)], lambda f: f.words),
)


def _improved(f: Facts) -> int:
    best = 0
    for skill in SKILLS:
        scores = [w["quality"] for w in f.work if w["skill"] == skill and _whole(w)]
        if scores:
            best = max(best, round((max(scores) - scores[0]) * 100))
    return best


@dataclass(frozen=True)
class Goal:
    id: str
    what: tuple[str, str]
    xp: int
    need: int
    have: Callable[[list[dict], int], int]  # work in the period, minutes in the period


_ZH = {"listening": "听力", "reading": "阅读", "writing": "写作", "speaking": "口语"}
DAILY = (
    Goal("minutes-20", ("Practise for 20 minutes", "练习 20 分钟"), 20, 20, lambda w, m: m),
    Goal("minutes-40", ("Practise for 40 minutes", "练习 40 分钟"), 35, 40, lambda w, m: m),
    *(Goal(s, (f"Finish one {s} exercise", f"完成一次{_ZH[s]}练习"), 20, 1, lambda w, m, s=s: sum(x["skill"] == s for x in w)) for s in SKILLS),
    Goal("two-skills", ("Practise two different skills", "练习两个不同科目"), 30, 2, lambda w, m: len({x["skill"] for x in w})),
    Goal("good-score", ("Score 80% or more on something new", "在新练习中得到 80% 以上"), 30, 1, lambda w, m: sum(x["quality"] >= 0.8 and _whole(x) for x in w)),
    Goal("harder", ("Finish something hard, expert or a mock", "完成一次困难、专家或模拟练习"), 35, 1, lambda w, m: sum(x["difficulty"] in ("hard", "expert", "mock") for x in w)),
)
WEEKLY = (
    Goal("minutes-150", ("Practise for 150 minutes", "练习 150 分钟"), 120, 150, lambda w, m: m),
    Goal("minutes-300", ("Practise for 300 minutes", "练习 300 分钟"), 220, 300, lambda w, m: m),
    Goal("days-5", ("Practise on 5 days", "练习 5 天"), 150, 5, lambda w, m: len({x["day"] for x in w})),
    Goal("all-four", ("Practise all four skills", "四个科目都练习"), 120, 4, lambda w, m: len({x["skill"] for x in w})),
    Goal("good-5", ("Score 80% or more five times", "五次得到 80% 以上"), 160, 5, lambda w, m: sum(x["quality"] >= 0.8 and _whole(x) for x in w)),
    Goal("mocks-2", ("Finish two mock papers", "完成两份模拟试卷"), 180, 2, lambda w, m: sum(x["difficulty"] == "mock" for x in w)),
    Goal("ten", ("Finish ten pieces of work", "完成十次练习"), 150, 10, lambda w, m: sum(map(_whole, w))),
)


def goals_for(owner: str, period: str, count: int) -> list[Goal]:
    """The same for one learner all day or all week. period: 2026-12-29, or 2026-W53."""
    pool = WEEKLY if "W" in period else DAILY
    ranked = sorted(pool, key=lambda g: hashlib.sha256(f"{owner}{period}{g.id}".encode()).digest())
    picked: list[Goal] = []
    for g in ranked:
        if not any(p.id.split("-")[0] == g.id.split("-")[0] for p in picked):
            picked.append(g)
    return picked[:count]


def week_of(day: date) -> str:
    year, week, _ = day.isocalendar()
    return f"{year}-W{week:02}"


def week_days(day: date) -> list[date]:
    start = day - timedelta(days=day.weekday())
    return [start + timedelta(days=i) for i in range(7)]
