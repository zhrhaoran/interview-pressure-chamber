import { z } from "zod";

export const DIMENSIONS = [
  "professional",
  "logic",
  "pressure",
  "honesty",
  "communication",
] as const;

export const dimensionSchema = z.enum(DIMENSIONS);
export const interviewTypeSchema = z.enum(["tech", "hr", "director"]);
export const pressureLevelSchema = z.enum(["intern", "standard", "hell"]);
export const scoreSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
]);

const optionalText = z.string().min(1).optional();
const radarNumberSchema = z.number().min(0).max(5);

export const projectItemSchema = z.object({
  title: z.string().min(1),
  period: optionalText,
  description: z.string().min(1),
  metrics: z.array(z.string().min(1)).optional(),
});

export const riskyClaimSchema = z.object({
  text: z.string().min(1),
  sourceRef: z.string().min(1),
  status: z.enum(["untested", "verified", "exposed"]),
});

export const resumeProfileSchema = z.object({
  basics: z.object({
    name: optionalText,
    degree: optionalText,
    major: optionalText,
    targetRole: optionalText,
  }),
  projects: z.array(projectItemSchema),
  skills: z.array(z.string().min(1)),
  riskyClaims: z.array(riskyClaimSchema),
});

export const jdRequirementSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  match: z.enum(["full", "weak", "missing"]),
  evidence: optionalText,
});

export const interviewerPersonaSchema = z.object({
  id: z.string().min(1),
  type: interviewTypeSchema,
  name: z.string().min(1),
  focus: z.string().min(1),
  patience: z.number().min(0).max(100),
});

export const answerEvaluationSchema = z.object({
  dimension: dimensionSchema,
  score: scoreSchema,
  tags: z.array(z.string().min(1)),
  shouldFollowUp: z.boolean(),
  followUpQuestion: optionalText,
  patienceDelta: z.number().min(-100).max(100),
});

export const questionTurnSchema = z.object({
  id: z.string().min(1),
  interviewerId: z.string().min(1),
  question: z.string().min(1),
  jdRef: optionalText,
  resumeRef: optionalText,
  answer: z.string().optional(),
  evaluation: answerEvaluationSchema.optional(),
});

export const radarSchema = z.object({
  professional: radarNumberSchema,
  logic: radarNumberSchema,
  pressure: radarNumberSchema,
  honesty: radarNumberSchema,
  communication: radarNumberSchema,
});

export const handbookItemSchema = z.object({
  turnId: z.string().min(1),
  idealAnswerOutline: z.string().min(1),
  repairAdvice: optionalText,
});

export const reportDataSchema = z.object({
  offerIndex: z.number().int().min(0).max(100),
  radar: radarSchema,
  turns: z.array(questionTurnSchema),
  riskyClaims: z.array(riskyClaimSchema),
  jdMatches: z.array(jdRequirementSchema),
  checklist: z.array(z.string().min(1)),
  verdict: z.string().min(1),
  handbookItems: z.array(handbookItemSchema).optional(),
});

export const shareCardDataSchema = z.object({
  offerIndex: z.number().int().min(0).max(100),
  radar: radarSchema,
  verdict: z.string().min(1),
  pressureLevel: pressureLevelSchema,
  dateISO: z.string().min(1),
});

export const errorCodeSchema = z.enum([
  "E_API_KEY_MISSING",
  "E_LLM_TIMEOUT",
  "E_LLM_BAD_JSON",
  "E_LLM_REQUEST_FAILED",
  "E_RATE_LIMIT",
  "E_ASR_FAIL",
  "E_MIC_DENIED",
  "E_PARSE_FAIL",
  "E_RENDER_FAIL",
  "E_SESSION_EXPIRED",
  "E_SESSION_NOT_READY",
]);

export type Dimension = z.infer<typeof dimensionSchema>;
export type InterviewType = z.infer<typeof interviewTypeSchema>;
export type PressureLevel = z.infer<typeof pressureLevelSchema>;
export type Score = z.infer<typeof scoreSchema>;
export type ProjectItem = z.infer<typeof projectItemSchema>;
export type RiskyClaim = z.infer<typeof riskyClaimSchema>;
export type ResumeProfile = z.infer<typeof resumeProfileSchema>;
export type JDRequirement = z.infer<typeof jdRequirementSchema>;
export type InterviewerPersona = z.infer<typeof interviewerPersonaSchema>;
export type AnswerEvaluation = z.infer<typeof answerEvaluationSchema>;
export type QuestionTurn = z.infer<typeof questionTurnSchema>;
export type Radar = z.infer<typeof radarSchema>;
export type HandbookItem = z.infer<typeof handbookItemSchema>;
export type ReportData = z.infer<typeof reportDataSchema>;
export type ShareCardData = z.infer<typeof shareCardDataSchema>;
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export interface ApiError {
  code: ErrorCode;
  message: string;
  retryable: boolean;
}

export interface ExtractProfileInput {
  resumeText: string;
  apiKey: string;
}

export interface MatchJDInput {
  profile: ResumeProfile;
  jdText: string;
  apiKey: string;
}

export interface MatchJDOutput {
  requirements: JDRequirement[];
}

export interface StartInterviewInput {
  profile: ResumeProfile;
  jdMatches: JDRequirement[];
  types: InterviewType[];
  pressure: PressureLevel;
  apiKey: string;
}

export interface StartInterviewOutput {
  sessionId: string;
  interviewers: InterviewerPersona[];
  firstTurn: QuestionTurn;
}

export interface SubmitAnswerInput {
  sessionId: string;
  turnId: string;
  answerText: string;
  apiKey: string;
}

export interface SubmitAnswerOutput {
  evaluation: AnswerEvaluation;
  nextTurn?: QuestionTurn;
  interviewers: InterviewerPersona[];
}

export interface FinishSessionInput {
  sessionId: string;
  apiKey: string;
}

export interface TranscriptionResult {
  text: string;
}

export type EngineMode = "demo" | "live";
