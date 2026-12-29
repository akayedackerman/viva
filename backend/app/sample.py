"""The example report. Its words are written by us; its bands are examples, not a grading."""

from functools import cache

from .analyse import Analysed
from .report import assemble
from .scoring import rubric
from .scoring.evidence import find_quote
from .scoring.grading import Criterion, Grading, Mark
from .scoring.metrics import Answer, Word

QUESTION = "Describe a market or small street you like to visit."
TALK = """I'd like to tell you about a street market I go to with my grandmother. It's in a place called, um, |2400 Qibao,
which is an old water town in Shanghai. We usually go there at the weekend, early in the morning. I have went there since
three years, so some of the sellers know my name. |500 They sell vegetables, fish, and all kinds of snacks, and there is one
old man who repairs shoes and tells jokes while he works. |700 Last month it was packed with people haggling over prices,
and we could hardly move. I like it because it feels alive. |1500 In a supermarket nobody talks to you, but here everybody have
a story. If I will move to another city, this is the place I'm going to miss the most."""
FIXES = [
    ("I have went there since three years,", "I have been going there for three years,", "tense"),
    ("here everybody have a story.", "here everybody has a story.", "agreement"),
    ("If I will move to another city,", "If I move to another city,", "conditional"),
]
GOOD = [("packed with people haggling over prices", "precise_word"), ("it feels alive", "natural_phrase")]


def _words() -> list[Word]:
    words, at = [], 300
    for token in TALK.split():
        if token.startswith("|"):
            at += int(token[1:])
            continue
        length = 130 + 42 * len(token)
        words.append(Word(token, at, at + length))
        at += length + (260 if token[-1] in ".," else 50)
    return words


def _envelope(words: list[Word], points: int = 160) -> tuple[float, ...]:
    total = words[-1].end_ms + 400
    line = []
    for i in range(points):
        at = i * total / points
        speaking = any(w.start_ms - 60 <= at <= w.end_ms + 60 for w in words)
        line.append(round(0.3 + 0.7 * abs((i * 0.618) % 1 - 0.5) * 2, 3) if speaking else 0.02)
    return tuple(line)


@cache
def sample_report(variety: str) -> dict:
    words = _words()
    answer = Answer(2, QUESTION, words, words[-1].end_ms + 400, _envelope(words))

    def mark(kind: str, quote: str, better: str, why: tuple[str, str]) -> Mark:
        return Mark(0, kind, quote, better, dict(zip(("en", "zh"), why)), *find_quote(quote, words))

    marks = [mark("fix", q, b, rubric.RULES[r]) for q, b, r in FIXES]
    marks += [mark("good", q, "", rubric.STRENGTHS[s]) for q, s in GOOD]
    bands = {"fluency": 6, "vocabulary": 7, "grammar": 6}
    steps = [
        {"en": "Retell this talk using “I've been going there for…” three times.", "zh": "重讲这段话，至少用三次 “I've been going there for…”。"},
        {"en": "When you lose a word, describe the thing instead of stopping.", "zh": "想不起单词时，换个说法描述它，不要停下来。"},
    ]
    grading = Grading({c: Criterion(b, comment=rubric.level(c, b)) for c, b in bands.items()}, marks, steps, corrections_checked=True)
    word = next(w for w in words if w.text.startswith("vegetables"))
    unclear = [{"answer": 0, "text": word.text, "start_ms": word.start_ms}]
    pronunciation = {"score": 7.6, "reason": None, "unclear": unclear}
    return assemble("part2", variety, [Analysed(answer, None)], grading, pronunciation, id="sample", sample=True)
