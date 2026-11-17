/**
 * 跨模块数据结构契约，来源 docs/interface.md 第 2 节。
 * 改动字段请同步该文档并走 PR，不要只改代码。
 */

export type Dimension =
  | "professional"
  | "logic"
  | "pressure"
  | "honesty"
  | "communication";

export type InterviewType = "tech" | "hr" | "director";

export type PressureLevel = "intern" | "standard" | "hell";

export interface ResumeProfile {
  basics: {
    name?: string;
    degree?: string;
    major?: string;
    targetRole?: string;
  };
  projects: ProjectItem[];
  skills: string[];
  riskyClaims: RiskyClaim[];
}

export interface ProjectItem {
  title: string;
  period?: string;
  description: string;
  metrics?: string[];
}

export interface RiskyClaim {
  text: string;
  sourceRef: string;
  status: "untested" | "verified" | "exposed";
}

export interface JDRequirement {
  id: string;
  text: string;
  match: "full" | "weak" | "missing";
  evidence?: string;
}

export interface InterviewerPersona {
  id: string;
  type: InterviewType;
  name: string;
  focus: string;
  patience: number;
}

export interface QuestionTurn {
  id: string;
  interviewerId: string;
  question: string;
  jdRef?: string;
  resumeRef?: string;
  answer?: string;
  evaluation?: AnswerEvaluation;
}

export interface AnswerEvaluation {
  dimension: Dimension;
  score: 0 | 1 | 2 | 3 | 4 | 5;
  tags: string[];
  shouldFollowUp: boolean;
  followUpQuestion?: string;
  patienceDelta: number;
}

export interface HandbookItem {
  turnId: string;
  idealAnswerOutline: string;
  repairAdvice?: string;
}

export interface ReportData {
  offerIndex: number;
  radar: Record<Dimension, number>;
  turns: QuestionTurn[];
  riskyClaims: RiskyClaim[];
  jdMatches: JDRequirement[];
  checklist: string[];
  verdict: string;
  handbookItems?: HandbookItem[];
}

export interface ShareCardData {
  offerIndex: number;
  radar: Record<Dimension, number>;
  verdict: string;
  pressureLevel: PressureLevel;
  dateISO: string;
}

/** 维度与类型的中文标签，UI 侧展示用，不属于跨模块契约。 */
export const DIMENSION_LABEL: Record<Dimension, string> = {
  professional: "专业深度",
  logic: "逻辑链路",
  pressure: "抗压表现",
  honesty: "表述可信度",
  communication: "沟通表达",
};

export const DIMENSIONS: Dimension[] = [
  "professional",
  "logic",
  "pressure",
  "honesty",
  "communication",
];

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
