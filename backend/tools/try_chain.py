"""Runs voice, recognition and pronunciation on real models. Usage: try_chain.py MODELS_DIR OUT_DIR"""

import sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))
from audio import pcm16k
from app.engines.pronunciation import Pronouncer
from app.engines.recogniser import Recogniser
from app.engines.speaker import Speaker
from app.scoring.metrics import Word

models, out = Path(sys.argv[1]), Path(sys.argv[2])

t = time.time()
speaker, ears, pron = Speaker(models / "kokoro"), Recogniser(models / "whisper-small.en"), Pronouncer(models / "phonemes")
print(f"loaded in {time.time() - t:.1f}s")
TEXT = "Tomatoes are cheap at the market near my home, but my schedule is busy, so I rarely buy vegetables there."
for variety in ("us", "uk"):
    t = time.time(); wav = speaker.say(TEXT, variety); a = time.time() - t
    (out / f"voice_{variety}.wav").write_bytes(wav)
    pcm = pcm16k(wav)
    t = time.time(); words = ears.transcribe(pcm); b = time.time() - t
    t = time.time(); r = pron.score(pcm, words); c = time.time() - t
    print(f"\n{variety}: {len(pcm) / 32000:.1f}s audio | voice {a:.1f}s, recognise {b:.1f}s, pronounce {c:.1f}s")
    print(" ", " ".join(w.text for w in words))
    print("  features", {k: round(v, 2) for k, v in r.features.items()})
    print("  lowest", [(w.text, w.score) for w in sorted(r.words, key=lambda w: w.score)[:5]])
    wrong = "Potatoes were deep in the basket under his phone and her calendar was empty then we often sell elephants here now".split()
    fake = [Word(x, w.start_ms, w.end_ms) for x, w in zip(wrong, words)]
    print("  same audio, wrong words:", {k: round(v, 2) for k, v in pron.score(pcm, fake).features.items()})
silence = ears.transcribe(b"\0" * 32000 * 5)
print("\nsilence gives", silence)
