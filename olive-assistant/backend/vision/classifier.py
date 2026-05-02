"""
Vision-based olive leaf analyzer.

Uses an AI vision model to:
  - reject non-leaf images,
  - distinguish olive leaves from other plants,
  - identify the most likely olive disease or condition,
  - provide cautious practical guidance.
"""

import base64
import json
import os
from io import BytesIO

import anthropic
from dotenv import load_dotenv
from PIL import Image

load_dotenv()

VISION_MODEL = os.getenv("VISION_MODEL_ID", "claude-haiku-4-5-20251001")

_ai_client = None


def _get_client():
    global _ai_client
    if _ai_client is None:
        api_key = os.getenv("ANTHROPIC_API_KEY")
        if not api_key:
            raise EnvironmentError("ANTHROPIC_API_KEY not set in .env")
        _ai_client = anthropic.Anthropic(api_key=api_key)
    return _ai_client


def _image_to_jpeg_b64(image_bytes: bytes) -> str:
    img = Image.open(BytesIO(image_bytes)).convert("RGB")
    img.thumbnail((1024, 1024), Image.LANCZOS)
    buf = BytesIO()
    img.save(buf, format="JPEG", quality=88)
    return base64.standard_b64encode(buf.getvalue()).decode("ascii")


def _extract_json(text: str) -> dict:
    text = text.strip()
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1 or end <= start:
        raise ValueError(f"Claude Vision did not return JSON: {text[:200]}")
    return json.loads(text[start:end + 1])


def _normalize_result(raw: dict) -> dict:
    leaf_type = str(raw.get("leaf_type", "uncertain")).lower()
    is_olive = bool(raw.get("is_olive_leaf", False))
    confidence = float(raw.get("confidence", 0.0) or 0.0)
    confidence = max(0.0, min(confidence, 1.0))

    if leaf_type == "not_leaf":
        return {
            "disease_key": "not_leaf",
            "disease_fr": "Image invalide - pas une feuille",
            "disease_ar": "هاذي مش صورة ورقة نبات",
            "confidence": confidence,
            "rejected": True,
            "leaf_type": leaf_type,
            "is_olive_leaf": False,
        }

    if not is_olive:
        plant_fr = raw.get("plant_fr") or "autre plante"
        plant_ar = raw.get("plant_ar") or "نبتة أخرى"
        return {
            "disease_key": "not_olive",
            "disease_fr": f"Feuille detectee, mais probablement {plant_fr}",
            "disease_ar": f"هاذي ورقة نبات، أما غالبا {plant_ar} موش زيتون",
            "confidence": confidence,
            "rejected": True,
            "leaf_type": leaf_type,
            "is_olive_leaf": False,
        }

    condition_key = raw.get("condition_key") or "unknown_olive_condition"
    condition_fr = raw.get("condition_fr") or "Condition non reconnue"
    condition_ar = raw.get("condition_ar") or "حالة غير معروفة"

    return {
        "disease_key": condition_key,
        "disease_fr": condition_fr,
        "disease_ar": condition_ar,
        "confidence": confidence,
        "rejected": False,
        "leaf_type": leaf_type,
        "is_olive_leaf": True,
        "symptoms_fr": raw.get("symptoms_fr", ""),
        "symptoms_ar": raw.get("symptoms_ar", ""),
        "recommendation_fr": raw.get("recommendation_fr", ""),
        "recommendation_ar": raw.get("recommendation_ar", ""),
        "needs_expert": bool(raw.get("needs_expert", True)),
    }


class OliveClassifier:
    def __init__(self):
        self.client = _get_claude()
        print(f"Vision: Claude Vision enabled ({VISION_MODEL})")

    def classify(self, image_bytes: bytes) -> dict:
        Image.open(BytesIO(image_bytes)).verify()
        image_b64 = _image_to_jpeg_b64(image_bytes)

        prompt = """
Analyze this image for an agricultural olive assistant.

Return ONLY valid JSON with these keys:
{
  "leaf_type": "olive_leaf" | "other_plant_leaf" | "not_leaf" | "uncertain",
  "is_olive_leaf": true | false,
  "plant_fr": "plant name in French if not olive, otherwise empty",
  "plant_ar": "plant name in Arabic/Darija if not olive, otherwise empty",
  "condition_key": "short_snake_case condition, or healthy, or unknown_olive_condition",
  "condition_fr": "likely olive condition/disease in French",
  "condition_ar": "likely olive condition/disease in Arabic/Darija",
  "symptoms_fr": "visible symptoms, short",
  "symptoms_ar": "visible symptoms, short Arabic/Darija",
  "recommendation_fr": "short practical recommendation, no pesticide dosages",
  "recommendation_ar": "short practical recommendation in Tunisian Arabic/Darija, no pesticide dosages",
  "confidence": 0.0,
  "needs_expert": true
}

Rules:
- Be conservative. If the image is blurry or ambiguous, use unknown_olive_condition and lower confidence.
- If it is not clearly an olive leaf or olive branch, set is_olive_leaf=false.
- Never give pesticide dosage. Recommend an agronomist for chemical treatment or uncertain diagnosis.
- Possible olive conditions include healthy, peacock spot, anthracnose, cercospora leaf spot,
  verticillium wilt, olive knot, sooty mold, nutrient deficiency, drought/sun stress, pest damage,
  aculus olearius damage, or unknown_olive_condition.
"""

        msg = self.client.messages.create(
            model=VISION_MODEL,
            max_tokens=700,
            messages=[{
                "role": "user",
                "content": [
                    {
                        "type": "image",
                        "source": {
                            "type": "base64",
                            "media_type": "image/jpeg",
                            "data": image_b64,
                        },
                    },
                    {"type": "text", "text": prompt},
                ],
            }],
        )

        raw = _extract_json(msg.content[0].text)
        return _normalize_result(raw)
