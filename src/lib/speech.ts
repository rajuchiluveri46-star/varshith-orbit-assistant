/* Browser-native speech helpers (free, no API key). */
import { detectLanguage, languageLocale } from "./voice-languages";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRec = any;

export function getRecognition(): AnyRec | null {
  if (typeof window === "undefined") return null;
  const w = window as AnyRec;
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  return Ctor ? new Ctor() : null;
}

export const ttsSupported = () => typeof window !== "undefined" && "speechSynthesis" in window;

export function speak(
  text: string,
  opts: { rate: number; voiceURI?: string; language?: string; onEnd?: () => void },
) {
  if (!ttsSupported()) return false;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = opts.rate;
  const code = detectLanguage(text, opts.language);
  u.lang = languageLocale(code);
  const voices = window.speechSynthesis.getVoices();
  const matches = (x: SpeechSynthesisVoice) =>
    x.lang.toLowerCase().replace("_", "-").startsWith(code);
  const chosen = voices.find((x) => x.voiceURI === opts.voiceURI);
  // A chosen voice is kept only if it speaks the reply's language; otherwise use a matching installed voice.
  const v =
    chosen && matches(chosen)
      ? chosen
      : (voices.find((x) => x.lang.replace("_", "-") === u.lang) ?? voices.find(matches) ?? chosen);
  if (v) u.voice = v;
  u.onend = () => opts.onEnd?.();
  u.onerror = () => opts.onEnd?.();
  window.speechSynthesis.speak(u);
  return true;
}

export function stopSpeaking() {
  if (ttsSupported()) window.speechSynthesis.cancel();
}
