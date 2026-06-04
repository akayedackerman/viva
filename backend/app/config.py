import os
from dotenv import load_dotenv

load_dotenv()


class Config:

    # ============================================================
    # LLM CONFIGURATION
    # ============================================================

    AI_API_KEY = os.getenv(
        "AI_API_KEY",
        ""
    )

    AI_BASE_URL = os.getenv(
        "AI_BASE_URL",
        "https://dashscope.aliyuncs.com/compatible-mode/v1"
    )

    AI_MODEL_NAME = os.getenv(
        "AI_MODEL_NAME",
        "qwen-turbo"
    )

    # ============================================================
    # SERVER
    # ============================================================

    PORT = int(
        os.getenv("PORT", 8000)
    )

    # ============================================================
    # SPEAKING COACH SETTINGS
    # ============================================================

    MAX_HISTORY_MESSAGES = int(
        os.getenv(
            "MAX_HISTORY_MESSAGES",
            20
        )
    )

    SUMMARY_TRIGGER_TURNS = int(
        os.getenv(
            "SUMMARY_TRIGGER_TURNS",
            10
        )
    )

    # ============================================================
    # CEFR
    # ============================================================

    ENABLE_CEFR_SCORING = os.getenv(
        "ENABLE_CEFR_SCORING",
        "true"
    ).lower() == "true"

    # ============================================================
    # VOCABULARY ANALYSIS
    # ============================================================

    ENABLE_VOCAB_ANALYSIS = os.getenv(
        "ENABLE_VOCAB_ANALYSIS",
        "true"
    ).lower() == "true"

    # ============================================================
    # LESSON SUMMARY
    # ============================================================

    ENABLE_LESSON_SUMMARY = os.getenv(
        "ENABLE_LESSON_SUMMARY",
        "true"
    ).lower() == "true"

    # ============================================================
    # PRONUNCIATION
    # ============================================================

    ENABLE_PRONUNCIATION = os.getenv(
        "ENABLE_PRONUNCIATION",
        "false"
    ).lower() == "true"

    PRONUNCIATION_PROVIDER = os.getenv(
        "PRONUNCIATION_PROVIDER",
        "none"
    )


settings = Config()
