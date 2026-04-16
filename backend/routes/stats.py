"""
Stats & model info routes.
"""
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func

from database import get_db
from models import FileRecord, ChatSession, ChatMessage
from schemas import StatsResponse, ModelInfo
from services.vectorstore import get_collection_stats
from services.llm import get_available_models
from config import settings


router = APIRouter(prefix="/stats", tags=["stats"])


@router.get("", response_model=StatsResponse)
async def get_stats(db: AsyncSession = Depends(get_db)):
    # File counts
    files_result = await db.execute(
        select(FileRecord).where(FileRecord.is_active == True)
    )
    files = files_result.scalars().all()

    total_files = len(files)
    total_chunks = sum(f.chunk_count for f in files)
    storage_bytes = sum(f.file_size for f in files)

    files_by_type: dict = {}
    for f in files:
        files_by_type[f.file_type] = files_by_type.get(f.file_type, 0) + 1

    # Session / message counts
    sess_count = await db.scalar(select(func.count()).select_from(ChatSession))
    msg_count = await db.scalar(select(func.count()).select_from(ChatMessage))

    # Available models
    models = await get_available_models()

    return StatsResponse(
        total_files=total_files,
        total_chunks=total_chunks,
        total_sessions=sess_count or 0,
        total_messages=msg_count or 0,
        files_by_type=files_by_type,
        storage_used_mb=round(storage_bytes / (1024 * 1024), 2),
        available_models=models,
        embed_model=settings.EMBED_MODEL,
        default_llm=settings.DEFAULT_LLM_MODEL,
    )


@router.get("/models")
async def list_models():
    """List all available Ollama models."""
    models = await get_available_models()
    return {
        "models": models,
        "default_model": settings.DEFAULT_LLM_MODEL,
    }
