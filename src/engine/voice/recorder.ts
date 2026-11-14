import { EngineError } from "../errors";

const MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
];

export interface AudioRecorder {
  readonly recording: boolean;
  start(): Promise<void>;
  stop(): Promise<Blob>;
  cancel(): void;
}

function microphoneError(error: unknown): EngineError {
  if (
    error instanceof DOMException &&
    ["NotAllowedError", "SecurityError", "NotReadableError"].includes(error.name)
  ) {
    return new EngineError(
      "E_MIC_DENIED",
      "麦克风不可用，请检查浏览器权限后重试，或切换文字回答",
      false,
      { cause: error },
    );
  }
  return new EngineError(
    "E_ASR_FAIL",
    "无法开始录音，请检查麦克风设备或切换文字回答",
    false,
    { cause: error },
  );
}

export class BrowserAudioRecorder implements AudioRecorder {
  private recorder?: MediaRecorder;
  private stream?: MediaStream;
  private chunks: Blob[] = [];

  get recording(): boolean {
    return this.recorder?.state === "recording";
  }

  async start(): Promise<void> {
    if (this.recording) return;
    if (!globalThis.navigator?.mediaDevices?.getUserMedia || !globalThis.MediaRecorder) {
      throw new EngineError(
        "E_ASR_FAIL",
        "当前浏览器不支持录音，请切换文字回答",
        false,
      );
    }

    try {
      this.stream = await globalThis.navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      const mimeType = MIME_TYPES.find((type) =>
        globalThis.MediaRecorder.isTypeSupported(type),
      );
      this.chunks = [];
      this.recorder = new globalThis.MediaRecorder(
        this.stream,
        mimeType ? { mimeType } : undefined,
      );
      this.recorder.ondataavailable = (event) => {
        if (event.data.size) this.chunks.push(event.data);
      };
      this.recorder.start(250);
    } catch (error) {
      this.cleanup();
      throw microphoneError(error);
    }
  }

  async stop(): Promise<Blob> {
    const recorder = this.recorder;
    if (!recorder || recorder.state === "inactive") {
      throw new EngineError(
        "E_ASR_FAIL",
        "当前没有正在进行的录音",
        false,
      );
    }

    return new Promise<Blob>((resolve, reject) => {
      recorder.onerror = (event) => {
        this.cleanup();
        reject(microphoneError(event));
      };
      recorder.onstop = () => {
        const type = recorder.mimeType || this.chunks[0]?.type || "audio/webm";
        const blob = new Blob(this.chunks, { type });
        this.cleanup();
        resolve(blob);
      };
      recorder.stop();
    });
  }

  cancel(): void {
    if (this.recorder) {
      this.recorder.ondataavailable = null;
      this.recorder.onstop = null;
      this.recorder.onerror = null;
      if (this.recorder.state !== "inactive") this.recorder.stop();
    }
    this.cleanup();
  }

  private cleanup(): void {
    for (const track of this.stream?.getTracks() ?? []) track.stop();
    this.stream = undefined;
    this.recorder = undefined;
    this.chunks = [];
  }
}
