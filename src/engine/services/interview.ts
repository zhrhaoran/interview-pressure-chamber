import {
  DIMENSIONS,
  type Dimension,
  type FinishSessionInput,
  type InterviewerPersona,
  type JDRequirement,
  type PressureLevel,
  type QuestionTurn,
  type ReportData,
  type ResumeProfile,
  type RiskyClaim,
  type StartInterviewInput,
  type StartInterviewOutput,
  type SubmitAnswerInput,
  type SubmitAnswerOutput,
} from "../../contracts/interview";
import { EngineError } from "../errors";
import { finishReportPrompt, startInterviewPrompt, submitAnswerPrompt } from "../prompts";
import type { JsonLlmClient } from "../providers/openAiCompatible";
import { SessionStore } from "../sessionStore";
import { clamp, clone } from "../utils";
import {
  calculateOfferIndex,
  calculateRadar,
  handbookTurnIds as findHandbookTurnIds,
} from "./report";
import {
  reportNarrativeSchema,
  startInterviewResultSchema,
  submitAnswerResultSchema,
  type DimensionScores,
  type PlannedQuestion,
} from "./schemas";

interface PlannedTurn extends PlannedQuestion {
  id: string;
}

const PACE: Record<PressureLevel, number> = {
  intern: 0.4,
  standard: 1,
  hell: 1.35,
};

interface LiveSession {
  id: string;
  profile: ResumeProfile;
  jdMatches: JDRequirement[];
  pressure: PressureLevel;
  interviewers: InterviewerPersona[];
  riskyClaims: RiskyClaim[];
  queue: PlannedTurn[];
  currentTurn: QuestionTurn;
  currentDimension: Dimension;
  followUpDepth: number;
  turns: QuestionTurn[];
  scoreHistory: DimensionScores[];
  nextTurnNumber: number;
  ended: boolean;
  report?: ReportData;
}

function toPublicTurn(question: PlannedTurn): QuestionTurn {
  return {
    id: question.id,
    interviewerId: question.interviewerId,
    question: question.question,
    ...(question.jdRef ? { jdRef: question.jdRef } : {}),
    ...(question.resumeRef ? { resumeRef: question.resumeRef } : {}),
  };
}

function nextTurnId(session: LiveSession): string {
  const id = `t-${String(session.nextTurnNumber).padStart(2, "0")}`;
  session.nextTurnNumber += 1;
  return id;
}

export class LiveInterviewService {
  private readonly sessions = new SessionStore<LiveSession>();
  private readonly client: JsonLlmClient;

  constructor(client: JsonLlmClient) {
    this.client = client;
  }

  async startInterview(input: StartInterviewInput): Promise<StartInterviewOutput> {
    if (!input.types.length) {
      throw new EngineError(
        "E_SESSION_NOT_READY",
        "请至少选择一种面试类型",
        false,
      );
    }

    const validatedSchema = startInterviewResultSchema.superRefine((result, context) => {
      const interviewerIds = new Set<string>();
      for (const interviewer of result.interviewers) {
        if (interviewerIds.has(interviewer.id)) {
          context.addIssue({ code: "custom", message: "面试官 id 重复" });
        }
        interviewerIds.add(interviewer.id);
      }
      for (const type of new Set(input.types)) {
        if (!result.interviewers.some((item) => item.type === type)) {
          context.addIssue({ code: "custom", message: `缺少面试官类型：${type}` });
        }
      }
      const dimensions = new Set(result.questions.map((item) => item.dimension));
      for (const dimension of DIMENSIONS) {
        if (!dimensions.has(dimension)) {
          context.addIssue({ code: "custom", message: `题单未覆盖维度：${dimension}` });
        }
      }
      const jdIds = new Set(input.jdMatches.map((item) => item.id));
      for (const question of result.questions) {
        if (!interviewerIds.has(question.interviewerId)) {
          context.addIssue({ code: "custom", message: "题目引用了未知面试官" });
        }
        if (question.jdRef && !jdIds.has(question.jdRef)) {
          context.addIssue({ code: "custom", message: `题目引用了未知 JD：${question.jdRef}` });
        }
      }
    });

    const result = await this.client.completeJson({
      operation: "startInterview",
      apiKey: input.apiKey,
      messages: startInterviewPrompt(input),
      temperature: 0.7,
      schema: validatedSchema,
    });
    const planned = result.questions.map((question, index) => ({
      ...question,
      id: `t-${String(index + 1).padStart(2, "0")}`,
    }));
    const first = planned[0]!;
    const firstTurn = toPublicTurn(first);
    const session: LiveSession = {
      id: globalThis.crypto.randomUUID(),
      profile: clone(input.profile),
      jdMatches: clone(input.jdMatches),
      pressure: input.pressure,
      interviewers: result.interviewers.map((item) => ({
        ...item,
        patience: clamp(Math.round(item.patience / PACE[input.pressure]), 0, 100),
      })),
      riskyClaims: clone(input.profile.riskyClaims),
      queue: planned.slice(1),
      currentTurn: firstTurn,
      currentDimension: first.dimension,
      followUpDepth: 0,
      turns: [firstTurn],
      scoreHistory: [],
      nextTurnNumber: planned.length + 1,
      ended: false,
    };
    this.sessions.add(session);
    return {
      sessionId: session.id,
      interviewers: clone(session.interviewers),
      firstTurn: clone(firstTurn),
    };
  }

  async submitAnswer(input: SubmitAnswerInput): Promise<SubmitAnswerOutput> {
    const session = this.sessions.get(input.sessionId);
    if (session.report || session.ended || session.currentTurn.id !== input.turnId) {
      throw new EngineError(
        "E_SESSION_EXPIRED",
        "当前题目已变化或面试已结束，请按最新状态继续",
        false,
      );
    }
    if (!input.answerText.trim()) {
      throw new EngineError(
        "E_SESSION_NOT_READY",
        "回答内容为空，请说话或输入文字后再提交",
        false,
      );
    }

    const interviewer = session.interviewers.find(
      (item) => item.id === session.currentTurn.interviewerId,
    )!;
    session.currentTurn.answer = input.answerText.trim();

    const validatedSchema = submitAnswerResultSchema.superRefine((result, context) => {
      if (result.evaluation.dimension !== session.currentDimension) {
        context.addIssue({ code: "custom", message: "主评估维度与当前题目不一致" });
      }
      if (!session.interviewers.some((item) => item.id === result.nextQuestion.interviewerId)) {
        context.addIssue({ code: "custom", message: "下一题引用了未知面试官" });
      }
      if (
        result.nextQuestion.jdRef &&
        !session.jdMatches.some((item) => item.id === result.nextQuestion.jdRef)
      ) {
        context.addIssue({ code: "custom", message: "下一题引用了未知 JD" });
      }
      if (result.evaluation.shouldFollowUp) {
        if (
          !result.evaluation.followUpQuestion ||
          result.evaluation.followUpQuestion !== result.nextQuestion.question
        ) {
          context.addIssue({ code: "custom", message: "追问字段与下一题不一致" });
        }
      }
      for (const update of result.riskyClaimUpdates) {
        if (!session.riskyClaims.some((item) => item.sourceRef === update.sourceRef)) {
          context.addIssue({ code: "custom", message: `未知风险表述：${update.sourceRef}` });
        }
      }
    });

    const result = await this.client.completeJson({
      operation: "submitAnswer",
      apiKey: input.apiKey,
      messages: submitAnswerPrompt({
        profile: session.profile,
        jdMatches: session.jdMatches,
        interviewer: clone(interviewer),
        currentTurn: clone(session.currentTurn),
        recentTurns: session.turns.slice(-4).map(clone),
        currentDimension: session.currentDimension,
        pressure: session.pressure,
        followUpDepth: session.followUpDepth,
      }),
      temperature: 0.2,
      schema: validatedSchema,
    });

    const evaluation = clone(result.evaluation);
    evaluation.patienceDelta = Math.round(
      evaluation.patienceDelta * PACE[session.pressure],
    );
    if (session.followUpDepth >= 3) {
      evaluation.shouldFollowUp = false;
      delete evaluation.followUpQuestion;
    }
    session.currentTurn.evaluation = evaluation;
    session.scoreHistory.push(result.dimensionScores);
    interviewer.patience = clamp(
      interviewer.patience + evaluation.patienceDelta,
      0,
      100,
    );
    for (const update of result.riskyClaimUpdates) {
      const claim = session.riskyClaims.find(
        (item) => item.sourceRef === update.sourceRef,
      )!;
      claim.status = update.status;
    }

    if (session.interviewers.every((item) => item.patience <= 0)) {
      session.ended = true;
      return {
        evaluation: clone(evaluation),
        interviewers: clone(session.interviewers),
      };
    }

    let nextQuestion: PlannedTurn;
    let nextDimension: Dimension;
    if (evaluation.shouldFollowUp) {
      nextQuestion = {
        ...result.nextQuestion,
        id: nextTurnId(session),
      };
      nextDimension = session.currentDimension;
      session.followUpDepth += 1;
      evaluation.followUpQuestion = nextQuestion.question;
    } else {
      delete evaluation.followUpQuestion;
      const planned = session.queue.shift();
      if (!planned) {
        session.ended = true;
        return {
          evaluation: clone(evaluation),
          interviewers: clone(session.interviewers),
        };
      }
      nextQuestion = planned;
      nextDimension = nextQuestion.dimension;
      session.followUpDepth = 0;
    }

    const nextTurn = toPublicTurn(nextQuestion);
    session.currentTurn = nextTurn;
    session.currentDimension = nextDimension;
    session.turns.push(nextTurn);

    return {
      evaluation: clone(evaluation),
      nextTurn: clone(nextTurn),
      interviewers: clone(session.interviewers),
    };
  }

  async finishSession(input: FinishSessionInput): Promise<ReportData> {
    const session = this.sessions.get(input.sessionId);
    if (session.report) return clone(session.report);

    const turns = session.turns.filter((turn) => turn.evaluation);
    if (!turns.length) {
      session.report = {
        offerIndex: 0,
        radar: {
          professional: 0,
          logic: 0,
          pressure: 0,
          honesty: 0,
          communication: 0,
        },
        turns: [],
        riskyClaims: clone(session.riskyClaims),
        jdMatches: clone(session.jdMatches),
        checklist: ["本场尚未完成任何问答，请先完成至少一轮面试再复盘。"],
        verdict: "还没有足够的回答用于评估。",
        handbookItems: [],
      };
      return clone(session.report);
    }
    const radar = calculateRadar(session.scoreHistory);
    const offerIndex = calculateOfferIndex(radar);
    const handbookTurnIds = findHandbookTurnIds(turns);
    const validatedSchema = reportNarrativeSchema.superRefine((result, context) => {
      const actual = result.handbookItems.map((item) => item.turnId).sort();
      const expected = [...handbookTurnIds].sort();
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        context.addIssue({ code: "custom", message: "备战手册题目覆盖不完整或包含未知题目" });
      }
    });
    const narrative = await this.client.completeJson({
      operation: "finishSession",
      apiKey: input.apiKey,
      messages: finishReportPrompt({
        radar,
        offerIndex,
        turns: clone(turns),
        riskyClaims: clone(session.riskyClaims),
        jdMatches: clone(session.jdMatches),
        handbookTurnIds,
      }),
      temperature: 0.2,
      schema: validatedSchema,
    });

    session.report = {
      offerIndex,
      radar,
      turns: clone(turns),
      riskyClaims: clone(session.riskyClaims),
      jdMatches: clone(session.jdMatches),
      checklist: narrative.checklist,
      verdict: narrative.verdict,
      handbookItems: narrative.handbookItems,
    };
    return clone(session.report);
  }

  reset(): void {
    this.sessions.clear();
  }
}
