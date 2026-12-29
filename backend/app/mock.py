"""Mock papers from the learner's own books, converted once into a private folder on this computer.

The folder is not part of Viva. Without it the mock section says that no books are installed."""

import json
import os
import re
from functools import lru_cache
from pathlib import Path

from .engines.factory import models_folder

SKILLS = ("listening", "reading", "writing", "speaking")
BOOKS, TESTS = range(1, 22), range(1, 5)
MINUTES = {"listening": 32, "reading": 60, "writing": 60, "speaking": 14}  # listening: the recording, then 2 minutes to check
_MEDIA = re.compile(r"(q\d{1,2}|w\d|[a-z]\w{0,20})\.webp|l[1-4]\.mp3")


class NoPaper(Exception):
    pass


def folder() -> Path:
    return Path(os.environ.get("VIVA_LIBRARY", models_folder() / "library"))


class Library:
    def __init__(self, root: Path | None = None):
        self.root = root or folder()

    @property
    def installed(self) -> bool:
        return (self.root / "index.json").is_file()

    def index(self) -> list[dict]:
        """Every book from 1 to 21, with ready or the reason why not for each paper."""
        found = {}
        if self.installed:
            found = {b["book"]: b["tests"] for b in json.loads((self.root / "index.json").read_text(encoding="utf-8"))}
        missing = dict.fromkeys(SKILLS, "no_book")
        return [{"book": b, "tests": [found.get(b, [missing] * 4)[t - 1] for t in TESTS]} for b in BOOKS]

    def ready(self, book: int, skill: str) -> list[int]:
        return [t for t in TESTS if self.index()[book - 1]["tests"][t - 1][skill] == "ready"]

    def media(self, book: int, test: int, name: str) -> Path:
        file = self.root / str(book) / str(test) / name
        if book not in BOOKS or test not in TESTS or not _MEDIA.fullmatch(name) or not file.is_file():
            raise NoPaper
        return file

    def load(self, book: int, test: int, name: str) -> dict:
        if book not in BOOKS or test not in TESTS or (name in SKILLS and test not in self.ready(book, name)):
            raise NoPaper
        return _read(self.root / str(book) / str(test) / f"{name}.json")

    def paper(self, book: int, skill: str, tests: list[int]) -> dict:
        """tests: which test each part comes from. [1] is Test 1 as printed. It holds no answers."""
        if skill in ("writing", "speaking"):
            paper = self.load(book, tests[0], skill)
            return {k: v for k, v in paper.items() if k != "issues"} | {"src": _src(book, tests[0])}
        count = len(self.load(book, tests[0], skill)["parts"])
        sources = tests * count if len(tests) == 1 else tests
        parts = [self.load(book, t, skill)["parts"][i] | {"n": i + 1, "test": t, "src": _src(book, t)} for i, t in enumerate(sources)]
        if [n for p in parts for g in p["groups"] for n in range(g["first"], g["last"] + 1)] != list(range(1, 41)):
            raise NoPaper
        return {"parts": parts}

    def mixed(self, book: int, skill: str, rng) -> list[int]:
        """Parts from different tests that still number 1 to 40."""
        ready = self.ready(book, skill)
        if skill in ("writing", "speaking") or len(ready) < 2:
            return [rng.choice(ready)]
        papers = {t: self.load(book, t, skill)["parts"] for t in ready}
        for _ in range(60):
            left, picked, following = [], [], 1
            for i in range(len(papers[ready[0]])):
                left = [t for t in ready if i < len(papers[t]) and papers[t][i]["groups"][0]["first"] == following]
                fresh = [t for t in left if t not in picked] or left
                if not fresh:
                    break
                picked.append(rng.choice(fresh))
                following = papers[picked[-1]][i]["groups"][-1]["last"] + 1
            if following == 41 and len(set(picked)) > 1:
                return picked
        return [rng.choice(ready)]

    def key(self, book: int, skill: str, tests: list[int]) -> dict[int, str | dict]:
        out: dict[int, str | dict] = {}
        for part in self.paper(book, skill, tests)["parts"]:
            answers = self.load(book, part["test"], "answers")[skill]
            for g in part["groups"]:
                out |= {n: answers[str(n)] for n in range(g["first"], g["last"] + 1)}
        return out


def _src(book: int, test: int) -> str:
    return f"/api/mock/media/{book}/{test}/"


@lru_cache(128)
def _read(file: Path) -> dict:
    return json.loads(file.read_text(encoding="utf-8"))


# Marking. As in the real test, spelling counts, capital letters do not.


_MONTHS = "january|february|march|april|may|june|july|august|september|october|november|december"


def _plain(text: str) -> str:
    text = text.lower().replace("’", "'").replace("‘", "'").replace("–", "-").replace("—", "-")
    text = re.sub(r"(?<=\d),(?=\d{3}\b)", "", text)
    text = re.sub(r"[\s-]+", " ", re.sub(r"[.,;:!?\"“”']+(?=\s|$)|(?<=\s)['\"“”]|^['\"“”]", " ", text)).strip()
    text = re.sub(r"^(a|an|the) (?=\S)", "", text)
    text = re.sub(rf"\b(\d{{1,2}})(?:st|nd|rd|th)?(?: of)? ({_MONTHS})\b", r"\1 \2", text)
    text = re.sub(rf"\b({_MONTHS}) (?:the )?(\d{{1,2}})(?:st|nd|rd|th)?(?!\d)", r"\2 \1", text)
    return re.sub(r"(?<=[£$€]) | (?=%)", "", re.sub(r" per ?cent\b", "%", text))


def accepted(answer: str) -> list[str]:
    """Every form that a printed answer allows: "(the) sea / ocean" is "the sea", "sea" and "ocean"."""
    answer = re.split(r"\s+(?:NOT|DO NOT ACCEPT)\b", answer)[0]
    answer = re.sub(r"\bACCEPT\b", "//", answer)
    answer, forms = re.sub(r"\s*\((of|and|the|a)\)\s*", r" (\1) ", answer), []
    for part in re.split(r"\s*//\s*|\s+/\s+|\s+OR\s+", answer):
        options = [part] if re.fullmatch(r"[\d./\s-]+(am|pm)?", part.strip()) else _slashes(part)
        for option in options:
            forms += [re.sub(r"\(([^)]*)\)", r"\1", option), re.sub(r"\([^)]*\)", " ", option)]
    return list(dict.fromkeys(f for f in map(_plain, forms) if f))


def _slashes(text: str) -> list[str]:
    """"movie/film" is two answers. "red car/bus" is "red car", "red bus" and "bus". "5th/new taste" is "5th taste" and "new taste"."""
    pieces = text.split("/")
    if len(pieces) == 1:
        return [text]
    first, last = pieces[0].split(), re.split(r"(?<=\w)(?=[\s-])", pieces[-1], maxsplit=1)
    if len(first) == 1 and len(last) == 2 and not pieces[-1].startswith(" "):
        return [*(p + last[1] for p in pieces[:-1]), pieces[-1]]
    return [*pieces, *(" ".join([*first[:-1], p.strip()]) for p in pieces[1:] if len(first) > 1)]


def right(given: str, answer: str) -> bool:
    given = _plain(given)
    if not given:
        return False
    forms = accepted(answer)
    return given in forms or given.replace(" ", "") in [f.replace(" ", "") for f in forms if re.search(r"\d", f) or " " in f]


def mark(key: dict[int, str | dict], given: dict[int, str]) -> list[dict]:
    """One row per question. Answers that may come in any order each count once."""
    rows, used = [], {}
    for n, answer in sorted(key.items()):
        said = str(given.get(n) or "").strip()[:200]
        if isinstance(answer, dict):
            taken = used.setdefault(answer["any"], set())
            found = next((i for i, option in enumerate(answer["opts"]) if i not in taken and right(said, option)), None)
            ok = found is not None
            taken.add(found)
            shown = " / ".join(answer["opts"])
        else:
            ok, shown = right(said, answer), re.sub(r"\s*//\s*", " / ", answer)
        rows.append({"n": n, "given": said, "answer": shown, "right": ok})
    return rows


# Published tables differ slightly from test to test, so these bands are approximate.
_TABLES = {
    "listening": (2, 4, 6, 8, 11, 13, 16, 18, 23, 26, 30, 32, 35, 37, 39),
    "reading": (2, 4, 6, 8, 10, 13, 15, 19, 23, 27, 30, 33, 35, 37, 39),
}


def band(skill: str, correct: int) -> float:
    """From 2 (2 right) to 9 (39 right) in half bands. Below that, 1 for any right answer."""
    steps = sum(correct >= need for need in _TABLES[skill])
    return 1.5 + steps / 2 if steps else float(correct > 0)
