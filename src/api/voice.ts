/**
 * M6 · 语音链路。录音、播报、转写与「连续失败就收起话筒」都由引擎负责，
 * 这一层只做两件事：把 UI 的形状对上引擎的签名，以及把引擎错误翻成界面上的 ChamberError。
 */
import { ChamberError, toChamberError } from "./errors";
import { currentMode } from "./engine";
import {
  ParaformerAsrProvider,
  configureEngine,
  createAudioRecorder,
  isVoiceInputEnabled,
  ttsSpeak as engineTtsSpeak,
  transcribeAudio as engineTranscribeAudio,
} from "../engine/index";
import type { AudioRecorder } from "../engine/voice/recorder";

export { createAudioRecorder, isVoiceInputEnabled };
export type { AudioRecorder };

/**
 * Paraformer 的密钥要在构造时给，而引擎的 asrProvider 只在 configure 时注一次
 * —— 重新注入会连带清掉语音健康度计数，等于把降级状态抹平。
 * 所以注入一层转发：调用当场由入参带进来的密钥交给新建的 provider，引擎自己永远不读 localStorage。
 */
let liveAsrKey = "";
configureEngine({
  asrProvider: {
    transcribeAudio: (blob) =>
      new ParaformerAsrProvider({ apiKey: liveAsrKey }).transcribeAudio(blob),
  },
});

export function speechSynthesisAvailable(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function ttsSpeak(text: string): Promise<void> {
  return engineTtsSpeak(text);
}

/** 引擎的门面没有单独暴露「停下播报」（reset 会顺带清会话），这里直接按浏览器 API 停。 */
export function ttsStop(): void {
  if (speechSynthesisAvailable()) window.speechSynthesis.cancel();
}

/** 与 LLM 同一条约定：密钥由调用方显式传进来，演示模式传空串。 */
export async function transcribeAudio(
  blob: Blob,
  apiKey: string,
): Promise<{ text: string }> {
  if (blob.size < 1024) {
    throw new ChamberError("E_ASR_FAIL", "这段录音太短了，没听清", true);
  }
  if (currentMode() === "live" && !apiKey.trim()) {
    throw new ChamberError("E_API_KEY_MISSING", "实战模式需要先填入语音识别密钥", false);
  }
  liveAsrKey = apiKey;
  try {
    return await engineTranscribeAudio(blob);
  } catch (error) {
    throw toChamberError(error, "E_ASR_FAIL");
  }
}
