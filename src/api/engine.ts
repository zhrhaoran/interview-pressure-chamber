/**
 * UI 侧的引擎适配层。
 * 演示模式走 src/engine 的剧本门面（引擎模块的实现，UI 不重做一遍）；
 * 实战模式按 feature/voice-asr 的接法打到服务器上的多 Agent 后端。
 * 两边都不在浏览器里持有或传递模型密钥：密钥与提示词都在服务器。
 * 这一层只做三件事：按模式选实现、把引擎/后端错误翻成界面上的 ChamberError、维护当前模式。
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
import { toChamberError } from "./errors";
import { BackendInterviewProvider } from "./interviewBackend";
import {
  configureEngine,
  extractProfile as engineExtractProfile,
  finishSession as engineFinishSession,
  matchJD as engineMatchJD,
  resetEngine,
  startInterview as engineStartInterview,
  submitAnswer as engineSubmitAnswer,
} from "../engine/index";
import { engineSpeaker, setBackendTtsPreferred } from "./voice";

export type Mode = "demo" | "live";

/** 接口文档第 3 节的 M2 / M3 / M4 / M5 / M7，逐条对应；V0.3 起入参不含 apiKey。 */
export interface Engine {
  extractProfile(input: { resumeText: string }): Promise<ResumeProfile>;
  matchJD(input: {
    profile: ResumeProfile;
    jdText: string;
  }): Promise<{ requirements: JDRequirement[] }>;
  startInterview(input: {
    profile: ResumeProfile;
    jdMatches: JDRequirement[];
    types: InterviewType[];
    pressure: PressureLevel;
  }): Promise<{
    sessionId: string;
    interviewers: InterviewerPersona[];
    firstTurn: QuestionTurn;
  }>;
  submitAnswer(input: {
    sessionId: string;
    turnId: string;
    answerText: string;
  }): Promise<{
    evaluation: AnswerEvaluation;
    /** 题单问完或全体耐心归零时为 undefined，UI 据此收舱。 */
    nextTurn?: QuestionTurn;
    interviewers: InterviewerPersona[];
  }>;
  finishSession(input: { sessionId: string }): Promise<ReportData>;
}

const backend = new BackendInterviewProvider();

let mode: Mode = "demo";

/**
 * 念题实现走引擎门面的注入点（EngineOptions.speaker），实现体在 src/api/voice.ts。
 * 这里只注册一次，并在切模式时告知后端 Kokoro 是否可用；演示模式永远不走后端。
 */
configureEngine({ speaker: engineSpeaker });

export function currentMode(): Mode {
  return mode;
}

/**
 * 接口文档 V0.2 的入口是 getEngine(mode)，feature/voice-asr 也是这个形状，照它来。
 * 引擎门面里还有一个自己的模式（决定录音走剧本还是走服务器），两处必须一起切；
 * 这里做成幂等的，同一模式重复取不再重注，免得把语音健康度计数抹平。
 */
export function getEngine(next: Mode): Engine {
  if (next !== mode) {
    mode = next;
    setBackendTtsPreferred(next === "live");
    configureEngine({ mode: next });
  }
  return next === "demo" ? demoEngine : liveEngine;
}

/** 重开一场：清掉引擎里的会话、语音健康度计数与正在播报的语音。 */
export function resetChamber(): void {
  resetEngine();
}

async function attempt<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    throw toChamberError(error);
  }
}

/**
 * 演示模式仍要过引擎门面，而 src/engine 的入参类型里 apiKey 还没删；
 * 按 V0.3「密钥不进前端」传空串，等引擎侧一起清掉这个字段。
 */
const demoEngine: Engine = {
  extractProfile(input) {
    return attempt(() => engineExtractProfile({ ...input, apiKey: "" }));
  },
  matchJD(input) {
    return attempt(() => engineMatchJD({ ...input, apiKey: "" }));
  },
  startInterview(input) {
    return attempt(() => engineStartInterview({ ...input, apiKey: "" }));
  },
  submitAnswer(input) {
    return attempt(() => engineSubmitAnswer({ ...input, apiKey: "" }));
  },
  finishSession(input) {
    return attempt(() => engineFinishSession({ ...input, apiKey: "" }));
  },
};

/** 实战模式打到服务器上的多 Agent 后端，浏览器不发任何密钥。 */
const liveEngine: Engine = {
  extractProfile(input) {
    return attempt(() => backend.extractProfile(input.resumeText));
  },
  matchJD(input) {
    return attempt(() => backend.matchJD(input.profile, input.jdText));
  },
  startInterview(input) {
    return attempt(() => backend.startInterview(input));
  },
  submitAnswer(input) {
    return attempt(() => backend.submitAnswer(input));
  },
  finishSession(input) {
    return attempt(() => backend.finishSession(input.sessionId));
  },
};
