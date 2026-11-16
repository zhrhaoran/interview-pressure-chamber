from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

SERVER_ROOT = Path(__file__).resolve().parents[1]
load_dotenv(SERVER_ROOT / ".env")


def _path_from_env(name: str, default: Path) -> Path:
    value = os.getenv(name, "").strip()
    return Path(value).expanduser().resolve() if value else default


def _discover_model_dir(root: Path, pattern: str, required_file: str) -> Path:
    direct = sorted(
        path
        for path in root.glob(pattern)
        if path.is_dir() and (path / required_file).is_file()
    )
    return direct[0] if direct else root / pattern.replace("*", "default")


@dataclass(frozen=True)
class Settings:
    model_root: Path
    asr_model_dir: Path
    tts_model_dir: Path
    tts_sid: int
    tts_speed: float
    num_threads: int
    ffmpeg_bin: str
    qwen_api_key: str
    qwen_base_url: str
    qwen_model: str
    cors_origins: tuple[str, ...]
    max_audio_bytes: int = 20 * 1024 * 1024

    @classmethod
    def from_env(cls) -> "Settings":
        model_root = _path_from_env("VOICE_MODEL_ROOT", SERVER_ROOT / "models")
        asr_dir = _path_from_env(
            "ASR_MODEL_DIR",
            _discover_model_dir(model_root, "*sense-voice*", "model.int8.onnx"),
        )
        tts_dir = _path_from_env(
            "TTS_MODEL_DIR",
            _discover_model_dir(model_root, "*kokoro*", "model.int8.onnx"),
        )
        origins = tuple(
            item.strip()
            for item in os.getenv(
                "CORS_ORIGINS",
                "http://localhost:5173,http://127.0.0.1:5173",
            ).split(",")
            if item.strip()
        )
        return cls(
            model_root=model_root,
            asr_model_dir=asr_dir,
            tts_model_dir=tts_dir,
            tts_sid=int(os.getenv("TTS_SID", "3")),
            tts_speed=float(os.getenv("TTS_SPEED", "1.0")),
            num_threads=int(os.getenv("VOICE_NUM_THREADS", "4")),
            ffmpeg_bin=os.getenv("FFMPEG_BIN", "ffmpeg"),
            qwen_api_key=os.getenv("QWEN_API_KEY", "").strip(),
            qwen_base_url=os.getenv(
                "QWEN_BASE_URL",
                "https://maas.qianwenaiapi.com/compatible-mode/v1",
            ).rstrip("/"),
            qwen_model=os.getenv("QWEN_MODEL", "qwen3.8-flash"),
            cors_origins=origins,
        )
