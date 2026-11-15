import type {
  AnswerEvaluation,
  InterviewType,
  JDRequirement,
  PressureLevel,
  QuestionTurn,
  ReportData,
  ResumeProfile,
  InterviewerPersona,
} from "../types";
import { ChamberError, toChamberError } from "./errors";
import { DEMO_SESSION, createRunState, type DemoRunState } from "./demoSession";
import { LiveEngineProvider } from "../engine/liveProvider";
import { OpenAiCompatibleClient } from "../engine/providers/openAiCompatible";

/** 接口文档第 3 节的 M2 / M3 / M4 / M5 / M7，逐条对应。
 *  约定：凡是会打到 LLM 的接口，apiKey 都由调用方显式传进来，引擎自己不读 localStorage。 */
export interface Engine {
  extractProfile(input: {
    resumeText: string;
    apiKey: string;
  }): Promise<ResumeProfile>;
  matchJD(input: {
    profile: ResumeProfile;
    jdText: string;
    apiKey: string;
  }): Promise<{ requirements: JDRequirement[] }>;
  startInterview(input: {
    profile: ResumeProfile;
    jdMatches: JDRequirement[];
    types: InterviewType[];
    pressure: PressureLevel;
    apiKey: string;
  }): Promise<{
    sessionId: string;
    interviewers: InterviewerPersona[];
    firstTurn: QuestionTurn;
  }>;
  submitAnswer(input: {
    sessionId: string;
    turnId: string;
    answerText: string;
    apiKey: string;
  }): Promise<{
    evaluation: AnswerEvaluation;
    /** 题单问完或全体耐心归零时为 undefined，UI 据此收舱。 */
    nextTurn?: QuestionTurn;
    interviewers: InterviewerPersona[];
  }>;
  finishSession(input: { sessionId: string; apiKey: string }): Promise<ReportData>;
}

/** 压力等级的作用域：起始耐心 = 画像值 / PACE，每轮扣血 = 剧本值 × PACE。夹在 0-100。 */
const PACE: Record<PressureLevel, number> = {
  intern: 0.4,
  standard: 1,
  hell: 1.35,
};

const latency = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const sessions = new Map<string, DemoRunState>();

function requireRun(sessionId: string): DemoRunState {
  const run = sessions.get(sessionId);
  if (!run) throw new ChamberError("E_SESSION_EXPIRED", "演示会话已重置", false);
  return run;
}

function drainPatience(run: DemoRunState, interviewerId: string, delta: number) {
  const target = run.interviewers.find((p) => p.id === interviewerId);
  if (target) target.patience = Math.max(0, Math.min(100, target.patience + delta));
}

/** 演示模式：剧本是预置的，但选中的面试官与压力等级仍然生效。 */
export const demoEngine: Engine = {
  async extractProfile() {
    await latency(420);
    return structuredClone(DEMO_SESSION.profile);
  },

  async matchJD() {
    await latency(560);
    return { requirements: structuredClone(DEMO_SESSION.requirements) };
  },

  async startInterview({ types, pressure }) {
    await latency(700);
    const sessionId = `demo-${Date.now().toString(36)}`;
    const run = createRunState();
    run.sessionId = sessionId;
    run.pressure = pressure;
    run.interviewers = DEMO_SESSION.interviewers
      .filter((p) => types.includes(p.type))
      .map((p) => ({
        ...p,
        // 压力等级越高，起始耐心越薄；夹在 0-100 内，否则仪表和 aria 上限都会失真
        patience: Math.max(0, Math.min(100, Math.round(p.patience / PACE[pressure]))),
      }));
    if (run.interviewers.length === 0) {
      run.interviewers = DEMO_SESSION.interviewers.map((p) => ({ ...p }));
    }
    const ids = new Set(run.interviewers.map((p) => p.id));
    run.script = DEMO_SESSION.script.filter((e) => ids.has(e.interviewerId));
    sessions.set(sessionId, run);

    return {
      sessionId,
      interviewers: run.interviewers.map((p) => ({ ...p })),
      firstTurn: entryToTurn(run.script[0]),
    };
  },

  async submitAnswer({ sessionId, turnId, answerText }) {
    await latency(650);
    const run = requireRun(sessionId);
    const entry = run.script[run.cursor];
    if (!entry || entry.turnId !== turnId) {
      throw new ChamberError("E_SESSION_EXPIRED", "这一轮已经答过了", false);
    }

    const scale = PACE[run.pressure];
    const patienceDelta = Math.round(entry.evaluation.patienceDelta * scale);
    const evaluation: AnswerEvaluation = { ...entry.evaluation, patienceDelta };

    run.turns.push({ ...entryToTurn(entry), answer: answerText, evaluation });
    drainPatience(run, entry.interviewerId, patienceDelta);
    run.cursor += 1;

    const next = run.script[run.cursor];
    if (!next) run.finished = true;
    if (run.finished || run.interviewers.every((p) => p.patience <= 0)) {
      return { evaluation, interviewers: run.interviewers.map((p) => ({ ...p })) };
    }
    return {
      evaluation,
      nextTurn: entryToTurn(next),
      interviewers: run.interviewers.map((p) => ({ ...p })),
    };
  },

  async finishSession({ sessionId }) {
    await latency(900);
    const run = requireRun(sessionId);
    const report = structuredClone(DEMO_SESSION.report);
    report.turns = run.turns;
    report.radar = averageRadar(run.turns, report.radar);
    report.offerIndex = offerIndex(report.radar, run.turns);
    run.finished = true;
    return report;
  },
};

function entryToTurn(
  entry: (typeof DEMO_SESSION.script)[number],
): QuestionTurn {
  return {
    id: entry.turnId,
    interviewerId: entry.interviewerId,
    question: entry.question,
    jdRef: entry.jdRef,
    resumeRef: entry.resumeRef,
  };
}

function averageRadar(
  turns: QuestionTurn[],
  fallback: ReportData["radar"],
): ReportData["radar"] {
  if (turns.length === 0) return fallback;
  const sum = { ...fallback };
  for (const key of Object.keys(sum) as Array<keyof ReportData["radar"]>) {
    const hits = turns.filter((t) => t.evaluation?.dimension === key);
    if (hits.length > 0) {
      sum[key] =
        Math.round((hits.reduce((a, t) => a + (t.evaluation?.score ?? 0), 0) / hits.length) * 10) / 10;
    }
  }
  return sum;
}

function offerIndex(radar: ReportData["radar"], turns: QuestionTurn[]): number {
  const mean =
    Object.values(radar).reduce((a, b) => a + b, 0) / Object.keys(radar).length;
  const exposed = turns.filter((t) => t.evaluation?.tags.includes("被问穿")).length;
  return Math.max(0, Math.min(100, Math.round(mean * 20 - exposed * 4)));
}

const liveProvider = new LiveEngineProvider(new OpenAiCompatibleClient());

async function callLive<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    throw toChamberError(error);
  }
}

export const liveEngine: Engine = {
  extractProfile(input) {
    assertKey(input.apiKey);
    return callLive(() => liveProvider.extractProfile(input));
  },
  matchJD(input) {
    assertKey(input.apiKey);
    return callLive(() => liveProvider.matchJD(input));
  },
  startInterview(input) {
    assertKey(input.apiKey);
    return callLive(() => liveProvider.startInterview(input));
  },
  submitAnswer(input) {
    assertKey(input.apiKey);
    return callLive(() => liveProvider.submitAnswer(input));
  },
  finishSession(input) {
    assertKey(input.apiKey);
    return callLive(() => liveProvider.finishSession(input));
  },
};

function assertKey(apiKey: string) {
  if (!apiKey.trim()) {
    throw new ChamberError("E_API_KEY_MISSING", "实战模式需要先填入模型密钥", false);
  }
}

export type Mode = "demo" | "live";

export function getEngine(mode: Mode): Engine {
  return mode === "demo" ? demoEngine : liveEngine;
}
