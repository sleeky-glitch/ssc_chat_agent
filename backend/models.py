from datetime import datetime
from sqlalchemy import Column, String, Integer, DateTime, Text, Float, Boolean
from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    pass


class FileRecord(Base):
    __tablename__ = "files"

    id = Column(String, primary_key=True, index=True)
    filename = Column(String, nullable=False)
    original_filename = Column(String, nullable=False)
    file_type = Column(String, nullable=False)
    file_size = Column(Integer, nullable=False)          # bytes
    description = Column(Text, nullable=True)
    tags = Column(String, nullable=True)                 # comma-separated
    chunk_count = Column(Integer, default=0)
    status = Column(String, default="processing")        # processing | ready | error
    error_message = Column(Text, nullable=True)
    collection_name = Column(String, nullable=False)
    llm_model = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    expiry_date = Column(DateTime, nullable=True)
    is_active = Column(Boolean, default=True)


class ChatSession(Base):
    __tablename__ = "chat_sessions"

    id = Column(String, primary_key=True, index=True)
    title = Column(String, nullable=False)
    file_ids = Column(Text, nullable=True)               # JSON list of file IDs
    llm_model = Column(String, nullable=False)
    message_count = Column(Integer, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id = Column(String, primary_key=True, index=True)
    session_id = Column(String, nullable=False, index=True)
    role = Column(String, nullable=False)               # user | assistant
    content = Column(Text, nullable=False)
    sources = Column(Text, nullable=True)               # JSON list of source chunks
    tokens_used = Column(Integer, nullable=True)
    response_time = Column(Float, nullable=True)        # seconds
    created_at = Column(DateTime, default=datetime.utcnow)
