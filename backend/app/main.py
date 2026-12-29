"""The local server behind the window. It listens on this computer only."""

import asyncio
import json
import logging
import os
import random
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .api import Context, add_routes
from .attempts import Attempts
from .engines.base import SAMPLE_RATE, EngineError
from .engines.factory import Engines, models_folder
from .guard import LocalOnly
from .jobs import Jobs
from .ledger import Ledger, load_key
from .levels import band_quality
from .listening import Recording, recordings
from .mock import Library, NoPaper
from .notebook import Notebook
from .own_ai import OwnAi
from .profiles import Codes, Profiles
from .progress import Progress
from .pronounce import Lab
from .sample import sample_report
from .session import Session
from .speaking import plan
from .store import GUEST, Store, data_folder
from .trial import NotFree, Trials, talk_name

log = logging.getLogger(__name__)
PAGE = Path(__file__).parents[2] / "frontend/dist"
FORGET_AFTER_S = 30 * 60  # a session nobody came back to


MAX_SPOKEN_ANSWER = 10 * 2 * SAMPLE_RATE  # bytes: ten seconds
Variety = Literal["us", "uk"]


class Answers(BaseModel):
    variety: Variety
    answers: list[Annotated[str, Field(max_length=100)]] = Field(max_length=40)


class Line(BaseModel):
    text: str = Field(min_length=1, max_length=300)
    variety: Variety


def create_app(engines=None, store: Store | None = None, library: Library | None = None, send_code=None) -> FastAPI:
    """send_code(phone, code) delivers sign-in codes. Without it, phone sign-in shows as not available yet."""
    if engines is None:
        if os.environ.get("VIVA_SIMULATED") == "1":
            from .engines.simulated import SimulatedEngines

            engines = SimulatedEngines()
        else:
            engines = Engines(models_folder())
    store = store or Store(data_folder())
    notebook, library = Notebook(store), library or Library()
    progress = Progress(store, Ledger(store, load_key(store.folder)), notebook)
    ai = OwnAi(store, engines)
    context = Context(engines, store, Profiles(store, Codes(send_code)), progress, notebook, Attempts(store, progress, notebook, library, engines, ai), Jobs(), Trials(store), Lab(store, progress, engines, ai), ai)
    sessions: dict[str, Session] = {}
    setup_running = asyncio.Lock()

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        warming = asyncio.create_task(engines.warm_up())
        yield
        warming.cancel()
        for session in sessions.values():
            session.close()
        context.jobs.close()
        context.lab.close()
        await ai.close()
        await engines.close()

    app = FastAPI(title="Viva", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(LocalOnly)
    app.state.engines, app.state.context = engines, context
    add_routes(app, context)

    def forget_old() -> None:
        for key, s in list(sessions.items()):
            if time.monotonic() - s.touched > FORGET_AFTER_S:
                sessions.pop(key).close()

    @app.get("/api/status")
    async def status() -> dict:
        return {"simulated": engines.simulated, "engines": engines.state}

    @app.get("/api/history")
    def history(request: Request) -> list[dict]:
        return store.results(context.owner(request))

    @app.delete("/api/history", status_code=204)
    def clear_history(request: Request) -> None:
        store.clear(context.owner(request))

    @app.get("/api/reports/{report_id}")
    def report(report_id: str, request: Request) -> dict:
        found = store.get(report_id, context.owner(request))
        if found is None:
            raise HTTPException(404)
        return found

    @app.get("/api/sample-report")
    async def sample(variety: str = "uk") -> dict:
        return sample_report("us" if variety == "us" else "uk")

    @app.post("/api/say")
    async def say(line: Line) -> Response:
        """A word or a corrected sentence in the examiner's voice."""
        return await spoken(line.text, line.variety)

    async def spoken(text: str, variety: str, who: str = "examiner") -> Response:
        try:
            speaker = await engines.speaker()
            sound = await asyncio.to_thread(speaker.say, text, variety, who)
        except EngineError as error:
            raise HTTPException(503, error.code) from error
        return Response(sound, media_type="audio/wav")

    def recording(recording_id: str, variety: str) -> Recording:
        found = recordings(variety).get(recording_id)
        if found is None:
            raise HTTPException(404)
        return found

    @app.get("/api/listening")
    async def listening(variety: Variety = "uk") -> list[dict]:
        return [r.paper() for r in recordings(variety).values()]

    @app.post("/api/listening/{recording_id}/try")
    def try_recording(recording_id: str, request: Request) -> dict:
        recording(recording_id, "uk")
        if context.owner(request) != GUEST:
            return {"trial": None}
        return {"trial": round(context.trials.begin(f"recording-{recording_id}"), 1)}

    @app.get("/api/listening/{recording_id}/lines/{number}")
    async def listening_line(recording_id: str, number: int, request: Request, variety: Variety = "uk") -> Response:
        lines = recording(recording_id, variety).lines
        context.trying(request, f"recording-{recording_id}")
        if not 0 <= number < len(lines):
            raise HTTPException(404)
        who, text = lines[number]
        return await spoken(text, variety, who)

    @app.post("/api/listening/answer-audio")
    async def spoken_answer(request: Request) -> dict:
        """What the learner said, as text to look over. It says nothing about whether it is right."""
        if context.owner(request) == GUEST and not any(context.trials.all().values()):
            raise NotFree("profile_needed")
        pcm = bytearray()
        async for piece in request.stream():
            pcm += piece
            if len(pcm) > MAX_SPOKEN_ANSWER:
                raise HTTPException(413)
        try:
            recogniser = await engines.recogniser()
            words = await asyncio.to_thread(recogniser.transcribe, bytes(pcm))
        except EngineError as error:
            raise HTTPException(503, error.code) from error
        return {"text": " ".join(w.text for w in words).strip(" .,!?")[:100]}

    @app.post("/api/listening/{recording_id}/submit")
    async def submit(recording_id: str, answers: Answers, request: Request) -> dict:
        context.member(request)
        return recording(recording_id, answers.variety).mark(answers.answers)

    @app.websocket("/ws/setup")
    async def setup(ws: WebSocket) -> None:
        """Fetches the language model if it is missing. Only ever runs because the learner asked."""
        await ws.accept()
        try:
            async with setup_running:
                if await engines.llm.status() == "model_missing":
                    async for progress in engines.llm.pull():
                        await ws.send_json({"type": "progress", "progress": round(progress, 3)})
                await engines.warm_up()
            await ws.send_json({"type": "done", "engines": engines.state})
        except EngineError as error:
            await ws.send_json({"type": "error", "code": error.code})
        except WebSocketDisconnect:
            return
        await ws.close()

    @app.websocket("/ws/exam")
    async def exam(ws: WebSocket) -> None:
        await ws.accept()
        owner = context.owner(ws)
        session: Session | None = None
        minute: asyncio.Task | None = None  # what ends a visitor's free minute

        def stopped() -> bool:
            """A visitor may only listen and answer, and only for a minute."""
            return owner == GUEST and not context.trials.running(session.trial)

        async def stop() -> None:
            await ws.send_json({"type": "trial_over"})

        async def ask() -> None:
            nonlocal minute
            if minute and stopped():
                return await stop()
            step = await session.question()
            if not step:
                return await finish()
            if owner == GUEST and not minute:  # the clock starts once the first question is ready
                try:
                    left = context.trials.begin(session.trial)
                except NotFree:
                    return await stop()
                minute = asyncio.create_task(end_after(left))
                step |= {"trial": round(left, 1)}
            await ws.send_json(step)

        async def end_after(seconds: float) -> None:
            await asyncio.sleep(seconds)
            await stop()

        def finished(report: dict) -> None:
            if report["overall"] is not None:
                title = report["title"] or report["mode"]
                report["reward"] = progress.finish(session.owner, session.activity, band_quality(report["overall"]), session.answered, title)
                for m in report["marks"]:
                    if m["kind"] == "fix":
                        notebook.add(session.owner, "sentence", m["quote"], m["better"], progress.day(session.owner), m["why"]["en"], title)
            store.save(report, session.owner)

        async def finish() -> None:
            if owner == GUEST:  # the answers wait here for whoever signs in
                return await stop()
            await ws.send_json({"type": "report", "report": await session.report(ws.send_json, finished)})
            sessions.pop(session.id, None)

        try:
            while True:
                message = await ws.receive()
                if message["type"] == "websocket.disconnect":
                    return
                if message.get("bytes") is not None:
                    if session and not stopped():
                        session.feed(message["bytes"])
                    continue
                try:
                    data = json.loads(message.get("text") or "")
                    kind = data["type"]
                except (ValueError, KeyError, TypeError):
                    await ws.send_json({"type": "error", "code": "bad_message"})
                    continue
                if session:
                    if session.connection is not ws:
                        return
                    session.touched = time.monotonic()
                try:
                    if kind == "start" and session is None:
                        forget_old()
                        try:
                            planned = await plan(data, ai.of(owner), library, random.Random())
                            session = Session(engines, planned, data["variety"], ai)
                        except (ValueError, NoPaper) as error:
                            await ws.send_json({"type": "error", "code": "no_paper" if isinstance(error, NoPaper) else "bad_message"})
                            continue
                        session.owner, session.trial = owner, talk_name(planned.mode, planned.about, planned.extra)
                        if owner == GUEST and not context.trials.left(session.trial):
                            session = None
                            await stop()
                            continue
                        session.activity = progress.begin(owner, "speaking", planned.kind, planned.ref, planned.difficulty, planned.minutes)
                        sessions[session.id], session.connection = session, ws
                        await ws.send_json({"type": "session", "id": session.id, "activity": session.activity})
                        await ask()
                    elif kind == "resume" and session is None:
                        session = sessions.get(data.get("session"))
                        if session is not None and session.owner == GUEST != owner:  # signed in after the free minute
                            session.owner = owner
                            progress.hand_over(owner, session.activity)
                        if session is not None and session.owner != owner:
                            session = None
                        if session is None:
                            await ws.send_json({"type": "error", "code": "session_lost"})
                        else:
                            session.connection = ws
                            await (finish() if session.scoring else ask())
                    elif session is None:
                        await ws.send_json({"type": "error", "code": "bad_message"})
                    elif stopped():
                        await stop()
                    elif kind == "answer_start":
                        session.start_answer()
                    elif kind == "answer_end":
                        await ws.send_json({"type": "saved"})
                        await session.end_answer()
                        if session.connection is not ws:  # the page reconnected meanwhile
                            return
                        await ask()
                    elif kind == "finish":
                        await finish()
                except EngineError as error:
                    await ws.send_json({"type": "error", "code": error.code})
        except (WebSocketDisconnect, RuntimeError):  # RuntimeError: sending after the page went away
            return
        finally:
            if minute:
                minute.cancel()

    if PAGE.is_dir():
        app.mount("/", StaticFiles(directory=PAGE, html=True))
    return app
