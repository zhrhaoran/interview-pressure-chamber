import type { ApiError, ErrorCode } from "../contracts/interview";

export class EngineError extends Error implements ApiError {
  override readonly name = "EngineError";
  readonly code: ErrorCode;
  readonly retryable: boolean;

  constructor(
    code: ErrorCode,
    message: string,
    retryable: boolean,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.code = code;
    this.retryable = retryable;
  }
}

export function requireApiKey(apiKey: string): void {
  if (!apiKey.trim()) {
    throw new EngineError(
      "E_API_KEY_MISSING",
      "请先配置大模型 API Key",
      false,
    );
  }
}

export function asEngineError(
  error: unknown,
  code: ErrorCode,
  message: string,
  retryable: boolean,
): EngineError {
  if (error instanceof EngineError) {
    return error;
  }
  return new EngineError(code, message, retryable, { cause: error });
}
