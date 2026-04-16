"""
Document processor: reads PDF, DOCX, TXT, CSV, XLSX → LangChain Documents
"""
import os
from pathlib import Path
from typing import List

from langchain_core.documents import Document
try:
    from langchain_text_splitters import RecursiveCharacterTextSplitter
except ImportError:
    from langchain.text_splitter import RecursiveCharacterTextSplitter
from config import settings


def load_document(file_path: Path, original_filename: str) -> List[Document]:
    """Load a file and return a list of LangChain Document objects."""
    suffix = Path(original_filename).suffix.lower()

    if suffix == ".pdf":
        return _load_pdf(file_path, original_filename)
    elif suffix == ".docx":
        return _load_docx(file_path, original_filename)
    elif suffix == ".txt":
        return _load_txt(file_path, original_filename)
    elif suffix == ".csv":
        return _load_csv(file_path, original_filename)
    elif suffix in (".xlsx", ".xls"):
        return _load_excel(file_path, original_filename)
    elif suffix == ".md":
        return _load_txt(file_path, original_filename)
    else:
        raise ValueError(f"Unsupported file type: {suffix}")


def _load_pdf(file_path: Path, filename: str) -> List[Document]:
    from pypdf import PdfReader
    reader = PdfReader(str(file_path))
    docs = []
    for i, page in enumerate(reader.pages):
        text = page.extract_text() or ""
        if text.strip():
            docs.append(Document(
                page_content=text,
                metadata={"filename": filename, "page": i + 1, "source": filename}
            ))
    return docs


def _load_docx(file_path: Path, filename: str) -> List[Document]:
    from docx import Document as DocxDocument
    doc = DocxDocument(str(file_path))
    full_text = "\n".join([para.text for para in doc.paragraphs if para.text.strip()])
    return [Document(
        page_content=full_text,
        metadata={"filename": filename, "page": 1, "source": filename}
    )]


def _load_txt(file_path: Path, filename: str) -> List[Document]:
    with open(file_path, "r", encoding="utf-8", errors="replace") as f:
        text = f.read()
    return [Document(
        page_content=text,
        metadata={"filename": filename, "page": 1, "source": filename}
    )]


def _load_csv(file_path: Path, filename: str) -> List[Document]:
    import pandas as pd
    df = pd.read_csv(file_path)
    # Convert each row to readable text
    rows_text = df.to_string(index=False)
    return [Document(
        page_content=rows_text,
        metadata={"filename": filename, "page": 1, "source": filename}
    )]


def _load_excel(file_path: Path, filename: str) -> List[Document]:
    import pandas as pd
    xl = pd.ExcelFile(file_path)
    docs = []
    for sheet_name in xl.sheet_names:
        df = xl.parse(sheet_name)
        rows_text = f"Sheet: {sheet_name}\n{df.to_string(index=False)}"
        docs.append(Document(
            page_content=rows_text,
            metadata={"filename": filename, "page": 1, "sheet": sheet_name, "source": filename}
        ))
    return docs


def split_documents(docs: List[Document]) -> List[Document]:
    """Split documents into chunks for embedding."""
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=settings.CHUNK_SIZE,
        chunk_overlap=settings.CHUNK_OVERLAP,
        separators=["\n\n", "\n", ". ", " ", ""],
    )
    chunks = splitter.split_documents(docs)
    # Add chunk index to metadata
    for i, chunk in enumerate(chunks):
        chunk.metadata["chunk_index"] = i
    return chunks
