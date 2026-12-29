"""How close are the app's writing bands to official ones?

ESSAYS is a private JSON list: {"task": str, "text": str, "need": 150 or 250, "picture": bool, "band": official band}.
Keep it out of the repository. Usage: evaluate_writing.py MODELS_DIR ESSAYS [OUT]
"""

import asyncio, json, math, sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))
from app import writing
from app.engines.factory import Engines


def summary(pairs: list[tuple[float, float]]) -> str:
    """pairs of (official, ours)"""
    n = len(pairs)
    gap = [b - a for a, b in pairs]
    ma, mb = sum(a for a, _ in pairs) / n, sum(b for _, b in pairs) / n
    top = sum((a - ma) * (b - mb) for a, b in pairs)
    low = math.sqrt(sum((a - ma) ** 2 for a, _ in pairs) * sum((b - mb) ** 2 for _, b in pairs))
    return (
        f"n {n}  average error {sum(map(abs, gap)) / n:.2f}  bias {sum(gap) / n:+.2f}  "
        f"within 0.5: {sum(abs(g) <= 0.5 for g in gap) / n:.0%}  within 1: {sum(abs(g) <= 1 for g in gap) / n:.0%}  "
        f"correlation {top / low if low else 0:.2f}  (always the average: {sum(abs(a - ma) for a, _ in pairs) / n:.2f})"
    )


async def main(models: str, essays: str, out: str | None = None) -> None:
    engines = Engines(Path(models))
    print("language model:", await engines.start_llm(), flush=True)
    rows, start = [], time.time()
    for e in json.loads(Path(essays).read_text(encoding="utf-8")):
        given = await writing.bands_for(engines.llm, e["task"], e["text"], e["need"], picture=e.get("picture", False))
        rows.append({"official": e["band"], "ours": writing.overall_band(list(given.values())) if given else None, "bands": given})
        print(e["band"], rows[-1]["ours"], given, flush=True)
    print(f"{time.time() - start:.0f} s")
    print(summary([(r["official"], r["ours"]) for r in rows if r["ours"] is not None]))
    if out:
        Path(out).write_text(json.dumps(rows), encoding="utf-8")
    await engines.close()


if __name__ == "__main__":
    asyncio.run(main(*sys.argv[1:]))
