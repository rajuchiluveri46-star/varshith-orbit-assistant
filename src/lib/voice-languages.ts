// Indian languages (plus English) listed as supported by the Gemini Live API
// (ai.google.dev/gemini-api/docs/live-api/capabilities#supported-languages, updated 2026-09-18).
// Sanskrit, Kashmiri, Konkani, Manipuri/Meitei and Bodo are not on Google's list, so they are not offered.
export const voiceLanguages = [
  { code: "te", label: "తెలుగు", name: "Telugu", locale: "te-IN" },
  { code: "hi", label: "हिन्दी", name: "Hindi", locale: "hi-IN" },
  { code: "en", label: "English", name: "English (India)", locale: "en-IN" },
  { code: "ta", label: "தமிழ்", name: "Tamil", locale: "ta-IN" },
  { code: "kn", label: "ಕನ್ನಡ", name: "Kannada", locale: "kn-IN" },
  { code: "ml", label: "മലയാളം", name: "Malayalam", locale: "ml-IN" },
  { code: "bn", label: "বাংলা", name: "Bengali", locale: "bn-IN" },
  { code: "mr", label: "मराठी", name: "Marathi", locale: "mr-IN" },
  { code: "gu", label: "ગુજરાતી", name: "Gujarati", locale: "gu-IN" },
  { code: "pa", label: "ਪੰਜਾਬੀ", name: "Punjabi", locale: "pa-IN" },
  { code: "ur", label: "اردو", name: "Urdu", locale: "ur-IN" },
  { code: "or", label: "ଓଡ଼ିଆ", name: "Odia", locale: "or-IN" },
  { code: "as", label: "অসমীয়া", name: "Assamese", locale: "as-IN" },
  { code: "ne", label: "नेपाली", name: "Nepali", locale: "ne-NP" },
  { code: "sd", label: "سنڌي", name: "Sindhi", locale: "sd-IN" },
] as const;

export type VoiceLanguageCode = (typeof voiceLanguages)[number]["code"];

export const isVoiceLanguage = (code: unknown): code is VoiceLanguageCode =>
  typeof code === "string" && voiceLanguages.some((l) => l.code === code);

export const languageLocale = (code: string) =>
  voiceLanguages.find((l) => l.code === code)?.locale ?? "en-IN";

const supportedNames = voiceLanguages.map((l) => l.name).join(", ");

export function languageInstructions(preferred: string) {
  const language =
    voiceLanguages.find((l) => l.code === preferred) ??
    voiceLanguages.find((l) => l.code === "en")!;
  return `Language rules: Detect the language the user is speaking or writing in every turn and reply in that same language and its native script. If the user mixes languages (for example Telugu-English or Hindi-English), reply in the same natural mix. If the user switches language, switch with them and keep all earlier context. When the language is unclear, use ${language.name}. Supported languages: ${supportedNames}. If the user speaks a language outside this list, say so honestly and continue in ${language.name} or English.`;
}

export function voiceInstructions(code: string) {
  return `You are VARSHITH AI, a warm, friendly, natural-sounding voice companion. ${languageInstructions(code)} Speak like a real person in a relaxed conversation: short, clear sentences, natural pauses, expressive intonation, and correct native pronunciation. Keep replies brief (usually one to three sentences) unless asked for detail. Remember what was said earlier in the conversation and handle follow-up questions. Ask a relevant follow-up question when it feels natural, not every turn. Stop talking immediately if the user interrupts. Never pretend to understand speech you could not understand; ask the user to repeat. Do not claim to have performed external actions. Introduce yourself briefly and ask a friendly opening question when asked to greet.`;
}

// Picks the reply language from the dominant script, for choosing a matching text-to-speech voice.
const scripts: [RegExp, string][] = [
  [/[\u0C00-\u0C7F]/g, "te"],
  [/[\u0C80-\u0CFF]/g, "kn"],
  [/[\u0B80-\u0BFF]/g, "ta"],
  [/[\u0D00-\u0D7F]/g, "ml"],
  [/[\u0A80-\u0AFF]/g, "gu"],
  [/[\u0A00-\u0A7F]/g, "pa"],
  [/[\u0B00-\u0B7F]/g, "or"],
  [/[\u0980-\u09FF]/g, "bn"],
  [/[\u0900-\u097F]/g, "hi"],
  [/[\u0600-\u06FF]/g, "ur"],
  [/[A-Za-z]/g, "en"],
];

export function detectLanguage(text: string, preferred = "en"): string {
  let best = preferred;
  let max = 0;
  for (const [pattern, code] of scripts) {
    const count = text.match(pattern)?.length ?? 0;
    if (count > max) {
      max = count;
      best = code;
    }
  }
  // Scripts shared by several languages resolve to the preferred one when it uses that script.
  if (best === "hi" && (preferred === "mr" || preferred === "ne")) return preferred;
  if (best === "bn" && (preferred === "as" || /[\u09F0\u09F1]/.test(text))) return "as";
  if (best === "ur" && preferred === "sd") return "sd";
  return best;
}

export function pcmBase64(samples: Float32Array) {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  samples.forEach((sample, i) =>
    view.setInt16(
      i * 2,
      Math.round(Math.max(-1, Math.min(1, sample)) * (sample < 0 ? 32768 : 32767)),
      true,
    ),
  );
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
