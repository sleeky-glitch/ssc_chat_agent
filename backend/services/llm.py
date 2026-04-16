"""
LLM service — wraps Ollama chat completions with RAG context injection.
"""
import time
from typing import List, AsyncGenerator

from langchain_ollama import ChatOllama
from langchain_core.messages import HumanMessage, SystemMessage, AIMessage
from langchain_core.documents import Document

from config import settings


SSC_SYSTEM_PROMPT = """You are an expert AI assistant for SSC (Staff Selection Commission) exam preparation and government job guidance. 
You have access to relevant documents provided by the user.

When answering:
- Be precise, factual, and base your answers on the provided context documents.
- If the context doesn't contain enough information, clearly state that and provide what general knowledge you have.
- Structure longer answers with bullet points or numbered lists when appropriate.
- Cite which document/section your answer comes from when possible.
- For SSC-related topics (syllabus, exam patterns, cutoffs, eligibility), be especially accurate.

Context Documents:
{context}

If no context is provided, answer from your general knowledge while noting this."""


def build_context_string(docs_with_scores: list) -> str:
    """Format retrieved documents into a context string."""
    if not docs_with_scores:
        return "No relevant documents found."

    parts = []
    for i, (doc, score) in enumerate(docs_with_scores, 1):
        filename = doc.metadata.get("filename", "Unknown")
        page = doc.metadata.get("page", "")
        page_info = f" (Page {page})" if page else ""
        parts.append(
            f"[Source {i}: {filename}{page_info} | Relevance: {score:.2f}]\n{doc.page_content}"
        )
    return "\n\n---\n\n".join(parts)


def get_llm(model: str = None, stream: bool = False) -> ChatOllama:
    model = model or settings.DEFAULT_LLM_MODEL
    return ChatOllama(
        model=model,
        base_url=settings.OLLAMA_BASE_URL,
        temperature=0.1,
        num_ctx=8192,
    )


async def generate_answer(
    question: str,
    docs_with_scores: list,
    model: str = None,
    history: List[dict] = None,
) -> tuple[str, float]:
    """
    Generate a RAG answer. Returns (answer_text, response_time_seconds).
    """
    start = time.time()
    llm = get_llm(model)

    context = build_context_string(docs_with_scores)
    system_content = SSC_SYSTEM_PROMPT.format(context=context)

    messages = [SystemMessage(content=system_content)]

    # Add conversation history
    if history:
        for msg in history[-6:]:  # last 3 turns
            if msg["role"] == "user":
                messages.append(HumanMessage(content=msg["content"]))
            elif msg["role"] == "assistant":
                messages.append(AIMessage(content=msg["content"]))

    messages.append(HumanMessage(content=question))

    response = await llm.ainvoke(messages)
    elapsed = time.time() - start
    return response.content, elapsed


async def stream_answer(
    question: str,
    docs_with_scores: list,
    model: str = None,
    history: List[dict] = None,
) -> AsyncGenerator[str, None]:
    """Stream the answer token by token."""
    llm = get_llm(model)

    context = build_context_string(docs_with_scores)
    system_content = SSC_SYSTEM_PROMPT.format(context=context)

    messages = [SystemMessage(content=system_content)]

    if history:
        for msg in history[-6:]:
            if msg["role"] == "user":
                messages.append(HumanMessage(content=msg["content"]))
            elif msg["role"] == "assistant":
                messages.append(AIMessage(content=msg["content"]))

    messages.append(HumanMessage(content=question))

    async for chunk in llm.astream(messages):
        if chunk.content:
            yield chunk.content


async def get_available_models() -> List[str]:
    """Fetch available Ollama models."""
    import httpx
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(f"{settings.OLLAMA_BASE_URL}/api/tags")
            data = resp.json()
            return [m["name"] for m in data.get("models", [])]
    except Exception:
        return [settings.DEFAULT_LLM_MODEL]
