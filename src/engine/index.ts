import type {
  ExtractProfileInput,
  FinishSessionInput,
  MatchJDInput,
  StartInterviewInput,
  SubmitAnswerInput,
} from "../contracts/interview";
import { InterviewEngine, type EngineOptions } from "./engine";
import { BrowserAudioRecorder } from "./voice/recorder";

const engine = new InterviewEngine();

export function configureEngine(options: EngineOptions): void {
  engine.configure(options);
}

export function extractProfile(input: ExtractProfileInput) {
  return engine.extractProfile(input);
}

export function matchJD(input: MatchJDInput) {
  return engine.matchJD(input);
}

export function startInterview(input: StartInterviewInput) {
  return engine.startInterview(input);
}

export function submitAnswer(input: SubmitAnswerInput) {
  return engine.submitAnswer(input);
}

export function finishSession(input: FinishSessionInput) {
  return engine.finishSession(input);
}

export function ttsSpeak(text: string): Promise<void> {
  return engine.ttsSpeak(text);
}

export function ttsStop(): void {
  engine.ttsStop();
}

export function transcribeAudio(blob: Blob) {
  return engine.transcribeAudio(blob);
}

export function isVoiceInputEnabled(): boolean {
  return engine.isVoiceInputEnabled();
}

export function createAudioRecorder(): BrowserAudioRecorder {
  return new BrowserAudioRecorder();
}

export function resetEngine(): void {
  engine.reset();
}

export { InterviewEngine } from "./engine";
export type { EngineOptions } from "./engine";
export { EngineError } from "./errors";
export { OpenAiCompatibleClient } from "./providers/openAiCompatible";
export type {
  JsonLlmClient,
  JsonLlmRequest,
  OpenAiCompatibleClientOptions,
} from "./providers/openAiCompatible";
export { ParaformerAsrProvider } from "./providers/asr/paraformer";
export type { ParaformerAsrOptions } from "./providers/asr/paraformer";
export type { AsrProvider } from "./providers/asr/types";
export { DEMO_SESSION } from "./demo/DEMO_SESSION";
export * from "../contracts/interview";
