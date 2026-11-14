import { describe, expect, it, vi } from "vitest";
import { ParaformerAsrProvider } from "../providers/asr/paraformer";

describe("ParaformerAsrProvider", () => {
  it("uploads audio, submits a task and downloads the transcript", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = vi.fn<typeof fetch>(async (url, init) => {
      const target = String(url);
      calls.push({ url: target, init });
      if (target.includes("/uploads?")) {
        return Response.json({
          data: {
            policy: "policy",
            signature: "signature",
            upload_dir: "dashscope-instant/test",
            upload_host: "https://oss.test",
            oss_access_key_id: "access-id",
            x_oss_object_acl: "private",
            x_oss_forbid_overwrite: "true",
          },
        });
      }
      if (target.startsWith("https://oss.test")) return new Response(null, { status: 200 });
      if (target.includes("/services/audio/asr/transcription")) {
        return Response.json({ output: { task_id: "task-1" } });
      }
      if (target.includes("/tasks/task-1")) {
        return Response.json({
          output: {
            task_status: "SUCCEEDED",
            results: [{
              subtask_status: "SUCCEEDED",
              transcription_url: "https://result.test/transcript.json",
            }],
          },
        });
      }
      if (target === "https://result.test/transcript.json") {
        return Response.json({ transcripts: [{ text: "你好" }, { text: "世界" }] });
      }
      throw new Error(`unexpected URL: ${target}`);
    });
    const provider = new ParaformerAsrProvider({
      apiKey: "asr-key",
      fetchImpl,
      pollIntervalMs: 0,
    });
    const result = await provider.transcribeAudio(
      new Blob(["audio"], { type: "audio/webm;codecs=opus" }),
    );
    expect(result.text).toBe("你好\n世界");
    expect(calls).toHaveLength(5);

    const upload = calls[1]!;
    const form = upload.init?.body as FormData;
    expect([...form.keys()].at(-1)).toBe("file");
    expect(String(form.get("key"))).toMatch(/\.webm$/);
    expect(new Headers(upload.init?.headers).has("Authorization")).toBe(false);

    const submission = calls[2]!;
    const headers = new Headers(submission.init?.headers);
    expect(headers.get("X-DashScope-Async")).toBe("enable");
    expect(headers.get("X-DashScope-OssResourceResolve")).toBe("enable");
    expect(JSON.parse(String(submission.init?.body)).input.file_urls[0]).toMatch(/^oss:\/\//);

    const transcriptDownload = calls[4]!;
    expect(new Headers(transcriptDownload.init?.headers).has("Authorization")).toBe(false);
  });

  it("rejects empty audio before making network requests", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const provider = new ParaformerAsrProvider({ apiKey: "key", fetchImpl });
    await expect(provider.transcribeAudio(new Blob())).rejects.toMatchObject({
      code: "E_ASR_FAIL",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
