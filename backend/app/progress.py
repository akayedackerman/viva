"""What a learner has done and earned. The page only reports that someone is there; everything else is worked out here."""

import json
import time
import uuid
from datetime import date, timedelta

from . import levels
from .ledger import Entry, Ledger
from .notebook import Notebook
from .store import GUEST, Store, now

BEAT_S = 30  # how often the page says someone is practising
LONGEST_GAP_S = 45
KINDS = ("practice", "mock", "exam", "interview", "introduction", "pronunciation")
PREFS = {
    "avatar": "fox",
    "title": 1,
    "buddy": "coral",
    "daily_minutes": 20,
    "target_band": None,
    "exam_date": None,
    "remind_minutes": 20,
    "reminders": True,
}
BUDDIES = {"coral": 1} | {r.perk[6:]: r.level for r in levels.RANKS if r.perk.startswith("buddy_")}


class NotAllowed(Exception):
    pass


class Progress:
    def __init__(self, store: Store, ledger: Ledger, notebook: Notebook, tick=time.monotonic):
        self._store, self._ledger, self._notebook, self._tick = store, ledger, notebook, tick
        self._last_beat: dict[str, float] = {}
        with store.db() as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS activities (id TEXT PRIMARY KEY, owner TEXT, skill TEXT, kind TEXT, ref TEXT, difficulty TEXT,"
                " expected REAL, started TEXT, active REAL NOT NULL DEFAULT 0, finished TEXT, quality REAL)"
            )
            db.execute("CREATE TABLE IF NOT EXISTS practice_time (owner TEXT, day TEXT, skill TEXT, seconds REAL, PRIMARY KEY (owner, day, skill))")
            db.execute("CREATE TABLE IF NOT EXISTS prefs (owner TEXT PRIMARY KEY, body TEXT)")

    # -- while practising ----------------------------------------------------

    def begin(self, owner: str, skill: str, kind: str, ref: str, difficulty: str, expected_minutes: float) -> str:
        """expected_minutes: how long the work takes, worked out from the material and never taken from the page."""
        assert skill in levels.SKILLS and kind in KINDS and difficulty in levels.WEIGHT
        activity = uuid.uuid4().hex
        with self._store.db() as db:
            row = (activity, owner, skill, kind, ref, difficulty, expected_minutes, now())
            db.execute("INSERT INTO activities (id, owner, skill, kind, ref, difficulty, expected, started) VALUES (?,?,?,?,?,?,?,?)", row)
        self._last_beat[owner] = self._tick()
        return activity

    def beat(self, owner: str, activity: str) -> dict:
        """Someone is practising now. Time counts once, however many windows are open, and never faster than the clock."""
        at = self._tick()
        gap = at - self._last_beat.get(owner, at)
        self._last_beat[owner] = at
        with self._store.db() as db:
            row = db.execute("SELECT skill FROM activities WHERE id = ? AND owner = ? AND finished IS NULL", (activity, owner)).fetchone()
            if row and 0 < gap <= LONGEST_GAP_S:
                db.execute("UPDATE activities SET active = active + ? WHERE id = ?", (gap, activity))
                db.execute(
                    "INSERT INTO practice_time VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET seconds = seconds + excluded.seconds",
                    (owner, self.day(owner).isoformat(), row[0], gap),
                )
        return {"today_minutes": self.minutes(owner, [self.day(owner)])}

    def finish(self, owner: str, activity: str, quality: float, answered: float = 1.0, title: str = "") -> dict | None:
        """Called by the marking code once the work is marked. quality and answered: 0-1. None for unknown or finished work."""
        self.beat(owner, activity)
        self._last_beat.pop(owner, None)
        with self._store.db() as db:
            query = "SELECT skill, kind, ref, difficulty, expected, active FROM activities WHERE id = ? AND owner = ? AND finished IS NULL"
            row = db.execute(query, (activity, owner)).fetchone()
            if not row:
                return None
            skill, kind, ref, difficulty, expected, active = row
            done = db.execute("SELECT ref FROM activities WHERE owner = ? AND skill = ? AND finished IS NOT NULL", (owner, skill)).fetchall()
            # A ref names its pieces, "16:1:0|16:3:1". The piece met most often decides.
            before = max(sum(piece in old.split("|") for (old,) in done) for piece in ref.split("|"))
            db.execute("UPDATE activities SET finished = ?, quality = ? WHERE id = ?", (now(), quality, activity))
        if owner == GUEST:
            return {"xp": 0, "why": "guest", "new": [], "level": None, "minutes": round(active / 60, 1)}
        entries, _ = self._ledger.read(owner)
        day, level = self._ledger.today(entries), levels.level_of(entries)
        earned, why = levels.work_xp(active / 60, expected, difficulty, quality, answered, before)
        xp = 0
        if earned:
            so_far = sum(e.xp for e in entries if e.kind == "work" and e.day == day.isoformat())
            xp = levels.within_day(earned, so_far)
            why = None if xp == earned else "daily_limit"
            detail = {"skill": skill, "kind": kind, "difficulty": difficulty, "quality": round(quality, 3), "title": title, "earned": earned, "again": before > 0}
            self._ledger.add(owner, [Entry(day.isoformat(), "work", activity, xp, detail)])
        new = self.settle(owner)
        after = levels.level_of(self._ledger.read(owner)[0])
        return {"xp": xp, "why": why, "new": new, "level": after, "level_up": after > level, "minutes": round(active / 60, 1)}

    # -- achievements and goals ------------------------------------------------

    def day(self, owner: str) -> date:
        return self._ledger.today(self._ledger.read(owner)[0]) if owner != GUEST else self._ledger.clock.now().date()

    def minutes(self, owner: str, days: list[date] | None = None) -> int:
        with self._store.db() as db:
            rows = db.execute("SELECT day, seconds FROM practice_time WHERE owner = ?", (owner,)).fetchall()
        wanted = {d.isoformat() for d in days} if days else None
        return int(sum(s for d, s in rows if wanted is None or d in wanted) // 60)

    def _facts(self, owner: str, entries: list[Entry], day: date) -> levels.Facts:
        return levels.Facts(
            work=[e.detail | {"day": e.day} for e in entries if e.kind == "work"],
            streak_best=levels.streak(entries, day, self._perks(entries, "shield")).best,
            level=levels.level_of(entries),
            minutes=self.minutes(owner),
            words=self._notebook.learned(owner),
        )

    @staticmethod
    def _perks(entries: list[Entry], perk: str) -> int:
        level = levels.level_of(entries)
        return sum(r.perk == perk and level >= r.level for r in levels.RANKS)

    def _goals(self, owner: str, entries: list[Entry], day: date) -> list[dict]:
        facts, out = self._facts(owner, entries, day), []
        done = {e.ref for e in entries if e.kind == "goal"}
        week = [d.isoformat() for d in levels.week_days(day)]
        for period, days, count in (
            (day.isoformat(), [day.isoformat()], 3 + min(1, self._perks(entries, "quest"))),
            (levels.week_of(day), week, 3 + max(0, self._perks(entries, "quest") - 1)),
        ):
            work, minutes = [w for w in facts.work if w["day"] in days], self.minutes(owner, [date.fromisoformat(d) for d in days])
            for g in levels.goals_for(owner, period, count):
                ref = f"{period}:{g.id}"
                have = g.need if ref in done else min(g.need, g.have(work, minutes))
                span = "week" if "W" in period else "day"
                out.append({"ref": ref, "span": span, "what": list(g.what), "xp": g.xp, "have": have, "need": g.need, "done": have >= g.need})
        return out

    def settle(self, owner: str) -> list[dict]:
        """Enters what has been reached since last time, once each."""
        if owner == GUEST:
            return []
        entries, _ = self._ledger.read(owner)
        day = self._ledger.today(entries)
        facts, had = self._facts(owner, entries, day), {(e.kind, e.ref) for e in entries}
        new, told = [], []
        for a in levels.ACHIEVEMENTS:
            if ("achievement", a.id) not in had and a.have(facts) >= a.need:
                new.append(Entry(day.isoformat(), "achievement", a.id, a.xp, {}))
                told.append({"kind": "achievement", "id": a.id, "name": list(a.name), "xp": a.xp})
        for g in self._goals(owner, entries, day):
            if g["done"] and ("goal", g["ref"]) not in had:
                new.append(Entry(day.isoformat(), "goal", g["ref"], g["xp"], {}))
                told.append({"kind": "goal", "id": g["ref"], "name": g["what"], "xp": g["xp"]})
        s = levels.streak(entries, day, self._perks(entries, "shield"))
        if s.today and ("streak", day.isoformat()) not in had:
            bonus = 2 * min(30, s.days)
            new.append(Entry(day.isoformat(), "streak", day.isoformat(), bonus, {"days": s.days}))
            told.append({"kind": "streak", "id": day.isoformat(), "name": [f"{s.days} days in a row", f"连续 {s.days} 天"], "xp": bonus})
        if new:
            self._ledger.add(owner, new)
        return told

    # -- what the page shows -----------------------------------------------------

    def prefs(self, owner: str) -> dict:
        with self._store.db() as db:
            row = db.execute("SELECT body FROM prefs WHERE owner = ?", (owner,)).fetchone()
        return PREFS | (json.loads(row[0]) if row else {})

    def set_prefs(self, owner: str, change: dict) -> dict:
        """Raises NotAllowed for an icon, title or colour that is not unlocked yet."""
        level = levels.level_of(self._ledger.read(owner)[0])
        icons = set(levels.FREE_ICONS) | {r.icon for r in levels.RANKS if level >= r.level}
        if (
            change.get("avatar", "fox") not in icons
            or change.get("title", 1) not in {r.level for r in levels.RANKS if level >= r.level}
            or BUDDIES.get(change.get("buddy", "coral"), 999) > level
        ):
            raise NotAllowed
        prefs = self.prefs(owner) | {k: v for k, v in change.items() if k in PREFS}
        with self._store.db() as db:
            db.execute("INSERT OR REPLACE INTO prefs VALUES (?, ?)", (owner, json.dumps(prefs)))
        return prefs

    def summary(self, owner: str) -> dict:
        self.settle(owner)
        entries, whole = self._ledger.read(owner)
        day = self._ledger.today(entries)
        level, xp = levels.level_of(entries), sum(e.xp for e in entries)
        rank, s = levels.rank_of(level), levels.streak(entries, day, self._perks(entries, "shield"))
        facts, had = self._facts(owner, entries, day), {e.ref: e.day for e in entries if e.kind == "achievement"}
        below, above = levels.total_for(level), levels.total_for(min(level + 1, levels.TOP_LEVEL))
        gate = next((g for g in levels.GATES if g > level), None)
        days = [day - timedelta(days=i) for i in range(83, -1, -1)]
        return {
            "guest": owner == GUEST,
            "whole": whole,
            "today": day.isoformat(),
            "xp": xp,
            "today_xp": sum(e.xp for e in entries if e.day == day.isoformat()),
            "level": level,
            "level_from": below,
            "level_to": above,
            "held": level + 1 in levels.GATES and xp >= above,
            "gate": gate and {"level": gate, "need": levels.GATES[gate][0], "quality": levels.GATES[gate][1], "done": levels.gate_progress(entries, gate)},
            "rank": _rank(rank),
            "ranks": [_rank(r) | {"open": level >= r.level, "xp": levels.total_for(r.level)} for r in levels.RANKS],
            "free_icons": levels.FREE_ICONS,
            "buddies": BUDDIES,
            "streak": vars(s),
            "goals": self._goals(owner, entries, day) if owner != GUEST else [],
            "achievements": [
                {"id": a.id, "group": a.group, "name": list(a.name), "what": list(a.what), "xp": a.xp, "need": a.need,
                 "have": min(a.need, a.have(facts)), "day": had.get(a.id)}
                for a in levels.ACHIEVEMENTS
            ],
            "minutes": {
                "today": self.minutes(owner, [day]),
                "week": self.minutes(owner, levels.week_days(day)),
                "all": facts.minutes,
                "days": self._per_day(owner, days),
            },
            "skills": self._per_skill(owner),
            "cards_due": self._notebook.due(owner, day),
            "prefs": self.prefs(owner),
        }

    def _per_day(self, owner: str, days: list[date]) -> list[dict]:
        with self._store.db() as db:
            rows = db.execute("SELECT day, skill, seconds FROM practice_time WHERE owner = ? AND day >= ?", (owner, days[0].isoformat())).fetchall()
        table: dict[str, dict] = {d.isoformat(): {} for d in days}
        for d, skill, seconds in rows:
            table.setdefault(d, {})[skill] = round(seconds / 60, 1)
        return [{"day": d, **by_skill} for d, by_skill in table.items()]

    def _per_skill(self, owner: str) -> dict[str, dict]:
        """Scores in order, with minutes, for the charts and for choosing what to suggest."""
        with self._store.db() as db:
            query = "SELECT skill, kind, difficulty, finished, quality FROM activities WHERE owner = ? AND finished IS NOT NULL AND kind != 'pronunciation' ORDER BY finished"
            rows = db.execute(query, (owner,)).fetchall()
            spent = dict(db.execute("SELECT skill, SUM(seconds) FROM practice_time WHERE owner = ? GROUP BY skill", (owner,)).fetchall())
        out = {s: {"minutes": int(spent.get(s, 0) // 60), "scores": []} for s in levels.SKILLS}
        for skill, kind, difficulty, finished, quality in rows:
            out[skill]["scores"].append({"at": finished, "kind": kind, "difficulty": difficulty, "quality": round(quality, 3)})
        for value in out.values():
            value["scores"] = value["scores"][-60:]
        return out

    def hand_over(self, owner: str, activity: str) -> None:
        """A visitor's spoken test goes on in the profile that signed in."""
        with self._store.db() as db:
            db.execute("UPDATE activities SET owner = ? WHERE owner = '' AND id = ?", (owner, activity))

    def adopt(self, owner: str) -> None:
        """What a guest did before signing up moves to the new profile. It earns no points."""
        with self._store.db() as db:
            for table in ("reports", "papers", "unfinished", "practice_time", "cards", "activities", "exercises"):
                db.execute(f"UPDATE OR IGNORE {table} SET owner = ? WHERE owner = ''", (owner,))

    def remove(self, owner: str) -> None:
        with self._store.db() as db:
            for table in ("reports", "papers", "unfinished", "practice_time", "cards", "activities", "exercises", "prefs", "ledger"):
                db.execute(f"DELETE FROM {table} WHERE owner = ?", (owner,))


def _rank(r: levels.Rank) -> dict:
    return {"level": r.level, "name": list(r.name), "icon": r.icon, "perk": r.perk}
