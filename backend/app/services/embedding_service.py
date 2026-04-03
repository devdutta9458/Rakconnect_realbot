import os
import json
import logging
import numpy as np
import faiss
from typing import List, Dict, Optional
from app.core.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

# ─── Embedding Model (loaded once) ───────────
_model = None

def _get_model():
    global _model
    if _model is None:
        if settings.embedding_mode == "local":
            from sentence_transformers import SentenceTransformer
            logger.info(f"Loading embedding model: {settings.embedding_model}")
            _model = SentenceTransformer(settings.embedding_model)
            logger.info("Embedding model loaded.")
        else:
            _model = "remote"
    return _model

def embed_texts(texts: List[str]) -> np.ndarray:
    """Generate embeddings for a list of texts."""
    model = _get_model()

    if model == "remote":
        import httpx
        resp = httpx.post(settings.embedding_url, json={"texts": texts}, timeout=60)
        resp.raise_for_status()
        return np.array(resp.json()["embeddings"], dtype=np.float32)
    else:
        embeddings = model.encode(texts, show_progress_bar=False, normalize_embeddings=True)
        return np.array(embeddings, dtype=np.float32)

# ─── FAISS Vector Store ──────────────────────
class VectorStore:
    """Simple FAISS-based vector store with metadata."""

    def __init__(self):
        self.index: Optional[faiss.IndexFlatIP] = None
        self.metadata: List[Dict] = []
        self.dimension: int = 0
        self._ensure_dir()

    def _ensure_dir(self):
        os.makedirs(settings.faiss_index_dir, exist_ok=True)

    def _index_path(self):
        return os.path.join(settings.faiss_index_dir, "index.faiss")

    def _meta_path(self):
        return os.path.join(settings.faiss_index_dir, "metadata.json")

    def add(self, texts: List[str], metadatas: List[Dict]):
        """Embed texts and add to index."""
        if not texts:
            return

        embeddings = embed_texts(texts)
        self.dimension = embeddings.shape[1]

        if self.index is None:
            self.index = faiss.IndexFlatIP(self.dimension)

        # Normalize for cosine similarity
        faiss.normalize_L2(embeddings)
        self.index.add(embeddings)
        self.metadata.extend(metadatas)

        logger.info(f"Added {len(texts)} vectors. Total: {self.index.ntotal}")
        self.save()

    def search(self, query: str, top_k: int = 5, category: str = None) -> List[Dict]:
        """Search for most similar chunks."""
        if self.index is None or self.index.ntotal == 0:
            return []

        query_vec = embed_texts([query])
        faiss.normalize_L2(query_vec)

        # Search more if filtering by category
        search_k = top_k * 3 if category else top_k
        scores, indices = self.index.search(query_vec, min(search_k, self.index.ntotal))

        results = []
        for score, idx in zip(scores[0], indices[0]):
            if idx < 0 or idx >= len(self.metadata):
                continue
            meta = self.metadata[idx]

            # Category filter
            if category and meta.get("category") != category:
                continue

            results.append({
                **meta,
                "score": float(score),
            })

            if len(results) >= top_k:
                break

        return results

    def save(self):
        """Persist index and metadata to disk."""
        if self.index is not None:
            faiss.write_index(self.index, self._index_path())
        with open(self._meta_path(), "w") as f:
            json.dump(self.metadata, f)
        logger.info(f"Saved index ({self.index.ntotal if self.index else 0} vectors)")

    def load(self):
        """Load index and metadata from disk."""
        idx_path = self._index_path()
        meta_path = self._meta_path()

        if os.path.exists(idx_path) and os.path.exists(meta_path):
            self.index = faiss.read_index(idx_path)
            with open(meta_path) as f:
                self.metadata = json.load(f)
            self.dimension = self.index.d if self.index else 0
            logger.info(f"Loaded index ({self.index.ntotal} vectors, {len(self.metadata)} metadata)")
        else:
            logger.info("No existing index found. Starting fresh.")

    def clear(self):
        """Clear all data."""
        self.index = None
        self.metadata = []
        for p in [self._index_path(), self._meta_path()]:
            if os.path.exists(p):
                os.remove(p)

    @property
    def count(self):
        return self.index.ntotal if self.index else 0

# ─── Global Singleton ────────────────────────
_store = None

def get_vector_store() -> VectorStore:
    global _store
    if _store is None:
        _store = VectorStore()
        _store.load()
    return _store
