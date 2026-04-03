from pydantic_settings import BaseSettings
from functools import lru_cache

class Settings(BaseSettings):
    database_url: str = "postgresql+asyncpg://rakadmin:password@localhost:5432/rakconnect"
    llm_base_url: str = "http://localhost:8000/v1"
    llm_model: str = "meta-llama/Meta-Llama-3.1-70B-Instruct"
    embedding_mode: str = "local"
    embedding_model: str = "BAAI/bge-large-en-v1.5"
    embedding_url: str = "http://localhost:8001/embed"
    upload_dir: str = "./uploads"
    faiss_index_dir: str = "./faiss_index"
    cors_origins: str = "http://localhost:3000,http://localhost:5173"
    log_level: str = "info"
    chunk_size: int = 800
    chunk_overlap: int = 100
    top_k: int = 5

    class Config:
        env_file = ".env"

@lru_cache()
def get_settings():
    return Settings()
