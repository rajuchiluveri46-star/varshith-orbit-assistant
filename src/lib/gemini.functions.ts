import { createServerFn } from "@tanstack/react-start";

// Pinned stable model: listed by this key and free input/output on Google's
// standard free tier (verified 2026-10-19). Never fall back to another model.
const MODEL = "gemini-3.1-flash-lite";

type Msg = { role: "user" | "assistant"; content: string; media?: { mimeType: string; data: string } };
export type GeminiResult = { ok: true; text: string } | { ok: false; code: string; error: string };

export const getAIStatus = createServerFn({ method: "GET" }).handler(async () => ({
  configured: !!process.env["GOOGLE_API_KEY"],
  model: MODEL,
}));

export const askGemini = createServerFn({ method: "POST" })
  .inputValidator((d: { messages: Msg[] }) => {
    if (!Array.isArray(d?.messages) || d.messages.length === 0) throw new Error("No messages");
    const messages = d.messages.slice(-30).map((m) => {
      if (!m || !["user", "assistant"].includes(m.role) || typeof m.content !== "string") throw new Error("Invalid message");
      if (!m.media) return { role: m.role, content: m.content.slice(0, 8000) };
      const imageTypes = ["image/jpeg", "image/png", "image/webp"];
      const videoTypes = ["video/mp4", "video/webm", "video/quicktime"];
      if (m.role !== "user" || ![...imageTypes, ...videoTypes].includes(m.media.mimeType)) throw new Error("Unsupported attachment type");
      if (typeof m.media.data !== "string" || m.media.data.length > 11_200_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(m.media.data)) throw new Error("Invalid or oversized attachment");
      return { role: m.role, content: m.content.slice(0, 8000), media: { mimeType: m.media.mimeType, data: m.media.data } };
    });
    if (messages.some((m, index) => m.media && index !== messages.length - 1)) throw new Error("Attachments must be on the latest message");
    return { messages };
  })
  .handler(async ({ data }): Promise<GeminiResult> => {
    const key = process.env["GOOGLE_API_KEY"];
    if (!key) return { ok: false, code: "not_configured", error: "No Gemini API key is set yet. Add GOOGLE_API_KEY in Secrets." };

    let timedOut = false;
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.timeout(30000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: "You are VARSHITH AI, a thoughtful multilingual personal assistant. Detect the language of each user's message and reply naturally in that same language whenever possible. Use the conversation history for context. When an image or video is attached, carefully analyze its visible contents, including objects, readable text, documents, and scenes; distinguish observations from uncertainty. Be concise, warm, and honest." }] },
          generationConfig: { maxOutputTokens: 1024 },
          contents: data.messages.map((m) => ({
            role: m.role === "assistant" ? "model" : "user",
            parts: [
              { text: m.content },
              ...(m.media ? [{ inline_data: { mime_type: m.media.mimeType, data: m.media.data } }] : []),
            ],
          })),
        }),
      },
    ).catch((error: unknown) => {
      const name = typeof error === "object" && error !== null && "name" in error ? error.name : "";
      timedOut = name === "TimeoutError" || name === "AbortError";
      return null;
    });

    if (!res) return timedOut
      ? { ok: false, code: "timeout", error: "Google Gemini did not respond within 30 seconds. No automatic retry was made; send a new message to try again." }
      : { ok: false, code: "network", error: "The server could not connect to Google Gemini. No automatic retry was made; please try again later." };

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
      if (res.status === 400) return { ok: false, code: "request", error: "Google rejected the chat request format. Please start a new chat; if it persists, the connection needs configuration repair." };
      return { ok: false, code: "provider", error: `Google Gemini returned service error ${res.status}. No automatic retry was made; please try again later.` };
    }

    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim();
    if (!text) return { ok: false, code: "empty", error: "Gemini returned no answer or declined this request. This request has stopped." };
    return { ok: true, text };
  });

// Native audio has its own pinned model. Text chat remains unchanged.
export const getVoiceCredential = createServerFn({ method: "POST" })
  .inputValidator((data: { language: string }) => {
    if (typeof data?.language !== "string") throw new Error("Select a language");
    return { language: data.language };
  })
  .handler(async ({ data }) => {
    const key = process.env["GOOGLE_API_KEY"];
    if (!key) return { ok: false as const, error: "Add GOOGLE_API_KEY securely in Project Settings → Secrets." };
    const { voiceInstructions } = await import("./voice-languages");
    const instructions = voiceInstructions(data.language);
    const { GoogleGenAI, Modality } = await import("@google/genai");
    try {
      const ai = new GoogleGenAI({ apiKey: key, httpOptions: { apiVersion: "v1beta" } });
      const token = await ai.authTokens.create({ config: {
        uses: 1,
        expireTime: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(Date.now() + 60 * 1000).toISOString(),
        liveConnectConstraints: { model: "gemini-3.8-live", config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: instructions,
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } },
          inputAudioTranscription: {}, outputAudioTranscription: {},
          realtimeInputConfig: { automaticActivityDetection: { disabled: true } },
        } },
      } });
      if (!token.name) return { ok: false as const, error: "Google did not issue a voice credential. No call was started." };
      return { ok: true as const, token: token.name, model: "gemini-3.8-live" };
    } catch (error: unknown) {
      const status = typeof error === "object" && error !== null && "status" in error ? Number(error.status) : 0;
      const errors: Record<number, string> = {
        400: "Google rejected the voice configuration. No call was started.",
        401: "Your Google key is invalid. Replace GOOGLE_API_KEY securely in Project Settings → Secrets.",
        403: "Google denied voice access. Check Gemini API permissions and free-tier eligibility in Google AI Studio. No billing was enabled.",
        404: "The selected Gemini Live model is unavailable. No alternative or paid model was selected.",
        429: "Google's free voice quota is exhausted or unavailable. Wait for its reset; no paid fallback was used.",
      };
      return { ok: false as const, error: errors[status] ?? "Could not establish a secure Google voice session. Please try again later." };
    }
  });
