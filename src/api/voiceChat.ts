export interface EngineStatus {
  ready: boolean;
  detail: string;
}

export interface VoiceHealth {
  status: "ok" | "degraded";
  asr: EngineStatus;
  tts: EngineStatus;
  llm: EngineStatus;
}

export class VoiceApiError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, message: string, retryable: boolean) {
    super(message);
    this.name = "VoiceApiError";
    this.code = code;
    this.retryable = retryable;
  }
}

const API_BASE = (import.meta.env.VITE_VOICE_API_BASE as string | undefined)?.replace(
  /\/$/,
  "",
) ?? "";

async function responseError(response: Response): Promise<VoiceApiError> {
  try {
    const body = await response.json() as {
      code?: string;
      message?: string;
      retryable?: boolean;
    };
    return new VoiceApiError(
      body.code ?? "E_VOICE_SERVER",
      body.message ?? `语音后端请求失败（HTTP ${response.status}）`,
      body.retryable ?? response.status >= 500,
    );
  } catch {
    return new VoiceApiError(
      "E_VOICE_SERVER",
      `语音后端请求失败（HTTP ${response.status}）`,
      response.status >= 500,
    );
  }
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new VoiceApiError(
      "E_VOICE_SERVER",
      "无法连接语音后端，请确认 8000 端口服务已启动",
      true,
    );
  }
  if (!response.ok) throw await responseError(response);
  return response;
}

export async function getVoiceHealth(): Promise<VoiceHealth> {
  const response = await request("/api/health");
  return await response.json() as VoiceHealth;
}

export async function speechToText(audio: Blob): Promise<string> {
  const form = new FormData();
  form.append("audio", audio, "answer.webm");
  const response = await request("/api/speech/stt", {
    method: "POST",
    body: form,
  });
  const data = await response.json() as { text?: string };
  if (!data.text?.trim()) {
    throw new VoiceApiError("E_ASR_FAIL", "没有识别到有效语音", true);
  }
  return data.text.trim();
}

export async function chatWithQwen(
  text: string,
  sessionId: string | null,
): Promise<{ sessionId: string; reply: string }> {
  const response = await request("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, sessionId }),
  });
  const data = await response.json() as { sessionId?: string; reply?: string };
  if (!data.sessionId || !data.reply) {
    throw new VoiceApiError("E_LLM_BAD_JSON", "千问没有返回有效回复", true);
  }
  return { sessionId: data.sessionId, reply: data.reply };
}

export async function textToSpeech(text: string): Promise<Blob> {
  const response = await request("/api/speech/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  return await response.blob();
}

export async function resetVoiceChat(sessionId: string): Promise<void> {
  await request(`/api/chat/${encodeURIComponent(sessionId)}`, {
    method: "DELETE",
  });
}
