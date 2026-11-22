import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Mic, MicOff, Volume2, VolumeX, Send, Trash2, Settings, X, AlertTriangle, Loader2, Info, Phone, PhoneOff, Pause, Play, MessageSquare, AudioLines, ImagePlus, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGeminiVoice } from "@/hooks/use-gemini-voice";
import { voiceLanguages } from "@/lib/voice-languages";
import { askAI, getAIErrorMessage, type ChatMessage } from "@/lib/ai";
import { getAIStatus } from "@/lib/gemini.functions";
import { getRecognition, speak, stopSpeaking, ttsSupported } from "@/lib/speech";
import { AboutCreator } from "@/components/AboutCreator";
import { MAX_MEDIA_BYTES, isSupportedImage, readFileAsDataURL } from "@/lib/image-upload";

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
  const voice = useGeminiVoice();
  const [textMode, setTextMode] = useState(false);
  const callActive = voice.state !== "idle";
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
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

  // Restore session history (current browser session only)
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (raw) setMessages(JSON.parse(raw));
    } catch { /* ignore */ }
    if (ttsSupported()) {
      const load = () => setVoices(window.speechSynthesis.getVoices());
      load();
      window.speechSynthesis.onvoiceschanged = load;
    }
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(messages));
    } catch {
      // Photo previews can exceed the session quota: keep the text history instead.
      try {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(messages.map((m) => ({ ...m, image: undefined }))));
      } catch { /* ignore */ }
    }
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const flash = (m: string) => { setNotice(m); setTimeout(() => setNotice(null), 4000); };

  const say = (text: string) => {
    if (!ttsSupported()) return flash("Text-to-speech isn't supported in this browser.");
    setSpeaking(true);
    speak(text, { rate, voiceURI, onEnd: () => setSpeaking(false) });
  };

  function clearPhoto() {
    setAttachment(null);
    setPhotoPreview(null);
  }

  // Photo button → device gallery / system photo picker. The input has no capture
  // attribute, so Android never launches the camera instead of the picker.
  async function handlePhotoChange(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    // Reset the value so picking the same photo again still fires onChange.
    input.value = "";
    if (!file) return; // Picker cancelled: leave any previous selection untouched.
    if (!isSupportedImage(file)) {
      clearPhoto();
      flash("Unsupported file. Choose a JPG, JPEG, PNG or WEBP image from your gallery.");
      return;
    }
    if (file.size > MAX_MEDIA_BYTES) {
      clearPhoto();
      flash("Choose an image smaller than 8 MB.");
      return;
    }
    const dataUrl = await readFileAsDataURL(file);
    if (!dataUrl) {
      clearPhoto();
      flash("Could not read that image. Please choose it again.");
      return;
    }
    setAttachment(file);
    setPhotoPreview(dataUrl);
  }

  async function send(text = input) {
    const content = text.trim();
    if ((!content && !attachment) || loading) return;
    const file = attachment;
    const imageDataUrl = photoPreview;
    const imageFile = !!file && isSupportedImage(file);
    if (file && file.size > MAX_MEDIA_BYTES) return flash("Choose a file smaller than 8 MB for analysis.");
    if (file && !imageFile && !file.type.startsWith("video/")) return flash("Choose a JPG, PNG or WEBP image, or a video file, to analyze.");
    const userMsg: ChatMessage = { id: uid(), role: "user", content: `${content || `Analyze this ${file && !imageFile ? "video" : "image"}.`}${file ? `\n[Attached: ${file.name}]` : ""}`, createdAt: Date.now(), ...(imageFile && imageDataUrl ? { image: imageDataUrl } : {}) };
    const history = [...messages, userMsg];
    setMessages(history);
    setInput("");
    setAttachment(null);
    setPhotoPreview(null);
    setLoading(true);
    try {
      const dataUrl = imageFile && imageDataUrl ? imageDataUrl : file ? await readFileAsDataURL(file) : null;
      const media = file && dataUrl && dataUrl.includes(",")
        ? { mimeType: file.type || (imageFile ? "image/jpeg" : "video/mp4"), data: dataUrl.split(",")[1] ?? "" }
        : undefined;
      if (file && !media) throw new Error("Could not read that file. Please choose it again.");
      const reply = await askAI(history, media);
      setMessages((m) => [...m, { id: uid(), role: "assistant", content: reply, createdAt: Date.now() }]);
      if (autoSpeak) say(reply);
    } catch (e) {
      const msg = e instanceof Error && /Could not read/.test(e.message) ? e.message : getAIErrorMessage(e);
      setMessages((m) => [...m, { id: uid(), role: "system", content: msg, createdAt: Date.now() }]);
    } finally {
      setLoading(false);
    }
  }

  function toggleMic() {
    if (listening) { recRef.current?.stop(); return; }
    const rec = getRecognition();
    if (!rec) return flash("Voice input isn't supported here. Try Chrome on Android.");
    rec.lang = navigator.language || "en-US";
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
    setMessages([]);
    sessionStorage.removeItem(SESSION_KEY);
  }

  const coreState = !textMode && callActive ? voice.state === "speaking" ? "speaking" : voice.state === "thinking" || voice.state === "connecting" ? "thinking" : voice.state === "listening" ? "listening" : "idle" : loading ? "thinking" : listening ? "listening" : speaking ? "speaking" : "idle";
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

      <div className="mt-3 flex items-center justify-between gap-2">
        <select aria-label="Conversation language" value={voice.language} onChange={(e) => voice.changeLanguage(e.target.value)} className="min-w-0 flex-1 rounded-lg border bg-muted px-3 py-2 text-base text-foreground">
          {voiceLanguages.map(l => <option value={l.code} key={l.code}>{l.label}</option>)}
        </select>
        <Button variant="ghost" className="shrink-0 text-primary" onClick={() => { if (!textMode) voice.end(); setTextMode(!textMode); }}>
          {textMode ? <AudioLines /> : <MessageSquare />}{textMode ? "Voice" : "Text"}
        </Button>
      </div>

      <section className="py-4 text-center">
        <Core state={coreState} />
        <h1 className="mt-4 font-display text-3xl font-black tracking-[0.2em] neon-text sm:text-4xl">VARSHITH AI</h1>
        <p className="mt-1 text-sm tracking-widest text-muted-foreground uppercase">Your Personal AI Assistant</p>
        <p className="mt-1 h-4 text-xs text-primary/80">
          {coreState === "thinking" ? "Processing…" : coreState === "listening" ? "Listening…" : coreState === "speaking" ? "Speaking…" : ""}
        </p>
      </section>

      {!textMode && <section className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-y-auto py-3 text-center">
        <p role="status" aria-live="polite" className="shrink-0 text-sm font-semibold text-primary">{voice.state === "idle" ? "Ready for conversation" : voice.state === "connecting" ? "Connecting…" : voice.state === "paused" ? "Conversation paused" : voice.muted ? "Microphone muted" : `${voice.state.charAt(0).toUpperCase()}${voice.state.slice(1)}…`}</p>
        {!callActive ? <Button onClick={() => { stopSpeaking(); setSpeaking(false); void voice.start(); }} className="size-20 shrink-0 rounded-full neon-box" aria-label="Start voice conversation" title="Start voice conversation"><Phone className="size-8" /></Button> :
          <div className="flex shrink-0 items-center gap-3">
            <Button onClick={voice.toggleMute} aria-label={voice.muted ? "Unmute microphone" : "Mute microphone"} title={voice.muted ? "Unmute microphone" : "Mute microphone"} className={iconBtn}>{voice.muted ? <MicOff /> : <Mic />}</Button>
            <Button onClick={voice.togglePause} aria-label={voice.state === "paused" ? "Resume conversation" : "Stop speaking and pause"} title={voice.state === "paused" ? "Resume conversation" : "Stop speaking and pause"} className={iconBtn}>{voice.state === "paused" ? <Play /> : <Pause />}</Button>
            <Button onClick={voice.end} aria-label="End conversation" title="End conversation" className="size-11 rounded-full bg-destructive text-background"><PhoneOff /></Button>
          </div>}
        <p className="max-w-sm break-words text-base text-muted-foreground" aria-live="polite">{voice.caption}</p>
        {voice.error && <p role="alert" className="max-w-sm text-sm text-warning">{voice.error}</p>}
      </section>}

      {textMode && <main className="glass flex-1 space-y-3 overflow-y-auto rounded-2xl p-3">
        {messages.length === 0 && (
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
              {m.image && <img src={m.image} alt="Attached photo" className="mb-2 max-h-64 w-full rounded-xl object-contain" />}
              {m.content}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-2 text-sm text-primary"><Loader2 className="size-4 animate-spin" /> Thinking…</div>
        )}
        <div ref={endRef} />
      </main>}

      {notice && <p role="alert" className="mt-2 rounded-lg border border-destructive/50 bg-muted px-3 py-2 text-sm text-destructive">{notice}</p>}

      {textMode && attachment && photoPreview && (
        <div className="mt-3 flex items-center gap-3 rounded-2xl border border-primary/40 bg-muted/60 p-2">
          <img src={photoPreview} alt="Selected photo preview" className="size-14 shrink-0 rounded-lg object-cover" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{attachment.name}</p>
            <p className="text-xs text-muted-foreground">Ready to send to Vision AI</p>
          </div>
          <button type="button" onClick={clearPhoto} aria-label="Remove selected photo" title="Remove selected photo" className="grid size-9 shrink-0 place-items-center rounded-full border border-primary/40 text-primary transition active:scale-95"><X className="size-4" /></button>
        </div>
      )}

      {textMode && <form onSubmit={(e) => { e.preventDefault(); send(); }} className="mt-3 flex items-center gap-2">
        <input
          id="photo-input"
          ref={imageInputRef}
          type="file"
          accept="image/*"
          className="sr-only"
          aria-label="Choose a photo from your gallery"
          onChange={handlePhotoChange}
        />
        <label htmlFor="photo-input" aria-label="Add photo from gallery" title="Add photo from gallery" className={`${iconBtn} cursor-pointer`}><ImagePlus className="size-5" /></label>
        <input ref={videoInputRef} type="file" accept="video/*" capture="environment" className="hidden" aria-label="Choose or record a video" onChange={(e) => { setPhotoPreview(null); setAttachment(e.target.files?.[0] ?? null); }} />
        <button type="button" onClick={() => videoInputRef.current?.click()} aria-label="Add video" title="Add video" className={iconBtn}><Video className="size-5" /></button>
        <button type="button" onClick={toggleMic} aria-label={listening ? "Stop listening" : "Speak"} className={`${iconBtn} ${listening ? "neon-box bg-primary text-primary-foreground" : ""}`}>
          {listening ? <MicOff className="size-5" /> : <Mic className="size-5" />}
        </button>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={attachment ? `${attachment.name} — add a question…` : "Type a message…"}
          className="glass min-w-0 flex-1 rounded-full px-4 py-3 text-base outline-none focus:neon-box"
        />
        <button type="button" onClick={toggleSpeaker} aria-label={speaking ? "Stop speaking" : "Read last reply"} className={iconBtn}>
          {speaking ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
        </button>
        <button type="submit" disabled={(!input.trim() && !attachment) || loading} className="flex h-11 shrink-0 items-center gap-1 rounded-full bg-primary px-4 font-display text-xs font-bold tracking-widest text-primary-foreground neon-box transition active:scale-95 disabled:opacity-40">
          <Send className="size-4" /><span className="hidden min-[380px]:inline">SEND</span>
        </button>
      </form>}

      {showSettings && (
        <div className="fixed inset-0 z-50 grid place-items-end bg-background/80 p-3 backdrop-blur-sm sm:place-items-center" onClick={() => setShowSettings(false)}>
          <div className="glass w-full max-w-md animate-msg space-y-4 rounded-2xl p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg tracking-widest neon-text">SETTINGS</h2>
              <button onClick={() => setShowSettings(false)} aria-label="Close settings" className={iconBtn}><X className="size-5" /></button>
            </div>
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
