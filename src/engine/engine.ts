import type {
  EngineMode,
  ExtractProfileInput,
  FinishSessionInput,
  MatchJDInput,
  MatchJDOutput,
  ReportData,
  ResumeProfile,
  StartInterviewInput,
  StartInterviewOutput,
  SubmitAnswerInput,
  SubmitAnswerOutput,
  TranscriptionResult,
} from "../contracts/interview";
import { DemoEngineProvider } from "./demo/demoProvider";
import { EngineError } from "./errors";
import { LiveEngineProvider } from "./liveProvider";
import type { InterviewProvider } from "./provider";
import { OpenAiCompatibleClient, type JsonLlmClient } from "./providers/openAiCompatible";
import { VoiceHealthTracker, type AsrProvider } from "./providers/asr/types";
import { BrowserSpeechSynthesizer, type SpeechSpeaker } from "./voice/tts";

export interface EngineOptions {
  mode?: EngineMode;
  llmClient?: JsonLlmClient;
  asrProvider?: AsrProvider;
  speaker?: SpeechSpeaker;
}

export class InterviewEngine {
  private mode: EngineMode;
  private demo = new DemoEngineProvider();
  private live: LiveEngineProvider;
  private asrProvider?: AsrProvider;
  private speaker: SpeechSpeaker;
  private readonly voiceHealth = new VoiceHealthTracker();

  constructor(options: EngineOptions = {}) {
    this.mode = options.mode ?? "demo";
    this.live = new LiveEngineProvider(
      options.llmClient ?? new OpenAiCompatibleClient(),
    );
    this.asrProvider = options.asrProvider;
    this.speaker = options.speaker ?? new BrowserSpeechSynthesizer();
  }

  configure(options: EngineOptions): void {
    if (options.mode) this.mode = options.mode;
    if (options.llmClient) this.live = new LiveEngineProvider(options.llmClient);
    if (options.asrProvider) this.asrProvider = options.asrProvider;
    if (options.speaker) this.speaker = options.speaker;
    this.voiceHealth.reset();
  }

  extractProfile(input: ExtractProfileInput): Promise<ResumeProfile> {
    return this.provider().extractProfile(input);
  }

  matchJD(input: MatchJDInput): Promise<MatchJDOutput> {
    return this.provider().matchJD(input);
  }

  startInterview(input: StartInterviewInput): Promise<StartInterviewOutput> {
    return this.provider().startInterview(input);
  }

  submitAnswer(input: SubmitAnswerInput): Promise<SubmitAnswerOutput> {
    return this.provider().submitAnswer(input);
  }

  finishSession(input: FinishSessionInput): Promise<ReportData> {
    return this.provider().finishSession(input);
  }

  async ttsSpeak(text: string): Promise<void> {
    await this.speaker.speak(text);
  }

  /** 只停播报，不动会话状态；reset 会连演示剧本一起清掉，不能当停止键用。 */
  ttsStop(): void {
    this.speaker.cancel();
  }

  async transcribeAudio(blob: Blob): Promise<TranscriptionResult> {
    if (this.mode === "demo") {
      return this.demo.transcribeAudio!(blob);
    }
    if (!this.voiceHealth.voiceEnabled) {
      throw new EngineError(
        "E_ASR_FAIL",
        "语音输入已连续失败，请切换文字回答",
        false,
      );
    }
    if (!this.asrProvider) {
      throw new EngineError(
        "E_ASR_FAIL",
        "尚未配置语音识别服务，请切换文字回答",
        false,
      );
    }

    try {
      const result = await this.asrProvider.transcribeAudio(blob);
      this.voiceHealth.recordSuccess();
      return result;
    } catch (error) {
      this.voiceHealth.recordFailure();
      throw error;
    }
  }

  isVoiceInputEnabled(): boolean {
    return this.mode === "demo" || (this.voiceHealth.voiceEnabled && !!this.asrProvider);
  }

  reset(): void {
    this.demo.reset();
    this.live.reset();
    this.voiceHealth.reset();
    this.speaker.cancel();
  }

  private provider(): InterviewProvider {
    return this.mode === "demo" ? this.demo : this.live;
  }
}
