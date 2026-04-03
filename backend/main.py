import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import get_settings
from app.core.database import init_db
from app.api.routes import router
from app.services.embedding_service import get_vector_store

settings = get_settings()
logging.basicConfig(level=settings.log_level.upper(), format="%(asctime)s [%(name)s] %(levelname)s: %(message)s")
logger = logging.getLogger(__name__)

@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Starting RakConnect API...")
    await init_db()
    logger.info("Database initialized.")
    store = get_vector_store()
    logger.info(f"Vector store loaded: {store.count} chunks indexed.")
    yield
    logger.info("Shutting down RakConnect API.")

app = FastAPI(
    title="RakConnect API",
    description="Contact Center AI Backend — RAG pipeline with self-hosted LLM",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins.split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)

@app.get("/")
def root():
    return {"service": "RakConnect API", "status": "running"}
