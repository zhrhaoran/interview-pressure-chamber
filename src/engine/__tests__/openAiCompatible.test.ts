import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { OpenAiCompatibleClient } from "../providers/openAiCompatible";

function llmResponse(content: string, status = 200): Response {
  return new Response(
    JSON.stringify({ choices: [{ message: { content } }] }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

describe("OpenAiCompatibleClient", () => {
  it("retries malformed JSON once and parses a valid response", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(llmResponse("not-json"))
      .mockResolvedValueOnce(llmResponse(JSON.stringify({ ok: true })));
    const client = new OpenAiCompatibleClient({
      baseUrl: "https://llm.test/v1",
      fetchImpl,
    });
    const result = await client.completeJson({
      operation: "extractProfile",
      apiKey: "test-key",
      messages: [{ role: "user", content: "resume" }],
      temperature: 0.2,
      schema: z.object({ ok: z.boolean() }),
    });
    expect(result.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const [, init] = fetchImpl.mock.calls[0]!;
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer test-key");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      model: "qwen-plus",
      response_format: { type: "json_object" },
      stream: false,
    });
  });

  it("maps authentication and rate-limit errors", async () => {
    for (const [status, code] of [[401, "E_API_KEY_MISSING"], [429, "E_RATE_LIMIT"]] as const) {
      const client = new OpenAiCompatibleClient({
        fetchImpl: vi.fn<typeof fetch>().mockResolvedValue(llmResponse("{}", status)),
      });
      await expect(
        client.completeJson({
          operation: "extractProfile",
          apiKey: "bad-key",
          messages: [],
          temperature: 0.2,
          schema: z.object({}),
        }),
      ).rejects.toMatchObject({ code });
    }
  });

  it("maps an aborted request to a timeout", async () => {
    const fetchImpl = vi.fn<typeof fetch>((_url, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("aborted", "AbortError"));
        });
      });
    });
    const client = new OpenAiCompatibleClient({ fetchImpl, timeoutMs: 5 });
    await expect(
      client.completeJson({
        operation: "extractProfile",
        apiKey: "test-key",
        messages: [],
        temperature: 0.2,
        schema: z.object({}),
      }),
    ).rejects.toMatchObject({ code: "E_LLM_TIMEOUT" });
  });
});
