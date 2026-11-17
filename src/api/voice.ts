import { ChamberError, toChamberError } from "./errors";
import { ParaformerAsrProvider } from "../engine/providers/asr/paraformer";
import { VoiceHealthTracker } from "../engine/providers/asr/types";
import { speechToText } from "./voiceChat";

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

let chosenVoice: SpeechSynthesisVoice | null = null;

function pickVoice(): SpeechSynthesisVoice | null {
  if (chosenVoice) return chosenVoice;
  const voices = window.speechSynthesis?.getVoices() ?? [];
  chosenVoice =
    voices.find((v) => /zh[-_]CN/i.test(v.lang) && /xiao|yun|ting|mei/i.test(v.name)) ??
    voices.find((v) => /^zh/i.test(v.lang)) ??
    null;
  return chosenVoice;
}

if (typeof window !== "undefined" && speechSynthesisAvailable()) {
  window.speechSynthesis.addEventListener?.("voiceschanged", () => {
    chosenVoice = null;
  });
}

export function ttsSpeak(text: string): Promise<void> {
  if (!speechSynthesisAvailable()) return Promise.resolve();
  window.speechSynthesis.cancel();
  return new Promise((resolve) => {
    const utter = new SpeechSynthesisUtterance(text);
    const voice = pickVoice();
    if (voice) utter.voice = voice;
    utter.lang = voice?.lang ?? "zh-CN";
    utter.rate = 1.06;
    utter.onend = () => resolve();
    utter.onerror = () => resolve();
    window.speechSynthesis.speak(utter);
  });
}

export function ttsStop(): void {
  if (speechSynthesisAvailable()) window.speechSynthesis.cancel();
}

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
