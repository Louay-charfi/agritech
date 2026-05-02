"""
AgriScan FastAPI backend
Endpoints:
  POST /classify    — image → disease classification
  POST /transcribe  — audio → Arabic text
  POST /ask         — {question, disease, confidence} → answer + audio
  GET  /health      — server status
"""

import base64
import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv

load_dotenv()

from backend.vision.classifier import OliveClassifier
from backend.speech.asr        import WhisperASR
from backend.speech.tts        import synthesize
from backend.rag.retriever     import RAGRetriever
from backend.llm.generator     import OliveAssistant

# ── Globals populated at startup ──
classifier: OliveClassifier = None
asr:        WhisperASR      = None
retriever:  RAGRetriever    = None
assistant:  OliveAssistant  = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global classifier, asr, retriever, assistant
    print("Loading models…")
    classifier = OliveClassifier()
    try:
        asr = WhisperASR()
    except Exception as e:
        asr = None
        print(f"ASR disabled: {e}")
    try:
        retriever = RAGRetriever()
    except Exception as e:
        retriever = None
        print(f"RAG disabled: {e}")
    assistant  = OliveAssistant()
    print("All models ready.")
    yield


app = FastAPI(title="AgriScan", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Request / Response models ──

class AskRequest(BaseModel):
    question:   str
    disease:    str   = ""
    confidence: float = 0.0


# ── Routes ──

@app.get("/health")
def health():
    return {
        "status":      "ok",
        "rag_chunks":  len(retriever.chunks) if retriever else 0,
        "model":       "claude-opus-4-7",
    }


@app.post("/classify")
async def classify(image: UploadFile = File(...)):
    data = await image.read()
    try:
        result = classifier.classify(data)
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"Image invalide: {e}")
    return result


@app.post("/transcribe")
async def transcribe(audio: UploadFile = File(...)):
    if asr is None:
        raise HTTPException(status_code=503, detail="Speech transcription is not available on this server.")
    data = await audio.read()
    mime = audio.content_type or ""
    ext  = ".ogg" if "ogg" in mime else ".mp4" if "mp4" in mime else ".webm"
    try:
        text = asr.transcribe(data, ext=ext)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Transcription error: {e}")
    return {"text": text}


@app.post("/ask")
async def ask(body: AskRequest):
    disease_info = {
        "disease_ar":  body.disease,
        "disease_fr":  body.disease,
        "confidence":  body.confidence,
    } if body.disease else None

    # Reject if image was flagged as non-plant
    if body.disease == "not_leaf":
        msg = "آسف يا صاحبي، هاذي مش صورة نبتة. عاود صوّر ورقة زيتون باش نقدر نساعدك 🌿"
        audio_bytes = await synthesize(msg)
        return {
            "answer":    msg,
            "source":    "",
            "refused":   True,
            "audio_b64": base64.b64encode(audio_bytes).decode(),
        }

    # Reject if image was flagged as a non-olive plant
    if body.disease == "not_olive":
        msg = "هاذي ورقة نبتة أخرى مش زيتون 🌿 — أنا متخصص في شجر الزيتون بالكامل. عاود صوّر ورقة زيتون باش نقدر نساعدك."
        audio_bytes = await synthesize(msg)
        return {
            "answer":    msg,
            "source":    "",
            "refused":   True,
            "audio_b64": base64.b64encode(audio_bytes).decode(),
        }

    # Map detected Arabic disease name → French search terms for the corpus
    DISEASE_FR = {
        "عين الطاووس":    "Spilocaea oleagina oeil de paon maladie symptômes traitement",
        "أكاروس الزيتون": "Aculus olearius acarien du bourgeon olive symptômes dégâts traitement",
        "سليم":           "olivier sain culture entretien",
        "أنثراكنوز":      "Colletotrichum anthracnose olive traitement",
        "فيرتيسيليوز":    "Verticillium dahliae verticilliose olive",
    }

    # Build French search query: disease terms + translated question
    disease_fr_terms = DISEASE_FR.get(body.disease, "") if body.disease and body.confidence > 0.45 else ""
    fr_question = await asyncio.to_thread(assistant.translate_for_rag, body.question)
    search_query = f"{disease_fr_terms} {fr_question}".strip()

    disease_context = f"المرض المكتشف: {body.disease}" if body.disease and body.confidence > 0.45 else ""

    # RAG search — returns None if below relevance threshold
    chunks = retriever.search(search_query, disease_context) if retriever else None

    if chunks is None:
        # RAG had no match — answer from built-in olive expertise
        # (SYSTEM_KNOWLEDGE already refuses non-olive questions internally)
        result = assistant.generate_from_knowledge(body.question, disease_info)
        result["refused"] = False
        audio_bytes = await synthesize(result["answer"])
        result["audio_b64"] = base64.b64encode(audio_bytes).decode()
        return result

    result = assistant.generate(body.question, chunks, disease_info)

    # TTS
    audio_bytes       = await synthesize(result["answer"])
    result["audio_b64"] = base64.b64encode(audio_bytes).decode()
    result["refused"]   = False

    return result
