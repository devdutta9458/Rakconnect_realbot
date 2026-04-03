import uuid
import logging
from datetime import datetime
from fastapi import APIRouter, UploadFile, File, Form, HTTPException, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func

from app.core.database import get_db
from app.models.db_models import Document, KnowledgeChunk, ChatSession, SearchAnalytics
from app.models.schemas import (
    QueryRequest, QueryResponse, UploadResponse,
    SessionCreate, SessionResponse, DocumentResponse, HealthResponse,
)
from app.services.pdf_service import process_pdf, save_upload
from app.services.rag_service import rag_query, index_document_chunks
from app.services.llm_service import check_llm_health
from app.services.embedding_service import get_vector_store

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api")

# ─── RAG Query ────────────────────────────────
@router.post("/query", response_model=QueryResponse)
async def handle_query(req: QueryRequest, db: AsyncSession = Depends(get_db)):
    if not req.query.strip():
        raise HTTPException(400, "Query is required")

    result = await rag_query(
        query=req.query.strip()[:1000],
        category=req.category,
        history=req.history,
    )

    # Log to analytics
    db.add(SearchAnalytics(
        query=req.query[:500],
        category_filter=req.category,
        result_count=result["result_count"],
        response_time_ms=result["response_time_ms"],
        found_in_kb=result["found_in_kb"],
    ))
    await db.commit()

    return QueryResponse(**result)

# ─── PDF Upload ───────────────────────────────
@router.post("/upload", response_model=UploadResponse)
async def handle_upload(
    file: UploadFile = File(...),
    title: str = Form(""),
    category: str = Form("General"),
    db: AsyncSession = Depends(get_db),
):
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(400, "Only PDF files are supported")

    content = await file.read()
    if len(content) > 30 * 1024 * 1024:
        raise HTTPException(400, "File must be under 30 MB")

    doc_title = title.strip() or file.filename.replace(".pdf", "").replace("-", " ").replace("_", " ")

    # Save to DB
    doc = Document(
        title=doc_title,
        original_filename=file.filename,
        category=category,
        status="processing",
        uploaded_by="Agent",
    )
    db.add(doc)
    await db.commit()
    await db.refresh(doc)

    try:
        # Save file and process
        file_path = save_upload(content, file.filename)
        result = await process_pdf(file_path, doc_title, category)

        # Index chunks into vector store
        indexed = await index_document_chunks(result["chunks"])

        # Store chunks in DB too
        for chunk_data in result["chunks"]:
            db.add(KnowledgeChunk(
                document_id=doc.id,
                text=chunk_data["text"],
                page_number=chunk_data["page"],
                chunk_index=chunk_data["chunk_index"],
                section=chunk_data["section"],
                category=category,
                doc_title=doc_title,
            ))

        doc.status = "completed"
        doc.chunks_created = indexed
        doc.page_count = result["page_count"]
        doc.completed_at = datetime.utcnow()
        await db.commit()

        return UploadResponse(
            document_id=str(doc.id),
            title=doc_title,
            pages_processed=result["page_count"],
            chunks_created=indexed,
            category=category,
            message=f'Successfully processed "{doc_title}" — {indexed} knowledge chunks from {result["page_count"]} pages.',
        )

    except Exception as e:
        doc.status = "failed"
        doc.error_message = str(e)
        doc.completed_at = datetime.utcnow()
        await db.commit()
        raise HTTPException(422, f"PDF processing failed: {str(e)}")

# ─── Documents ────────────────────────────────
@router.get("/documents")
async def list_documents(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Document).order_by(Document.uploaded_at.desc()))
    docs = result.scalars().all()
    return [DocumentResponse(
        id=str(d.id), title=d.title, original_filename=d.original_filename,
        category=d.category, status=d.status, chunks_created=d.chunks_created,
        page_count=d.page_count, uploaded_at=d.uploaded_at,
    ) for d in docs]

@router.delete("/documents/{doc_id}")
async def delete_document(doc_id: str, db: AsyncSession = Depends(get_db)):
    doc = await db.get(Document, uuid.UUID(doc_id))
    if not doc:
        raise HTTPException(404, "Document not found")
    await db.delete(doc)
    await db.commit()
    # Note: In production, also remove chunks from vector store
    return {"message": "Document deleted"}

# ─── Sessions ─────────────────────────────────
@router.post("/sessions", response_model=SessionResponse)
async def create_session(req: SessionCreate, db: AsyncSession = Depends(get_db)):
    session = ChatSession(
        session_id=f"CS-{int(datetime.utcnow().timestamp())}",
        agent_name=req.agent_name,
        customer_ref=req.customer_ref,
    )
    db.add(session)
    await db.commit()
    await db.refresh(session)
    return SessionResponse(
        id=str(session.id), session_id=session.session_id,
        agent_name=session.agent_name, customer_ref=session.customer_ref,
        status=session.status,
    )

@router.post("/sessions/{session_id}/close")
async def close_session(session_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(ChatSession).where(ChatSession.session_id == session_id))
    session = result.scalar_one_or_none()
    if not session:
        raise HTTPException(404, "Session not found")
    session.status = "closed"
    session.closed_at = datetime.utcnow()
    await db.commit()
    return {"message": "Session closed"}

# ─── Health ───────────────────────────────────
@router.get("/health", response_model=HealthResponse)
async def health_check(db: AsyncSession = Depends(get_db)):
    store = get_vector_store()
    llm_ok = await check_llm_health()

    doc_count = (await db.execute(select(func.count(Document.id)).where(Document.status == "completed"))).scalar() or 0

    return HealthResponse(
        status="healthy" if llm_ok else "degraded",
        llm="ok" if llm_ok else "unreachable",
        embeddings="ok",
        database="ok",
        documents_loaded=doc_count,
        chunks_indexed=store.count,
    )
