import type {
  ExtractProfileInput,
  FinishSessionInput,
  InterviewerPersona,
  MatchJDInput,
  MatchJDOutput,
  QuestionTurn,
  ReportData,
  ResumeProfile,
  RiskyClaim,
  StartInterviewInput,
  StartInterviewOutput,
  SubmitAnswerInput,
  SubmitAnswerOutput,
  TranscriptionResult,
} from "../../contracts/interview";
import { EngineError } from "../errors";
import type { InterviewProvider } from "../provider";
import { SessionStore } from "../sessionStore";
import { clamp, clone, createId } from "../utils";
import { DEMO_SESSION } from "./DEMO_SESSION";

interface DemoSession {
  id: string;
  currentTurn: QuestionTurn;
  turns: QuestionTurn[];
  interviewers: InterviewerPersona[];
  riskyClaims: RiskyClaim[];
  scriptIndex: number;
}

function publicTurn(turn: QuestionTurn): QuestionTurn {
  const result = clone(turn);
  delete result.answer;
  delete result.evaluation;
  return result;
}

export class DemoEngineProvider implements InterviewProvider {
  private readonly sessions = new SessionStore<DemoSession>();

  async extractProfile(_input: ExtractProfileInput): Promise<ResumeProfile> {
    return clone(DEMO_SESSION.profile);
  }

  async matchJD(_input: MatchJDInput): Promise<MatchJDOutput> {
    return { requirements: clone(DEMO_SESSION.report.jdMatches) };
  }

  async startInterview(_input: StartInterviewInput): Promise<StartInterviewOutput> {
    const firstTurn = publicTurn(DEMO_SESSION.turns[0]!);
    const session: DemoSession = {
      id: createId("demo-session"),
      currentTurn: firstTurn,
      turns: [firstTurn],
      interviewers: clone(DEMO_SESSION.interviewers),
      riskyClaims: clone(DEMO_SESSION.profile.riskyClaims),
      scriptIndex: 0,
    };
    this.sessions.add(session);
    return {
      sessionId: session.id,
      interviewers: clone(session.interviewers),
      firstTurn: clone(firstTurn),
    };
  }

  async submitAnswer(input: SubmitAnswerInput): Promise<SubmitAnswerOutput> {
    const session = this.sessions.get(input.sessionId);
    if (session.currentTurn.id !== input.turnId || session.scriptIndex < 0) {
      throw new EngineError(
        "E_SESSION_EXPIRED",
        "当前演示题目已变化，请按页面最新题目作答",
        false,
      );
    }

    const scriptTurn = DEMO_SESSION.turns[session.scriptIndex]!;
    const evaluation = clone(scriptTurn.evaluation!);
    session.currentTurn.answer = input.answerText.trim() || scriptTurn.answer;
    session.currentTurn.evaluation = evaluation;

    const interviewer = session.interviewers.find(
      (item) => item.id === session.currentTurn.interviewerId,
    );
    if (interviewer) {
      interviewer.patience = clamp(
        interviewer.patience + evaluation.patienceDelta,
        0,
        100,
      );
    }

    if (session.scriptIndex >= 2) {
      session.riskyClaims[0]!.status = "verified";
    }
    if (session.scriptIndex >= 4) {
      session.riskyClaims[1]!.status = "exposed";
    }

    session.scriptIndex += 1;
    const nextScript = DEMO_SESSION.turns[session.scriptIndex] as
      | QuestionTurn
      | undefined;
    const nextTurn = nextScript
      ? publicTurn(nextScript)
      : {
          id: `${session.id}-complete`,
          interviewerId: "interviewer-director",
          question: "本场演示问答已结束，请点击“结束面试”查看复盘报告。",
        };
    session.currentTurn = nextTurn;
    session.turns.push(nextTurn);

    if (!nextScript) {
      session.scriptIndex = -1;
    }

    return {
      evaluation,
      nextTurn: clone(nextTurn),
      interviewers: clone(session.interviewers),
    };
  }

  async finishSession(input: FinishSessionInput): Promise<ReportData> {
    const session = this.sessions.get(input.sessionId);
    const scriptIds = new Set(DEMO_SESSION.turns.map((turn) => turn.id));
    return {
      ...clone(DEMO_SESSION.report),
      turns: session.turns.filter((turn) => scriptIds.has(turn.id)),
      riskyClaims: clone(session.riskyClaims),
    };
  }

  async transcribeAudio(_blob: Blob): Promise<TranscriptionResult> {
    const session = this.sessions.getActive();
    if (session.scriptIndex < 0) {
      throw new EngineError(
        "E_SESSION_NOT_READY",
        "演示问答已结束，请直接查看复盘报告",
        false,
      );
    }
    return {
      text: DEMO_SESSION.turns[session.scriptIndex]!.answer ?? "",
    };
  }

  reset(): void {
    this.sessions.clear();
  }
}
