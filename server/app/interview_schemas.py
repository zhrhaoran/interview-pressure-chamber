from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

Dimension = Literal["professional", "logic", "pressure", "honesty", "communication"]
InterviewType = Literal["tech", "hr", "director"]
PressureLevel = Literal["intern", "standard", "hell"]
MatchLevel = Literal["full", "weak", "missing"]
RiskyClaimStatus = Literal["untested", "verified", "exposed"]

DIMENSIONS: tuple[Dimension, ...] = (
    "professional",
    "logic",
    "pressure",
    "honesty",
    "communication",
)


class CamelModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra="ignore",
    )


class Basics(CamelModel):
    name: str | None = None
    degree: str | None = None
    major: str | None = None
    target_role: str | None = None


class ProjectItem(CamelModel):
    title: str = Field(min_length=1)
    period: str | None = None
    description: str = Field(min_length=1)
    metrics: list[str] = Field(default_factory=list)


class RiskyClaim(CamelModel):
    text: str = Field(min_length=1)
    source_ref: str = Field(min_length=1)
    status: RiskyClaimStatus = "untested"


class ResumeProfile(CamelModel):
    basics: Basics = Field(default_factory=Basics)
    projects: list[ProjectItem] = Field(default_factory=list)
    skills: list[str] = Field(default_factory=list)
    risky_claims: list[RiskyClaim] = Field(default_factory=list)


class JDRequirement(CamelModel):
    id: str = Field(min_length=1)
    text: str = Field(min_length=1)
    match: MatchLevel
    evidence: str | None = None


class InterviewerPersona(CamelModel):
    id: str = Field(min_length=1)
    type: InterviewType
    name: str = Field(min_length=1)
    focus: str = Field(min_length=1)
    patience: float = Field(ge=0, le=100)


class AnswerEvaluation(CamelModel):
    dimension: Dimension
    score: int = Field(ge=0, le=5)
    tags: list[str] = Field(default_factory=list)
    should_follow_up: bool
    follow_up_question: str | None = None
    patience_delta: int = Field(ge=-100, le=100)


class QuestionTurn(CamelModel):
    id: str = Field(min_length=1)
    interviewer_id: str = Field(min_length=1)
    question: str = Field(min_length=1)
    jd_ref: str | None = None
    resume_ref: str | None = None
    answer: str | None = None
    evaluation: AnswerEvaluation | None = None


class Radar(CamelModel):
    professional: float = Field(ge=0, le=5)
    logic: float = Field(ge=0, le=5)
    pressure: float = Field(ge=0, le=5)
    honesty: float = Field(ge=0, le=5)
    communication: float = Field(ge=0, le=5)


class HandbookItem(CamelModel):
    turn_id: str = Field(min_length=1)
    ideal_answer_outline: str = Field(min_length=1)
    repair_advice: str | None = None


class ReportData(CamelModel):
    offer_index: int = Field(ge=0, le=100)
    radar: Radar
    turns: list[QuestionTurn]
    risky_claims: list[RiskyClaim]
    jd_matches: list[JDRequirement]
    checklist: list[str]
    verdict: str
    handbook_items: list[HandbookItem] = Field(default_factory=list)


class ExtractProfileRequest(CamelModel):
    resume_text: str = Field(min_length=1, max_length=80_000)


class MatchJDRequest(CamelModel):
    profile: ResumeProfile
    jd_text: str = Field(min_length=1, max_length=40_000)


class MatchJDResponse(CamelModel):
    requirements: list[JDRequirement]


class StartInterviewRequest(CamelModel):
    profile: ResumeProfile
    jd_matches: list[JDRequirement]
    types: list[InterviewType]
    pressure: PressureLevel


class StartInterviewResponse(CamelModel):
    session_id: str
    interviewers: list[InterviewerPersona]
    first_turn: QuestionTurn


class SubmitAnswerRequest(CamelModel):
    session_id: str = Field(min_length=1, max_length=100)
    turn_id: str = Field(min_length=1, max_length=100)
    answer_text: str = Field(min_length=1, max_length=12_000)


class SubmitAnswerResponse(CamelModel):
    evaluation: AnswerEvaluation
    next_turn: QuestionTurn | None = None
    interviewers: list[InterviewerPersona]


class FinishSessionRequest(CamelModel):
    session_id: str = Field(min_length=1, max_length=100)


class JdDraftRequirement(CamelModel):
    id: str = ""
    text: str = Field(min_length=1)


class JdDraftResponse(CamelModel):
    requirements: list[JdDraftRequirement] = Field(min_length=1, max_length=30)


class JdMatchItem(CamelModel):
    id: str = Field(min_length=1)
    match: MatchLevel
    evidence: str | None = None


class JdMatchResponse(CamelModel):
    requirements: list[JdMatchItem] = Field(min_length=1)


class PlannedQuestionDraft(CamelModel):
    question: str = Field(min_length=1)
    dimension: Dimension
    jd_ref: str | None = None
    resume_ref: str | None = None


class AgentQuestionPlan(CamelModel):
    questions: list[PlannedQuestionDraft] = Field(min_length=1, max_length=6)


class DimensionScores(CamelModel):
    professional: int = Field(ge=0, le=5)
    logic: int = Field(ge=0, le=5)
    pressure: int = Field(ge=0, le=5)
    honesty: int = Field(ge=0, le=5)
    communication: int = Field(ge=0, le=5)


class RiskyClaimUpdate(CamelModel):
    source_ref: str = Field(min_length=1)
    status: Literal["verified", "exposed"]


class EvaluationDraft(CamelModel):
    evaluation: AnswerEvaluation
    dimension_scores: DimensionScores
    risky_claim_updates: list[RiskyClaimUpdate] = Field(default_factory=list)


class ReportNarrative(CamelModel):
    checklist: list[str] = Field(min_length=1, max_length=6)
    verdict: str = Field(min_length=1)
    handbook_items: list[HandbookItem] = Field(default_factory=list)
