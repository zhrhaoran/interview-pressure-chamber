/**
 * M6 · 语音链路的实现归 feature/voice-asr，UI 不做语音策略。
 * 这里只按他们那份 src/api/voice.ts 的名字与签名转发到引擎门面；
 * 他们的版本（本地语音后端优先、Paraformer 兜底，自带录音与播报实现）合入时整份文件被替换，调用点不用改。
 */
import { ChamberError, toChamberError } from "./errors";
import {
  ParaformerAsrProvider,
  configureEngine,
  createAudioRecorder,
  isVoiceInputEnabled,
  transcribeAudio as engineTranscribeAudio,
  ttsSpeak as engineTtsSpeak,
} from "../engine/index";
import type { AudioRecorder } from "../engine/voice/recorder";

export { isVoiceInputEnabled };

/** 同一段回答里多次录音的拼接，取自 feature/voice-asr 的同名实现。 */
export function mergeVoiceTranscript(current: string, spoken: string): string {
  const addition = spoken.trim();
  if (!addition) return current;
  const existing = current.trimEnd();
  if (!existing.trim()) return addition;
  if (existing.includes(addition)) return existing;
  return `${existing} ${addition}`;
}

/**
 * Paraformer 的密钥要在构造时给，而引擎的 asrProvider 只在 configure 时注一次
 * —— 重新注入会连带清掉语音健康度计数，等于把降级状态抹平。
 * 所以注一层转发：调用当场由入参带进来的密钥交给新建的 provider，引擎自己永远不读 localStorage。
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

export class MicRecorder {
  private readonly recorder: AudioRecorder;

  private constructor(recorder: AudioRecorder) {
    this.recorder = recorder;
  }

  static async start(): Promise<MicRecorder> {
    const recorder = createAudioRecorder();
    try {
      await recorder.start();
    } catch (error) {
      throw toChamberError(error, "E_ASR_FAIL");
    }
    return new MicRecorder(recorder);
  }

  stop(): Promise<Blob> {
    return this.recorder.stop();
  }
}

export function ttsSpeak(text: string): Promise<void> {
  return engineTtsSpeak(text);
}

/** 引擎的门面没有单独暴露「停下播报」（reset 会顺带清会话），这里直接按浏览器 API 停。 */
export function ttsStop(): void {
  if (speechSynthesisAvailable()) window.speechSynthesis.cancel();
}

export async function transcribeAudio(
  blob: Blob,
  apiKey: string,
): Promise<{ text: string }> {
  if (blob.size < 1024) {
    throw new ChamberError("E_ASR_FAIL", "这段录音太短了，没听清", true);
  }
  liveAsrKey = apiKey;
  try {
    return await engineTranscribeAudio(blob);
  } catch (error) {
    throw toChamberError(error, "E_ASR_FAIL");
  }
}
