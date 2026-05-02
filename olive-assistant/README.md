# مساعد الزيتون — Olive Disease Assistant PWA

Multimodal agricultural assistant for Tunisian olive farmers.
Speaks and understands Tunisian Arabic (Darija).

## Architecture

```
frontend (React PWA)  ←→  backend (FastAPI)
                              ├── Whisper ASR    (local, no API)
                              ├── Mock CNN       (→ replace with ONNX)
                              ├── RAG (FAISS)    (EPPO + FAO corpus)
                              ├── Claude LLM     (strict anti-hallucination)
                              └── edge-tts       (Tunisian Arabic voice)
```

## Setup

### 1. Backend

```bash
cd olive-assistant
pip install -r requirements.txt
cp .env.example .env
# Edit .env and add your ANTHROPIC_API_KEY
```

### 2. Build the corpus (one-time)

```bash
# Download EPPO datasheets + FAO PDFs
python -m backend.rag.scraper

# Build FAISS index
python -m backend.rag.indexer
```

### 3. Start the API server

```bash
uvicorn backend.main:app --reload --port 8000
```

### 4. Frontend

```bash
cd frontend
npm install
npm run dev
# Open http://localhost:5173
```

## Anti-hallucination guard

The RAG retriever returns `None` when the top similarity score is below
`RELEVANCE_THRESHOLD` (default 0.42). The `/ask` endpoint then calls
`assistant.refuse()` instead of generating an answer.
**This check is never skipped.**

## Replace mock CNN

1. Train EfficientNet-B0 on PlantVillage olive subset
2. Export to ONNX: `torch.onnx.export(model, ...)`
3. Place at `backend/vision/model.onnx`
4. Update `classifier.py` — see TODO comments

## Upgrade Whisper for better Darija

Change in `.env`:
```
WHISPER_MODEL=large-v3
```
Requires ~6 GB VRAM. Use `base` for demos.

## Demo flow (jury scenario)

1. Take photo of sick olive leaf
2. Press mic → ask in Darija: **شنوّه هاذه المرض اللي في زيتوني؟**
3. App transcribes → classifies leaf → searches corpus → generates answer
4. Answer read aloud in Tunisian Arabic
5. Safety test: ask out-of-corpus question → polite refusal

## Notes

- Pesticide dosages are **never** provided — always redirected to agronomist
- All Arabic text is RTL (`dir="rtl"`)
- Target latency: < 8 seconds on simple questions
