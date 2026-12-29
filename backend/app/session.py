"""One test, from the first question to the report. Survives a dropped connection."""

import asyncio
import base64
import logging
import secrets
import time
from collections.abc import Awaitable, Callable
from dataclasses import asdict

from .analyse import Analysed, analyse
from .engines.base import SAMPLE_RATE, EngineError
from .examiner import NOT_HEARD, SCENARIOS, chat_reply, follow_up
from .exam import Step
from .interview import WORDS_A_MINUTE, coach
from .own_ai import OwnAi
from .report import build_report
from .speaking import Plan

log = logging.getLogger(__name__)
CHAT_ANSWER_S = 60
FOLLOW_UPS = 2  # questions in Part 3 that react to what was said
THINK_S = 25  # longest wait for a follow-up before using the prepared question
Send = Callable[[dict], Awaitable[None]]


class Session:
    def __init__(self, engines, plan: Plan, variety: str, ai: OwnAi):
        scenario = plan.title
        if plan.exam is None and scenario not in SCENARIOS:
            raise ValueError("unknown setting")
        self.id = secrets.token_urlsafe(16)
        self.plan, self.mode, self.variety, self.scenario = plan, plan.mode, variety, scenario
        self.owner = self.activity = self.trial = ""  # whose session it is, where its practice time goes, and which free minute it uses
        self.touched = time.monotonic()
        self._engines, self._ai = engines, ai
        self._exam = plan.exam
        self._chat = Step(0, "chat", scenario, SCENARIOS[scenario][1], CHAT_ANSWER_S) if plan.exam is None else None
        self._asked = self._reacted = 0
        self._shown = time.monotonic()
        self._buffer: bytearray | None = None
        self._analyses: list[asyncio.Task[Analysed]] = []
        self._voices: dict[str, asyncio.Task[bytes]] = {}
        self._report: asyncio.Task[dict] | None = None
        self._stage: dict = {"type": "scoring", "stage": "listening"}
        self._listener: Send | None = None
        self._one_at_a_time = asyncio.Lock()
        self._moving_on = asyncio.Lock()  # a reconnecting page waits until the next question is decided
        self.connection: object = None  # the page being served; an older one must stop

    @property
    def _llm(self):
        return self._ai.of(self.owner)  # a visitor may have signed in since

    # -- questions ---------------------------------------------------------

    @property
    def step(self) -> Step | None:
        return self._chat if self._exam is None else self._exam.current()

    def _voice(self, text: str) -> asyncio.Task[bytes]:
        async def make() -> bytes:
            speaker = await self._engines.speaker()
            return await asyncio.to_thread(speaker.say, text, self.variety)

        if text not in self._voices:
            self._voices[text] = asyncio.create_task(make())
        return self._voices[text]

    async def question(self) -> dict | None:
        """The current step with the examiner's voice, or None when the test is over."""
        async with self._moving_on:
            return await self._question()

    async def _question(self) -> dict | None:
        self._buffer = None  # an unfinished answer is discarded, so the question can be answered again
        step = self.step
        if step is None:
            return None
        spoken = step.text
        if step.kind == "cue":
            spoken = "Now I'd like you to talk about a topic for one to two minutes. You have one minute to prepare. Here is your card."
        elif step.kind == "introduction":
            spoken = f"{step.text} You have one minute to prepare."
        audio = None
        try:
            audio = base64.b64encode(await asyncio.shield(self._voice(spoken))).decode()
        except EngineError as error:  # the question can still be read
            log.warning("No voice: %s", error.code)
        self._shown = time.monotonic()
        return {"type": "step", "number": self._asked + 1, **asdict(step), "audio": audio}

    # -- answers -----------------------------------------------------------

    def start_answer(self) -> None:
        self._buffer = bytearray()
        upcoming = self._exam.after() if self._exam else None
        if upcoming and upcoming.kind != "cue":
            self._voice(upcoming.text)  # made while the learner talks, so there is no wait later

    def feed(self, pcm: bytes) -> None:
        if self._buffer is not None and self.step:
            room = self.step.max_s * SAMPLE_RATE * 2 - len(self._buffer)
            self._buffer += pcm[: max(0, room)]

    async def end_answer(self) -> None:
        """Take the answer and move on. Returns when the next question is known."""
        async with self._moving_on:
            await self._end_answer()

    async def _end_answer(self) -> None:
        step, pcm, self._buffer = self.step, self._buffer, None
        if step is None or pcm is None:
            return
        self._asked += 1
        task = asyncio.create_task(self._analyse(bytes(pcm), step))
        task.add_done_callback(lambda t: t.cancelled() or t.exception())  # looked at again in the report
        self._analyses.append(task)
        if self._exam is None:
            await self._next_chat_line(task)
            return
        self._exam.complete(int((time.monotonic() - self._shown) * 1000))
        upcoming = self._exam.current()
        if step.part == 3 and step.kind == "question" and upcoming and self._reacted < FOLLOW_UPS and self._asked % 2:
            try:
                async with asyncio.timeout(THINK_S):
                    said = (await asyncio.shield(task)).answer.text
                    text = await follow_up(self._llm, step.text, said, self.variety) if len(said.split()) > 5 else None
            except (TimeoutError, EngineError):
                text = None
            if text:
                self._reacted += 1
                self._exam.insert(Step(3, "reaction", step.topic, text, step.max_s))

    async def _analyse(self, pcm: bytes, step: Step) -> Analysed:
        async with self._one_at_a_time:  # two at once would only slow each other down
            return await analyse(self._engines, pcm, step.part, step.text, step.max_s)

    async def _next_chat_line(self, task: asyncio.Task[Analysed]) -> None:
        said = await asyncio.shield(task)  # an EngineError here reaches the learner
        if not said.answer.words:
            self._analyses.remove(task)
            text = NOT_HEARD
        else:
            turns = [(t.result().answer.question, t.result().answer.text) for t in self._analyses]
            text = await chat_reply(self._llm, self.scenario, turns, self.variety)
        self._chat = Step(0, "chat", self.scenario, text, CHAT_ANSWER_S)

    # -- report ------------------------------------------------------------

    async def _tell(self, stage: str, **detail) -> None:
        self._stage = {"type": "scoring", "stage": stage, **detail}
        if self._listener:
            try:
                await self._listener(self._stage)
            except Exception:  # the page went away; scoring goes on, and resume will pick it up
                self._listener = None

    async def report(self, send: Send, finished: Callable[[dict], None]) -> dict:
        """Starts scoring once. A second call, after a dropped connection, joins the first."""
        self._listener = send
        if self._report is None:
            self._report = asyncio.create_task(self._score(finished))
        else:
            await self._tell(**{k: v for k, v in self._stage.items() if k != "type"})
        return await asyncio.shield(self._report)

    @property
    def scoring(self) -> bool:
        return self._report is not None

    async def _score(self, finished: Callable[[dict], None]) -> dict:
        done, lost = [], 0
        for i, task in enumerate(self._analyses):
            await self._tell("listening", done=i, total=len(self._analyses))
            try:
                done.append(await task)
            except Exception as error:
                log.warning("An answer was lost: %s", type(error).__name__)
                lost += 1
        done = [a for a in done if a.answer.words]
        simulated = getattr(self._engines, "simulated", False)
        result = await build_report(self._llm, self.mode, self.variety, done, lost, self._tell, simulated=simulated)
        result |= {"kind": self.plan.kind, "title": self.plan.title, "about": self.plan.about, **self.plan.extra}
        if self.plan.kind in ("interview", "introduction") and result["overall"] is not None:
            result["coaching"] = await coach(self._llm, self.plan.about, self.plan.kind, [a.answer for a in done], self._tell)
            if self.plan.kind == "introduction":
                result["coaching"]["pace"] = WORDS_A_MINUTE[self.plan.difficulty]
        finished(result)
        return result

    @property
    def answered(self) -> float:
        """The share of the questions that got an answer. A free talk is complete after four turns."""
        heard = sum(t.done() and not t.cancelled() and not t.exception() and bool(t.result().answer.words) for t in self._analyses)
        return min(1.0, heard / (len(self._exam.steps) if self._exam else 4))

    def close(self) -> None:
        for task in [*self._analyses, *self._voices.values(), *([self._report] if self._report else [])]:
            task.cancel()
