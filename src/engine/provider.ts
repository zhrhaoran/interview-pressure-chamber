import type {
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

export interface InterviewProvider {
  extractProfile(input: ExtractProfileInput): Promise<ResumeProfile>;
  matchJD(input: MatchJDInput): Promise<MatchJDOutput>;
  startInterview(input: StartInterviewInput): Promise<StartInterviewOutput>;
  submitAnswer(input: SubmitAnswerInput): Promise<SubmitAnswerOutput>;
  finishSession(input: FinishSessionInput): Promise<ReportData>;
  transcribeAudio?(blob: Blob): Promise<TranscriptionResult>;
  reset(): void;
}
