import fitz  # PyMuPDF
import os
import uuid
import logging
from datetime import datetime
from typing import List, Dict
from app.core.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

def extract_text_from_pdf(file_path: str) -> List[Dict]:
    """Extract text from PDF page by page."""
    doc = fitz.open(file_path)
    pages = []
    for page_num in range(len(doc)):
        page = doc[page_num]
        text = page.get_text().strip()
        if len(text) > 50:
            pages.append({"page": page_num + 1, "text": text})
    doc.close()
    return pages

def chunk_text(text: str, chunk_size: int = None, overlap: int = None) -> List[str]:
    """Split text into overlapping chunks."""
    chunk_size = chunk_size or settings.chunk_size
    overlap = overlap or settings.chunk_overlap

    # Split by paragraphs first
    paragraphs = [p.strip() for p in text.split("\n\n") if len(p.strip()) > 30]
    if not paragraphs:
        paragraphs = [text]

    chunks = []
    buffer = ""

    for para in paragraphs:
        clean = " ".join(para.split())
        if not buffer:
            buffer = clean
        elif len(buffer) + len(clean) + 1 <= chunk_size:
            buffer += " " + clean
        else:
            if len(buffer) > 50:
                chunks.append(buffer)
            # Overlap: keep last portion
            buffer = buffer[-(overlap):].strip() + " " + clean

    if len(buffer) > 50:
        chunks.append(buffer)

    return chunks

def detect_section(text: str, page: int) -> str:
    """Try to detect section heading from chunk text."""
    lines = text.strip().split("\n")
    for line in lines[:3]:
        clean = line.strip()
        if 5 < len(clean) < 80 and clean[0].isupper():
            # Likely a heading if short and capitalized
            if clean.isupper() or clean.endswith(":"):
                return clean
    return f"Page {page}"

async def process_pdf(file_path: str, title: str, category: str) -> Dict:
    """Full PDF processing pipeline: extract → chunk → return chunks for embedding."""
    pages = extract_text_from_pdf(file_path)

    if not pages:
        raise ValueError("No extractable text found in PDF. The file may be a scanned image requiring OCR.")

    all_chunks = []
    for page_data in pages:
        page_num = page_data["page"]
        text = page_data["text"]
        chunks = chunk_text(text)

        for i, chunk in enumerate(chunks):
            all_chunks.append({
                "text": chunk,
                "page": page_num,
                "chunk_index": i,
                "section": detect_section(chunk, page_num),
                "category": category,
                "doc_title": title,
            })

    return {
        "chunks": all_chunks,
        "page_count": len(pages),
        "chunk_count": len(all_chunks),
    }

def save_upload(file_content: bytes, filename: str) -> str:
    """Save uploaded file to disk."""
    os.makedirs(settings.upload_dir, exist_ok=True)
    safe_name = f"{uuid.uuid4().hex}_{filename}"
    path = os.path.join(settings.upload_dir, safe_name)
    with open(path, "wb") as f:
        f.write(file_content)
    return path
