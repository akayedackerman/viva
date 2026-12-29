"""Voice speed, and whether hesitations survive recognition. Usage: try_voices.py MODELS_DIR

The hesitations are spoken by our own synthetic voice, so this is a first check,
not a measure of real learners.
"""

import asyncio, sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))
from audio import pcm16k
from app.engines.factory import Engines
from app.scoring.metrics import FILLERS, normalise

LINES = [
    "Do you prefer small shops or big shopping centres?",
    "Why do you think people still go to street markets?",
    "Thank you. Now let's talk about public transport in your home town.",
]
HESITANT = [
    "I think, um, the main reason is, uh, the price.",
    "Well, um, my favourite place is, um, a small library near my school.",
    "It was, uh, really crowded, and, um, I had to wait for an hour.",
]


async def main():
    engines = Engines(Path(sys.argv[1]))
    speaker, ears = await engines.speaker(), await engines.recogniser()
    speaker.say("Ready.", "us")
    for variety in ("us", "uk"):
        for line in LINES:
            t = time.time()
            pcm = pcm16k(speaker.say(line, variety))
            took, length = time.time() - t, len(pcm) / 32000
            print(f"{variety}: {took:.1f}s to make {length:.1f}s of speech ({took / length:.2f}x)", flush=True)
    said = kept = 0
    for line in HESITANT:
        words = [normalise(w.text) for w in ears.transcribe(pcm16k(speaker.say(line, "us")))]
        said += sum(normalise(w) in FILLERS for w in line.split())
        kept += sum(w in FILLERS for w in words)
        print("heard:", " ".join(words))
    print(f"hesitations kept: {kept} of {said}")
    await engines.close()


asyncio.run(main())
