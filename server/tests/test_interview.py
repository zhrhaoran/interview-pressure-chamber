from __future__ import annotations

import asyncio
import json
from typing import Any

from fastapi.testclient import TestClient

from app.config import Settings
from app.interview import InterviewService
from app.interview_schemas import DIMENSIONS
from app.main import create_app
from app.schemas import EngineStatus

RESUME = (
    "陈亦然，软件工程本科。校园二手交易平台负责人，"
    "负责交易与库存链路，使用 Redis 做缓存，接口性能提升 40%。"
)


class FakeSpeech:
    async def load(self):
        return None

    def asr_status(self):
        return EngineStatus(ready=True, detail="fake asr")

    def tts_status(self):
        return EngineStatus(ready=True, detail="fake tts")

    async def transcribe(self, audio):
        return ""

    async def synthesize(self, text):
        return b""


class FakeChat:
    def status(self):
        return EngineStatus(ready=True, detail="fake qwen")

    async def chat(self, text, session_id):
        return session_id or "session-1", "好的"

    async def reset(self, session_id):
        return None


class FakeInterviewLlm:
    def __init__(self) -> None:
        self.models: list[str] = []

    async def complete_json(self, messages, model_type, **kwargs):
        self.models.append(model_type.__name__)
        user_content = messages[-1]["content"]
        payload: Any
        try:
            payload = json.loads(user_content)
        except json.JSONDecodeError:
            payload = user_content

        if model_type.__name__ == "ResumeProfile":
            return model_type.model_validate(
                {
                    "basics": {
                        "name": "陈亦然",
                        "degree": "本科",
                        "major": "软件工程",
                        "targetRole": "后端开发工程师",
                    },
                    "projects": [
                        {
                            "title": "校园二手交易平台",
                            "description": "负责交易与库存链路，使用 Redis 做缓存。",
                            "metrics": ["接口性能提升 40%"],
                        }
                    ],
                    "skills": ["Java", "Redis"],
                    "riskyClaims": [
                        {
                            "text": "接口性能提升 40%",
                            "sourceRef": "校园二手交易平台 · 性能段",
                            "status": "untested",
                        }
                    ],
                }
            )
        if model_type.__name__ == "JdDraftResponse":
            return model_type.model_validate(
                {
                    "requirements": [
                        {"id": "req-x", "text": "熟悉 Redis 缓存设计"},
                        {"id": "req-y", "text": "具备性能优化经验"},
                    ]
                }
            )
        if model_type.__name__ == "JdMatchResponse":
            requirements = []
            for candidate in payload:
                evidence = candidate["candidates"][0] if candidate["candidates"] else None
                requirements.append(
                    {
                        "id": candidate["id"],
                        "match": "full" if evidence else "missing",
                        **({"evidence": evidence} if evidence else {}),
                    }
                )
            return model_type.model_validate({"requirements": requirements})
        if model_type.__name__ == "AgentQuestionPlan":
            dimensions = payload["assignedDimensions"]
            name = payload["interviewer"]["name"]
            questions = [
                {
                    "question": f"{name}的{DIMENSION_LABEL[dimension]}问题",
                    "dimension": dimension,
                    "resumeRef": "校园二手交易平台",
                }
                for dimension in dimensions
            ]
            questions.append(
                {
                    "question": f"{name}的风险追问题",
                    "dimension": dimensions[0],
                    "resumeRef": "校园二手交易平台 · 性能段",
                }
            )
            return model_type.model_validate({"questions": questions})
        if model_type.__name__ == "EvaluationDraft":
            dimension = payload["currentDimension"]
            depth = payload["followUpDepth"]
            question = f"继续追问第 {depth + 1} 层"
            return model_type.model_validate(
                {
                    "evaluation": {
                        "dimension": dimension,
                        "score": 3,
                        "tags": ["有回应", "口径待补"],
                        "shouldFollowUp": True,
                        "followUpQuestion": question,
                        "patienceDelta": -5,
                    },
                    "dimensionScores": {
                        "professional": 3,
                        "logic": 3,
                        "pressure": 3,
                        "honesty": 3,
                        "communication": 3,
                    },
                    "riskyClaimUpdates": [],
                }
            )
        if model_type.__name__ == "ReportNarrative":
            return model_type.model_validate(
                {
                    "checklist": ["补齐数字口径", "讲清个人贡献", "补强弱项证据"],
                    "verdict": "证据链还需要补强，但方向是对的。",
                    "handbookItems": [
                        {
                            "turnId": turn_id,
                            "idealAnswerOutline": "结论 → 证据 → 结果 → 复盘",
                        }
                        for turn_id in payload["handbookTurnIds"]
                    ],
                }
            )
        raise AssertionError(f"unexpected model: {model_type.__name__}")


DIMENSION_LABEL = {
    "professional": "专业深度",
    "logic": "逻辑链路",
    "pressure": "抗压表现",
    "honesty": "表述可信度",
    "communication": "沟通表达",
}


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


def test_interview_api_uses_three_agents(tmp_path):
    fake_llm = FakeInterviewLlm()
    app = create_app(
        settings=settings(tmp_path),
        speech=FakeSpeech(),
        chat=FakeChat(),
        interview=InterviewService(fake_llm),
        load_models=False,
    )
    with TestClient(app) as api:
        profile_response = api.post(
            "/api/interview/profile",
            json={"resumeText": RESUME},
        )
        assert profile_response.status_code == 200
        profile = profile_response.json()
        assert profile["basics"]["name"] == "陈亦然"
        assert profile["riskyClaims"][0]["status"] == "untested"

        jd_response = api.post(
            "/api/interview/jd",
            json={"profile": profile, "jdText": "熟悉 Redis，具备性能优化经验"},
        )
        assert jd_response.status_code == 200
        requirements = jd_response.json()["requirements"]
        assert all(item["match"] == "full" for item in requirements)

        start_response = api.post(
            "/api/interview/start",
            json={
                "profile": profile,
                "jdMatches": requirements,
                "types": ["tech", "hr", "director"],
                "pressure": "standard",
            },
        )
        assert start_response.status_code == 200
        started = start_response.json()
        assert {item["type"] for item in started["interviewers"]} == {
            "tech",
            "hr",
            "director",
        }
        assert started["firstTurn"]["interviewerId"] == "interviewer-tech"

        turn = started["firstTurn"]
        for index in range(4):
            answer = api.post(
                "/api/interview/answer",
                json={
                    "sessionId": started["sessionId"],
                    "turnId": turn["id"],
                    "answerText": f"我的第 {index + 1} 次回答",
                },
            )
            assert answer.status_code == 200
            body = answer.json()
            assert body["nextTurn"] is not None
            assert body["evaluation"]["patienceDelta"] == -5
            turn = body["nextTurn"]

        finish = api.post(
            "/api/interview/finish",
            json={"sessionId": started["sessionId"]},
        )
        assert finish.status_code == 200
        report = finish.json()
        assert report["offerIndex"] == 60
        assert len(report["turns"]) == 4
        assert len(report["handbookItems"]) == 4
        assert fake_llm.models.count("AgentQuestionPlan") == 3


def test_single_agent_still_covers_all_dimensions():
    service = InterviewService(FakeInterviewLlm())

    async def run():
        profile = await service.extract_profile(RESUME)
        jd = await service.match_jd(profile, "熟悉 Redis，具备性能优化经验")
        started = await service.start_interview(
            profile=profile,
            jd_matches=jd.requirements,
            types=["tech"],
            pressure="standard",
        )
        session = service._sessions[started.session_id]
        planned = [session.current_turn, *session.queue]
        assert {item.dimension for item in planned} == set(DIMENSIONS)
        assert len(planned) >= 5

    asyncio.run(run())


def test_interview_requires_at_least_one_type(tmp_path):
    app = create_app(
        settings=settings(tmp_path),
        speech=FakeSpeech(),
        chat=FakeChat(),
        interview=InterviewService(FakeInterviewLlm()),
        load_models=False,
    )
    with TestClient(app) as api:
        response = api.post(
            "/api/interview/start",
            json={
                "profile": {
                    "basics": {},
                    "projects": [],
                    "skills": [],
                    "riskyClaims": [],
                },
                "jdMatches": [],
                "types": [],
                "pressure": "standard",
            },
        )
    assert response.status_code == 422
    assert response.json()["code"] == "E_SESSION_NOT_READY"
