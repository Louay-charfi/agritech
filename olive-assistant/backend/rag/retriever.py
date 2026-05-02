"""
RAG Retriever — semantic search with anti-hallucination guard
Returns None if top score < threshold (triggers polite refusal).
"""

import os, json
import numpy as np
import faiss
from sentence_transformers import SentenceTransformer

BASE_DIR    = os.path.join(os.path.dirname(__file__), "..", "..")
FAISS_PATH  = os.path.join(BASE_DIR, "data", "olive_corpus.faiss")
CHUNKS_PATH = os.path.join(BASE_DIR, "data", "olive_chunks.json")

EMBED_MODEL = "paraphrase-multilingual-MiniLM-L12-v2"
THRESHOLD   = float(os.getenv("RELEVANCE_THRESHOLD", "0.30"))


class RAGRetriever:
    def __init__(self):
        self.model  = SentenceTransformer(EMBED_MODEL)
        self.index  = None
        self.chunks = []
        self._load()

    def _load(self):
        if os.path.exists(FAISS_PATH) and os.path.exists(CHUNKS_PATH):
            self.index = faiss.read_index(FAISS_PATH)
            with open(CHUNKS_PATH, encoding="utf-8") as f:
                self.chunks = json.load(f)
            print(f"RAG: {len(self.chunks)} chunks loaded")
        else:
            print("RAG: index not found — run indexer.py first")

    def search(self, query: str, disease_context: str = "", top_k: int = 3) -> list[dict] | None:
        """
        Returns top-k chunks or None if best score < threshold.
        None triggers the anti-hallucination refusal in the API.
        """
        if self.index is None or not self.chunks:
            return None

        combined = f"{disease_context} {query}".strip() if disease_context else query
        q_emb    = self.model.encode([combined], normalize_embeddings=True)
        scores, indices = self.index.search(q_emb.astype(np.float32), top_k)

        best_score = float(scores[0][0])
        if best_score < THRESHOLD:
            return None   # below relevance threshold → refuse

        results = []
        for score, idx in zip(scores[0], indices[0]):
            if 0 <= idx < len(self.chunks):
                results.append({
                    "text":   self.chunks[idx]["text"],
                    "source": self.chunks[idx]["source"],
                    "url":    self.chunks[idx]["url"],
                    "score":  round(float(score), 4),
                })
        return results
