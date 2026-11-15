import { ChamberError, toChamberError } from "./errors";
import type { Mode } from "./engine";
import { ParaformerAsrProvider } from "../engine/providers/asr/paraformer";

/**
 * M6 · 语音链路。UI 只感知两个能力：ttsSpeak 与 transcribeAudio，
 * 外加一个「关闭语音」开关。ASR 的具体服务由 voice-asr 分支定稿。
 */

let mode: Mode = "demo";
let demoTranscript = "";

export function configureVoice(nextMode: Mode): void {
  mode = nextMode;
}

/** 演示模式下，录音返回当前这一轮的预置回答。 */
export function setDemoTranscript(text: string): void {
  demoTranscript = text;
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
 * ASR 与 LLM 同一条约定：密钥由调用方显式传进来，本模块不读 localStorage。
 * 演示模式传空串即可，这里不会去校验它。
 */
export async function transcribeAudio(
  blob: Blob,
  apiKey: string,
): Promise<{ text: string }> {
  if (blob.size < 1024) {
    throw new ChamberError("E_ASR_FAIL", "这段录音太短了，没听清", true);
  }
  if (mode === "demo") {
    await new Promise((r) => setTimeout(r, 500));
    return { text: demoTranscript };
  }
  if (!apiKey.trim()) {
    throw new ChamberError("E_API_KEY_MISSING", "实战模式需要先填入语音识别密钥", false);
  }
  try {
    return await new ParaformerAsrProvider({ apiKey }).transcribeAudio(blob);
  } catch (error) {
    throw toChamberError(error, "E_ASR_FAIL");
  }
}
