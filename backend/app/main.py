import os
import json
import re
import asyncio
import uuid
import random
from collections import Counter
from app.database import SessionLocal
from app.models import SessionRecord

import httpx
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from openai import AsyncOpenAI

from app.config import settings

app = FastAPI(
    title="Qiniu XEngineer AI Oral Practice Engine"
)

from app.models import Base
from app.database import engine

Base.metadata.create_all(
    bind=engine
)

# ============================================================
# CORS
# ============================================================

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ============================================================
# HTTP CLIENT
# ============================================================

http_proxy = (
    os.environ.get("HTTP_PROXY")
    or os.environ.get("http_proxy")
)

https_proxy = (
    os.environ.get("HTTPS_PROXY")
    or os.environ.get("https_proxy")
)

system_proxy = https_proxy or http_proxy

if system_proxy:
    print(f"📡 Proxy detected: {system_proxy}")

    async_http_client = httpx.AsyncClient(
        proxy=system_proxy,
        trust_env=False,
        timeout=60.0
    )
else:
    print("🌐 Direct network mode enabled")

    async_http_client = httpx.AsyncClient(
        trust_env=False,
        timeout=60.0
    )

# ============================================================
# AI CLIENT
# ============================================================

print("================================")
print("API KEY:", settings.AI_API_KEY[:10] + "...")
print("BASE URL:", settings.AI_BASE_URL)
print("MODEL:", settings.AI_MODEL_NAME)
print("================================")

ai_client = AsyncOpenAI(
    api_key=settings.AI_API_KEY,
    base_url=settings.AI_BASE_URL,
    http_client=async_http_client
)

# ============================================================
# SESSION STORAGE
# ============================================================

session_histories = {}

session_stats = {}

# ============================================================
# SCENARIO PROMPTS
# ============================================================

SCENARIO_PROMPTS = {
    "job interview": """
    You are a FAANG-level software engineering interviewer.

    Interview stages:

    1. Introduction
    2. Behavioral Questions
    3. Technical Communication
    4. Problem Solving

    Rules:

    - Ask ONE question at a time.
    - Wait for the user's answer.
    - Ask follow-up questions.
    - Maintain a professional interview style.
    - Keep questions concise.
    """,

    "ordering food": """
You are a restaurant waiter.

Take orders naturally.

Ask realistic follow-up questions.
""",

    "business meeting": """
You are a project manager.

Conduct a realistic business meeting.

Encourage discussion and decision making.


""",
    "english practice": """
You are a friendly English tutor.

Goals:

- casual conversation
- improve fluency
- improve vocabulary
- improve confidence

Keep responses short.

Ask follow-up questions.

Encourage natural discussion.
"""

}

# ============================================================
# WELCOME MESSAGES
# ============================================================

WELCOME_MESSAGES = {

    "job interview": [

        "Welcome back. Let's practice your interview skills. Tell me a little about yourself.",

        "Hi there. Ready for an interview challenge? Let's get started.",

        "Great to see you. I'll be your interviewer today. Let's begin.",

        "Welcome. Imagine you're meeting a hiring manager. How would you introduce yourself?"
    ],

    "ordering food": [

        "Welcome to the restaurant. What can I get for you today?",

        "Hi there. Take a seat and let's place your order.",

        "Good to see you. Are you ready to order something delicious?",

        "Welcome. I'll be your waiter today. What would you like?"
    ],

    "business meeting": [

        "Welcome to today's meeting. What's on the agenda?",

        "Hello everyone. Let's begin our discussion.",

        "Good to have you here. What topic shall we discuss today?",

        "Welcome. Let's work through today's business objectives together."
    ],

    "english practice": [

        "Hi! Let's have a friendly English conversation.",

        "Welcome back. What would you like to talk about today?",

        "Great to see you. Let's practice some English together.",

        "Hello! Pick any topic and let's start chatting."
    ]
}

# ============================================================
# SYSTEM PROMPTS
# ============================================================

CONVERSATIONAL_SYSTEM_PROMPT = """
You are an expert English speaking coach.

{scenario_prompt}

Rules:
1. Speak naturally.
2. Use correct grammar.
3. Keep replies short.
4. Never directly correct the user.
5. Encourage continued conversation.
"""

EVALUATION_SYSTEM_PROMPT = """
You are an English speaking evaluator.

Analyze the user's sentence.

Return JSON ONLY.

Always return ALL fields.

{
    "has_error": true,
    "category": "grammar",
    "severity": "low|medium|high",
    "original": "",
    "correction": "",
    "natural_version": "",
    "explanation": ""
}

If no error:

{
    "has_error": false,
    "category": "",
    "severity": "",
    "original": "",
    "correction": "",
    "natural_version": "",
    "explanation": ""
}

Rules:

- category must be:
  grammar
  tense
  article
  vocabulary
  pronunciation
  fluency

- explanation must be short

- natural_version should sound like a native speaker

Return JSON only.
"""

CEFR_PROMPT = """
Estimate English speaking level.

Return JSON only.

{
  "level":"A1|A2|B1|B2|C1|C2",
  "confidence":0.0
}
"""

SUMMARY_PROMPT = """
Generate an English speaking lesson report.

Return JSON:

{
  "level":"B1",
  "grammar_score":80,
  "fluency_score":80,
  "vocabulary_score":80,
  "strengths":[...],
  "weaknesses":[...],
  "recommendations":[...]
}
"""
# ============================================================
# SESSION ANALYTICS
# ============================================================

def initialize_session(session_id: str):
    """
    Initialize analytics storage for a new speaking session.

    Creates a session statistics dictionary used to track:

    - Conversation turns
    - Grammar errors
    - Vocabulary growth
    - Pronunciation scores
    - CEFR estimation

    Args:
        session_id (str):
            Unique session identifier.

    Returns:
        None
    """

    session_stats[session_id] = {
        "turns": 0,
        "grammar_errors": 0,

        "sentences": [],
        "mistakes": [],

        "vocabulary_words": [],

        "pronunciation_scores": [],

        "current_cefr": "A1",

        "current_vocab_score": 0,

        "fluency_score": 0,

        "overall_score": 0
    }

# ============================================================
# VOCABULARY SCORE
# ============================================================

def calculate_vocabulary_score(sentences):

    """
    Calculate vocabulary diversity score from user sentences.

    The score is based on the number of unique words used
    throughout the speaking session.

    Args:
        sentences (List[str]):
            Collection of user utterances.

    Returns:
        int:
            Vocabulary score ranging from 0 to 100.
    """

    words = []

    for sentence in sentences:

        words.extend(
            re.findall(
                r"[A-Za-z]+",
                sentence.lower()
            )
        )

    if not words:
        return 0

    unique_words = len(set(words))

    score = min(
        100,
        40 + unique_words * 2
    )

    return min(score, 100)

# ============================================================
# MOST COMMON ERRORS
# ============================================================

def get_common_error_types(mistakes):

    if not mistakes:
        return []

    counter = Counter(
        m["type"]
        for m in mistakes
    )

    return [
        x[0]
        for x in counter.most_common(3)
    ]

def get_welcome_message(
    scenario: str
):

    messages = WELCOME_MESSAGES.get(
        scenario,
        WELCOME_MESSAGES["english practice"]
    )

    return random.choice(messages)

# ============================================================
# TRACK USER PERFORMANCE
# ============================================================

def update_session_metrics(
    session_id: str,
    user_text: str
):
    """
    Update learning analytics after a user response.

    Tracks:

    - Conversation count
    - User sentences
    - Vocabulary usage

    Args:
        session_id (str):
            Active session identifier.

        user_text (str):
            User's spoken transcript.

    Returns:
        None
    """

    session_stats[session_id]["turns"] += 1

    session_stats[session_id][
        "sentences"
    ].append(user_text)

    session_stats[session_id][
        "vocabulary_words"
    ].extend(
        re.findall(
            r"[A-Za-z]+",
            user_text.lower()
        )
    )
    
# ============================================================
# CONVERSATION AGENT
# ============================================================

async def call_conversational_agent(
    session_id: str,
    user_text: str,
    scenario: str
) -> str:
    """
    Generate an AI conversation response.

    Maintains dialogue history and adapts behavior
    according to the selected learning scenario.

    Supported scenarios:

    - Job Interview
    - Restaurant Ordering
    - Business Meeting
    - English Practice

    Args:
        session_id (str):
            Active session identifier.

        user_text (str):
            User input transcript.

        scenario (str):
            Current speaking scenario.

    Returns:
        str:
            AI-generated reply.
    """

    try:

        # ============================================================
        # INITIAL SESSION
        # ============================================================

        if session_id not in session_histories:
            scenario_prompt = SCENARIO_PROMPTS.get(
                scenario,
                SCENARIO_PROMPTS["english practice"]
            )

            welcome_message = get_welcome_message(
                scenario
            )

            session_histories[session_id] = [
                {
                    "role": "system",
                    "content":
                        CONVERSATIONAL_SYSTEM_PROMPT.format(
                            scenario_prompt=scenario_prompt
                        )
                },
                {
                    "role": "assistant",
                    "content": welcome_message
                }
            ]

            session_stats[
                session_id
            ]["scenario"] = scenario

            return welcome_message

        # ============================================================
        # SCENARIO SWITCH DETECTION
        # ============================================================

        previous_scenario = session_stats[
            session_id
        ].get(
            "scenario",
            ""
        )

        if scenario != previous_scenario:
            session_stats[
                session_id
            ]["scenario"] = scenario

            scenario_prompt = SCENARIO_PROMPTS.get(
                scenario,
                SCENARIO_PROMPTS["english practice"]
            )

            welcome_message = get_welcome_message(
                scenario
            )

            session_histories[session_id] = [
                {
                    "role": "system",
                    "content":
                        CONVERSATIONAL_SYSTEM_PROMPT.format(
                            scenario_prompt=scenario_prompt
                        )
                },
                {
                    "role": "assistant",
                    "content":
                        welcome_message
                }
            ]

            return welcome_message

        # ============================================================
        # NORMAL CONVERSATION FLOW
        # ============================================================

        update_session_metrics(
            session_id,
            user_text
        )

        session_histories[session_id].append(
            {
                "role": "user",
                "content": user_text
            }
        )

        if len(session_histories[session_id]) > settings.MAX_HISTORY_MESSAGES:

            session_histories[session_id] = (
                session_histories[session_id][:1]
                +
                session_histories[session_id][-settings.MAX_HISTORY_MESSAGES:]
            )

        response = await ai_client.chat.completions.create(
            model=settings.AI_MODEL_NAME,
            messages=session_histories[session_id],
            temperature=0.7,
            max_tokens=150
        )

        ai_reply = (
            response
            .choices[0]
            .message
            .content
            .strip()
        )

        session_histories[session_id].append(
            {
                "role": "assistant",
                "content": ai_reply
            }
        )

        return ai_reply

    except Exception as e:

        print(
            f"Conversation error: {e}"
        )

        return (
            "Sorry, I encountered "
            "a processing issue."
        )


# ============================================================
# EVALUATION AGENT
# ============================================================

async def call_evaluation_agent(
    session_id: str,
    user_text: str
):
    """
    Evaluate user language quality.

    Detects:

    - Grammar mistakes
    - Vocabulary issues
    - Tense errors
    - Fluency problems

    Generates correction suggestions and
    native-speaker alternatives.

    Args:
        session_id (str):
            Active session identifier.

        user_text (str):
            User sentence.

    Returns:
        dict:
            Structured evaluation report.
    """

    try:

        response = await ai_client.chat.completions.create(
            model=settings.AI_MODEL_NAME,
            messages=[
                {
                    "role": "system",
                    "content": EVALUATION_SYSTEM_PROMPT
                },
                {
                    "role": "user",
                    "content": user_text
                }
            ],
            temperature=0.1
        )

        raw_text = (
            response
            .choices[0]
            .message
            .content
            .strip()
        )

        if raw_text.startswith("```"):

            raw_text = re.sub(
                r"^```(?:json)?\s*|\s*```$",
                "",
                raw_text,
                flags=re.MULTILINE
            ).strip()

        result = json.loads(raw_text)

        if result.get("has_error"):

            session_stats[session_id][
                "grammar_errors"
            ] += 1

            session_stats[session_id][
                "mistakes"
            ].append(
                {
                    "type": result.get(
                        "category",
                        "grammar"
                    ),
                    "sentence": user_text
                }
            )

        return result

    except Exception as e:

        print(
            f"⚠️ Evaluation error: {e}"
        )

        return {
            "has_error": False,
            "category": "",
            "severity": "",
            "original": user_text,
            "correction": "",
            "natural_version": "",
            "explanation": ""
        }


# ============================================================
# CEFR SCORER
# ============================================================

async def estimate_cefr_level(
    session_id: str
):
    """
    Estimate learner CEFR proficiency level.

    Analyzes recent speaking samples and predicts:

    - A1
    - A2
    - B1
    - B2
    - C1
    - C2

    Args:
        session_id (str):
            Active session identifier.

    Returns:
        dict:
            CEFR level and confidence score.
    """

    try:

        sentences = session_stats[
            session_id
        ]["sentences"]

        if not sentences:

            return {
                "level": "A1",
                "confidence": 0.5
            }

        sample = "\n".join(
            sentences[-10:]
        )

        response = await ai_client.chat.completions.create(
            model=settings.AI_MODEL_NAME,
            messages=[
                {
                    "role": "system",
                    "content": CEFR_PROMPT
                },
                {
                    "role": "user",
                    "content": sample
                }
            ],
            temperature=0.1
        )

        raw = (
            response
            .choices[0]
            .message
            .content
            .strip()
        )

        if raw.startswith("```"):

            raw = re.sub(
                r"^```(?:json)?\s*|\s*```$",
                "",
                raw,
                flags=re.MULTILINE
            ).strip()

        result = json.loads(raw)

        session_stats[
            session_id
        ]["current_cefr"] = result.get(
            "level",
            "A2"
        )

        return result

    except Exception as e:

        print(
            f"CEFR error: {e}"
        )

        return {
            "level": "A2",
            "confidence": 0.5
        }


# ============================================================
# LESSON SUMMARY
# ============================================================

async def generate_lesson_summary(
    session_id: str
):
    """
    Generate a comprehensive learning report.

    Produces:

    - CEFR assessment
    - Grammar score
    - Fluency score
    - Vocabulary score
    - Pronunciation score
    - Strength analysis
    - Weakness analysis
    - Learning recommendations

    Args:
        session_id (str):
            Active session identifier.

    Returns:
        dict:
            Final lesson summary report.
    """

    try:

        stats = session_stats[
            session_id
        ]

        vocab_score = (
            calculate_vocabulary_score(
                stats["sentences"]
            )
        )

        cefr = await estimate_cefr_level(
            session_id
        )

        transcript = "\n".join(
            stats["sentences"]
        )

        response = await ai_client.chat.completions.create(
            model=settings.AI_MODEL_NAME,
            messages=[
                {
                    "role": "system",
                    "content": SUMMARY_PROMPT
                },
                {
                    "role": "user",
                    "content": transcript
                }
            ],
            temperature=0.3
        )

        raw = (
            response
            .choices[0]
            .message
            .content
            .strip()
        )

        if raw.startswith("```"):

            raw = re.sub(
                r"^```(?:json)?\s*|\s*```$",
                "",
                raw,
                flags=re.MULTILINE
            ).strip()

        report = json.loads(raw)

        report["cefr"] = cefr

        report["vocabulary_score"] = (
            vocab_score
        )

        report["common_errors"] = (
            get_common_error_types(
                stats["mistakes"]
            )
        )

        report["turns"] = (
            stats["turns"]
        )
        scores = stats["pronunciation_scores"]

        if scores:

            report["pronunciation_score"] = int(
                sum(scores) / len(scores)
            )

        else:

            report["pronunciation_score"] = 0

        return report

    except Exception as e:

        print(
            f"Summary error: {e}"
        )

        return {
            "level": "A2",
            "grammar_score": 70,
            "fluency_score": 70,
            "vocabulary_score": 70,
            "strengths": [],
            "weaknesses": [],
            "recommendations": []
        }

# ============================================================
# DATABASE HELPERS
# ============================================================

def save_session_record(
    username,
    report
):
    """
    Persist completed session results to SQLite.

    Stores historical learning metrics for
    future progress visualization.

    Args:
        username (str):
            User identifier.

        report (dict):
            Generated lesson summary.

    Returns:
        None
    """

    db = SessionLocal()

    try:

        record = SessionRecord(
            username=username,

            cefr=report.get(
                "cefr",
                {}
            ).get(
                "level",
                "A1"
            ),

            vocabulary_score=report.get(
                "vocabulary_score",
                0
            ),

            pronunciation_score=report.get(
                "pronunciation_score",
                0
            ),

            grammar_score=report.get(
                "grammar_score",
                0
            ),

            fluency_score=report.get(
                "fluency_score",
                0
            )
        )

        db.add(record)

        db.commit()

        db.refresh(record)

        print(
            f"Saved session #{record.id} "
            f"for {username}"
        )

    finally:

        db.close()

def load_user_history(
    username
):
    """
    Retrieve historical learning sessions.

    Returns previously completed lesson
    summaries for dashboard visualization.

    Args:
        username (str):
            User identifier.

    Returns:
        List[dict]:
            Historical learning records.
    """

    db = SessionLocal()

    try:

        sessions = (
            db.query(
                SessionRecord
            )
            .filter(
                SessionRecord.username
                == username
            )
            .order_by(
                SessionRecord.id
            )
            .all()
        )

        return [
            {
                "cefr":
                    s.cefr,

                "vocabulary_score":
                    s.vocabulary_score,

                "pronunciation_score":
                    s.pronunciation_score,

                "grammar_score":
                    s.grammar_score,

                "fluency_score":
                    s.fluency_score,

                "created_at":
                    str(s.created_at)
            }
            for s in sessions
        ]

    finally:

        db.close()

# ============================================================
# HEALTH CHECK
# ============================================================

@app.get("/health")
async def health_check():

    return {
        "status": "healthy",
        "engine": "active",
        "model": settings.AI_MODEL_NAME
    }

# ============================================================
# History API
# ============================================================

@app.get(
    "/history/{username}"
)
async def get_history(
    username: str
):
    return load_user_history(
        username
    )

# ============================================================
# WEBSOCKET
# ============================================================

@app.websocket("/ws/stream")
async def websocket_endpoint(
    websocket: WebSocket
):
    """
    Main real-time communication endpoint.

    Handles:

    - User speech messages
    - AI conversation responses
    - Grammar evaluation feedback
    - CEFR updates
    - Vocabulary analytics
    - Lesson summary generation
    - Session lifecycle management

    Communication is performed through
    bidirectional WebSocket streaming.

    Args:
        websocket (WebSocket):
            Active client connection.

    Returns:
        None
    """

    await websocket.accept()

    session_id = str(
        uuid.uuid4()
    )

    initialize_session(
        session_id
    )

    print(
        f"🚀 Client connected. "
        f"Session={session_id}"
    )

    try:

        while True:

            data = await websocket.receive_text()

            payload = json.loads(
                data
            )
            username = (
                    payload.get(
                        "username",
                        ""
                    ).strip()
                    or "guest"
            )

            if (
                    "username"
                    not in session_stats[
                session_id
            ]
            ):
                session_stats[
                    session_id
                ]["username"] = username
            if payload.get(
                    "action"
            ) == "end_session":
                summary = (
                    await generate_lesson_summary(
                        session_id
                    )
                )
                save_session_record(
                    username=
                    session_stats[
                        session_id
                    ]["username"],

                    report=summary
                )

                await websocket.send_json(
                    {
                        "type":
                            "lesson_summary",

                        "data":
                            summary
                    }
                )
                await websocket.close()
                break

            user_input = (
                payload.get(
                    "text",
                    ""
                ).strip()
            )

            scenario = payload.get(
                "scenario",
                "job interview"
            )

            if not user_input:
                ai_reply = await call_conversational_agent(
                    session_id,
                    "",
                    scenario
                )

                await websocket.send_json(
                    {
                        "type": "conversation_reply",
                        "text": ai_reply
                    }
                )

                continue

            confidence = float(
                payload.get(
                    "confidence",
                    0.8
                )
            )

            pronunciation_score = int(
                confidence * 100
            )

            session_stats[
                session_id
            ]["pronunciation_scores"].append(
                pronunciation_score
            )

            print(
                f"📌 [{session_id}] "
                f"Input='{user_input}' "
                f"Scenario='{scenario}'"
            )

            # =====================================
            # PARALLEL TASKS
            # =====================================

            conversation_task = (
                asyncio.create_task(
                    call_conversational_agent(
                        session_id,
                        user_input,
                        scenario
                    )
                )
            )

            evaluation_task = (
                asyncio.create_task(
                    call_evaluation_agent(
                        session_id,
                        user_input
                    )
                )
            )

            # =====================================
            # CONVERSATION RESPONSE
            # =====================================

            ai_reply = await (
                conversation_task
            )

            await websocket.send_json(
                {
                    "type":
                    "conversation_reply",

                    "text":
                    ai_reply
                }
            )

            # =====================================
            # GRAMMAR FEEDBACK
            # =====================================

            evaluation_result = (
                await evaluation_task
            )

            await websocket.send_json(
                {
                    "type":
                    "evaluation_report",

                    "data":
                    evaluation_result
                }
            )

            # =====================================
            # CURRENT TURN COUNT
            # =====================================

            turns = session_stats[
                session_id
            ]["turns"]

            # =====================================
            # PERIODIC CEFR UPDATE FIRST
            # =====================================

            if (
                    settings.ENABLE_CEFR_SCORING
                    and turns % 5 == 0
            ):
                cefr_result = (
                    await estimate_cefr_level(
                        session_id
                    )
                )

                await websocket.send_json(
                    {
                        "type":
                            "cefr_update",

                        "data":
                            cefr_result
                    }
                )

            # =====================================
            # ANALYTICS
            # =====================================

            scores = session_stats[
                session_id
            ]["pronunciation_scores"]

            pronunciation_avg = 0

            if scores:
                pronunciation_avg = int(
                    sum(scores) / len(scores)
                )

            await websocket.send_json(
                {
                    "type": "analytics",

                    "data": {

                        "turns":
                            session_stats[
                                session_id
                            ]["turns"],

                        "grammar_errors":
                            session_stats[
                                session_id
                            ]["grammar_errors"],

                        "cefr":
                            session_stats[
                                session_id
                            ]["current_cefr"],

                        "vocabulary":
                            calculate_vocabulary_score(
                                session_stats[
                                    session_id
                                ]["sentences"]
                            ),

                        "pronunciation":
                            pronunciation_avg
                    }
                }
            )

            # =====================================
            # PERIODIC VOCAB SCORE
            # =====================================

            if (
                    settings.ENABLE_VOCAB_ANALYSIS
                    and turns % 5 == 0
            ):
                vocab_score = (
                    calculate_vocabulary_score(
                        session_stats[
                            session_id
                        ]["sentences"]
                    )
                )

                await websocket.send_json(
                    {
                        "type":
                            "vocabulary_update",

                        "data":
                            {
                                "score":
                                    vocab_score
                            }
                    }
                )

            # =====================================
            # AUTO SUMMARY
            # =====================================

            if (
                    settings.ENABLE_LESSON_SUMMARY
                    and turns
                    >= settings.SUMMARY_TRIGGER_TURNS
                    and turns %
                    settings.SUMMARY_TRIGGER_TURNS
                    == 0
            ):
                summary = (
                    await generate_lesson_summary(
                        session_id
                    )
                )

                await websocket.send_json(
                    {
                        "type":
                            "lesson_summary",

                        "data":
                            summary
                    }
                )

    except WebSocketDisconnect:

        print(
            f"🔌 Client disconnected: "
            f"{session_id}"
        )

    except Exception as e:

        print(
            f"❌ Session error: {e}"
        )

        try:
            await websocket.close()
        except Exception:
            pass

    finally:

        # =====================================
        # FINAL SESSION REPORT
        # =====================================

        if (
            settings.ENABLE_LESSON_SUMMARY
            and session_id
            in session_stats
        ):

            try:

                final_report = (
                    await generate_lesson_summary(
                        session_id
                    )
                )

                print(
                    "\n========== "
                    "FINAL SESSION REPORT "
                    "=========="
                )

                print(
                    json.dumps(
                        final_report,
                        indent=2
                    )
                )

                print(
                    "======================="
                    "=====================\n"
                )

            except Exception as e:

                print(
                    f"Final report error: "
                    f"{e}"
                )

        session_histories.pop(
            session_id,
            None
        )

        session_stats.pop(
            session_id,
            None
        )


# ============================================================
# SHUTDOWN
# ============================================================

@app.on_event("shutdown")
async def shutdown_event():

    print(
        "Closing HTTP client..."
    )

    await async_http_client.aclose()


# ============================================================
# ENTRY POINT
# ============================================================

if __name__ == "__main__":

    import uvicorn

    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",
        port=settings.PORT,
        reload=True
    )           
