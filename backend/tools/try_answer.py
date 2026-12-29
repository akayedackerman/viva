"""One spoken answer through the whole app: sound in, report out. Usage: try_answer.py MODELS_DIR

The speech is our own synthetic voice, so this checks that the parts work together and how
long they take. It says nothing about accuracy.
"""

import asyncio, sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))
from audio import pcm16k
from app.analyse import analyse
from app.engines.factory import Engines
from app.scoring.grading import grade
from app.scoring.metrics import enough_speech, measure

QUESTION = "Describe a small street you like."
SPOKEN = """I want to talk about a small street near my university. Um, there are many food shops there.
I go there with my roommates because the food is cheap and we can sit and talk.
When I was in first year I didn't knew anybody, and I met my best friend in one of this restaurants."""


async def main():
    engines = Engines(Path(sys.argv[1]))
    speaker = await engines.speaker()
    pcm = pcm16k(speaker.say(SPOKEN, "uk"))
    await engines.recogniser(), await engines.pronouncer()
    print("language model:", await engines.start_llm())
    t = time.time()
    done = await analyse(engines, pcm, 2, QUESTION, 120)
    print(f"{done.answer.duration_ms / 1000:.0f}s answer understood in {time.time() - t:.1f}s:", done.answer.text)
    print("pronunciation:", done.pronunciation and done.pronunciation.accuracy, done.pronunciation_problem or "")
    metrics = measure([done.answer])
    print(metrics, "enough:", enough_speech(metrics, "part2"))
    t = time.time()
    g = await grade(engines.llm, [done.answer], metrics, "uk")
    print(f"graded in {time.time() - t:.0f}s:", {c: v.band for c, v in g.criteria.items()})
    for m in g.marks:
        print(f"  {m.start_ms / 1000:.1f}s [{m.kind}] {m.quote} -> {m.better} | {m.why['en']}")
    await engines.close()


asyncio.run(main())
