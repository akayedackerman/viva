"""Teaches the app to tell two similar sounds apart, such as the vowels of cup and cap.

    fit_contrasts.py MODELS DATA WORK [--save]

The phoneme model knows many languages, so an English "cup" may look like a Mandarin a. Here, for each pair of
sounds, a line is fitted between the two as they look in real speech: sounds that experts rated good in
speechocean762, from the training speakers, and two synthetic voices. Results are for the test speakers, who
are different people, and for two other voices. A pair that is not told apart well enough is never judged."""

import json
import pickle
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parents[1]))
sys.path.insert(0, str(Path(__file__).parent))
from app.bank import DATA
from app.engines.phonemes import sounds
from app.engines.pron_model import PronModel
from app.engines.pronunciation import Scorer, look
from app.pronounce import _by_token, guide
from evaluate_pronunciation import Data
from evaluate_sounds import TWO

FEW = 12
MARGIN = float(next((a[2:] for a in sys.argv if a.startswith("m=")), 0.4))  # closer than this, the app says that it could not tell


def collect(models, data, work, split):
    scorer, own = Scorer(Path(models) / "phonemes/vocab.json", PronModel.load()), _by_token("us")
    out = defaultdict(list)
    for uid in data.ids[split]:
        file = Path(work) / "post" / f"{uid}.npy"
        if not file.exists():
            continue
        words, logp = data.truth[uid]["words"], np.load(file).astype(np.float64)
        result = scorer.score_text(logp, [w["text"].lower() for w in words])
        for mine, truth in zip(result.words, words) if len(result.words) == len(words) else ():
            if sum(2 if s.sound in TWO else 1 for s in mine.sounds) != len(truth["phones"]):
                continue
            i = 0
            for s in mine.sounds:
                n = 2 if s.sound in TWO else 1
                if min(truth["phones-accuracy"][i : i + n]) == 2 and s.sound in own:
                    out[own[s.sound]].append(look(logp, s.at))
                i += n
    return out


def spoken(work, voices):
    """The same for the synthetic words: (contrast, which of the two, what it looked like)."""
    scorer = Scorer(Path(work).parent / "phonemes/vocab.json", PronModel.load())
    out = []
    for file in sorted((Path(work) / "pairs").glob("*.npz")):
        for key, logp in np.load(file).items():
            _, voice, said, other = key.split("|")
            if voice in voices:
                variety = "us" if voice[0] == "a" else "uk"
                a, b = (sounds(w.lower(), variety) for w in (said, other))
                at = [i for i, (p, q) in enumerate(zip(a, b)) if p != q]
                ids = [_by_token(variety).get(s[at[0]]) for s in (a, b)] if len(a) == len(b) and len(at) == 1 else [None]
                if None not in ids and ids[0] != ids[1]:
                    seen = scorer.moment(logp.astype(np.float64), [said.lower(), other.lower()], at[0], variety)
                    if seen is not None:
                        out.append(("/".join(sorted(ids)), ids[0], seen))
    return out


def fit(x, y, strength):
    """Ridge regression on +1 and -1, with both sounds weighing the same."""
    data = np.vstack([x, y])
    target = np.r_[np.ones(len(x)), -np.ones(len(y))]
    weight = np.r_[np.full(len(x), 0.5 / len(x)), np.full(len(y), 0.5 / len(y))]
    middle = weight @ data
    d = data - middle
    # The same answer through the smaller matrix: there are fewer examples than signs.
    k = d @ d.T + strength * np.diag(1 / weight) / len(data)
    w = d.T @ np.linalg.solve(k, target)
    high, low = np.mean((x - middle) @ w), np.mean((y - middle) @ w)
    w = w / ((high - low) / 2)  # so that a typical sound lies at 1 or -1
    return w, float(-middle @ w - (high + low) / (high - low))


def tested(marks):
    """marks: how clearly each sound fell on the right side. (share that is clear enough to judge, how many of those are right)"""
    clear = np.abs(marks) >= MARGIN
    return float(clear.mean()), float((marks[clear] > 0).mean()) if clear.any() else 0.0


if __name__ == "__main__":
    models, folder, work = sys.argv[1:4]
    data = Data(folder)
    kept = Path(work) / "contrasts.pickle"  # reading the recordings takes most of the time; delete it after changing the scorer
    if not kept.exists():
        parts = [collect(models, data, work, s) for s in ("train", "test")] + [spoken(work, v) for v in (("af_heart", "bf_emma"), ("am_michael", "bm_george"))]
        kept.write_bytes(pickle.dumps(parts))
    train, test, learn, check = pickle.loads(kept.read_bytes())
    contrasts = sorted({tuple(sorted((s["id"], v))) for s in guide().values() for v in s["versus"]})
    strength = float(next((a[2:] for a in sys.argv if a.startswith("s=")), 3))
    saved, human, voices = {}, [], []
    for a, b in contrasts:
        extra = {s: [v for c, which, v in learn if c == f"{a}/{b}" and which == s] for s in (a, b)}
        x, y = np.array(train[a] + extra[a] * 3), np.array(train[b] + extra[b] * 3)
        if min(len(x), len(y)) < FEW:
            print(f"{a}/{b}: too few examples, left out")
            continue
        w, bias = fit(x, y, strength)
        marks = [side * (np.array(seen) @ w + bias) for seen, side in ((test[a], 1), (test[b], -1)) if len(seen) >= 5]
        people = [np.mean(v) for v in zip(*map(tested, marks))] if len(marks) == 2 else None  # both sounds weigh the same
        tried = np.array([(v @ w + bias) * (1 if which == a else -1) for c, which, v in check if c == f"{a}/{b}"])
        machine = tested(tried) if len(tried) else None
        known = [p for p in (people, machine) if p]
        sure = bool(known and min(p[1] for p in known) >= 0.85 and min(p[0] for p in known) >= 0.5)
        human += [people] if people else []
        voices += [machine] if machine else []
        told = ["     -        " if p is None else f"{p[1]:4.0%} of {p[0]:4.0%}" for p in (people, machine)]
        print(f"{a + '/' + b:7} right when judged: new speakers {told[0]}   new voices {told[1]}   {'used' if sure else 'left out'}")
        saved[f"{a}/{b}"] = {"sure": sure, "bias": round(bias, 4), "weights": [round(float(v), 4) for v in w]}
    for name, all_ in (("new speakers", human), ("new voices", voices)):
        print(f"average for {name}: judged {np.mean([p[0] for p in all_]):.0%}, right {np.mean([p[1] for p in all_]):.1%}")
    print(f"used: {sum(s['sure'] for s in saved.values())} of {len(saved)}")
    if "--save" in sys.argv:
        (DATA / "contrasts.json").write_text(json.dumps({"margin": MARGIN, "pairs": saved}), encoding="utf-8")
