import asyncio

from app.interview import coach, honest
from app.scoring.metrics import Answer, Word

SAID = "My weakness is that I sometimes want to do everything by myself. Now I try to share the work early, and I ask my classmates for feedback every week."


def test_a_better_version_keeps_to_what_was_said():
    fair = "I tend to do everything myself, so now I share the work early and ask my classmates for weekly feedback."
    assert honest(fair, SAID) == fair
    invented = " For instance, in my recent group project I asked for input on the design, which prevented a major error."
    assert honest(fair + invented, SAID) == fair
    assert honest("After failing in 2023, I learned to share the work with my classmates.", SAID) is None
    assert honest("I manage a famous restaurant near the harbour with twelve waiters.", SAID) is None


class Coach:
    def __init__(self, *replies):
        self.replies, self.users = list(replies), []

    async def json(self, system, user, schema):
        self.users.append(user)
        return self.replies.pop(0)


async def quiet(*_, **__):
    pass


def test_every_answer_is_coached_on_its_own():
    answers = [Answer(3, q, [Word(w, 0, 1) for w in said.split()], 1000) for q, said in (("One?", SAID), ("Two?", "I like tea."))]
    marks = {"answers": 5, "example": 3, "order": 4, "tone": 4}
    llm = Coach(marks | {"advice": {"en": "Add one.", "zh": "加一个。"}, "better": SAID}, {"answers": 9})
    result = asyncio.run(coach(llm, "class", "introduction", answers, quiet))
    assert result["answers"][0]["marks"] == marks and result["answers"][0]["better"] == SAID
    assert result["answers"][1]["marks"] is None, "a reply out of range is not shown"
    assert result["points"][0]["mean"] == 5
    assert "tea" not in llm.users[0] and "weakness" not in llm.users[1]
