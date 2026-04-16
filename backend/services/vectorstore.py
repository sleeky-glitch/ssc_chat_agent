"""
Vector store service using ChromaDB + Ollama embeddings.
"""
import uuid
from typing import List, Tuple, Optional

import chromadb
from chromadb.config import Settings as ChromaSettings
from langchain_core.documents import Document
from langchain_ollama import OllamaEmbeddings
from langchain_chroma import Chroma

from config import settings


# ── Singleton clients ─────────────────────────────────────────────────────────

_chroma_client: Optional[chromadb.PersistentClient] = None
_embeddings: Optional[OllamaEmbeddings] = None


def get_chroma_client() -> chromadb.PersistentClient:
    global _chroma_client
    if _chroma_client is None:
        _chroma_client = chromadb.PersistentClient(
            path=str(settings.CHROMA_DIR),
            settings=ChromaSettings(anonymized_telemetry=False),
        )
    return _chroma_client


def get_embeddings() -> OllamaEmbeddings:
    global _embeddings
    if _embeddings is None:
        _embeddings = OllamaEmbeddings(
            model=settings.EMBED_MODEL,
            base_url=settings.OLLAMA_BASE_URL,
        )
    return _embeddings


# ── Collection helpers ────────────────────────────────────────────────────────

MASTER_COLLECTION = "ssc_documents"


def get_vectorstore() -> Chroma:
    """Return the shared Chroma vectorstore."""
    return Chroma(
        client=get_chroma_client(),
        collection_name=MASTER_COLLECTION,
        embedding_function=get_embeddings(),
    )


# ── Indexing ──────────────────────────────────────────────────────────────────

def add_documents(file_id: str, chunks: List[Document]) -> int:
    """Embed and store chunks for a file. Returns number of chunks stored."""
    vs = get_vectorstore()
    ids = [f"{file_id}_{i}" for i in range(len(chunks))]

    # Tag each chunk with the file_id
    for chunk in chunks:
        chunk.metadata["file_id"] = file_id

    vs.add_documents(documents=chunks, ids=ids)
    return len(chunks)


def delete_documents(file_id: str) -> int:
    """Remove all chunks for a given file_id. Returns count deleted."""
    client = get_chroma_client()
    try:
        col = client.get_collection(MASTER_COLLECTION)
        results = col.get(where={"file_id": file_id}, include=["documents"])
        ids = results["ids"]
        if ids:
            col.delete(ids=ids)
        return len(ids)
    except Exception:
        return 0


def similarity_search(
    query: str,
    file_ids: Optional[List[str]] = None,
    top_k: int = 6,
) -> List[Tuple[Document, float]]:
    """Search for similar documents, optionally filtered by file_ids."""
    vs = get_vectorstore()

    filter_dict = None
    if file_ids:
        if len(file_ids) == 1:
            filter_dict = {"file_id": file_ids[0]}
        else:
            filter_dict = {"file_id": {"$in": file_ids}}

    results = vs.similarity_search_with_relevance_scores(
        query=query,
        k=top_k,
        filter=filter_dict,
    )
    return results


def count_chunks_for_file(file_id: str) -> int:
    """Count how many chunks are stored for a file."""
    client = get_chroma_client()
    try:
        col = client.get_collection(MASTER_COLLECTION)
        results = col.get(where={"file_id": file_id}, include=[])
        return len(results["ids"])
    except Exception:
        return 0


def get_collection_stats() -> dict:
    """Return total chunk count across all files."""
    client = get_chroma_client()
    try:
        col = client.get_collection(MASTER_COLLECTION)
        return {"total_chunks": col.count()}
    except Exception:
        return {"total_chunks": 0}
