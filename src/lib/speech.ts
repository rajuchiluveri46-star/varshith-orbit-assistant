/* Browser-native speech helpers (free, no API key). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRec = any;

export function getRecognition(): AnyRec | null {
  if (typeof window === "undefined") return null;
  const w = window as AnyRec;
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  return Ctor ? new Ctor() : null;
}

export const ttsSupported = () => typeof window !== "undefined" && "speechSynthesis" in window;

export function speak(text: string, opts: { rate: number; voiceURI?: string; onEnd?: () => void }) {
  if (!ttsSupported()) return false;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = opts.rate;
  const v = window.speechSynthesis.getVoices().find((x) => x.voiceURI === opts.voiceURI);
  if (v) u.voice = v;
  u.onend = () => opts.onEnd?.();
  u.onerror = () => opts.onEnd?.();
  window.speechSynthesis.speak(u);
  return true;
}

export function stopSpeaking() {
  if (ttsSupported()) window.speechSynthesis.cancel();
}
