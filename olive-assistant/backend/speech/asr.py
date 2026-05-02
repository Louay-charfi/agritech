"""
TuniSpeech-AI ASR — Whisper fine-tuned for Tunisian Arabic dialect, GPU-accelerated
Pipeline: audio bytes → ffmpeg stdin pipe → raw PCM → numpy → HF transformers pipeline
"""

import os
import subprocess
import numpy as np
import soundfile as sf
import imageio_ffmpeg
import torch
from io import BytesIO
from transformers import pipeline as hf_pipeline

_FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
TUNISPEECH_MODEL = os.getenv("TUNISPEECH_MODEL", "TuniSpeech-AI/whisper-tunisian-dialect")

_DEVICE  = 0 if torch.cuda.is_available() else -1          # 0 = first GPU, -1 = CPU
_DTYPE   = torch.float16 if torch.cuda.is_available() else torch.float32


def _to_numpy(audio_bytes: bytes, ext: str) -> np.ndarray:
    """Convert any audio format to 16 kHz mono float32 — entirely in memory."""
    fmt = ext.lstrip(".")

    if fmt in ("wav", "wave"):
        audio, sr = sf.read(BytesIO(audio_bytes), dtype="float32", always_2d=False)
        if audio.ndim > 1:
            audio = audio.mean(axis=1)
        if sr != 16000:
            from scipy.signal import resample as sci_resample
            audio = sci_resample(audio, int(len(audio) * 16000 / sr)).astype(np.float32)
        return audio

    cmd = [
        _FFMPEG, "-y",
        "-i", "pipe:0",
        "-ar", "16000",
        "-ac", "1",
        "-f", "s16le",
        "pipe:1",
    ]
    proc = subprocess.run(cmd, input=audio_bytes, capture_output=True, timeout=30)
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.decode("utf-8", errors="replace"))

    return np.frombuffer(proc.stdout, dtype=np.int16).astype(np.float32) / 32768.0


class WhisperASR:
    def __init__(self):
        device_label = f"GPU (cuda:{_DEVICE})" if _DEVICE >= 0 else "CPU"
        print(f"ASR: loading {TUNISPEECH_MODEL} on {device_label} fp16={_DTYPE == torch.float16}…")
        self.model = hf_pipeline(
            "automatic-speech-recognition",
            model=TUNISPEECH_MODEL,
            device=_DEVICE,
            torch_dtype=_DTYPE,
        )
        print("ASR: ready")

    def transcribe(self, audio_bytes: bytes, ext: str = ".webm") -> str:
        audio_np = _to_numpy(audio_bytes, ext)
        result = self.model(
            {"array": audio_np, "sampling_rate": 16000},
            generate_kwargs={"language": "arabic", "task": "transcribe"},
        )
        return result["text"].strip()
