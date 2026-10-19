import { describe, expect, it } from "vitest";
import { AIRequestError, getAIErrorMessage } from "@/lib/ai";

describe("AI chat errors", () => {
  it("shows the safe Gemini error", () => {
    expect(getAIErrorMessage(new AIRequestError("Gemini quota exhausted."))).toBe("Gemini quota exhausted.");
  });

  it("hides unknown internal errors", () => {
    expect(getAIErrorMessage(new Error("raw provider details"))).toBe("Could not connect to the AI service. Check your connection and try again.");
  });
});