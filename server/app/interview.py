from __future__ import annotations

import asyncio
import re
import uuid
from dataclasses import dataclass, field
from typing import Any, Protocol

from pydantic import BaseModel

from .errors import ApiProblem
from .interview_agents import (
    DIMENSION_LABEL,
    InterviewerAgent,
    assign_dimensions,
    evaluation_messages,
    jd_match_messages,
    jd_split_messages,
    profile_messages,
    question_plan_messages,
    report_messages,
    select_agents,
)
from .interview_schemas import (
    DIMENSIONS,
    AgentQuestionPlan,
    AnswerEvaluation,
    Dimension,
    EvaluationDraft,
    FinishSessionRequest,
    HandbookItem,
    InterviewType,
    JDRequirement,
    JdDraftResponse,
    JdMatchResponse,
    MatchJDResponse,
    PlannedQuestionDraft,
    PressureLevel,
    QuestionTurn,
    Radar,
    ReportData,
    ReportNarrative,
    ResumeProfile,
    RiskyClaim,
    StartInterviewResponse,
    SubmitAnswerRequest,
    SubmitAnswerResponse,
)

PACE: dict[PressureLevel, float] = {
    "intern": 0.4,
    "standard": 1.0,
    "hell": 1.35,
}

MAX_FOLLOW_UP_DEPTH = 3
MAX_QUESTIONS = 8


class JsonLlmClient(Protocol):
    async def complete_json(
        self,
        messages: list[dict[str, str]],
        model_type: type[BaseModel],
        *,
        temperature: float = 0.2,
        max_tokens: int = 2400,
    ) -> Any: ...


@dataclass
class PlannedQuestion:
    id: str
    interviewer_id: str
    question: str
    dimension: Dimension
    jd_ref: str | None = None
    resume_ref: str | None = None


@dataclass
class InterviewSession:
    id: str
    profile: ResumeProfile
    jd_matches: list[JDRequirement]
    pressure: PressureLevel
    interviewers: list[dict[str, Any]]
    risky_claims: list[RiskyClaim]
    queue: list[PlannedQuestion]
    current_turn: PlannedQuestion
    current_dimension: Dimension
    follow_up_depth: int
    turns: list[QuestionTurn]
    score_history: list[dict[str, int]]
    next_turn_number: int
    ended: bool = False
    report: ReportData | None = None
    lock: asyncio.Lock = field(default_factory=asyncio.Lock, repr=False)


def _to_public_turn(question: PlannedQuestion) -> QuestionTurn:
    return QuestionTurn(
        id=question.id,
        interviewer_id=question.interviewer_id,
        question=question.question,
        jd_ref=question.jd_ref,
        resume_ref=question.resume_ref,
    )


def _next_turn_id(session: InterviewSession) -> str:
    turn_id = f"t-{session.next_turn_number:02d}"
    session.next_turn_number += 1
    return turn_id


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def _profile_chunks(profile: ResumeProfile) -> list[str]:
    chunks: list[str] = []
    for project in profile.projects:
        chunks.extend([project.title, project.description, *project.metrics])
    if profile.skills:
        chunks.append("、".join(profile.skills))
    if profile.basics.target_role:
        chunks.append(profile.basics.target_role)
    seen: set[str] = set()
    return [item for item in chunks if item and not (item in seen or seen.add(item))]


def _tokenize(text: str) -> set[str]:
    tokens: set[str] = set()
    for part in re.findall(
        r"[a-z][a-z0-9+#.\-]*|[\u4e00-\u9fff]+|\d+(?:\.\d+)?%?",
        text.lower(),
    ):
        if re.fullmatch(r"[\u4e00-\u9fff]+", part):
            if len(part) <= 4:
                tokens.add(part)
            tokens.update(part[index : index + 2] for index in range(len(part) - 1))
        else:
            tokens.add(part)
    return tokens


def _retrieve_candidates(requirement: str, chunks: list[str]) -> list[str]:
    tokens = _tokenize(requirement)
    scored: list[tuple[int, str]] = []
    for chunk in chunks:
        lowered = chunk.lower()
        score = sum(len(token) for token in tokens if token in lowered)
        if score > 0:
            scored.append((score, chunk))
    scored.sort(key=lambda item: item[0], reverse=True)
    return [chunk for _, chunk in scored[:3]]


def _fallback_question(dimension: Dimension, profile: ResumeProfile) -> str:
    project = profile.projects[0].title if profile.projects else "你最有代表性的项目"
    metric = next(
        (metric for project_item in profile.projects for metric in project_item.metrics),
        "你写下的量化结果",
    )
    templates: dict[Dimension, str] = {
        "professional": (
            f"你在“{project}”里最核心的技术难点是什么？当时有哪些方案，最后为什么选了这个？"
        ),
        "logic": (
            f"用“目标—约束—方案—验证—结果”讲一遍“{project}”，重点说清每一步的依据。"
        ),
        "pressure": (
            f"如果我现在质疑“{metric}”并不能证明你的贡献，你会拿什么证据重新说明？"
        ),
        "honesty": (
            f"“{metric}”这个数字的基线、样本量和统计口径分别是什么？"
        ),
        "communication": (
            f"用两分钟向一个非技术同事解释“{project}”，要求他听完能复述你的具体贡献。"
        ),
    }
    return templates[dimension]


def _clean_profile(profile: ResumeProfile, resume_text: str) -> ResumeProfile:
    claims = [
        claim.model_copy(update={"status": "untested"})
        for claim in profile.risky_claims
        if claim.text in resume_text
    ]
    projects = [
        project.model_copy(
            update={
                "metrics": [
                    metric for metric in project.metrics if metric in resume_text
                ]
            }
        )
        for project in profile.projects
    ]
    return profile.model_copy(update={"risky_claims": claims, "projects": projects})


def _normalize_evaluation(
    draft: EvaluationDraft,
    *,
    current_dimension: Dimension,
    pressure: PressureLevel,
    follow_up_depth: int,
) -> tuple[AnswerEvaluation, dict[str, int]]:
    evaluation = draft.evaluation.model_copy(
        update={
            "dimension": current_dimension,
            "patience_delta": round(draft.evaluation.patience_delta * PACE[pressure]),
        }
    )
    follow_up = (evaluation.follow_up_question or "").strip()
    should_follow_up = bool(evaluation.should_follow_up and follow_up)
    if follow_up_depth >= MAX_FOLLOW_UP_DEPTH:
        should_follow_up = False
    evaluation = evaluation.model_copy(
        update={
            "should_follow_up": should_follow_up,
            "follow_up_question": follow_up if should_follow_up else None,
        }
    )
    scores = draft.dimension_scores.model_dump()
    return evaluation, scores


def _radar_from_history(score_history: list[dict[str, int]]) -> Radar:
    radar: dict[str, float] = {}
    for dimension in DIMENSIONS:
        total = sum(scores[dimension] for scores in score_history)
        radar[dimension] = round(total / len(score_history), 1)
    return Radar.model_validate(radar)


def _offer_index(radar: Radar) -> int:
    values = [getattr(radar, dimension) for dimension in DIMENSIONS]
    return round((sum(values) / len(values)) / 5 * 100)


def _handbook_turn_ids(turns: list[QuestionTurn]) -> list[str]:
    return [
        turn.id
        for turn in turns
        if turn.evaluation is not None and turn.evaluation.score <= 3
    ]


def _fallback_narrative(turn_ids: list[str]) -> ReportNarrative:
    return ReportNarrative(
        checklist=[
            "每个关键数字都补齐基线、样本量、测量环境和统计口径。",
            "把“我们完成了”改写成“我负责哪一部分、怎么决策、结果如何衡量”。",
            "弱项不要绕开，先承认缺口，再给出正在补强的具体动作。",
        ],
        verdict="本场暴露出一些证据缺口，先按备战手册逐题补齐，再练一遍表达。",
        handbook_items=[
            HandbookItem(
                turn_id=turn_id,
                ideal_answer_outline=(
                    "结论先行 → 背景与约束 → 你的具体动作 → 可验证结果 → 取舍与复盘"
                ),
                repair_advice="如果原来的证据不足，先说明缺口，再补上可验证的替代证据。",
            )
            for turn_id in turn_ids
        ],
    )


class InterviewService:
    def __init__(self, client: JsonLlmClient) -> None:
        self.client = client
        self._sessions: dict[str, InterviewSession] = {}

    async def extract_profile(self, resume_text: str) -> ResumeProfile:
        if not resume_text.strip():
            raise ApiProblem(422, "E_PARSE_FAIL", "简历内容为空，请上传文件或粘贴文本")
        result = await self.client.complete_json(
            profile_messages(resume_text),
            ResumeProfile,
            temperature=0.2,
            max_tokens=2600,
        )
        return _clean_profile(result, resume_text)

    async def match_jd(
        self,
        profile: ResumeProfile,
        jd_text: str,
    ) -> MatchJDResponse:
        if not jd_text.strip():
            raise ApiProblem(422, "E_PARSE_FAIL", "岗位 JD 内容为空，请粘贴后重试")
        draft = await self.client.complete_json(
            jd_split_messages(jd_text),
            JdDraftResponse,
            temperature=0.2,
            max_tokens=2000,
        )
        requirements = [
            item.text.strip()
            for item in draft.requirements
            if item.text.strip()
        ][:30]
        if not requirements:
            raise ApiProblem(422, "E_PARSE_FAIL", "没有从 JD 中识别出有效要求")

        chunks = _profile_chunks(profile)
        candidates = [
            {
                "id": f"req-{index + 1}",
                "text": text,
                "candidates": _retrieve_candidates(text, chunks),
            }
            for index, text in enumerate(requirements)
        ]

        if not chunks or all(not item["candidates"] for item in candidates):
            return MatchJDResponse(
                requirements=[
                    JDRequirement(
                        id=item["id"],
                        text=item["text"],
                        match="missing",
                    )
                    for item in candidates
                ]
            )

        matched = await self.client.complete_json(
            jd_match_messages(candidates),
            JdMatchResponse,
            temperature=0.2,
            max_tokens=2400,
        )
        by_id: dict[str, Any] = {}
        for item in matched.requirements:
            if item.id not in by_id:
                by_id[item.id] = item

        result: list[JDRequirement] = []
        for candidate in candidates:
            item = by_id.get(candidate["id"])
            evidence = (item.evidence or "").strip() if item else ""
            if (
                item is not None
                and item.match != "missing"
                and evidence in candidate["candidates"]
            ):
                result.append(
                    JDRequirement(
                        id=candidate["id"],
                        text=candidate["text"],
                        match=item.match,
                        evidence=evidence,
                    )
                )
            else:
                result.append(
                    JDRequirement(
                        id=candidate["id"],
                        text=candidate["text"],
                        match="missing",
                    )
                )
        return MatchJDResponse(requirements=result)

    async def start_interview(
        self,
        *,
        profile: ResumeProfile,
        jd_matches: list[JDRequirement],
        types: list[InterviewType],
        pressure: PressureLevel,
    ) -> StartInterviewResponse:
        selected_types = [item for item in ("tech", "director", "hr") if item in set(types)]
        agents = select_agents(selected_types)
        if not agents:
            raise ApiProblem(422, "E_SESSION_NOT_READY", "请至少选择一种面试类型")

        assignment = assign_dimensions(agents)
        jd_payload = [
            item.model_dump(by_alias=True, exclude_none=True) for item in jd_matches
        ]
        results = await asyncio.gather(
            *(
                self.client.complete_json(
                    question_plan_messages(
                        agent,
                        profile=profile,
                        jd_matches=jd_payload,
                        pressure=pressure,
                        assigned_dimensions=assignment[agent.id],
                    ),
                    AgentQuestionPlan,
                    temperature=0.7,
                    max_tokens=1800,
                )
                for agent in agents
            ),
            return_exceptions=True,
        )
        plans: list[AgentQuestionPlan | None] = []
        first_failure: BaseException | None = None
        for result in results:
            if isinstance(result, AgentQuestionPlan):
                plans.append(result)
                continue
            if isinstance(result, ApiProblem) and result.code in {
                "E_API_KEY_MISSING",
                "E_RATE_LIMIT",
            }:
                raise result
            first_failure = first_failure or result
            plans.append(None)
        if all(plan is None for plan in plans):
            if isinstance(first_failure, ApiProblem):
                raise first_failure
            raise ApiProblem(
                502,
                "E_LLM_REQUEST_FAILED",
                "面试官 Agent 暂时不可用，请重试",
                True,
            )

        core: list[PlannedQuestion] = []
        extras: list[PlannedQuestion] = []
        agent_by_dimension: dict[Dimension, InterviewerAgent] = {}
        normalized: dict[str, tuple[list[PlannedQuestionDraft], list[PlannedQuestionDraft]]] = {}
        jd_ids = {item.id for item in jd_matches}

        for agent, plan in zip(agents, plans):
            assigned = assignment[agent.id]
            drafts = plan.questions if plan is not None else []
            used: set[int] = set()
            selected: list[PlannedQuestionDraft] = []
            for dimension in assigned:
                agent_by_dimension[dimension] = agent
                match = next(
                    (
                        (index, draft)
                        for index, draft in enumerate(drafts)
                        if index not in used and draft.dimension == dimension
                    ),
                    None,
                )
                if match is None:
                    selected.append(
                        PlannedQuestionDraft(
                            question=_fallback_question(dimension, profile),
                            dimension=dimension,
                        )
                    )
                else:
                    index, draft = match
                    used.add(index)
                    selected.append(draft)
            remaining = [
                draft
                for index, draft in enumerate(drafts)
                if index not in used and draft.dimension in assigned
            ]
            normalized[agent.id] = (selected, remaining)

        for dimension in DIMENSIONS:
            agent = agent_by_dimension[dimension]
            core.append(
                PlannedQuestion(
                    id="",
                    interviewer_id=agent.id,
                    question=normalized[agent.id][0][assignment[agent.id].index(dimension)].question.strip(),
                    dimension=dimension,
                    resume_ref=normalized[agent.id][0][assignment[agent.id].index(dimension)].resume_ref,
                    jd_ref=(
                        normalized[agent.id][0][assignment[agent.id].index(dimension)].jd_ref
                        if normalized[agent.id][0][assignment[agent.id].index(dimension)].jd_ref in jd_ids
                        else None
                    ),
                )
            )

        seen_questions = {item.question for item in core}
        for agent in agents:
            for draft in normalized[agent.id][1]:
                if len(core) + len(extras) >= MAX_QUESTIONS:
                    break
                question = draft.question.strip()
                if not question or question in seen_questions:
                    continue
                seen_questions.add(question)
                extras.append(
                    PlannedQuestion(
                        id="",
                        interviewer_id=agent.id,
                        question=question,
                        dimension=draft.dimension,
                        resume_ref=draft.resume_ref,
                        jd_ref=draft.jd_ref if draft.jd_ref in jd_ids else None,
                    )
                )

        planned = [*core, *extras][:MAX_QUESTIONS]
        for index, item in enumerate(planned):
            item.id = f"t-{index + 1:02d}"
        first = planned[0]

        interviewers = [
            {
                "id": agent.id,
                "type": agent.type,
                "name": agent.name,
                "focus": agent.focus,
                "patience": _clamp(round(agent.base_patience / PACE[pressure]), 0, 100),
            }
            for agent in agents
        ]
        session = InterviewSession(
            id=uuid.uuid4().hex,
            profile=profile,
            jd_matches=jd_matches,
            pressure=pressure,
            interviewers=interviewers,
            risky_claims=[claim.model_copy() for claim in profile.risky_claims],
            queue=planned[1:],
            current_turn=first,
            current_dimension=first.dimension,
            follow_up_depth=0,
            turns=[_to_public_turn(first)],
            score_history=[],
            next_turn_number=len(planned) + 1,
        )
        self._sessions[session.id] = session
        return StartInterviewResponse(
            session_id=session.id,
            interviewers=interviewers,
            first_turn=_to_public_turn(first),
        )

    async def submit_answer(
        self,
        request: SubmitAnswerRequest,
    ) -> SubmitAnswerResponse:
        session = self._session(request.session_id)
        async with session.lock:
            if (
                session.report is not None
                or session.ended
                or session.current_turn.id != request.turn_id
            ):
                raise ApiProblem(
                    409,
                    "E_SESSION_EXPIRED",
                    "当前题目已变化或面试已结束，请按最新状态继续",
                )
            answer = request.answer_text.strip()
            if not answer:
                raise ApiProblem(422, "E_SESSION_NOT_READY", "回答内容为空")

            interviewer = next(
                item
                for item in session.interviewers
                if item["id"] == session.current_turn.interviewer_id
            )
            agent = next(
                item
                for item in select_agents(
                    [person["type"] for person in session.interviewers]
                )
                if item.id == interviewer["id"]
            )
            current_public = _to_public_turn(session.current_turn)
            current_public.answer = answer
            draft = await self.client.complete_json(
                evaluation_messages(
                    agent,
                    profile=session.profile,
                    jd_matches=[
                        item.model_dump(by_alias=True, exclude_none=True)
                        for item in session.jd_matches
                    ],
                    current_turn=current_public.model_dump(
                        by_alias=True,
                        exclude_none=True,
                    ),
                    recent_turns=[
                        turn.model_dump(by_alias=True, exclude_none=True)
                        for turn in session.turns[-4:]
                    ],
                    current_dimension=session.current_dimension,
                    pressure=session.pressure,
                    follow_up_depth=session.follow_up_depth,
                    risky_claims=[
                        claim.model_dump(by_alias=True)
                        for claim in session.risky_claims
                    ],
                ),
                EvaluationDraft,
                temperature=0.2,
                max_tokens=2200,
            )

            evaluation, scores = _normalize_evaluation(
                draft,
                current_dimension=session.current_dimension,
                pressure=session.pressure,
                follow_up_depth=session.follow_up_depth,
            )
            session.turns[-1].answer = answer
            session.turns[-1].evaluation = evaluation
            session.score_history.append(scores)
            interviewer["patience"] = _clamp(
                interviewer["patience"] + evaluation.patience_delta,
                0,
                100,
            )
            for update in draft.risky_claim_updates:
                claim = next(
                    (
                        item
                        for item in session.risky_claims
                        if item.source_ref == update.source_ref
                    ),
                    None,
                )
                if claim is not None:
                    claim.status = update.status

            if all(item["patience"] <= 0 for item in session.interviewers):
                session.ended = True
                return SubmitAnswerResponse(
                    evaluation=evaluation,
                    interviewers=session.interviewers,
                )

            if evaluation.should_follow_up and evaluation.follow_up_question:
                next_question = PlannedQuestion(
                    id=_next_turn_id(session),
                    interviewer_id=agent.id,
                    question=evaluation.follow_up_question,
                    dimension=session.current_dimension,
                    jd_ref=session.current_turn.jd_ref,
                    resume_ref=session.current_turn.resume_ref,
                )
                session.follow_up_depth += 1
            else:
                session.follow_up_depth = 0
                if not session.queue:
                    session.ended = True
                    return SubmitAnswerResponse(
                        evaluation=evaluation,
                        interviewers=session.interviewers,
                    )
                next_question = session.queue.pop(0)

            next_turn = _to_public_turn(next_question)
            session.current_turn = next_question
            session.current_dimension = next_question.dimension
            session.turns.append(next_turn)
            return SubmitAnswerResponse(
                evaluation=evaluation,
                next_turn=next_turn,
                interviewers=session.interviewers,
            )

    async def finish_session(self, request: FinishSessionRequest) -> ReportData:
        session = self._session(request.session_id)
        async with session.lock:
            if session.report is not None:
                return session.report

            answered = [
                turn.model_copy(deep=True)
                for turn in session.turns
                if turn.evaluation is not None
            ]
            if not answered:
                empty = ReportData(
                    offer_index=0,
                    radar=Radar(
                        professional=0,
                        logic=0,
                        pressure=0,
                        honesty=0,
                        communication=0,
                    ),
                    turns=[],
                    risky_claims=[claim.model_copy() for claim in session.risky_claims],
                    jd_matches=[item.model_copy() for item in session.jd_matches],
                    checklist=["本场尚未完成任何问答，请先完成至少一轮面试再复盘。"],
                    verdict="还没有足够的回答用于评估。",
                    handbook_items=[],
                )
                session.report = empty
                session.ended = True
                return empty

            radar = _radar_from_history(session.score_history)
            offer_index = _offer_index(radar)
            handbook_ids = _handbook_turn_ids(answered)
            narrative: ReportNarrative | None = None
            for _ in range(2):
                candidate = await self.client.complete_json(
                    report_messages(
                        radar={
                            dimension: getattr(radar, dimension)
                            for dimension in DIMENSIONS
                        },
                        offer_index=offer_index,
                        turns=[
                            turn.model_dump(by_alias=True, exclude_none=True)
                            for turn in answered
                        ],
                        risky_claims=[
                            claim.model_dump(by_alias=True)
                            for claim in session.risky_claims
                        ],
                        jd_matches=[
                            item.model_dump(by_alias=True, exclude_none=True)
                            for item in session.jd_matches
                        ],
                        handbook_turn_ids=handbook_ids,
                    ),
                    ReportNarrative,
                    temperature=0.2,
                    max_tokens=2600,
                )
                if sorted(item.turn_id for item in candidate.handbook_items) == sorted(
                    handbook_ids
                ):
                    narrative = candidate
                    break
            if narrative is None:
                narrative = _fallback_narrative(handbook_ids)

            report = ReportData(
                offer_index=offer_index,
                radar=radar,
                turns=answered,
                risky_claims=[claim.model_copy() for claim in session.risky_claims],
                jd_matches=[item.model_copy() for item in session.jd_matches],
                checklist=narrative.checklist,
                verdict=narrative.verdict,
                handbook_items=narrative.handbook_items,
            )
            session.report = report
            session.ended = True
            return report

    def reset(self, session_id: str) -> None:
        self._sessions.pop(session_id, None)

    def _session(self, session_id: str) -> InterviewSession:
        session = self._sessions.get(session_id)
        if session is None:
            raise ApiProblem(
                404,
                "E_SESSION_EXPIRED",
                "面试会话不存在或已失效，请重新开始",
            )
        return session
