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
} from "../contracts/interview";
import type { InterviewProvider } from "./provider";
import type { JsonLlmClient } from "./providers/openAiCompatible";
import { LiveInterviewService } from "./services/interview";
import { matchJD } from "./services/jdMatch";
import { extractProfile } from "./services/profile";

export class LiveEngineProvider implements InterviewProvider {
  private readonly interviews: LiveInterviewService;
  private readonly client: JsonLlmClient;

  constructor(client: JsonLlmClient) {
    this.client = client;
    this.interviews = new LiveInterviewService(client);
  }

  extractProfile(input: ExtractProfileInput): Promise<ResumeProfile> {
    return extractProfile(this.client, input);
  }

  matchJD(input: MatchJDInput): Promise<MatchJDOutput> {
    return matchJD(this.client, input);
  }

  startInterview(input: StartInterviewInput): Promise<StartInterviewOutput> {
    return this.interviews.startInterview(input);
  }

  submitAnswer(input: SubmitAnswerInput): Promise<SubmitAnswerOutput> {
    return this.interviews.submitAnswer(input);
  }

  finishSession(input: FinishSessionInput): Promise<ReportData> {
    return this.interviews.finishSession(input);
  }

  reset(): void {
    this.interviews.reset();
  }
}
