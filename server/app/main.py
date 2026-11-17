from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, File, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

from .config import Settings
from .errors import ApiProblem
from .interview import InterviewService
from .interview_schemas import (
    ExtractProfileRequest,
    FinishSessionRequest,
    MatchJDRequest,
    MatchJDResponse,
    ReportData,
    ResumeProfile,
    StartInterviewRequest,
    StartInterviewResponse,
    SubmitAnswerRequest,
    SubmitAnswerResponse,
)
from .llm import QwenChatService, QwenClient
from .schemas import ChatRequest, ChatResponse, HealthResponse, SttResponse, TtsRequest
from .speech import SpeechService


def create_app(
    settings: Settings | None = None,
    speech: SpeechService | None = None,
    chat: QwenChatService | None = None,
    interview: InterviewService | None = None,
    load_models: bool = True,
) -> FastAPI:
    resolved_settings = settings or Settings.from_env()
    qwen_client = QwenClient(resolved_settings)
    speech_service = speech or SpeechService(resolved_settings)
    chat_service = chat or QwenChatService(resolved_settings, qwen_client)
    interview_service = interview or InterviewService(qwen_client)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if load_models:
            await speech_service.load()
        yield

    app = FastAPI(
        title="面试压力测试舱 · 语音与面试后端",
        version="0.1.0",
        lifespan=lifespan,
    )
    app.state.settings = resolved_settings
    app.state.speech = speech_service
    app.state.chat = chat_service
    app.state.interview = interview_service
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

    @app.post("/api/interview/profile", response_model=ResumeProfile)
    async def extract_interview_profile(payload: ExtractProfileRequest) -> ResumeProfile:
        return await interview_service.extract_profile(payload.resume_text)

    @app.post("/api/interview/jd", response_model=MatchJDResponse)
    async def match_interview_jd(payload: MatchJDRequest) -> MatchJDResponse:
        return await interview_service.match_jd(payload.profile, payload.jd_text)

    @app.post("/api/interview/start", response_model=StartInterviewResponse)
    async def start_interview(payload: StartInterviewRequest) -> StartInterviewResponse:
        return await interview_service.start_interview(
            profile=payload.profile,
            jd_matches=payload.jd_matches,
            types=list(payload.types),
            pressure=payload.pressure,
        )

    @app.post("/api/interview/answer", response_model=SubmitAnswerResponse)
    async def submit_interview_answer(payload: SubmitAnswerRequest) -> SubmitAnswerResponse:
        return await interview_service.submit_answer(payload)

    @app.post("/api/interview/finish", response_model=ReportData)
    async def finish_interview(payload: FinishSessionRequest) -> ReportData:
        return await interview_service.finish_session(payload)

    @app.delete("/api/interview/{session_id}")
    async def reset_interview(session_id: str) -> dict[str, bool]:
        interview_service.reset(session_id)
        return {"ok": True}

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
