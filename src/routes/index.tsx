import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Volume2, VolumeX, Send, Trash2, Settings, X, AlertTriangle, Loader2, Info } from "lucide-react";
import { askAI, getAIErrorMessage, type ChatMessage } from "@/lib/ai";
import { getAIStatus } from "@/lib/gemini.functions";
import { getRecognition, speak, stopSpeaking, ttsSupported } from "@/lib/speech";
import { AboutCreator } from "@/components/AboutCreator";
import { useGeminiVoice, type VoiceTurn } from "@/hooks/use-gemini-voice";
import { isVoiceLanguage, languageLocale, voiceLanguages } from "@/lib/voice-languages";

const PREFS_KEY = "varshith-voice-prefs";
type VoiceMode = "live" | "dictation";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "VARSHITH AI — Your Personal AI Assistant" },
      { name: "description", content: "A futuristic JARVIS-style personal AI assistant with voice input and speech." },
      { property: "og:title", content: "VARSHITH AI" },
      { property: "og:description", content: "Your Personal AI Assistant — futuristic voice and chat interface." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Home,
});

const uid = () => Math.random().toString(36).slice(2);
const SESSION_KEY = "varshith-chat";

function Core({ state }: { state: "idle" | "thinking" | "listening" | "speaking" }) {
  const active = state !== "idle";
  return (
    <div className="relative mx-auto size-28 sm:size-36">
      <div className="absolute inset-0 rounded-full border-2 border-dashed border-primary/60 animate-spin-slow" />
      <div className="absolute inset-3 rounded-full border border-glow/70 border-t-transparent animate-spin-rev" />
      <div className="absolute inset-6 rounded-full border-2 border-primary/40 border-b-transparent animate-spin-slow" />
      <div
        className={`absolute inset-9 rounded-full bg-primary neon-box ${active ? "animate-core-fast" : "animate-core"}`}
        style={{ background: "radial-gradient(circle, var(--foreground), var(--primary) 45%, var(--glow))" }}
      />
    </div>
  );
}

function Home() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [rate, setRate] = useState(1);
  const [voiceURI, setVoiceURI] = useState("");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const recRef = useRef<ReturnType<typeof getRecognition>>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const [aiReady, setAiReady] = useState<boolean | null>(null);
  const AI_CONNECTED = aiReady === true;
  useEffect(() => { getAIStatus().then((s) => setAiReady(s.configured)).catch(() => setAiReady(false)); }, []);
  const [language, setLanguage] = useState("te");
  const [voiceMode, setVoiceMode] = useState<VoiceMode>("live");
  const live = useGeminiVoice({
    language,
    onTurn: (turn: VoiceTurn) => setMessages((m) => [...m, { id: uid(), role: turn.role, content: turn.text, createdAt: Date.now() }]),
  });
  useEffect(() => {
    if (live.error) setMessages((m) => [...m, { id: uid(), role: "system", content: live.error!, createdAt: Date.now() }]);
  }, [live.error]);

  // Restore session history (current browser session only)
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (raw) setMessages(JSON.parse(raw));
      const prefs = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}");
      if (isVoiceLanguage(prefs.language)) setLanguage(prefs.language);
      if (prefs.voiceMode === "live" || prefs.voiceMode === "dictation") setVoiceMode(prefs.voiceMode);
    } catch { /* ignore */ }
    if (ttsSupported()) {
      const load = () => setVoices(window.speechSynthesis.getVoices());
      load();
      window.speechSynthesis.onvoiceschanged = load;
    }
  }, []);

  useEffect(() => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(messages));
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const flash = (m: string) => { setNotice(m); setTimeout(() => setNotice(null), 4000); };

  const say = (text: string) => {
    if (!ttsSupported()) return flash("Text-to-speech isn't supported in this browser.");
    setSpeaking(true);
    speak(text, { rate, voiceURI, language, onEnd: () => setSpeaking(false) });
  };

  const savePrefs = (next: { language?: string; voiceMode?: VoiceMode }) => {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify({ language, voiceMode, ...next })); } catch { /* ignore */ }
  };

  async function send(text = input) {
    const content = text.trim();
    if (!content || loading) return;
    if (live.active && live.state !== "connecting") { live.sendText(content); setInput(""); return; }
    const userMsg: ChatMessage = { id: uid(), role: "user", content, createdAt: Date.now() };
    const history = [...messages, userMsg];
    setMessages(history);
    setInput("");
    setLoading(true);
    try {
      const reply = await askAI(history, language);
      setMessages((m) => [...m, { id: uid(), role: "assistant", content: reply, createdAt: Date.now() }]);
      if (autoSpeak) say(reply);
    } catch (e) {
      const msg = getAIErrorMessage(e);
      setMessages((m) => [...m, { id: uid(), role: "system", content: msg, createdAt: Date.now() }]);
    } finally {
      setLoading(false);
    }
  }

  function toggleMic() {
    if (live.active) { live.end(); return; }
    if (listening) { recRef.current?.stop(); return; }
    if (voiceMode === "live" && AI_CONNECTED) {
      stopSpeaking(); setSpeaking(false);
      const history = messages
        .filter((m) => m.role !== "system")
        .map((m) => ({ role: m.role as VoiceTurn["role"], text: m.content }));
      void live.start(history);
      return;
    }
    const rec = getRecognition();
    if (!rec) return flash("Voice input isn't supported here. Try Chrome on Android.");
    rec.lang = languageLocale(language);
    rec.interimResults = true;
    rec.onresult = (ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => {
      setInput(Array.from(ev.results).map((r) => r[0].transcript).join(""));
    };
    rec.onerror = (ev: { error: string }) =>
      flash(ev.error === "not-allowed" ? "Microphone permission was denied." : `Mic error: ${ev.error}`);
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  function toggleSpeaker() {
    if (speaking) { stopSpeaking(); setSpeaking(false); return; }
    const last = [...messages].reverse().find((m) => m.role !== "user");
    if (!last) return flash("Nothing to read aloud yet.");
    say(last.content);
  }

  function clearChat() {
    stopSpeaking();
    live.end();
    setMessages([]);
    sessionStorage.removeItem(SESSION_KEY);
  }

  const liveCore = live.state === "connecting" ? "thinking" : live.state === "paused" ? "idle" : live.state;
  const coreState = live.active ? liveCore : loading ? "thinking" : listening ? "listening" : speaking ? "speaking" : "idle";
  const micOn = listening || live.active;
  const iconBtn = "grid size-11 shrink-0 place-items-center rounded-full glass text-primary transition hover:neon-box active:scale-95";

  return (
    <div className="mx-auto flex h-[100dvh] max-w-2xl flex-col px-3 pb-[max(env(safe-area-inset-bottom),12px)] pt-3">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button onClick={clearChat} aria-label="Clear chat" className={iconBtn}><Trash2 className="size-5" /></button>
          <button onClick={() => setShowAbout(true)} aria-label="About the creator" className={iconBtn}><Info className="size-5" /></button>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold tracking-widest glass ${AI_CONNECTED ? "text-primary" : "text-warning"}`}>
          {aiReady === null ? "● CHECKING…" : AI_CONNECTED ? "● GEMINI ONLINE" : "● AI NOT CONNECTED"}
        </span>
        <button onClick={() => setShowSettings(true)} aria-label="Settings" className={iconBtn}><Settings className="size-5" /></button>
      </header>

      <section className="py-4 text-center">
        <Core state={coreState} />
        <h1 className="mt-4 font-display text-3xl font-black tracking-[0.2em] neon-text sm:text-4xl">VARSHITH AI</h1>
        <p className="mt-1 text-sm tracking-widest text-muted-foreground uppercase">Your Personal AI Assistant</p>
        <p className="mt-1 h-4 text-xs text-primary/80">
          {live.state === "connecting" ? "Connecting…" : coreState === "thinking" ? "Processing…" : coreState === "listening" ? "Listening…" : coreState === "speaking" ? "Speaking…" : ""}
        </p>
      </section>

      <main className="glass flex-1 space-y-3 overflow-y-auto rounded-2xl p-3">
        {messages.length === 0 && !live.caption && (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-muted-foreground">
            <AlertTriangle className="size-6 text-warning" />
            <p className="max-w-xs text-sm">{AI_CONNECTED ? "Gemini is connected. Ask me anything." : "Interface ready. No AI model is connected yet, so replies will not be generated until one is added."}</p>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`flex animate-msg ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2 text-base leading-snug ${
                m.role === "user"
                  ? "rounded-br-sm bg-primary text-primary-foreground neon-box"
                  : m.role === "system"
                    ? "rounded-bl-sm border border-warning/50 bg-muted text-warning"
                    : "rounded-bl-sm border border-primary/40 bg-muted"
              }`}
            >
              {m.role === "system" && <span className="mb-1 block text-xs font-bold tracking-widest">SYSTEM NOTICE</span>}
              {m.content}
            </div>
          </div>
        ))}
        {live.caption && (
          <div className={`flex ${live.caption.role === "user" ? "justify-end" : "justify-start"}`} aria-live="polite">
            <div className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2 text-base leading-snug opacity-70 ${
              live.caption.role === "user" ? "rounded-br-sm bg-primary text-primary-foreground neon-box" : "rounded-bl-sm border border-primary/40 bg-muted"
            }`}>
              {live.caption.text}
            </div>
          </div>
        )}
        {loading && (
          <div className="flex items-center gap-2 text-sm text-primary"><Loader2 className="size-4 animate-spin" /> Thinking…</div>
        )}
        <div ref={endRef} />
      </main>

      {notice && <p role="alert" className="mt-2 rounded-lg border border-destructive/50 bg-muted px-3 py-2 text-sm text-destructive">{notice}</p>}

      <form onSubmit={(e) => { e.preventDefault(); send(); }} className="mt-3 flex items-center gap-2">
        <button type="button" onClick={toggleMic} aria-label={live.active ? "End voice conversation" : listening ? "Stop listening" : "Speak"} className={`${iconBtn} ${micOn ? "neon-box bg-primary text-primary-foreground" : ""}`}>
          {micOn ? <MicOff className="size-5" /> : <Mic className="size-5" />}
        </button>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type a message…"
          className="glass min-w-0 flex-1 rounded-full px-4 py-3 text-base outline-none focus:neon-box"
        />
        <button type="button" onClick={toggleSpeaker} aria-label={speaking ? "Stop speaking" : "Read last reply"} className={iconBtn}>
          {speaking ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
        </button>
        <button type="submit" disabled={!input.trim() || loading} className="flex h-11 shrink-0 items-center gap-1 rounded-full bg-primary px-4 font-display text-xs font-bold tracking-widest text-primary-foreground neon-box transition active:scale-95 disabled:opacity-40">
          <Send className="size-4" /><span className="hidden min-[380px]:inline">SEND</span>
        </button>
      </form>

      {showSettings && (
        <div className="fixed inset-0 z-50 grid place-items-end bg-background/80 p-3 backdrop-blur-sm sm:place-items-center" onClick={() => setShowSettings(false)}>
          <div className="glass w-full max-w-md animate-msg space-y-4 rounded-2xl p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg tracking-widest neon-text">SETTINGS</h2>
              <button onClick={() => setShowSettings(false)} aria-label="Close settings" className={iconBtn}><X className="size-5" /></button>
            </div>
            <label className="block text-base">
              Preferred language
              <select value={language} onChange={(e) => { setLanguage(e.target.value); savePrefs({ language: e.target.value }); }} className="mt-2 w-full rounded-lg border bg-muted p-2 text-foreground">
                {voiceLanguages.map((l) => <option key={l.code} value={l.code}>{l.label} — {l.name}</option>)}
              </select>
              <span className="mt-1 block text-xs text-muted-foreground">VARSHITH replies in the language you speak; this is the default when unclear.</span>
            </label>
            <label className="block text-base">
              Microphone mode
              <select value={voiceMode} onChange={(e) => { const mode = e.target.value as VoiceMode; setVoiceMode(mode); savePrefs({ voiceMode: mode }); }} className="mt-2 w-full rounded-lg border bg-muted p-2 text-foreground">
                <option value="live">Live voice conversation (Gemini Live)</option>
                <option value="dictation">Dictation into the text box</option>
              </select>
            </label>
            <label className="flex items-center justify-between text-base">
              Auto-speak replies
              <input type="checkbox" checked={autoSpeak} onChange={(e) => setAutoSpeak(e.target.checked)} className="size-5 accent-primary" />
            </label>
            <label className="block text-base">
              Speech speed: {rate.toFixed(1)}×
              <input type="range" min={0.5} max={2} step={0.1} value={rate} onChange={(e) => setRate(+e.target.value)} className="mt-2 w-full accent-primary" />
            </label>
            <label className="block text-base">
              Voice
              <select value={voiceURI} onChange={(e) => setVoiceURI(e.target.value)} className="mt-2 w-full rounded-lg border bg-muted p-2 text-foreground">
                <option value="">Default</option>
                {voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
              </select>
            </label>
            <button onClick={() => say("Voice systems online. This is VARSHITH AI.")} className="w-full rounded-full border border-primary/50 py-2 text-primary">Test voice</button>
            <div className="rounded-lg border border-warning/40 bg-muted p-3 text-sm text-warning">
              {AI_CONNECTED ? "AI brain: Google Gemini (free tier) connected." : "AI brain: not connected. Add your Gemini key to enable real answers."}
            </div>
          </div>
        </div>
      )}

      <AboutCreator open={showAbout} onClose={() => setShowAbout(false)} />
    </div>
  );
}
