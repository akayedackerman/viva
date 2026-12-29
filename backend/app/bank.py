"""The question bank: original topics, worded for US or UK English."""

import json
import re
from dataclasses import dataclass
from functools import cache
from pathlib import Path

DATA = Path(__file__).parent / "data"
VARIETIES = ("us", "uk")


@dataclass(frozen=True)
class Topic:
    id: str
    tags: tuple[str, ...]
    part1: tuple[str, ...]
    cue: str
    cue_points: tuple[str, ...]
    cue_why: str
    follow_ups: tuple[str, ...]
    part3: tuple[str, ...]


def localise(text: str, variety: str) -> str:
    """Turn "{favourite|favorite}" (UK first, then US) into one wording."""
    group = {"uk": 1, "us": 2}[variety]
    return re.sub(r"\{([^|{}]*)\|([^|{}]*)\}", lambda m: m[group], text)


@cache
def load_topics(variety: str) -> tuple[Topic, ...]:
    raw = json.loads((DATA / "topics.json").read_text(encoding="utf-8"))

    def worded(value):
        return tuple(localise(v, variety) for v in value) if isinstance(value, list) else localise(value, variety)

    return tuple(Topic(**{k: worded(v) for k, v in item.items()}) for item in raw)
