import { z, type ZodType } from "zod";
import {
  answerEvaluationSchema,
  interviewerPersonaSchema,
  jdRequirementSchema,
  questionTurnSchema,
  reportDataSchema,
  resumeProfileSchema,
} from "../contracts/interview";
import type {
  AnswerEvaluation,
  InterviewType,
  InterviewerPersona,
  JDRequirement,
  PressureLevel,
  QuestionTurn,
  ReportData,
  ResumeProfile,
} from "../types";
import { ChamberError, ERROR_PRESENTATION, type ErrorCode } from "./errors";

const API_BASE = (import.meta.env.VITE_VOICE_API_BASE as string | undefined)?.replace(
  /\/$/,
  "",
) ?? "";

async function request<T>(
  path: string,
  init?: RequestInit,
  timeoutMs = 180_000,
): Promise<T> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response: Response;
    try {
      response = await fetch(`${API_BASE}${path}`, {
        ...init,
        signal: controller.signal,
      });
    } catch {
      if (controller.signal.aborted) {
        throw new ChamberError("E_LLM_TIMEOUT", "面试后端响应超时，请重试", true);
      }
      throw new ChamberError(
        "E_LLM_REQUEST_FAILED",
        "无法连接面试后端，请确认服务器地址或本地 8000 端口服务已启动",
        true,
      );
    }

    if (!response.ok) {
      let body: { code?: string; message?: string; retryable?: boolean } = {};
      try {
        body = await response.json() as typeof body;
      } catch {
        // 非 JSON 错误响应按统一连接错误处理
      }
      const code = body.code && Object.hasOwn(ERROR_PRESENTATION, body.code)
        ? body.code as ErrorCode
        : "E_LLM_REQUEST_FAILED";
      throw new ChamberError(
        code,
        body.message ?? `面试后端请求失败（HTTP ${response.status}）`,
        body.retryable ?? response.status >= 500,
      );
    }

    try {
      return await response.json() as T;
    } catch {
      throw new ChamberError("E_LLM_BAD_JSON", "面试后端返回了无法解析的内容", true);
    }
  } finally {
    globalThis.clearTimeout(timer);
  }
}

function post<T>(path: string, body: unknown, timeoutMs?: number): Promise<T> {
  return request<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }, timeoutMs);
}

/**
 * 响应先过一遍第 2 节的契约再交给界面：越界的 offerIndex、缺字段的 turn
 * 直接落到雷达和耐心条上，只会画出一张看不出问题的错图。
 * 只判定不裁剪——校验通过后仍返回原始对象，后端将来新增字段不会被吞掉。
 */
function against<T>(schema: ZodType<T>, data: unknown, what: string): T {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .slice(0, 3)
      .map((issue) => `${issue.path.join(".") || what}：${issue.message}`)
      .join("；");
    throw new ChamberError(
      "E_LLM_BAD_JSON",
      `面试后端返回的数据不符合接口约定（${detail}）`,
      true,
    );
  }
  return data as T;
}

export class BackendInterviewProvider {
  async extractProfile(resumeText: string): Promise<ResumeProfile> {
    const profile = await post<unknown>("/api/interview/profile", { resumeText });
    return against(resumeProfileSchema, profile, "简历画像");
  }

  async matchJD(
    profile: ResumeProfile,
    jdText: string,
  ): Promise<{ requirements: JDRequirement[] }> {
    const data = await post<{ requirements: unknown }>("/api/interview/jd", {
      profile,
      jdText,
    });
    return {
      requirements: against(
        z.array(jdRequirementSchema),
        data?.requirements,
        "JD 匹配结果",
      ),
    };
  }

  async startInterview(input: {
    profile: ResumeProfile;
    jdMatches: JDRequirement[];
    types: InterviewType[];
    pressure: PressureLevel;
  }): Promise<{
    sessionId: string;
    interviewers: InterviewerPersona[];
    firstTurn: QuestionTurn;
  }> {
    const data = await post<{
      sessionId: string;
      interviewers: InterviewerPersona[];
      firstTurn: QuestionTurn;
    }>("/api/interview/start", input);
    against(
      z.object({
        sessionId: z.string().min(1),
        interviewers: z.array(interviewerPersonaSchema).min(1),
        firstTurn: questionTurnSchema,
      }),
      data,
      "面试会话",
    );
    return data;
  }

  async submitAnswer(input: {
    sessionId: string;
    turnId: string;
    answerText: string;
  }): Promise<{
    evaluation: AnswerEvaluation;
    nextTurn?: QuestionTurn;
    interviewers: InterviewerPersona[];
  }> {
    const data = await post<{
      evaluation: AnswerEvaluation;
      nextTurn?: QuestionTurn;
      interviewers: InterviewerPersona[];
    }>("/api/interview/answer", input);
    against(
      z.object({
        evaluation: answerEvaluationSchema,
        nextTurn: questionTurnSchema.optional(),
        interviewers: z.array(interviewerPersonaSchema).min(1),
      }),
      data,
      "回合评估",
    );
    return data;
  }

  async finishSession(sessionId: string): Promise<ReportData> {
    const data = await post<ReportData>("/api/interview/finish", { sessionId });
    return against(reportDataSchema, data, "复盘报告");
  }
}
