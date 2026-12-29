"""Band arithmetic. Bands are whole numbers 0-9; a missing band stays missing."""

import math
from collections.abc import Sequence


def overall_band(bands: Sequence[int | None]) -> float | None:
    """Mean to the nearest half band, with .25 and .75 rounding up."""
    if not bands or any(b is None for b in bands):
        return None
    return math.floor(sum(bands) / len(bands) * 2 + 0.5) / 2


def share_out(whole: float, leanings: dict[str, float]) -> dict[str, int]:
    """Whole bands whose average is as close as possible to `whole`, spread the way the criteria lean."""
    middle = sum(leanings.values()) / len(leanings)
    exact = {c: min(9.0, max(1.0, whole + v - middle)) for c, v in leanings.items()}
    bands = {c: math.floor(v) for c, v in exact.items()}
    left = round(whole * len(exact)) - sum(bands.values())
    for c in sorted(exact, key=lambda c: bands[c] - exact[c])[: max(0, left)]:
        bands[c] += 1
    return {c: min(9, b) for c, b in bands.items()}
