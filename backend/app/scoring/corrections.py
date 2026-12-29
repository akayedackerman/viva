"""Turns corrected sentences into marks.

The language model sees numbered sentences and returns corrected ones. Code, not the
model, works out what changed and when it was said, so a quote can never be invented.
"""

from collections.abc import Callable
from dataclasses import dataclass
from difflib import SequenceMatcher

from .metrics import FILLERS, Answer, Word, normalise
from .rubric import RULES

SIMILAR = 0.6  # below this the model rewrote the sentence instead of correcting it
SURE = 0.8  # a sentence this close to the corrected one is the one that was meant
AROUND = 2  # unchanged words shown on each side of a change


@dataclass(frozen=True)
class Sentence:
    answer: int
    words: tuple[Word, ...]

    @property
    def text(self) -> str:
        return " ".join(w.text for w in self.words)


@dataclass(frozen=True)
class Change:
    quote: str
    better: str
    start_ms: int
    end_ms: int
    edits: tuple[tuple[str, str], ...] = ()  # (removed, added)


# "don't" and "do not" are both correct. Keys have no apostrophe, as in _content.
_SHORT = {"cant": "can not", "cannot": "can not", "wont": "will not", "im": "i am", "ive": "i have", "lets": "let us", "its": "it is"}
_SHORT |= {f"{v}nt": f"{v} not" for v in "do does did is are was were have has had would could should must need".split()}
_SHORT |= {f"{p}{s}": f"{p} {w}" for p in ("you", "we", "they") for s, w in (("re", "are"), ("ve", "have"))}
_SHORT |= {f"{p}ll": f"{p} will" for p in ("you", "they", "it")}
_SHORT |= {f"{p}s": f"{p} is" for p in ("he", "she", "that", "there", "what", "here")}


def _full(words: str) -> str:
    return " ".join(_SHORT.get(w, w) for w in words.split())


ARTICLES = {"a", "an", "the"}
PREPOSITIONS = set("about above across after against along among around as at before behind below between by during for from in into like of off on onto out over since through till to towards under until up with within without".split())


def rule_for(change: Change, suggested: object) -> str:
    """The kind of error. What the edit itself proves overrides the model's suggestion."""
    words = {w for edit in change.edits for part in edit for w in part.split()}
    if words <= ARTICLES:
        return "article"
    if all(not removed for removed, _ in change.edits):
        return "missing_word"
    if suggested == "missing_word" and all(removed for removed, _ in change.edits):
        return "word_choice" if len(change.edits) == 1 else "other"
    if suggested == "preposition" and not words & PREPOSITIONS:
        return "word_choice"
    return suggested if suggested in RULES else "other"


def meant(said: list[Sentence], n: object, corrected: str) -> int | None:
    """Which sentence was corrected. The model sometimes gives a wrong number, so the words decide."""

    def close(i: int) -> float:
        return SequenceMatcher(None, said[i].text.lower(), corrected.lower(), autojunk=False).ratio()

    if type(n) is int and 0 <= n < len(said) and close(n) >= SIMILAR:
        return n
    best = max(range(len(said)), key=close, default=None)
    return best if best is not None and close(best) >= SURE else None


def sentences(answers: list[Answer]) -> list[Sentence]:
    found = []
    for i, answer in enumerate(answers):
        current: list[Word] = []
        for word in answer.words:
            current.append(word)
            if word.text.rstrip("\"'”’").endswith((".", "?", "!")):
                found.append(Sentence(i, tuple(current)))
                current = []
        if current:
            found.append(Sentence(i, tuple(current)))
    return found


def _content(words: list[str]) -> list[tuple[str, int]]:
    """(plain word, position), without fillers and immediate repeats: those are about fluency."""
    kept: list[tuple[str, int]] = []
    for i, word in enumerate(words):
        plain = normalise(word)
        if plain and plain not in FILLERS and not (kept and kept[-1][0] == plain):
            kept.append((plain, i))
    return kept


def find_change(sentence: Sentence, corrected: str, same_sound: Callable[[str, str], bool]) -> Change | None:
    """The part that changed, or None when nothing a listener could hear was corrected."""
    after = corrected.split()
    a, b = _content([w.text for w in sentence.words]), _content(after)
    if not a or not b:
        return None
    x, y = [t for t, _ in a], [t for t, _ in b]
    if SequenceMatcher(None, " ".join(x), " ".join(y), autojunk=False).ratio() < SIMILAR:
        return None

    changes = []
    for kind, i, j, k, m in SequenceMatcher(None, x, y, autojunk=False).get_opcodes():
        before, now = " ".join(x[i:j]), " ".join(y[k:m])
        same = kind == "replace" and (same_sound(before, now) or _full(before) == _full(now))
        if kind != "equal" and not same:
            changes.append((i, j, k, m))
    if not changes:
        return None
    i, k = max(0, changes[0][0] - AROUND), max(0, changes[0][2] - AROUND)
    j, m = min(len(a), changes[-1][1] + AROUND), min(len(b), changes[-1][3] + AROUND)
    said = sentence.words[a[i][1] : a[j - 1][1] + 1]
    return Change(
        " ".join(w.text for w in said if normalise(w.text) not in FILLERS),
        " ".join(after[b[k][1] : b[m - 1][1] + 1]),
        said[0].start_ms,
        said[-1].end_ms,
        tuple((" ".join(x[i:j]), " ".join(y[k:m])) for i, j, k, m in changes),
    )
