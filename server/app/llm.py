from __future__ import annotations

import asyncio
import json
import re
import uuid
from typing import Any, TypeVar

import httpx
from pydantic import BaseModel, ValidationError

from .config import Settings
from .errors import ApiProblem
from .schemas import EngineStatus

SYSTEM_PROMPT = (
    "你是“面试压力测试舱”的语音陪练助手。"
    "请用简洁、自然的中文回答，优先给出可执行的建议；"
    "单次回答控制在120字以内，方便直接朗读。"
    "不要使用 Markdown 表格。"
)

MAX_HISTORY_MESSAGES = 10
MAX_RESPONSE_CHARS = 60_000
T = TypeVar("T", bound=BaseModel)


def _parse_json_content(content: str) -> Any:
    trimmed = content.strip()
    trimmed = re.sub(r"^```(?:json)?\s*", "", trimmed, flags=re.IGNORECASE)
    trimmed = re.sub(r"\s*```$", "", trimmed)
    try:
        return json.loads(trimmed)
    except json.JSONDecodeError:
        start = trimmed.find("{")
        end = trimmed.rfind("}")
        if start >= 0 and end > start:
            return json.loads(trimmed[start : end + 1])
        raise


class QwenClient:
    """OpenAI 兼容的千问客户端：文本对话与结构化 JSON 共用一套请求和错误映射。"""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def status(self) -> EngineStatus:
        return EngineStatus(
            ready=bool(self.settings.qwen_api_key),
            detail=(
                f"千问 {self.settings.qwen_model} 已配置"
                if self.settings.qwen_api_key
                else "尚未配置 QWEN_API_KEY"
            ),
        )

    async def complete_text(
        self,
        messages: list[dict[str, str]],
        *,
        temperature: float = 0.7,
        max_tokens: int = 600,
        response_format: dict[str, str] | None = None,
    ) -> str:
        if not self.settings.qwen_api_key:
            raise ApiProblem(
                503,
                "E_API_KEY_MISSING",
                "后端尚未配置 QWEN_API_KEY",
                False,
            )
        payload: dict[str, Any] = {
            "model": self.settings.qwen_model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": False,
            "enable_thinking": False,
        }
        if response_format:
            payload["response_format"] = response_format
        return await self._request_content(payload)

    async def complete_json(
        self,
        messages: list[dict[str, str]],
        model_type: type[T],
        *,
        temperature: float = 0.2,
        max_tokens: int = 2400,
    ) -> T:
        current = list(messages)
        last_error: Exception | None = None
        for _ in range(2):
            content = await self.complete_text(
                current,
                temperature=temperature,
                max_tokens=max_tokens,
                response_format={"type": "json_object"},
            )
            try:
                return model_type.model_validate(_parse_json_content(content))
            except (json.JSONDecodeError, ValidationError, TypeError) as exc:
                last_error = exc
                current = [
                    *messages,
                    {"role": "assistant", "content": content[:4000]},
                    {
                        "role": "user",
                        "content": (
                            "上面的输出没有通过 JSON 校验。请严格按照系统消息要求的 JSON 结构"
                            "重新输出，只输出一个 JSON 对象。错误摘要："
                            f"{str(exc)[:800]}"
                        ),
                    },
                ]
        raise ApiProblem(
            502,
            "E_LLM_BAD_JSON",
            "千问未返回符合接口约定的结构化数据",
            True,
        ) from last_error

    async def _request_content(self, payload: dict[str, Any]) -> str:
        response = await self._send(payload)
        while response.status_code == 400:
            unsupported = next(
                (
                    key
                    for key in ("response_format", "enable_thinking")
                    if key in payload and key in response.text.lower()
                ),
                None,
            )
            if unsupported is None:
                break
            payload = {key: value for key, value in payload.items() if key != unsupported}
            response = await self._send(payload)

        if response.status_code in (401, 403):
            raise ApiProblem(
                503,
                "E_API_KEY_MISSING",
                "QWEN_API_KEY 无效或已过期",
                False,
            )
        if response.status_code == 429:
            raise ApiProblem(
                429,
                "E_RATE_LIMIT",
                "千问接口当前限流，请稍后再试",
                True,
            )
        if response.status_code >= 400:
            raise ApiProblem(
                502,
                "E_LLM_REQUEST_FAILED",
                f"千问服务返回 HTTP {response.status_code}",
                response.status_code >= 500,
            )
        try:
            data = response.json()
            content = data["choices"][0]["message"]["content"]
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise ApiProblem(
                502,
                "E_LLM_BAD_JSON",
                "千问返回了无法解析的内容",
                True,
            ) from exc
        if not isinstance(content, str) or not content.strip():
            raise ApiProblem(
                502,
                "E_LLM_BAD_JSON",
                "千问没有返回有效文本",
                True,
            )
        if len(content) > MAX_RESPONSE_CHARS:
            raise ApiProblem(
                502,
                "E_LLM_BAD_JSON",
                "千问返回内容过长",
                True,
            )
        return content.strip()

    async def _send(self, payload: dict[str, Any]) -> httpx.Response:
        headers = {
            "Authorization": f"Bearer {self.settings.qwen_api_key}",
            "Content-Type": "application/json",
        }
        try:
            async with httpx.AsyncClient(timeout=90.0, trust_env=False) as client:
                return await client.post(
                    f"{self.settings.qwen_base_url}/chat/completions",
                    json=payload,
                    headers=headers,
                )
        except httpx.TimeoutException as exc:
            raise ApiProblem(
                504,
                "E_LLM_TIMEOUT",
                "千问响应超时，请重试",
                True,
            ) from exc
        except httpx.HTTPError as exc:
            raise ApiProblem(
                502,
                "E_LLM_REQUEST_FAILED",
                "无法连接千问服务",
                True,
            ) from exc


class QwenChatService:
    def __init__(self, settings: Settings, client: QwenClient | None = None) -> None:
        self.settings = settings
        self.client = client or QwenClient(settings)
        self._sessions: dict[str, list[dict[str, str]]] = {}
        self._lock = asyncio.Lock()

    def status(self) -> EngineStatus:
        return self.client.status()

    async def chat(self, text: str, session_id: str | None) -> tuple[str, str]:
        session = session_id or uuid.uuid4().hex
        async with self._lock:
            history = self._sessions.setdefault(session, [])
            history.append({"role": "user", "content": text.strip()})

        try:
            reply = await self.client.complete_text(
                [
                    {"role": "system", "content": SYSTEM_PROMPT},
                    *history[-MAX_HISTORY_MESSAGES:],
                ],
                temperature=0.7,
                max_tokens=300,
            )
        except ApiProblem:
            async with self._lock:
                self._restore_history(session, history[:-1])
            raise
        async with self._lock:
            history.append({"role": "assistant", "content": reply})
            self._sessions[session] = history[-MAX_HISTORY_MESSAGES:]
        return session, reply

    async def reset(self, session_id: str) -> None:
        async with self._lock:
            self._sessions.pop(session_id, None)

    def _restore_history(
        self,
        session: str,
        history: list[dict[str, str]],
    ) -> None:
        if history:
            self._sessions[session] = history[-MAX_HISTORY_MESSAGES:]
        else:
            self._sessions.pop(session, None)
