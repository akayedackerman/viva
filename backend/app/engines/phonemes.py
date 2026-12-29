"""Expected sounds of English words, in American and British English."""

from functools import lru_cache
from threading import Lock

import espeakng_loader
from phonemizer.backend import EspeakBackend
from phonemizer.backend.espeak.wrapper import EspeakWrapper
from phonemizer.separator import Separator

EspeakWrapper.set_library(espeakng_loader.get_library_path())
EspeakWrapper.set_data_path(espeakng_loader.get_data_path())

_SEPARATOR = Separator(phone=" ", word="|", syllable="")
_CODES = {"us": "en-us", "uk": "en-gb"}
_lock = Lock()  # espeak keeps global state


@lru_cache(maxsize=4)
def _backend(variety: str, stress: bool = False) -> EspeakBackend:
    return EspeakBackend(_CODES[variety], with_stress=stress, language_switch="remove-flags")


@lru_cache(maxsize=20_000)
def sounds(word: str, variety: str) -> tuple[str, ...]:
    with _lock:
        out = _backend(variety).phonemize([word], separator=_SEPARATOR, strip=True)
    return tuple(out[0].replace("|", " ").split()) if out else ()


def stressed(words: list[str], variety: str) -> list[tuple[str, ...]]:
    """The sounds of many words at once, with ˈ before the vowel that is stressed and ˌ before a weaker one."""
    with _lock:
        out = _backend(variety, True).phonemize(words, separator=_SEPARATOR, strip=True)
    return [tuple(o.replace("|", " ").split()) for o in out]


# In natural speech these words are usually reduced. That is correct English.
WEAK_FORMS: dict[str, list[tuple[str, ...]]] = {
    "a": [("ə",), ("ɐ",)],
    "an": [("ə", "n"), ("ɐ", "n")],
    "and": [("ə", "n", "d"), ("ə", "n"), ("n",)],
    "are": [("ɚ",), ("ə",)],
    "as": [("ə", "z")],
    "at": [("ə", "t")],
    "but": [("b", "ə", "t")],
    "can": [("k", "ə", "n")],
    "for": [("f", "ɚ"), ("f", "ə")],
    "from": [("f", "ɹ", "ə", "m")],
    "have": [("h", "ə", "v"), ("ə", "v")],
    "of": [("ə", "v"), ("ə",)],
    "or": [("ɚ",), ("ə",)],
    "that": [("ð", "ə", "t")],
    "the": [("ð", "ə"), ("ð", "i"), ("ð", "ɪ")],
    "them": [("ð", "ə", "m"), ("ə", "m")],
    "there": [("ð", "ɚ"), ("ð", "ə")],
    "to": [("t", "ə"), ("t", "ʊ")],
    "was": [("w", "ə", "z")],
    "were": [("w", "ɚ"), ("w", "ə")],
    "you": [("j", "ə"), ("j", "ʊ")],
    "your": [("j", "ɚ"), ("j", "ə")],
}


def pronunciations(word: str) -> list[tuple[str, ...]]:
    """Every accepted way to say the word: US, UK, and reduced forms."""
    plain = word.lower().strip(".,!?;:\"'")
    ways = (sounds(plain, "us"), sounds(plain, "uk"), *WEAK_FORMS.get(plain, ()))
    return [p for p in dict.fromkeys(ways) if p]


def sound_the_same(a: str, b: str) -> bool:
    """colour and color, or their and there: a difference nobody can hear."""
    return any(sounds(a, v) == sounds(b, v) for v in ("us", "uk"))
