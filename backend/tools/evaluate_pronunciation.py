"""Fits and tests our pronunciation scores against expert scores (speechocean762).

    evaluate_pronunciation.py cache MODELS DATA WORK train|test LIMIT      sound probabilities
    evaluate_pronunciation.py recognise MODELS DATA WORK train|test LIMIT      transcripts by Whisper
    evaluate_pronunciation.py report MODELS DATA WORK [--save]             fit and measure

Tuning uses the training speakers only. Results are for the test speakers, who are
different people. "cache" and "recognise" can stop and resume.
"""

import json
import random
import sys
import wave
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parents[1]))
from app.engines.pron_model import FILE, SENTENCE, SPOKEN, WORD, Linear, PronModel, word_features
from app.engines.pronunciation import Pronouncer, Scorer
from app.scoring.metrics import Word

BLANK_MODEL = PronModel(Linear(0, {}), Linear(0, {}), 0)


class Data:
    def __init__(self, folder):
        self.truth = json.loads(next(Path(folder).rglob("scores.json")).read_text(encoding="utf-8"))
        root = next(Path(folder).rglob("WAVE")).parent
        self.wav, self.speaker, self.ids = {}, {}, {}
        for split in ("train", "test"):
            self.wav |= {u: root / f for u, f in (x.split() for x in (root / split / "wav.scp").read_text().splitlines())}
            pairs = [x.split() for x in (root / split / "utt2spk").read_text().splitlines()]
            self.speaker |= dict(pairs)
            self.ids[split] = sorted(u for u, _ in pairs)
            random.Random(762).shuffle(self.ids[split])

    def pcm(self, uid):
        with wave.open(str(self.wav[uid])) as f:
            assert (f.getframerate(), f.getnchannels(), f.getsampwidth()) == (16000, 1, 2)
            return f.readframes(f.getnframes())


def cache(models, data, work, split, limit):
    data, out = Data(data), Path(work) / "post"
    out.mkdir(parents=True, exist_ok=True)
    engine = Pronouncer(Path(models) / "phonemes", threads=3, model=BLANK_MODEL)
    for uid in data.ids[split][: int(limit)]:
        if not (out / f"{uid}.npy").exists():
            np.save(out / f"{uid}.npy", engine.posteriors(data.pcm(uid)).astype(np.float16))


def recognise(models, data, work, split, limit):
    from app.engines.recogniser import Recogniser

    data, file = Data(data), Path(work) / f"heard_{split}.jsonl"
    done = {json.loads(x)["id"] for x in file.open(encoding="utf-8")} if file.exists() else set()
    engine = Recogniser(Path(models) / "whisper-small.en")
    with file.open("a", encoding="utf-8") as out:
        for uid in data.ids[split][: int(limit)]:
            if uid not in done:
                words = [[w.text, w.start_ms, w.end_ms, w.confidence] for w in engine.transcribe(data.pcm(uid))]
                out.write(json.dumps({"id": uid, "words": words}) + "\n")
                out.flush()


def r(a, b):
    return float(np.corrcoef(a, b)[0, 1])


def report(models, data, work, save=None):
    data, work = Data(data), Path(work)
    scorer = Scorer(Path(models) / "phonemes/vocab.json", BLANK_MODEL)
    rows = {"train": [], "test": []}
    for split in rows:
        for uid in data.ids[split]:
            file = work / "post" / f"{uid}.npy"
            if file.exists():
                logp = np.load(file).astype(np.float64)
                texts = [w["text"] for w in data.truth[uid]["words"]]
                rows[split].append((uid, logp, scorer._group(logp, texts, 0)))
    rows = {s: [x for x in v if x[2]] for s, v in rows.items()}
    assert not {data.speaker[x[0]] for x in rows["train"]} & {data.speaker[x[0]] for x in rows["test"]}

    def sentences(split):
        found = [scorer._result(f).features for _, _, f in rows[split]]
        return found, [data.truth[u]["accuracy"] for u, _, _ in rows[split]]

    def words(split):
        x, y = [], []
        for uid, _, found in rows[split]:
            labels = data.truth[uid]["words"]
            if len(found) == len(labels):
                x += [word_features(f[3], f[4]) for f in found]
                y += [w["accuracy"] for w in labels]
        return x, y

    sentence, word = Linear.fit(SENTENCE, *sentences("train")), Linear.fit(WORD, *words("train"))
    doubt = float(np.percentile([word(x) for x in words("train")[0]], 2))

    x, y = sentences("test")
    guess, truth = np.array([sentence(f) for f in x]), np.array(y, float)
    who = np.array([data.speaker[u] for u, _, _ in rows["test"]])
    people = sorted(set(who))
    where = {p: np.flatnonzero(who == p) for p in people}
    rng = np.random.default_rng(0)
    draws = [np.concatenate([where[p] for p in rng.choice(people, len(people))]) for _ in range(1000)]
    low, high = np.percentile([r(guess[i], truth[i]) for i in draws], [2.5, 97.5])
    many = [p for p in people if len(where[p]) >= 5]
    usual = np.mean(sentences("train")[1])
    wx, wy = words("test")
    wg, wy = np.array([word(f) for f in wx]), np.array(wy)
    weak, flagged = wy < 7, wg < doubt
    results = {
        "data": "speechocean762 (OpenSLR 101), Mandarin speakers",
        "train_sentences": len(rows["train"]),
        "test_sentences": len(truth),
        "test_speakers": len(people),
        "sentence_correlation": round(r(guess, truth), 3),
        "sentence_correlation_95": [round(low, 2), round(high, 2)],
        "speaker_correlation": round(r(*([v[where[p]].mean() for p in many] for v in (guess, truth))), 3) if len(many) > 10 else None,
        "speakers_with_5_sentences": len(many),
        "average_error_of_10": round(float(np.abs(guess - truth).mean()), 2),
        "average_error_if_always_guessing_the_mean": round(float(np.abs(usual - truth).mean()), 2),
        "word_correlation": round(r(wg, wy), 3),
        "test_words": len(wy),
        "flagged_words_that_experts_also_marked_down": round(float(weak[flagged].mean()), 2) if flagged.any() else None,
        "weak_words_found": round(float(flagged[weak].mean()), 2),
    }

    # The app's real condition: it has to recognise the words, and may get them wrong.
    def spoken(split):
        lines = {d["id"]: d["words"] for d in map(json.loads, (work / f"heard_{split}.jsonl").open(encoding="utf-8"))}
        found = []
        for uid, logp, known in rows[split]:
            got = scorer.score(logp, [Word(*w) for w in lines.get(uid, [])]).features
            if got:
                found.append((got, scorer._result(known).features, data.truth[uid]["accuracy"], data.speaker[uid]))
        return found

    learn, check = spoken("train"), spoken("test")
    free = Linear.fit(SPOKEN, [x[0] for x in learn], [x[2] for x in learn])
    old, new, given = (np.array(v) for v in zip(*((sentence(a), free(a), sentence(b)) for a, b, _, _ in check)))
    t, who = np.array([x[2] for x in check], float), np.array([x[3] for x in check])
    people = sorted(set(who))
    where = {p: np.flatnonzero(who == p) for p in people}
    draws = [np.concatenate([where[p] for p in rng.choice(people, len(people))]) for _ in range(1000)]
    low, high = np.percentile([r(new[i], t[i]) for i in draws], [2.5, 97.5])
    results["when_the_app_must_recognise_the_words"] = {
        "train_sentences": len(learn),
        "test_sentences": len(t),
        "correlation": round(r(new, t), 3),
        "correlation_95": [round(low, 2), round(high, 2)],
        "without_recogniser_confidence": round(r(old, t), 3),
        "same_sentences_with_known_words": round(r(given, t), 3),
    }
    print(json.dumps(results, indent=1))
    if save:
        model = {"sentence": vars(sentence), "word": vars(word), "spoken": vars(free), "doubtful_below": round(doubt, 2), "measured": results}
        FILE.write_text(json.dumps(model, indent=1) + "\n", encoding="utf-8")
        print("saved", FILE)


if __name__ == "__main__":
    {"cache": cache, "recognise": recognise, "report": report}[sys.argv[1]](*sys.argv[2:])
