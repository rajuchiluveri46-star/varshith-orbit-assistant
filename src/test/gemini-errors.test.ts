import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = {
      inputValidator: () => chain,
      handler: (handler: (input: unknown) => unknown) => handler,
    };
    return chain;
  },
}));

import { askGemini, getAIStatus } from "@/lib/gemini.functions";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("safe Gemini failures", () => {
  it("reads the configured key only in the server handler", async () => {
    vi.stubEnv("GOOGLE_API_KEY", "test-only-credential");
    expect(await getAIStatus()).toEqual({ configured: true, model: "gemini-3.1-flash-lite" });
  });

  it("uses only the pinned free-tier model through Google's generateContent endpoint", async () => {
    vi.stubEnv("GOOGLE_API_KEY", "test-only-credential");
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: "A real provider response" }] } }],
    })));
    vi.stubGlobal("fetch", fetchMock);
    const result = await askGemini({ data: { messages: [{ role: "user", content: "Hello" }] } });
    expect(result).toEqual({ ok: true, text: "A real provider response" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = fetchMock.mock.calls[0];
    if (!call) throw new Error("Expected a Gemini request");
    const [url, options] = call;
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent");
    expect(options?.method).toBe("POST");
    expect(new Headers(options?.headers).get("x-goog-api-key")).toBe("test-only-credential");
    if (typeof options?.body !== "string") throw new Error("Expected a JSON request body");
    const body = JSON.parse(options.body);
    expect(body.tools).toBeUndefined();
    expect(body.cachedContent).toBeUndefined();
    expect(body.generationConfig.maxOutputTokens).toBe(1024);
  });

  it.each([
    [400, "API key not valid", "bad_key"],
    [429, "quota exceeded", "quota"],
    [403, "permission denied", "denied"],
    [403, "billing required", "billing"],
    [404, "model not found", "model"],
  ])("handles status %s without exposing provider text", async (status, message, code) => {
    vi.stubEnv("GOOGLE_API_KEY", "test-only-credential");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message } }), { status }));
    vi.stubGlobal("fetch", fetchMock);
    const log = vi.spyOn(console, "error");
    const result = await askGemini({ data: { messages: [{ role: "user", content: "Hello" }] } });
    expect(result).toMatchObject({ ok: false, code });
    expect(JSON.stringify(result)).not.toContain("test-only-credential");
    expect(log).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns a safe network error without leaking thrown details", async () => {
    vi.stubEnv("GOOGLE_API_KEY", "test-only-credential");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("private transport details")));
    expect(await askGemini({ data: { messages: [{ role: "user", content: "Hello" }] } })).toMatchObject({ ok: false, code: "network" });
  });

  it("distinguishes the existing 30-second timeout without retrying", async () => {
    vi.stubEnv("GOOGLE_API_KEY", "test-only-credential");
    const fetchMock = vi.fn().mockRejectedValue(new DOMException("private details", "TimeoutError"));
    vi.stubGlobal("fetch", fetchMock);
    expect(await askGemini({ data: { messages: [{ role: "user", content: "Hello" }] } })).toMatchObject({ ok: false, code: "timeout" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("preserves the service status instead of disguising it as a generic outage", async () => {
    vi.stubEnv("GOOGLE_API_KEY", "test-only-credential");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 503 })));
    expect(await askGemini({ data: { messages: [{ role: "user", content: "Hello" }] } })).toMatchObject({ ok: false, code: "provider", error: expect.stringContaining("503") });
  });
});