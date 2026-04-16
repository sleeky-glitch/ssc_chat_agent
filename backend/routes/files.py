"""
File management routes: upload, list, get, update, delete.
"""
import uuid
import shutil
import json
from pathlib import Path
from typing import Optional, List
from datetime import datetime

from fastapi import APIRouter, UploadFile, File, Form, Depends, HTTPException, BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func

from database import get_db
from models import FileRecord
from schemas import FileUploadResponse, FileUpdateRequest, FileListResponse
from services.document_processor import load_document, split_documents
from services.vectorstore import add_documents, delete_documents, count_chunks_for_file
from config import settings


router = APIRouter(prefix="/files", tags=["files"])

ALLOWED_TYPES = {
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".txt": "text/plain",
    ".csv": "text/csv",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".md": "text/markdown",
}
MAX_FILE_SIZE = 50 * 1024 * 1024  # 50 MB


async def _process_file(file_id: str, file_path: Path, original_filename: str, db_url: str):
    """Background task: embed & store file chunks."""
    from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker

    engine = create_async_engine(db_url, echo=False)
    SessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    async with SessionLocal() as session:
        record = await session.get(FileRecord, file_id)
        if not record:
            return
        try:
            docs = load_document(file_path, original_filename)
            chunks = split_documents(docs)
            count = add_documents(file_id, chunks)

            record.chunk_count = count
            record.status = "ready"
            await session.commit()
        except Exception as e:
            record.status = "error"
            record.error_message = str(e)[:500]
            await session.commit()
        finally:
            await engine.dispose()


@router.post("/upload", response_model=FileUploadResponse, status_code=201)
async def upload_file(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    description: Optional[str] = Form(None),
    tags: Optional[str] = Form(None),
    llm_model: Optional[str] = Form(None),
    expiry_date: Optional[str] = Form(None),
    db: AsyncSession = Depends(get_db),
):
    suffix = Path(file.filename).suffix.lower()
    if suffix not in ALLOWED_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{suffix}'. Allowed: {list(ALLOWED_TYPES.keys())}"
        )

    # Read file bytes
    content = await file.read()
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(status_code=400, detail="File exceeds 50 MB limit.")

    file_id = str(uuid.uuid4())
    safe_name = f"{file_id}{suffix}"
    file_path = settings.UPLOAD_DIR / safe_name

    with open(file_path, "wb") as f:
        f.write(content)

    record = FileRecord(
        id=file_id,
        filename=safe_name,
        original_filename=file.filename,
        file_type=suffix.lstrip("."),
        file_size=len(content),
        description=description,
        tags=tags,
        llm_model=llm_model or settings.DEFAULT_LLM_MODEL,
        collection_name="ssc_documents",
        status="processing",
        expiry_date=datetime.fromisoformat(expiry_date) if expiry_date else None,
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)

    background_tasks.add_task(
        _process_file, file_id, file_path, file.filename, settings.SQLITE_DB
    )

    return record


@router.get("", response_model=FileListResponse)
async def list_files(
    status: Optional[str] = None,
    file_type: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
):
    query = select(FileRecord).where(FileRecord.is_active == True)
    if status:
        query = query.where(FileRecord.status == status)
    if file_type:
        query = query.where(FileRecord.file_type == file_type)
    query = query.order_by(FileRecord.created_at.desc())

    result = await db.execute(query)
    files = result.scalars().all()

    total_chunks = sum(f.chunk_count for f in files)
    return FileListResponse(files=list(files), total=len(files), total_chunks=total_chunks)


@router.get("/{file_id}", response_model=FileUploadResponse)
async def get_file(file_id: str, db: AsyncSession = Depends(get_db)):
    record = await db.get(FileRecord, file_id)
    if not record or not record.is_active:
        raise HTTPException(status_code=404, detail="File not found")
    return record


@router.patch("/{file_id}", response_model=FileUploadResponse)
async def update_file(
    file_id: str,
    payload: FileUpdateRequest,
    db: AsyncSession = Depends(get_db),
):
    record = await db.get(FileRecord, file_id)
    if not record or not record.is_active:
        raise HTTPException(status_code=404, detail="File not found")

    if payload.description is not None:
        record.description = payload.description
    if payload.tags is not None:
        record.tags = payload.tags
    if payload.llm_model is not None:
        record.llm_model = payload.llm_model

    await db.commit()
    await db.refresh(record)
    return record


@router.delete("/{file_id}", status_code=204)
async def delete_file(file_id: str, db: AsyncSession = Depends(get_db)):
    record = await db.get(FileRecord, file_id)
    if not record or not record.is_active:
        raise HTTPException(status_code=404, detail="File not found")

    # Remove vectors
    delete_documents(file_id)

    # Remove physical file
    file_path = settings.UPLOAD_DIR / record.filename
    if file_path.exists():
        file_path.unlink()

    # Soft delete
    record.is_active = False
    record.status = "deleted"
    await db.commit()


@router.post("/{file_id}/reprocess", response_model=FileUploadResponse)
async def reprocess_file(
    file_id: str,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    """Re-embed a file (useful after model changes)."""
    record = await db.get(FileRecord, file_id)
    if not record or not record.is_active:
        raise HTTPException(status_code=404, detail="File not found")

    file_path = settings.UPLOAD_DIR / record.filename
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Physical file missing")

    # Remove old vectors
    delete_documents(file_id)
    record.status = "processing"
    record.chunk_count = 0
    await db.commit()

    background_tasks.add_task(
        _process_file, file_id, file_path, record.original_filename, settings.SQLITE_DB
    )
    await db.refresh(record)
    return record
