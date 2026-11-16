/**
 * UI 侧的引擎适配层。
 * 打分、剧本、语音降级这些是引擎（M1–M7）的实现，全部走 src/engine 的公开门面，这里不重做一遍：
 * 只做三件事 —— 切模式、注入第 4.1 节的接入配置、把 EngineError 翻成界面上的 ChamberError。
 */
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
import { readSettings } from "../settings";
import { ChamberError, toChamberError } from "./errors";
import {
  OpenAiCompatibleClient,
  configureEngine,
  extractProfile as engineExtractProfile,
  finishSession as engineFinishSession,
  matchJD as engineMatchJD,
  resetEngine,
  startInterview as engineStartInterview,
  submitAnswer as engineSubmitAnswer,
} from "../engine/index";

export type Mode = "demo" | "live";

/** 接口文档第 3 节的 M2 / M3 / M4 / M5 / M7，逐条对应。
 *  约定：凡是会打到云服务的接口，apiKey 都由调用方显式传进来，引擎自己不读 localStorage。 */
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

let mode: Mode = "demo";

export function currentMode(): Mode {
  return mode;
}

/** 第 4.1 节的 baseURL / 模型是构造期配置，改过一次就要重建客户端；设置面板保存时调一次。 */
export function configureLlmFromSettings(): void {
  const { baseURL, model: modelName } = readSettings();
  configureEngine({
    llmClient: new OpenAiCompatibleClient({
      baseUrl: baseURL.trim() || undefined,
      model: modelName.trim() || undefined,
    }),
  });
}

configureLlmFromSettings();

async function attempt<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    throw toChamberError(error);
  }
}

/** V0.2 约定：演示模式的 apiKey 恒为空串，只有实战模式要求填。 */
function requireKey(apiKey: string): void {
  if (mode === "live" && !apiKey.trim()) {
    throw new ChamberError("E_API_KEY_MISSING", "实战模式需要先填入模型密钥", false);
  }
}

export const engine: Engine = {
  extractProfile(input) {
    requireKey(input.apiKey);
    return attempt(() => engineExtractProfile(input));
  },
  matchJD(input) {
    requireKey(input.apiKey);
    return attempt(() => engineMatchJD(input));
  },
  startInterview(input) {
    requireKey(input.apiKey);
    return attempt(() => engineStartInterview(input));
  },
  submitAnswer(input) {
    requireKey(input.apiKey);
    return attempt(() => engineSubmitAnswer(input));
  },
  finishSession(input) {
    requireKey(input.apiKey);
    return attempt(() => engineFinishSession(input));
  },
};

/**
 * 接口文档 V0.2 写的入口是 getEngine(mode)，这里拆成 setEngineMode + 恒定的 engine 对象：
 * 模式已经由引擎内部路由，返回值再跟着变会让 UI 每切一次模式换一批函数引用。
 */
export function setEngineMode(next: Mode): void {
  mode = next;
  configureEngine({ mode: next });
}

/** 重开一场：清掉引擎里的会话、语音健康度计数与正在播报的语音。 */
export function resetChamber(): void {
  resetEngine();
}
