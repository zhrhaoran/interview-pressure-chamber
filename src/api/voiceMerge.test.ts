import { afterEach, describe, expect, it, vi } from "vitest";
import { mergeVoiceTranscript, transcribeAudio } from "./voice";

describe("mergeVoiceTranscript", () => {
  it("does not duplicate the same transcript", () => {
    const answer = "我用 JMeter 起了 50 个线程持续打了 60 秒，本地环境跑的。";
    expect(mergeVoiceTranscript(answer, answer)).toBe(answer);
    expect(mergeVoiceTranscript(`${answer} ${answer}`, answer)).toBe(
      `${answer} ${answer}`,
    );
  });

  it("appends new speech to an existing draft", () => {
    expect(mergeVoiceTranscript("已经输入的内容", "语音补充")).toBe(
      "已经输入的内容 语音补充",
    );
  });

  it("uses the transcript as-is when the draft is empty", () => {
    expect(mergeVoiceTranscript("   ", " 语音回答 ")).toBe("语音回答");
    expect(mergeVoiceTranscript("已有内容", "   ")).toBe("已有内容");
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("transcribeAudio", () => {
  it("uses the real local backend transcript instead of a scripted demo answer", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify({ text: "这是刚才录到的真实回答" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await transcribeAudio(
      new Blob(["x".repeat(2048)], { type: "audio/webm" }),
      "",
    );

    expect(result.text).toBe("这是刚才录到的真实回答");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/api/speech/stt");
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBeInstanceOf(FormData);
  });
});
