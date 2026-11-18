import { ChamberError, toChamberError } from "./errors";
import { ParaformerAsrProvider } from "../engine/providers/asr/paraformer";
import { VoiceHealthTracker } from "../engine/providers/asr/types";
import { BrowserSpeechSynthesizer } from "../engine/voice/tts";
import { speechToText, textToSpeech } from "./voiceChat";

/**
 * M6 降级约定：语音识别连续失败 2 次就收起「按住说话」，退化成纯文字，不阻塞流程。
 * 两种模式的录音都只经过这一层，所以健康度也记在这里；
 * 换模式、换会话都不重置它——一次演示里识别不行就是不行。
 */
const voiceHealth = new VoiceHealthTracker();

export function isVoiceInputEnabled(): boolean {
  return voiceHealth.voiceEnabled;
}

export function mergeVoiceTranscript(current: string, spoken: string): string {
  const addition = spoken.trim();
  if (!addition) return current;
  const existing = current.trimEnd();
  if (!existing.trim()) return addition;
  if (existing.includes(addition)) return existing;
  return `${existing} ${addition}`;
}

export function speechSynthesisAvailable(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/**
 * 实战模式的念题走服务器上的 Kokoro（/api/speech/tts），演示模式强制零网络，
 * 只用浏览器合成。后端合成失败一次就认定它不在，整场改回浏览器，不逐轮重试。
 */
let preferBackendTts = false;
let backendTtsDown = false;
let current: { audio: HTMLAudioElement; url: string } | null = null;

export function setBackendTtsPreferred(on: boolean): void {
  preferBackendTts = on;
  if (on) backendTtsDown = false;
}

const browserSpeaker = new BrowserSpeechSynthesizer();

function playWav(blob: Blob): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    current = { audio, url };
    // 这两条失败只在本函数内部消化，随后改回浏览器合成，不投给 NoticeBar，
    // 所以不占用第 5 节的错误码；E_TTS_FAIL 要不要进契约另说。
    audio.onended = () => {
      if (current?.audio === audio) current = null;
      URL.revokeObjectURL(url);
      resolve();
    };
    audio.onerror = () => {
      if (current?.audio === audio) current = null;
      URL.revokeObjectURL(url);
      reject(new Error("后端语音播放失败"));
    };
    audio.play().catch(() => {
      if (current?.audio === audio) current = null;
      URL.revokeObjectURL(url);
      reject(new Error("浏览器拦住了自动播放"));
    });
  });
}

/** 注进引擎的 EngineOptions.speaker，UI 侧不再自己维护一份 speechSynthesis 实现。 */
export const engineSpeaker = {
  async speak(text: string): Promise<void> {
    if (!text.trim()) return;
    engineSpeaker.cancel();
    if (preferBackendTts && !backendTtsDown) {
      try {
        await playWav(await textToSpeech(text));
        return;
      } catch {
        backendTtsDown = true;
      }
    }
    await browserSpeaker.speak(text);
  },

  cancel(): void {
    // 被打断的那次播放不会触发 onended，objectURL 只能在这里回收。
    if (current) {
      current.audio.pause();
      URL.revokeObjectURL(current.url);
      current = null;
    }
    browserSpeaker.cancel();
  },
};

export { ttsSpeak, ttsStop } from "../engine/index";

export class MicRecorder {
  private chunks: BlobPart[] = [];
  private recorder: MediaRecorder;
  private readonly stream: MediaStream;

  private constructor(stream: MediaStream, recorder: MediaRecorder) {
    this.stream = stream;
    this.recorder = recorder;
  }

  static async start(): Promise<MicRecorder> {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      throw new ChamberError("E_ASR_FAIL", "这台浏览器不支持录音", false);
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      throw new ChamberError(
        "E_MIC_DENIED",
        "浏览器没有拿到麦克风权限，可以改用打字回答",
        false,
      );
    }
    const recorder = new MediaRecorder(stream);
    const mic = new MicRecorder(stream, recorder);
    recorder.ondataavailable = (e) => mic.chunks.push(e.data);
    recorder.start();
    return mic;
  }

  stop(): Promise<Blob> {
    return new Promise((resolve) => {
      this.recorder.onstop = () => {
        this.stream.getTracks().forEach((t) => t.stop());
        resolve(new Blob(this.chunks, { type: this.recorder.mimeType || "audio/webm" }));
      };
      this.recorder.stop();
    });
  }
}

/**
 * 录音优先走本地语音后端；后端不可用且调用方给了百炼 Key 时，
 * 才回退到浏览器直连 Paraformer 的旧链路。
 */
export async function transcribeAudio(
  blob: Blob,
  apiKey: string,
): Promise<{ text: string }> {
  if (blob.size < 1024) {
    throw new ChamberError("E_ASR_FAIL", "这段录音太短了，没听清", true);
  }
  try {
    const text = await speechToText(blob);
    voiceHealth.recordSuccess();
    return { text };
  } catch (backendError) {
    if (apiKey.trim()) {
      try {
        const result = await new ParaformerAsrProvider({ apiKey }).transcribeAudio(blob);
        voiceHealth.recordSuccess();
        return result;
      } catch (error) {
        voiceHealth.recordFailure();
        throw toChamberError(error, "E_ASR_FAIL");
      }
    }
    voiceHealth.recordFailure();
    throw toChamberError(backendError, "E_ASR_FAIL");
  }
}
