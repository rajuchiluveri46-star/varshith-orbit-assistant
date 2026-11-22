/**
 * AI "brain" connector for VARSHITH AI — powered by Google Gemini (free tier)
 * through a secure server function. The API key never reaches the browser.
 */
import { askGemini } from "./gemini.functions";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt: number;
  /** Data URL of a picked photo, shown as a preview inside the chat bubble. */
  image?: string;
};

export class AINotConnectedError extends Error {
  constructor(msg = "No AI model is connected yet.") {
    super(msg);
    this.name = "AINotConnectedError";
  }
}

export class AIRequestError extends Error {}

export function getAIErrorMessage(error: unknown): string {
  if (error instanceof AINotConnectedError || error instanceof AIRequestError) return error.message;
  return "Could not connect to the AI service. Check your connection and try again.";
}

export async function askAI(history: ChatMessage[], media?: { mimeType: string; data: string }): Promise<string> {
  const messages = history
    .filter((m) => m.role !== "system")
    .map((m, index) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
      ...(media && index === history.length - 1 && m.role === "user" ? { media } : {}),
    }));
  const r = await askGemini({ data: { messages } });
  if (r.ok) return r.text;
  if (r.code === "not_configured") throw new AINotConnectedError(r.error);
  throw new AIRequestError(r.error);
}
