"""How far the feedback on single sounds agrees with experts (speechocean762, Mandarin speakers).

    evaluate_sounds.py MODELS DATA WORK

Needs the sound probabilities from "evaluate_pronunciation.py cache". The experts gave each sound 0 (wrong or
missing), 1 (heavy accent) or 2 (good). Limits are chosen on the training speakers and tested on the others."""

import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parents[1]))
sys.path.insert(0, str(Path(__file__).parent))
from app.engines.pron_model import PronModel
from app.engines.pronunciation import Scorer
from evaluate_pronunciation import Data

# How many of the experts' sounds one of ours covers.
TWO = {"ɔːɹ", "ɑːɹ", "ɛɹ", "ʊɹ", "ɪɹ", "əl", "n̩", "iə", "eə", "ʊə", "aɪə", "aɪɚ", "oːɹ"}
R_MISSING = {"ɔː", "ɑː"}


def pairs(sounds, phones, marks):
    """Our sounds beside the experts' marks, or nothing if the two do not line up."""
    if sum(2 if s.sound in TWO else 1 for s in sounds) != len(phones):
        return []
    out, i = [], 0
    for s in sounds:
        n = 2 if s.sound in TWO else 1
        out.append((s, min(marks[i : i + n]), phones[i].rstrip("012")))
        i += n
    return out


def collect(models, data, work, split):
    scorer = Scorer(Path(models) / "phonemes/vocab.json", PronModel.load())
    out = []
    for uid in data.ids[split]:
        file = Path(work) / "post" / f"{uid}.npy"
        if not file.exists():
            continue
        words = data.truth[uid]["words"]
        result = scorer.score_text(np.load(file).astype(np.float64), [w["text"].lower() for w in words])
        if len(result.words) == len(words):
            for mine, truth in zip(result.words, words):
                out += pairs(mine.sounds, truth["phones"], truth["phones-accuracy"])
    return out


def table(rows, name):
    ratio, mark = np.array([s.ratio for s, _, _ in rows]), np.array([m for _, m, _ in rows])
    print(f"\n{name}: {len(rows)} sounds, {np.mean(mark < 0.5):.1%} wrong, {np.mean(mark < 1.5):.1%} not good, correlation {np.corrcoef(np.clip(ratio, -8, 0), mark)[0, 1]:.2f}")
    print("flag below   flagged   wrong or accented   of all bad ones found   good ones flagged")
    for limit in (-1, -1.5, -2, -3, -4, -5, -6, -7, -8):
        flag, bad = ratio < limit, mark < 1.5
        print(f"{limit:9}  {flag.mean():8.1%}  {bad[flag].mean():17.1%}  {flag[bad].mean():22.1%}  {flag[~bad].mean():18.1%}")
    return ratio, mark


if __name__ == "__main__":
    models, data, work = sys.argv[1:4]
    data = Data(data)
    for split in ("train", "test"):
        rows = collect(models, data, work, split)
        table(rows, split)
        by = defaultdict(list)
        for s, m, _ in rows:
            by[s.sound].append((s.ratio, m, s.heard))
        if split == "test":
            print("\nsound  count  not good  flagged(<-3)  right when flagged  most heard instead")
            for sound, seen in sorted(by.items(), key=lambda x: -len(x[1])):
                r, m = np.array([x[0] for x in seen]), np.array([x[1] for x in seen])
                f = r < -3
                instead = defaultdict(int)
                for ratio, _, heard in seen:
                    if ratio < -3:
                        instead[heard] += 1
                top = " ".join(f"{h}:{n}" for h, n in sorted(instead.items(), key=lambda x: -x[1])[:4])
                print(f"{sound:5} {len(seen):6} {np.mean(m < 1.5):8.0%} {f.mean():10.0%} {(m[f] < 1.5).mean() if f.any() else float('nan'):18.0%}  {top}")
