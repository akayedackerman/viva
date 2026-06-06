from datetime import datetime
from sqlalchemy import (
    Column,
    Integer,
    String,
    Float,
    Text,
    DateTime
)

from sqlalchemy.orm import declarative_base

Base = declarative_base()


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True)

    username = Column(String, unique=True)

    average_cefr = Column(String)

    average_vocab = Column(Float)

    average_pronunciation = Column(Float)


class SessionRecord(Base):
    __tablename__ = "sessions"

    id = Column(Integer, primary_key=True)

    username = Column(String)

    cefr = Column(String)

    vocabulary_score = Column(Float)

    pronunciation_score = Column(Float)

    grammar_score = Column(Float)

    fluency_score = Column(Float)
    
    created_at = Column(
        DateTime,
        default=datetime.utcnow
    )