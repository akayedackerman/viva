"""Says every correct listening answer aloud with a synthetic voice and checks that it is marked right.

python backend/tools/try_listening.py MODELS_DIR us|uk examiner|guest
"""

import sys
import time
from pathlib import Path

sys.path[:0] = [str(Path(__file__).parent), str(Path(__file__).parents[1])]
from audio import pcm16k

from app.engines.recogniser import Recogniser
from app.engines.speaker import Speaker
from app.listening import check, recordings

models = Path(sys.argv[1])
speaker = Speaker(models / "kokoro")
ears = Recogniser(models / "whisper-small.en")
right = total = 0
variety, who = sys.argv[2:4]
for recording in recordings(variety).values():
    for q in recording.questions:
        pcm = pcm16k(speaker.say(q.accepted[0], variety, who))
        started = time.time()
        heard = " ".join(w.text for w in ears.transcribe(pcm))
        ok = check(heard, list(q.accepted))
        right, total = right + ok, total + 1
        print("ok   " if ok else "WRONG", f"{q.accepted[0]!r} heard as {heard!r}, {time.time() - started:.1f}s", flush=True)
print(f"{right}/{total}")
