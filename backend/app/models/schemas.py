from pydantic import BaseModel
from typing import List, Optional
from datetime import datetime

# ─── Query ────────────────────────────────────
class QueryRequest(BaseModel):
    query: str
    category: Optional[str] = None
    session_id: Optional[str] = None
    history: Optional[List[dict]] = []

class SourceInfo(BaseModel):
    doc_title: str
    page: int
    section: str = ""
    chunk_text: str = ""

class QueryResponse(BaseModel):
    answer: str
    sources: List[SourceInfo]
    confidence: float
    response_time_ms: int
    found_in_kb: bool

# ─── Upload ───────────────────────────────────
class UploadResponse(BaseModel):
    document_id: str
    title: str
    pages_processed: int
    chunks_created: int
    category: str
    message: str

# ─── Session ──────────────────────────────────
class SessionCreate(BaseModel):
    agent_name: str
    customer_ref: str = ""

class SessionResponse(BaseModel):
    id: str
    session_id: str
    agent_name: str
    customer_ref: str
    status: str

# ─── Document ─────────────────────────────────
class DocumentResponse(BaseModel):
    id: str
    title: str
    original_filename: str
    category: str
    status: str
    chunks_created: int
    page_count: int
    uploaded_at: datetime

# ─── Health ───────────────────────────────────
class HealthResponse(BaseModel):
    status: str
    llm: str
    embeddings: str
    database: str
    documents_loaded: int
    chunks_indexed: int
