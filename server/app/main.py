from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, File, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

from .config import Settings
from .errors import ApiProblem
from .llm import QwenChatService
from .schemas import ChatRequest, ChatResponse, HealthResponse, SttResponse, TtsRequest
from .speech import SpeechService


def create_app(
    settings: Settings | None = None,
    speech: SpeechService | None = None,
    chat: QwenChatService | None = None,
    load_models: bool = True,
) -> FastAPI:
    resolved_settings = settings or Settings.from_env()
    speech_service = speech or SpeechService(resolved_settings)
    chat_service = chat or QwenChatService(resolved_settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if load_models:
            await speech_service.load()
        yield

    app = FastAPI(
        title="面试压力测试舱 · 语音后端",
        version="0.1.0",
        lifespan=lifespan,
    )
    app.state.settings = resolved_settings
    app.state.speech = speech_service
    app.state.chat = chat_service
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(resolved_settings.cors_origins),
        allow_credentials=False,
        allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    @app.exception_handler(ApiProblem)
    async def handle_problem(_request: Request, problem: ApiProblem) -> JSONResponse:
        return JSONResponse(
            status_code=problem.status_code,
            content={
                "code": problem.code,
                "message": problem.message,
                "retryable": problem.retryable,
            },
        )

    def health() -> HealthResponse:
        asr = speech_service.asr_status()
        tts = speech_service.tts_status()
        llm = chat_service.status()
        return HealthResponse(
            status="ok" if asr.ready and tts.ready and llm.ready else "degraded",
            asr=asr,
            tts=tts,
            llm=llm,
        )

    @app.get("/api/health", response_model=HealthResponse)
    async def get_health() -> HealthResponse:
        return health()

    @app.post("/api/models/load", response_model=HealthResponse)
    async def load_models_route() -> HealthResponse:
        await speech_service.load()
        return health()

    @app.post("/api/speech/stt", response_model=SttResponse)
    async def speech_to_text(audio: UploadFile = File(...)) -> SttResponse:
        content = await audio.read(resolved_settings.max_audio_bytes + 1)
        if not content:
            raise ApiProblem(422, "E_ASR_FAIL", "录音内容为空")
        if len(content) > resolved_settings.max_audio_bytes:
            raise ApiProblem(413, "E_ASR_FAIL", "录音文件超过20MB")
        text = await speech_service.transcribe(content)
        return SttResponse(text=text)

    @app.post("/api/chat", response_model=ChatResponse)
    async def chat_with_qwen(payload: ChatRequest) -> ChatResponse:
        session_id, reply = await chat_service.chat(
            payload.text,
            payload.sessionId,
        )
        return ChatResponse(sessionId=session_id, reply=reply)

    @app.delete("/api/chat/{session_id}")
    async def reset_chat(session_id: str) -> dict[str, bool]:
        await chat_service.reset(session_id)
        return {"ok": True}

    @app.post("/api/speech/tts")
    async def text_to_speech(payload: TtsRequest) -> Response:
        audio = await speech_service.synthesize(payload.text)
        return Response(
            content=audio,
            media_type="audio/wav",
            headers={"Content-Disposition": 'inline; filename="reply.wav"'},
        )

    return app


app = create_app()
