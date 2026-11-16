import asyncio

import pytest

from app.config import Settings
from app.errors import ApiProblem
from app.llm import QwenChatService


def make_settings(tmp_path, key=""):
    return Settings(
        model_root=tmp_path,
        asr_model_dir=tmp_path / "asr",
        tts_model_dir=tmp_path / "tts",
        tts_sid=3,
        tts_speed=1.0,
        num_threads=1,
        ffmpeg_bin="ffmpeg",
        qwen_api_key=key,
        qwen_base_url="https://qwen.test/v1",
        qwen_model="qwen-plus",
        cors_origins=(),
    )


def test_missing_qwen_key_is_rejected(tmp_path):
    service = QwenChatService(make_settings(tmp_path))
    with pytest.raises(ApiProblem) as raised:
        asyncio.run(service.chat("你好", None))
    assert raised.value.code == "E_API_KEY_MISSING"
    assert raised.value.status_code == 503
