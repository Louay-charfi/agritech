"""
TuniSpeech-AI ASR using the local Hugging Face cache on GPU.
Pipeline: audio bytes -> ffmpeg stdin pipe -> raw PCM -> numpy -> HF transformers pipeline.
"""

import os
import subprocess
from io import BytesIO
from pathlib import Path

import imageio_ffmpeg
import numpy as np
import soundfile as sf
import torch
from transformers import pipeline as hf_pipeline

_FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
TUNISPEECH_MODEL = os.getenv("TUNISPEECH_MODEL", "TuniSpeech-AI/whisper-tunisian-dialect")
TUNISPEECH_CACHE_DIR = (
    Path.home()
    / ".cache"
    / "huggingface"
    / "hub"
    / "models--TuniSpeech-AI--whisper-tunisian-dialect"
    / "snapshots"
)

_DEVICE = 0 if torch.cuda.is_available() else -1
_DTYPE = torch.float16 if torch.cuda.is_available() else torch.float32


def _resolve_tunispeech_model() -> str:
    """Prefer the cached TuniSpeech snapshot so startup works offline and stays local."""
    explicit = os.getenv("TUNISPEECH_MODEL_PATH")
    if explicit:
        path = Path(explicit)
        if not path.exists():
            raise FileNotFoundError(f"TUNISPEECH_MODEL_PATH does not exist: {path}")
        return str(path)

    if TUNISPEECH_CACHE_DIR.exists():
        snapshots = sorted(
            (p for p in TUNISPEECH_CACHE_DIR.iterdir() if p.is_dir()),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        for snapshot in snapshots:
            required = ["config.json", "model.safetensors", "tokenizer.json", "processor_config.json"]
            if all((snapshot / name).exists() for name in required):
                return str(snapshot)

    return TUNISPEECH_MODEL


def _to_numpy(audio_bytes: bytes, ext: str) -> np.ndarray:
    """Convert any audio format to 16 kHz mono float32 entirely in memory."""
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
        _FFMPEG,
        "-y",
        "-i",
        "pipe:0",
        "-ar",
        "16000",
        "-ac",
        "1",
        "-f",
        "s16le",
        "pipe:1",
    ]
    proc = subprocess.run(cmd, input=audio_bytes, capture_output=True, timeout=30)
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.decode("utf-8", errors="replace"))

    return np.frombuffer(proc.stdout, dtype=np.int16).astype(np.float32) / 32768.0


class WhisperASR:
    def __init__(self):
        device_label = f"GPU (cuda:{_DEVICE})" if _DEVICE >= 0 else "CPU"
        model_path = _resolve_tunispeech_model()
        print(f"ASR: loading TuniSpeech from {model_path} on {device_label} fp16={_DTYPE == torch.float16}...")
        self.model = hf_pipeline(
            "automatic-speech-recognition",
            model=model_path,
            tokenizer=model_path,
            feature_extractor=model_path,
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
