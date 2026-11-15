import { afterEach, describe, expect, it, vi } from "vitest";
import { InterviewEngine } from "../engine";
import { VoiceHealthTracker } from "../providers/asr/types";
import { BrowserAudioRecorder } from "../voice/recorder";
import { BrowserSpeechSynthesizer } from "../voice/tts";

class MockMediaRecorder {
  static isTypeSupported(type: string): boolean {
    return type.includes("webm");
  }

  readonly mimeType: string;
  state: RecordingState = "inactive";
  ondataavailable?: (event: { data: Blob }) => void;
  onstop?: () => void;
  onerror?: (event: unknown) => void;

  readonly stream: MediaStream;

  constructor(stream: MediaStream, options?: MediaRecorderOptions) {
    this.stream = stream;
    this.mimeType = options?.mimeType ?? "audio/webm";
  }

  start(): void {
    this.state = "recording";
  }

  stop(): void {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["audio"], { type: this.mimeType }) });
    this.onstop?.();
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("voice health", () => {
  it("disables voice after two failures and resets after success", () => {
    const tracker = new VoiceHealthTracker();
    tracker.recordFailure();
    expect(tracker.voiceEnabled).toBe(true);
    tracker.recordSuccess();
    tracker.recordFailure();
    tracker.recordFailure();
    expect(tracker.voiceEnabled).toBe(false);
    tracker.reset();
    expect(tracker.voiceEnabled).toBe(true);
  });

  it("applies the two-failure fallback in the public engine", async () => {
    const asrProvider = {
      transcribeAudio: vi.fn(async () => {
        throw new Error("ASR unavailable");
      }),
    };
    const engine = new InterviewEngine({
      mode: "live",
      asrProvider,
      speaker: { speak: async () => {}, cancel: () => {} },
    });
    const audio = new Blob(["audio"]);
    await expect(engine.transcribeAudio(audio)).rejects.toThrow("ASR unavailable");
    await expect(engine.transcribeAudio(audio)).rejects.toThrow("ASR unavailable");
    expect(engine.isVoiceInputEnabled()).toBe(false);
    await expect(engine.transcribeAudio(audio)).rejects.toMatchObject({
      code: "E_ASR_FAIL",
    });
    expect(asrProvider.transcribeAudio).toHaveBeenCalledTimes(2);
  });
});

describe("BrowserAudioRecorder", () => {
  it("records a blob and releases media tracks", async () => {
    const trackStop = vi.fn();
    const stream = { getTracks: () => [{ stop: trackStop }] } as unknown as MediaStream;
    vi.stubGlobal("navigator", {
      mediaDevices: { getUserMedia: vi.fn(async () => stream) },
    });
    vi.stubGlobal("MediaRecorder", MockMediaRecorder);
    const recorder = new BrowserAudioRecorder();
    await recorder.start();
    expect(recorder.recording).toBe(true);
    const blob = await recorder.stop();
    expect(await blob.text()).toBe("audio");
    expect(blob.type).toContain("audio/webm");
    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(recorder.recording).toBe(false);
  });

  it("maps microphone permission denial", async () => {
    vi.stubGlobal("navigator", {
      mediaDevices: {
        getUserMedia: vi.fn(async () => {
          throw new DOMException("denied", "NotAllowedError");
        }),
      },
    });
    vi.stubGlobal("MediaRecorder", MockMediaRecorder);
    const recorder = new BrowserAudioRecorder();
    await expect(recorder.start()).rejects.toMatchObject({ code: "E_MIC_DENIED" });
  });
});

describe("BrowserSpeechSynthesizer", () => {
  it("uses a Chinese voice and resolves at the end", async () => {
    const speak = vi.fn((utterance: SpeechSynthesisUtterance) => {
      utterance.onend?.(new Event("end") as unknown as SpeechSynthesisEvent);
    });
    const cancel = vi.fn();
    vi.stubGlobal("speechSynthesis", {
      speak,
      cancel,
      getVoices: () => [{ lang: "zh-CN", localService: true }],
    });
    class MockUtterance {
      lang = "";
      voice?: unknown;
      onend?: (event: Event) => void;
      onerror?: () => void;
      readonly text: string;
      constructor(text: string) {
        this.text = text;
      }
    }
    vi.stubGlobal("SpeechSynthesisUtterance", MockUtterance);
    const speaker = new BrowserSpeechSynthesizer();
    await speaker.speak("你好");
    expect(cancel).toHaveBeenCalled();
    expect(speak).toHaveBeenCalledWith(expect.objectContaining({ text: "你好", lang: "zh-CN" }));
  });

  it("does not block when speech synthesis is unavailable", async () => {
    vi.stubGlobal("speechSynthesis", undefined);
    vi.stubGlobal("SpeechSynthesisUtterance", undefined);
    await expect(new BrowserSpeechSynthesizer().speak("你好")).resolves.toBeUndefined();
  });
});
