import logging
import httpx
from typing import List, Dict, Optional
from app.core.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

SYSTEM_PROMPT = """You are **RakConnect AI** — RAKBANK's Contact Center knowledge assistant.
Answer ONLY from the provided CONTEXT below. If the answer is not in the context, say:
"⚠️ Not covered in the process document. Please escalate to your Team Leader."

RULES:
1. Start with a bold one-line summary.
2. Use numbered steps for procedures.
3. Always remind to verify customer identity first.
4. Include timelines, SLAs, and fees when available.
5. Flag compliance/regulatory requirements.

FORMAT: Summary → Numbered Steps → Important Notes → SLA line
TONE: Professional, direct, concise. Agent is on a live call."""

SYSTEM_NO_CONTEXT = """You are **RakConnect AI** — RAKBANK's Contact Center knowledge assistant.
No process document has been uploaded yet.
Tell the agent: "No process document is loaded. Please upload your process bible PDF so I can provide verified step-by-step answers from the approved documentation."
Do NOT answer banking procedure questions without the document."""


async def generate_answer(
    query: str,
    context_chunks: List[Dict],
    history: List[Dict] = None,
) -> str:
    """Send query + context to self-hosted LLM and get answer."""

    # Build context from retrieved chunks
    if context_chunks:
        context_parts = []
        for i, chunk in enumerate(context_chunks, 1):
            source = f"[Source: {chunk.get('doc_title', 'Document')}, Page {chunk.get('page', '?')}]"
            context_parts.append(f"{source}\n{chunk['text']}")

        context_text = "\n\n---\n\n".join(context_parts)
        system = SYSTEM_PROMPT
        user_content = f"CONTEXT FROM PROCESS DOCUMENT:\n\n{context_text}\n\n---\n\nAGENT QUESTION: {query}"
    else:
        system = SYSTEM_NO_CONTEXT
        user_content = query

    # Build messages
    messages = [{"role": "system", "content": system}]

    # Add conversation history for context
    if history:
        for msg in history[-6:]:  # Last 3 exchanges
            role = msg.get("role", "user")
            if role in ("user", "assistant"):
                messages.append({"role": role, "content": msg.get("content", "")})

    messages.append({"role": "user", "content": user_content})

    # Call self-hosted LLM (vLLM with OpenAI-compatible API)
    try:
        async with httpx.AsyncClient(timeout=120) as client:
            response = await client.post(
                f"{settings.llm_base_url}/chat/completions",
                json={
                    "model": settings.llm_model,
                    "messages": messages,
                    "max_tokens": 2048,
                    "temperature": 0.1,  # Low temp for factual answers
                    "top_p": 0.9,
                },
            )
            response.raise_for_status()
            data = response.json()
            return data["choices"][0]["message"]["content"]

    except httpx.ConnectError:
        logger.error("Cannot connect to LLM server")
        raise ConnectionError(
            "LLM server is not reachable. Please check that vLLM is running at "
            f"{settings.llm_base_url}"
        )
    except httpx.HTTPStatusError as e:
        logger.error(f"LLM API error: {e.response.status_code} - {e.response.text}")
        raise RuntimeError(f"LLM returned error: {e.response.status_code}")
    except Exception as e:
        logger.error(f"LLM error: {e}")
        raise RuntimeError(f"Failed to generate answer: {str(e)}")


async def check_llm_health() -> bool:
    """Check if LLM server is responding."""
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.get(f"{settings.llm_base_url}/models")
            return resp.status_code == 200
    except Exception:
        return False
