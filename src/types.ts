/**
 * 类型只有一份：接口文档第 2 节的契约在 src/contracts/interview.ts，引擎与 UI 同源。
 * 这里只保留 UI 侧的中文标签，不再重复声明字段。
 */
export type {
  AnswerEvaluation,
  ApiError,
  Dimension,
  EngineMode,
  ExtractProfileInput,
  FinishSessionInput,
  HandbookItem,
  InterviewType,
  InterviewerPersona,
  JDRequirement,
  MatchJDInput,
  MatchJDOutput,
  PressureLevel,
  ProjectItem,
  QuestionTurn,
  Radar,
  ReportData,
  ResumeProfile,
  RiskyClaim,
  Score,
  ShareCardData,
  StartInterviewInput,
  StartInterviewOutput,
  SubmitAnswerInput,
  SubmitAnswerOutput,
  TranscriptionResult,
} from "./contracts/interview";

export { DIMENSIONS } from "./contracts/interview";

import type {
  Dimension,
  InterviewType,
  JDRequirement,
  PressureLevel,
} from "./contracts/interview";

/** 维度与类型的中文标签，UI 侧展示用，不属于跨模块契约。 */
export const DIMENSION_LABEL: Record<Dimension, string> = {
  professional: "专业深度",
  logic: "逻辑链路",
  pressure: "抗压表现",
  honesty: "表述可信度",
  communication: "沟通表达",
};

export const INTERVIEW_TYPE_LABEL: Record<InterviewType, string> = {
  tech: "技术面",
  hr: "HR 面",
  director: "总监面",
};

export const PRESSURE_LABEL: Record<PressureLevel, string> = {
  intern: "实习友好",
  standard: "校招标准",
  hell: "地狱模式",
};

export const PRESSURE_HINT: Record<PressureLevel, string> = {
  intern: "不追问，答完就过",
  standard: "追问两层，会质疑数据",
  hell: "追到底层原理，直到你说不出东西",
};

export const MATCH_LABEL: Record<JDRequirement["match"], string> = {
  full: "有证据链",
  weak: "擦边",
  missing: "简历里找不到",
};
