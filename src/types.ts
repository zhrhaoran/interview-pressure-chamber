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

/** 口径见接口文档 M4：压力等级只改耐心预算，不改题目内容与追问层数。 */
export const PRESSURE_HINT: Record<PressureLevel, string> = {
  intern: "同样的题单，起始耐心更厚、每轮掉得更慢",
  standard: "校招真实节奏，耐心按原值扣",
  hell: "起始更薄、每轮掉得更快，更容易被提前收舱",
};

export const MATCH_LABEL: Record<JDRequirement["match"], string> = {
  full: "有证据链",
  weak: "擦边",
  missing: "简历里找不到",
};
