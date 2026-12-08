import { describe, expect, it, vi } from "vitest";
import { GeminiProvider, GeminiProviderError, mapGeminiProviderError } from "./gemini-provider";

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("Gemini provider adapter", () => {
  it("sends only conversation text and key in a header and validates JSON output", async () => {
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      void input;
      void init;
      return response({ candidates: [{ content: { parts: [{ text: '{"intent":"itinerary","message":"Try two days in Jaipur.","artifact":null}' }] } }] });
    });
    const provider = new GeminiProvider({ apiKey: "test-secret", model: "test-model", fetcher });
    await expect(provider.generate([{ role: "user", text: "Plan Jaipur" }])).resolves.toEqual({ intent: "itinerary", message: "Try two days in Jaipur.", artifact: null });
    const [url, init] = fetcher.mock.calls[0];
    expect(init).toBeDefined();
    if (!init) throw new Error("Provider request was not captured.");
    expect(url).not.toContain("test-secret");
    expect(new Headers(init.headers).get("x-goog-api-key")).toBe("test-secret");
    const body = JSON.parse(String(init.body));
    expect(JSON.stringify(body)).not.toContain("test-secret");
    expect(body.tools).toBeUndefined();
    expect(body.generationConfig.responseMimeType).toBe("application/json");
  });

  it("rejects malformed provider payloads without exposing raw content", async () => {
    const provider = new GeminiProvider({ apiKey: "key", model: "model", fetcher: vi.fn(async () => response({ candidates: [{ content: { parts: [{ text: "not json" }] } }] })) });
    await expect(provider.generate([{ role: "user", text: "travel" }])).rejects.toMatchObject({ kind: "invalid_response" });
  });

  it("enables server-side Google Search and extracts only provider grounding citations", async () => {
    const fetcher = vi.fn<typeof fetch>(async (_input, _init) => { void _input; void _init; return response({ candidates: [{
      content: { parts: [{ text: "The provider summary mentions https://made-up.invalid, but that is not a citation." }] },
      groundingMetadata: { groundingChunks: [
        { web: { uri: "https://tourism.example.org/jaipur", title: "Official Jaipur visitor guide" } },
        { web: { uri: "http://unsafe.example.org", title: "Unsafe link" } },
      ] },
    }] }); });
    const provider = new GeminiProvider({ apiKey: "test-secret", model: "test-model", fetcher });
    const result = await provider.research([{ role: "user", text: "Find visitor information for Jaipur" }]);
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0]).toMatchObject({ id: "source-1", title: "Official Jaipur visitor guide", url: "https://tourism.example.org/jaipur" });
    expect(result.sources[0].retrievedAt).toMatch(/^\d{4}-\d\d-\d\dT/);
    const [, init] = fetcher.mock.calls[0];
    expect(JSON.parse(String(init?.body)).tools).toEqual([{ googleSearch: {} }]);
  });

  it("maps missing configuration, provider throttling and failures to safe errors", async () => {
    await expect(new GeminiProvider({ apiKey: "", model: "" }).generate([])).rejects.toMatchObject({ kind: "not_configured" });
    const throttled = new GeminiProvider({ apiKey: "key", model: "model", fetcher: vi.fn(async () => response({}, 429)) });
    await expect(throttled.generate([])).rejects.toMatchObject({ kind: "rate_limited" });
    const unavailable = new GeminiProvider({ apiKey: "key", model: "model", fetcher: vi.fn(async () => response({ secret: "hidden" }, 500)) });
    try { await unavailable.generate([]); } catch (error) {
      expect(error).toBeInstanceOf(GeminiProviderError);
      expect((error as Error).message).not.toContain("hidden");
    }
  });

  it("maps provider errors to safe Edge Function HTTP statuses", () => {
    expect(mapGeminiProviderError(new GeminiProviderError("not_configured"))?.status).toBe(503);
    expect(mapGeminiProviderError(new GeminiProviderError("rate_limited"))?.status).toBe(429);
    expect(mapGeminiProviderError(new GeminiProviderError("timeout"))).toMatchObject({ status: 504, code: "provider_timeout" });
    expect(mapGeminiProviderError(new GeminiProviderError("invalid_response"))?.status).toBe(502);
    expect(mapGeminiProviderError(new Error("unrelated"))).toBeNull();
  });

  it("uses an abort timeout for provider requests", async () => {
    const controller = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    const fetcher = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("timeout", "TimeoutError")));
    }));
    const provider = new GeminiProvider({ apiKey: "key", model: "model", timeoutMs: 1, fetcher });
    const pending = provider.generate([]);
    await Promise.resolve();
    controller.abort();
    await expect(pending).rejects.toMatchObject({ kind: "timeout" });
  });
});
