"""
Olive Leaf Disease Classifier
Loads ONNX model if backend/vision/model.onnx exists, otherwise falls back to mock.
Train with: python -m backend.vision.train
"""

import os, json, random, base64
from io import BytesIO
from pathlib import Path

import anthropic
import numpy as np
from PIL import Image
from dotenv import load_dotenv

load_dotenv()

MODEL_PATH = Path(__file__).parent / "model.onnx"
CLASS_PATH = Path(__file__).parent / "classes.json"

IMG_SIZE = 224
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD  = np.array([0.229, 0.224, 0.225], dtype=np.float32)

# Fallback mock diseases (used when ONNX model not yet trained)
_MOCK_DISEASES = [
    {"key": "sain",            "ar": "سليم",            "fr": "Sain"},
    {"key": "oeil_de_paon",    "ar": "عين الطاووس",     "fr": "Œil de paon (Spilocaea oleagina)"},
    {"key": "anthracnose",     "ar": "أنثراكنوز",       "fr": "Anthracnose (Colletotrichum)"},
    {"key": "verticilliose",   "ar": "فيرتيسيليوز",     "fr": "Verticilliose (Verticillium dahliae)"},
    {"key": "aculus_olearius", "ar": "أكاروس الزيتون",  "fr": "Acarien du bourgeon (Aculus olearius)"},
]
_MOCK_WEIGHTS = [0.25, 0.30, 0.20, 0.15, 0.10]


_claude = None

def _get_claude():
    global _claude
    if _claude is None:
        _claude = anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))
    return _claude


def _classify_image_type(image_bytes: bytes) -> str:
    """
    3-way classification using Claude Vision.
    Returns: 'olive' | 'other_plant' | 'not_plant'
    Fails open (returns 'olive') on network error.
    """
    img = Image.open(BytesIO(image_bytes)).convert("RGB")
    img.thumbnail((512, 512), Image.LANCZOS)
    buf = BytesIO()
    img.save(buf, format="JPEG", quality=85)
    b64 = base64.standard_b64encode(buf.getvalue()).decode()

    try:
        client = _get_claude()
        msg = client.messages.create(
            model="claude-haiku-4-5-20251001",
            max_tokens=10,
            messages=[{
                "role": "user",
                "content": [
                    {
                        "type": "image",
                        "source": {"type": "base64", "media_type": "image/jpeg", "data": b64},
                    },
                    {
                        "type": "text",
                        "text": (
                            "Classify this image with exactly one word:\n"
                            "OLIVE — olive leaf or olive tree branch (healthy or diseased, any color)\n"
                            "PLANT — a leaf or plant that is clearly NOT an olive tree\n"
                            "NO — not a plant (person, animal, object, food, landscape, etc.)\n"
                            "Reply with only one word: OLIVE, PLANT, or NO."
                        ),
                    },
                ],
            }],
        )
        answer = msg.content[0].text.strip().upper().split()[0]
        if answer == "OLIVE":
            return "olive"
        elif answer == "PLANT":
            return "other_plant"
        else:
            return "not_plant"
    except Exception as e:
        print(f"Vision gate error: {e} — allowing image through")
        return "olive"  # fail open so a network error doesn't block users


def _preprocess(image_bytes: bytes) -> np.ndarray:
    img = Image.open(BytesIO(image_bytes)).convert("RGB")
    img = img.resize((IMG_SIZE, IMG_SIZE), Image.BILINEAR)
    arr = np.array(img, dtype=np.float32) / 255.0          # HWC, [0,1]
    arr = (arr - MEAN) / STD                                # normalize
    arr = arr.transpose(2, 0, 1)[np.newaxis, ...]           # NCHW
    return arr.astype(np.float32)


class OliveClassifier:
    def __init__(self):
        self.session = None
        self.classes = None

        if MODEL_PATH.exists() and CLASS_PATH.exists():
            try:
                import onnxruntime as ort
                providers = ["CUDAExecutionProvider", "CPUExecutionProvider"]
                self.session = ort.InferenceSession(str(MODEL_PATH), providers=providers)
                with open(CLASS_PATH, encoding="utf-8") as f:
                    self.classes = json.load(f)
                provider = self.session.get_providers()[0]
                print(f"Vision: ONNX model loaded ({len(self.classes)} classes, {provider})")
            except Exception as e:
                print(f"Vision: ONNX load failed ({e}) — using mock")
                self.session = None
        else:
            print("Vision: model.onnx not found — using mock (run python -m backend.vision.train)")

    def classify(self, image_bytes: bytes) -> dict:
        verdict = _classify_image_type(image_bytes)
        if verdict == "not_plant":
            return {
                "disease_key": "not_leaf",
                "disease_fr":  "Image invalide — pas une plante",
                "disease_ar":  "هاذي مش صورة ورقة زيتون",
                "confidence":  0.0,
                "rejected":    True,
            }
        if verdict == "other_plant":
            return {
                "disease_key": "not_olive",
                "disease_fr":  "Feuille d'une autre plante",
                "disease_ar":  "هاذي مش ورقة زيتون",
                "confidence":  0.0,
                "rejected":    True,
            }
        if self.session is None:
            return self._mock_classify(image_bytes)
        return self._onnx_classify(image_bytes)

    def _onnx_classify(self, image_bytes: bytes) -> dict:
        inp  = _preprocess(image_bytes)
        name = self.session.get_inputs()[0].name
        logits = self.session.run(None, {name: inp})[0][0]   # shape (n_classes,)

        # Softmax
        exp   = np.exp(logits - logits.max())
        probs = exp / exp.sum()

        idx   = int(np.argmax(probs))
        cls   = self.classes[idx]
        return {
            "disease_key": cls["key"],
            "disease_fr":  cls["fr"],
            "disease_ar":  cls["ar"],
            "confidence":  round(float(probs[idx]), 4),
        }

    def _mock_classify(self, image_bytes: bytes) -> dict:
        Image.open(BytesIO(image_bytes)).verify()
        cls = random.choices(_MOCK_DISEASES, weights=_MOCK_WEIGHTS, k=1)[0]
        return {
            "disease_key": cls["key"],
            "disease_fr":  cls["fr"],
            "disease_ar":  cls["ar"],
            "confidence":  round(random.uniform(0.62, 0.97), 3),
        }
