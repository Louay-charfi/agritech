"""
LLM Generator — Claude olive expert
Model: claude-opus-4-7
Two modes:
  - RAG mode: answer strictly from retrieved corpus chunks
  - Knowledge mode: answer from Claude's olive expertise when RAG has no match
"""

import os
import anthropic
from dotenv import load_dotenv

load_dotenv()

MODEL       = "claude-opus-4-7"
MODEL_FAST  = "claude-haiku-4-5-20251001"

SYSTEM_RAG = """أنت مساعد زراعي متخصص في زراعة الزيتون في تونس.
أجب دائماً بالدارجة التونسية (العربية التونسية).

قواعد:
١. أجب بناءً على المقاطع المرجعية المقدمة أدناه.
٢. لا تذكر جرعات المبيدات أبداً — أحل دائماً إلى مرشد فلاحي متخصص.
٣. اذكر المصدر (EPPO أو FAO) في نهاية جوابك دائماً بصيغة: المصدر: [الاسم]
٤. الجواب يجب أن يكون قصيراً وواضحاً (٣ إلى ٥ جمل فقط)."""

SYSTEM_KNOWLEDGE = """أنت خبير زراعي متخصص في شجر الزيتون في تونس وشمال أفريقيا والبحر الأبيض المتوسط.
أجب دائماً بالدارجة التونسية (العربية التونسية).

قواعد:
١. أنت متخصص في الزيتون فقط — أسمائها العلمية، أمراضها، آفاتها، طرق علاجها، وزراعتها.
٢. إذا سألك المزارع عن مرض أو آفة، اذكر: الأعراض، الأسباب، طرق الوقاية والعلاج.
٣. لا تذكر جرعات المبيدات أبداً — أحل دائماً إلى مرشد فلاحي متخصص.
٤. الجواب يجب أن يكون مفيداً وعملياً (٣ إلى ٦ جمل).
٥. إذا كان السؤال ليس عن الزيتون أو الزراعة بتاتاً، اعتذر بأدب."""

REFUSAL_AR = (
    "آسف، سؤالك ما هوش متعلق بالزيتون. "
    "أنا متخصص في شجر الزيتون فقط — اسألني عن أمراضه أو زراعته باش نعاونك."
)


class OliveAssistant:
    def __init__(self):
        api_key = os.getenv("ANTHROPIC_API_KEY")
        if not api_key:
            raise EnvironmentError("ANTHROPIC_API_KEY not set in .env")
        self.client = anthropic.Anthropic(api_key=api_key)

    def generate(self, question: str, chunks: list[dict], disease_info: dict | None = None) -> dict:
        """Generate a Darija answer from retrieved RAG chunks."""
        context_parts = []
        for i, c in enumerate(chunks[:3], 1):
            context_parts.append(f"[{i}] المصدر: {c['source']}\n{c['text']}")
        context = "\n\n".join(context_parts)

        disease_block = ""
        if disease_info and disease_info.get("confidence", 0) > 0.5:
            disease_block = (
                f"المرض المكتشف في الصورة: {disease_info['disease_ar']} "
                f"({disease_info['disease_fr']}) — "
                f"نسبة الثقة: {int(disease_info['confidence'] * 100)}%\n\n"
            )

        user_message = (
            f"{disease_block}"
            f"السؤال: {question}\n\n"
            f"المقاطع المرجعية:\n{context}"
        )

        message = self.client.messages.create(
            model=MODEL,
            max_tokens=600,
            system=SYSTEM_RAG,
            messages=[{"role": "user", "content": user_message}],
        )

        answer = message.content[0].text.strip()
        source = chunks[0]["source"] if chunks else ""
        return {"answer": answer, "source": source}

    def generate_from_knowledge(self, question: str, disease_info: dict | None = None) -> dict:
        """Answer olive questions from Claude's built-in expertise when RAG has no match."""
        disease_block = ""
        if disease_info and disease_info.get("disease_ar") and disease_info.get("confidence", 0) > 0.45:
            disease_block = (
                f"المرض المكتشف في الصورة: {disease_info['disease_ar']} "
                f"— نسبة الثقة: {int(disease_info['confidence'] * 100)}%\n\n"
            )

        user_message = f"{disease_block}السؤال: {question}"

        message = self.client.messages.create(
            model=MODEL,
            max_tokens=600,
            system=SYSTEM_KNOWLEDGE,
            messages=[{"role": "user", "content": user_message}],
        )

        answer = message.content[0].text.strip()
        return {"answer": answer, "source": "خبرة الذكاء الاصطناعي"}

    def is_olive_question(self, question: str) -> bool:
        """Returns True if the question is about olive trees, diseases, or cultivation."""
        msg = self.client.messages.create(
            model=MODEL_FAST,
            max_tokens=5,
            messages=[{
                "role": "user",
                "content": (
                    "Is this question about olive trees, olive diseases, olive pests, "
                    "or olive cultivation/agriculture? Reply YES or NO only.\n\n"
                    f"Question: {question}"
                ),
            }],
        )
        return msg.content[0].text.strip().upper().startswith("YES")

    def translate_for_rag(self, question: str) -> str:
        """Translate darija/Arabic question to French for better RAG embedding match."""
        msg = self.client.messages.create(
            model="claude-haiku-4-5-20251001",
            max_tokens=150,
            messages=[{
                "role": "user",
                "content": (
                    "Translate this question to French. "
                    "Return only the French translation, nothing else.\n\n"
                    + question
                ),
            }],
        )
        return msg.content[0].text.strip()

    def refuse(self) -> dict:
        """Refusal for non-olive questions."""
        return {
            "answer":  REFUSAL_AR,
            "source":  "",
            "refused": True,
        }
