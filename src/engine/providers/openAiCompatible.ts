import { z, type ZodType } from "zod";
import { EngineError, requireApiKey } from "../errors";

export type LlmOperation =
  | "extractProfile"
  | "splitJD"
  | "matchJD"
  | "startInterview"
  | "submitAnswer"
  | "finishSession";

export interface ChatMessage {
  role: "system" | "user";
  content: string;
}

export interface JsonLlmRequest<T> {
  operation: LlmOperation;
  apiKey: string;
  messages: ChatMessage[];
  temperature: number;
  schema: ZodType<T>;
}

export interface JsonLlmClient {
  completeJson<T>(request: JsonLlmRequest<T>): Promise<T>;
}

export interface OpenAiCompatibleClientOptions {
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const responseSchema = z.object({
  choices: z.array(
    z.object({
      message: z.object({ content: z.string() }),
    }),
  ).min(1),
});

function badJson(cause?: unknown): EngineError {
  return new EngineError(
    "E_LLM_BAD_JSON",
    "大模型未返回符合接口约定的结构化数据",
    true,
    cause ? { cause } : undefined,
  );
}

function parseContent(content: string): unknown {
  const trimmed = content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  return JSON.parse(trimmed) as unknown;
}

export class OpenAiCompatibleClient implements JsonLlmClient {
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: OpenAiCompatibleClientOptions = {}) {
    this.baseUrl = (
      options.baseUrl ?? "https://dashscope.aliyuncs.com/compatible-mode/v1"
    ).replace(/\/$/, "");
    this.model = options.model ?? "qwen-plus";
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  async completeJson<T>(request: JsonLlmRequest<T>): Promise<T> {
    requireApiKey(request.apiKey);
    let lastError: EngineError | undefined;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await this.requestOnce(request);
      } catch (error) {
        if (!(error instanceof EngineError) || error.code !== "E_LLM_BAD_JSON") {
          throw error;
        }
        lastError = error;
      }
    }
    throw lastError;
  }

  private async requestOnce<T>(request: JsonLlmRequest<T>): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${request.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: this.model,
          messages: request.messages,
          temperature: request.temperature,
          response_format: { type: "json_object" },
          stream: false,
        }),
        signal: controller.signal,
      });
    } catch (error) {
      if (controller.signal.aborted) {
        throw new EngineError(
          "E_LLM_TIMEOUT",
          "大模型请求超时，请稍后重试",
          true,
          { cause: error },
        );
      }
      throw new EngineError(
        "E_LLM_REQUEST_FAILED",
        "大模型服务连接失败，请检查网络或跨域配置",
        true,
        { cause: error },
      );
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      if (response.status === 401) {
        throw new EngineError(
          "E_API_KEY_MISSING",
          "大模型 API Key 无效或已过期",
          false,
        );
      }
      if (response.status === 429) {
        throw new EngineError(
          "E_RATE_LIMIT",
          "大模型接口当前限流，请稍后再试",
          true,
        );
      }
      throw new EngineError(
        "E_LLM_REQUEST_FAILED",
        `大模型服务请求失败（HTTP ${response.status}）`,
        response.status >= 500,
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch (error) {
      throw badJson(error);
    }
    const envelope = responseSchema.safeParse(payload);
    if (!envelope.success) {
      throw badJson(envelope.error);
    }

    try {
      const content = parseContent(envelope.data.choices[0]!.message.content);
      return request.schema.parse(content);
    } catch (error) {
      throw badJson(error);
    }
  }
}
