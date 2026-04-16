"""
SSC Chat Agent — FastAPI entry point.
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from config import settings
from database import init_db
from routes.files import router as files_router
from routes.chat import router as chat_router
from routes.stats import router as stats_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    await init_db()
    print(f"✅ SSC Chat Agent started — DB ready, uploads at {settings.UPLOAD_DIR}")
    yield
    # Shutdown
    print("👋 Shutting down SSC Chat Agent")


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="AI-powered document Q&A agent for SSC preparation using Ollama LLMs.",
    lifespan=lifespan,
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Routers
app.include_router(files_router, prefix="/api/v1")
app.include_router(chat_router, prefix="/api/v1")
app.include_router(stats_router, prefix="/api/v1")


@app.get("/api/v1/health")
async def health():
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "embed_model": settings.EMBED_MODEL,
        "default_llm": settings.DEFAULT_LLM_MODEL,
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
