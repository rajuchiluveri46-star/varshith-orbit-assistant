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
};

export class AINotConnectedError extends Error {
  constructor(msg = "No AI model is connected yet.") {
    super(msg);
    this.name = "AINotConnectedError";
  }
}

export async function askAI(history: ChatMessage[]): Promise<string> {
  const messages = history
    .filter((m) => m.role !== "system")
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));
  const r = await askGemini({ data: { messages } });
  if (r.ok) return r.text;
  if (r.code === "not_configured") throw new AINotConnectedError(r.error);
  throw new Error(r.error);
}
