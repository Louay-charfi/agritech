"""
TTS — edge-tts Arabic synthesis (no API key, uses Microsoft neural voices)
Voice: ar-TN-HediNeural (Tunisian Arabic male)
"""

import os
import asyncio
import edge_tts

TTS_VOICE = os.getenv("TTS_VOICE", "ar-TN-HediNeural")


async def synthesize(text: str) -> bytes:
    """Async: returns MP3 bytes for the given Arabic text."""
    communicate = edge_tts.Communicate(text, TTS_VOICE)
    chunks = []
    async for chunk in communicate.stream():
        if chunk["type"] == "audio":
            chunks.append(chunk["data"])
    return b"".join(chunks)


def synthesize_sync(text: str) -> bytes:
    """Sync wrapper for use outside async contexts."""
    loop = asyncio.new_event_loop()
    try:
        return loop.run_until_complete(synthesize(text))
    finally:
        loop.close()
