from __future__ import annotations

import asyncio
import uuid

import httpx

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


class QwenChatService:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._sessions: dict[str, list[dict[str, str]]] = {}
        self._lock = asyncio.Lock()

    def status(self) -> EngineStatus:
        return EngineStatus(
            ready=bool(self.settings.qwen_api_key),
            detail=(
                f"千问 {self.settings.qwen_model} 已配置"
                if self.settings.qwen_api_key
                else "尚未配置 QWEN_API_KEY"
            ),
        )

    async def chat(self, text: str, session_id: str | None) -> tuple[str, str]:
        if not self.settings.qwen_api_key:
            raise ApiProblem(
                503,
                "E_API_KEY_MISSING",
                "后端尚未配置 QWEN_API_KEY",
                False,
            )
        session = session_id or uuid.uuid4().hex
        async with self._lock:
            history = self._sessions.setdefault(session, [])
            history.append({"role": "user", "content": text.strip()})

        try:
            reply = await self._request_qwen(history)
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

    async def _request_qwen(self, history: list[dict[str, str]]) -> str:
        payload = {
            "model": self.settings.qwen_model,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                *history[-MAX_HISTORY_MESSAGES:],
            ],
            "temperature": 0.7,
            "max_tokens": 300,
            "stream": False,
        }
        headers = {
            "Authorization": f"Bearer {self.settings.qwen_api_key}",
            "Content-Type": "application/json",
        }
        try:
            async with httpx.AsyncClient(timeout=45.0, trust_env=False) as client:
                response = await client.post(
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
        return content.strip()

    def _restore_history(
        self,
        session: str,
        history: list[dict[str, str]],
    ) -> None:
        if history:
            self._sessions[session] = history[-MAX_HISTORY_MESSAGES:]
        else:
            self._sessions.pop(session, None)
