import { afterEach, describe, expect, it, vi } from "vitest";
import { BackendInterviewProvider } from "./interviewBackend";
import { ChamberError } from "./errors";

const PROFILE = {
  basics: { targetRole: "后端开发工程师" },
  projects: [{
    title: "项目A",
    description: "使用 Redis 做缓存。",
    metrics: ["性能提升 40%"],
  }],
  skills: ["Redis"],
  riskyClaims: [],
};

const FIRST_TURN = {
  id: "t-01",
  interviewerId: "interviewer-tech",
  question: "这个数字怎么测的？",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("BackendInterviewProvider", () => {
  it("maps the interview pipeline to backend endpoints", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse(PROFILE))
      .mockResolvedValueOnce(jsonResponse({
        requirements: [{ id: "req-1", text: "熟悉 Redis", match: "full", evidence: "使用 Redis 做缓存。" }],
      }))
      .mockResolvedValueOnce(jsonResponse({
        sessionId: "session-1",
        interviewers: [{
          id: "interviewer-tech",
          type: "tech",
          name: "张工",
          focus: "数字口径",
          patience: 70,
        }],
        firstTurn: FIRST_TURN,
      }))
      .mockResolvedValueOnce(jsonResponse({
        evaluation: {
          dimension: "professional",
          score: 3,
          tags: ["有回应"],
          shouldFollowUp: false,
          patienceDelta: -5,
        },
        interviewers: [{
          id: "interviewer-tech",
          type: "tech",
          name: "张工",
          focus: "数字口径",
          patience: 65,
        }],
      }));
    vi.stubGlobal("fetch", fetchMock);

    const provider = new BackendInterviewProvider();
    const profile = await provider.extractProfile("简历正文");
    const jd = await provider.matchJD(profile, "熟悉 Redis");
    const started = await provider.startInterview({
      profile,
      jdMatches: jd.requirements,
      types: ["tech"],
      pressure: "standard",
    });
    const answer = await provider.submitAnswer({
      sessionId: started.sessionId,
      turnId: started.firstTurn.id,
      answerText: "本地压测。",
    });

    expect(profile.basics.targetRole).toBe("后端开发工程师");
    expect(started.firstTurn.id).toBe("t-01");
    expect(answer.evaluation.score).toBe(3);
    expect(answer.nextTurn).toBeUndefined();
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/interview/profile",
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      4,
      "/api/interview/answer",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("keeps backend error codes for the UI", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({
      code: "E_SESSION_EXPIRED",
      message: "当前题目已变化或面试已结束",
      retryable: false,
    }, 409)));

    const provider = new BackendInterviewProvider();
    await expect(provider.submitAnswer({
      sessionId: "missing",
      turnId: "t-01",
      answerText: "回答",
    })).rejects.toMatchObject({
      code: "E_SESSION_EXPIRED",
      retryable: false,
    } satisfies Partial<ChamberError>);
  });

  it("reports an unreachable backend as a retryable request failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network down")));

    const provider = new BackendInterviewProvider();
    await expect(provider.extractProfile("简历")).rejects.toMatchObject({
      code: "E_LLM_REQUEST_FAILED",
      retryable: true,
    } satisfies Partial<ChamberError>);
  });
});
