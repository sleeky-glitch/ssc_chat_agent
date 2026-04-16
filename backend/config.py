from pydantic_settings import BaseSettings
from pathlib import Path
from typing import List


class Settings(BaseSettings):
    # App
    APP_NAME: str = "SSC Chat Agent"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = False

    # Server
    BACKEND_PORT: int = 8100
    SERVER_IP: str = "192.168.100.182"

    # Paths
    BASE_DIR: Path = Path(__file__).parent
    PROJECT_ROOT: Path = BASE_DIR.parent
    UPLOAD_DIR: Path = BASE_DIR / "uploads"
    CHROMA_DIR: Path = BASE_DIR / "chroma_db"
    # Use a single DB file at project root so Alembic and backend share the same schema
    SQLITE_PATH: Path = (Path(__file__).parent.parent / "ssc_agent.db").resolve()
    SQLITE_DB: str = f"sqlite+aiosqlite:///{SQLITE_PATH}"

    # Ollama
    OLLAMA_BASE_URL: str = "http://localhost:11434"
    EMBED_MODEL: str = "nomic-embed-text:latest"
    DEFAULT_LLM_MODEL: str = "deepseek-r1:14b-qwen-distill-fp16"

    # RAG
    CHUNK_SIZE: int = 1000
    CHUNK_OVERLAP: int = 200
    TOP_K_RESULTS: int = 6

    # CORS — populated by find_ports.py
    ALLOWED_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://localhost:5200",
        "http://192.168.100.182:5200",
        "http://ssc-app.192.168.100.182.nip.io:5200",
        "https://ssc-app.beyondatagroup.com",
    ]

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"
        extra = "ignore"   # ignore FRONTEND_PORT and other non-Settings vars


settings = Settings()

# Ensure directories exist
settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
settings.CHROMA_DIR.mkdir(parents=True, exist_ok=True)
