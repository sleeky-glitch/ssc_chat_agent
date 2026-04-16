"""
Chat routes: sessions, messages, streaming chat with RAG.
"""
import uuid
import json
import time
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from database import get_db
from models import ChatSession, ChatMessage, FileRecord
from schemas import (
    ChatRequest, ChatResponse, SourceChunk,
    SessionCreateRequest, SessionResponse, MessageResponse,
)
from services.vectorstore import similarity_search
from services.llm import generate_answer, stream_answer
from config import settings


router = APIRouter(prefix="/chat", tags=["chat"])


# ── Sessions ──────────────────────────────────────────────────────────────────

@router.post("/sessions", response_model=SessionResponse, status_code=201)
async def create_session(payload: SessionCreateRequest, db: AsyncSession = Depends(get_db)):
    session = ChatSession(
        id=str(uuid.uuid4()),
        title=payload.title,
        file_ids=json.dumps(payload.file_ids) if payload.file_ids else None,
        llm_model=payload.llm_model or settings.DEFAULT_LLM_MODEL,
    )
    db.add(session)
    await db.commit()
    await db.refresh(session)
    return session


@router.get("/sessions", response_model=List[SessionResponse])
async def list_sessions(db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(ChatSession).order_by(ChatSession.updated_at.desc())
    )
    return result.scalars().all()


@router.get("/sessions/{session_id}", response_model=SessionResponse)
async def get_session(session_id: str, db: AsyncSession = Depends(get_db)):
    session = await db.get(ChatSession, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    return session


@router.delete("/sessions/{session_id}", status_code=204)
async def delete_session(session_id: str, db: AsyncSession = Depends(get_db)):
    session = await db.get(ChatSession, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    # Delete messages
    msgs = await db.execute(
        select(ChatMessage).where(ChatMessage.session_id == session_id)
    )
    for msg in msgs.scalars().all():
        await db.delete(msg)
    await db.delete(session)
    await db.commit()


@router.get("/sessions/{session_id}/messages", response_model=List[MessageResponse])
async def get_messages(session_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.session_id == session_id)
        .order_by(ChatMessage.created_at.asc())
    )
    return result.scalars().all()


# ── Chat ──────────────────────────────────────────────────────────────────────

@router.post("/ask", response_model=ChatResponse)
async def ask(payload: ChatRequest, db: AsyncSession = Depends(get_db)):
    """Non-streaming RAG chat."""
    # Resolve or create session
    session_id = payload.session_id
    if session_id:
        session = await db.get(ChatSession, session_id)
        if not session:
            raise HTTPException(status_code=404, detail="Session not found")
    else:
        session = ChatSession(
            id=str(uuid.uuid4()),
            title=payload.question[:60],
            file_ids=json.dumps(payload.file_ids) if payload.file_ids else None,
            llm_model=payload.llm_model or settings.DEFAULT_LLM_MODEL,
        )
        db.add(session)
        await db.flush()
        session_id = session.id

    # Retrieve history
    hist_result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.session_id == session_id)
        .order_by(ChatMessage.created_at.asc())
    )
    history = [
        {"role": m.role, "content": m.content}
        for m in hist_result.scalars().all()
    ]

    # Similarity search
    docs_with_scores = similarity_search(
        query=payload.question,
        file_ids=payload.file_ids,
        top_k=payload.top_k or settings.TOP_K_RESULTS,
    )

    model = payload.llm_model or session.llm_model or settings.DEFAULT_LLM_MODEL
    answer, elapsed = await generate_answer(payload.question, docs_with_scores, model, history)

    # Build sources
    sources = []
    for doc, score in docs_with_scores:
        meta = doc.metadata
        sources.append(SourceChunk(
            file_id=meta.get("file_id", ""),
            filename=meta.get("filename", "unknown"),
            content=doc.page_content[:400],
            page=meta.get("page"),
            chunk_index=meta.get("chunk_index", 0),
            score=round(score, 4),
        ))

    # Persist messages
    user_msg = ChatMessage(
        id=str(uuid.uuid4()),
        session_id=session_id,
        role="user",
        content=payload.question,
    )
    assistant_msg = ChatMessage(
        id=str(uuid.uuid4()),
        session_id=session_id,
        role="assistant",
        content=answer,
        sources=json.dumps([s.model_dump() for s in sources]),
        response_time=elapsed,
    )
    db.add(user_msg)
    db.add(assistant_msg)
    session.message_count = (session.message_count or 0) + 2
    await db.commit()

    return ChatResponse(
        answer=answer,
        session_id=session_id,
        message_id=assistant_msg.id,
        sources=sources,
        model_used=model,
        response_time=elapsed,
    )


@router.post("/ask/stream")
async def ask_stream(payload: ChatRequest, db: AsyncSession = Depends(get_db)):
    """Streaming RAG chat — returns Server-Sent Events."""
    # Resolve session
    session_id = payload.session_id
    if session_id:
        session = await db.get(ChatSession, session_id)
        if not session:
            raise HTTPException(status_code=404, detail="Session not found")
    else:
        session = ChatSession(
            id=str(uuid.uuid4()),
            title=payload.question[:60],
            file_ids=json.dumps(payload.file_ids) if payload.file_ids else None,
            llm_model=payload.llm_model or settings.DEFAULT_LLM_MODEL,
        )
        db.add(session)
        await db.flush()
        await db.commit()
        session_id = session.id

    # Get history
    hist_result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.session_id == session_id)
        .order_by(ChatMessage.created_at.asc())
    )
    history = [{"role": m.role, "content": m.content} for m in hist_result.scalars().all()]

    docs_with_scores = similarity_search(
        query=payload.question,
        file_ids=payload.file_ids,
        top_k=payload.top_k or settings.TOP_K_RESULTS,
    )

    model = payload.llm_model or session.llm_model or settings.DEFAULT_LLM_MODEL

    # Sources metadata to send first
    sources = []
    for doc, score in docs_with_scores:
        meta = doc.metadata
        sources.append({
            "file_id": meta.get("file_id", ""),
            "filename": meta.get("filename", "unknown"),
            "content": doc.page_content[:400],
            "page": meta.get("page"),
            "chunk_index": meta.get("chunk_index", 0),
            "score": round(score, 4),
        })

    async def event_generator():
        # Send session_id and sources first
        yield f"data: {json.dumps({'type': 'meta', 'session_id': session_id, 'sources': sources})}\n\n"

        full_answer = []
        start = time.time()
        async for token in stream_answer(payload.question, docs_with_scores, model, history):
            full_answer.append(token)
            yield f"data: {json.dumps({'type': 'token', 'content': token})}\n\n"

        elapsed = time.time() - start
        answer_text = "".join(full_answer)

        # Persist
        from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
        from config import settings as cfg
        engine2 = create_async_engine(cfg.SQLITE_DB, echo=False)
        Sess2 = async_sessionmaker(engine2, class_=AsyncSession, expire_on_commit=False)
        async with Sess2() as s2:
            sess_obj = await s2.get(ChatSession, session_id)
            user_msg = ChatMessage(id=str(uuid.uuid4()), session_id=session_id, role="user", content=payload.question)
            asst_msg = ChatMessage(
                id=str(uuid.uuid4()), session_id=session_id, role="assistant",
                content=answer_text, sources=json.dumps(sources), response_time=elapsed,
            )
            s2.add(user_msg)
            s2.add(asst_msg)
            if sess_obj:
                sess_obj.message_count = (sess_obj.message_count or 0) + 2
            await s2.commit()
        await engine2.dispose()

        yield f"data: {json.dumps({'type': 'done', 'response_time': elapsed})}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")
