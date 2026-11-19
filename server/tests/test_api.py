from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.schemas import EngineStatus


def settings(tmp_path):
    return Settings(
        model_root=tmp_path,
        asr_model_dir=tmp_path / "asr",
        tts_model_dir=tmp_path / "tts",
        tts_sid=3,
        tts_speed=1.0,
        num_threads=1,
        ffmpeg_bin="ffmpeg",
        qwen_api_key="test-key",
        qwen_base_url="https://qwen.test/v1",
        qwen_model="qwen-plus",
        cors_origins=("http://localhost:5173",),
    )


class FakeSpeech:
    async def load(self):
        return None

    def asr_status(self):
        return EngineStatus(ready=True, detail="fake asr")

    def tts_status(self):
        return EngineStatus(ready=True, detail="fake tts")

    async def transcribe(self, audio):
        assert audio == b"audio"
        return "你好，面试官"

    async def synthesize(self, text):
        assert text == "请介绍一下你的项目"
        return b"RIFFfake-wave"


class FakeChat:
    def status(self):
        return EngineStatus(ready=True, detail="fake qwen")

    async def chat(self, text, session_id):
        return session_id or "session-1", f"回答：{text}"

    async def reset(self, session_id):
        return None


def client(tmp_path):
    app = create_app(
        settings=settings(tmp_path),
        speech=FakeSpeech(),
        chat=FakeChat(),
        load_models=False,
    )
    return TestClient(app)


def test_health_and_full_voice_chain(tmp_path):
    with client(tmp_path) as api:
        health = api.get(
            "/api/health",
            headers={"Origin": "http://localhost:5173"},
        )
        assert health.status_code == 200
        assert health.json()["status"] == "ok"
        assert health.headers["access-control-allow-origin"] == "http://localhost:5173"

        stt = api.post(
            "/api/speech/stt",
            files={"audio": ("answer.webm", b"audio", "audio/webm")},
        )
        assert stt.status_code == 200
        assert stt.json()["text"] == "你好，面试官"

        chat = api.post(
            "/api/chat",
            json={"text": "介绍一下项目", "sessionId": "session-1"},
        )
        assert chat.json() == {
            "sessionId": "session-1",
            "reply": "回答：介绍一下项目",
        }

        tts = api.post(
            "/api/speech/tts",
            json={"text": "请介绍一下你的项目"},
        )
        assert tts.status_code == 200
        assert tts.headers["content-type"].startswith("audio/wav")
        assert tts.content == b"RIFFfake-wave"


def test_missing_audio_is_rejected(tmp_path):
    with client(tmp_path) as api:
        response = api.post(
            "/api/speech/stt",
            files={"audio": ("empty.webm", b"", "audio/webm")},
        )
    assert response.status_code == 422
    assert response.json()["code"] == "E_ASR_FAIL"
