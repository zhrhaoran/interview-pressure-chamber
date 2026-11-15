/** 统一错误结构与错误码，来源 docs/interface.md 第 5 节。 */

export type ErrorCode =
  | "E_API_KEY_MISSING"
  | "E_LLM_TIMEOUT"
  | "E_LLM_BAD_JSON"
  | "E_RATE_LIMIT"
  | "E_ASR_FAIL"
  | "E_MIC_DENIED"
  | "E_PARSE_FAIL"
  | "E_RENDER_FAIL"
  | "E_SESSION_EXPIRED";

export interface ApiError {
  code: ErrorCode;
  message: string;
  retryable: boolean;
}

export class ChamberError extends Error {
  readonly code: ErrorCode;
  readonly retryable: boolean;

  constructor(code: ErrorCode, message: string, retryable: boolean) {
    super(message);
    this.name = "ChamberError";
    this.code = code;
    this.retryable = retryable;
  }
}

export type ErrorAction =
  | "open-key-settings"
  | "retry"
  | "fallback-text"
  | "restart";

/**
 * 错误码到界面行为的映射。UI 只按这张表决定怎么表现，
 * 不去解析引擎返回的自由文本。
 */
export const ERROR_PRESENTATION: Record<
  ErrorCode,
  { headline: string; action: ErrorAction }
> = {
  E_API_KEY_MISSING: { headline: "还没有配置模型密钥", action: "open-key-settings" },
  E_LLM_TIMEOUT: { headline: "模型响应超时", action: "retry" },
  E_LLM_BAD_JSON: { headline: "模型没有按约定的格式返回", action: "retry" },
  E_RATE_LIMIT: { headline: "接口被限流，稍后再试", action: "retry" },
  E_ASR_FAIL: { headline: "刚才那段语音没识别出来", action: "fallback-text" },
  E_MIC_DENIED: { headline: "麦克风权限被拒绝", action: "fallback-text" },
  E_PARSE_FAIL: { headline: "这份文档没能解析出来", action: "fallback-text" },
  E_RENDER_FAIL: { headline: "分享卡没画出来", action: "retry" },
  E_SESSION_EXPIRED: { headline: "这场面试已经失效", action: "restart" },
};

export function isChamberError(err: unknown): err is ChamberError {
  return err instanceof ChamberError;
}
