import { createServerFn } from "@tanstack/react-start";

// Free-tier Gemini model. Change here if Google retires it.
const MODEL = "gemini-2.5-flash";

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
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: "You are VARSHITH AI, a helpful, concise personal assistant." }] },
          contents: data.messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
        }),
      },
    ).catch(() => null);

    if (!res) return { ok: false, code: "network", error: "Could not reach Google Gemini. Check your connection and try again." };

    const json = (await res.json().catch(() => ({}))) as {
      error?: { message?: string; status?: string };
      candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
    };

    if (!res.ok) {
      console.error("Gemini error", res.status, json.error?.message);
      const msg = json.error?.message ?? "";
      if (res.status === 429) return { ok: false, code: "quota", error: "Gemini free-tier limit reached. Wait a minute (or until tomorrow for the daily limit) and try again. No billing was enabled." };
      if (res.status === 400 && /API key/i.test(msg)) return { ok: false, code: "bad_key", error: "Your Gemini API key was rejected. Please re-enter a valid key from Google AI Studio." };
      if (res.status === 403) return { ok: false, code: "denied", error: "Google denied access for this key (the free tier may not be available in your region or project). No billing was enabled." };
      if (/billing/i.test(msg)) return { ok: false, code: "billing", error: "Google says this request needs billing. VARSHITH AI will not enable billing — stopping here." };
      return { ok: false, code: "provider", error: `Gemini error (${res.status}). Please try again later.` };
    }

    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim();
    if (!text) return { ok: false, code: "empty", error: `Gemini returned no answer${json.candidates?.[0]?.finishReason ? ` (${json.candidates[0].finishReason})` : ""}.` };
    return { ok: true, text };
  });
