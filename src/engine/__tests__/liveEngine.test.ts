import { describe, expect, it } from "vitest";
import type { QuestionTurn } from "../../contracts/interview";
import type { LlmOperation, JsonLlmClient, JsonLlmRequest } from "../providers/openAiCompatible";
import { InterviewEngine } from "../engine";

const scores = {
  professional: 3,
  logic: 3,
  pressure: 3,
  honesty: 3,
  communication: 3,
} as const;

class StubLlmClient implements JsonLlmClient {
  readonly calls: LlmOperation[] = [];

  async completeJson<T>(request: JsonLlmRequest<T>): Promise<T> {
    this.calls.push(request.operation);
    const response = this.response(request);
    return request.schema.parse(response) as T;
  }

  private response(request: JsonLlmRequest<unknown>): unknown {
    let input: Record<string, any> = {};
    try {
      input = JSON.parse(request.messages.at(-1)?.content ?? "{}") as Record<string, any>;
    } catch {
      input = {};
    }
    switch (request.operation) {
      case "extractProfile":
        return {
          basics: { targetRole: "前端开发工程师" },
          projects: [{
            title: "项目A",
            description: "使用 React 与 TypeScript 开发，性能提升40%。",
            metrics: ["性能提升40%"],
          }],
          skills: ["React", "TypeScript"],
          riskyClaims: [{
            text: "性能提升40%",
            sourceRef: "项目A·描述",
            status: "untested",
          }],
        };
      case "splitJD":
        return { requirements: [{ id: "req-1", text: "熟悉 React 与 TypeScript" }] };
      case "matchJD":
        return {
          requirements: [{
            id: "req-1",
            match: "full",
            evidence: "使用 React 与 TypeScript 开发，性能提升40%。",
          }],
        };
      case "startInterview":
        return {
          interviewers: [
            { id: "interviewer-tech", type: "tech", name: "张工", focus: "项目", patience: 50 },
            { id: "interviewer-hr", type: "hr", name: "周老师", focus: "行为", patience: 70 },
          ].filter((interviewer) => (input.types as string[]).includes(interviewer.type)),
          questions: [
            ["professional", "技术题"],
            ["logic", "逻辑题"],
            ["pressure", "压力题"],
            ["honesty", "诚实题"],
            ["communication", "沟通题"],
          ].map(([dimension, question]) => ({
            interviewerId: "interviewer-tech",
            dimension,
            question,
          })),
        };
      case "submitAnswer": {
        const dimension = input.currentDimension as string;
        const depth = input.followUpDepth as number;
        const question = `追问${depth + 1}`;
        return {
          evaluation: {
            dimension,
            score: 3,
            tags: ["测试"],
            shouldFollowUp: true,
            followUpQuestion: question,
            patienceDelta: -100,
          },
          dimensionScores: scores,
          nextQuestion: {
            interviewerId: "interviewer-tech",
            question,
            dimension,
          },
          riskyClaimUpdates: [],
        };
      }
      case "finishSession":
        return {
          checklist: ["补强证据"],
          verdict: "继续练习",
          handbookItems: (input.handbookTurnIds as string[]).map((turnId) => ({
            turnId,
            idealAnswerOutline: "结论→证据→结果",
          })),
        };
    }
  }
}

const speaker = { speak: async () => {}, cancel: () => {} };

describe("live engine", () => {
  it("runs M2-M7, caps follow-ups and keeps scoring deterministic", async () => {
    const client = new StubLlmClient();
    const engine = new InterviewEngine({ mode: "live", llmClient: client, speaker });
    const profile = await engine.extractProfile({
      resumeText: "使用 React 与 TypeScript 开发，性能提升40%。",
      apiKey: "key",
    });
    const jd = await engine.matchJD({
      profile,
      jdText: "熟悉 React 与 TypeScript",
      apiKey: "key",
    });
    expect(jd.requirements[0]).toMatchObject({ id: "req-1", match: "full" });

    const started = await engine.startInterview({
      profile,
      jdMatches: jd.requirements,
      types: ["tech", "hr"],
      pressure: "hell",
      apiKey: "key",
    });
    let turn: QuestionTurn | undefined = started.firstTurn;
    const turnIds = new Set<string>([turn.id]);
    for (let index = 0; index < 4; index += 1) {
      if (!turn) throw new Error("interview ended too early");
      const result = await engine.submitAnswer({
        sessionId: started.sessionId,
        turnId: turn.id,
        answerText: "我的回答",
        apiKey: "key",
      });
      const nextTurn = result.nextTurn;
      expect(nextTurn).toBeDefined();
      if (!nextTurn) throw new Error("missing next turn");
      if (index < 3) {
        expect(result.evaluation.shouldFollowUp).toBe(true);
        expect(nextTurn.id).toBe(`t-0${index + 6}`);
      } else {
        expect(result.evaluation.shouldFollowUp).toBe(false);
        expect(nextTurn.id).toBe("t-02");
      }
      expect(turnIds.has(nextTurn.id)).toBe(false);
      turnIds.add(nextTurn.id);
      expect(result.interviewers[0]!.patience).toBe(0);
      turn = nextTurn;
    }

    const report = await engine.finishSession({ sessionId: started.sessionId, apiKey: "key" });
    expect(report.radar).toEqual(scores);
    expect(report.offerIndex).toBe(60);
    expect(report.turns).toHaveLength(4);
    expect(report.handbookItems).toHaveLength(4);
    expect(client.calls.filter((operation) => operation === "finishSession")).toHaveLength(1);

    await engine.finishSession({ sessionId: started.sessionId, apiKey: "key" });
    expect(client.calls.filter((operation) => operation === "finishSession")).toHaveLength(1);
  });

  it("ends without nextTurn when patience is exhausted and supports an empty report", async () => {
    const client = new StubLlmClient();
    const engine = new InterviewEngine({ mode: "live", llmClient: client, speaker });
    const profile = await engine.extractProfile({
      resumeText: "使用 React 与 TypeScript 开发，性能提升40%。",
      apiKey: "key",
    });
    const jd = await engine.matchJD({
      profile,
      jdText: "熟悉 React 与 TypeScript",
      apiKey: "key",
    });
    const started = await engine.startInterview({
      profile,
      jdMatches: jd.requirements,
      types: ["tech"],
      pressure: "hell",
      apiKey: "key",
    });
    const result = await engine.submitAnswer({
      sessionId: started.sessionId,
      turnId: started.firstTurn.id,
      answerText: "我的回答",
      apiKey: "key",
    });
    expect(result.nextTurn).toBeUndefined();
    expect(result.interviewers.every((item) => item.patience === 0)).toBe(true);

    const other = await engine.startInterview({
      profile,
      jdMatches: jd.requirements,
      types: ["tech"],
      pressure: "standard",
      apiKey: "key",
    });
    const empty = await engine.finishSession({ sessionId: other.sessionId, apiKey: "key" });
    expect(empty.offerIndex).toBe(0);
    expect(empty.turns).toEqual([]);
  });
});
