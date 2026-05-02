"""
FAISS Indexer — chunks raw docs and builds vector index
Run: python -m backend.rag.indexer
Reads  : data/raw/*.json
Outputs: data/olive_corpus.faiss + data/olive_chunks.json
"""

import os, json
import numpy as np
import faiss
from sentence_transformers import SentenceTransformer

BASE_DIR    = os.path.join(os.path.dirname(__file__), "..", "..")
RAW_DIR     = os.path.join(BASE_DIR, "data", "raw")
FAISS_PATH  = os.path.join(BASE_DIR, "data", "olive_corpus.faiss")
CHUNKS_PATH = os.path.join(BASE_DIR, "data", "olive_chunks.json")

CHUNK_WORDS   = 200
OVERLAP_WORDS = 40
EMBED_MODEL   = "paraphrase-multilingual-MiniLM-L12-v2"


def _chunk(text: str, source: str, url: str) -> list[dict]:
    words  = text.split()
    chunks = []
    i = 0
    while i < len(words):
        fragment = " ".join(words[i : i + CHUNK_WORDS])
        if len(fragment.strip()) > 80:
            chunks.append({
                "text":     fragment,
                "source":   source,
                "url":      url,
                "chunk_id": len(chunks),
            })
        i += CHUNK_WORDS - OVERLAP_WORDS
    return chunks


def build():
    raw_files = [f for f in os.listdir(RAW_DIR) if f.endswith(".json")]
    if not raw_files:
        print(f"No files in {RAW_DIR} — run scraper.py first.")
        return

    all_chunks = []
    doc_count  = 0

    for fname in raw_files:
        with open(os.path.join(RAW_DIR, fname), encoding="utf-8") as f:
            doc = json.load(f)
        chunks = _chunk(doc["text"], doc["source"], doc["url"])
        all_chunks.extend(chunks)
        doc_count += 1
        print(f"  {fname}: {len(chunks)} chunks")

    print(f"\nTotal: {doc_count} docs — {len(all_chunks)} chunks")
    print(f"Embedding with {EMBED_MODEL}…")

    model      = SentenceTransformer(EMBED_MODEL)
    texts      = [c["text"] for c in all_chunks]
    embeddings = model.encode(texts, normalize_embeddings=True, show_progress_bar=True)

    dim   = embeddings.shape[1]
    index = faiss.IndexFlatIP(dim)
    index.add(embeddings.astype(np.float32))

    faiss.write_index(index, FAISS_PATH)
    with open(CHUNKS_PATH, "w", encoding="utf-8") as f:
        json.dump(all_chunks, f, ensure_ascii=False, indent=2)

    print(f"\nSaved:\n  {FAISS_PATH}\n  {CHUNKS_PATH} ({len(all_chunks)} chunks)")


if __name__ == "__main__":
    build()
