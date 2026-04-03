import time
import logging
from typing import Dict, List, Optional
from app.services.embedding_service import get_vector_store
from app.services.llm_service import generate_answer
from app.core.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()


async def rag_query(
    query: str,
    category: Optional[str] = None,
    history: Optional[List[Dict]] = None,
) -> Dict:
    """
    Full RAG pipeline:
    1. Embed query
    2. Search vector store for relevant chunks
    3. Feed chunks + query to LLM
    4. Return structured answer
    """
    start = time.time()
    store = get_vector_store()

    # Step 1 & 2: Vector search
    results = store.search(query, top_k=settings.top_k, category=category)
    found = len(results) > 0

    # Step 3: Generate answer
    answer = await generate_answer(query, results, history)

    elapsed_ms = int((time.time() - start) * 1000)

    # Build sources list
    sources = [
        {
            "doc_title": r.get("doc_title", ""),
            "page": r.get("page", 0),
            "section": r.get("section", ""),
            "chunk_text": r.get("text", "")[:200],
        }
        for r in results
    ]

    # Confidence: based on number of relevant chunks found and their scores
    if results:
        avg_score = sum(r.get("score", 0) for r in results) / len(results)
        confidence = min(0.95, 0.4 + avg_score * 0.5 + len(results) * 0.05)
    else:
        confidence = 0.0

    return {
        "answer": answer,
        "sources": sources,
        "confidence": round(confidence, 2),
        "response_time_ms": elapsed_ms,
        "found_in_kb": found,
        "result_count": len(results),
    }


async def index_document_chunks(chunks: List[Dict]) -> int:
    """Index processed PDF chunks into vector store."""
    store = get_vector_store()

    texts = [c["text"] for c in chunks]
    metadatas = [
        {
            "text": c["text"],
            "page": c["page"],
            "chunk_index": c["chunk_index"],
            "section": c["section"],
            "category": c["category"],
            "doc_title": c["doc_title"],
        }
        for c in chunks
    ]

    store.add(texts, metadatas)
    return len(texts)
