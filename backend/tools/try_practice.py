"""Makes exercises with the real language model and prints them, to judge their quality.  python tools/try_practice.py reading medium short 2"""

import asyncio, json, os, random, sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))
from app import practice
from app.engines.factory import Engines, models_folder


async def main(skill, difficulty, length, count):
    engines = Engines(models_folder())
    print("model:", await engines.start_llm(), flush=True)

    async def stage(name, **detail):
        print(f"   {time.perf_counter() - start:5.0f}s {name} {detail or ''}", flush=True)

    for i in range(int(count)):
        start, rng = time.perf_counter(), random.Random()
        try:
            if skill == "topic":
                made = await practice.topic(engines.llm, difficulty, "uk", rng)
            elif skill in ("essay", "letter", "report"):
                made = await practice.writing(engines.llm, skill, difficulty, 250, "uk", rng, stage)
            else:
                made = await getattr(practice, skill)(engines.llm, difficulty, length, "uk", rng, stage)
        except Exception as error:
            made = repr(error)
        print(f"== {time.perf_counter() - start:.0f}s", json.dumps(made, ensure_ascii=False, indent=1), flush=True)
    await engines.close()


asyncio.run(main(*sys.argv[1:]))
