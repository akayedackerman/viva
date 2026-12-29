"""Checks every engine on this computer. Usage: check_engines.py [MODELS_DIR]"""

import asyncio, sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))
from app.engines.base import EngineError
from app.engines.factory import Engines, models_folder


async def main():
    engines = Engines(Path(sys.argv[1]) if len(sys.argv) > 1 else models_folder())
    print("models:", engines.models)
    good = True
    for name in ("speaker", "recogniser", "pronouncer"):
        t = time.time()
        try:
            await getattr(engines, name)()
            print(f"  {name}: OK, loaded in {time.time() - t:.1f}s")
        except EngineError as error:
            good = False
            print(f"  {name}: {error.code}")
    t = time.time()
    state = await engines.start_llm()
    print(f"  language model: {state} in {time.time() - t:.1f}s")
    if state == "ready":
        t = time.time()
        print("  it says:", await engines.llm.text([{"role": "user", "content": "Say hello in five words."}]), f"({time.time() - t:.1f}s)")
    await engines.close()
    return good and state == "ready"


sys.exit(0 if asyncio.run(main()) else 1)
