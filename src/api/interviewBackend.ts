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

export class BackendInterviewProvider {
  async extractProfile(resumeText: string): Promise<ResumeProfile> {
    const profile = await post<ResumeProfile>("/api/interview/profile", { resumeText });
    if (!profile || !Array.isArray(profile.projects) || !Array.isArray(profile.skills)) {
      throw new ChamberError("E_LLM_BAD_JSON", "简历画像格式不完整", true);
    }
    return profile;
  }

  async matchJD(
    profile: ResumeProfile,
    jdText: string,
  ): Promise<{ requirements: JDRequirement[] }> {
    const data = await post<{ requirements: JDRequirement[] }>("/api/interview/jd", {
      profile,
      jdText,
    });
    if (!data || !Array.isArray(data.requirements)) {
      throw new ChamberError("E_LLM_BAD_JSON", "JD 匹配结果格式不完整", true);
    }
    return data;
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
    if (!data?.sessionId || !data.firstTurn || !Array.isArray(data.interviewers)) {
      throw new ChamberError("E_LLM_BAD_JSON", "面试会话创建结果不完整", true);
    }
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
    if (!data?.evaluation || !Array.isArray(data.interviewers)) {
      throw new ChamberError("E_LLM_BAD_JSON", "面试评估结果不完整", true);
    }
    return data;
  }

  finishSession(sessionId: string): Promise<ReportData> {
    return post<ReportData>("/api/interview/finish", { sessionId });
  }
}
