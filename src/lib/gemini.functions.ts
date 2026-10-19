import { createServerFn } from "@tanstack/react-start";

// Pinned stable model: listed by this key and free input/output on Google's
// standard free tier (verified 2026-10-19). Never fall back to another model.
const MODEL = "gemini-3.1-flash-lite";

type Msg = { role: "user" | "assistant"; content: string };
export type GeminiResult = { ok: true; text: string } | { ok: false; code: string; error: string };

export const getAIStatus = createServerFn({ method: "GET" }).handler(async () => ({
  configured: !!process.env["GOOGLE_API_KEY"],
  model: MODEL,
}));

export const askGemini = createServerFn({ method: "POST" })
  .inputValidator((d: { messages: Msg[] }) => {
    if (!Array.isArray(d?.messages) || d.messages.length === 0) throw new Error("No messages");
    return { messages: d.messages.slice(-30).map((m) => ({ role: m.role, content: String(m.content).slice(0, 8000) })) };
  })
  .handler(async ({ data }): Promise<GeminiResult> => {
    const key = process.env["GOOGLE_API_KEY"];
    if (!key) return { ok: false, code: "not_configured", error: "No Gemini API key is set yet. Add GOOGLE_API_KEY in Secrets." };

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.timeout(30000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: "You are VARSHITH AI, a helpful, concise personal assistant." }] },
          generationConfig: { maxOutputTokens: 1024 },
          contents: data.messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
        }),
      },
    ).catch(() => null);

    if (!res) return { ok: false, code: "network", error: "Could not reach Google Gemini. Check your connection and try again." };

    const json = (await res.json().catch(() => ({}))) as {
      error?: { message?: string; status?: string; details?: { reason?: string }[] };
      candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
    };

    if (!res.ok) {
      // Provider payloads can contain credentials: never log or return them.
      const msg = json.error?.message ?? "";
      const reasons = json.error?.details?.map((d) => d.reason ?? "").join(" ") ?? "";
      if (/billing/i.test(msg)) return { ok: false, code: "billing", error: "Google requires billing for this request. The connection has stopped; no billing or paid fallback was enabled." };
      if (/API_KEY_(INVALID|EXPIRED)/i.test(reasons) || /API key.*(invalid|expired|not valid)/i.test(msg) || (res.status === 400 && /API key/i.test(msg)) || res.status === 401) return { ok: false, code: "bad_key", error: "Your Gemini API key is invalid or expired. Replace GOOGLE_API_KEY securely in Project Settings → Secrets with a valid key from Google AI Studio." };
      if (res.status === 429) return { ok: false, code: "quota", error: "Gemini's free quota is exhausted or unavailable. Try again after your quota resets, or check your free-tier limits in Google AI Studio. No paid fallback was used." };
      if (res.status === 403) return { ok: false, code: "denied", error: "Google denied permission. Check that the Gemini API is enabled, your key allows it, and the free tier is available in your region. No billing was enabled." };
      if (res.status === 404) return { ok: false, code: "model", error: "This Gemini model is unavailable for your project. The connection has stopped; no paid model was selected." };
      return { ok: false, code: "provider", error: "Google Gemini is temporarily unavailable. Please try again later." };
    }

    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim();
    if (!text) return { ok: false, code: "empty", error: "Gemini returned no answer. Try rephrasing your message." };
    return { ok: true, text };
  });
