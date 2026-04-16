from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime


# ── File Schemas ──────────────────────────────────────────────────────────────

class FileUploadResponse(BaseModel):
    id: str
    filename: str
    original_filename: str
    file_type: str
    file_size: int
    description: Optional[str]
    tags: Optional[str]
    chunk_count: int
    status: str
    created_at: datetime
    expiry_date: Optional[datetime]

    class Config:
        from_attributes = True


class FileUpdateRequest(BaseModel):
    description: Optional[str] = None
    tags: Optional[str] = None
    llm_model: Optional[str] = None


class FileListResponse(BaseModel):
    files: List[FileUploadResponse]
    total: int
    total_chunks: int


# ── Chat Schemas ──────────────────────────────────────────────────────────────

class ChatRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=4000)
    file_ids: Optional[List[str]] = None   # None = search all files
    session_id: Optional[str] = None
    llm_model: Optional[str] = None
    top_k: Optional[int] = Field(default=6, ge=1, le=20)
    stream: bool = False


class SourceChunk(BaseModel):
    file_id: str
    filename: str
    content: str
    page: Optional[int]
    chunk_index: int
    score: float


class ChatResponse(BaseModel):
    answer: str
    session_id: str
    message_id: str
    sources: List[SourceChunk]
    model_used: str
    response_time: float


class SessionCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    file_ids: Optional[List[str]] = None
    llm_model: Optional[str] = None


class SessionResponse(BaseModel):
    id: str
    title: str
    file_ids: Optional[str]
    llm_model: str
    message_count: int
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class MessageResponse(BaseModel):
    id: str
    session_id: str
    role: str
    content: str
    sources: Optional[str]
    response_time: Optional[float]
    created_at: datetime

    class Config:
        from_attributes = True


# ── Stats Schemas ─────────────────────────────────────────────────────────────

class StatsResponse(BaseModel):
    total_files: int
    total_chunks: int
    total_sessions: int
    total_messages: int
    files_by_type: dict
    storage_used_mb: float
    available_models: List[str]
    embed_model: str
    default_llm: str


# ── Model Schemas ─────────────────────────────────────────────────────────────

class ModelInfo(BaseModel):
    name: str
    size: Optional[str]
    modified: Optional[str]
