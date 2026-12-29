"""Stand-in engines for interface tests. The app shows a banner on every screen when they are used."""

import asyncio
import io
import json
import math
import re
import struct
import wave
from collections.abc import AsyncIterator

from ..scoring.metrics import Word
from .base import PronResult, PronSound, PronWord
from .phonemes import sounds

SAID = """I want to talk about a small street near my university. Um, there are many food shops there.
When I was in my first year I didn't knew anybody, and I met my best friend in one of this restaurants.
It is always packed with people haggling over prices. If I will leave the city, I think I will miss it a lot.""".split()


STORY = [
    "The village of Harrow Bay once depended on its small fishing fleet. In 1962 a storm destroyed the harbour wall and eleven boats.",
    "A teacher called Ruth Alder opened a weekend school in an empty boat shed. The council refused to lend her any money. Retired fishermen gave her their old tools.",
    "The first course attracted only six people. Within five years the school was teaching more than 200 visitors each summer.",
    "Some residents complained about noise and traffic. Today the school limits each course to twelve people. It gives free places to local teenagers.",
]
GAPS = [(1, "The harbour wall was lost in a ___.", "storm"), (2, "The school met in an old ___.", "boat shed"), (4, "She was given ___ by people who no longer worked.", "old tools"),
        (6, "In time the school taught over ___ people every summer.", "200"), (8, "There can be no more than ___ people on a course.", "twelve"), (0, "People here used to live from ___.", "fishing")]  # fmt: skip
JUDGED = [(3, "The council gave Ruth Alder a loan.", "FALSE"), (5, "Few people came to the first course.", "TRUE"), (7, "Most residents wanted the school to close.", "NOT GIVEN"), (9, "Local teenagers can study without paying.", "TRUE")]
CHOSEN = [
    (2, "What did Ruth Alder open?", ["a museum", "a weekend school", "a harbour café", "a boat shop"], 1),
    (7, "What did some residents dislike?", ["noise and traffic", "the new wall", "higher prices", "the old tools"], 0),
    (0, "What was the village known for at first?", ["its school", "its market", "its fishing boats", "its beach"], 2),
    (9, "Who receives free places?", ["retired fishermen", "visitors", "the council", "local teenagers"], 3),
]


def _exercise(asked: set[str], system: str) -> dict | None:
    """Fixed exercises, so that the practice pages can be tried without a language model."""
    if "paragraphs" in asked:
        more = max(1, (int(re.search(r"About (\d+) words", system)[1]) - 100) // 36)
        padding = " ".join(["The people there still talk about that time."] * more)
        return {"title": "The rope school of Harrow Bay", "paragraphs": [f"{p} {padding}" for p in STORY]}
    if "turns" in asked:
        return {"title": "A school by the sea", "turns": [s.strip() + "." for p in STORY for s in p.split(". ")] + ["That is a lovely story, thank you."] * 4}
    if "statement" in asked:
        return {"statement": "Many towns now ask visitors to pay a small tax for every night they stay.", "question": "Do the advantages of this outweigh the disadvantages?"}
    if {"task", "coherence"} <= asked:
        return {"task": 6, "coherence": 6, "vocabulary": 7, "grammar": 5}
    if "sentences" in asked:
        used = re.search(r"Words with this sound: (.*)\.", system)[1].split(", ")
        return {"sentences": [f"My friend said {a} and {b} and {c} again this morning." for a, b, c in zip(used, used[1:], used[2:])]}
    if "zh" in asked:
        return {"meaning": "a simulated meaning", "zh": "模拟释义", "example": "This is a simulated example."}
    return None


def _questions(user: str, item: dict) -> dict:
    shape = item.get("properties", {})
    if not shape:
        return {"questions": [f"What would you do on day {i} in this role?" for i in range(1, 7)]}
    lines = dict(re.findall(r"\[(\d+)\] ([^\[]+)", user))

    def at(words: str) -> int:
        return next((int(n) for n, line in lines.items() if words in line), 0)

    if "sentence" in shape:
        return {"questions": [{"s": at(a), "sentence": s, "answer": a} for _, s, a in GAPS]}
    if "statement" in shape:
        return {"questions": [{"s": i, "statement": s, "answer": a} for i, s, a in JUDGED]}
    return {"questions": [{"s": i, "question": q, "options": o, "answer": a} for i, q, o, a in CHOSEN]}


def _answers(user: str) -> dict:
    data = json.loads(user)
    known = {s: a for _, s, a in GAPS + JUDGED} | {q: "ABCD"[a] for _, q, _, a in CHOSEN}
    return {"answers": [{"n": q["n"], "answer": known.get(q["question"], "")} for q in data["questions"]]}


class SimulatedEngines:
    simulated = True

    def __init__(self):
        self.state = dict.fromkeys(("speaker", "recogniser", "pronouncer", "llm"), "ready")
        self.llm = self

    async def recogniser(self):
        return self

    pronouncer = speaker = recogniser

    async def warm_up(self) -> None:
        pass

    async def close(self) -> None:
        pass

    def transcribe(self, pcm: bytes) -> list[Word]:
        return [Word(w, i * 400 + (1800 if i > 24 else 0), i * 400 + 330 + (1800 if i > 24 else 0)) for i, w in enumerate(SAID)]

    def score(self, pcm: bytes, words: list[Word]) -> PronResult:
        return PronResult(7.4, [PronWord(w.text, w.start_ms, w.end_ms, 5 if w.text == "restaurants." else 9) for w in words], {})

    def score_text(self, pcm: bytes, words: list[str]) -> PronResult:
        """Everything is right except "th", said as s, and a soft r."""
        out = []
        for word in words:
            each = tuple(PronSound(s, -6.0 if s == "θ" else -2.0 if s == "ɹ" else 0.0, "s" if s == "θ" else "l" if s == "ɹ" else s) for s in sounds(word, "uk"))
            out.append(PronWord(word, 0, 300, 5 if any(s.ratio < -3 for s in each) else 9, "", each))
        return PronResult(8.0, out, {})

    def moment(self, pcm: bytes, words: list[str], at: int, variety: str):
        return None

    def say(self, text: str, variety: str, who: str = "examiner", speed: float = 0.95) -> bytes:
        """A soft hum for as long as the words would take, up to two seconds."""
        n = int(8000 * min(2.0, 0.12 * len(text.split())))
        wave_ = (int(2500 * math.sin(i * 0.17) * abs(math.sin(i * 0.0016))) for i in range(n))
        out = io.BytesIO()
        with wave.open(out, "wb") as f:
            f.setnchannels(1)
            f.setsampwidth(2)
            f.setframerate(8000)
            f.writeframes(b"".join(struct.pack("<h", v) for v in wave_))
        return out.getvalue()

    async def status(self) -> str:
        return "ready"

    async def pull(self) -> AsyncIterator[float]:
        for i in range(1, 6):
            await asyncio.sleep(0.05)
            yield i / 5

    async def text(self, messages: list[dict]) -> str:
        return "Why do you think that is?"

    async def lean(self, system: str, user: str) -> float:
        await asyncio.sleep(0.05)
        asked = user.rsplit("Give", 1)[-1]
        return 7.75 if "precision" in asked else 5.75 if "accuracy" in asked else 6.75

    async def sure(self, system: str, user: str) -> float:
        return 0.1 if '"question"' in user else 0.9

    async def json(self, system: str, user: str, schema: dict, temperature: float = 0.2) -> dict:
        await asyncio.sleep(0.15)
        asked = schema["properties"]
        if made := _exercise(set(asked), system):
            return made
        if "questions" in asked:
            return _questions(user, asked["questions"]["items"])
        if "advice" in asked:
            better = "I met my best friend in one of these restaurants, when I was in my first year."
            return {"answers": 4, "example": 3, "order": 4, "tone": 5, "advice": {"en": "This is simulated advice.", "zh": "这是模拟的建议。"}, "better": better}
        if "answers" in asked:
            return _answers(user)
        if "corrections" in schema["properties"]:
            fixed = "When I was in my first year I didn't know anybody, and I met my best friend in one of these restaurants."
            return {"corrections": [{"n": 2, "corrected": fixed, "rule": "verb_form"}]}
        if "next_steps" in schema["properties"]:
            return {
                "good": [{"answer": 0, "quote": "haggling over prices", "strength": "precise_word"}],
                "next_steps": [{"en": "This is simulated advice.", "zh": "这是模拟的建议。"}],
            }
        return {"fluency": 6, "vocabulary": 7, "grammar": 5}
