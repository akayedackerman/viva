"""Checks a private library of mock papers and writes its index.json. The format is in docs/library.md.

    python tools/check_library.py E:/viva-models/library [--write]
"""

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))
from app.mock import BOOKS, SKILLS, TESTS  # noqa: E402

KINDS = {"judge", "match", "choice", "multi", "gap"}


def _json(file: Path):
    return json.loads(file.read_text(encoding="utf-8"))


def _pictures(paper) -> set[str]:
    return set(re.findall(r'"([a-z]\w{0,20}\.webp)"', json.dumps(paper)))


def problems(paper: dict, skill: str, folder: Path) -> list[str]:
    found = [str(i) for i in paper.get("issues", [])]
    found += [f"picture {p} is missing" for p in sorted(_pictures(paper)) if not (folder / p).is_file()]
    if skill == "writing":
        return found if len(paper.get("tasks", [])) == 2 else [*found, "needs two tasks"]
    if skill == "speaking":
        return found + [f"{k} is missing" for k in ("part1", "card", "part3") if not paper.get(k)]
    groups = [g for p in paper["parts"] for g in p["groups"]]
    found += [f"unknown kind {g['kind']}" for g in groups if g["kind"] not in KINDS]
    if [n for g in groups for n in range(g["first"], g["last"] + 1)] != list(range(1, 41)):
        found.append("the questions do not run from 1 to 40")
    return found


def state(folder: Path, skill: str) -> tuple[str, list[str]]:
    """The word the app shows for a paper, and what is wrong with it."""
    file = folder / f"{skill}.json"
    if not file.is_file():
        return ("not_ready" if folder.is_dir() else "no_book"), []
    paper = _json(file)
    found = problems(paper, skill, folder)
    if found:
        return "not_ready", found
    if skill in ("listening", "reading"):
        answers = folder / "answers.json"
        key = _json(answers).get(skill, {}) if answers.is_file() else {}
        lacking = [n for n in range(1, 41) if not key.get(str(n))]
        if lacking:
            return "no_key", [f"no answer for {lacking}"]
    if skill == "listening" and not all((folder / f"l{p['n']}.mp3").is_file() for p in paper["parts"]):
        return "no_recording", []
    return "ready", []


def check(root: Path) -> tuple[list[dict], list[str]]:
    index, notes = [], []
    for book in BOOKS:
        tests = []
        for test in TESTS:
            row = {}
            for skill in SKILLS:
                row[skill], found = state(root / str(book) / str(test), skill)
                notes += [f"{book}/{test} {skill}: {f}" for f in found]
            tests.append(row)
        index.append({"book": book, "tests": tests})
    return index, notes


if __name__ == "__main__":
    root = Path(sys.argv[1])
    index, notes = check(root)
    print("\n".join(notes))
    for skill in SKILLS:
        print(skill, dict(Counter(t[skill] for b in index for t in b["tests"])))
    if "--write" in sys.argv:
        (root / "index.json").write_text(json.dumps(index), encoding="utf-8")
