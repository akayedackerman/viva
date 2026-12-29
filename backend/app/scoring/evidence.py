"""Checks that a quote really was said, and when."""

import re

from .metrics import Word


def _tokens(text: str) -> list[str]:
    text = text.lower().replace("’", "'").replace("'", "")
    return re.findall(r"[a-z0-9]+", text)


def find_quote(quote: str, words: list[Word]) -> tuple[int, int] | None:
    """Start and end in ms of the first place the quote was said, or None."""
    wanted = _tokens(quote)
    said = [(token, word) for word in words for token in _tokens(word.text)]
    if not wanted:
        return None
    for i in range(len(said) - len(wanted) + 1):
        if [token for token, _ in said[i : i + len(wanted)]] == wanted:
            return said[i][1].start_ms, said[i + len(wanted) - 1][1].end_ms
    return None
