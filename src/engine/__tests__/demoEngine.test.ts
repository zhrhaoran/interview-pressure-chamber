import { describe, expect, it, vi } from "vitest";
import { reportDataSchema, type QuestionTurn } from "../../contracts/interview";
import { DEMO_SESSION } from "../demo/DEMO_SESSION";
import { InterviewEngine } from "../engine";
import type { JsonLlmClient } from "../providers/openAiCompatible";

const speaker = { speak: vi.fn(async () => {}), cancel: vi.fn() };

describe("demo engine", () => {
  it("runs the complete M2-M7 flow without cloud providers", async () => {
    const llmClient: JsonLlmClient = { completeJson: vi.fn() };
    const asrProvider = { transcribeAudio: vi.fn() };
    const engine = new InterviewEngine({ llmClient, asrProvider, speaker });

    const profile = await engine.extractProfile({ resumeText: "", apiKey: "" });
    expect(profile.basics.name).toBe("林晓");
    const jd = await engine.matchJD({ profile, jdText: "", apiKey: "" });
    expect(jd.requirements).toHaveLength(3);
    const started = await engine.startInterview({
      profile,
      jdMatches: jd.requirements,
      types: ["tech", "hr", "director"],
      pressure: "standard",
      apiKey: "",
    });

    let currentTurn: QuestionTurn | undefined = started.firstTurn;
    for (const scriptTurn of DEMO_SESSION.turns) {
      expect(currentTurn).toBeDefined();
      if (!currentTurn) throw new Error("missing demo turn");
      expect(currentTurn.id).toBe(scriptTurn.id);
      expect(currentTurn.answer).toBeUndefined();
      const transcript = await engine.transcribeAudio(new Blob());
      expect(transcript.text).toBe(scriptTurn.answer);
      const result = await engine.submitAnswer({
        sessionId: started.sessionId,
        turnId: currentTurn.id,
        answerText: transcript.text,
        apiKey: "",
      });
      expect(result.evaluation).toEqual(scriptTurn.evaluation);
      expect(result.interviewers.every((item) => item.patience >= 0)).toBe(true);
      currentTurn = result.nextTurn;
    }

    expect(currentTurn).toBeUndefined();
    const report = await engine.finishSession({ sessionId: started.sessionId, apiKey: "" });
    expect(() => reportDataSchema.parse(report)).not.toThrow();
    expect(report.offerIndex).toBe(63);
    expect(report.turns).toHaveLength(DEMO_SESSION.turns.length);
    expect(report.riskyClaims.map((item) => item.status)).toEqual([
      "verified",
      "exposed",
    ]);
    expect(report.handbookItems?.length ?? 0).toBeGreaterThan(0);
    expect(llmClient.completeJson).not.toHaveBeenCalled();
    expect(asrProvider.transcribeAudio).not.toHaveBeenCalled();
  });

  it("rejects an answer for a stale turn", async () => {
    const engine = new InterviewEngine({ speaker });
    const started = await engine.startInterview({
      profile: DEMO_SESSION.profile,
      jdMatches: DEMO_SESSION.report.jdMatches,
      types: ["tech"],
      pressure: "standard",
      apiKey: "",
    });
    await expect(
      engine.submitAnswer({
        sessionId: started.sessionId,
        turnId: "stale-turn",
        answerText: "回答",
        apiKey: "",
      }),
    ).rejects.toMatchObject({ code: "E_SESSION_EXPIRED" });
  });
});
