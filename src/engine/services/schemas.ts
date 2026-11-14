import { z } from "zod";
import {
  answerEvaluationSchema,
  dimensionSchema,
  handbookItemSchema,
  interviewerPersonaSchema,
  scoreSchema,
} from "../../contracts/interview";

const optionalText = z.string().min(1).optional();

export const jdDraftSchema = z.object({
  requirements: z.array(z.object({
    id: z.string().min(1),
    text: z.string().min(1),
  })).min(1).max(30),
});

export const jdMatchResultSchema = z.object({
  requirements: z.array(z.object({
    id: z.string().min(1),
    match: z.enum(["full", "weak", "missing"]),
    evidence: optionalText,
  })).min(1),
});

export const plannedQuestionSchema = z.object({
  interviewerId: z.string().min(1),
  question: z.string().min(1),
  dimension: dimensionSchema,
  jdRef: optionalText,
  resumeRef: optionalText,
});

export const startInterviewResultSchema = z.object({
  interviewers: z.array(interviewerPersonaSchema).min(1).max(3),
  questions: z.array(plannedQuestionSchema).min(5).max(8),
});

export const dimensionScoresSchema = z.object({
  professional: scoreSchema,
  logic: scoreSchema,
  pressure: scoreSchema,
  honesty: scoreSchema,
  communication: scoreSchema,
});

export const submitAnswerResultSchema = z.object({
  evaluation: answerEvaluationSchema,
  dimensionScores: dimensionScoresSchema,
  nextQuestion: plannedQuestionSchema,
  riskyClaimUpdates: z.array(z.object({
    sourceRef: z.string().min(1),
    status: z.enum(["verified", "exposed"]),
  })),
});

export const reportNarrativeSchema = z.object({
  checklist: z.array(z.string().min(1)).min(1).max(6),
  verdict: z.string().min(1),
  handbookItems: z.array(handbookItemSchema),
});

export type PlannedQuestion = z.infer<typeof plannedQuestionSchema>;
export type DimensionScores = z.infer<typeof dimensionScoresSchema>;
