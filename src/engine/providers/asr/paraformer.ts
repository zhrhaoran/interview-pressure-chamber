import { z } from "zod";
import type { TranscriptionResult } from "../../../contracts/interview";
import { EngineError } from "../../errors";
import { delay } from "../../utils";
import type { AsrProvider } from "./types";

const uploadPolicySchema = z.object({
  data: z.object({
    policy: z.string().min(1),
    signature: z.string().min(1),
    upload_dir: z.string().min(1),
    upload_host: z.string().url(),
    oss_access_key_id: z.string().min(1),
    x_oss_object_acl: z.string().min(1),
    x_oss_forbid_overwrite: z.string().min(1),
  }),
});

const submitTaskSchema = z.object({
  output: z.object({ task_id: z.string().min(1) }),
});

const queryTaskSchema = z.object({
  output: z.object({
    task_status: z.string(),
    results: z.array(z.object({
      transcription_url: z.string().url().optional(),
      subtask_status: z.string().optional(),
      message: z.string().optional(),
    })).optional(),
  }),
});

const transcriptionSchema = z.object({
  transcripts: z.array(z.object({ text: z.string() })).min(1),
});

export interface ParaformerAsrOptions {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  requestTimeoutMs?: number;
  transcriptionTimeoutMs?: number;
  pollIntervalMs?: number;
}

function fileExtension(mimeType: string): string {
  if (mimeType.includes("mp4")) return "mp4";
  if (mimeType.includes("ogg")) return "ogg";
  if (mimeType.includes("wav")) return "wav";
  if (mimeType.includes("mpeg")) return "mp3";
  if (mimeType.includes("aac")) return "aac";
  return "webm";
}

export class ParaformerAsrProvider implements AsrProvider {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly fetchImpl: typeof fetch;
  private readonly requestTimeoutMs: number;
  private readonly transcriptionTimeoutMs: number;
  private readonly pollIntervalMs: number;

  constructor(options: ParaformerAsrOptions) {
    this.apiKey = options.apiKey;
    this.baseUrl = (options.baseUrl ?? "https://dashscope.aliyuncs.com/api/v1").replace(/\/$/, "");
    this.model = options.model ?? "paraformer-v2";
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.requestTimeoutMs = options.requestTimeoutMs ?? 30_000;
    this.transcriptionTimeoutMs = options.transcriptionTimeoutMs ?? 120_000;
    this.pollIntervalMs = options.pollIntervalMs ?? 1_000;
  }

  async transcribeAudio(blob: Blob): Promise<TranscriptionResult> {
    if (!this.apiKey.trim()) {
      throw new EngineError(
        "E_API_KEY_MISSING",
        "请先配置语音识别 API Key",
        false,
      );
    }
    if (!blob.size) {
      throw new EngineError("E_ASR_FAIL", "录音内容为空，请重新回答", false);
    }

    const deadline = Date.now() + this.transcriptionTimeoutMs;
    const audioUrl = await this.upload(blob);
    const taskId = await this.submitTask(audioUrl);

    while (Date.now() < deadline) {
      const task = await this.requestJson(
        `${this.baseUrl}/tasks/${encodeURIComponent(taskId)}`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${this.apiKey}` },
        },
        queryTaskSchema,
      );
      const status = task.output.task_status;
      if (status === "SUCCEEDED") {
        const result = task.output.results?.[0];
        if (result?.subtask_status === "SUCCEEDED" && result.transcription_url) {
          return this.downloadTranscript(result.transcription_url);
        }
        throw new EngineError(
          "E_ASR_FAIL",
          result?.message || "语音识别子任务失败，请重试或切换文字回答",
          true,
        );
      }
      if (status !== "PENDING" && status !== "RUNNING") {
        throw new EngineError(
          "E_ASR_FAIL",
          `语音识别任务失败（${status}）`,
          true,
        );
      }
      await delay(Math.min(this.pollIntervalMs, Math.max(0, deadline - Date.now())));
    }

    throw new EngineError(
      "E_ASR_FAIL",
      "语音识别超时，请重试或切换文字回答",
      true,
    );
  }

  private async upload(blob: Blob): Promise<string> {
    const query = new URLSearchParams({ action: "getPolicy", model: this.model });
    const policy = await this.requestJson(
      `${this.baseUrl}/uploads?${query}`,
      {
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
      },
      uploadPolicySchema,
    );
    const data = policy.data;
    const filename = `answer-${globalThis.crypto.randomUUID()}.${fileExtension(blob.type)}`;
    const key = `${data.upload_dir}/${filename}`;
    const form = new FormData();
    form.append("OSSAccessKeyId", data.oss_access_key_id);
    form.append("Signature", data.signature);
    form.append("policy", data.policy);
    form.append("x-oss-object-acl", data.x_oss_object_acl);
    form.append("x-oss-forbid-overwrite", data.x_oss_forbid_overwrite);
    form.append("key", key);
    form.append("success_action_status", "200");
    form.append("file", blob, filename);
    await this.request(data.upload_host, { method: "POST", body: form });
    return `oss://${key}`;
  }

  private async submitTask(audioUrl: string): Promise<string> {
    const result = await this.requestJson(
      `${this.baseUrl}/services/audio/asr/transcription`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
          "X-DashScope-Async": "enable",
          "X-DashScope-OssResourceResolve": "enable",
        },
        body: JSON.stringify({
          model: this.model,
          input: { file_urls: [audioUrl] },
          parameters: {
            channel_id: [0],
            language_hints: ["zh", "en"],
            disfluency_removal_enabled: false,
          },
        }),
      },
      submitTaskSchema,
    );
    return result.output.task_id;
  }

  private async downloadTranscript(url: string): Promise<TranscriptionResult> {
    const result = await this.requestJson(url, {}, transcriptionSchema);
    const text = result.transcripts.map((item) => item.text.trim()).filter(Boolean).join("\n");
    if (!text) {
      throw new EngineError(
        "E_ASR_FAIL",
        "未识别到有效语音，请重试或切换文字回答",
        true,
      );
    }
    return { text };
  }

  private async requestJson<T>(
    url: string,
    init: RequestInit,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const response = await this.request(url, init);
    try {
      return schema.parse(await response.json());
    } catch (error) {
      throw new EngineError(
        "E_ASR_FAIL",
        "语音识别服务返回了无法解析的数据",
        true,
        { cause: error },
      );
    }
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.requestTimeoutMs);
    try {
      const response = await this.fetchImpl(url, { ...init, signal: controller.signal });
      if (!response.ok) {
        if (response.status === 401 && new Headers(init.headers).has("Authorization")) {
          throw new EngineError(
            "E_API_KEY_MISSING",
            "语音识别 API Key 无效或已过期",
            false,
          );
        }
        if (response.status === 429) {
          throw new EngineError(
            "E_RATE_LIMIT",
            "语音识别接口当前限流，请稍后再试",
            true,
          );
        }
        throw new EngineError(
          "E_ASR_FAIL",
          `语音识别服务请求失败（HTTP ${response.status}）`,
          response.status >= 500,
        );
      }
      return response;
    } catch (error) {
      if (error instanceof EngineError) throw error;
      throw new EngineError(
        "E_ASR_FAIL",
        controller.signal.aborted
          ? "语音识别请求超时，请重试或切换文字回答"
          : "语音识别服务连接失败，请检查网络或跨域配置",
        true,
        { cause: error },
      );
    } finally {
      clearTimeout(timeout);
    }
  }
}
