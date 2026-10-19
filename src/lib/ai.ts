/**
 * AI "brain" connector for VARSHITH AI.
 *
 * Right now NO real AI model is connected. `askAI` throws an
 * AINotConnectedError so the UI can show an honest message.
 * To connect a model later, replace the body of `askAI` with a real call
 * (ideally through a server function so keys stay secret).
 */
export type ChatMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt: number;
};

export class AINotConnectedError extends Error {
  constructor() {
    super("No AI model is connected yet. Your message was received, but there is no brain to answer it.");
    this.name = "AINotConnectedError";
  }
}

export const AI_CONNECTED = false;

export async function askAI(_history: ChatMessage[]): Promise<string> {
  // Simulate network latency so loading states are visible, then be honest.
  await new Promise((r) => setTimeout(r, 600));
  throw new AINotConnectedError();
}
