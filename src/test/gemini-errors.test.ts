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
    expect(await getAIStatus()).toEqual({ configured: true, model: "gemini-2.5-flash" });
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
});