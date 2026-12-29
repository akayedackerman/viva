"""Pronunciation practice: one sound at a time, with material that does not run out.

The words come from a list of common English words, and what they sound like is worked out here, so any sound
can be combined with any kind of exercise. New sentences come from the local language model. Nothing it
writes is used unless it really contains the sound."""

import asyncio
import json
import random
import re
import secrets
from contextlib import suppress
from dataclasses import dataclass
from datetime import date
from functools import cache, partial

import numpy as np

from .bank import DATA, localise
from .engines.base import EngineError, PronResult
from .engines.phonemes import sounds, stressed
from .engines.pronunciation import TWINS
from .own_ai import OwnAi
from .practice import SUBJECTS
from .progress import Progress
from .scoring.rubric import VARIETY_NAMES, _object
from .store import GUEST, Store

MODES = ("words", "hear", "say", "stress", "sentences", "twisters", "own", "mine")
SPOKEN = ("words", "say", "sentences", "twisters", "own", "mine")
SECONDS = {"words": 11, "hear": 8, "say": 11, "stress": 8, "sentences": 22, "twisters": 26, "own": 22, "mine": 15}
SIZES = (5, 10, 20)
LONGEST_OWN = 400
COMMON_TROUBLE = ("th", "v", "ae", "l", "dh", "er", "n", "z")  # for Chinese speakers, until we know more
# How sure the engine must be before the page says anything. Measured against experts in tools/evaluate_sounds.py.
CLOSE, OFF = -1.0, -4.0
_VOWELS = {"iː", "i", "ɪ", "ᵻ", "ɛ", "æ", "a", "ʌ", "ɐ", "ə", "ɚ", "ɜː", "ɑː", "ɒ", "ɔː", "ɔ", "ʊ", "uː", "eɪ", "aɪ", "ɔɪ", "aʊ", "oʊ", "əʊ", "ɑːɹ", "ɔːɹ", "ɛɹ", "eə", "ɪɹ", "ʊɹ", "ʊə", "aɪɚ", "aɪə", "əl", "n̩", "iə", "oːɹ"}
_TWO_BEATS = {"aɪɚ", "aɪə", "iə"}


@dataclass(frozen=True)
class Entry:
    word: str
    rank: int  # 0 is the most common word
    sounds: tuple[str, ...]
    beats: int  # syllables
    stress: int  # which syllable is stressed, from 0


@cache
def guide() -> dict[str, dict]:
    return {s["id"]: s for s in json.loads((DATA / "sounds.json").read_text(encoding="utf-8"))}


@cache
def lexicon(variety: str) -> dict[str, Entry]:
    words = (DATA / "words.txt").read_text(encoding="utf-8").split()
    out = {}
    for rank, (word, marked) in enumerate(zip(words, stressed(words, variety))):
        plain = tuple(s.strip("ˈˌ") for s in marked)
        vowels = [i for i, s in enumerate(plain) if s in _VOWELS]
        main = next((n for n, i in enumerate(vowels) if marked[i].startswith("ˈ")), 0)
        if vowels:
            out[word] = Entry(word, rank, plain, len(vowels), main)
    return out


@cache
def _by_token(variety: str) -> dict[str, str]:
    """Which sound of the guide a sign of the phoneme model belongs to."""
    out: dict[str, str] = {}
    for v in (variety, "us" if variety == "uk" else "uk"):
        for s in guide().values():
            for token in s[v]:
                out.setdefault(token, s["id"])
    for token in list(out):
        for twin in TWINS.get(token, "").split():
            out.setdefault(twin, out[token])
    return out


def places(target: str, word: str, heard: tuple[str, ...], variety: str) -> list[int]:
    """Where the sound, or the group of sounds, is in the word."""
    n = len(heard)
    if target in ("ed", "es"):
        return [n - 1] if _ending(word, target) and heard[-1] in ("t", "d", "s", "z") else []
    if target == "groups":
        runs, run = [], []
        for i, s in enumerate((*heard, "ə")):
            if s in _VOWELS:
                if len(run) >= 3 or (len(run) == 2 and (run[0] == 0 or run[-1] == n - 1)):
                    runs += run
                run = []
            else:
                run.append(i)
        return runs
    wanted = set(guide()[target][variety])
    return [i for i, s in enumerate(heard) if s in wanted]


@cache
def _known() -> frozenset[str]:
    return frozenset((DATA / "words.txt").read_text(encoding="utf-8").split())


NOT_ENDINGS = {"news", "species", "goods", "lens", "shed", "hers", "embed", "sacred", "hundred", "chaos", "perhaps", "series"}


def _ending(word: str, target: str) -> bool:
    """Books and worked, but not news and shed: something must be left without the ending."""
    if word in NOT_ENDINGS or word.endswith("eed" if target == "ed" else "ss"):
        return False
    stems = {word[:-1], word[:-2]} if target == "ed" or word.endswith("es") else {word[:-1]}
    if word.endswith(("ied", "ies")):
        stems.add(word[:-3] + "y")
    if target == "ed" and len(word) > 5 and word[-3] == word[-4]:
        stems.add(word[:-3])  # planned
    return word.endswith("ed" if target == "ed" else "s") and any(len(s) > 2 and s in _known() for s in stems)


def fits(entry: Entry, difficulty: str) -> bool:
    match difficulty:
        case "easy":
            return entry.rank < 2200 and entry.beats <= 2 and len(entry.word) <= 7
        case "medium":
            return entry.rank < 3800 and entry.beats <= 3
        case "hard":
            return entry.rank >= 900 and entry.beats in (2, 3, 4)
    return entry.rank >= 900 and entry.beats >= 3


@cache
def _words(target: str, variety: str) -> tuple[Entry, ...]:
    return tuple(e for e in lexicon(variety).values() if len(e.word) > 1 and places(target, e.word, e.sounds, variety))


@cache
def pairs(a: str, b: str, variety: str) -> tuple[tuple[str, str], ...]:
    """All pairs of words that differ in this one sound: ship and sheep. The most common first."""
    words = lexicon(variety)
    spelt: dict[tuple[str, ...], str] = {}
    for e in words.values():
        spelt.setdefault(e.sounds, e.word)
    out = []
    first, second = (set(guide()[x][variety]) for x in (a, b))
    for e in words.values():
        if spelt[e.sounds] != e.word:
            continue
        for i, s in enumerate(e.sounds):
            if s in first:
                other = next((spelt[k] for t in second if (k := (*e.sounds[:i], t, *e.sounds[i + 1 :])) in spelt), None)
                if other and other != e.word:
                    out.append((e.word, other))
                    break
    return tuple(sorted(set(out), key=lambda p: max(words[p[0]].rank, words[p[1]].rank)))


def contrasts(variety: str) -> list[tuple[str, str]]:
    found = {tuple(sorted((s["id"], v))) for s in guide().values() for v in s["versus"]}
    return sorted(c for c in found if len(pairs(*c, variety)) >= 3)


def _pick(rng: random.Random, all_: list, count: int, seen: set, key=lambda x: x) -> list:
    """Something new first. If everything was seen, the oldest set starts again."""
    fresh = [x for x in all_ if key(x) not in seen]
    rng.shuffle(fresh)
    if len(fresh) < count:
        old = [x for x in all_ if key(x) in seen]
        rng.shuffle(old)
        fresh += old
    return fresh[:count]


def ipa(heard: tuple[str, ...] | list[str], variety: str, stress: int | None = None) -> str:
    """The sounds as dictionaries write them."""
    own, mark = _by_token(variety), -1
    vowels = [i for i, s in enumerate(heard) if s in _VOWELS]
    if stress is not None and stress < len(vowels):
        mark = vowels[stress]
        before = vowels[stress - 1] if stress else -1
        # The syllable begins with as many consonants as an English word could.
        while mark - 1 > before and (not stress or _begins(heard[mark - 1 : vowels[stress]])):
            mark -= 1
    out = "".join(("ˈ" if i == mark else "") + sign(s, own.get(s), variety) for i, s in enumerate(heard))
    return out.replace("rr", "r")


_STARTS = {f"{a} {b}" for a, bs in {"p": "ɹ l j", "b": "ɹ l j", "t": "ɹ w j", "d": "ɹ w j", "k": "ɹ l w j", "ɡ": "ɹ l w", "f": "ɹ l j", "θ": "ɹ w", "ʃ": "ɹ", "s": "p t k m n l w f", "m": "j", "h": "j", "v": "j", "n": "j"}.items() for b in bs.split()}


def _begins(consonants) -> bool:
    if len(consonants) == 1:
        return consonants[0] != "ŋ"
    if len(consonants) == 3:
        return consonants[0] == "s" and consonants[1] in ("p", "t", "k") and f"{consonants[1]} {consonants[2]}" in _STARTS
    return len(consonants) == 2 and " ".join(consonants) in _STARTS


def sign(token: str, known: str | None, variety: str) -> str:
    special = {"i": "i", "ᵻ": "ɪ", "ɚ": "ər", "ɐ": "ə", "əl": "əl", "n̩": "ən", "ɾ": "t", "ʔ": "t", "ɔːɹ": "ɔːr", "aɪə": "aɪə", "aɪɚ": "aɪər", "ʊɹ": "ʊr", "ʊə": "ʊə", "iə": "ɪə", "ɔ": "ɔː"}
    return special.get(token) or (guide()[known]["sign"][variety] if known else token)


def make_words(target: str, difficulty: str, variety: str, count: int, rng: random.Random, seen: set) -> list[dict]:
    every = _words(target, variety)
    chosen = [e for e in every if fits(e, difficulty)]
    if len(chosen) < count * 3:  # a rare sound: the nearest words by how common they are
        chosen = sorted(every, key=lambda e: e.rank, reverse=difficulty in ("hard", "expert"))[: max(count * 3, 30)]
    return [{"text": e.word, "ipa": ipa(e.sounds, variety, e.stress if e.beats > 1 else None), "sound": target} for e in _pick(rng, chosen, count, seen, lambda e: e.word)]


def make_pairs(target: str, difficulty: str, variety: str, count: int, rng: random.Random, seen: set) -> list[dict]:
    """Two words and which of them is meant. Without a target, every contrast has its turn."""
    all_ = contrasts(variety)
    use = [c for c in all_ if target in c] or all_
    depth = {"easy": 14, "medium": 30, "hard": 70, "expert": 10_000}[difficulty]
    lots = [_pick(rng, [(p, c) for p in pairs(*c, variety)[:depth]], count, seen, lambda x: "/".join(x[0])) for c in use]
    rng.shuffle(lots)
    out: list[dict] = []
    while len(out) < count and any(lots):
        for lot in lots:
            if lot and len(out) < count:
                (a, b), c = lot.pop(0)
                answer = rng.randrange(2)
                out.append({"text": (a, b)[answer], "options": [a, b], "answer": answer, "sound": c[answer], "contrast": list(c)})
    rng.shuffle(out)
    return out


def make_stress(difficulty: str, variety: str, count: int, rng: random.Random, seen: set) -> list[dict]:
    beats = {"easy": (2,), "medium": (2, 3), "hard": (3, 4), "expert": (4, 5, 6)}[difficulty]
    deep = {"easy": 1800, "medium": 3500}.get(difficulty, 10_000)
    all_ = [e for e in lexicon(variety).values() if e.beats in beats and e.rank < deep and not set(e.sounds) & _TWO_BEATS]
    # Most English words are stressed at the beginning. Equal shares, so that guessing "first" does not work.
    lots = [_pick(rng, [e for e in all_ if e.stress == n], count, seen, lambda e: e.word) for n in range(max(beats))]
    out: list[Entry] = []
    while len(out) < count and any(lots):
        for lot in lots:
            if lot and len(out) < count:
                out.append(lot.pop(0))
    rng.shuffle(out)
    return [{"text": e.word, "beats": e.beats, "answer": e.stress, "ipa": ipa(e.sounds, variety, e.stress), "sound": None} for e in out]


# -- sentences ---------------------------------------------------------------------

# Old ones that everybody knows.
CLASSIC = """She sells seashells by the seashore.|Red lorry, yellow lorry, red lorry, yellow lorry.|Three free throws.|Six sticky skeletons.|Fresh fried fish, fish fresh fried.|
I saw Susie sitting in a shoeshine shop.|Peter Piper picked a peck of pickled peppers.|Fuzzy Wuzzy was a bear.|He threw three free throws.|A proper copper coffee pot.|How can a clam cram in a clean cream can?|
Which wristwatches are Swiss wristwatches?|Betty bought a bit of better butter.|The thirty-three thieves thought that they thrilled the throne.|A big black bug bit a big black bear.|Good blood, bad blood.|
Can you can a can as a canner can can a can?|Whether the weather is warm, whether the weather is hot, we have to put up with the weather.|Eleven benevolent elephants.|Rolling red wagons.|Four fine fresh fish for you.|
We surely shall see the sun shine soon.|Very well, very well, very well.|Wayne went to Wales to watch walruses.|Green glass globes glow greenly.|Toy boat, toy boat, toy boat.|Unique New York, unique New York.|
Truly rural, truly rural.|Lesser leather never weathered wetter weather better.|Nine nice night nurses nursing nicely.""".replace("\n", "").split("|")
WRITE = """You write sentences for pronunciation practice. {variety} English, {language}.
Write {count} different {what} about everyday life; the subject can be {subject}. Each has {low} to {high} words and makes sense on its own.
Each uses at least {need} words with the sound /{sign}/, as in "{word}". Words with this sound: {examples}.
Plain words only: no names of real people, no numbers, no quotation marks. Reply with JSON only."""
SHAPE = {  # words, words with the sound, language
    "easy": (5, 8, 2, "very simple words (CEFR A1 to A2)"),
    "medium": (7, 11, 2, "simple everyday words (CEFR B1)"),
    "hard": (9, 15, 3, "natural, varied words (CEFR B2)"),
    "expert": (12, 20, 3, "precise, less common words (CEFR C1)"),
}


def _plain(text: str) -> list[str]:
    return re.findall(r"[a-z]+(?:'[a-z]+)?", text.lower().replace("’", "'"))


def with_sound(text: str, target: str, variety: str) -> int:
    """How many different words of the text have the sound."""
    return sum(bool(places(target, w, s, variety)) for w in set(_plain(text)) if (s := sounds(w, variety)))


def usable(text: object, target: str, variety: str, low: int, high: int, need: int) -> str | None:
    text = " ".join(text.split()) if isinstance(text, str) else ""
    if not re.fullmatch(r"[A-Za-z][A-Za-z,;:'’ \-]+[.?!]", text) or not low <= len(_plain(text)) <= high:
        return None
    return text if with_sound(text, target, variety) >= need else None


@cache
def _ready_made(variety: str) -> tuple[str, ...]:
    """Sentences from the app's own questions, for when there is no language model."""
    found: list[str] = []

    def walk(value) -> None:
        if isinstance(value, str):
            found.extend(re.split(r"(?<=[.?!]) ", localise(value, variety)))
        elif isinstance(value, dict):
            for key, inner in value.items():
                if key not in ("id", "tags", "icon"):
                    walk(inner)
        elif isinstance(value, list):
            for inner in value:
                walk(inner)

    for name in ("topics", "interviews", "listening"):
        walk(json.loads((DATA / f"{name}.json").read_text(encoding="utf-8")))
    good = (s for s in dict.fromkeys(found) if re.fullmatch(r"[A-Z][A-Za-z,;:'’ \-]+[.?!]", s) and 5 <= len(s.split()) <= 18)
    return tuple(good)


class Sentences:
    """Sentences for a sound. What is left over from one set waits for the next, so that it starts at once."""

    def __init__(self):
        self._left = {}

    def waiting(self, kind: str, target: str, difficulty: str, variety: str, seen: set) -> list[str]:
        return [s for s in self._left.get((kind, target, difficulty, variety), []) if s not in seen]

    async def write(self, llm, kind: str, target: str, difficulty: str, variety: str, count: int, rng: random.Random) -> None:
        low, high, need, language = SHAPE[difficulty]
        if kind == "twisters":
            low, high, need = low, high, need + 2
        words = [w["text"] for w in make_words(target, difficulty, variety, 14, rng, set())]
        entry = guide()[target]
        system = WRITE.format(
            variety=VARIETY_NAMES[variety], language=language, count=count, what="tongue twisters, playful and hard to say fast," if kind == "twisters" else "natural sentences",
            subject=rng.choice(SUBJECTS), low=low, high=high, need=need, sign=entry["sign"][variety].strip("-"), word=entry["word"], examples=", ".join(words),
        )  # fmt: skip
        schema = _object({"sentences": {"type": "array", "maxItems": count, "items": {"type": "string"}}})
        reply = await llm.json(system, "Write them now.", schema, 0.9)
        pool = self._left.setdefault((kind, target, difficulty, variety), [])
        for s in reply.get("sentences") if isinstance(reply.get("sentences"), list) else []:
            good = usable(s, target, variety, max(3, low - 2), high + 4, need)
            if good and good not in pool:
                pool.append(good)

    async def get(self, llm, kind: str, target: str, difficulty: str, variety: str, count: int, rng: random.Random, seen: set) -> list[dict]:
        for _ in range(3):
            if len(self.waiting(kind, target, difficulty, variety, seen)) >= count:
                break
            try:
                await self.write(llm, kind, target, difficulty, variety, count + 4, rng)
            except EngineError:
                break
        chosen = self.waiting(kind, target, difficulty, variety, seen)[:count]
        # no language model, or it had a bad day: a few sounds have too few classic twisters, so sentences with the sound follow
        for own in (CLASSIC, _ready_made(variety)) if kind == "twisters" else (_ready_made(variety),):
            some = sorted((s for s in own if s not in chosen and with_sound(s, target, variety)), key=lambda s: -with_sound(s, target, variety))
            chosen += _pick(rng, some[: max(12, count * 3)], count - len(chosen), seen)
        if len(chosen) < count:
            chosen += _pick(rng, [s for s in (*CLASSIC, *_ready_made(variety)) if s not in chosen], count - len(chosen), seen)
        pool = self._left.get((kind, target, difficulty, variety), [])
        self._left[(kind, target, difficulty, variety)] = [s for s in pool if s not in chosen]
        return [{"text": s, "sound": target} for s in chosen]


def own_text(text: str, sound: str | None = None) -> list[dict]:
    """The learner's own words, cut into pieces that can be said in one breath."""
    text = " ".join(re.sub(r"[^A-Za-z,;:.?!'’\- ]", " ", text[:LONGEST_OWN]).split())
    out: list[str] = []
    for sentence in re.split(r"(?<=[.?!;:]) ", text):
        words = sentence.split()
        while len(words) > 22:
            cut = next((i + 1 for i in range(20, 8, -1) if words[i].endswith(",")), 18)
            out.append(" ".join(words[:cut]))
            words = words[cut:]
        out.append(" ".join(words))
    return [{"text": s, "sound": sound} for s in out if _plain(s)]


# -- feedback ----------------------------------------------------------------------


def feedback(result: PronResult, variety: str, target: str | None) -> dict:
    """What the page shows: every word with a score, and every sound as good, close or off."""
    own, words = _by_token(variety), []
    for w in result.words:
        marked = []
        spots = places(target, _plain(w.text)[0] if _plain(w.text) else "", tuple(s.sound for s in w.sounds), variety) if target and w.sounds else []
        for i, s in enumerate(w.sounds):
            known, heard = own.get(s.sound), own.get(s.heard)
            state = "good" if s.ratio >= CLOSE else "close" if s.ratio >= OFF else "off"
            told = heard if state != "good" and heard and heard != known else None
            marked.append({"sign": sign(s.sound, known, variety), "sound": known, "state": state, "heard": told, "target": i in spots})
        words.append({"text": w.text, "score": round(w.score * 10), "sounds": marked})
    if not words:
        return {"score": None, "words": []}
    all_ = [s for w in words for s in w["sounds"]]
    worth = {"good": 1.0, "close": 0.7, "off": 0.2}
    share = sum(worth[s["state"]] for s in all_) / max(1, len(all_))
    aimed = [worth[s["state"]] for s in all_ if s["target"]]
    expert = sum(w["score"] for w in words) / len(words) / 100
    # The sound that is being practised counts as much as everything else together.
    score = 0.5 * (expert + share) / 2 + 0.5 * sum(aimed) / len(aimed) if aimed else (expert + share) / 2
    return {"score": round(100 * score), "words": words}


# -- what someone finds hard ---------------------------------------------------------


class Trouble:
    """How often each sound came out well, with recent tries counting most."""

    def __init__(self, store: Store):
        self._store = store
        with store.db() as db:
            db.execute("CREATE TABLE IF NOT EXISTS sounds (owner TEXT, sound TEXT, tries INTEGER, share REAL, PRIMARY KEY (owner, sound))")

    def add(self, owner: str, words: list[dict]) -> None:
        worth = {"good": 1.0, "close": 0.6, "off": 0.0}
        with self._store.db() as db:
            for sound in (s for w in words for s in w["sounds"] if s["sound"]):
                row = db.execute("SELECT tries, share FROM sounds WHERE owner = ? AND sound = ?", (owner, sound["sound"])).fetchone()
                tries, share = row or (0, 0.0)
                pace = max(0.08, 1 / (tries + 1))
                share += (worth[sound["state"]] - share) * pace
                db.execute("INSERT OR REPLACE INTO sounds VALUES (?, ?, ?, ?)", (owner, sound["sound"], tries + 1, share))

    def all(self, owner: str) -> dict[str, dict]:
        with self._store.db() as db:
            rows = db.execute("SELECT sound, tries, share FROM sounds WHERE owner = ?", (owner,)).fetchall()
        return {s: {"tries": n, "share": round(share, 2)} for s, n, share in rows}

    def forget(self, owner: str) -> None:
        with self._store.db() as db:
            db.execute("DELETE FROM sounds WHERE owner = ?", (owner,))

    def hardest(self, owner: str, count: int = 3) -> list[str]:
        """Sounds that were tried often enough to say something, the weakest first."""
        known = [(d["share"], s) for s, d in self.all(owner).items() if d["tries"] >= 5 and d["share"] < 0.93]
        return [s for _, s in sorted(known)][:count]


# -- sets ----------------------------------------------------------------------------


class NoSet(Exception):
    """The set, or the item in it, does not exist."""


@dataclass
class Set:
    id: str
    owner: str
    mode: str
    sound: str | None
    difficulty: str
    variety: str
    items: list[dict]
    activity: str
    results: dict[int, float]  # item -> 0 to 1; the best try when speaking, the only one when choosing


class Lab:
    """Makes the sets, listens, and keeps score."""

    def __init__(self, store: Store, progress: Progress, engines, ai: OwnAi, rng: random.Random | None = None):
        self._progress, self._engines, self._ai, self._rng = progress, engines, ai, rng or random.Random()
        self.trouble, self._sentences = Trouble(store), Sentences()
        self._sets: dict[str, Set] = {}
        self._seen: dict[str, dict[str, None]] = {}  # owner -> what they had lately, in order
        self._ahead: set[asyncio.Task] = set()

    def sounds(self, owner: str) -> list[dict]:
        """The guide, with how the learner does at each sound."""
        known = self.trouble.all(owner) if owner else {}
        return [s | {"tries": known.get(s["id"], {}).get("tries", 0), "share": known.get(s["id"], {}).get("share")} for s in guide().values()]

    def _aims(self, owner: str) -> list[str]:
        """The learner's hard sounds, or the ones that are hard for most Chinese speakers."""
        own = self.trouble.hardest(owner) if owner else []
        return (own + [s for s in COMMON_TROUBLE if s not in own])[:3]

    async def make(self, owner: str, mode: str, sound: str | None, difficulty: str, variety: str, count: int, text: str = "") -> Set:
        """Raises ValueError for settings that mean nothing."""
        if mode not in MODES or (sound is not None and sound not in guide()) or count not in SIZES:
            raise ValueError("unknown setting")
        rng, seen = self._rng, self._seen.setdefault(owner, {})
        target = sound or rng.choice(self._aims(owner))
        speaking = partial(self._sentences.get, self._ai.of(owner), difficulty=difficulty, variety=variety, rng=rng, seen=seen)
        match mode:
            case "own":
                items = own_text(text, sound)[:40]
                if not items:
                    raise ValueError("no words")
            case "stress":
                items = await asyncio.to_thread(make_stress, difficulty, variety, count, rng, seen)
            case "hear" | "say":
                items = await asyncio.to_thread(make_pairs, sound or "", difficulty, variety, count, rng, seen)
            case "words":
                items = await asyncio.to_thread(make_words, target, difficulty, variety, count, rng, seen)
            case "mine":
                items = []
                for i, aim in enumerate(self._aims(owner)):
                    share = count // 3 + (i < count % 3)
                    said = max(1, share // 3)
                    items += await asyncio.to_thread(make_words, aim, difficulty, variety, share - said, rng, seen) if share > said else []
                    items += await speaking("sentences", aim, count=said)
            case _:
                items = await speaking(mode, target, count=count)
        for item in items:
            key = "/".join(item["options"]) if "options" in item else item["text"]
            seen.pop(key, None)
            seen[key] = None
        while len(seen) > 600:
            seen.pop(next(iter(seen)))
        for item in items:
            item["who"] = rng.choice(("examiner", "guest"))
        minutes = sum(SECONDS["sentences" if len(i["text"].split()) > 1 else mode if mode != "own" else "words"] for i in items) / 60
        ref = f"pron-{mode}-{sound or 'any'}@{date.today()}"
        activity = self._progress.begin(owner, "speaking", "pronunciation", ref, difficulty, minutes)
        made = Set(secrets.token_urlsafe(12), owner, mode, sound, difficulty, variety, items, activity, {})
        self._sets[made.id] = made
        while len(self._sets) > 300:
            self._sets.pop(next(iter(self._sets)))
        return made

    def ahead(self, made: Set) -> None:
        """Writes sentences for the next set while the learner works on this one."""
        if made.mode not in ("sentences", "twisters") or self._ahead:
            return

        async def write() -> None:
            target = made.items[0]["sound"]
            if len(self._sentences.waiting(made.mode, target, made.difficulty, made.variety, self._seen.get(made.owner, {}))) < len(made.items):
                with suppress(EngineError):
                    await self._sentences.write(self._ai.of(made.owner), made.mode, target, made.difficulty, made.variety, len(made.items) + 4, self._rng)

        task = asyncio.create_task(write())
        self._ahead.add(task)
        task.add_done_callback(self._ahead.discard)

    def close(self) -> None:
        for task in self._ahead:
            task.cancel()

    def find(self, owner: str, set_id: str, number: int | None = None) -> Set:
        found = self._sets.get(set_id)
        if found and found.owner == GUEST != owner:  # signed in during the free minute
            found.owner = owner
            self._progress.hand_over(owner, found.activity)
        if not found or found.owner != owner or (number is not None and not 0 <= number < len(found.items)):
            raise NoSet
        return found

    @staticmethod
    def shown(made: Set) -> dict:
        """The set for the page. In a listening exercise, the answer stays here."""
        secret = {"hear": ("text", "answer", "sound"), "stress": ("answer", "ipa")}.get(made.mode, ())
        items = [{k: v for k, v in item.items() if k not in (*secret, "who")} for item in made.items]
        return {"id": made.id, "mode": made.mode, "sound": made.sound, "difficulty": made.difficulty, "variety": made.variety, "activity": made.activity, "items": items}

    async def voice(self, made: Set, number: int, slow: bool) -> bytes:
        item = made.items[number]
        speaker = await self._engines.speaker()
        return await asyncio.to_thread(speaker.say, item["text"], made.variety, item["who"], 0.65 if slow else 0.95)

    def choose(self, made: Set, number: int, choice: int) -> dict:
        """The first choice counts."""
        if made.mode not in ("hear", "stress"):
            raise NoSet
        item = made.items[number]
        right = choice == item["answer"]
        made.results.setdefault(number, float(right))
        return {"right": right, "answer": item["answer"], "text": item["text"], "ipa": item.get("ipa") or self._ipa(item["text"], made.variety)}

    @staticmethod
    def _ipa(word: str, variety: str) -> str:
        entry = lexicon(variety).get(word)
        return ipa(entry.sounds, variety, entry.stress if entry.beats > 1 else None) if entry else ""

    async def listen(self, made: Set, number: int, pcm: bytes) -> dict:
        if made.mode not in SPOKEN:
            raise NoSet
        item = made.items[number]
        if not heard_something(pcm):
            return {"heard": False}
        engine = await self._engines.pronouncer()
        words = item["text"].split()
        result = await asyncio.to_thread(engine.score_text, pcm, words)
        told = feedback(result, made.variety, item["sound"])
        marked = [s for w in told["words"] for s in w["sounds"]]
        off = sum(s["state"] == "off" for s in marked) / max(1, len(marked))
        # Something else was said. Measured: a sentence as written hardly ever looks like this, another one nearly always.
        if told["score"] is None or (len(marked) >= 5 and told["score"] < 74 and off >= 0.25):
            return {"heard": True, "other": True}
        out = {"heard": True, "other": False, **told}
        if made.mode == "say":
            a, b = (lexicon(made.variety)[w].sounds for w in item["options"])
            seen = await asyncio.to_thread(engine.moment, pcm, item["options"], next(i for i, (x, y) in enumerate(zip(a, b)) if x != y), made.variety)
            out["understood"] = said = which(item["contrast"], seen)
            if said is not None:
                out["score"] = max(out["score"], 60) if said == item["answer"] else min(out["score"], 45)
        if made.owner:
            self.trouble.add(made.owner, told["words"])
        made.results[number] = max(made.results.get(number, 0), worth(out["score"]))
        return out

    def finish(self, made: Set) -> dict:
        """The result of the whole set. A set counts once."""
        done, total = made.results, len(made.items)
        share = sum(done.values()) / total
        quality = share
        if made.mode == "hear":  # half of all guesses are right
            quality = max(0.0, (share - 0.5) * 2)
        elif made.mode == "stress":
            luck = sum(1 / i["beats"] for i in made.items) / total
            quality = max(0.0, (share - luck) / (1 - luck))
        title = made.sound and guide()[made.sound]["sign"][made.variety]
        reward = self._progress.finish(made.owner, made.activity, quality, len(done) / total, f"Pronunciation · {title or made.mode}") if done else None
        self._sets.pop(made.id, None)
        return {
            "score": round(100 * sum(done.values()) / len(done)) if done else None,
            "done": len(done),
            "total": total,
            "items": [{"text": item["text"], "score": round(100 * done[i]) if i in done else None} for i, item in enumerate(made.items)],
            "hardest": self.trouble.hardest(made.owner) if made.owner else [],
            "reward": reward,
        }


@cache
def _lines() -> dict:
    return json.loads((DATA / "contrasts.json").read_text(encoding="utf-8"))


def which(contrast: list[str], seen) -> int | None:
    """Which of two sounds was said, 0 or 1. None if it was not clear, or if this pair cannot be told apart
    reliably. Measured by tools/fit_contrasts.py: right 95 times out of 100 with speakers it had never heard."""
    order = sorted(contrast)
    line = _lines()["pairs"].get("/".join(order))
    if seen is None or not line or not line["sure"]:
        return None
    side = float(np.dot(line["weights"], seen)) + line["bias"]
    return None if abs(side) < _lines()["margin"] else contrast.index(order[0 if side > 0 else 1])


def worth(score: float) -> float:
    """Speech that an expert would call good is close to 95. Below 50 hardly anything was right."""
    return min(1.0, max(0.0, (score - 50) / 45))


def heard_something(pcm: bytes) -> bool:
    """Whether anyone spoke: at least a fifth of a second clearly above a quiet room."""
    sound = np.frombuffer(pcm[: len(pcm) // 2 * 2], dtype="<i2").astype(np.float32)
    frames = sound[: len(sound) // 320 * 320].reshape(-1, 320)
    if len(frames) < 10:
        return False
    loud = np.sqrt((frames**2).mean(axis=1))
    return int((loud > max(150.0, float(np.percentile(loud, 10)) * 1.5)).sum()) >= 10
