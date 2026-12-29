"""How much do bands move when the same answer is graded again? Usage: try_stability.py MODELS_DIR"""

import asyncio, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))
from app.engines.factory import Engines
from app.scoring import rubric
from app.scoring.grading import _bands
from app.scoring.metrics import Answer, Word, measure
from try_grading import CASES, Q

REPEATS = 5


async def main():
    engines = Engines(Path(sys.argv[1]))
    await engines.start_llm()
    for name, (step, text) in CASES.items():
        words = [Word(w, i * step, i * step + 300) for i, w in enumerate(text.split())]
        answers = [Answer(2, Q, words, len(words) * step)]
        runs = [(await _bands(engines.llm, answers, measure(answers)))[0] for _ in range(REPEATS)]
        print(name, {c: [r[c] for r in runs] for c in rubric.CRITERIA}, flush=True)
    await engines.close()


asyncio.run(main())
