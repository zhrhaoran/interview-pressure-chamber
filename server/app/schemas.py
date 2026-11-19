from typing import Literal

from pydantic import BaseModel, Field


class EngineStatus(BaseModel):
    ready: bool
    detail: str


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    asr: EngineStatus
    tts: EngineStatus
    llm: EngineStatus


class SttResponse(BaseModel):
    text: str


class ChatRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    sessionId: str | None = None


class ChatResponse(BaseModel):
    sessionId: str
    reply: str


class TtsRequest(BaseModel):
    text: str = Field(min_length=1, max_length=500)
